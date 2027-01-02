/**
 * Встроенный вид SoundCloud для загрузки и редактирования треков (WebContentsView).
 *
 * Страницы официальные, в сессии persist:soundcloud (логин и прокси приложения);
 * скрипты в страницу не внедряются, внутренние API загрузки не вызываются.
 * Навигация ограничена политикой shared/uploadView: только https на soundcloud.com
 * и captcha-delivery.com, остальные ссылки уходят во внешний браузер.
 * Вид не уничтожается при уходе из раздела (загрузка не должна прерываться),
 * уничтожается при выходе из аккаунта и при закрытии окна.
 *
 * Ход загрузки отдаётся renderer событиями UploadViewStateEvent (loading/ready/
 * error/captcha + canGoBack): вид виден только когда страница реально загрузилась
 * (pageReady), до этого renderer показывает своё состояние загрузки/ошибки —
 * пустого экрана не бывает, а отказы не теряются молча.
 */
import { WebContentsView, type BrowserWindow } from 'electron';
import {
  UPLOAD_PAGE_URL,
  isAllowedUploadViewUrl,
  normalizeUploadViewBounds,
  type UploadViewBounds,
  type UploadViewErrorKind,
  type UploadViewPhase,
  type UploadViewStateEvent,
} from '../shared/uploadView';
import { safeOpenExternal } from './openExternal';

export type UploadViewNavAction = 'back' | 'reload' | 'upload' | 'mytracks';

function isCaptchaUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'captcha-delivery.com' || host.endsWith('.captcha-delivery.com');
  } catch {
    return false;
  }
}

/** Код did-fail-load → человеческая категория для текста в интерфейсе. */
function errorKindFromCode(code: number): UploadViewErrorKind {
  switch (code) {
    case -130: // ERR_PROXY_CONNECTION_FAILED
      return 'proxy';
    case -105: // ERR_NAME_NOT_RESOLVED
    case -106: // ERR_INTERNET_DISCONNECTED
    case -109: // ERR_ADDRESS_UNREACHABLE
    case -102: // ERR_CONNECTION_REFUSED
      return 'network';
    case -118: // ERR_CONNECTION_TIMED_OUT
    case -7: // ERR_TIMED_OUT
      return 'timeout';
    default:
      return 'unknown';
  }
}

export class UploadViewManager {
  private view: WebContentsView | null = null;
  private loadedUrl: string | null = null;
  /** Что попросил renderer (раздел открыт/закрыт, оверлеи). */
  private userVisible = false;
  /** Страница хотя бы раз успешно загрузилась (до этого показываем состояние renderer). */
  private pageReady = false;
  private visibleApplied = false;
  private currentPhase: UploadViewPhase = 'loading';

  constructor(
    private readonly getWindow: () => BrowserWindow | null,
    private readonly onState?: (event: UploadViewStateEvent) => void,
  ) {}

  private emitState(phase: UploadViewPhase, errorKind?: UploadViewErrorKind): void {
    this.currentPhase = phase;
    if (!this.onState) return;
    const wc = this.view?.webContents;
    let url: string | undefined;
    let canGoBack = false;
    try {
      url = wc?.getURL() || undefined;
    } catch {
      url = undefined;
    }
    try {
      canGoBack = wc ? wc.navigationHistory.canGoBack() : false;
    } catch {
      canGoBack = false;
    }
    try {
      this.onState({ phase, url, canGoBack, errorKind });
    } catch {
      // Renderer уже закрыт — состояние некому показывать.
    }
  }

  private applyVisibility(): void {
    if (!this.view) return;
    const effective = this.userVisible && this.pageReady;
    if (effective === this.visibleApplied) return;
    this.visibleApplied = effective;
    this.view.setVisible(effective);
  }

