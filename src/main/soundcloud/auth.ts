import { cookieDiagnostic, tokenHash, visitForSession } from './sessionMaintenance';
import { t } from '../../i18n';
import { session, type BrowserWindow } from 'electron';
import type { LoginProvider } from '../../shared/auth';
import { SoundCloudLoginWindow } from './loginWindow';
import type { ScAuthState } from '../../shared/types';
import type { AppStore } from '../store';
import type { SoundCloudApi } from './api';
import type { ClientIdService } from './clientId';

const SOUNDCLOUD_PARTITION = 'persist:soundcloud';

export class SoundCloudAuth {
  private maintenance: Promise<boolean> | null = null;
  private sessionEpoch = 0;
  private cookieStartupLogged = false;
  private loginWindow: SoundCloudLoginWindow | null = null;
  private startupChecked = false;
  private lastValidation = 0;
  private lastError: string | undefined;
  private rejectedToken: string | null = null;
  private idsRequest: Promise<void> | null = null;
  private idsRequestToken: string | null = null;
  private idsRequestUser: number | null = null;
  private idsSyncedAt = 0;
  private idRevisions = { likes: 0, reposts: 0, following: 0 };
  private stateRequest: Promise<ScAuthState> | null = null;
  private likedTrackIds: number[] = [];
  private repostedTrackIds: number[] = [];
  private followingUserIds: number[] = [];

  constructor(
    private store: AppStore,
    private api: SoundCloudApi,
    private clientIdService: ClientIdService,
    private onStateChange?: (state: ScAuthState) => void,
    private logStartup: (message: string) => void = () => undefined,
    /**
     * Барьер перед окном входа: ждёт, пока применённый в настройках прокси
     * будет реально применён к сессиям (включая persist:soundcloud), чтобы
     * окно не открылось раньше готовности туннеля.
     */
    private beforeLoginWindow?: () => Promise<void>
  ) {
    const ids = store.getAccountIds?.();
    if (ids && ids.userId === store.getUserProfile()?.id) {
      this.likedTrackIds = ids.likes; this.repostedTrackIds = ids.reposts;
      this.followingUserIds = ids.following;
    }
  }

  recordSessionDiagnostics(): Promise<void> { return this.diagnostic('startup', 'pending'); }

  private async diagnostic(event: string, status: number | string, order: string[] = []): Promise<void> {
    try {
      const cookies = await session.fromPartition(SOUNDCLOUD_PARTITION).cookies.get({ url: 'https://soundcloud.com', name: 'oauth_token' });
      const hash = tokenHash(JSON.stringify(cookies.map(c => tokenHash(c.value)).sort()));
      let changedBetweenLaunches: boolean | string | undefined;
      if (!this.cookieStartupLogged) {
        const previous = this.store.getSessionCookieHash?.();
        changedBetweenLaunches = previous ? previous !== hash : 'unknown';
        this.cookieStartupLogged = true;
      }
      if (this.store.getSessionCookieHash?.() !== hash) this.store.setSessionCookieHash?.(hash);
      this.logStartup('session ' + JSON.stringify({ time: new Date().toISOString(), event, status, candidatesChecked: order.length, order,
        cookies: cookies.map(cookieDiagnostic), changedBetweenLaunches }));
    } catch { /* Diagnostics must not affect authentication. */ }
  }

  async maintainSession(): Promise<boolean> {
    if (!this.store.getSettings?.().keepSessionAlive) return false;
    if (this.maintenance) return this.maintenance;
    const token = this.store.getOAuthToken(), userId = this.store.getUserProfile()?.id, epoch = this.sessionEpoch;
    if (!token || !userId || this.store.getDemoMode()) return false;
    const active = () => this.sessionEpoch === epoch && this.store.getSettings?.().keepSessionAlive === true &&
      this.store.getOAuthToken() === token && this.store.getUserProfile()?.id === userId;
    this.maintenance = (async () => {
      try {
        const candidate = await visitForSession(active, reason => this.logStartup('session maintenance ' + reason));
        if (!candidate || !active()) return false;
        let user;
        try { user = await this.api.getMe(candidate); await this.diagnostic('maintenance_me', 200, ['cookie']); }
        catch (error) { await this.diagnostic('maintenance_me', /HTTP 401\b/.test(String(error)) ? 401 : 'error', ['cookie']); return false; }
        if (!active()) return false;
        if (user.id !== userId) { this.logStartup('session maintenance account_mismatch'); return false; }
        await session.fromPartition(SOUNDCLOUD_PARTITION).cookies.flushStore();
        if (!active()) return false;
        this.store.setOAuthToken(candidate); this.store.setUserProfile(user);
        this.lastValidation = Date.now(); this.lastError = undefined; this.rejectedToken = null;
        this.onStateChange?.(this.getCachedAuthState());
        return true;
      } catch { this.logStartup('session maintenance failed'); return false; }
    })().finally(() => { this.maintenance = null; });
    return this.maintenance;
  }

