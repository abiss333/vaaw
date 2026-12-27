import { BrowserWindow, session } from 'electron';
import { t } from '../../i18n';
import { SOUNDCLOUD_USER_AGENT, prepareRedirect, SECRET_HEADER_NAMES } from '../network/httpClient';
import { isTrustedSoundCloudUrl, safeSoundCloudUrlHost, untrustedUrlError } from '../../shared/soundcloudUrl';

const SOUNDCLOUD_PARTITION = 'persist:soundcloud';

/** Доверенный отправитель сообщения капчи: только https с хостом captcha-delivery.com или его поддоменом. */
export function isTrustedCaptchaMessageOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'captcha-delivery.com' || url.hostname.endsWith('.captcha-delivery.com'))
    );
  } catch {
    return false;
  }
}

/** Cookie-строка принимается, только если начинается с имени основной куки DataDome. */
export function isDatadomeCookieString(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('datadome=');
}

/**
 * Скрипт слушателя прохождения капчи в окне проверки. Сообщение с cookie
 * принимается только от доверенного origin (см. выше) и только когда строка
 * начинается с datadome=. Чужие origin и чужие имена cookie игнорируются.
 */
export function buildCaptchaPassedListenerScript(): string {
  return `(() => {
            window.__wcDdState = 'waiting';
            const markDone = () => {
              const wrap = document.getElementById('driftune-dd-wrap');
              if (wrap) wrap.remove();
              window.__wcDdState = 'passed';
            };
            const onPass = () => {
              cleanup();
              markDone();
            };
            const onMsg = (ev) => {
              let trusted = false;
              try {
                const u = new URL(ev.origin);
                trusted = u.protocol === 'https:' && (u.hostname === 'captcha-delivery.com' || u.hostname.endsWith('.captcha-delivery.com'));
              } catch {}
              if (!trusted) return;
              let data = ev.data;
              if (typeof data === 'string') {
                try { data = JSON.parse(data); } catch { return; }
              }
              if (data && typeof data === 'object' && typeof data.cookie === 'string' && data.cookie.startsWith('datadome=')) {
                try { document.cookie = data.cookie; } catch {}
                try {
                  const m = /datadome=([^;]+)/.exec(data.cookie);
                  if (m && m[1] && window.dataDomeOptions && window.dataDomeOptions.ddCookieSessionName) {
                    window.localStorage.setItem(window.dataDomeOptions.ddCookieSessionName, m[1]);
                  }
                } catch {}
                cleanup();
                markDone();
              }
            };
            function cleanup() {
              window.removeEventListener('dd_response_passed', onPass);
              window.removeEventListener('dd_captcha_passed', onPass);
              window.removeEventListener('message', onMsg);
            }
            window.addEventListener('dd_response_passed', onPass);
            window.addEventListener('dd_captcha_passed', onPass);
            window.addEventListener('message', onMsg);
          })()`;
}

// Real lightweight SoundCloud HTML page (~88 KB) containing official DataDome SDK config & tags.js
const BRIDGE_URL = 'https://soundcloud.com/imprint';

const STEALTH_DOM_SCRIPT = `(() => {
  try {
    Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
    if (!window.chrome) {
      Object.defineProperty(window, 'chrome', {
        value: { runtime: {}, loadTimes: () => ({}), csi: () => ({}) },
        configurable: true,
      });
    }
    if (!navigator.plugins || navigator.plugins.length === 0) {
      Object.defineProperty(navigator, 'plugins', {
        get: () => [
          { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
          { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
          { name: 'Native Client', filename: 'internal-nacl-plugin', description: '' },
        ],
        configurable: true,
      });
    }
  } catch {}
})()`;

