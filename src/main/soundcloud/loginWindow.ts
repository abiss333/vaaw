import path from 'node:path';
import { BrowserWindow, WebContentsView, ipcMain, session, type WebContents } from 'electron';
import type { ScAuthState } from '../../shared/types';
import { isAllowedLoginUrl, isLoginProvider, isSoundCloudAuthFrame, providerSelectionScript, type LoginProvider } from '../../shared/auth';
import { SOUNDCLOUD_USER_AGENT } from '../network/httpClient';
import { createLoginShell } from './loginShell';

const PARTITION = 'persist:soundcloud';
export class SoundCloudLoginWindow {
  readonly result: Promise<ScAuthState>;
  private win: BrowserWindow;
  private view: WebContentsView;
  private provider: LoginProvider | null = null;
  private active = true;
  private checking = false;
  private polling = false;
  private selected = false;
  private text = 'Выбери способ входа. Копировать токены не нужно.';
  private host = '';
  private children = new Set<BrowserWindow>();
  private attempted = new Map<string, number>();
  private selectionId = 0;

  constructor(options: {
    parent: BrowserWindow | null;
    iconPath?: string | null;
    provider?: LoginProvider;
    rejectedToken?: string | null;
    acceptToken: (token: string, active: () => boolean) => Promise<ScAuthState>;
  }) {
    const ses = session.fromPartition(PARTITION);
    ses.setUserAgent(SOUNDCLOUD_USER_AGENT);
    this.win = new BrowserWindow({
      width: 1000, height: 840, minWidth: 780, minHeight: 650, show: false,
      parent: options.parent ?? undefined, title: 'Вход в SoundCloud — WaveCloud',
      icon: options.iconPath || undefined, backgroundColor: '#101014', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, '..', 'loginPreload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false },
    });
    this.win.removeMenu();
    this.view = new WebContentsView({ webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false } });
    this.view.setBackgroundColor('#101014');
    this.win.contentView.addChildView(this.view);
    this.view.setVisible(false);
    this.win.on('resize', () => this.layout());
    this.layout();
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.win.webContents.on('will-navigate', event => event.preventDefault());
    this.protectContents(this.view.webContents);
    this.view.webContents.on('did-fail-load', (_event, code, _message, _url, isMainFrame) => {
      if (isMainFrame && code !== -3) this.status('Не удалось загрузить страницу входа. Проверьте прокси в WaveCloud и нажмите «Обновить».');
    });
    this.view.webContents.on('render-process-gone', () => this.status('Страница входа закрылась. Нажмите «Обновить» или откройте вход заново.'));
    this.win.webContents.on('did-finish-load', () => this.status(this.text));
    this.win.once('ready-to-show', () => { if (this.active) this.win.show(); });

