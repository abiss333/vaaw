import type { ProfileEditFields } from '../shared/profileEdit';
import { cleanupLegacyChromeBridge } from './chromeCleanup';
import { denyAllSessionPermissions } from './sessionPermissions';
import { isLoginProvider } from '../shared/auth';
import { decodeProfileImage } from './soundcloud/profileImages';
import { setCloudflareDnsEnabled } from './network/dnsFallback';
import { launchWithNetwork } from './startup';
import { DiscordPresence, type PresenceUpdate } from './discordPresence';
import { LastfmService } from './lastfm';
import { UploadViewManager, type UploadViewNavAction } from './uploadView';
import { isAllowedUploadViewUrl, normalizeUploadViewBounds } from '../shared/uploadView';
import { normalizeTrackChangeInfo, shouldShowTrackNotification } from '../shared/trackNotification';
const discordPresence = new DiscordPresence();
let lastfmService: LastfmService | null = null;
const uploadViewManager = new UploadViewManager(() => mainWindow, (state) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('uploadView:stateChanged', state);
  }
});
import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  session,
  Tray,
} from 'electron';
import type {
  AppSettings,
  ScNotificationFilter,
  ScTrack,
  StreamResolveOptions,
  WindowBounds,
} from '../shared/types';
import type { WaveGenerationParams } from '../shared/wave';
import { registerShortcuts } from './shortcutRegistration';
import type { MediaShortcutAction, ShortcutRegistrationStatus } from '../shared/shortcuts';
import { SOUNDCLOUD_SEC_CH_UA, SOUNDCLOUD_USER_AGENT } from './network/httpClient';
import { MediaRelayServer } from './network/mediaRelay';
import { ProxyManager } from './network/proxyManager';
import { importProxyFromUrlOrText } from './network/subscription';
import { SoundCloudApi } from './soundcloud/api';
import { SoundCloudAuth } from './soundcloud/auth';
import { ClientIdService } from './soundcloud/clientId';
import { SoundCloudWebBridge } from './soundcloud/webBridge';
import { VerifySurfaceManager } from './soundcloud/verifySurface';
import { AppStore } from './store';
import { checkForUpdates, getUpdateStatus, openUpdatePage, setUpdateCheckAgentProvider } from './updateCheck';
import { initialUpdateStatus } from '../shared/update';
import { copySupportReportToClipboard } from './supportReport';
import { initAutoUpdater, startDownloadAvailableUpdate } from './autoUpdater';
import { isAppOwnUrl, isPermissionAllowedWithDetails, isSafeExternalUrl, type AppUrlOptions } from '../shared/externalUrl';
import { safeOpenExternal } from './openExternal';
import { assertTrustedSender, type TrustedSenderDeps } from './ipcTrust';
import { initI18n, setLanguage as setI18nLanguage, t } from '../i18n';
import { logStartup } from './startupLog';
import { NetworkMonitor } from './network/networkMonitor';


let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let lastRendererRecoveryAt = 0;
let startupNetworkReady: Promise<void> = Promise.resolve();

let savedNormalBounds: Electron.Rectangle | null = null;
let isMiniMode = false;

/**
 * One-time migration for the pre-rename era: the per-user data folder used to be
 * %APPDATA%/WaveCloud (old productName). If the new Driftune folder does not exist yet,
 * move the whole folder so settings, window state and the persist:soundcloud session carry over.
 * If both exist, nothing is touched.
 */
(function migrateLegacyUserDataFolder(): void {
  try {
    if (process.platform !== 'win32') return;
    const appData = process.env.APPDATA;
    if (!appData) return;
    const legacyDir = path.join(appData, 'WaveCloud');
    const newDir = path.join(appData, 'Driftune');
    if (fs.existsSync(legacyDir) && !fs.existsSync(newDir)) {
      fs.renameSync(legacyDir, newDir);
      console.log('[driftune] migrated userData folder from legacy WaveCloud');
    }
  } catch (error) {
    console.warn('[driftune] legacy userData migration skipped:', error instanceof Error ? error.message : error);
  }
})();

// Тестовая сборка («Driftune Test»): маркер resources/test-build.txt попадает в asar только
// в тестовом конфиге сборки. Идентичность отдельная: имя, AppUserModelId и свой userData,
// обновления в main не инициализируются (см. initAutoUpdater ниже).
const isTestBuild =
  app.isPackaged && fs.existsSync(path.join(app.getAppPath(), 'resources', 'test-build.txt'));
if (isTestBuild) {
  app.setName('Driftune Test');
  app.setPath('userData', path.join(app.getPath('appData'), 'Driftune Test'));
} else {
  app.setName('Driftune');
}
if (process.platform === 'win32') {
  app.setAppUserModelId(isTestBuild ? 'app.driftune.test' : 'app.driftune.desktop');
}
ipcMain.on('app:isTestBuild', (event) => {
  event.returnValue = isTestBuild;
});

// Optimize Chromium processes and RAM footprint: avoid idle spare renderer processes and cap cache/heap
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,BackForwardCache');
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('renderer-process-limit', '2');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=768');
app.commandLine.appendSwitch('disk-cache-size', String(50 * 1024 * 1024));
app.commandLine.appendSwitch('media-cache-size', String(50 * 1024 * 1024));

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

