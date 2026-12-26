import dns from 'node:dns';
import { Resolver } from 'node:dns/promises';

/**
 * Разрешение доменного адреса сервера прокси в IP силами приложения.
 *
 * Зачем: если системный DNS в окружении пользователя сломан/висит,
 * sing-box сам не может разрезолвить имя своего же outbound-сервера
 * и каждое соединение умирает по таймауту. Приложение определяет IP
 * заранее (системный резолвер → публичные по очереди), и в конфиг
 * sing-box уходит IP; SNI/Host остаются исходным доменом.
 *
 * Порядок: системный dns.lookup (3 с) → 1.1.1.1 → 1.0.0.1 → 8.8.8.8 →
 * 77.88.8.8 → 9.9.9.9, записи A и AAAA, IPv4 предпочтительнее IPv6.
 * Успешный результат кэшируется на 10 минут; сброс — clearProxyServerCache()
 * (переключение сети ОС / применение настроек).
 */

export interface ProxyServerResolution {
  host: string;
  address: string;
  family: 4 | 6;
  /** 'system' | IP резолвера, ответившего первым. */
  resolver: string;
}

export interface ServerResolveDeps {
  lookupAll: (host: string, timeoutMs: number) => Promise<Array<{ address: string; family: number }>>;
  resolveWith: (server: string, host: string, record: 'A' | 'AAAA', timeoutMs: number) => Promise<string[]>;
}

export const SYSTEM_TIMEOUT_MS = 3000;
export const FALLBACK_TIMEOUT_MS = 2000;
export const FALLBACK_SERVERS = ['1.1.1.1', '1.0.0.1', '8.8.8.8', '77.88.8.8', '9.9.9.9'] as const;
export const SERVER_RESOLVE_CACHE_TTL_MS = 10 * 60 * 1000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`DNS lookup timed out after ${timeoutMs} ms`)), timeoutMs);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

const defaultDeps: ServerResolveDeps = {
  lookupAll: (host, timeoutMs) =>
    withTimeout(
      new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
        dns.lookup(host, { all: true, verbatim: true }, (error, addresses) =>
          error ? reject(error) : resolve(addresses)
        );
      }),
      timeoutMs
    ),
  resolveWith: async (server, host, record, timeoutMs) => {
    const resolver = new Resolver({ timeout: timeoutMs, tries: 1 });
    resolver.setServers([server]);
    return record === 'A' ? resolver.resolve4(host) : resolver.resolve6(host);
  },
};

interface CacheEntry {
  value: ProxyServerResolution;
  expires: number;
}

const cache = new Map<string, CacheEntry>();

/** Сброс кэша разрешённых адресов серверов прокси (событие сети / новый apply). */
export function clearProxyServerCache(): void {
  cache.clear();
}

async function resolveViaFallbacks(
  host: string,
  deps: ServerResolveDeps,
  systemAddresses: Array<{ address: string; family: number }>
): Promise<ProxyServerResolution | null> {
  // Фаза 1 — IPv4: системный ответ, затем A у каждого публичного резолвера по очереди.
  const systemV4 = systemAddresses.find((a) => a.family === 4);
  if (systemV4) return { host, address: systemV4.address, family: 4, resolver: 'system' };
  for (const server of FALLBACK_SERVERS) {
    const addresses = await deps.resolveWith(server, host, 'A', FALLBACK_TIMEOUT_MS).catch(() => [] as string[]);
    if (addresses[0]) return { host, address: addresses[0], family: 4, resolver: server };
  }
  // Фаза 2 — IPv6: системный ответ, затем AAAA по очереди.
  const systemV6 = systemAddresses.find((a) => a.family === 6);
  if (systemV6) return { host, address: systemV6.address, family: 6, resolver: 'system' };
  for (const server of FALLBACK_SERVERS) {
    const addresses = await deps.resolveWith(server, host, 'AAAA', FALLBACK_TIMEOUT_MS).catch(() => [] as string[]);
    if (addresses[0]) return { host, address: addresses[0], family: 6, resolver: server };
  }
  return null;
}

/**
 * Определить IP адреса сервера прокси. null — ни системный,
 * ни публичные резолверы не ответили (sing-box в этом случае не запускаем).
 */
export async function resolveProxyServer(
  host: string,
  deps: ServerResolveDeps = defaultDeps
): Promise<ProxyServerResolution | null> {
  const key = host.toLowerCase();
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;

  const systemAddresses = await deps.lookupAll(host, SYSTEM_TIMEOUT_MS).catch(() => []);
  const resolved = await resolveViaFallbacks(host, deps, systemAddresses);
  if (resolved) {
    cache.set(key, { value: resolved, expires: Date.now() + SERVER_RESOLVE_CACHE_TTL_MS });
  }
  return resolved;
}