    this.result = new Promise<ScAuthState>((resolve, reject) => {
      const finish = (state: ScAuthState) => {
        if (!this.active) return;
        this.active = false;
        resolve(state);
        this.win.close();
      };
      const readToken = async () => {
        if (!this.active || !this.selected || this.checking) return;
        this.checking = true;
        try {
          const cookies = await ses.cookies.get({ domain: 'soundcloud.com', name: 'oauth_token' });
          const candidates = [...new Set(cookies.map(cookie => cookie.value).filter(Boolean))];
          for (const token of candidates) {
            if (!this.active) return;
            if (Date.now() - (this.attempted.get(token) || 0) < 30000) continue;
            this.attempted.set(token, Date.now());
            try {
              this.status('Проверяем аккаунт в SoundCloud…');
              const state = await options.acceptToken(token, () => this.active);
              if (state.isAuthenticated && state.user) { finish(state); return; }
            } catch (error) {
              if (!this.active) return;
              this.status(error instanceof Error && /HTTP 401\b/.test(error.message)
                ? 'Предыдущая сессия отклонена. Завершите новый вход на официальной странице.'
                : 'Сессия получена, но проверить аккаунт пока не удалось. Проверьте подключение; проверка повторится автоматически.');
            }
          }
        } finally { this.checking = false; }
      };
      const changed = (_event: Electron.Event, cookie: Electron.Cookie, _cause: string, removed: boolean) => {
        if (!removed && cookie.name === 'oauth_token' && cookie.domain?.replace(/^\./, '') === 'soundcloud.com') void readToken();
      };
      ses.cookies.on('changed', changed);
      const tick = setInterval(() => {
        void readToken().catch(() => undefined);
        void this.selectOfficialButton();
      }, 1000);
      const command = (event: Electron.IpcMainEvent, value: unknown) => {
        if (!this.active || event.sender !== this.win.webContents || event.senderFrame !== this.win.webContents.mainFrame || !value || typeof value !== 'object') return;
        const data = value as { action?: string; provider?: unknown };
        if (data.action === 'close') this.win.close();
        else if (data.action === 'select' && isLoginProvider(data.provider)) void choose(data.provider);
        else if (data.action === 'reload' && this.provider) void choose(this.provider);
      };
      const choose = async (provider: LoginProvider) => {
        const id = ++this.selectionId;
        this.provider = provider; this.selected = true;
        this.children.forEach(child => { if (!child.isDestroyed()) child.close(); });
        this.view.setVisible(true); this.layout();
        this.status('Открываем официальный вход SoundCloud. Если кнопка не выбралась автоматически, нажмите её на странице.');
        // Remove only a known rejected access cookie. Preserve refresh/SSO and
        // provider cookies; never call SoundCloud's logout endpoint here.
        if (options.rejectedToken) {
          const cookies = await ses.cookies.get({ domain: 'soundcloud.com', name: 'oauth_token' }).catch(() => []);
          for (const cookie of cookies) {
            if (cookie.value === options.rejectedToken) await ses.cookies.remove(`https://${(cookie.domain || 'soundcloud.com').replace(/^\./, '')}${cookie.path || '/'}`, 'oauth_token').catch(() => undefined);
          }
        }
        if (!this.active || id !== this.selectionId) return;
        await this.view.webContents.loadURL('https://soundcloud.com/', { userAgent: SOUNDCLOUD_USER_AGENT }).catch(() => undefined);
      };
      ipcMain.on('authWindow:command', command);
      this.win.once('closed', () => {
        const cancelled = this.active;
        this.active = false; clearInterval(tick);
        ipcMain.removeListener('authWindow:command', command);
        ses.cookies.removeListener('changed', changed);
        this.children.forEach(child => { if (!child.isDestroyed()) child.destroy(); });
        if (!this.view.webContents.isDestroyed()) this.view.webContents.close();
        if (cancelled) reject(new Error('Вход отменён. Аккаунт не был подключён.'));
      });
      void this.win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(createLoginShell())}`).then(() => {
        if (options.provider) void choose(options.provider);
      }).catch(() => { if (this.active) this.win.close(); });
    });
  }

  focus(): void { if (this.active && !this.win.isDestroyed()) { this.win.show(); this.win.focus(); } }

  private layout(): void {
    const [width, height] = this.win.getContentSize();
    this.view.setBounds({ x: 0, y: 142, width, height: Math.max(0, height - 214) });
  }
  private status(text: string): void {
    this.text = text;
    if (this.win.isDestroyed()) return;
    this.win.webContents.send('authWindow:status', { text, host: this.host, active: this.selected, provider: this.provider });
  }
  private protectContents(contents: WebContents): void {
    const navigate = (event: Electron.Event, url: string) => {
      if (!isAllowedLoginUrl(url)) { event.preventDefault(); this.status('Переход за пределы сервисов входа заблокирован. Выберите другой способ входа или обновите страницу.'); }
    };
    contents.on('will-navigate', navigate);
    contents.on('will-redirect', navigate);
    contents.on('did-navigate', (_event, url) => {
      try { this.host = new URL(url).hostname; } catch { this.host = ''; }
      this.status('Завершите вход на официальной странице. Аккаунт подключится автоматически после проверки SoundCloud.');
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (!this.active || (url !== 'about:blank' && !isAllowedLoginUrl(url))) return { action: 'deny' };
      return { action: 'allow', overrideBrowserWindowOptions: {
        width: 600, height: 760, parent: this.win, modal: false,
        autoHideMenuBar: true, title: 'Подтверждение входа в SoundCloud',
        webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false },
      } };
    });
    contents.on('did-create-window', child => {
      this.children.add(child); child.removeMenu(); this.protectContents(child.webContents);
      child.on('closed', () => this.children.delete(child));
    });
    contents.on('will-attach-webview', event => event.preventDefault());
  }

  private async selectOfficialButton(): Promise<void> {
    if (!this.active || !this.provider || this.polling || this.view.webContents.isDestroyed()) return;
    this.polling = true;
    try {
      for (const frame of this.view.webContents.mainFrame.framesInSubtree) {
        if (!this.active || !isSoundCloudAuthFrame(frame.url)) continue;
        await frame.executeJavaScript(providerSelectionScript(this.provider), true).catch(() => undefined);
      }
      // Read only the browser-block diagnostic, never credentials or form values.
      const browserPages = [this.view.webContents, ...[...this.children].filter(child => !child.isDestroyed()).map(child => child.webContents)];
      for (const page of browserPages) {
        if (page.isDestroyed() || !page.getURL().startsWith('https://accounts.google.com/')) continue;
        const blocked = await page.executeJavaScript(`/disallowed_useragent|couldn.t sign you in|browser or app may not be secure|браузер.*небезопас/i.test(document.body?.innerText || '')`).catch(() => false);
        if (blocked) this.status('Google заблокировал вход из встроенного браузера. Это ограничение Google. Можно войти через почту SoundCloud, если для аккаунта настроен пароль.');
      }
    } finally { this.polling = false; }
  }
}