let store: AppStore;
let proxyManager: ProxyManager;
let networkMonitor: NetworkMonitor | null = null;
let mediaRelay: MediaRelayServer;
let clientIdService: ClientIdService;
let webBridge: SoundCloudWebBridge;
let verifySurfaceManager: VerifySurfaceManager | null = null;
let api: SoundCloudApi;
let auth: SoundCloudAuth;

function resolveIconPath(): string | null {
  const names = process.platform === 'win32' ? ['icon.ico', 'icon.png'] : ['icon.png'];
  const candidates: string[] = [];
  for (const name of names) {
    candidates.push(
      path.join(process.resourcesPath || '', name),
      path.join(app.getAppPath(), 'resources', name),
      path.join(process.cwd(), 'resources', name)
    );
  }
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function createTrayIcon(): Electron.NativeImage {
  const iconPath = resolveIconPath();
  if (iconPath) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img.resize({ width: 20, height: 20 });
  }
  // Fallback 16x16 orange square bitmap
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const offset = i * 4;
    buf[offset] = 0x00;     // B
    buf[offset + 1] = 0x55; // G
    buf[offset + 2] = 0xff; // R
    buf[offset + 3] = 0xff; // A
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

/** Состояние регистрации настраиваемых сочетаний — отдаём в настройки через IPC. */
let shortcutRegistration: ShortcutRegistrationStatus = { toggle: 'ok', next: 'ok', previous: 'ok', stop: 'ok' };

function registerGlobalMediaShortcuts(enabled: boolean): void {
  const actionToCmd: Record<MediaShortcutAction, 'toggle' | 'next' | 'prev' | 'stop'> = {
    toggle: 'toggle',
    next: 'next',
    previous: 'prev',
    stop: 'stop',
  };
  const result = registerShortcuts(globalShortcut, enabled, store.getSettings().shortcutBindings, (action) => {
    mainWindow?.webContents.send('player:command', actionToCmd[action]);
  });
  shortcutRegistration = result.registration;
}

function setupCdnCorsHeaders(): void {
  session.defaultSession.webRequest.onHeadersReceived(
    {
      urls: ['https://*/*', 'http://*/*'],
    },
    (details, callback) => {
      const u = details.url.toLowerCase();
      const isMediaOrSc =
        details.resourceType === 'media' ||
        u.includes('sndcdn.com') ||
        u.includes('soundcloud.cloud') ||
        u.includes('soundcloud.com') ||
        u.includes('.m3u8') ||
        u.includes('.mp3') ||
        u.includes('.aac') ||
        u.includes('.m4a') ||
        u.includes('.m4s') ||
        u.includes('.ts');

      if (!isMediaOrSc) {
        callback({ responseHeaders: details.responseHeaders });
        return;
      }

      const headers = { ...(details.responseHeaders || {}) };
      for (const key of Object.keys(headers)) {
        if (key.toLowerCase() === 'access-control-allow-origin') {
          delete headers[key];
        }
      }
      headers['Access-Control-Allow-Origin'] = ['*'];
      callback({ responseHeaders: headers });
    }
  );
}

function setupSoundCloudSessionStealth(): void {
  const scSes = session.fromPartition('persist:soundcloud');
  scSes.setUserAgent(SOUNDCLOUD_USER_AGENT);

  scSes.webRequest.onBeforeSendHeaders((details, callback) => {
    const reqHeaders = { ...(details.requestHeaders || {}) };
    for (const key of Object.keys(reqHeaders)) {
      const lower = key.toLowerCase();
      if (lower === 'user-agent') {
        reqHeaders[key] = SOUNDCLOUD_USER_AGENT;
      } else if (lower === 'sec-ch-ua') {
        reqHeaders[key] = SOUNDCLOUD_SEC_CH_UA;
      } else if (lower === 'sec-ch-ua-mobile') {
        reqHeaders[key] = '?0';
      } else if (lower === 'sec-ch-ua-platform') {
        reqHeaders[key] = '"Windows"';
      } else if (lower === 'sec-ch-ua-full-version-list') {
        delete reqHeaders[key];
      }
    }
    callback({ requestHeaders: reqHeaders });
  });
}

/** Адреса самого приложения для навигации и проверки отправителя IPC. */
function getAppUrlOptions(): AppUrlOptions {
  return {
    packaged: app.isPackaged,
    devServerUrl: process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173',
    distDir: path.join(__dirname, '../../dist'),
  };
}

function hostForLog(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase() || t('shared.invalidHost');
  } catch {
    return t('shared.invalidHost');
  }
}

/** will-navigate/will-redirect: разрешены только адреса самого приложения. */
function onAppNavigation(event: Electron.Event, url: string): void {
  if (!isAppOwnUrl(url, getAppUrlOptions())) {
    console.warn(`[driftune] Навигация заблокирована: ${hostForLog(url)}`);
    event.preventDefault();
  }
}

/**
 * Разрешения сессии главного окна: буфер + (только по явному действию пользователя) аудио —
 * нужно, чтобы показать названия устройств вывода. Видео не выдаём.
 */
function mediaTypesOf(details: unknown): readonly string[] | undefined {
  const list = (details as { mediaTypes?: unknown } | undefined)?.mediaTypes;
  return Array.isArray(list) ? (list as string[]) : undefined;
}

