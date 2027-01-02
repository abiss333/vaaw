/**
 * Встроенный вид SoundCloud для загрузки и редактирования треков (WebContentsView).
 *
 * Страницы официальные, в сессии persist:soundcloud (логин и прокси приложения);
 * скрипты в страницу не внедряются, внутренние API загрузки не вызываются.
 * Навигация ограничена политикой shared/uploadView: только https на soundcloud.com
 * и captcha-delivery.com, остальные ссылки уходят во внешний браузер.
 * Вид не уничтожается при уходе из раздела (загрузка не должна прерываться),
 * уничтожается при выходе из аккаунта и при закрытии окна.
 */
import { WebContentsView, type BrowserWindow } from 'electron';
import {
  UPLOAD_PAGE_URL,
  isAllowedUploadViewUrl,
  normalizeUploadViewBounds,
  type UploadViewBounds,
} from '../shared/uploadView';
import { safeOpenExternal } from './openExternal';

export type UploadViewNavAction = 'back' | 'reload' | 'upload' | 'mytracks';

export class UploadViewManager {
  private view: WebContentsView | null = null;
  private loadedUrl: string | null = null;
  private visible = false;

  constructor(private readonly getWindow: () => BrowserWindow | null) {}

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

    win.contentView.addChildView(view);
    this.view = view;
    this.loadedUrl = null;
    return view;
  }

  private async load(url: string): Promise<void> {
    const view = this.view;
    if (!view || !isAllowedUploadViewUrl(url)) return;
    if (this.loadedUrl === url) return;
    this.loadedUrl = url;
    try {
      await view.webContents.loadURL(url);
    } catch {
      // Сбой загрузки (сеть/прокси): страница покажет свою ошибку; повтор — кнопкой «Обновить».
      this.loadedUrl = null;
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
    this.setVisibleInternal(true);
    if (request.url && isAllowedUploadViewUrl(request.url)) {
      await this.load(request.url);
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
    this.setVisibleInternal(visible);
    return true;
  }

  private setVisibleInternal(visible: boolean): void {
    if (!this.view || this.visible === visible) return;
    this.visible = visible;
    this.view.setVisible(visible);
  }

  navigate(action: UploadViewNavAction, url?: string): boolean {
    const view = this.ensureView();
    if (!view) return false;
    const wc = view.webContents;
    if (action === 'back') {
      try {
        if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
      } catch {
        // История пуста — кнопка «Назад» молча ничего не делает.
      }
      return true;
    }
    if (action === 'reload') {
      wc.reload();
      return true;
    }
    if (action === 'upload') {
      void this.load(UPLOAD_PAGE_URL);
      return true;
    }
    if (action === 'mytracks') {
      if (url && isAllowedUploadViewUrl(url)) void this.load(url);
      return true;
    }
    return false;
  }

  /** Полностью уничтожить вид: выход из аккаунта, закрытие окна. */
  destroy(): void {
    const view = this.view;
    this.view = null;
    this.loadedUrl = null;
    this.visible = false;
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