  getCachedAuthState(): ScAuthState {
    const token = this.store.getOAuthToken();
    const user = this.store.getUserProfile();
    return {
      isAuthenticated: Boolean(token && user && token !== this.rejectedToken),
      isDemoMode: this.store.getDemoMode(), user,
      hasClientId: this.clientIdService.hasClientId(),
      likedTrackIds: this.likedTrackIds, repostedTrackIds: this.repostedTrackIds,
      followingUserIds: this.followingUserIds, error: this.lastError,
      storageEncryptionAvailable: this.store.isStorageProtectionAvailable?.() ?? true,
    };
  }

  private async syncAccountIds(userId: number, token: string): Promise<void> {
    if (this.idsRequest && this.idsRequestToken === token && this.idsRequestUser === userId) return this.idsRequest;
    if (Date.now() - this.idsSyncedAt < 300000) return;
    const revisions = { ...this.idRevisions };
    this.idsRequestToken = token; this.idsRequestUser = userId;
    const request = (async () => {
      const [likes, reposts, following] = await Promise.allSettled([
        this.api.getLikedTrackIds(token), this.api.getRepostedTrackIds(token),
        this.api.getFollowingUserIds(userId, token),
      ]);
      // A late response must not restore another user's IDs after logout/login.
      if (this.store.getOAuthToken() !== token || this.store.getUserProfile()?.id !== userId) return;
      if (likes.status === 'fulfilled' && this.idRevisions.likes === revisions.likes) this.likedTrackIds = likes.value;
      if (reposts.status === 'fulfilled' && this.idRevisions.reposts === revisions.reposts) this.repostedTrackIds = reposts.value;
      if (following.status === 'fulfilled' && this.idRevisions.following === revisions.following) this.followingUserIds = following.value;
      this.idsSyncedAt = Date.now();
      this.store.setAccountIds?.({ userId, likes: this.likedTrackIds, reposts: this.repostedTrackIds, following: this.followingUserIds });
      this.onStateChange?.(this.getCachedAuthState());
    })().finally(() => {
      if (this.idsRequest === request) { this.idsRequest = null; this.idsRequestToken = null; this.idsRequestUser = null; }
    });
    this.idsRequest = request;
    return request;
  }

  // Shared by every protected request: one /me check, not a separate recovery
  // for every feed/playlist/notification request. Failure is cached briefly too.
  invalidateSessionCheck(): void { this.lastValidation = 0; }

  async ensureSession(rejected?: string): Promise<void> {
    if (rejected) await this.diagnostic('protected_request', 401);
    if (rejected && rejected !== this.store.getOAuthToken()) return;
    if (rejected && this.rejectedToken !== rejected) {
      this.lastValidation = 0;
      this.rejectedToken = rejected;
    }
    const state = Date.now() - this.lastValidation < 60000
      ? this.getCachedAuthState() : await this.getAuthState(true);
    if (state.error) throw new Error(state.error);
    if (!state.isAuthenticated) throw new Error(t('main.authSessionRejected'));
  }

  async getAuthState(refreshFromRemote = false): Promise<ScAuthState> {
    if (this.stateRequest) return this.stateRequest;
    const refresh = refreshFromRemote || !this.startupChecked;
    this.startupChecked = true;
    if (!refresh) return this.getCachedAuthState();
    this.stateRequest = this.loadAuthState().finally(() => { this.stateRequest = null; });
    return this.stateRequest;
  }