const SOUNDCLOUD_DD_JS_KEY = '7FC6D561817844F25B65CDD97F28A1';
const SOUNDCLOUD_DD_OPTIONS = {
  ajaxListenerPath: [
    { host: 'api-v2.soundcloud.com', path: '/tracks', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/tracks/*/comments', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/users/*/conversations/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/me/followings/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/users/*/tracks/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/users/*/track_likes/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/users/*/playlist_likes/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/users/*/system_playlist_likes/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/users/*/emails', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/playlists', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/playlists/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/me', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/me/track_reposts/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/me/track_reposts/*/caption', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/me/playlist_reposts/*', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/uploads/*/track-transcoding', strict: true },
    { host: 'api-v2.soundcloud.com', path: '/uploads/track-upload-policy', strict: true },
    { host: 'graph.soundcloud.com', path: '/graphql', strict: true },
  ],
  overrideAbortFetch: true,
  sessionByHeader: true,
  cookieName: 'datadome',
  endpoint: 'https://dwt.soundcloud.com/js/',
  disableAutoRefreshOnCaptchaPassed: true,
  enableTagEvents: true,
  abortAsyncOnCaptchaDisplay: false,
};

export interface WebBridgeFetchInit {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
}

export interface WebBridgeFetchResult {
  status: number;
  body: string;
}

export class DataDomeCancelledError extends Error {
  readonly captchaCancelled = true;

  constructor() {
    super(t('main.webBridgeCaptchaCancelled'));
    this.name = 'DataDomeCancelledError';
  }
}

export class DataDomeIpBlockedError extends Error {
  readonly ipBlocked = true;

  constructor(ipHint?: string) {
    super(t('main.webBridgeIpBlocked', { host: ipHint ? ` (${ipHint})` : '' }));
    this.name = 'DataDomeIpBlockedError';
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const MAX_REDIRECT_HOPS = 5;
/** Тайм-аут одного HTTP-запроса моста (ses.fetch): зависший запрос не блокирует пул. */
export const WEB_BRIDGE_HTTP_TIMEOUT_MS = 15_000;
/** Пауза перед повтором при 429 без заголовка retry-after. */
export const WEB_BRIDGE_429_DEFAULT_WAIT_MS = 5_000;
/** Верхняя граница паузы по retry-after, чтобы не занимать слот пула надолго. */
export const WEB_BRIDGE_429_MAX_WAIT_MS = 15_000;
/** Максимум параллельных запросов через мост (раньше — 1, получи весь пул). */
export const WEB_BRIDGE_MAX_CONCURRENT = 4;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Пауза по 429: retry-after (сек), иначе 5 с; потолок 15 с. */
function retryAfterWaitMs(res: Response): number {
  const raw = res.headers.get('retry-after');
  const sec = raw === null ? Number.NaN : Number(raw);
  if (Number.isFinite(sec) && sec >= 0) return Math.min(sec * 1000, WEB_BRIDGE_429_MAX_WAIT_MS);
  return WEB_BRIDGE_429_DEFAULT_WAIT_MS;
}

/** Есть ли в явных заголовках секрет (Authorization / Cookie / Proxy-Authorization). Экспорт для тестов. */
export function carriesSecretHeaders(headers?: Record<string, string>): boolean {
  return Object.entries(headers || {}).some(([key]) => SECRET_HEADER_NAMES.has(key.toLowerCase()));
}

/**
 * ses.fetch с ручным следованием редиректам (та же семантика, что у httpClient.prepareRedirect):
 * https→http запрещено, при смене origin секретные заголовки выбрасываются, 303 → GET без тела.
 * Экспорт для тестов.
 */
export async function sessionFetchWithRedirects(
  ses: Electron.Session,
  url: string,
  init: WebBridgeFetchInit,
  options?: { is429Retry?: boolean }
): Promise<Response> {
  let currentUrl = url;
  let headers = { ...(init.headers ?? {}) };
  let method: WebBridgeFetchInit['method'] = init.method;
  let body: string | undefined = init.body;
  for (let hop = 0; ; hop += 1) {
    const res = await withTimeout(
      ses.fetch(currentUrl, {
        method,
        headers,
        body: method === 'GET' ? undefined : body,
        redirect: 'manual',
      }),
      WEB_BRIDGE_HTTP_TIMEOUT_MS,
      t('main.webBridgeLoadTimeout')
    );
    const location = res.headers.get('location');
    if (!location || ![301, 302, 303, 307, 308].includes(res.status) || hop >= MAX_REDIRECT_HOPS) {
      if (res.status === 429 && !options?.is429Retry) {
        // SoundCloud ограничил частоту: дожидаемся retry-after — и повторяем один раз.
        const waitMs = retryAfterWaitMs(res);
        await res.text().catch(() => '');
        await sleep(waitMs);
        return sessionFetchWithRedirects(ses, url, init, { is429Retry: true });
      }
      return res;
    }
    // Тело редирект-ответа вычитываем и выбрасываем — иначе сокет может остаться висеть.
    await res.text().catch(() => '');
    const decision = prepareRedirect(currentUrl, res.status, location, { method, headers });
    currentUrl = decision.nextUrl;
    headers = decision.headers;
    method = decision.method as WebBridgeFetchInit['method'];
    if (method === 'GET') body = undefined;
  }
}

function blockedRedirectError(sourceUrl: string): Error {
  return new Error(t('main.webBridgeUntrustedRedirect', { host: safeSoundCloudUrlHost(sourceUrl) }));
}

export class SoundCloudWebBridge {
  private win: BrowserWindow | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private runningFetches = 0;
  private fetchWaiters: Array<() => void> = [];
  private awaitingUserCaptcha = false;
  private cancelActiveCaptcha: (() => void) | null = null;
  private idleDisposeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private getParentWindow: () => BrowserWindow | null,
    private getToken: () => string | null,
    private getIconPath: () => string | null
  ) {}

  private clearIdleDisposeTimer(): void {
    if (this.idleDisposeTimer) {
      clearTimeout(this.idleDisposeTimer);
      this.idleDisposeTimer = null;
    }
  }

  private scheduleIdleDispose(): void {
    this.clearIdleDisposeTimer();
    this.idleDisposeTimer = setTimeout(() => {
      if (this.awaitingUserCaptcha || this.initPromise) return;
      this.ready = false;
      if (this.win && !this.win.isDestroyed()) {
        this.win.destroy();
      }
      this.win = null;
    }, 90_000);
  }

  async reset(): Promise<void> {
    this.clearIdleDisposeTimer();
    this.ready = false;
    this.initPromise = null;
    if (this.awaitingUserCaptcha) {
      this.cancelActiveCaptcha?.();
    }
    if (this.win && !this.win.isDestroyed()) {
      this.win.destroy();
    }
    this.win = null;
  }

  async fetch(url: string, init: WebBridgeFetchInit): Promise<WebBridgeFetchResult> {
    await this.acquireFetchSlot();
    try {
      return await this.doFetch(url, init);
    } finally {
      this.releaseFetchSlot();
    }
  }

  private acquireFetchSlot(): Promise<void> {
    if (this.runningFetches < WEB_BRIDGE_MAX_CONCURRENT) {
      this.runningFetches += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => this.fetchWaiters.push(resolve));
  }

  private releaseFetchSlot(): void {
    const next = this.fetchWaiters.shift();
    if (next) {
      next(); // слот передаётся ожидающему; runningFetches не уменьшаем
      return;
    }
    this.runningFetches -= 1;
  }

  private async doFetch(url: string, init: WebBridgeFetchInit): Promise<WebBridgeFetchResult> {
      this.clearIdleDisposeTimer();
      try {
        // Секретные заголовки недоверенному адресу не отправляем вообще.
        if (carriesSecretHeaders(init.headers) && !isTrustedSoundCloudUrl(url)) {
          console.warn(`[driftune] Блокировка запроса: недоверенный адрес (${safeSoundCloudUrlHost(url)}), токен не отправлен`);
          throw untrustedUrlError(url);
        }
        const hostname = new URL(url).hostname;
        if (hostname !== 'api-v2.soundcloud.com') {
          const ses = session.fromPartition(SOUNDCLOUD_PARTITION);
          const directRes = await sessionFetchWithRedirects(ses, url, init);
          const directBody = await directRes.text();
          if (directRes.status !== 403 || !directBody.includes('captcha-delivery.com')) {
            return { status: directRes.status, body: directBody };
          }
          await this.ensurePageReady();
          await this.injectManualCaptchaIfNeeded(directBody);
          await this.showAndWaitForCaptcha();
          const replayRes = await sessionFetchWithRedirects(ses, url, init);
          return { status: replayRes.status, body: await replayRes.text() };
        }

        await this.ensurePageReady();
        await this.syncAuthCookie();

        let first = await this.runPageFetch(url, init);
        if (first.status === 429) {
          // Ещё не капча: короткая пауза и один повтор (заголовки через window.fetch не видны).
          await sleep(WEB_BRIDGE_429_DEFAULT_WAIT_MS);
          first = await this.runPageFetch(url, init);
        }
        if (first.blockedRedirect) {
          throw blockedRedirectError(url);
        }
        if (!first.needsCaptcha) {
          return { status: first.status, body: first.body };
        }

        // Show verification window so the user can complete DataDome slider/captcha once
        await this.showAndWaitForCaptcha();

        // Replay request immediately with the verified DataDome session
        const retry = await this.runPageFetch(url, init);
        if (retry.blockedRedirect) {
          throw blockedRedirectError(url);
        }
        return { status: retry.status, body: retry.body };
      } finally {
        this.scheduleIdleDispose();
      }
  }

  private execJs<T>(win: BrowserWindow, code: string, timeoutMs = 15000): Promise<T> {
    if (win.isDestroyed()) {
      return Promise.reject(new Error(t('main.webBridgeWindowClosed')));
    }
    return withTimeout(
      win.webContents.executeJavaScript(code, true) as Promise<T>,
      timeoutMs,
      t('main.webBridgeScriptTimeout')
    );
  }

  private createHiddenWindow(): BrowserWindow {
    const ses = session.fromPartition(SOUNDCLOUD_PARTITION);
    ses.setUserAgent(SOUNDCLOUD_USER_AGENT);

    const iconPath = this.getIconPath();

    // Standalone BrowserWindow (no Win32 parent/modal attachment to frameless mainWindow)
    const win = new BrowserWindow({
      width: 500,
      height: 620,
      show: false,
      title: t('main.webBridgeWindowTitle'),
      backgroundColor: '#ffffff',
      autoHideMenuBar: true,
      icon: iconPath || undefined,
      webPreferences: {
        partition: SOUNDCLOUD_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    win.setMenuBarVisibility(false);
    win.removeMenu();
    win.webContents.setAudioMuted(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    win.webContents.on('dom-ready', () => {
      if (!win.isDestroyed()) {
        void win.webContents.executeJavaScript(STEALTH_DOM_SCRIPT, true).catch(() => undefined);
      }
    });

    win.webContents.on('render-process-gone', () => {
      this.ready = false;
      this.initPromise = null;
      if (this.awaitingUserCaptcha) {
        this.cancelActiveCaptcha?.();
      }
      if (!win.isDestroyed()) {
        win.destroy();
      }
      if (this.win === win) {
        this.win = null;
      }
    });

    win.on('closed', () => {
      if (this.win === win) {
        this.win = null;
      }
      this.ready = false;
      this.initPromise = null;
      if (this.awaitingUserCaptcha) {
        this.cancelActiveCaptcha?.();
      }
    });

    return win;
  }

  private centerWindowOnParent(win: BrowserWindow): void {
    const parent = this.getParentWindow();
    if (!parent || parent.isDestroyed()) {
      win.center();
      return;
    }
    const pb = parent.getBounds();
    const wb = win.getBounds();
    win.setPosition(
      Math.round(pb.x + (pb.width - wb.width) / 2),
      Math.round(pb.y + (pb.height - wb.height) / 2)
    );
  }

  private async ensurePageReady(): Promise<void> {
    if (this.ready && this.win && !this.win.isDestroyed()) {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.initializePage().finally(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private async detectHardIpBlock(win: BrowserWindow): Promise<string | null> {
    if (win.isDestroyed()) return null;
    const frames = win.webContents.mainFrame.framesInSubtree;
    for (const frame of frames) {
      try {
        const res = await withTimeout(
          frame.executeJavaScript(
            `(() => {
              const text = (document.body?.innerText || '').toLowerCase();
              const isHardMsg =
                text.includes('\u0434\u043e\u0441\u0442\u0443\u043f \u0432\u0440\u0435\u043c\u0435\u043d\u043d\u043e \u043e\u0433\u0440\u0430\u043d\u0438\u0447\u0435\u043d') ||
                text.includes('access temporarily restricted') ||
                text.includes('you have been blocked') ||
                (text.includes('\u0432 \u0442\u043e\u0439 \u0436\u0435 \u0441\u0435\u0442\u0438') && text.includes('\u0440\u043e\u0431\u043e\u0442'));
              if (!isHardMsg) return { blocked: false };
              const hasInteractive = Boolean(
                document.querySelector('canvas, .geetest_slider, #captcha-submit, [class*="slider"]')
              );
              if (hasInteractive) return { blocked: false };
              const ipMatch = text.match(/\\b(\\d{1,3}(?:\\.\\d{1,3}){3})\\b/);
              return { blocked: true, ip: ipMatch ? ipMatch[1] : '' };
            })()`,
            true
          ) as Promise<{ blocked: boolean; ip?: string }>,
          2000,
          'frame check'
        );
        if (res?.blocked) {
          return res.ip || '';
        }
      } catch {
        // Ignore cross-frame timing errors
      }
    }
    return null;
  }

  private async loadBridgeUrl(win: BrowserWindow): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        if (!win.isDestroyed()) {
          win.webContents.removeListener('did-finish-load', onFinish);
          win.webContents.removeListener('did-fail-load', onFail);
        }
      };

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          cleanup();
          reject(new Error(t('main.webBridgeLoadTimeout')));
        }
      }, 16000);

      const onFinish = () => {
        if (!settled) {
          settled = true;
          cleanup();
          resolve();
        }
      };

      const onFail = (
        _e: unknown,
        code: number,
        desc: string,
        _url: string,
        isMainFrame: boolean
      ) => {
        if (!settled && isMainFrame && code !== -3) {
          settled = true;
          cleanup();
          reject(new Error(t('main.webBridgeLoadFailed', { detail: desc })));
        }
      };

      win.webContents.on('did-finish-load', onFinish);
      win.webContents.on('did-fail-load', onFail);
      void win.loadURL(BRIDGE_URL, { userAgent: SOUNDCLOUD_USER_AGENT });
    });
  }

  private async initializePage(): Promise<void> {
    if (!this.win || this.win.isDestroyed()) {
      this.win = this.createHiddenWindow();
    }
    const win = this.win;

    await this.syncAuthCookie();
    await this.loadBridgeUrl(win);

    // Check if the initial page load was blocked by a DataDome HTML challenge / IP block
    const blocked = await this.execJs<boolean>(
      win,
      `Boolean(document.body && (document.body.innerHTML.includes('captcha-delivery.com') || (document.body.innerText || '').includes('\u0414\u043e\u0441\u0442\u0443\u043f \u0432\u0440\u0435\u043c\u0435\u043d\u043d\u043e \u043e\u0433\u0440\u0430\u043d\u0438\u0447\u0435\u043d') || (document.body.innerText || '').includes('Access temporarily restricted')))`,
      8000
    ).catch(() => false);

    if (blocked) {
      const hardIp = await this.detectHardIpBlock(win);
      if (hardIp !== null) {
        this.ready = false;
        throw new DataDomeIpBlockedError(hardIp || undefined);
      }
      await this.waitForInitialBlockClear(win);
      await this.loadBridgeUrl(win);
    }

    // Ensure official SoundCloud DataDome SDK is initialized cleanly on the real HTML page
    await this.execJs<void>(
      win,
      `(async () => {
        ${STEALTH_DOM_SCRIPT};
        if (window.__wcDdBootstrapped && window.dataDomeOptions) return;
        window.__wcDdBootstrapped = true;

        // Keep DOM intact for DataDome, visually keep backdrop white if captcha renders
        const styleId = 'driftune-dd-style';
        if (!document.getElementById(styleId)) {
          const st = document.createElement('style');
          st.id = styleId;
          st.textContent = '#app, main, header, footer { opacity: 0.02 !important; pointer-events: none !important; } body { background: #ffffff !important; }';
          (document.head || document.documentElement).appendChild(st);
        }

        if (!window.ddjskey) window.ddjskey = ${JSON.stringify(SOUNDCLOUD_DD_JS_KEY)};
        if (!window.ddoptions) window.ddoptions = ${JSON.stringify(SOUNDCLOUD_DD_OPTIONS)};

        const hasTagsScript = Array.from(document.scripts || []).some((s) =>
          (s.src || '').includes('dwt.soundcloud.com/tags.js')
        );
        if (!hasTagsScript) {
          await new Promise((resolve) => {
            const timer = setTimeout(resolve, 3500);
            const s = document.createElement('script');
            s.src = 'https://dwt.soundcloud.com/tags.js';
            s.async = true;
            s.onload = () => {
              clearTimeout(timer);
              resolve();
            };
            s.onerror = () => {
              clearTimeout(timer);
              resolve();
            };
            (document.head || document.documentElement).appendChild(s);
          });
        }

        for (let i = 0; i < 16; i++) {
          const hasDd =
            document.cookie.includes('datadome=') ||
            Boolean(window.localStorage && window.localStorage.getItem('ddSession'));
          if (window.dataDomeOptions && hasDd) break;
          await new Promise((r) => setTimeout(r, 160));
        }
      })()`,
      12000
    );

    this.ready = true;
  }

  private async waitForInitialBlockClear(win: BrowserWindow): Promise<void> {
    this.awaitingUserCaptcha = true;
    this.centerWindowOnParent(win);
    win.show();
    win.focus();

    try {
      await new Promise<void>((resolve, reject) => {
        let done = false;
        const finish = (err?: Error) => {
          if (done) return;
          done = true;
          clearInterval(poll);
          clearTimeout(timeout);
          this.cancelActiveCaptcha = null;
          if (err) reject(err);
          else resolve();
        };

        this.cancelActiveCaptcha = () => finish(new DataDomeCancelledError());

        const timeout = setTimeout(() => {
          finish(new Error(t('main.webBridgeVerifyTimeout')));
        }, 120000);

        const poll = setInterval(() => {
          if (win.isDestroyed()) {
            finish(new DataDomeCancelledError());
            return;
          }
          void (async () => {
            const hardIp = await this.detectHardIpBlock(win);
            if (hardIp !== null) {
              finish(new DataDomeIpBlockedError(hardIp || undefined));
              return;
            }
            const clear = await this.execJs<boolean>(
              win,
              `Boolean(!document.body || (!document.body.innerHTML.includes('captcha-delivery.com') && !(document.body.innerText || '').includes('\u0414\u043e\u0441\u0442\u0443\u043f \u0432\u0440\u0435\u043c\u0435\u043d\u043d\u043e \u043e\u0433\u0440\u0430\u043d\u0438\u0447\u0435\u043d')))`,
              4000
            ).catch(() => false);
            if (clear) finish();
          })();
        }, 450);
      });
    } finally {
      this.awaitingUserCaptcha = false;
      this.cancelActiveCaptcha = null;
      if (!win.isDestroyed()) {
        win.hide();
      }
    }
  }

  private async syncAuthCookie(): Promise<void> {
    const token = this.getToken();
    if (!token) return;
    const ses = session.fromPartition(SOUNDCLOUD_PARTITION);
    try {
      const existing = await ses.cookies.get({
        url: 'https://soundcloud.com',
        name: 'oauth_token',
      });
      // Do not overwrite a token rotated by the SoundCloud web session.
      if (existing.some((c) => Boolean(c.value))) return;
      await ses.cookies.set({
        url: 'https://soundcloud.com',
        name: 'oauth_token',
        value: token,
        domain: '.soundcloud.com',
        path: '/',
        secure: true,
        sameSite: 'lax',
      });
    } catch {
      // Ignore cookie sync errors
    }
  }

  private async injectManualCaptchaIfNeeded(bodyText: string): Promise<void> {
    if (!this.win || this.win.isDestroyed()) return;
    let captchaUrl = '';
    try {
      captchaUrl = (JSON.parse(bodyText) as { url?: string }).url || '';
    } catch {
      return;
    }
    if (!captchaUrl) return;
    await this.execJs<void>(
      this.win,
      `(() => {
        const url = ${JSON.stringify(captchaUrl)};
        if (typeof window.displayDataDomeResponsePage === 'function') {
          window.displayDataDomeResponsePage(url);
          return;
        }
        const existing = document.getElementById('driftune-dd-wrap');
        if (existing) existing.remove();
        const wrap = document.createElement('div');
        wrap.id = 'driftune-dd-wrap';
        wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#ffffff;';
        const ifr = document.createElement('iframe');
        ifr.src = url;
        ifr.style.cssText = 'width:100%;height:100%;border:0;';
        wrap.appendChild(ifr);
        document.body.appendChild(wrap);
      })()`,
      6000
    ).catch(() => undefined);
  }

  private async runPageFetch(
    targetUrl: string,
    init: WebBridgeFetchInit
  ): Promise<{ status: number; body: string; needsCaptcha: boolean; blockedRedirect?: boolean }> {
    if (!this.win || this.win.isDestroyed()) {
      throw new Error(t('main.webBridgeWindowUnavailable'));
    }

    const cleanHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(init.headers || {})) {
      const lower = k.toLowerCase();
      if (
        lower === 'origin' ||
        lower === 'referer' ||
        lower === 'user-agent' ||
        lower === 'content-length' ||
        lower === 'cookie'
      ) {
        continue;
      }
      cleanHeaders[k] = v;
    }

    const payload = JSON.stringify({
      targetUrl,
      method: init.method,
      headers: cleanHeaders,
      bodyStr: init.body ?? null,
    });

    const script = `(async () => {
      const { targetUrl, method, headers, bodyStr } = ${payload};
      const SECRET_KEYS = ['authorization', 'cookie', 'proxy-authorization'];
      const REDIRECT_CODES = [301, 302, 303, 307, 308];
      const MAX_HOPS = 5;
      const stripSecrets = (h) => {
        const next = {};
        for (const k of Object.keys(h || {})) {
          if (SECRET_KEYS.includes(k.toLowerCase())) continue;
          next[k] = h[k];
        }
        return next;
      };
      const doFetch = async () => {
        let currentUrl = targetUrl;
        let current = null;
        try { current = new URL(currentUrl); } catch { return { blockedRedirect: true }; }
        let currentMethod = method;
        let currentHeaders = headers;
        let currentBody = bodyStr;
        for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
          const reqInit = { method: currentMethod, credentials: 'include', headers: currentHeaders, redirect: 'manual' };
          if (currentBody !== null && currentBody !== undefined && currentMethod !== 'GET') reqInit.body = currentBody;
          const res = await window.fetch(currentUrl, reqInit);
          const loc = (() => { try { return res.headers.get('location'); } catch { return null; } })();
          const isRedirect = res.type === 'opaqueredirect' || REDIRECT_CODES.includes(res.status);
          if (!isRedirect || hop === MAX_HOPS) {
            const text = await res.text();
            return { status: res.status, body: text };
          }
          if (res.type === 'opaqueredirect' || !loc) {
            // Кросс-доменный редирект скрывает Location: не следуем, чтобы не отправить токен наугад.
            return { blockedRedirect: true };
          }
          let next;
          try { next = new URL(loc, currentUrl); } catch { return { blockedRedirect: true }; }
          if (current.protocol === 'https:' && next.protocol === 'http:') return { blockedRedirect: true };
          if (next.origin !== current.origin) {
            currentHeaders = stripSecrets(currentHeaders);
          }
          if (res.status === 303) { currentMethod = 'GET'; currentBody = null; }
          currentUrl = next.toString();
          current = next;
        }
        return { blockedRedirect: true };
      };

      let signalResolve = null;
      let passed = false;
      const onPassed = () => {
        passed = true;
        if (signalResolve) signalResolve('passed');
      };
      window.addEventListener('dd_response_passed', onPassed);
      window.addEventListener('dd_captcha_passed', onPassed);

      try {
        const first = await doFetch();
        if (first.blockedRedirect) {
          return { status: 0, body: '', needsCaptcha: false, blockedRedirect: true };
        }
        const { status, body: text } = first;
        if (status !== 403 || !text.includes('captcha-delivery.com')) {
          return { status, body: text, needsCaptcha: false };
        }

        // Wait briefly in case DataDome runs silent device_check and passes automatically
        if (!passed) {
          await Promise.race([
            new Promise((r) => { signalResolve = r; }),
            new Promise((r) => setTimeout(r, 1800)),
          ]);
        }

        if (passed) {
          const retry = await doFetch();
          if (retry.blockedRedirect) {
            return { status: 0, body: '', needsCaptcha: false, blockedRedirect: true };
          }
          return { status: retry.status, body: retry.body, needsCaptcha: false };
        }

        let captchaUrl = '';
        try { captchaUrl = JSON.parse(text).url || ''; } catch {}
        const hasIframe = Boolean(document.querySelector('iframe[src*="captcha-delivery.com"]'));
        if (!hasIframe && captchaUrl) {
          if (typeof window.displayDataDomeResponsePage === 'function') {
            window.displayDataDomeResponsePage(captchaUrl);
          } else {
            const existing = document.getElementById('driftune-dd-wrap');
            if (existing) existing.remove();
            const wrap = document.createElement('div');
            wrap.id = 'driftune-dd-wrap';
            wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#ffffff;';
            const ifr = document.createElement('iframe');
            ifr.src = captchaUrl;
            ifr.style.cssText = 'width:100%;height:100%;border:0;';
            wrap.appendChild(ifr);
            document.body.appendChild(wrap);
          }
        }
        return { status, body: text, needsCaptcha: true };
      } finally {
        window.removeEventListener('dd_response_passed', onPassed);
        window.removeEventListener('dd_captcha_passed', onPassed);
      }
    })()`;

    return this.execJs(this.win, script, 22000);
  }

  private async showAndWaitForCaptcha(): Promise<void> {
    if (!this.win || this.win.isDestroyed()) {
      throw new Error(t('main.webBridgeVerifyWindowUnavailable'));
    }
    const win = this.win;
    this.awaitingUserCaptcha = true;

    // Wait briefly so iframe finishes initial render before checking for hard IP block
    await new Promise((r) => setTimeout(r, 700));
    const earlyHardIp = await this.detectHardIpBlock(win);
    if (earlyHardIp !== null) {
      this.awaitingUserCaptcha = false;
      throw new DataDomeIpBlockedError(earlyHardIp || undefined);
    }

    this.centerWindowOnParent(win);
    win.show();
    win.focus();

    try {
      await new Promise<void>((resolve, reject) => {
        let done = false;
        const finish = (err?: Error) => {
          if (done) return;
          done = true;
          clearInterval(poll);
          clearTimeout(timeout);
          this.cancelActiveCaptcha = null;
          if (err) reject(err);
          else resolve();
        };

        this.cancelActiveCaptcha = () => finish(new DataDomeCancelledError());

        const timeout = setTimeout(() => {
          finish(new Error(t('main.webBridgeVerifyTimeout')));
        }, 120000);

        void this.execJs<void>(win, buildCaptchaPassedListenerScript(), 6000).catch(() => undefined);

        const poll = setInterval(() => {
          if (win.isDestroyed()) {
            finish(new DataDomeCancelledError());
            return;
          }
          void (async () => {
            const hardIp = await this.detectHardIpBlock(win);
            if (hardIp !== null) {
              finish(new DataDomeIpBlockedError(hardIp || undefined));
              return;
            }
            const passed = await this.execJs<boolean>(
              win,
              `window.__wcDdState === 'passed'`,
              4000
            ).catch(() => false);
            if (passed) finish();
          })();
        }, 350);
      });

      await new Promise((r) => setTimeout(r, 180));
    } finally {
      this.awaitingUserCaptcha = false;
      this.cancelActiveCaptcha = null;
      if (!win.isDestroyed()) {
        await this.execJs<void>(
          win,
          `document.getElementById('driftune-dd-wrap')?.remove();`,
          3000
        ).catch(() => undefined);
        win.hide();
      }
    }
  }
}
