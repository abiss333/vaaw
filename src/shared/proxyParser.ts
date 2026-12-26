import type { ParsedProxySummary, ProxyProfile } from './types';
import { t } from '../i18n';

function decodeBase64Flexible(input: string): string {
  const cleaned = input.trim().replace(/\s+/g, '');
  const normalized = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function splitHostPort(hostPort: string): { host: string; port: number } | null {
  const trimmed = hostPort.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('[')) {
    const closeBracket = trimmed.indexOf(']');
    if (closeBracket === -1) return null;
    const host = trimmed.slice(1, closeBracket);
    const rest = trimmed.slice(closeBracket + 1);
    if (!rest.startsWith(':')) return null;
    const port = Number(rest.slice(1));
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { host, port };
  }

  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const host = trimmed.slice(0, lastColon);
  const port = Number(trimmed.slice(lastColon + 1));
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host, port };
}

export interface ParsedVless {
  protocol: 'vless';
  label: string;
  uuid: string;
  server: string;
  port: number;
  transport: 'tcp' | 'ws' | 'grpc' | 'httpupgrade' | string;
  security: 'none' | 'tls' | 'reality' | string;
  flow?: string;
  sni?: string;
  fp?: string;
  pbk?: string;
  sid?: string;
  spx?: string;
  alpn?: string[];
  allowInsecure?: boolean;
  wsPath?: string;
  wsHost?: string;
  grpcServiceName?: string;
}

export interface ParsedShadowsocks {
  protocol: 'shadowsocks';
  label: string;
  server: string;
  port: number;
  method: string;
  password: string;
}

export interface ParsedTrojan {
  protocol: 'trojan';
  label: string;
  server: string;
  port: number;
  password: string;
  transport: 'tcp' | 'ws' | 'grpc' | string;
  security: 'tls' | 'none' | string;
  sni?: string;
  fp?: string;
  alpn?: string[];
  allowInsecure?: boolean;
  wsPath?: string;
  wsHost?: string;
  grpcServiceName?: string;
}

export interface ParsedVmess {
  protocol: 'vmess';
  label: string;
  server: string;
  port: number;
  uuid: string;
  alterId: number;
  security: string;
  transport: 'tcp' | 'ws' | 'grpc' | string;
  tls: boolean;
  sni?: string;
  wsPath?: string;
  wsHost?: string;
  grpcServiceName?: string;
}

export interface ParsedHysteria2 {
  protocol: 'hysteria2';
  label: string;
  password: string;
  server: string;
  port: number;
  /** Домен сертификата; по умолчанию server. */
  sni?: string;
  alpn?: string[];
  allowInsecure?: boolean;
  obfs?: 'salamander';
  obfsPassword?: string;
  upMbps?: number;
  downMbps?: number;
}

export type ParsedSingBoxUri = ParsedVless | ParsedShadowsocks | ParsedTrojan | ParsedVmess | ParsedHysteria2;

