import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ visit: vi.fn(), get: vi.fn(), flush: vi.fn(), clear: vi.fn() }));
vi.mock('electron', () => ({ session: { fromPartition: () => ({ cookies: { get: mocks.get, flushStore: mocks.flush, remove: mocks.clear }, clearStorageData: mocks.clear }) } }));
vi.mock('../src/main/soundcloud/sessionMaintenance', async importOriginal => ({
  ...await importOriginal<object>(), visitForSession: mocks.visit,
}));
import { SoundCloudAuth } from '../src/main/soundcloud/auth';
import { cookieDiagnostic } from '../src/main/soundcloud/sessionMaintenance';
import type { AppStore } from '../src/main/store';
import type { SoundCloudApi } from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';
function fixture(enabled = false) {
  let token: string | null = 'OLD_SECRET_ACCESS_TOKEN';
  let user: { id: number; username: string } | null = { id: 1, username: 'User' };
  let hash: string | undefined;
  const store = { getOAuthToken: () => token, getUserProfile: () => user, getDemoMode: () => false,
    getSettings: () => ({ keepSessionAlive: enabled }), getSessionCookieHash: () => hash,
    setSessionCookieHash: (next: string) => { hash = next; },
    setOAuthToken: vi.fn((next: string | null) => { token = next; }), setUserProfile: vi.fn((next: typeof user) => { user = next; }) };
  const api = { getMe: vi.fn(async () => ({ id: 1, username: 'User' })), getLikedTrackIds: async () => [], getRepostedTrackIds: async () => [], getFollowingUserIds: async () => [] };
  const log = vi.fn();
  const auth = new SoundCloudAuth(store as unknown as AppStore, api as unknown as SoundCloudApi, { hasClientId: () => true } as ClientIdService, undefined, log);
  return { auth, api, store, log };
}
beforeEach(() => {
  vi.clearAllMocks(); mocks.get.mockResolvedValue([]); mocks.flush.mockResolvedValue(undefined); mocks.clear.mockResolvedValue(undefined); mocks.visit.mockResolvedValue(null);
});
describe('opt-in session maintenance', () => {
  it('does nothing when disabled, including after all candidates return 401', async () => {
    const { auth, api } = fixture(); api.getMe.mockRejectedValue(new Error('HTTP 401'));
    expect(await auth.maintainSession()).toBe(false); await auth.getAuthState();
    expect(mocks.visit).not.toHaveBeenCalled(); expect(mocks.flush).not.toHaveBeenCalled();
  });
  it('does not launch the site for network failures', async () => {
    const { auth, api } = fixture(true); api.getMe.mockRejectedValue(new Error('timeout'));
    await auth.getAuthState(); expect(mocks.visit).not.toHaveBeenCalled();
  });
  it('attempts once after all 401s, validates and retries', async () => {
    const { auth, api, store } = fixture(true);
    api.getMe.mockRejectedValueOnce(new Error('HTTP 401'));
    mocks.visit.mockResolvedValue('NEW_SECRET_ACCESS_TOKEN');
    expect((await auth.getAuthState()).isAuthenticated).toBe(true);
    expect(mocks.visit).toHaveBeenCalledTimes(1); expect(mocks.flush).toHaveBeenCalledTimes(1);
    expect(store.setOAuthToken).toHaveBeenCalledWith('NEW_SECRET_ACCESS_TOKEN');
  });
  it('explicit logout clears cookies and localStorage in the app partition', async () => {
    const { auth, store } = fixture(true);
    await auth.logout();
    expect(mocks.clear).toHaveBeenCalledWith({ storages: ['cookies', 'localstorage'] });
    expect(store.getOAuthToken()).toBeNull();
    expect(store.getUserProfile()).toBeNull();
  });
  it('ignores the result if logout occurs while visiting the site', async () => {
    const { auth, api, store } = fixture(true);
    let finish!: (token: string) => void;
    mocks.visit.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const pending = auth.maintainSession(); await auth.logout(); finish('NEW_SECRET_ACCESS_TOKEN');
    expect(await pending).toBe(false); expect(api.getMe).not.toHaveBeenCalled(); expect(store.getOAuthToken()).toBeNull();
  });
  it('ignores logout during /me validation', async () => {
    const { auth, api, store } = fixture(true); mocks.visit.mockResolvedValue('NEW_SECRET_ACCESS_TOKEN');
    let finish!: (user: { id: number; username: string }) => void;
    api.getMe.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const pending = auth.maintainSession(); await Promise.resolve(); await auth.logout(); finish({ id: 1, username: 'User' });
    expect(await pending).toBe(false); expect(store.getOAuthToken()).toBeNull(); expect(mocks.flush).not.toHaveBeenCalled();
  });
  it('does not switch profiles on account mismatch', async () => {
    const { auth, api, store } = fixture(true); mocks.visit.mockResolvedValue('OTHER_SECRET_ACCESS_TOKEN');
    api.getMe.mockResolvedValue({ id: 2, username: 'Other' });
    expect(await auth.maintainSession()).toBe(false); expect(store.setOAuthToken).not.toHaveBeenCalled(); expect(store.setUserProfile).not.toHaveBeenCalled();
  });
  it('serializes concurrent maintenance attempts', async () => {
    const { auth } = fixture(true); let finish!: (token: null) => void;
    mocks.visit.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const first = auth.maintainSession(), second = auth.maintainSession(); finish(null);
    await Promise.all([first, second]); expect(mocks.visit).toHaveBeenCalledTimes(1);
  });
  it('logs only whitelisted metadata even when an error contains secrets', async () => {
    const { auth, api, log } = fixture();
    mocks.get.mockResolvedValue([{ name: 'oauth_token', value: 'COOKIE_SECRET_ACCESS_TOKEN', expirationDate: 2000000000, httpOnly: true, secure: true }]);
    api.getMe.mockRejectedValue(new Error('HTTP 401 Authorization: Bearer OLD_SECRET_ACCESS_TOKEN Cookie: COOKIE_SECRET_ACCESS_TOKEN'));
    await auth.getAuthState();
    const logs = log.mock.calls.flat().join('\n');
    expect(logs).not.toMatch(/OLD_SECRET|COOKIE_SECRET|Authorization|Bearer|Cookie:/);
    expect(logs).toContain('"status":401'); expect(logs).toContain('"order":["cookie","store"]');
    expect(logs).toContain('"expirationDate":"2033-05-18T03:33:20.000Z"');
    const metadata = cookieDiagnostic({ value: 'secret' }); expect(metadata.expirationDate).toBe('session'); expect(metadata.hashSuffix).toHaveLength(4);
  });
});
