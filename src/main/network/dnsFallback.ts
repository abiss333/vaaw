import dns from 'node:dns';
import { Resolver } from 'node:dns/promises';
let enabled = false;
export function setCloudflareDnsEnabled(value: boolean) { enabled = value; }
const resolver = new Resolver({ timeout: 2000, tries: 1 });
resolver.setServers(['1.1.1.1', '1.0.0.1']);
const cache = new Map<string, { address: string; expires: number }>();
/** Сброс кэша DNS-fallback (вызывается при каждом применении сетевых настроек и при переключении сети ОС). */
export function clearDnsFallbackCache(): void { cache.clear(); }
/** DNS fallback only for direct requests and only after the system resolver fails. */
export const directLookup: typeof dns.lookup = ((hostname: string, options: dns.LookupOptions, callback: (...args: any[]) => void) => {
  dns.lookup(hostname, options, (error, address, family) => {
    if (!error || !enabled || !['ENOTFOUND', 'EAI_AGAIN'].includes(error.code || '')) {
      callback(error, address, family); return;
    }
    const cached = cache.get(hostname);
    const query = cached && cached.expires > Date.now() ? Promise.resolve(cached.address) : resolver.resolve4(hostname).then((addresses) => {
      if (!addresses[0]) throw error;
      if (cache.size >= 100) cache.clear();
      cache.set(hostname, { address: addresses[0], expires: Date.now() + 60000 });
      return addresses[0];
    });
    void query.then((ip) => {
      if (options.all) callback(null, [{ address: ip, family: 4 }]);
      else callback(null, ip, 4);
    }).catch(() => callback(error, address, family));
  });
}) as typeof dns.lookup;