/** Clean chat/HTML formatting without decoding percent-encoded URI data. */
export function normalizeProxyUriInput(input: string): string {
  return input.trim()
    .replace(/&(?:amp|#0*38|#x0*26);/gi, '&')
    .replace(/\[([^\]\r\n]+)\]\(([^)\r\n]+)\)/g, (_match, label: string, target: string) =>
      /^(?:vless|vmess|ss|trojan|socks5h?|hysteria2|hy2):\/\//i.test(target) ? target : label)
    .replace(/^`+|`+$/g, '')
    .trim();
}

/** Translate subscription / uTLS ClientHello names to sing-box fingerprint names.
 * sing-box accepts browser families, not names such as HelloFirefox_120.
 * Unknown names use chrome; TLS certificate verification is unchanged.
 */
/** Отпечатки uTLS, которые принимает sing-box 1.14 (единый список для нормализации и выбора в UI). */
export const UTLS_FINGERPRINTS = ['chrome', 'firefox', 'edge', 'safari', '360', 'qq', 'ios', 'android', 'random', 'randomized'] as const;

export function normalizeUtlsFingerprint(value: string | null | undefined): string | undefined {
  const raw = value?.trim().toLowerCase();
  if (!raw) return undefined;
  const supported: readonly string[] = UTLS_FINGERPRINTS;
  if (supported.includes(raw)) return raw;
  const alias = raw.replace(/^hello[_ -]?/, '');
  for (const family of supported) {
    if (alias === family || new RegExp(`^${family}[_ /-]`).test(alias)) return family;
  }
  return 'chrome';
}

export function parseSingBoxUri(rawUri: string): ParsedSingBoxUri {
  const uri = normalizeProxyUriInput(rawUri);
  if (!uri) {
    throw new Error(t('network.error.pasteProviderLink'));
  }

  const hashIdx = uri.indexOf('#');
  const label = hashIdx !== -1 ? safeDecodeURIComponent(uri.slice(hashIdx + 1)) : '';
  const withoutHash = hashIdx !== -1 ? uri.slice(0, hashIdx) : uri;

  if (withoutHash.startsWith('vless://')) {
    const body = withoutHash.slice('vless://'.length);
    const qIdx = body.indexOf('?');
    const authority = qIdx !== -1 ? body.slice(0, qIdx) : body;
    const queryStr = qIdx !== -1 ? body.slice(qIdx + 1) : '';
    const atIdx = authority.indexOf('@');
    if (atIdx === -1) throw new Error(t('network.error.vlessNoUserInfo'));

    const uuid = safeDecodeURIComponent(authority.slice(0, atIdx));
    const hostPort = splitHostPort(authority.slice(atIdx + 1));
    if (!uuid || !hostPort) {
      throw new Error(t('network.error.vlessBadServer'));
    }

    const params = new URLSearchParams(queryStr);
    const security = params.get('security') || 'none';
    const transport = params.get('type') || 'tcp';
    const alpnRaw = params.get('alpn');

    const parsed: ParsedVless = {
      protocol: 'vless',
      label: label || `VLESS (${hostPort.host})`,
      uuid,
      server: hostPort.host,
      port: hostPort.port,
      transport,
      security,
      flow: params.get('flow') || undefined,
      // Providers often omit sni and put the certificate domain in the WS Host header.
      // Validate TLS against that domain instead of the raw (often IP) server — an IP literal
      // without IP SANs always fails verification.
      sni: params.get('sni') || params.get('serverName') || params.get('server_name') || params.get('host') || undefined,
      fp: normalizeUtlsFingerprint(params.get('fp') || params.get('fingerprint')),
      pbk: params.get('pbk') || undefined,
      sid: params.get('sid') || undefined,
      spx: params.get('spx') || undefined,
      alpn: alpnRaw ? alpnRaw.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
      allowInsecure: params.get('allowInsecure') === '1' || params.get('insecure') === '1',
      wsPath: params.get('path') || undefined,
      wsHost: params.get('host') || undefined,
      grpcServiceName: params.get('serviceName') || undefined,
    };

    if (parsed.security === 'reality' && !parsed.pbk) {
      throw new Error(t('network.error.vlessRealityNoPbk'));
    }
    return parsed;
  }

  if (withoutHash.startsWith('ss://')) {
    const body = withoutHash.slice('ss://'.length);
    const qIdx = body.indexOf('?');
    const mainPart = qIdx !== -1 ? body.slice(0, qIdx) : body;
    const atIdx = mainPart.indexOf('@');

    let method = '';
    let password = '';
    let hostPort: { host: string; port: number } | null = null;

    if (atIdx !== -1) {
      const userInfoRaw = safeDecodeURIComponent(mainPart.slice(0, atIdx));
      hostPort = splitHostPort(mainPart.slice(atIdx + 1));
      const decoded = userInfoRaw.includes(':') ? userInfoRaw : decodeBase64Flexible(userInfoRaw);
      const colonIdx = decoded.indexOf(':');
      if (colonIdx === -1) throw new Error(t('network.error.shadowsocksBadCredentials'));
      method = decoded.slice(0, colonIdx);
      password = decoded.slice(colonIdx + 1);
    } else {
      const decoded = decodeBase64Flexible(mainPart);
      const decAt = decoded.lastIndexOf('@');
      if (decAt === -1) throw new Error(t('network.error.shadowsocksBadFormat'));
      const creds = decoded.slice(0, decAt);
      hostPort = splitHostPort(decoded.slice(decAt + 1));
      const colonIdx = creds.indexOf(':');
      if (colonIdx === -1) throw new Error(t('network.error.shadowsocksBadCredentialsInner'));
      method = creds.slice(0, colonIdx);
      password = creds.slice(colonIdx + 1);
    }

    if (!hostPort || !method) {
      throw new Error(t('network.error.shadowsocksBadServer'));
    }

    return {
      protocol: 'shadowsocks',
      label: label || `Shadowsocks (${hostPort.host})`,
      server: hostPort.host,
      port: hostPort.port,
      method,
      password,
    };
  }

  if (withoutHash.startsWith('trojan://')) {
    const body = withoutHash.slice('trojan://'.length);
    const qIdx = body.indexOf('?');
    const authority = qIdx !== -1 ? body.slice(0, qIdx) : body;
    const queryStr = qIdx !== -1 ? body.slice(qIdx + 1) : '';
    const atIdx = authority.indexOf('@');
    if (atIdx === -1) throw new Error(t('network.error.trojanNoUserInfo'));

    const password = safeDecodeURIComponent(authority.slice(0, atIdx));
    const hostPort = splitHostPort(authority.slice(atIdx + 1));
    if (!password || !hostPort) {
      throw new Error(t('network.error.trojanBadServer'));
    }

    const params = new URLSearchParams(queryStr);
    const alpnRaw = params.get('alpn');

    return {
      protocol: 'trojan',
      label: label || `Trojan (${hostPort.host})`,
      server: hostPort.host,
      port: hostPort.port,
      password,
      transport: params.get('type') || 'tcp',
      security: params.get('security') || 'tls',
      sni: params.get('sni') || params.get('serverName') || params.get('server_name') || params.get('host') || hostPort.host,
      fp: normalizeUtlsFingerprint(params.get('fp') || params.get('fingerprint')),
      alpn: alpnRaw ? alpnRaw.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
      allowInsecure: params.get('allowInsecure') === '1' || params.get('insecure') === '1',
      wsPath: params.get('path') || undefined,
      wsHost: params.get('host') || undefined,
      grpcServiceName: params.get('serviceName') || undefined,
    };
  }

  if (withoutHash.startsWith('vmess://')) {
    const body = withoutHash.slice('vmess://'.length);
    const jsonText = decodeBase64Flexible(body);
    let obj: Record<string, unknown>;
    try {
      obj = JSON.parse(jsonText) as Record<string, unknown>;
    } catch {
      throw new Error(t('network.error.vmessBadJson'));
    }
    const server = String(obj.add || '').trim();
    const port = Number(obj.port);
    const uuid = String(obj.id || '').trim();
    if (!server || !Number.isInteger(port) || port < 1 || port > 65535 || !uuid) {
      throw new Error(t('network.error.vmessBadFields'));
    }
    return {
      protocol: 'vmess',
      label: String(obj.ps || label || `VMess (${server})`),
      server,
      port,
      uuid,
      alterId: Number(obj.aid || 0) || 0,
      security: String(obj.scy || 'auto'),
      transport: String(obj.net || 'tcp'),
      tls: String(obj.tls || '').toLowerCase() === 'tls',
      sni: obj.sni ? String(obj.sni) : obj.host ? String(obj.host) : undefined,
      wsPath: obj.path ? String(obj.path) : undefined,
      wsHost: obj.host ? String(obj.host) : undefined,
      grpcServiceName: obj.path ? String(obj.path) : undefined,
    };
  }

  if (withoutHash.startsWith('hysteria2://') || withoutHash.startsWith('hy2://')) {
    const scheme = withoutHash.startsWith('hy2://') ? 'hy2://' : 'hysteria2://';
    const body = withoutHash.slice(scheme.length);
    const qIdx = body.indexOf('?');
    const authority = qIdx !== -1 ? body.slice(0, qIdx) : body;
    const queryStr = qIdx !== -1 ? body.slice(qIdx + 1) : '';
    const params = new URLSearchParams(queryStr);

    const atIdx = authority.indexOf('@');
    let password = '';
    let hostPart = authority;
    if (atIdx !== -1) {
      password = safeDecodeURIComponent(authority.slice(0, atIdx));
      hostPart = authority.slice(atIdx + 1);
    } else {
      password = params.get('password') || '';
    }
    const hostPort = splitHostPort(hostPart);
    if (!password || !hostPort) {
      throw new Error(t('network.error.hysteria2BadLink'));
    }

    const obfs = (params.get('obfs') || '').trim().toLowerCase();
    const obfsPassword =
      params.get('obfs-password') || params.get('obfs_password') || params.get('obfsPassword') || undefined;
    if (obfs && obfs !== 'salamander') {
      throw new Error(t('network.error.hysteria2OnlySalamander'));
    }
    if (obfs === 'salamander' && !obfsPassword) {
      throw new Error(t('network.error.hysteria2SalamanderNoObfsPassword'));
    }

    const alpnRaw = params.get('alpn');
    const upRaw = Number(params.get('upmbps') || params.get('up') || '');
    const downRaw = Number(params.get('downmbps') || params.get('down') || '');

    return {
      protocol: 'hysteria2',
      label: label || `Hysteria2 (${hostPort.host})`,
      password,
      server: hostPort.host,
      port: hostPort.port,
      sni: params.get('sni') || params.get('serverName') || params.get('server_name') || undefined,
      alpn: alpnRaw ? alpnRaw.split(',').map((item) => item.trim()).filter(Boolean) : undefined,
      allowInsecure: params.get('allowInsecure') === '1' || params.get('insecure') === '1',
      ...(obfs === 'salamander' ? { obfs: 'salamander' as const, obfsPassword } : {}),
      ...(Number.isFinite(upRaw) && upRaw > 0 ? { upMbps: upRaw } : {}),
      ...(Number.isFinite(downRaw) && downRaw > 0 ? { downMbps: downRaw } : {}),
    };
  }

  throw new Error(t('network.error.unsupportedLink'));
}

function safeDecodeURIComponent(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

export function inspectProxyProfileInput(
  profile: Pick<ProxyProfile, 'mode' | 'proxyUrl' | 'uri'>
): ParsedProxySummary {
  if (profile.mode === 'direct') {
    return { valid: true, label: t('network.directConnection') };
  }

  if (profile.mode === 'proxy') {
    const raw = profile.proxyUrl.trim();
    if (!raw) return { valid: false, error: t('network.error.enterProxyAddress') };
    try {
      const url = new URL(raw);
      const proto = url.protocol.replace(':', '').toLowerCase();
      if (!['socks5', 'socks5h', 'socks', 'http', 'https'].includes(proto)) {
        return { valid: false, error: t('network.error.supportedProtocols') };
      }
      const port = Number(url.port || (proto === 'https' ? 443 : proto === 'http' ? 80 : 1080));
      if (!url.hostname || !Number.isInteger(port) || port < 1 || port > 65535) {
        return { valid: false, error: t('network.error.badHostPort') };
      }
      return {
        valid: true,
        protocol: proto.startsWith('socks') ? 'socks5' : (proto as 'http' | 'https'),
        server: url.hostname,
        port,
        label: `${proto.toUpperCase()} (${url.hostname}:${port})`,
      };
    } catch {
      return { valid: false, error: t('network.error.badProxyUrl') };
    }
  }

  try {
    const parsed = parseSingBoxUri(profile.uri);
    if (parsed.protocol === 'vless') {
      return {
        valid: true,
        protocol: 'vless',
        label: parsed.label,
        server: parsed.server,
        port: parsed.port,
        security: parsed.security,
        transport: parsed.transport,
        sni: parsed.sni,
        flow: parsed.flow,
        fp: parsed.fp,
        insecure: Boolean(parsed.allowInsecure),
      };
    }
    if (parsed.protocol === 'trojan') {
      return {
        valid: true,
        protocol: 'trojan',
        label: parsed.label,
        server: parsed.server,
        port: parsed.port,
        security: parsed.security,
        transport: parsed.transport,
        sni: parsed.sni,
        fp: parsed.fp,
        insecure: Boolean(parsed.allowInsecure),
      };
    }
    if (parsed.protocol === 'vmess') {
      return {
        valid: true,
        protocol: 'vmess',
        label: parsed.label,
        server: parsed.server,
        port: parsed.port,
        security: parsed.tls ? 'tls' : 'none',
        transport: parsed.transport,
        sni: parsed.sni,
      };
    }
    if (parsed.protocol === 'hysteria2') {
      return {
        valid: true,
        protocol: 'hysteria2',
        label: parsed.label,
        server: parsed.server,
        port: parsed.port,
        security: 'tls',
        transport: 'udp',
        sni: parsed.sni,
        insecure: Boolean(parsed.allowInsecure),
      };
    }
    return {
      valid: true,
      protocol: 'shadowsocks',
      label: parsed.label,
      server: parsed.server,
      port: parsed.port,
      security: parsed.method,
      transport: 'tcp',
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : t('network.error.parseFailed'),
    };
  }
}

const SUPPORTED_NODE_SCHEMES = ['vless://', 'ss://', 'trojan://', 'vmess://', 'hysteria2://', 'hy2://'];
const SUPPORTED_DIRECT_SCHEMES = ['socks5://', 'socks5h://', 'socks://', 'http://', 'https://'];

export function parseMultipleProxyLinks(
  rawText: string,
  defaultLocalPort = 17890,
  subscriptionUrl?: string
): ProxyProfile[] {
  let content = rawText.trim();
  if (!content) return [];

  const hasDirectScheme = (text: string) =>
    [...SUPPORTED_NODE_SCHEMES, ...SUPPORTED_DIRECT_SCHEMES].some((s) =>
      text.toLowerCase().includes(s)
    );

  // If the subscription body is base64-encoded, decode it first
  if (!hasDirectScheme(content)) {
    try {
      const decoded = decodeBase64Flexible(content);
      if (hasDirectScheme(decoded)) {
        content = decoded;
      }
    } catch {
      // Not base64
    }
  }

  const lines = content
    .split(/[\r\n]+/)
    .map((l) => normalizeProxyUriInput(l))
    .filter(Boolean);

  const profiles: ProxyProfile[] = [];
  const baseTs = Date.now();

  lines.forEach((line, idx) => {
    const lower = line.toLowerCase();
    if (SUPPORTED_NODE_SCHEMES.some((s) => lower.startsWith(s))) {
      try {
        const parsed = parseSingBoxUri(line);
        profiles.push({
          id: `imp-${baseTs}-${idx}`,
          name: parsed.label,
          mode: 'singbox-uri',
          proxyUrl: '',
          uri: line,
          localPort: defaultLocalPort,
          ...(subscriptionUrl ? { subscriptionUrl } : {}),
        });
      } catch {
        // Skip invalid node line
      }
    } else if (SUPPORTED_DIRECT_SCHEMES.some((s) => lower.startsWith(s))) {
      const check = inspectProxyProfileInput({
        mode: 'proxy',
        proxyUrl: line,
        uri: '',
      });
      if (check.valid) {
        profiles.push({
          id: `imp-${baseTs}-${idx}`,
          name: check.label || t('network.proxyName', { index: idx + 1 }),
          mode: 'proxy',
          proxyUrl: line,
          uri: '',
          localPort: defaultLocalPort,
          ...(subscriptionUrl ? { subscriptionUrl } : {}),
        });
      }
    }
  });

  return profiles;
}

/**
 * Режим совместимости sing-box (поля проверены по документации 1.14.9):
 * tls.fragment (+fallback delay), tls.record_fragment, outbound.multiplex.enabled,
 * outbound.tcp_fast_open. Отдельного поля «не переиспользовать соединения» у
 * outbound нет (disable_tcp_keep_alive — это OS keepalive-пробы, другая семантика),
 * поэтому оно сюда не маппится: свежие соединения после смены сети обеспечивает
 * само приложение (destroy агентов при apply и на каждый повтор проверки).
 */
export interface SingBoxCompatOptions {
  tlsFragment?: boolean;
  recordFragment?: boolean;
  disableMultiplex?: boolean;
  disableTcpFastOpen?: boolean;
  /** Отпечаток uTLS из профиля пользователя; перекрывает fp ссылки, если задан. */
  utlsFingerprint?: string;
}

/** Опции генератора из профиля; для direct/proxy sing-box не используется — пусто. */
export function singBoxOptionsForProfile(
  profile: Pick<ProxyProfile, 'mode' | 'tlsFragment' | 'recordFragment' | 'disableMultiplex' | 'disableTcpFastOpen' | 'utlsFingerprint'>
): SingBoxCompatOptions | undefined {
  if (profile.mode !== 'singbox-uri') return undefined;
  const options: SingBoxCompatOptions = {
    ...(profile.tlsFragment ? { tlsFragment: true } : {}),
    ...(profile.recordFragment ? { recordFragment: true } : {}),
    ...(profile.disableMultiplex ? { disableMultiplex: true } : {}),
    ...(profile.disableTcpFastOpen ? { disableTcpFastOpen: true } : {}),
    ...(profile.utlsFingerprint ? { utlsFingerprint: profile.utlsFingerprint } : {}),
  };
  return Object.keys(options).length ? options : undefined;
}

export function generateSingBoxConfig(
  rawUri: string,
  localPort: number,
  // IP сервера, определённый приложением до запуска sing-box (см. serverResolve):
  // в outbound.server уходит он, а TLS SNI и WS/HTTP-upgrade Host остаются
  // исходным доменом — иначе сломанный системный DNS убьёт подключение ещё
  // до хэндшейка, а проверка сертификата по IP не пройдёт.
  resolvedServer?: string,
  options?: SingBoxCompatOptions
): Record<string, unknown> {
  const parsed = parseSingBoxUri(rawUri);
  // Ручной выбор отпечатка из профиля перекрывает fp ссылки (только по действию пользователя).
  const fpOverride = options?.utlsFingerprint ? normalizeUtlsFingerprint(options.utlsFingerprint) : undefined;
  const server = resolvedServer || parsed.server;
  const transportHost = ('wsHost' in parsed ? parsed.wsHost : undefined) || (resolvedServer ? parsed.server : undefined);
  let outbound: Record<string, unknown>;

  if (parsed.protocol === 'vless') {
    const tls: Record<string, unknown> | undefined =
      parsed.security === 'tls' || parsed.security === 'reality'
        ? {
            enabled: true,
            server_name: parsed.sni || parsed.server,
            insecure: Boolean(parsed.allowInsecure),
            ...(parsed.alpn ? { alpn: parsed.alpn } : {}),
            ...((fpOverride || parsed.fp)
              ? {
                  utls: {
                    enabled: true,
                    fingerprint: fpOverride || parsed.fp,
                  },
                }
              : {}),
            ...(parsed.security === 'reality'
              ? {
                  reality: {
                    enabled: true,
                    public_key: parsed.pbk,
                    ...(parsed.sid ? { short_id: parsed.sid } : {}),
                  },
                }
              : {}),
          }
        : undefined;

    let transport: Record<string, unknown> | undefined;
    if (parsed.transport === 'ws') {
      transport = {
        type: 'ws',
        path: parsed.wsPath || '/',
        ...(transportHost ? { headers: { Host: transportHost } } : {}),
      };
    } else if (parsed.transport === 'grpc') {
      transport = {
        type: 'grpc',
        service_name: parsed.grpcServiceName || 'grpc',
      };
    } else if (parsed.transport === 'httpupgrade') {
      transport = {
        type: 'httpupgrade',
        path: parsed.wsPath || '/',
        ...(transportHost ? { host: transportHost } : {}),
      };
    }

    outbound = {
      type: 'vless',
      tag: 'proxy',
      server,
      server_port: parsed.port,
      uuid: parsed.uuid,
      ...(parsed.flow ? { flow: parsed.flow } : {}),
      ...(tls ? { tls } : {}),
      ...(transport ? { transport } : {}),
    };
  } else if (parsed.protocol === 'shadowsocks') {
    outbound = {
      type: 'shadowsocks',
      tag: 'proxy',
      server,
      server_port: parsed.port,
      method: parsed.method,
      password: parsed.password,
    };
  } else if (parsed.protocol === 'hysteria2') {
    outbound = {
      type: 'hysteria2',
      tag: 'proxy',
      server,
      server_port: parsed.port,
      password: parsed.password,
      ...(parsed.upMbps ? { up_mbps: parsed.upMbps } : {}),
      ...(parsed.downMbps ? { down_mbps: parsed.downMbps } : {}),
      ...(parsed.obfs === 'salamander'
        ? { obfs: { type: 'salamander', password: parsed.obfsPassword } }
        : {}),
      tls: {
        enabled: true,
        server_name: parsed.sni || parsed.server,
        insecure: Boolean(parsed.allowInsecure),
        ...(parsed.alpn ? { alpn: parsed.alpn } : {}),
      },
    };
  } else if (parsed.protocol === 'vmess') {
    let transport: Record<string, unknown> | undefined;
    if (parsed.transport === 'ws') {
      transport = {
        type: 'ws',
        path: parsed.wsPath || '/',
        ...(transportHost ? { headers: { Host: transportHost } } : {}),
      };
    } else if (parsed.transport === 'grpc') {
      transport = {
        type: 'grpc',
        service_name: parsed.grpcServiceName || 'grpc',
      };
    }
    outbound = {
      type: 'vmess',
      tag: 'proxy',
      server,
      server_port: parsed.port,
      uuid: parsed.uuid,
      security: parsed.security || 'auto',
      alter_id: parsed.alterId || 0,
      ...(parsed.tls
        ? {
            tls: {
              enabled: true,
              server_name: parsed.sni || parsed.server,
            },
          }
        : {}),
      ...(transport ? { transport } : {}),
    };
  } else {
    let transport: Record<string, unknown> | undefined;
    if (parsed.transport === 'ws') {
      transport = {
        type: 'ws',
        path: parsed.wsPath || '/',
        ...(transportHost ? { headers: { Host: transportHost } } : {}),
      };
    } else if (parsed.transport === 'grpc') {
      transport = {
        type: 'grpc',
        service_name: parsed.grpcServiceName || 'grpc',
      };
    }

    outbound = {
      type: 'trojan',
      tag: 'proxy',
      server,
      server_port: parsed.port,
      password: parsed.password,
      ...(parsed.security !== 'none'
        ? {
            tls: {
              enabled: true,
              server_name: parsed.sni || parsed.server,
              insecure: Boolean(parsed.allowInsecure),
              ...(parsed.alpn ? { alpn: parsed.alpn } : {}),
              ...((fpOverride || parsed.fp)
                ? {
                    utls: {
                      enabled: true,
                      fingerprint: fpOverride || parsed.fp,
                    },
                  }
                : {}),
            },
          }
        : {}),
      ...(transport ? { transport } : {}),
    };
  }

  // Режим совместимости (только TCP-протоколы; у hysteria2/QUIC фрагментация
  // TLS-рукопожатия и tcp_fast_open неприменимы). insecureness не трогаем:
  // проверка сертификата остаётся как была.
  if (parsed.protocol !== 'hysteria2') {
    if (options?.disableTcpFastOpen) outbound.tcp_fast_open = false;
    if (options?.disableMultiplex) outbound.multiplex = { enabled: false };
    const tlsOut = outbound.tls as Record<string, unknown> | undefined;
    if (tlsOut) {
      if (options?.tlsFragment) {
        tlsOut.fragment = 'segment';
        tlsOut.fragment_fallback_delay = '500ms';
      }
      if (options?.recordFragment) tlsOut.record_fragment = true;
    }
  }

  return {
    log: {
      level: 'warn',
      timestamp: true,
    },
    // Внутренние разрешения sing-box — не только через молчащий системный DNS:
    // default_domain_resolver (см. route) смотрит в публичные резолверы.
    // Домены назначений через прокси локально не разрешаются: resolve-правил
    // нет, final outbound получает домен как есть (разрешает сервер прокси).
    dns: {
      servers: [
        { type: 'local', tag: 'local-dns' },
        { type: 'udp', tag: 'remote-dns', server: '1.1.1.1' },
        { type: 'udp', tag: 'remote-dns-2', server: '8.8.8.8' },
      ],
    },
    inbounds: [
      {
        type: 'mixed',
        tag: 'mixed-in',
        listen: '127.0.0.1',
        listen_port: localPort,
      },
    ],
    outbounds: [
      outbound,
      {
        type: 'direct',
        tag: 'direct',
      },
    ],
    route: {
      rules: [
        {
          ip_is_private: true,
          outbound: 'direct',
        },
      ],
      default_domain_resolver: 'remote-dns',
      final: 'proxy',
    },
  };
}
