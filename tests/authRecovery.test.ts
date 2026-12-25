import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), setProxy: vi.fn(), stop: vi.fn(), start: vi.fn(), getActivePort: vi.fn(() => 17890 as number | null) }));
vi.mock('electron', () => ({
  app: { on: vi.fn() },
  session: { defaultSession: { setProxy: mocks.setProxy }, fromPartition: () => ({
    cookies: { get: mocks.get, set: mocks.set, flushStore: async () => undefined }, setProxy: mocks.setProxy,
  }) },
}));
vi.mock('../src/main/network/singboxManager', () => ({
  findSingBoxBinary: () => ({ found: true }), waitForTcpPort: async () => true,
  SingBoxManager: class { stop = mocks.stop; start = mocks.start; getLogs() { return []; } getActivePort() { return mocks.getActivePort(); } isRunning() { return true; } },
}));
import { SoundCloudAuth } from '../src/main/soundcloud/auth';
import { ProxyManager } from '../src/main/network/proxyManager';
import * as http from '../src/main/network/httpClient';
import type { AppStore } from '../src/main/store';
import type { SoundCloudApi } from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';
import type { AppSettings } from '../src/shared/types';

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  mocks.get.mockResolvedValue([]); mocks.set.mockResolvedValue(undefined);
  mocks.setProxy.mockResolvedValue(undefined); mocks.stop.mockResolvedValue(undefined);
  mocks.getActivePort.mockReturnValue(17890);
  mocks.start.mockResolvedValue({ endpoint: 'socks5h://127.0.0.1:17890' });
});
function authFixture() {
  let token = 'old'; let user = { id: 1, username: 'User' };
  const store = {
    getDemoMode: () => false, getOAuthToken: () => token, getUserProfile: () => user,
    setOAuthToken: vi.fn((next: string) => { token = next; }),
    setUserProfile: vi.fn((next: typeof user) => { user = next; }), setDemoMode: vi.fn(),
  };
  const api = {
    getMe: vi.fn(async (_token?: string) => user), getLikedTrackIds: vi.fn(async () => [10]),
    getRepostedTrackIds: vi.fn(async () => []), getFollowingUserIds: vi.fn(async () => [] as number[]),
  };
  const auth = new SoundCloudAuth(store as unknown as AppStore, api as unknown as SoundCloudApi,
    { hasClientId: () => true } as ClientIdService);
  return { auth, store, api };
}
describe('startup authorization', () => {
  it('validates and replaces a rotated session token on first launch', async () => {
    mocks.get.mockResolvedValue([{ value: 'new' }]);
    const { auth, api, store } = authFixture();
    expect((await auth.getAuthState()).isAuthenticated).toBe(true);
    expect(api.getMe).toHaveBeenCalledWith('new');
    expect(store.setOAuthToken).toHaveBeenCalledWith('new');
  });
  it('validates the saved token even when a cached profile exists', async () => {
    const { auth, api } = authFixture();
    await auth.getAuthState(); expect(api.getMe).toHaveBeenCalledWith('old');
  });
  it('keeps credentials on network failure', async () => {
    const { auth, api, store } = authFixture();
    api.getMe.mockRejectedValue(new Error('Socks5 proxy rejected connection - Failure'));
    const state = await auth.getAuthState();
    expect(state.isAuthenticated).toBe(true); expect(state.error).toContain('Socks5');
    expect(store.setOAuthToken).not.toHaveBeenCalled();
  });
  it('marks rejected credentials unauthenticated without deleting them', async () => {
    const { auth, api, store } = authFixture();
    api.getMe.mockRejectedValue(new Error('SoundCloud API HTTP 401: Войдите заново'));
    expect((await auth.getAuthState()).isAuthenticated).toBe(false);
    expect(store.setOAuthToken).not.toHaveBeenCalled();
  });
  it('does not silently switch to a different account from cookies', async () => {
    mocks.get.mockResolvedValue([{ value: 'other-account' }]);
    const { auth, api, store } = authFixture();
    api.getMe.mockImplementation(async () => ({ id: 2, username: 'Other' }));
    await auth.getAuthState(); expect(store.setOAuthToken).not.toHaveBeenCalled();
  });
  it('deduplicates concurrent startup checks', async () => {
    const { auth, api } = authFixture();
    await Promise.all([auth.getAuthState(), auth.getAuthState()]);
    expect(api.getMe).toHaveBeenCalledTimes(1);
  });
});
describe('browser login adoption', () => {
  it('preserves official access-cookie persistence after browser login', async () => {
    const { auth, store } = authFixture();
    mocks.get.mockResolvedValue([{ value: 'official-token', expirationDate: 1900000000 }]);
    await auth.loginWithToken('official-token');
    expect(store.setOAuthToken).toHaveBeenCalledWith('official-token');
    expect(mocks.set).not.toHaveBeenCalled();
  });
  it('does not commit a validated login after the window was cancelled', async () => {
    const { auth, store } = authFixture();
    await expect(auth.loginWithToken('new', () => false)).rejects.toThrow('отменён');
    expect(store.setOAuthToken).not.toHaveBeenCalled();
    expect(store.setUserProfile).not.toHaveBeenCalled();
  });
});
describe('fast restoration and bounded session recovery', () => {
  it('returns cached account without any network validation', () => {
    const { auth, api } = authFixture();
    expect(auth.getCachedAuthState()).toMatchObject({ isAuthenticated: true, user: { id: 1 } });
    expect(api.getMe).not.toHaveBeenCalled();
    expect(api.getLikedTrackIds).not.toHaveBeenCalled();
  });
  it('does not wait for paginated IDs before returning validated auth', async () => {
    const { auth, api } = authFixture();
    api.getLikedTrackIds.mockReturnValue(new Promise(() => undefined));
    expect((await auth.getAuthState(true)).isAuthenticated).toBe(true);
  });
  it('coalesces concurrent protected requests into a single validation', async () => {
    const { auth, api } = authFixture();
    await Promise.all(Array.from({ length: 12 }, () => auth.ensureSession()));
    expect(api.getMe).toHaveBeenCalledTimes(1);
    await auth.ensureSession(); expect(api.getMe).toHaveBeenCalledTimes(1);
  });
  it('does not restart expensive ID synchronization on each focus event', async () => {
    const { auth, api } = authFixture();
    await auth.getAuthState(true);
    await Promise.resolve();
    await auth.getAuthState(true);
    expect(api.getLikedTrackIds).toHaveBeenCalledTimes(1);
  });
  it('does not cache a transient (non-401) getMe failure: the next protected request revalidates', async () => {
    const { auth, api } = authFixture();
    api.getMe.mockRejectedValueOnce(new Error('Socks5 proxy rejected connection - Failure'));
    await expect(auth.ensureSession()).rejects.toThrow('Socks5');
    await expect(auth.ensureSession()).resolves.toBeUndefined();
    expect(api.getMe).toHaveBeenCalledTimes(2);
  });
  it('stops repeated protected requests for a rejected token', async () => {
    const { auth, api } = authFixture();
    api.getMe.mockRejectedValue(new Error('SoundCloud API HTTP 401: rejected'));
    await expect(auth.ensureSession()).rejects.toThrow('401');
    await expect(auth.ensureSession()).rejects.toThrow('401');
    await expect(auth.ensureSession('old')).rejects.toThrow('401');
    expect(api.getMe).toHaveBeenCalledTimes(1);
    expect(auth.getCachedAuthState().isAuthenticated).toBe(false);
  });
  it('validates a rotated cookie on rejected-token recovery', async () => {
    const { auth, api, store } = authFixture();
    await auth.ensureSession();
    mocks.get.mockResolvedValue([{ value: 'rotated' }]);
    await auth.ensureSession('old');
    expect(store.setOAuthToken).toHaveBeenCalledWith('rotated');
    expect(api.getMe).toHaveBeenLastCalledWith('rotated');
    expect(auth.getCachedAuthState().isAuthenticated).toBe(true);
  });
  it('does not adopt a different account while recovering', async () => {
    const { auth, api, store } = authFixture();
    mocks.get.mockResolvedValue([{ value: 'someone-else' }]);
    api.getMe.mockImplementation(async token => {
      if (token === 'someone-else') return { id: 2, username: 'Other' };
      throw new Error('SoundCloud API HTTP 401: rejected');
    });
    await expect(auth.ensureSession()).rejects.toThrow('401');
    expect(store.setOAuthToken).not.toHaveBeenCalled();
  });
  it('does not replace good ID sets with a failed background sync', async () => {
    const { auth, api } = authFixture();
    auth.setCachedLikedIds([99]);
    api.getLikedTrackIds.mockRejectedValue(new Error('offline'));
    await auth.getAuthState(true); await Promise.resolve();
    expect(auth.getCachedLikedIds()).toEqual([99]);
  });
  it('does not confuse loading one likes page with a local edit', async () => {
    const { auth, api } = authFixture();
    let finish!: (ids: number[]) => void;
    api.getLikedTrackIds.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await auth.getAuthState(true);
    auth.setCachedLikedIds([10], false);
    finish([10, 20, 30]); await Promise.resolve(); await Promise.resolve();
    expect(auth.getCachedLikedIds()).toEqual([10, 20, 30]);
  });
  it('does not undo a local like change when an older sync finishes', async () => {
    const { auth, api } = authFixture();
    let finish!: (ids: number[]) => void;
    api.getLikedTrackIds.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await auth.getAuthState(true);
    auth.setCachedLikedIds([99]);
    finish([10]); await Promise.resolve(); await Promise.resolve();
    expect(auth.getCachedLikedIds()).toEqual([99]);
  });
  it('does not undo a local follow change when an older sync finishes', async () => {
    const { auth, api } = authFixture();
    let finish!: (ids: number[]) => void;
    api.getFollowingUserIds.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await auth.getAuthState(true);
    auth.setCachedFollowingIds([77]);
    finish([]); await Promise.resolve(); await Promise.resolve();
    expect(auth.getCachedFollowingIds()).toEqual([77]);
  });
  it('does not reapply late old-account IDs after the session changes', async () => {
    const { auth, api, store } = authFixture();
    let finish!: (ids: number[]) => void;
    api.getLikedTrackIds.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await auth.getAuthState(true);
    store.setOAuthToken('new-account');
    finish([10, 20]); await Promise.resolve(); await Promise.resolve();
    expect(auth.getCachedLikedIds()).toEqual([]);
  });
});
const settings = (mode: string) => ({ activeProfileId: 'p', profiles: [{
  id: 'p', name: 'Selected', mode, uri: 'vless://example', proxyUrl: 'socks5://127.0.0.1:10808', localPort: 17890,
}] } as AppSettings);
describe('proxy connection health', () => {
  it('does not report connected just because the SOCKS port exists; fails closed', async () => {
    vi.spyOn(http, 'httpRequest').mockRejectedValue(new Error('Socks5 proxy rejected connection - Failure'));
    const manager = new ProxyManager();
    const status = await manager.applySettings(settings('proxy'));
    expect(status.state).toBe('error'); expect(status.lastError).toContain('Это не ошибка токена');
    expect(manager.getAgent()).toBeDefined();
    expect(mocks.setProxy.mock.calls.every(([config]) => config.mode === 'fixed_servers')).toBe(true);
  });
  it('повторяет только проверку туннеля (живой процесс), не перезапуская sing-box', async () => {
    vi.spyOn(http, 'httpRequest').mockRejectedValueOnce(new Error('SOCKS Failure'))
      .mockResolvedValueOnce({ status: 200, headers: {}, body: '', json: () => ({}) } as http.HttpResponse);
    const manager = new ProxyManager();
    expect((await manager.applySettings(settings('singbox-uri'))).state).toBe('connected');
    // единственный запуск: проверка ретраилась без рестарта процесса
    expect(mocks.start).toHaveBeenCalledTimes(1);
  });
  it('останавливается после ограниченного повтора проверки и сохраняет маршрут', async () => {
    vi.spyOn(http, 'httpRequest').mockRejectedValue(new Error('SOCKS Failure'));
    const manager = new ProxyManager();
    expect((await manager.applySettings(settings('singbox-uri'))).state).toBe('error');
    // три попытки проверки, процесс жив — рестартов нет
    expect(vi.mocked(http.httpRequest)).toHaveBeenCalledTimes(3);
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(manager.getAgent()).toBeDefined();
  });
  it('перезапускает sing-box перед повтором, только если процесс мёртв', async () => {
    mocks.getActivePort.mockReturnValue(null);
    vi.spyOn(http, 'httpRequest').mockRejectedValue(new Error('SOCKS Failure'));
    const manager = new ProxyManager();
    expect((await manager.applySettings(settings('singbox-uri'))).state).toBe('error');
    // старт + перезапуск перед 2-й и 3-й попытками — процесс мёртв на каждом шаге
    expect(mocks.start).toHaveBeenCalledTimes(3);
  });
});