  private async loadAuthState(allowMaintenance = true): Promise<ScAuthState> {
    const epoch = this.sessionEpoch;
    await this.diagnostic(this.cookieStartupLogged ? 'validation_start' : 'startup', 'pending');
    const initialToken = this.store.getOAuthToken();
    if (this.store.getDemoMode()) return this.getCachedAuthState();
    const previousUser = this.store.getUserProfile();
    const cookies = await session.fromPartition(SOUNDCLOUD_PARTITION).cookies
      .get({ url: 'https://soundcloud.com', name: 'oauth_token' }).catch(() => []);
    // Токен мог не сохраниться на диск (шифрование недоступно) — тогда восстанавливаемся из cookie сессии.
    const candidates = [...new Set([...cookies.map(c => c.value).filter(Boolean).slice(0, 3), ...(initialToken ? [initialToken] : [])])];
    if (candidates.length === 0) return this.getCachedAuthState();
    let error: unknown;
    let unauthorized = 0;
    const order: string[] = [];
    for (const candidate of candidates) {
      order.push(cookies.some(c => c.value === candidate) ? 'cookie' : 'store');
      try {
        const user = await this.api.getMe(candidate);
        await this.diagnostic('me', 200, [...order]);
        if (this.sessionEpoch !== epoch || this.store.getOAuthToken() !== initialToken || this.store.getUserProfile()?.id !== previousUser?.id) return this.getCachedAuthState();
        if (previousUser && user.id !== previousUser.id) continue;
        if (candidate !== initialToken) this.store.setOAuthToken(candidate);
        this.store.setUserProfile(user);
        this.rejectedToken = null; this.lastError = undefined; this.lastValidation = Date.now();
        // IDs used to block startup for dozens of paginated network calls.
        void this.syncAccountIds(user.id, candidate).catch(() => undefined);
        const state = this.getCachedAuthState(); this.onStateChange?.(state);
        return state;
      } catch (err) {
        error = err;
        const status = /HTTP 401\b/.test(String(err)) ? 401 : 'error';
        if (status === 401) unauthorized++;
        await this.diagnostic('me', status, [...order]);
      }
    }
    if (allowMaintenance && unauthorized === candidates.length && this.sessionEpoch === epoch && this.store.getOAuthToken() === initialToken) {
      if (await this.maintainSession()) return this.loadAuthState(false);
    }
    if (this.sessionEpoch !== epoch || this.store.getOAuthToken() !== initialToken || this.store.getUserProfile()?.id !== previousUser?.id) return this.getCachedAuthState();
    this.lastError = error instanceof Error ? error.message : t('main.authConfirmFailed');
    // Кэшируем только отказ 401 (счётчики/диагностика остаются). Сетевой сбой —
    // не повод блокировать защищённые запросы на 60 секунд: следующий дойдёт до /me заново.
    if (/HTTP 401\b/.test(this.lastError)) {
      this.rejectedToken = initialToken;
      this.lastValidation = Date.now();
    } else {
      this.lastValidation = 0;
    }
    const state = this.getCachedAuthState(); this.onStateChange?.(state);
    return state;
  }

  private persistAccountIds(): void {
    const userId = this.store.getUserProfile()?.id;
    if (userId) this.store.setAccountIds?.({ userId, likes: this.likedTrackIds, reposts: this.repostedTrackIds, following: this.followingUserIds });
  }

  getCachedLikedIds(): number[] {
    return this.likedTrackIds;
  }

  setCachedLikedIds(ids: number[], localChange = true): void {
    this.likedTrackIds = ids;
    if (localChange) this.idRevisions.likes++;
    this.persistAccountIds();
  }

  getCachedRepostedIds(): number[] {
    return this.repostedTrackIds;
  }

  setCachedRepostedIds(ids: number[]): void {
    this.repostedTrackIds = ids;
    this.idRevisions.reposts++;
    this.persistAccountIds();
  }

  getCachedFollowingIds(): number[] {
    return this.followingUserIds;
  }

  setCachedFollowingIds(ids: number[]): void {
    this.followingUserIds = ids;
    this.idRevisions.following++;
    this.persistAccountIds();
  }

