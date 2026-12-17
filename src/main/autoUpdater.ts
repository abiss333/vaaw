import { app, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { checkForUpdates } from './updateCheck';
import type { UpdateStatus } from '../shared/update';

/**
 * Automatic updates for NSIS-installed copies, powered by electron-updater.
 *
 * Feed: GitHub Releases of this repository (the `latest.yml` that electron-builder
 * generates next to the installer). Flow:
 *   startup (~5s, packaged builds only, setting `autoUpdateCheck` on) or the manual
 *   «Проверить сейчас» button → update found → background download (SHA-512 from
 *   latest.yml verified) → the renderer shows a quiet banner and the Settings card
 *   offers «Перезапустить и обновить».
 * The app NEVER restarts by itself: music keeps playing, and if the user does
 * nothing the update installs when they close the app (autoInstallOnAppQuit).
 * If the updater itself fails (offline, missing latest.yml…), we silently fall back
 * to the API-based check and only toast when an update exists.
 * Works only for the NSIS-installed copy (it replaces the files in-place).
 */
interface AutoUpdaterOptions {
  isEnabled: () => boolean;
  getWindow: () => BrowserWindow | null;
  /** Called with a toast-worthy status when the native updater failed but the API fallback found something. */
  sendFallbackNotification: (status: UpdateStatus) => void;
  /** Called when a new version was found and the background download starts by itself. */
  notifyDownloading?: (version: string) => void;
  /** Called with whole-percent download progress (0–100), only when the percent changes. */
  notifyProgress?: (version: string, percent: number) => void;
  /** Called when the update binary is ready; the renderer shows a quiet banner. */
  notifyDownloaded?: (version: string) => void;
}

let initialized = false;
let downloadedVersion: string | null = null;
let downloadingVersion = '';
let lastPercent = -1;

export function initAutoUpdater(options: AutoUpdaterOptions): void {
  if (!app.isPackaged || initialized) return;
  initialized = true;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = console;

  autoUpdater.on('update-available', (info) => {
    // Скачивание начнётся само; без блокирующих диалогов.
    downloadingVersion = info.version;
    lastPercent = -1;
    console.log(`[driftune] update ${info.version} available; starting background download`);
    options.notifyDownloading?.(info.version);
  });

  autoUpdater.on('download-progress', (progress) => {
    const percent = Math.max(0, Math.min(100, Math.floor(progress.percent)));
    if (percent === lastPercent) return;
    lastPercent = percent;
    options.notifyProgress?.(downloadingVersion, percent);
  });

  autoUpdater.on('update-downloaded', (info) => {
    // Сами не перезапускаемся: пользователь может слушать музыку. Установка — по кнопке
    // «Перезапустить и обновить» или при следующем закрытии приложения.
    downloadedVersion = info.version;
    console.log(`[driftune] update ${info.version} downloaded; will install on quit or on user request`);
    options.notifyDownloaded?.(info.version);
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

/** Перезапуститься и поставить скачанное обновление (по кнопке). No-op, если оно ещё не скачано. */
export function installDownloadedUpdateNow(): void {
  if (!downloadedVersion) return;
  autoUpdater.quitAndInstall(true, true);
}

/** «Позже»: ничего не делаем, обновление встанет при следующем закрытии приложения. */
export function postponeDownloadedUpdate(): void {
  console.log(`[driftune] update ${downloadedVersion ?? '(none)'} postponed; will install on quit`);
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
