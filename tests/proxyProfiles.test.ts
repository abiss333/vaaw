import { describe, expect, it } from 'vitest';
import { removeProxyProfile } from '../src/shared/proxyProfiles';
import type { AppSettings, ProxyProfile } from '../src/shared/types';
const profile = (id: string) => ({ id, name: id, mode: 'proxy', uri: '', proxyUrl: 'socks5://127.0.0.1:1080', localPort: 17890 } as ProxyProfile);
const settings = () => ({ activeProfileId: 'a', profiles: [profile('a'), profile('b')] } as AppSettings);
describe('safe proxy profile deletion', () => {
  it('moves selection to a remaining profile', () => {
    const next = removeProxyProfile(settings(), 'a');
    expect(next.activeProfileId).toBe('b'); expect(next.profiles).toHaveLength(1);
  });
  it('survives repeated deletion of the same profile', () => {
    const first = removeProxyProfile(settings(), 'a');
    expect(removeProxyProfile(first, 'a')).toBe(first);
  });
  it('creates direct profile when successive deletions empty the list', () => {
    const next = removeProxyProfile(removeProxyProfile(settings(), 'a'), 'b');
    expect(next.profiles[0].mode).toBe('direct'); expect(next.activeProfileId).toBe(next.profiles[0].id);
  });
  it('preserves selection when deleting an unrelated profile', () => {
    expect(removeProxyProfile(settings(), 'b').activeProfileId).toBe('a');
  });
});
