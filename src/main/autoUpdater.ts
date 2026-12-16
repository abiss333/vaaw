import { app, BrowserWindow } from 'electron';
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
 *   (SHA-512 from latest.yml verified) → the renderer shows a countdown banner
 *   («Отложить» / «Перезапустить сейчас») → after UPDATE_AUTO_RESTART_SECONDS the
 *   app restarts itself and the update installs silently (quitAndInstall /S).
 * If the user chooses «Отложить» (or closes the app before the timer fires),
 * the update is installed on quit instead (autoInstallOnAppQuit). If the updater
 * itself fails (offline, missing latest.yml…), we silently fall back to the
 * API-based check and only toast when an update exists.
 * Works only for the NSIS-installed copy (it replaces the files in-place).
 */
interface AutoUpdaterOptions {
  isEnabled: () => boolean;
  getWindow: () => BrowserWindow | null;
  /** Called with a toast-worthy status when the native updater failed but the API fallback found something. */
  sendFallbackNotification: (status: UpdateStatus) => void;
  /** Called when a new version was found and the background download starts by itself. */
  notifyDownloading?: (version: string) => void;
  /** Called when the update binary is ready; the renderer shows a countdown banner. */
  notifyDownloaded?: (version: string) => void;
}

/** Секунд между «обновление скачано» и автоматическим перезапуском для установки. */
export const UPDATE_AUTO_RESTART_SECONDS = 15;

let initialized = false;
let downloadedVersion: string | null = null;
let autoRestartTimer: ReturnType<typeof setTimeout> | null = null;

export function initAutoUpdater(options: AutoUpdaterOptions): void {
  if (!app.isPackaged || initialized) return;
  initialized = true;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = console;

  autoUpdater.on('update-available', (info) => {
    // Скачивание начнётся само; сообщаем рендереру тостом, без блокирующих диалогов.
    console.log(`[driftune] update ${info.version} available; starting background download`);
    options.notifyDownloading?.(info.version);
  });

  autoUpdater.on('update-downloaded', (info) => {
    // Перезапускаемся сами: баннер с обратным отсчётом в рендерере + таймер здесь —
    // установка произойдёт и без единого клика. «Отложить» отменяет таймер
    // (обновление всё равно встанет при следующем закрытии приложения).
    downloadedVersion = info.version;
    if (autoRestartTimer) clearTimeout(autoRestartTimer);
    console.log(`[driftune] update ${info.version} downloaded; auto-restart in ${UPDATE_AUTO_RESTART_SECONDS}s`);
    options.notifyDownloaded?.(info.version);
    autoRestartTimer = setTimeout(() => {
      autoRestartTimer = null;
      autoUpdater.quitAndInstall(true, true);
    }, UPDATE_AUTO_RESTART_SECONDS * 1000);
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

/** Немедленно перезапуститься и поставить скачанное обновление. No-op, если оно ещё не скачано. */
export function installDownloadedUpdateNow(): void {
  if (!downloadedVersion) return;
  if (autoRestartTimer) {
    clearTimeout(autoRestartTimer);
    autoRestartTimer = null;
  }
  autoUpdater.quitAndInstall(true, true);
}

/** Отменить автоперезапуск; обновление установится при следующем закрытии приложения. */
export function postponeDownloadedUpdate(): void {
  if (autoRestartTimer) {
    clearTimeout(autoRestartTimer);
    autoRestartTimer = null;
  }
  console.log(`[driftune] auto-restart for ${downloadedVersion ?? 'pending update'} postponed; will install on quit`);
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
