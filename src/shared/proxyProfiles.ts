import type { AppSettings, ProxyProfile } from './types';
import { parseSingBoxUri } from './proxyParser';
import { t } from '../i18n';
/** Functional state updates make repeated deletion safe even before React re-renders. */
export function removeProxyProfile(settings: AppSettings, id: string): AppSettings {
  const remaining = settings.profiles.filter((profile) => profile.id !== id);
  if (remaining.length === settings.profiles.length) return settings;
  const profiles = remaining.length ? remaining : [{ id: 'direct', name: t('network.directProfileName'), mode: 'direct' as const, uri: '', proxyUrl: '', localPort: 17890 }];
  return { ...settings, profiles, activeProfileId: profiles.some((profile) => profile.id === settings.activeProfileId) ? settings.activeProfileId : profiles[0].id };
}

// Исторические авто-имена (русская эпоха конфига хранится в \uXXXX — сырых кириллических строк в исходнике нет).
const LEGACY_RU_NAMES = '\u0441\u0441\u044b\u043b\u043a\u0430 \u043f\u0440\u043e\u0432\u0430\u0439\u0434\u0435\u0440\u0430|\u043d\u0430\u043f\u0440\u044f\u043c\u0443\u044e|\u043d\u0430\u043f\u0440\u044f\u043c\u0443\u044e (\u0431\u0435\u0437 \u043f\u0440\u043e\u043a\u0441\u0438)|\u043f\u0440\u044f\u043c\u043e\u0435 \u043f\u043e\u0434\u043a\u043b\u044e\u0447\u0435\u043d\u0438\u0435|\u0445\u043e\u0441\u0442 \u043f\u043e\u0434\u043f\u0438\u0441\u043a\u0438|\u0441\u0435\u0440\u0432\u0435\u0440'.split('|');
const GENERIC_PROFILE_NAMES = new Set([
  '',
  ...LEGACY_RU_NAMES,
  'provider link',
  'direct',
  'direct connection',
  'subscription host',
  'server',
]);

const DIRECT_PROFILE_NAME = (): string => t('network.directProfileName');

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
  if (/^(\u0441\u0435\u0440\u0432\u0435\u0440|server) #\d+$/.test(trimmed)) return true;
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
      base = DIRECT_PROFILE_NAME();
    } else {
      const host = hostOfProfile(profile);
      const generic = isGenericName(profile.name);
      if (generic) {
        base = host || profile.name.trim() || t('network.proxyFallbackName');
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
