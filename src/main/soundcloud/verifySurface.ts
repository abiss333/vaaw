/**
 * Встроенная поверхность проверки DataDome: WebContentsView внутри главного окна.
 *
 * Капча решается пользователем в том же partition (persist:soundcloud), поэтому
 * cookie datadome подхватывается скрытым мостом автоматически. Никакого отдельного
 * окна: поверхность занимает только «дырку» карточки в интерфейсе (bounds задаёт
 * renderer через IPC с uiScale), по умолчанию скрыта и уничтожается после каждого
 * предъявления, при отмене, уходе в мини-плеер и закрытии главного окна.
 * Проверка не ослабляется: страница официальная, скрипты — только слушатель
 * прохождения (buildCaptchaPassedListenerScript) и показ iframe капчи, как раньше
 * делалось в скрытом окне моста.
 */
import { WebContentsView, session, type BrowserWindow, type WebContents } from 'electron';
import { t } from '../../i18n';
import { SOUNDCLOUD_USER_AGENT } from '../network/httpClient';
import { isAllowedUploadViewUrl } from '../../shared/uploadView';

const SOUNDCLOUD_PARTITION = 'persist:soundcloud';
const BRIDGE_URL = 'https://soundcloud.com/imprint';

/** Сколько ждём решения пользователя (прежний таймаут моста). */
export const VERIFY_TIMEOUT_MS = 120_000;
/** Если iframe/признак капчи не появился за это время — состояние ошибки в карточке. */
export const VERIFY_IFRAME_APPEAR_MS = 5_000;
const VERIFY_POLL_MS = 350;
const MIN_SURFACE_SIZE = 8;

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
 * Скрипт слушателя прохождения капчи. Сообщение с cookie принимается только от
 * доверенного origin (см. выше) и только когда строка начинается с datadome=.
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

/** Скрипт показа страницы капчи по URL из тела 403 (тот же приём, что в скрытом мосте). */
export function buildCaptchaInjectScript(captchaUrl: string): string {
  return `(() => {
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
      })()`;
}