function setupSessionPermissionHandlers(): void {
  // Сессия SoundCloud: разрешения запрещены полностью (см. sessionPermissions).
  denyAllSessionPermissions(session.fromPartition('persist:soundcloud'));
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    const granted = isPermissionAllowedWithDetails(permission, mediaTypesOf(details));
    if (!granted) console.warn(`[driftune] Разрешение заблокировано: ${permission}`);
    callback(granted);
  });
  ses.setPermissionCheckHandler((_webContents, permission, _requestingOrigin, details) =>
    isPermissionAllowedWithDetails(permission, mediaTypesOf(details))
  );
}

function loadMainWindowContent(win: BrowserWindow): void {
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (!app.isPackaged) {
    void win.loadURL(devUrl).catch((error) => logStartup('Renderer load failed', error));
  } else {
    void win.loadFile(path.join(__dirname, '../../dist/index.html')).catch((error) => logStartup('Renderer load failed', error));
  }
}

function recoverMainWindow(win: BrowserWindow): void {
  const now = Date.now();
  if (now - lastRendererRecoveryAt < 3000) return;
  lastRendererRecoveryAt = now;
  if (!win.isDestroyed()) {
    loadMainWindowContent(win);
  }
}

function createMainWindow(): void {
  const iconPath = resolveIconPath();

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 620,
    title: app.getName(),
    frame: false,
    backgroundColor: '#09090d',
    show: true,
    icon: iconPath || undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: false,
      enableWebSQL: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false);
  });

  mainWindow.on('app-command', (event, command) => {
    if (command === 'browser-backward') {
      event.preventDefault();
      mainWindow?.webContents.send('nav:command', 'back');
    } else if (command === 'browser-forward') {
      event.preventDefault();
      mainWindow?.webContents.send('nav:command', 'forward');
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    verifySurfaceManager?.destroy();
    uploadViewManager.destroy();
    mainWindow = null;
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    console.error('[Driftune] Main renderer exited:', details.reason, details.exitCode);
    if (details.reason !== 'clean-exit' && mainWindow) {
      recoverMainWindow(mainWindow);
    }
  });

  // Внешняя навигация из приложения запрещена: остаёмся внутри своего адреса.
  mainWindow.webContents.on('will-navigate', onAppNavigation);
  mainWindow.webContents.on('will-redirect', onAppNavigation);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void safeOpenExternal(url).catch((error) => {
        console.warn('[driftune] Не удалось открыть ссылку:', error instanceof Error ? error.message : 'error');
      });
    }
    return { action: 'deny' };
  });

  loadMainWindowContent(mainWindow);
}

function buildTrayMenuTemplate(): Electron.MenuItemConstructorOptions[] {
  return [
    {
      label: t('main.trayOpen'),
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: 'separator' },
    {
      label: t('main.trayTogglePlay'),
      click: () => mainWindow?.webContents.send('player:command', 'toggle'),
    },
    {
      label: t('main.trayNext'),
      click: () => mainWindow?.webContents.send('player:command', 'next'),
    },
    {
      label: t('main.trayPrev'),
      click: () => mainWindow?.webContents.send('player:command', 'prev'),
    },
    {
      label: t('main.trayStop'),
      click: () => mainWindow?.webContents.send('player:command', 'stop'),
    },
    { type: 'separator' },
    {
      label: t('main.trayQuit'),
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ];
}

function createTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip(t('main.trayTooltip'));
  const menu = Menu.buildFromTemplate(buildTrayMenuTemplate());

  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (!mainWindow) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
    }
  });
}

/** Пересобрать меню трея после смены языка (без пересоздания Tray). */
function refreshTrayLanguage(): void {
  if (!tray) return;
  tray.setToolTip(t('main.trayTooltip'));
  tray.setContextMenu(Menu.buildFromTemplate(buildTrayMenuTemplate()));
}