  async loginWithToken(rawToken: string, stillActive?: () => boolean): Promise<ScAuthState> {
    const cleaned = rawToken
      .trim()
      .replace(/^(?:OAuth|Bearer)\s+/i, '')
      .replace(/^["']|["']$/g, '')
      .trim();

    if (!cleaned) {
      throw new Error(t('main.authTokenRequired'));
    }

    this.sessionEpoch++;
    let user;
    try { user = await this.api.getMe(cleaned); await this.diagnostic('login_me', 200, ['manual']); }
    catch (error) { await this.diagnostic('login_me', /HTTP 401\b/.test(String(error)) ? 401 : 'error', ['manual']); throw error; }
    if (stillActive && !stillActive()) throw new Error(t('main.authLoginCancelled'));
    if (user.id !== this.store.getUserProfile()?.id) {
      this.likedTrackIds = []; this.repostedTrackIds = []; this.followingUserIds = [];
    }
    const cookies = session.fromPartition(SOUNDCLOUD_PARTITION).cookies;
    const existing = await cookies.get({ url: 'https://soundcloud.com', name: 'oauth_token' }).catch(() => []);
    // Preserve official refresh/SSO cookies and the site's access-cookie expiry.
    if (!existing.some(cookie => cookie.value === cleaned)) await cookies.set({
      url: 'https://soundcloud.com', name: 'oauth_token', value: cleaned,
      domain: '.soundcloud.com', path: '/', secure: true, sameSite: 'lax',
      expirationDate: Math.floor(Date.now() / 1000) + 365 * 86400,
    }).catch(() => undefined);
    if (stillActive && !stillActive()) throw new Error(t('main.authLoginCancelled'));
    this.store.setOAuthToken(cleaned);
    this.store.setUserProfile(user);
    this.store.setDemoMode(false);
    this.rejectedToken = null; this.lastError = undefined; this.lastValidation = Date.now();
    this.idsSyncedAt = 0;
    await session.fromPartition(SOUNDCLOUD_PARTITION).cookies.flushStore().catch(() => undefined);
    void this.syncAccountIds(user.id, cleaned).catch(() => undefined);

    return {
      isAuthenticated: true,
      isDemoMode: false,
      user,
      hasClientId: this.clientIdService.hasClientId(),
      likedTrackIds: this.likedTrackIds,
      repostedTrackIds: this.repostedTrackIds,
      followingUserIds: this.followingUserIds,
    };
  }

  async openLoginWindow(parent: BrowserWindow | null, iconPath?: string | null, provider?: LoginProvider): Promise<ScAuthState> {
    if (this.loginWindow) { this.loginWindow.focus(); return this.loginWindow.result; }
    try {
      await this.beforeLoginWindow?.();
    } catch {
      // Барьер не должен ломать вход: окно покажет состояние загрузки само.
    }
    this.sessionEpoch++;
    const flow = new SoundCloudLoginWindow({
      parent, iconPath, provider, rejectedToken: this.rejectedToken,
      acceptToken: (token, active) => this.loginWithToken(token, active),
    });
    this.loginWindow = flow;
    try {
      const state = await flow.result;
      this.onStateChange?.(state);
      return state;
    } finally { if (this.loginWindow === flow) this.loginWindow = null; }
  }

  async logout(): Promise<ScAuthState> {
    this.sessionEpoch++;
    this.lastValidation = 0; this.lastError = undefined; this.rejectedToken = null;
    this.idsSyncedAt = 0;
    this.store.setOAuthToken(null);
    this.store.setUserProfile(null);
    this.likedTrackIds = [];
    this.repostedTrackIds = [];
    this.followingUserIds = [];
    const ses = session.fromPartition(SOUNDCLOUD_PARTITION);
    // Explicit logout clears this app partition so the next login can choose
    // another account. Background maintenance never clears cookies or storage.
    await ses.clearStorageData({ storages: ['cookies', 'localstorage'] }).catch(() => undefined);

    return {
      isAuthenticated: false,
      isDemoMode: this.store.getDemoMode(),
      user: null,
      hasClientId: this.clientIdService.hasClientId(),
      likedTrackIds: [],
      repostedTrackIds: [],
      followingUserIds: [],
    };
  }
}
