/**
 * DPI-обходчики рядом с прокси: режим совместимости sing-box, отпечаток uTLS,
 * ретраи без рестарта, локальный детект конфликта и подсказки.
 * Все адреса — выдуманные (example.com), секретов в фикстурах нет.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  httpRequest: vi.fn(),
  waitForTcpPort: vi.fn(),
  clientStart: vi.fn(),
  logs: [] as string[],
}));

vi.mock('electron', () => ({
  app: {
    getPath: () => '/tmp',
    getAppPath: () => '/tmp/driftune-test-app',
    getVersion: () => '0.0.0-test',
    get isPackaged() { return false; },
    getLocale: () => 'ru',
    on: vi.fn(),
    quit: vi.fn(),
    exit: vi.fn(),
  },
  clipboard: { writeText: vi.fn() },
  net: { isOnline: () => true },
  session: {
    defaultSession: {
      setProxy: vi.fn(async () => undefined),
      clearHostResolverCache: vi.fn(async () => undefined),
      closeAllConnections: vi.fn(),
    },
    fromPartition: () => ({
      setProxy: vi.fn(async () => undefined),
      clearHostResolverCache: vi.fn(async () => undefined),
      closeAllConnections: vi.fn(),
    }),
  },
}));

vi.mock('../src/main/network/httpClient', () => ({
  httpRequest: mocks.httpRequest,
  SOUNDCLOUD_USER_AGENT: 'ua',
  SOUNDCLOUD_SEC_CH_UA: 'sec',
  prepareRedirect: vi.fn(),
}));

vi.mock('../src/main/network/singboxManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/main/network/singboxManager')>();
  class MockSingBoxManager {
    start = vi.fn(async () => mocks.clientStart());
    stop = vi.fn(async () => undefined);
    getLogs = () => [...mocks.logs];
    getActivePort = () => 17890 as number | null;
    getServerHost = () => 'example.com';
  }
  return {
    ...actual,
    SingBoxManager: MockSingBoxManager,
    findSingBoxBinary: () => ({ found: true, path: '/fake/sing-box', version: '1.14.9' }),
    waitForTcpPort: mocks.waitForTcpPort,
  };
});

import fs from 'node:fs';
import path from 'node:path';
import { generateSingBoxConfig, singBoxOptionsForProfile, type SingBoxCompatOptions } from '../src/shared/proxyParser';
import { classifyNetworkProbeFailureCode } from '../src/shared/networkProbe';
import {
  detectDpiConflict,
  isRealityHandshakeFailureLog,
  logsIndicateTlsInterference,
  profileServerHostForExclusion,
} from '../src/shared/dpiConflict';
import { parseTaskListCsv, isWinDivertServiceRunning } from '../src/main/network/processScan';
import { networkSummary } from '../src/main/supportReport';
import { ProxyManager, AGENT_IDLE_RESET_MS } from '../src/main/network/proxyManager';
import { setLanguage } from '../src/i18n';
import type { AppSettings, ConnectionStatus, ProxyProfile } from '../src/shared/types';

const UUID = '11111111-2222-4333-8444-555555555555';
const VLESS_REALITY = `vless://${UUID}@example.com:443?security=reality&pbk=QUJD&sni=example.com&fp=chrome&type=tcp#node`;
const VLESS_TLS = `vless://${UUID}@example.com:443?security=tls&sni=example.com&type=ws&path=%2Fws#node`;
const TROJAN = `trojan://secretpass@example.com:443?sni=example.com#node`;
const SS_URI = 'ss://YWVzLTI1Ni1nY206cGFzc3dvcmQ@example.com:8388#node';
const HY2 = 'hysteria2://secretpass@example.com:443?sni=example.com#node';

const ALL_COMPAT: SingBoxCompatOptions = {
  tlsFragment: true,
  recordFragment: true,
  disableMultiplex: true,
  disableTcpFastOpen: true,
};

const outboundOf = (config: Record<string, unknown>): Record<string, unknown> =>
  (config.outbounds as Record<string, unknown>[])[0];
const tlsOf = (config: Record<string, unknown>): Record<string, unknown> =>
  outboundOf(config).tls as Record<string, unknown>;

describe('generateSingBoxConfig — режим совместимости (sing-box 1.14.9)', () => {
  it('по умолчанию полей совместимости нет', () => {
    const config = generateSingBoxConfig(VLESS_REALITY, 17890);
    const out = outboundOf(config);
    const tls = tlsOf(config);
    expect(out.tcp_fast_open).toBeUndefined();
    expect(out.multiplex).toBeUndefined();
    expect(tls.fragment).toBeUndefined();
    expect(tls.fragment_fallback_delay).toBeUndefined();
    expect(tls.record_fragment).toBeUndefined();
    // TLS не ослабляется: insecure остаётся false
    expect(tls.insecure).toBe(false);
  });

  it('все флаги применяются к VLESS REALITY', () => {
    const config = generateSingBoxConfig(VLESS_REALITY, 17890, undefined, ALL_COMPAT);
    const out = outboundOf(config);
    const tls = tlsOf(config);
    expect(tls.fragment).toBe('segment');
    expect(tls.fragment_fallback_delay).toBe('500ms');
    expect(tls.record_fragment).toBe(true);
    expect(out.tcp_fast_open).toBe(false);
    expect(out.multiplex).toEqual({ enabled: false });
    expect(tls.insecure).toBe(false);
  });

  it('fragment применяется и к trojan с TLS', () => {
    const config = generateSingBoxConfig(TROJAN, 17890, undefined, { tlsFragment: true });
    expect(tlsOf(config).fragment).toBe('segment');
    expect(tlsOf(config).fragment_fallback_delay).toBe('500ms');
  });

  it('shadowsocks: нет TLS — только dial-поля', () => {
    const config = generateSingBoxConfig(SS_URI, 17890, undefined, ALL_COMPAT);
    const out = outboundOf(config);
    expect(out.tls).toBeUndefined();
    expect(out.tcp_fast_open).toBe(false);
    expect(out.multiplex).toEqual({ enabled: false });
  });

  it('hysteria2 (QUIC): поля совместимости не применяются', () => {
    const config = generateSingBoxConfig(HY2, 17890, undefined, ALL_COMPAT);
    const out = outboundOf(config);
    expect(out.tcp_fast_open).toBeUndefined();
    expect(out.multiplex).toBeUndefined();
    expect(tlsOf(config).fragment).toBeUndefined();
    expect(tlsOf(config).record_fragment).toBeUndefined();
  });
});

describe('generateSingBoxConfig — отпечаток uTLS из профиля', () => {
  it('ручной выбор перекрывает fp из ссылки', () => {
    const config = generateSingBoxConfig(VLESS_REALITY, 17890, undefined, { utlsFingerprint: 'firefox' });
    const utls = tlsOf(config).utls as Record<string, unknown>;
    expect(utls).toEqual({ enabled: true, fingerprint: 'firefox' });
  });

  it('без ручного выбора остаётся fp ссылки', () => {
    const config = generateSingBoxConfig(VLESS_TLS, 17890);
    expect(tlsOf(config).utls).toBeUndefined();
    const reality = generateSingBoxConfig(VLESS_REALITY, 17890);
    expect((tlsOf(reality).utls as Record<string, unknown>).fingerprint).toBe('chrome');
  });

  it('неизвестное значение нормализуется в chrome, а не ломает конфиг', () => {
    const config = generateSingBoxConfig(VLESS_REALITY, 17890, undefined, { utlsFingerprint: 'bogus-name' });
    expect((tlsOf(config).utls as Record<string, unknown>).fingerprint).toBe('chrome');
  });
});

describe('singBoxOptionsForProfile', () => {
  const base = { mode: 'singbox-uri' as const, uri: VLESS_REALITY, proxyUrl: '', id: 'p1', name: 'n', localPort: 17890 };

  it('собирает флаги и отпечаток для singbox-uri', () => {
    const options = singBoxOptionsForProfile({ ...base, tlsFragment: true, disableMultiplex: true, utlsFingerprint: 'safari' });
    expect(options).toEqual({ tlsFragment: true, disableMultiplex: true, utlsFingerprint: 'safari' });
  });

  it('пустой профиль даёт undefined', () => {
    expect(singBoxOptionsForProfile(base)).toBeUndefined();
  });

  it('режим совместимости не применяется к direct и proxy', () => {
    expect(singBoxOptionsForProfile({ ...base, mode: 'direct', tlsFragment: true })).toBeUndefined();
    expect(singBoxOptionsForProfile({ ...base, mode: 'proxy', tlsFragment: true })).toBeUndefined();
  });

  it('выбор отпечатка сохраняется в профиле и попадает в конфиг', () => {
    const profile: ProxyProfile = { ...base, utlsFingerprint: 'edge' };
    const options = singBoxOptionsForProfile(profile);
    const config = generateSingBoxConfig(profile.uri, profile.localPort, undefined, options);
    expect((tlsOf(config).utls as Record<string, unknown>).fingerprint).toBe('edge');
  });
});

describe('classifyNetworkProbeFailureCode — причины для диагностики', () => {
  const errWith = (code: string) => Object.assign(new Error(`connect ${code}`), { code });

  it('обрыв TLS', () => {
    const error = new Error('tls: handshake failure');
    expect(classifyNetworkProbeFailureCode({ error })).toBe('tls');
  });

  it('таймаут', () => {
    expect(classifyNetworkProbeFailureCode({ error: errWith('ETIMEDOUT') })).toBe('timeout');
    expect(classifyNetworkProbeFailureCode({ timedOut: true })).toBe('timeout');
  });

  it('reset', () => {
    expect(classifyNetworkProbeFailureCode({ error: errWith('ECONNRESET') })).toBe('reset');
  });

  it('отказ прокси', () => {
    expect(classifyNetworkProbeFailureCode({ error: errWith('ECONNREFUSED') })).toBe('proxy-refused');
    expect(classifyNetworkProbeFailureCode({ error: new Error('SocketError: socks rejected') })).toBe('proxy-refused');
  });

  it('нет маршрута', () => {
    expect(classifyNetworkProbeFailureCode({ error: errWith('ENETUNREACH') })).toBe('no-route');
    expect(classifyNetworkProbeFailureCode({ error: errWith('EHOSTUNREACH') })).toBe('no-route');
  });

  it('dns и http', () => {
    expect(classifyNetworkProbeFailureCode({ error: errWith('ENOTFOUND') })).toBe('dns');
    expect(classifyNetworkProbeFailureCode({ status: 503 })).toBe('http');
  });
});

describe('детект конфликта с DPI-обходчиком', () => {
  it('по логу sing-box: reality verification failed', () => {
    const logs = ['ERROR inbound connection: reality verification failed'];
    expect(logsIndicateTlsInterference(logs)).toBe(true);
    expect(detectDpiConflict({ logs })).toEqual(['logs']);
  });

  it('по логу sing-box: handshake failure и connection reset', () => {
    expect(detectDpiConflict({ logs: ['tls handshake failure'] })).toEqual(['logs']);
    expect(detectDpiConflict({ logs: ['read: connection reset by peer'] })).toEqual(['logs']);
  });

  it('по процессу winws.exe', () => {
    expect(detectDpiConflict({ processes: ['explorer.exe', 'winws.exe'] })).toEqual(['process']);
    expect(detectDpiConflict({ processes: ['GoodbyeDPI.exe'] })).toEqual(['process']);
    expect(detectDpiConflict({ processes: ['ciadpi.exe'] })).toEqual(['process']);
  });

  it('по службе WinDivert', () => {
    expect(detectDpiConflict({ services: ['WinDivert'] })).toEqual(['service']);
  });

  it('чистая система: конфликта нет', () => {
    expect(detectDpiConflict({ logs: ['started'], processes: ['chrome.exe'], services: [] })).toEqual([]);
    expect(detectDpiConflict({})).toEqual([]);
  });

  it('REALITY-рукопожатие в логе распознаётся отдельно', () => {
    expect(isRealityHandshakeFailureLog(['reality verification failed'])).toBe(true);
    expect(isRealityHandshakeFailureLog(['connection reset by peer'])).toBe(false);
  });
});

describe('парсеры processScan', () => {
  it('tasklist CSV: имена образов', () => {
    const csv = '"winws.exe","4242","Console","1","12 340 K"\r\n"chrome.exe","100","Console","1","1 K"\r\n';
    expect(parseTaskListCsv(csv)).toEqual(['winws.exe', 'chrome.exe']);
    expect(parseTaskListCsv('')).toEqual([]);
  });

  it('sc query: RUNNING распознаётся, STOPPED — нет', () => {
    expect(isWinDivertServiceRunning('        STATE              : 4  RUNNING')).toBe(true);
    expect(isWinDivertServiceRunning('        STATE              : 1  STOPPED')).toBe(false);
  });
});

describe('копирование адреса сервера без секретов', () => {
  it('vless: только хост, без порта, uuid и пути', () => {
    const host = profileServerHostForExclusion({ mode: 'singbox-uri', uri: VLESS_TLS, proxyUrl: '' });
    expect(host).toBe('example.com');
    expect(host).not.toContain(':');
    expect(host).not.toContain(UUID);
    expect(host).not.toContain('/ws');
  });

  it('proxy-url: только хост из URL', () => {
    const host = profileServerHostForExclusion({ mode: 'proxy', uri: '', proxyUrl: 'socks5://user:pass@example.com:1080' });
    expect(host).toBe('example.com');
    expect(host).not.toContain('pass');
  });

  it('direct: адреса нет', () => {
    expect(profileServerHostForExclusion({ mode: 'direct', uri: '', proxyUrl: '' })).toBeNull();
  });
});

describe('справка и подсказки не содержат адресов и секретов', () => {
  it('русские тексты помощи и причин чисты от ссылок и хостов', () => {
    const raw = fs.readFileSync(path.join(process.cwd(), 'src/i18n/locales/ru/diagnostics.json'), 'utf8');
    const d = JSON.parse(raw) as Record<string, unknown>;
    const texts: string[] = [
      d.helpDpiTitle as string,
      d.helpDpiIntro as string,
      d.helpDpiStep1 as string,
      d.helpDpiStep2 as string,
      d.helpDpiStep3 as string,
      d.helpDpiStep4 as string,
      (d.reason as Record<string, string>).tlsText,
    ];
    for (const text of texts) {
      expect(text).not.toContain('://');
      expect(text).not.toContain('@');
    }
  });
});

describe('отчёт поддержки: только факт конфликта и коды', () => {
  it('без имён процессов и адресов серверов', () => {
    const status = {
      state: 'error',
      activeMode: 'singbox-uri',
      activeProfileName: 'n',
      singBoxAvailable: true,
      logs: [],
      dpiConflict: { sources: ['process'] },
      diagnostics: {
        proxyReachable: true,
        webReachable: false,
        apiReachable: false,
        cdnReachable: false,
        failureReason: 'tls',
        error: 'TLS оборвался',
        checkedAt: 1,
      },
    } as unknown as ConnectionStatus;
    const { summary } = networkSummary(status);
    expect(summary).toContain('конфликт с обходчиком: да');
    expect(summary).toContain('причина: tls');
    expect(summary).not.toContain('winws');
    expect(summary).not.toContain('example.com');
  });
});

const resetError = () => Object.assign(new Error('connect ECONNRESET 203.0.113.1:443'), { code: 'ECONNRESET' });

const settingsFor = (profile: ProxyProfile): AppSettings =>
  ({ activeProfileId: profile.id, profiles: [profile], autoConnectProxy: true } as unknown as AppSettings);

describe('ProxyManager — устойчивость подключения', () => {
  beforeEach(async () => {
    await setLanguage('ru');
    vi.clearAllMocks();
    mocks.logs = [];
    mocks.clientStart.mockResolvedValue({ endpoint: 'socks5h://127.0.0.1:17890', binaryPath: '/fake/sing-box', version: '1.14.9' });
    mocks.waitForTcpPort.mockResolvedValue(true);
  });

  it('обрыв на первой попытке и успех на второй: нет финальной ошибки, рестартов нет', async () => {
    mocks.httpRequest
      .mockRejectedValueOnce(resetError())
      .mockResolvedValueOnce({ status: 200 });
    const manager = new ProxyManager();
    const profile: ProxyProfile = {
      id: 'vless-1', name: 'Node', mode: 'singbox-uri', proxyUrl: '', uri: VLESS_TLS, localPort: 17890,
    };
    const status = await manager.applySettings(settingsFor(profile));
    expect(status.state).toBe('connected');
    expect(status.lastError).toBeUndefined();
    expect(mocks.clientStart).toHaveBeenCalledTimes(1);
    await manager.shutdown();
  });

  it('порт перестал слушаться: sing-box перезапускается на повторе', async () => {
    mocks.waitForTcpPort.mockResolvedValue(false);
    mocks.httpRequest
      .mockRejectedValueOnce(resetError())
      .mockResolvedValueOnce({ status: 200 });
    const manager = new ProxyManager();
    const profile: ProxyProfile = {
      id: 'vless-1', name: 'Node', mode: 'singbox-uri', proxyUrl: '', uri: VLESS_TLS, localPort: 17890,
    };
    const status = await manager.applySettings(settingsFor(profile));
    expect(status.state).toBe('connected');
    expect(mocks.clientStart.mock.calls.length).toBeGreaterThanOrEqual(2);
    await manager.shutdown();
  });

  it('финальная ошибка — только после трёх попыток', async () => {
    mocks.httpRequest.mockRejectedValue(resetError());
    const manager = new ProxyManager();
    const profile: ProxyProfile = {
      id: 'vless-1', name: 'Node', mode: 'singbox-uri', proxyUrl: '', uri: VLESS_TLS, localPort: 17890,
    };
    const status = await manager.applySettings(settingsFor(profile));
    expect(status.state).toBe('error');
    expect(mocks.httpRequest).toHaveBeenCalledTimes(3);
    await manager.shutdown();
  });

  it('первое соединение после долгого простоя — новым агентом', async () => {
    mocks.httpRequest.mockResolvedValue({ status: 200 });
    const manager = new ProxyManager();
    const profile: ProxyProfile = {
      id: 'proxy-1', name: 'Proxy', mode: 'proxy', proxyUrl: 'socks5://127.0.0.1:1080', uri: '', localPort: 17890,
    };
    await manager.applySettings(settingsFor(profile));
    const first = manager.getAgent();
    expect(first).toBeDefined();
    (manager as unknown as { lastAgentActivityAt: number }).lastAgentActivityAt = Date.now() - AGENT_IDLE_RESET_MS - 1000;
    const second = manager.getAgent();
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    await manager.shutdown();
  });

  it('REALITY: два упавших рукопожатия подряд дают счётчик подсказки, успех сбрасывает', async () => {
    mocks.logs = ['ERROR connection: reality verification failed'];
    mocks.httpRequest.mockRejectedValue(resetError());
    const manager = new ProxyManager();
    const profile: ProxyProfile = {
      id: 'reality-1', name: 'Node', mode: 'singbox-uri', proxyUrl: '', uri: VLESS_REALITY, localPort: 17890,
    };
    const first = await manager.applySettings(settingsFor(profile));
    expect(first.state).toBe('error');
    expect(first.handshakeFailures).toBe(1);
    const second = await manager.applySettings(settingsFor(profile));
    expect(second.handshakeFailures).toBe(2);
    mocks.httpRequest.mockResolvedValue({ status: 200 });
    const third = await manager.applySettings(settingsFor(profile));
    expect(third.state).toBe('connected');
    expect(third.handshakeFailures).toBeUndefined();
    await manager.shutdown();
  });

  it('конфликт по логу виден в статусе после применения', async () => {
    mocks.logs = ['WARN tls handshake failure'];
    mocks.httpRequest.mockRejectedValue(resetError());
    const manager = new ProxyManager();
    const profile: ProxyProfile = {
      id: 'vless-1', name: 'Node', mode: 'singbox-uri', proxyUrl: '', uri: VLESS_REALITY, localPort: 17890,
    };
    const status = await manager.applySettings(settingsFor(profile));
    expect(status.dpiConflict?.sources).toContain('logs');
    await manager.shutdown();
  });
});