function registerIpcHandlers(): void {
  const trustedDeps: TrustedSenderDeps = {
    getMainWindowWebContents: () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null),
    appUrlOptions: getAppUrlOptions,
  };
  /** Единая регистрация IPC-обработчиков с проверкой отправителя (только главное окно). */
  const handle = (channel: string, handler: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown) => {
    ipcMain.handle(channel, (event, ...args: any[]) => {
      assertTrustedSender(event, trustedDeps);
      return handler(event, ...args);
    });
  };
  const handleNetwork = (channel: string, handler: (event: Electron.IpcMainInvokeEvent, ...args: any[]) => unknown) => {
    handle(channel, async (event, ...args: any[]) => {
      await startupNetworkReady;
      return handler(event, ...args);
    });
  };
  const getMyUserId = async () => {
    const profile = store.getUserProfile() || (await api.getMe());
    return profile.id;
  };

  handle('i18n:setLanguage', (_e, language: unknown) => {
    const next = typeof language === 'string' ? language : '';
    void setI18nLanguage(next).then(() => refreshTrayLanguage()).catch(() => { /* tray недоступен до готовности */ });
    return true;
  });

  handle('window:control', (_e, action: 'minimize' | 'maximize' | 'close' | 'quit') => {
    if (action === 'quit') {
      isQuitting = true;
      app.quit();
      return;
    }
    if (!mainWindow) return;
    if (action === 'minimize') mainWindow.minimize();
    if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    }
    if (action === 'close') mainWindow.close();
  });

  handle('window:setMiniMode', (_e, enabled: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const nextMini = Boolean(enabled);
    if (nextMini === isMiniMode) return;
    isMiniMode = nextMini;

    if (nextMini) {
      verifySurfaceManager?.destroy();
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      }
      savedNormalBounds = mainWindow.getBounds();
      mainWindow.setMinimumSize(340, 164);
      mainWindow.setSize(420, 204);
      // Disable OS border edge hit-testing in mini mode so bottom seek bar clicks cleanly;
      // corner resize handles in MiniPlayerView drive window:setMiniBounds instead.
      mainWindow.setResizable(false);
      mainWindow.setAlwaysOnTop(true, 'floating');
    } else {
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setResizable(true);
      mainWindow.setMinimumSize(940, 620);
      if (savedNormalBounds) {
        mainWindow.setBounds({
          ...savedNormalBounds,
          width: Math.max(940, savedNormalBounds.width),
          height: Math.max(620, savedNormalBounds.height),
        });
      } else {
        mainWindow.setSize(1280, 820);
      }
    }
  });

  handle('window:getBounds', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    return mainWindow.getBounds();
  });

  handle('window:setMiniBounds', (_e, bounds: WindowBounds) => {
    if (!mainWindow || mainWindow.isDestroyed() || !isMiniMode) return;
    const width = Math.max(340, Math.min(920, Math.round(bounds.width)));
    const height = Math.max(164, Math.min(760, Math.round(bounds.height)));
    const x = Math.round(bounds.x);
    const y = Math.round(bounds.y);
    mainWindow.setBounds({ x, y, width, height }, false);
  });

  handle('window:setAlwaysOnTop', (_e, alwaysOnTop: boolean) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setAlwaysOnTop(Boolean(alwaysOnTop), 'floating');
  });

  handle('window:isMaximized', () => Boolean(mainWindow?.isMaximized()));

  handle('settings:get', () => store.getSettings());
  handle('shortcuts:status', () => shortcutRegistration);

  handle('settings:saveVolume', (_e, volume: number) => {
    store.setVolume(volume);
  });

  handle('settings:save', async (_e, nextSettings: AppSettings) => {
    const prev = store.getSettings();
    const networkChanged =
      prev.activeProfileId !== nextSettings.activeProfileId ||
      prev.autoConnectProxy !== nextSettings.autoConnectProxy ||
      JSON.stringify(prev.profiles) !== JSON.stringify(nextSettings.profiles);

    const saved = store.saveSettings({ ...nextSettings, audioQuality: 'auto', minimizeToTray: true, globalShortcuts: true });
    setCloudflareDnsEnabled(Boolean(saved.useCloudflareDns));
    const shortcutBindingsChanged =
      JSON.stringify(prev.shortcutBindings ?? null) !== JSON.stringify(saved.shortcutBindings ?? null);
    if (prev.globalShortcuts !== saved.globalShortcuts || shortcutBindingsChanged) {
      registerGlobalMediaShortcuts(saved.globalShortcuts);
    }
    if (networkChanged) {
      await proxyManager.applySettings(saved);
      await webBridge.reset();
    }
    return saved;
  });

  handle('update:check', () => (isTestBuild ? getUpdateStatus() : checkForUpdates({ manual: true })));
  handle('update:download', () => (isTestBuild ? getUpdateStatus() : startDownloadAvailableUpdate()));
  handle('support:copyReport', (_event, failureCategory?: unknown) =>
    copySupportReportToClipboard(
      { getConnectionStatus: () => proxyManager?.getStatus() ?? null },
      typeof failureCategory === 'string' ? failureCategory : undefined
    )
  );
  handle('update:getStatus', () => getUpdateStatus());
  handle('update:openPage', () => (isTestBuild ? getUpdateStatus() : openUpdatePage()));

  handle('network:status', () => proxyManager.getStatus());

  // Рендерер сообщает об online/offline (window events) — best-effort сигнал watchdog'у.
  ipcMain.on('network:osNetworkChange', (_event, online: unknown) => {
    networkMonitor?.handleOsNetworkChange(Boolean(online));
  });

  handle('network:apply', async (_e, profileId?: string) => {
    const settings = store.getSettings();
    if (profileId) {
      settings.activeProfileId = profileId;
      store.saveSettings(settings);
    }
    const status = await proxyManager.applySettings(settings);
    await webBridge.reset();
    return status;
  });

  handle('network:diagnostics', () =>
    proxyManager.runDiagnostics(() => clientIdService.validateCurrent())
  );

  handle('network:importUrl', async (_e, urlOrText: string) => {
    const active = store
      .getSettings()
      .profiles.find((p) => p.id === store.getSettings().activeProfileId);
    return importProxyFromUrlOrText(urlOrText, active?.localPort || 17890, () =>
      proxyManager.getAgent()
    );
  });

  handle('auth:state', async (_e, refreshFromRemote?: boolean) => {
    if (!refreshFromRemote) return auth.getCachedAuthState();
    await startupNetworkReady;
    return auth.getAuthState(true);
  });
  handleNetwork('auth:loginWindow', (_event, provider?: unknown) => {
    if (provider !== undefined && !isLoginProvider(provider)) throw new Error(t('main.unknownLoginProvider'));
    return auth.openLoginWindow(mainWindow, resolveIconPath(), provider);
  });
  handleNetwork('auth:loginToken', (_e, token: string) => auth.loginWithToken(token));
  handleNetwork('auth:logout', async () => {
    await webBridge.reset();
    store.clearLocalPlayHistory();
    return auth.logout();
  });
  handleNetwork('auth:demoMode', (_e, enabled: boolean) => {
    store.setDemoMode(enabled);
    return auth.getAuthState(false);
  });

  handleNetwork('sc:likes', async (_e, cursor?: string | null) => {
    const user = store.getUserProfile() || (await api.getMe());
    const result = await api.getTrackLikes(user.id, cursor);
    const merged = new Set(auth.getCachedLikedIds());
    for (const item of result.items) {
      if (item.track?.id) merged.add(item.track.id);
    }
    auth.setCachedLikedIds(Array.from(merged), false);
    return result;
  });

  handleNetwork('sc:history', async (_e, cursor?: string | null) => {
    const remote = await api.getPlayHistory(cursor).catch(() => ({ items: [], nextHref: null }));
    if (cursor) return remote;
    const local = store.getLocalPlayHistory();
    const byTrackId = new Map<number, typeof local[number]>();
    for (const item of [...local, ...remote.items]) {
      if (!item?.track?.id) continue;
      const tid = item.track_id || item.track.id;
      const prev = byTrackId.get(tid);
      if (!prev || item.played_at > prev.played_at) {
        byTrackId.set(tid, { ...item, track_id: tid });
      }
    }
    const merged = Array.from(byTrackId.values()).sort((a, b) => b.played_at - a.played_at);
    return {
      items: merged,
      nextHref: remote.nextHref,
    };
  });
  handleNetwork('sc:recordHistory', async (_e, track: ScTrack) => {
    store.recordLocalPlayHistory(track);
    await api.recordPlayHistory(track);
  });
  handleNetwork('sc:stream', (_e, cursor?: string | null) => api.getStreamFeed(cursor));
  handleNetwork('sc:recommendations', (_e, genre?: string, seedTrack?: ScTrack | null) =>
    api.getRecommendations(genre, seedTrack)
  );
  handleNetwork('sc:wave', (_e, params: WaveGenerationParams) => api.getMyWave(params));

  handleNetwork('sc:playlists', async () => {
    const user = store.getUserProfile() || (await api.getMe());
    return api.getMyPlaylists(user.id);
  });

  handleNetwork('sc:playlistDetails', (_e, playlistKey: string | number) =>
    api.getPlaylistDetails(playlistKey)
  );
  handleNetwork('sc:search', (_e, query: string) => api.searchAll(query));

  handleNetwork('sc:toggleLike', async (_e, trackId: number, like: boolean) => {
    const user = store.getUserProfile() || (await api.getMe());
    if (like) {
      await api.likeTrack(user.id, trackId);
    } else {
      await api.unlikeTrack(user.id, trackId);
    }
    const set = new Set(auth.getCachedLikedIds());
    if (like) set.add(trackId);
    else set.delete(trackId);
    const updated = Array.from(set);
    auth.setCachedLikedIds(updated);
    return { liked: like, likedTrackIds: updated };
  });

  handleNetwork('sc:toggleRepost', async (_e, trackId: number, repost: boolean) => {
    if (repost) {
      await api.repostTrack(trackId);
    } else {
      await api.unrepostTrack(trackId);
    }
    const set = new Set(auth.getCachedRepostedIds());
    if (repost) set.add(trackId);
    else set.delete(trackId);
    const updated = Array.from(set);
    auth.setCachedRepostedIds(updated);
    return { reposted: repost, repostedTrackIds: updated };
  });

  handleNetwork('sc:toggleFollow', async (_e, targetUserId: number, follow: boolean) => {
    const user = store.getUserProfile() || (await api.getMe());
    if (follow) {
      await api.followUser(targetUserId, user.id);
    } else {
      await api.unfollowUser(targetUserId);
    }
    const set = new Set(auth.getCachedFollowingIds());
    if (follow) set.add(targetUserId);
    else set.delete(targetUserId);
    const updated = Array.from(set);
    auth.setCachedFollowingIds(updated);
    return { following: follow, followingUserIds: updated };
  });

  handleNetwork('sc:playlistAddTrack', (_e, playlistId: number, trackId: number) =>
    api.addTrackToPlaylist(playlistId, trackId)
  );
  handleNetwork('sc:playlistRemoveTrack', (_e, playlistId: number, trackId: number) =>
    api.removeTrackFromPlaylist(playlistId, trackId)
  );
  handleNetwork(
    'sc:playlistCreate',
    (_e, title: string, isPublic?: boolean, initialTrackId?: number) =>
      api.createPlaylist(title, isPublic, initialTrackId)
  );

  handleNetwork('sc:userProfile', (_e, userId: number) => api.getUserProfile(userId));
  handleNetwork('sc:userTracks', (_e, userId: number, cursor?: string | null) =>
    api.getUserTracks(userId, cursor)
  );
  handleNetwork('sc:userLikes', (_e, userId: number, cursor?: string | null) =>
    api.getUserLikes(userId, cursor)
  );
  handleNetwork('sc:userReposts', (_e, userId: number, cursor?: string | null) =>
    api.getUserReposts(userId, cursor)
  );
  handleNetwork('sc:userFollowers', (_e, userId: number, cursor?: string | null, limit?: number) =>
    api.getUserFollowers(userId, cursor, limit)
  );
  handleNetwork('sc:userFollowings', (_e, userId: number, cursor?: string | null, limit?: number) =>
    api.getUserFollowings(userId, cursor, limit)
  );
  handleNetwork(
    'sc:notifications',
    (_e, cursor?: string | null, filter?: ScNotificationFilter) =>
      api.getNotifications(cursor, filter || 'all')
  );

  handleNetwork('sc:conversations', async (_e, cursor?: string | null) => {
    const myId = await getMyUserId();
    return api.getConversations(myId, cursor);
  });
  handleNetwork('sc:unreadConversations', async () => {
    try {
      const myId = await getMyUserId();
      return await api.getUnreadConversationsCount(myId);
    } catch {
      return 0;
    }
  });
  handleNetwork(
    'sc:conversationMessages',
    async (_e, otherUserId: number, cursor?: string | null) => {
      const myId = await getMyUserId();
      return api.getConversationMessages(myId, otherUserId, cursor);
    }
  );
  handleNetwork('sc:sendMessage', async (_e, otherUserId: number, contents: string, track?: ScTrack | null) => {
    const myId = await getMyUserId();
    return api.sendMessage(myId, otherUserId, contents, track ?? null);
  });
  handleNetwork('sc:trackDetails', async (_e, trackId: number) => {
    if (!Number.isSafeInteger(trackId) || trackId <= 0) return null;
    return api.getTrackDetails(trackId);
  });
  handleNetwork('sc:resolveTrack', async (_e, url: string) => {
    if (typeof url !== 'string') return null;
    return api.resolveTrackPermalink(url);
  });
  handleNetwork(
    'sc:markConversationRead',
    async (_e, otherUserId: number, read = true) => {
      const myId = await getMyUserId();
      return api.markConversationRead(myId, otherUserId, read);
    }
  );

  handleNetwork('sc:resolveStream', (_e, track: ScTrack, options?: StreamResolveOptions) =>
    api.resolveTrackStream(track, 'auto', options)
  );

  handleNetwork('sc:waveform', (_e, waveformUrl: string) => api.getWaveform(waveformUrl));
  handle('discord:update', (_event, activity: PresenceUpdate | null) => {
    discordPresence.update(store.getSettings().discordActivityEnabled === false ? '' : '1578140399854297218', activity);
    return discordPresence.getStatus();
  });
  // Уведомление о смене трека: показ только когда окно свёрнуто или спрятано в трей.
  handle('lastfm:status', () => lastfmService?.getStatus() ?? { configured: false, connected: false, authPending: false });
  handle('lastfm:connect', () => lastfmService?.connect() ?? { configured: false, connected: false, authPending: false });
  handle('lastfm:disconnect', () => lastfmService?.disconnect() ?? { configured: false, connected: false, authPending: false });
  handle('lastfm:nowPlaying', (_event, info: unknown) => {
    void lastfmService?.nowPlaying(info);
    return true;
  });
  handle('lastfm:scrobble', (_event, item: unknown) => {
    void lastfmService?.scrobble(item);
    return true;
  });
  // Встроенный вид SoundCloud (загрузка/редактирование): границы и URL валидируются здесь.
  handle('uploadView:show', async (_event, req: unknown) => {
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    if (!win || !req || typeof req !== 'object') return false;
    const [winW, winH] = win.getContentSize();
    const bounds = normalizeUploadViewBounds((req as { bounds?: unknown }).bounds, winW, winH);
    if (!bounds) return false;
    const url = (req as { url?: unknown }).url;
    return uploadViewManager.show({ bounds, url: typeof url === 'string' ? url : undefined });
  });
  handle('uploadView:setBounds', (_event, bounds: unknown) => uploadViewManager.setBounds(bounds));
  handle('uploadView:setVisible', (_event, visible: unknown) => uploadViewManager.setVisible(visible === true));
  handle('uploadView:nav', (_event, action: unknown, url?: unknown) => {
    const act = action as UploadViewNavAction;
    if (act !== 'back' && act !== 'reload' && act !== 'upload' && act !== 'mytracks') return false;
    return uploadViewManager.navigate(act, typeof url === 'string' ? url : undefined);
  });
  handle('uploadView:destroy', () => {
    uploadViewManager.destroy();
    return true;
  });
  // «Открыть в браузере» из раздела загрузки: только официальные адреса SoundCloud/капчи.
  handle('shell:openExternal', async (_event, url: unknown) => {
    if (typeof url !== 'string' || !isAllowedUploadViewUrl(url)) return false;
    try {
      await safeOpenExternal(url);
      return true;
    } catch {
      return false;
    }
  });
  // Встроенная поверхность проверки DataDome: rect «дырки» приходит от карточки интерфейса.
  handle('verify:surfaceRect', (_event, input: unknown) => {
    if (!verifySurfaceManager || !input || typeof input !== 'object') {
      verifySurfaceManager?.setRect(null);
      return false;
    }
    const rect = (input as { rect?: { x?: unknown; y?: unknown; width?: unknown; height?: unknown } }).rect;
    const uiScale = (input as { uiScale?: unknown }).uiScale;
    if (!rect || typeof rect !== 'object') {
      verifySurfaceManager.setRect(null);
      return false;
    }
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN);
    return verifySurfaceManager.setRect({
      rect: { x: num(rect.x), y: num(rect.y), width: num(rect.width), height: num(rect.height) },
      uiScale: typeof uiScale === 'number' && Number.isFinite(uiScale) && uiScale > 0 ? uiScale : 1,
    });
  });
  handle('verify:cancel', () => {
    webBridge?.cancelCaptcha();
    verifySurfaceManager?.cancel();
    return true;
  });
  handle('verify:refresh', () => verifySurfaceManager?.refresh() ?? false);
  handle('notification:trackChanged', (_event, info: unknown) => {
    const track = normalizeTrackChangeInfo(info);
    if (!track) return false;
    if (!Notification.isSupported()) return false;
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const show = shouldShowTrackNotification({
      enabled: store.getSettings().trackChangeNotification === true,
      windowMinimized: win ? win.isMinimized() : false,
      windowVisible: win ? win.isVisible() : false,
    });
    if (!show) return false;
    try {
      const notification = new Notification({
        title: track.title,
        ...(track.artist ? { body: track.artist } : {}),
      });
      notification.show();
      return true;
    } catch {
      return false;
    }
  });
  handleNetwork('sc:suggest', (_event, query: string) => api.getSearchSuggestions(query));
  handleNetwork('sc:comments', (_e, trackId: number, cursor?: string | null) => api.getTrackComments(trackId, cursor));
  handleNetwork('sc:postComment', (_e, trackId: number, body: string) => api.postTrackComment(trackId, body));
  let profileUpdateBusy = false;
  handleNetwork('sc:uploadProfileImage', async (_event, kind: 'avatar' | 'banner', dataUrl: string) => {
    if (profileUpdateBusy) throw new Error(t('main.profileUpdateBusy'));
    const bytes = decodeProfileImage(kind, dataUrl);
    const image = nativeImage.createFromBuffer(bytes);
    const size = image.getSize();
    if (image.isEmpty() || size.width < 1 || size.height < 1 || size.width > 4096 || size.height > 4096) throw new Error(t('main.imageReadFailed'));
    profileUpdateBusy = true;
    try {
      const user = await api.uploadProfileImage(kind, dataUrl);
      store.setUserProfile(user);
      return user;
    } finally { profileUpdateBusy = false; }
  });
  handleNetwork('sc:updateProfile', async (_event, expectedUserId: number, fields: ProfileEditFields) => {
    if (profileUpdateBusy) throw new Error(t('main.profileUpdateBusy'));
    profileUpdateBusy = true;
    try {
      return await api.updateProfile(expectedUserId, fields);
    } finally { profileUpdateBusy = false; }
  });
  handleNetwork('sc:lyrics' , (_e, track: ScTrack) => api.getTrackLyrics(track));
}