/** Тот же stealth-набoр, что использовался в скрытом окне моста (страница SoundCloud не должна видеть webdriver). */
export const WEB_PAGE_STEALTH_SCRIPT = `(() => {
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

/** Признак жёсткой блокировки IP во фреймах страницы (без интерактивной капчи). */
const HARD_IP_BLOCK_SCRIPT = `(() => {
              const text = (document.body?.innerText || '').toLowerCase();
              const isHardMsg =
                text.includes('\u0434\u043e\u0441\u0442\u0443\u043f \u0432\u0440\u0435\u043c\u043d\u0435\u043d\u043d\u043e \u043e\u0433\u0440\u0430\u043d\u0438\u0447\u0435\u043d') ||
                text.includes('access temporarily restricted') ||
                text.includes('you have been blocked') ||
                (text.includes('\u0432 \u0442\u043e\u0439 \u0436\u0435 \u0441\u0435\u0442\u0438') && text.includes('\u0445\u043e\u0431\u043e\u0442'));
              if (!isHardMsg) return { blocked: false };
              const hasInteractive = Boolean(
                document.querySelector('canvas, .geetest_slider, #captcha-submit, [class*="slider"]')
              );
              if (hasInteractive) return { blocked: false };
              const ipMatch = text.match(/\\b(\\d{1,3}(?:\\.\\d{1,3}){3})\\b/);
              return { blocked: true, ip: ipMatch ? ipMatch[1] : '' };
            })()`;

/** Жёсткая блокировка IP на странице webContents; возвращает подсказку-IP или null. */
export async function detectHardIpBlockInContents(wc: WebContents): Promise<string | null> {
  const frames = wc.mainFrame.framesInSubtree;
  for (const frame of frames) {
    try {
      const res = (await frame.executeJavaScript(HARD_IP_BLOCK_SCRIPT, true)) as
        | { blocked: boolean; ip?: string }
        | undefined;
      if (res?.blocked) return res.ip || '';
    } catch {
      // Ignore cross-frame timing errors
    }
  }
  return null;
}

/** Блок на начальной странице снят: признаков капчи/ограничения в теле нет. */
const INITIAL_BLOCK_CLEAR_SCRIPT = `Boolean(!document.body || (!document.body.innerHTML.includes('captcha-delivery.com') && !(document.body.innerText || '').includes('\u0414\u043e\u0441\u0442\u0443\u043f \u0432\u0445\u0435\u043c\u043d\u0435\u043d\u043d\u043e \u043e\u0433\u0440\u0430\u043d\u0438\u0447\u0435\u043d')))`;

const CAPTCHA_FRAME_PRESENT_SCRIPT = `Boolean(document.querySelector('iframe[src*="captcha-delivery.com"]') || (document.body && document.body.innerHTML.includes('captcha-delivery.com')))`;

export class VerifySurfaceCancelledError extends Error {
  readonly verifyCancelled = true;
  constructor() {
    super(t('main.webBridgeCaptchaCancelled'));
    this.name = 'VerifySurfaceCancelledError';
  }
}

export class VerifySurfaceTimeoutError extends Error {
  readonly verifyTimeout = true;
  constructor() {
    super(t('main.webBridgeVerifyTimeout'));
    this.name = 'VerifySurfaceTimeoutError';
  }
}

export class VerifySurfaceIpBlockedError extends Error {
  readonly verifyIpBlocked = true;
  constructor(readonly ipHint?: string) {
    super(t('main.webBridgeIpBlocked', { host: ipHint ? ` (${ipHint})` : '' }));
    this.name = 'VerifySurfaceIpBlockedError';
  }
}

export class VerifySurfaceMiniUnavailableError extends Error {
  readonly verifyMiniUnavailable = true;
  constructor() {
    super(t('main.verifyMiniUnavailable'));
    this.name = 'VerifySurfaceMiniUnavailableError';
  }
}

export type VerifyPhase = 'loading' | 'waiting' | 'passed' | 'error' | 'ip-blocked' | 'timeout' | 'cancelled';

export interface VerifyRectInput {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VerifySurfaceBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Границы поверхности в DIP главного окна.
 * rect приходит от renderer как уже отмасштабированный CSS zoom'ом (uiScale):
 * getBoundingClientRect под zoom возвращает px после масштаба, поэтому делим на uiScale.
 * Мини-плеер, пустой/битый rect и нулевые размеры → null (поверхность скрыта).
 */
export function computeVerifySurfaceBounds(
  contentSize: { width: number; height: number },
  rect: VerifyRectInput | null,
  uiScale: number,
  isMiniMode: boolean,
): VerifySurfaceBounds | null {
  if (isMiniMode || !rect) return null;
  const raw = [rect.x, rect.y, rect.width, rect.height, contentSize.width, contentSize.height];
  if (!raw.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const scale = typeof uiScale === 'number' && Number.isFinite(uiScale) && uiScale > 0 ? uiScale : 1;
  const contentWidth = Math.floor(contentSize.width);
  const contentHeight = Math.floor(contentSize.height);
  if (contentWidth < MIN_SURFACE_SIZE || contentHeight < MIN_SURFACE_SIZE) return null;
  const x = Math.round(rect.x / scale);
  const y = Math.round(rect.y / scale);
  const width = Math.round(rect.width / scale);
  const height = Math.round(rect.height / scale);
  const left = Math.max(0, x);
  const top = Math.max(0, y);
  const right = Math.min(contentWidth, x + width);
  const bottom = Math.min(contentHeight, y + height);
  const clampedWidth = right - left;
  const clampedHeight = bottom - top;
  if (clampedWidth < MIN_SURFACE_SIZE || clampedHeight < MIN_SURFACE_SIZE) return null;
  return { x: left, y: top, width: clampedWidth, height: clampedHeight };
}

export interface VerifyPresentOptions {
  /** 'initial' — страница сама заблокирована при загрузке; 'captcha' — капча по запросу API. */
  mode: 'initial' | 'captcha';
  /** URL страницы капчи из тела 403 (для режима 'captcha', если известен). */
  captchaUrl?: string;
}

export interface VerifySurfaceManagerOptions {
  isMiniMode: () => boolean;
  onPhase: (phase: VerifyPhase) => void;
}

interface PresentSession {
  opts: VerifyPresentOptions;
  resolve: () => void;
  reject: (err: Error) => void;
  deadlineAt: number;
  iframeDeadlineAt: number;
  iframeErrorReported: boolean;
  pollTimer: ReturnType<typeof setInterval> | null;
  loading: boolean;
}

export class VerifySurfaceManager {
  private view: WebContentsView | null = null;
  private session: PresentSession | null = null;
  private lastRect: { rect: VerifyRectInput; uiScale: number } | null = null;
  private boundWindow: BrowserWindow | null = null;
  private boundResizeHandler: (() => void) | null = null;

  constructor(
    private readonly getWindow: () => BrowserWindow | null,
    private readonly options: VerifySurfaceManagerOptions,
  ) {}

  private emitPhase(phase: VerifyPhase): void {
    try {
      this.options.onPhase(phase);
    } catch {
      // Слушатель фаз в main может отсутствовать (окно закрыто) — не падаем.
    }
  }

  private bindWindow(win: BrowserWindow): void {
    if (this.boundWindow === win) return;
    if (this.boundWindow && !this.boundWindow.isDestroyed() && this.boundResizeHandler) {
      this.boundWindow.removeListener('resize', this.boundResizeHandler);
      this.boundWindow.removeListener('maximize', this.boundResizeHandler);
      this.boundWindow.removeListener('unmaximize', this.boundResizeHandler);
      this.boundWindow.removeListener('restore', this.boundResizeHandler);
    }
    this.boundWindow = win;
    this.boundResizeHandler = () => this.refreshRect();
    win.on('resize', this.boundResizeHandler);
    win.on('maximize', this.boundResizeHandler);
    win.on('unmaximize', this.boundResizeHandler);
    win.on('restore', this.boundResizeHandler);
  }

  private ensureView(): WebContentsView | null {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return null;
    this.bindWindow(win);
    if (this.view) return this.view;

    const ses = session.fromPartition(SOUNDCLOUD_PARTITION);
    ses.setUserAgent(SOUNDCLOUD_USER_AGENT);
    const view = new WebContentsView({
      webPreferences: {
        partition: SOUNDCLOUD_PARTITION,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    const wc = view.webContents;
    wc.setUserAgent(SOUNDCLOUD_USER_AGENT);
    wc.setAudioMuted(true);

    const guardNavigation = (url: string): boolean => {
      if (isAllowedUploadViewUrl(url)) return true;
      try {
        console.warn(`[driftune] Встроенная проверка: навигация вне SoundCloud запрещена (${new URL(url).hostname})`);
      } catch {
        console.warn('[driftune] Встроенная проверка: битый URL навигации');
      }
      return false;
    };
    wc.on('will-navigate', (event, url) => {
      if (!guardNavigation(url)) event.preventDefault();
    });
    wc.on('will-redirect', (event, url) => {
      if (!guardNavigation(url)) event.preventDefault();
    });
    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedUploadViewUrl(url)) void wc.loadURL(url).catch(() => undefined);
      return { action: 'deny' };
    });
    wc.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
    wc.on('dom-ready', () => {
      void wc.executeJavaScript(WEB_PAGE_STEALTH_SCRIPT, true).catch(() => undefined);
    });
    wc.on('render-process-gone', () => {
      this.finishSession(new VerifySurfaceCancelledError());
    });

    win.contentView.addChildView(view);
    view.setVisible(false);
    this.view = view;
    return view;
  }

  /** Запомнить rect «дырки» от renderer (или null — скрыть) и применить bounds. */
  setRect(input: { rect: VerifyRectInput; uiScale: number } | null): boolean {
    this.lastRect = input && input.rect ? { rect: input.rect, uiScale: input.uiScale } : null;
    this.applyBounds();
    return this.view !== null && this.session !== null;
  }

  /** Пересчитать bounds по последнему rect и текущему размеру окна (resize/maximize). */
  refreshRect(): void {
    this.applyBounds();
  }

  private applyBounds(): void {
    if (!this.view || !this.session) return;
    const win = this.getWindow();
    if (!win || win.isDestroyed()) {
      this.view.setVisible(false);
      return;
    }
    const [width, height] = win.getContentSize();
    const bounds = computeVerifySurfaceBounds(
      { width, height },
      this.lastRect?.rect ?? null,
      this.lastRect?.uiScale ?? 1,
      this.options.isMiniMode(),
    );
    if (bounds) {
      this.view.setBounds(bounds);
      this.view.setVisible(true);
    } else {
      this.view.setVisible(false);
    }
  }

  isPresenting(): boolean {
    return this.session !== null;
  }

  /**
   * Предъявить проверку пользователю во встроенной поверхности.
   * Resolve — проверка пройдена; reject — отмена/таймаут/блокировка IP/мини-плеер.
   */
  present(opts: VerifyPresentOptions): Promise<void> {
    if (this.options.isMiniMode()) {
      return Promise.reject(new VerifySurfaceMiniUnavailableError());
    }
    const view = this.ensureView();
    if (!view) {
      return Promise.reject(new VerifySurfaceMiniUnavailableError());
    }
    this.finishSession(new VerifySurfaceCancelledError(), false);

    return new Promise<void>((resolve, reject) => {
      const now = Date.now();
      this.session = {
        opts,
        resolve,
        reject,
        deadlineAt: now + VERIFY_TIMEOUT_MS,
        iframeDeadlineAt: now + VERIFY_IFRAME_APPEAR_MS,
        iframeErrorReported: false,
        pollTimer: null,
        loading: true,
      };
      this.applyBounds();
      view.webContents.focus();
      void this.loadAndPrepare().catch(() => undefined);
    });
  }

  private async loadAndPrepare(): Promise<void> {
    const session = this.session;
    const view = this.view;
    if (!session || !view) return;
    this.emitPhase('loading');
    try {
      await view.webContents.loadURL(BRIDGE_URL, { userAgent: SOUNDCLOUD_USER_AGENT });
    } catch {
      // Страница ошибки останется в виде; пользователь может нажать «Обновить».
      if (this.session !== session) return;
      this.emitPhase('error');
    }
    if (this.session !== session) return;
    session.loading = false;

    if (session.opts.mode === 'captcha') {
      await view.webContents
        .executeJavaScript(buildCaptchaPassedListenerScript(), true)
        .catch(() => undefined);
      if (session.opts.captchaUrl) {
        await view.webContents
          .executeJavaScript(buildCaptchaInjectScript(session.opts.captchaUrl), true)
          .catch(() => undefined);
      }
    }
    if (this.session !== session) return;
    this.emitPhase('waiting');
    this.startPolling(session);
  }

  private startPolling(session: PresentSession): void {
    if (session.pollTimer) clearInterval(session.pollTimer);
    session.pollTimer = setInterval(() => {
      void this.pollOnce(session);
    }, VERIFY_POLL_MS);
  }

  private async pollOnce(session: PresentSession): Promise<void> {
    if (this.session !== session || session.loading) return;
    const view = this.view;
    const win = this.getWindow();
    if (!view || !win || win.isDestroyed()) {
      this.finishSession(new VerifySurfaceCancelledError());
      return;
    }
    const wc = view.webContents;
    try {
      const hardIp = await detectHardIpBlockInContents(wc);
      if (this.session !== session) return;
      if (hardIp !== null) {
        this.finishSession(new VerifySurfaceIpBlockedError(hardIp || undefined));
        return;
      }

      if (session.opts.mode === 'initial') {
        const clear = (await wc.executeJavaScript(INITIAL_BLOCK_CLEAR_SCRIPT, true)) as boolean;
        if (this.session !== session) return;
        if (clear) {
          this.finishSession(null);
          return;
        }
      } else {
        const passed = (await wc.executeJavaScript(`window.__wcDdState === 'passed'`, true)) as boolean;
        if (this.session !== session) return;
        if (passed) {
          this.finishSession(null);
          return;
        }
        if (!session.iframeErrorReported && Date.now() > session.iframeDeadlineAt) {
          const framePresent = (await wc.executeJavaScript(CAPTCHA_FRAME_PRESENT_SCRIPT, true)) as boolean;
          if (this.session !== session) return;
          if (!framePresent) {
            session.iframeErrorReported = true;
            this.emitPhase('error');
          } else {
            session.iframeErrorReported = true;
          }
        }
      }

      if (Date.now() > session.deadlineAt) {
        this.finishSession(new VerifySurfaceTimeoutError());
      }
    } catch {
      // Тайминги фреймов/навигация — следующий опрос через интервал.
    }
  }

  private finishSession(error: Error | null, destroyView = true): void {
    const session = this.session;
    if (!session) return;
    this.session = null;
    if (session.pollTimer) {
      clearInterval(session.pollTimer);
      session.pollTimer = null;
    }
    if (error instanceof VerifySurfaceCancelledError) this.emitPhase('cancelled');
    else if (error instanceof VerifySurfaceTimeoutError) this.emitPhase('timeout');
    else if (error instanceof VerifySurfaceIpBlockedError) this.emitPhase('ip-blocked');
    else if (!error) this.emitPhase('passed');
    if (destroyView) this.destroyView();
    if (error) session.reject(error);
    else session.resolve();
  }

  /** Отмена пользователем (кнопка/Esc/клик по фону): промис предъявления отклоняется отменой. */
  cancel(): boolean {
    if (!this.session) return false;
    this.finishSession(new VerifySurfaceCancelledError());
    return true;
  }

  /** «Обновить» в карточке: перезагрузить страницу проверки и подготовить капчу заново. */
  refresh(): boolean {
    const session = this.session;
    if (!session || !this.view) return false;
    if (session.pollTimer) {
      clearInterval(session.pollTimer);
      session.pollTimer = null;
    }
    const now = Date.now();
    session.deadlineAt = now + VERIFY_TIMEOUT_MS;
    session.iframeDeadlineAt = now + VERIFY_IFRAME_APPEAR_MS;
    session.iframeErrorReported = false;
    session.loading = true;
    this.applyBounds();
    void this.loadAndPrepare().catch(() => undefined);
    return true;
  }

  private destroyView(): void {
    const view = this.view;
    this.view = null;
    if (!view) return;
    const win = this.getWindow();
    try {
      if (win && !win.isDestroyed()) win.contentView.removeChildView(view);
    } catch {
      // Окно уже закрыто.
    }
    try {
      view.webContents.close();
    } catch {
      // Процесс вида уже завершён.
    }
  }

  /** Полностью завершить предъявление и уничтожить поверхность (мини-плеер, закрытие окна, сброс). */
  destroy(): void {
    this.finishSession(new VerifySurfaceCancelledError());
    this.destroyView();
  }
}
