import type { AppSettings, ProxyProfile } from './types';
import { parseSingBoxUri } from './proxyParser';
/** Functional state updates make repeated deletion safe even before React re-renders. */
export function removeProxyProfile(settings: AppSettings, id: string): AppSettings {
  const remaining = settings.profiles.filter((profile) => profile.id !== id);
  if (remaining.length === settings.profiles.length) return settings;
  const profiles = remaining.length ? remaining : [{ id: 'direct', name: 'Напрямую (без прокси)', mode: 'direct' as const, uri: '', proxyUrl: '', localPort: 17890 }];
  return { ...settings, profiles, activeProfileId: profiles.some((profile) => profile.id === settings.activeProfileId) ? settings.activeProfileId : profiles[0].id };
}

const GENERIC_PROFILE_NAMES = new Set([
  '',
  'ссылка провайдера',
  'напрямую',
  'напрямую (без прокси)',
  'прямое подключение',
  'хост подписки',
  'сервер',
]);

const DIRECT_PROFILE_NAME = 'Напрямую (без прокси)';

/** Извлекает хост узла (для имени по умолчанию). */
function hostOfProfile(profile: ProxyProfile): string | null {
  try {
    if (profile.mode === 'proxy') {
      const raw = profile.proxyUrl.trim();
      if (!raw) return null;
      return new URL(raw).hostname || null;
    }
    const uri = profile.uri.trim();
    if (uri) {
      const parsed = parseSingBoxUri(uri);
      return parsed.server || null;
    }
  } catch {
    return null;
  }
  return null;
}

const isGenericName = (name: string): boolean => {
  const trimmed = name.trim().toLowerCase();
  if (GENERIC_PROFILE_NAMES.has(trimmed)) return true;
  if (/^сервер #\d+$/.test(trimmed)) return true;
  return false;
};

/**
 * Имена профилей по умолчанию — по хосту узла (sp.netgridflow.com);
 * «Напрямую…» — только для прямого подключения. Дубликаты нумеруются (#2, #3…).
 * Пользовательские (несущие смысл) имена сохраняются.
 */
export function normalizeProxyProfileNames(profiles: ProxyProfile[]): ProxyProfile[] {
  const seen = new Map<string, number>();
  return profiles.map((profile) => {
    let base: string;
    if (profile.mode === 'direct') {
      base = DIRECT_PROFILE_NAME;
    } else {
      const host = hostOfProfile(profile);
      const generic = isGenericName(profile.name);
      if (generic) {
        base = host || profile.name.trim() || 'Прокси';
      } else {
        base = profile.name.trim();
      }
    }
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const name = count === 0 ? base : `${base} #${count + 1}`;
    return name === profile.name ? profile : { ...profile, name };
  });
}