  private ensureView(): WebContentsView | null {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return null;
    if (this.view) return this.view;

    const view = new WebContentsView({
      webPreferences: {
        partition: 'persist:soundcloud',
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        spellcheck: false,
        enableWebSQL: false,
        // Без preload: страница работает сама по себе, мост приложения ей не виден.
      },
    });
    const wc = view.webContents;

    const guardNavigation = (url: string): boolean => {
      if (isAllowedUploadViewUrl(url)) return true;
      try {
        const host = new URL(url).hostname;
        console.warn(`[driftune] Встроенный вид: навигация вне SoundCloud запрещена (${host}), ссылка уходит внешнему браузеру`);
      } catch {
        console.warn('[driftune] Встроенный вид: битый URL навигации');
      }
      void safeOpenExternal(url).catch(() => undefined);
      return false;
    };

    wc.on('will-navigate', (event, url) => {
      if (!guardNavigation(url)) event.preventDefault();
    });
    wc.on('will-redirect', (event, url) => {
      if (!guardNavigation(url)) event.preventDefault();
    });
    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedUploadViewUrl(url)) {
        void this.load(url);
      } else {
        void safeOpenExternal(url).catch(() => undefined);
      }
      return { action: 'deny' };
    });
    wc.on('will-attach-webview', (event) => {
      event.preventDefault();
    });

    wc.on('did-finish-load', () => {
      this.pageReady = true;
      this.applyVisibility();
      let phase: UploadViewPhase = 'ready';
      try {
        if (isCaptchaUrl(wc.getURL())) phase = 'captcha';
      } catch {
        // URL недоступен — считаем страницу готовой.
      }
      this.emitState(phase);
    });
    const onNavigated = (url: string) => {
      if (isCaptchaUrl(url)) {
        this.emitState('captcha');
      } else {
        this.emitState(this.currentPhase);
      }
    };
    wc.on('did-navigate', (_event, url) => onNavigated(url));
    wc.on('did-navigate-in-page', (_event, url) => onNavigated(url));
    wc.on('did-fail-load', (_event, code, _desc, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3 — прервана пользователем/новой навигацией
      this.pageReady = false;
      this.applyVisibility();
      const kind = errorKindFromCode(code);
      let host = 'unknown';
      try {
        host = new URL(url).hostname.toLowerCase();
      } catch {
        // только код и хост, без содержимого страниц
      }
      console.warn(`[driftune] Встроенный вид: страница не загрузилась (код ${code}, ${kind}, хост ${host})`);
      this.emitState('error', kind);
    });
    wc.on('render-process-gone', () => {
      this.pageReady = false;
      this.applyVisibility();
      this.emitState('error', 'unknown');
    });

    win.contentView.addChildView(view);
    view.setVisible(false);
    this.view = view;
    this.loadedUrl = null;
    this.pageReady = false;
    this.visibleApplied = false;
    this.currentPhase = 'loading';
    return view;
  }

  private async load(url: string): Promise<void> {
    const view = this.view;
    if (!view || !isAllowedUploadViewUrl(url)) return;
    if (this.loadedUrl === url) {
      this.emitState(this.pageReady ? this.currentPhase : 'loading');
      return;
    }
    this.loadedUrl = url;
    this.pageReady = false;
    this.applyVisibility();
    this.emitState('loading');
    try {
      await view.webContents.loadURL(url);
    } catch {
      // Сбой загрузки (сеть/прокси): состояние ошибки уходит в renderer, повтор — «Повторить».
      this.loadedUrl = null;
      this.pageReady = false;
      this.applyVisibility();
      if (this.currentPhase !== 'error') this.emitState('error', 'unknown');
      console.warn('[driftune] Встроенный вид: страница не загрузилась');
    }
  }

  private applyBounds(bounds: UploadViewBounds): void {
    if (!this.view) return;
    this.view.setBounds(bounds);
  }

  /** Показать вид (создать при необходимости), при необходимости загрузить URL и выставить границы. */
  async show(request: { url?: string; bounds: UploadViewBounds }): Promise<boolean> {
    const view = this.ensureView();
    if (!view) return false;
    this.applyBounds(request.bounds);
    this.userVisible = true;
    this.applyVisibility();
    if (request.url && isAllowedUploadViewUrl(request.url)) {
      await this.load(request.url);
    } else if (this.pageReady) {
      this.emitState(this.currentPhase);
    } else {
      this.emitState('loading');
    }
    return true;
  }

  setBounds(raw: unknown): boolean {
    const win = this.getWindow();
    if (!win || win.isDestroyed() || !this.view) return false;
    const [width, height] = win.getContentSize();
    const bounds = normalizeUploadViewBounds(raw, width, height);
    if (!bounds) return false;
    this.applyBounds(bounds);
    return true;
  }

  setVisible(visible: boolean): boolean {
    if (!this.view) return false;
    this.userVisible = visible;
    this.applyVisibility();
    return true;
  }

  navigate(action: UploadViewNavAction, url?: string): boolean {
    const view = this.ensureView();
    if (!view) return false;
    const wc = view.webContents;
    if (action === 'back') {
      let canGoBack = false;
      try {
        canGoBack = wc.navigationHistory.canGoBack();
      } catch {
        canGoBack = false;
      }
      if (!canGoBack) return false;
      try {
        wc.navigationHistory.goBack();
      } catch {
        return false;
      }
      return true;
    }
    if (action === 'reload') {
      this.emitState('loading');
      wc.reload();
      return true;
    }
    if (action === 'upload') {
      void this.load(UPLOAD_PAGE_URL);
      return true;
    }
    if (action === 'mytracks') {
      if (!url || !isAllowedUploadViewUrl(url)) return false;
      void this.load(url);
      return true;
    }
    return false;
  }

  /** Полностью уничтожить вид: выход из аккаунта, закрытие окна. */
  destroy(): void {
    const view = this.view;
    this.view = null;
    this.loadedUrl = null;
    this.userVisible = false;
    this.pageReady = false;
    this.visibleApplied = false;
    this.currentPhase = 'loading';
    if (!view) return;
    const win = this.getWindow();
    try {
      if (win && !win.isDestroyed()) win.contentView.removeChildView(view);
    } catch {
      // Окно уже закрыто — снимать вид некуда.
    }
    try {
      view.webContents.close();
    } catch {
      // Процесс вида уже завершён.
    }
  }
}
