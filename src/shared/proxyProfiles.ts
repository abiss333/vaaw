import type { AppSettings } from './types';
/** Functional state updates make repeated deletion safe even before React re-renders. */
export function removeProxyProfile(settings: AppSettings, id: string): AppSettings {
  const remaining = settings.profiles.filter((profile) => profile.id !== id);
  if (remaining.length === settings.profiles.length) return settings;
  const profiles = remaining.length ? remaining : [{ id: 'direct', name: 'Напрямую (без прокси)', mode: 'direct' as const, uri: '', proxyUrl: '', localPort: 17890 }];
  return { ...settings, profiles, activeProfileId: profiles.some((profile) => profile.id === settings.activeProfileId) ? settings.activeProfileId : profiles[0].id };
}
