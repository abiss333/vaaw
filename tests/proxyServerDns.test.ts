/**
 * Разрешение адреса сервера прокси силами приложения (serverResolve) и его
 * подстановка в конфиг sing-box: в outbound.server уходит IP, а TLS SNI и
 * WS/HTTP-upgrade Host остаются исходным доменом. Все хосты вымышлены.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { generateSingBoxConfig } from '../src/shared/proxyParser';
import {
  FALLBACK_SERVERS,
  FALLBACK_TIMEOUT_MS,
  SYSTEM_TIMEOUT_MS,
  clearProxyServerCache,
  resolveProxyServer,
  type ServerResolveDeps,
} from '../src/main/network/serverResolve';
import { setLanguage, t } from '../src/i18n';

const UUID = '11111111-2222-3333-4444-555555555555';
const RESOLVED_IP = '203.0.113.7'; // RFC 5737 documentation range

type RecordCall = [server: string, record: 'A' | 'AAAA', timeoutMs: number];

function makeDeps(opts: {
  system?: Array<{ address: string; family: number }> | Error;
  a?: Record<string, string[]>;
  aaaa?: Record<string, string[]>;
}) {
  const calls: RecordCall[] = [];
  const systemCalls: Array<[string, number]> = [];
  const deps: ServerResolveDeps = {
    lookupAll: async (host, timeoutMs) => {
      systemCalls.push([host, timeoutMs]);
      if (opts.system instanceof Error) throw opts.system;
      return opts.system ?? [];
    },
    resolveWith: async (server, _host, record, timeoutMs) => {
      calls.push([server, record, timeoutMs]);
      const value = (record === 'A' ? opts.a : opts.aaaa)?.[server];
      if (!value?.length) throw new Error('ENOTFOUND');
      return value;
    },
  };
  return { deps, calls, systemCalls };
}

function proxyOutbound(cfg: ReturnType<typeof generateSingBoxConfig>) {
  const outbounds = cfg.outbounds as Array<Record<string, unknown>>;
  return outbounds[0] as {
    type: string;
    server: string;
    tls?: { server_name?: string };
    transport?: { type?: string; host?: string; headers?: Record<string, string> };
  };
}

describe('resolveProxyServer: порядок резолверов и таймауты', () => {
  beforeEach(() => clearProxyServerCache());

  it('константы соответствуют спецификации: системный 3 с, публичные по очереди с таймаутом 2 с', () => {
    expect(SYSTEM_TIMEOUT_MS).toBe(3000);
    expect(FALLBACK_TIMEOUT_MS).toBe(2000);
    expect(FALLBACK_SERVERS).toEqual(['1.1.1.1', '1.0.0.1', '8.8.8.8', '77.88.8.8', '9.9.9.9']);
  });

  it('системный IPv4 отвечает первым — публичные не спрашиваем', async () => {
    const { deps, calls, systemCalls } = makeDeps({
      system: [{ address: '198.51.100.9', family: 4 }],
      a: { '1.1.1.1': ['203.0.113.1'] },
    });
    const res = await resolveProxyServer('node.example.com', deps);
    expect(res).toEqual({ host: 'node.example.com', address: '198.51.100.9', family: 4, resolver: 'system' });
    expect(systemCalls).toEqual([['node.example.com', 3000]]);
    expect(calls).toEqual([]);
  });

  it('системный DNS сломан — спрашиваем 1.1.1.1 (A, таймаут 2 с)', async () => {
    const { deps, calls } = makeDeps({
      system: new Error('EAI_AGAIN'),
      a: { '1.1.1.1': ['203.0.113.7'] },
    });
    const res = await resolveProxyServer('node.example.com', deps);
    expect(res).toMatchObject({ address: '203.0.113.7', family: 4, resolver: '1.1.1.1' });
    expect(calls).toEqual([['1.1.1.1', 'A', 2000]]);
  });

  it('порядок публичных резолверов строгий: 1.1.1.1 → 1.0.0.1 → 8.8.8.8', async () => {
    const { deps, calls } = makeDeps({
      system: [],
      a: { '8.8.8.8': ['203.0.113.8'] },
    });
    const res = await resolveProxyServer('node.example.com', deps);
    expect(res).toMatchObject({ address: '203.0.113.8', resolver: '8.8.8.8' });
    expect(calls).toEqual([
      ['1.1.1.1', 'A', 2000],
      ['1.0.0.1', 'A', 2000],
      ['8.8.8.8', 'A', 2000],
    ]);
  });

  it('IPv4 предпочтительнее системного IPv6: сначала A у публичных', async () => {
    const { deps, calls } = makeDeps({
      system: [{ address: '2001:db8::10', family: 6 }],
      a: { '1.1.1.1': ['203.0.113.7'] },
    });
    const res = await resolveProxyServer('node.example.com', deps);
    expect(res).toMatchObject({ address: '203.0.113.7', family: 4, resolver: '1.1.1.1' });
    expect(calls).toEqual([['1.1.1.1', 'A', 2000]]);
  });

  it('нет ни одного A — фаза AAAA по тому же порядку; системный AAAA берём до публичных', async () => {
    const { deps, calls } = makeDeps({
      system: [{ address: '2001:db8::10', family: 6 }],
      aaaa: { '9.9.9.9': ['2001:db8::99'] },
    });
    const res = await resolveProxyServer('node.example.com', deps);
    expect(res).toMatchObject({ address: '2001:db8::10', family: 6, resolver: 'system' });
    // Все пять A-запросов были, AAAA не понадобился.
    expect(calls.map((c) => c[1])).toEqual(['A', 'A', 'A', 'A', 'A']);
  });

  it('AAAA публичного резолвера используется, если системный IPv6 пуст', async () => {
    const { deps, calls } = makeDeps({
      system: [],
      aaaa: { '1.0.0.1': ['2001:db8::20'] },
    });
    const res = await resolveProxyServer('node.example.com', deps);
    expect(res).toMatchObject({ address: '2001:db8::20', family: 6, resolver: '1.0.0.1' });
    expect(calls.slice(5)).toEqual([
      ['1.1.1.1', 'AAAA', 2000],
      ['1.0.0.1', 'AAAA', 2000],
    ]);
  });

  it('ни один резолвер не ответил — null (sing-box не запускаем)', async () => {
    const { deps } = makeDeps({ system: new Error('timeout'), a: {}, aaaa: {} });
    await expect(resolveProxyServer('node.example.com', deps)).resolves.toBeNull();
  });

  it('успешный результат кэшируется; clearProxyServerCache сбрасывает', async () => {
    const { deps, systemCalls } = makeDeps({
      system: [{ address: '198.51.100.9', family: 4 }],
    });
    await resolveProxyServer('node.example.com', deps);
    await resolveProxyServer('node.example.com', deps);
    expect(systemCalls).toHaveLength(1);
    clearProxyServerCache();
    await resolveProxyServer('node.example.com', deps);
    expect(systemCalls).toHaveLength(2);
  });

  it('текст ошибки полной недоступности DNS называет хост и подсказывает про адаптер', () => {
    setLanguage('ru');
    const message = t('network.error.proxyServerDnsUnresolved', { host: 'node.example.com' });
    expect(message).toContain('node.example.com');
    expect(message).toContain('DNS не отвечает');
    expect(message).toContain('адаптер');
  });
});

describe('generateSingBoxConfig с разрешённым IP сервера', () => {
  it('VLESS+WS: server = IP, SNI и Host = исходный домен (host не задан)', () => {
    const uri = `vless://${UUID}@node.example.com:443?type=ws&security=tls&path=%2Fws`;
    const out = proxyOutbound(generateSingBoxConfig(uri, 17890, RESOLVED_IP));
    expect(out.server).toBe(RESOLVED_IP);
    expect(out.tls?.server_name).toBe('node.example.com');
    expect(out.transport?.headers?.Host).toBe('node.example.com');
  });

  it('VLESS+WS с host=: Host из URI важнее домена сервера', () => {
    const uri = `vless://${UUID}@node.example.com:443?type=ws&security=tls&path=%2Fws&host=cdn.example.com`;
    const out = proxyOutbound(generateSingBoxConfig(uri, 17890, RESOLVED_IP));
    expect(out.server).toBe(RESOLVED_IP);
    expect(out.transport?.headers?.Host).toBe('cdn.example.com');
  });

  it('VLESS+Reality: server = IP, server_name = явный sni', () => {
    const uri = `vless://${UUID}@node.example.com:443?type=tcp&security=reality&pbk=PubKeyBase64&sni=www.example.com`;
    const out = proxyOutbound(generateSingBoxConfig(uri, 17890, RESOLVED_IP));
    expect(out.server).toBe(RESOLVED_IP);
    expect(out.tls?.server_name).toBe('www.example.com');
  });

  it('httpupgrade: host = исходный домен при подстановке IP', () => {
    const uri = `vless://${UUID}@node.example.com:443?type=httpupgrade&security=tls&path=%2Fup`;
    const out = proxyOutbound(generateSingBoxConfig(uri, 17890, RESOLVED_IP));
    expect(out.server).toBe(RESOLVED_IP);
    expect(out.transport?.host).toBe('node.example.com');
  });

  it('trojan / hysteria2 / shadowsocks / vmess: server = IP, SNI не страдает', () => {
    const trojan = proxyOutbound(generateSingBoxConfig(
      'trojan://secretpass@node.example.com:443?sni=node.example.com', 17890, RESOLVED_IP));
    expect(trojan.server).toBe(RESOLVED_IP);
    expect(trojan.tls?.server_name).toBe('node.example.com');

    const hy2 = proxyOutbound(generateSingBoxConfig(
      'hysteria2://secretpw@node.example.com:443?sni=node.example.com', 17890, RESOLVED_IP));
    expect(hy2.server).toBe(RESOLVED_IP);
    expect(hy2.tls?.server_name).toBe('node.example.com');

    const creds = Buffer.from('aes-256-gcm:my-secret-pass').toString('base64');
    const ss = proxyOutbound(generateSingBoxConfig(`ss://${creds}@node.example.com:8388`, 17890, RESOLVED_IP));
    expect(ss.server).toBe(RESOLVED_IP);

    const vmessPayload = Buffer.from(JSON.stringify({
      v: '2', ps: 'VMess Node', add: 'node.example.com', port: '443',
      id: UUID, aid: '0', net: 'tcp', tls: 'tls',
    })).toString('base64');
    const vmess = proxyOutbound(generateSingBoxConfig(`vmess://${vmessPayload}`, 17890, RESOLVED_IP));
    expect(vmess.server).toBe(RESOLVED_IP);
    expect(vmess.tls?.server_name).toBe('node.example.com');
  });

  it('без разрешённого IP поведение прежнее: server = домен, Host не добавляется', () => {
    const uri = `vless://${UUID}@node.example.com:443?type=ws&security=tls&path=%2Fws`;
    const out = proxyOutbound(generateSingBoxConfig(uri, 17890));
    expect(out.server).toBe('node.example.com');
    expect(out.transport?.headers).toBeUndefined();
  });

  it('конфиг содержит dns (local + udp 1.1.1.1/8.8.8.8) и route.default_domain_resolver; правил локального резолва доменов назначений нет', () => {
    const uri = `vless://${UUID}@node.example.com:443?type=tcp&security=tls`;
    const cfg = generateSingBoxConfig(uri, 17890, RESOLVED_IP) as {
      dns: { servers: Array<Record<string, unknown>>; rules?: unknown };
      route: { default_domain_resolver?: string; final?: string };
    };
    expect(cfg.dns.servers).toEqual([
      { type: 'local', tag: 'local-dns' },
      { type: 'udp', tag: 'remote-dns', server: '1.1.1.1' },
      { type: 'udp', tag: 'remote-dns-2', server: '8.8.8.8' },
    ]);
    expect(cfg.dns.rules).toBeUndefined();
    expect(cfg.route.default_domain_resolver).toBe('remote-dns');
    expect(cfg.route.final).toBe('proxy');
  });
});
