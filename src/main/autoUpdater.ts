import { app, dialog, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { checkForUpdates } from './updateCheck';
import type { UpdateStatus } from '../shared/update';

/**
 * Automatic updates for NSIS-installed copies, powered by electron-updater.
 *
 * Feed: GitHub Releases of this repository (published via the same `latest.yml` that
 * electron-builder generates next to the installer). Flow:
 *   startup (~5s, packaged builds only, setting `autoUpdateCheck` on) or the manual
 *   «Проверить сейчас» button → update is found → download starts automatically
 *   (SHA-512 from latest.yml verified) → «Перезапустить» dialog → silent
 *   quitAndInstall (/S) → relaunch.
 * If the user closes the app without restarting after the download completed,
 * the update is installed on quit (autoInstallOnAppQuit). If the updater itself
 * fails (offline, missing latest.yml…), we silently fall back to the API-based
 * check and only toast when an update exists.
 * Works only for the NSIS-installed copy (it replaces the files in-place).
 */
interface AutoUpdaterOptions {
  isEnabled: () => boolean;
  getWindow: () => BrowserWindow | null;
  /** Called with a toast-worthy status when the native updater failed but the API fallback found something. */
  sendFallbackNotification: (status: UpdateStatus) => void;
  /** Called when a new version was found and the background download starts by itself. */
  notifyDownloading?: (version: string) => void;
}

let initialized = false;

export function initAutoUpdater(options: AutoUpdaterOptions): void {
  if (!app.isPackaged || initialized) return;
  initialized = true;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = console;

  const showMessage = (messageOptions: Electron.MessageBoxOptions): Promise<Electron.MessageBoxReturnValue> => {
    const win = options.getWindow();
    return win && !win.isDestroyed()
      ? dialog.showMessageBox(win, messageOptions)
      : dialog.showMessageBox(messageOptions);
  };

  autoUpdater.on('update-available', (info) => {
    // Скачивание начнётся само; сообщаем рендереру тостом, без блокирующих диалогов.
    console.log(`[driftune] update ${info.version} available; starting background download`);
    options.notifyDownloading?.(info.version);
  });

  autoUpdater.on('update-downloaded', (info) => {
    void showMessage({
      type: 'info',
      buttons: ['Перезапустить сейчас', 'Позже'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
      title: 'Обновление скачано',
      message: `Driftune ${info.version} готов к установке`,
      detail: 'Установка произойдёт при выходе из приложения. Можно перезапустить сейчас.',
    }).then(({ response }) => {
      // Silent (/S) assisted install; the app relaunches afterwards.
      if (response === 0) autoUpdater.quitAndInstall(true, true);
    });
  });

  autoUpdater.on('error', (error) => {
    console.error('[driftune] auto-updater error:', error instanceof Error ? error.message : error);
    // Graceful degradation: silent API-based check; notify only if something was found.
    void checkForUpdates()
      .then((status) => {
        if (status.updateAvailable) options.sendFallbackNotification(status);
      })
      .catch(() => undefined);
  });

  const timer = setTimeout(() => {
    if (!options.isEnabled()) return;
    autoUpdater.checkForUpdates().catch((error) => {
      console.error('[driftune] update check failed:', error instanceof Error ? error.message : error);
    });
  }, 5_000);
  timer.unref?.();
}

/**
 * Нативная проверка по кнопке «Проверить сейчас» в настройках:
 * при наличии обновления скачивание начинается само, в фоне.
 * No-op вне packaged-сборки.
 */
export async function checkForUpdatesInteractive(): Promise<void> {
  if (!app.isPackaged) return;
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    // Подробности уйдут в console; fallback-уведомление отправит обработчик 'error'.
    console.error('[driftune] interactive update check failed:', error instanceof Error ? error.message : error);
  }
}