app.on('child-process-gone', (_event, details) => {
  if (details.type === 'GPU' && details.reason !== 'clean-exit') {
    console.error('[Driftune] GPU process gone:', details.reason, details.exitCode);
    if (mainWindow && !mainWindow.isDestroyed()) {
      recoverMainWindow(mainWindow);
    }
  }
});

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;
  logStartup('Starting main process');
  if (!gotSingleInstanceLock) return;

  Menu.setApplicationMenu(null);
  session.defaultSession.setUserAgent(SOUNDCLOUD_USER_AGENT);
  setupSoundCloudSessionStealth();
  setupSessionPermissionHandlers();

  // Язык главного процесса: сначала по системной локали (store может создавать дефолтные имена),
  // затем — сохранённый язык пользователя.
  await initI18n({ storedLanguage: null, systemLocale: app.getLocale() });
  store = new AppStore();
  lastfmService = new LastfmService(store);
  await setI18nLanguage(store.getSettings().language ?? 'auto');
  proxyManager = new ProxyManager();
  mediaRelay = new MediaRelayServer(
    () => proxyManager.getAgent(),
    () => proxyManager.getGeoBypassAgentSync()
  );
  setUpdateCheckAgentProvider(() => proxyManager.getAgent());
  clientIdService = new ClientIdService(store, () => proxyManager.getAgent());
  verifySurfaceManager = new VerifySurfaceManager(() => mainWindow, {
    isMiniMode: () => isMiniMode,
    onPhase: (phase) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('verify:stateChanged', { phase });
      }
    },
  });
  webBridge = new SoundCloudWebBridge(
    () => mainWindow,
    () => store.getOAuthToken(),
    resolveIconPath,
    verifySurfaceManager
  );
  clientIdService.setSessionFetch((url) => webBridge.fetch(url, { method: 'GET' }));
  networkMonitor = new NetworkMonitor({
    proxyManager,
    getSettings: () => store.getSettings(),
  });
  networkMonitor.start();
  app.on('before-quit', () => networkMonitor?.stop());
  const scSession = session.fromPartition('persist:soundcloud');
  api = new SoundCloudApi(
    clientIdService,
    () => proxyManager.getAgent(),
    () => store.getOAuthToken(),
    () => (url, init) => webBridge.fetch(url, init),
    (freshUser) => {
      store.setUserProfile(freshUser);
    },
    {
      ensureSession: (rejectedToken) => auth.ensureSession(rejectedToken),
      isAutoBypassEnabled: () => store.getSettings().autoBypassGeoBlocked ?? true,
      ensureGeoBypassAgent: () => proxyManager.ensureGeoBypassAgent(store.getSettings()),
      wrapRelayUrl: (url, useGeoBypass) => mediaRelay.wrapUrl(url, useGeoBypass),
      isSessionProxyActive: () => proxyManager.isSessionProxyActive(),
      getSessionCookieHeader: async () => {
        const cookies = await scSession.cookies.get({ domain: 'soundcloud.com' });
        const dd = cookies.find((c) => c.name === 'datadome' && c.value);
        return dd ? `datadome=${dd.value}` : '';
      },
      syncDatadomeSetCookie: async (setCookieHeaders) => {
        if (!setCookieHeaders) return;
        const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
        for (const raw of list) {
          const m = /datadome=([^;]+)/i.exec(raw);
          if (m && m[1]) {
            await scSession.cookies
              .set({
                url: 'https://soundcloud.com',
                name: 'datadome',
                value: m[1],
                domain: '.soundcloud.com',
                path: '/',
                secure: true,
                sameSite: 'lax',
              })
              .catch(() => undefined);
          }
        }
      },
    }
  );
  auth = new SoundCloudAuth(store, api, clientIdService, state => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('auth:updated', state);
  }, logStartup, () => proxyManager.whenSettingsApplied());
  void auth.recordSessionDiagnostics();
  const sessionMaintenanceTimer = setInterval(() => { void auth.maintainSession(); }, 6 * 60 * 60 * 1000);
  sessionMaintenanceTimer.unref();
  app.on('before-quit', () => clearInterval(sessionMaintenanceTimer));

  // Одноразовая очистка следов удалённого Chrome-расширения (ключ реестра и
  // папка ChromeBridge в данных). Ошибки очистки запуск не блокируют.
  void cleanupLegacyChromeBridge({ userDataDir: app.getPath('userData') }).catch(() => undefined);

  powerMonitor.on('resume', () => {
    auth.invalidateSessionCheck();
    // Keep selected routing after sleep; never fall back to a direct connection.
    startupNetworkReady = startupNetworkReady.then(async () => {
      const currentSettings = store.getSettings();
      if (currentSettings.autoConnectProxy) await proxyManager.applySettings(currentSettings);
      await auth.getAuthState(true);
    }).catch(error => logStartup('Resume connection recovery failed', error));
  });

  proxyManager.onStatusChange((status) => {
    mainWindow?.webContents.send('network:statusChanged', status);
  });

  setupCdnCorsHeaders();
  registerIpcHandlers();
  if (!isTestBuild) initAutoUpdater({
    isEnabled: () => store.getSettings().autoUpdateCheck !== false,
    getWindow: () => mainWindow,
    sendFallbackNotification: (status) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:available', status);
      }
    },
    notifyAvailable: (version) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:available', {
          ...initialUpdateStatus(app.getVersion()),
          latestVersion: version,
          updateAvailable: true,
          checkedAt: new Date().toISOString(),
        });
      }
    },
    notifyDownloading: (version) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:downloading', { version });
      }
    },
    notifyProgress: (version, percent) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update:progress', { version, percent });
      }
    },
  });

  const settings = store.getSettings();
  setCloudflareDnsEnabled(Boolean(settings.useCloudflareDns));
  startupNetworkReady = launchWithNetwork(
    () => {
      createMainWindow();
      logStartup('Main window created');
      try { createTray(); } catch (error) { logStartup('Tray initialization failed', error); }
      try { registerGlobalMediaShortcuts(true); } catch (error) { logStartup('Shortcuts initialization failed', error); }
    },
    async () => {
      if (settings.autoConnectProxy) await proxyManager.applySettings(settings);
      logStartup('Network initialization completed');
    },
    (error) => logStartup('Network initialization failed', error)
  );
  // Быстрая проверка доступности прокси и SoundCloud при запуске: не блокирует старт,
  // результат уходит в настройки сети (диагностика).
  startupNetworkReady
    .then(() => proxyManager.runDiagnostics(() => clientIdService.validateCurrent()))
    .catch((error) => logStartup('Startup network diagnostics failed', error));
  // Last.fm: очередь скрабблов с прошлого запуска — отправить, когда сеть готова.
  void startupNetworkReady.then(() => lastfmService?.flushQueue()).catch(() => undefined);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      mainWindow?.show();
    }
  });
}).catch((error) => {
  logStartup('Fatal startup error', error);
  dialog.showErrorBox(t('main.startupErrorTitle'), `${error instanceof Error ? error.message : String(error)}\n${t('main.startupErrorDetails')}`);
  app.exit(1);
});

let shutdownCompleted = false;

app.on('before-quit', async (event) => {
  isQuitting = true;
  if (!shutdownCompleted) {
    event.preventDefault();
    globalShortcut.unregisterAll();
    try {
      discordPresence.stop();
      await webBridge?.reset();
      await mediaRelay?.stop();
      await proxyManager?.shutdown();
    } finally {
      shutdownCompleted = true;
      app.quit();
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && (!store?.getSettings().minimizeToTray || isQuitting)) {
    app.quit();
  }
});
