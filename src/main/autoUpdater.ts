import { app, BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { checkForUpdates } from './updateCheck';
import { compareVersions, type UpdateStatus } from '../shared/update';

/**
 * Automatic updates for NSIS-installed copies, powered by electron-updater.
 *
 * Feed: GitHub Releases of this repository (the `latest.yml` that electron-builder
 * generates next to the installer). Flow:
 *   startup (~5s, packaged builds only, setting `autoUpdateCheck` on) → the renderer
 *   gets a quiet "new version available" toast. NOTHING is downloaded yet.
 *   «Проверить сейчас» in Settings → update found → the user is asked
 *   «Скачать обновление?»; only after confirmation the download starts (background,
 *   SHA-512 from latest.yml verified). When the download finishes the app restarts
 *   itself and installs (quitAndInstall) — no second click, no extra banner.
 * If the updater itself fails (offline, missing latest.yml…), we silently fall back
 * to the API-based check and only toast when an update exists.
 * Works only for the NSIS-installed copy (it replaces the files in-place).
 */
interface AutoUpdaterOptions {
  isEnabled: () => boolean;
  getWindow: () => BrowserWindow | null;
  /** Called with a toast-worthy status when the native updater failed but the API fallback found something. */
  sendFallbackNotification: (status: UpdateStatus) => void;
  /** Обновление нашлось при фоновой проверке — тихий тост, скачивания нет без подтверждения. */
  notifyAvailable?: (version: string) => void;
  /** Called when a confirmed download actually starts. */
  notifyDownloading?: (version: string) => void;
  /** Called with whole-percent download progress (0–100), only when the percent changes. */
  notifyProgress?: (version: string, percent: number) => void;
}

let initialized = false;
let pendingVersion = '';
let downloadingVersion = '';
let lastPercent = -1;
let notifyDownloadingRef: ((version: string) => void) | undefined;

export function initAutoUpdater(options: AutoUpdaterOptions): void {
  if (!app.isPackaged || initialized) return;
  initialized = true;
  notifyDownloadingRef = options.notifyDownloading;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = console;

  autoUpdater.on('update-available', (info) => {
    // Ничего не скачиваем: только фиксируем версию и тихо сообщаем в рендерер.
    pendingVersion = info.version;
    console.log(`[driftune] update ${info.version} available; waiting for user confirmation`);
    options.notifyAvailable?.(info.version);
  });

  autoUpdater.on('download-progress', (progress) => {
    const percent = Math.max(0, Math.min(100, Math.floor(progress.percent)));
    if (percent === lastPercent) return;
    lastPercent = percent;
    options.notifyProgress?.(downloadingVersion || pendingVersion, percent);
  });

  autoUpdater.on('update-downloaded', (info) => {
    // Скачивание было подтверждено пользователем — перезапускаемся сами и ставим обновление.
    console.log(`[driftune] update ${info.version} downloaded; restarting to install`);
    const timer = setTimeout(() => {
      autoUpdater.quitAndInstall(true, true);
    }, 1500);
    timer.unref?.();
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
 * «Скачать обновление?» подтверждено в настройках:
 * начинаем фоновое скачивание найденного обновления (или ищем его заново, если фоновой проверки ещё не было).
 */
export async function startDownloadAvailableUpdate(): Promise<'started' | 'not-available' | 'unsupported'> {
  if (!app.isPackaged) return 'unsupported';
  try {
    if (!pendingVersion) {
      const result = await autoUpdater.checkForUpdates();
      const version = result?.updateInfo?.version;
      // checkForUpdates возвращает latest-версию даже если обновления нет — сверяем с текущей.
      const newer = version ? compareVersions(version, app.getVersion()) > 0 : false;
      if (version && newer) {
        pendingVersion = version;
      } else {
        return 'not-available';
      }
    }
    downloadingVersion = pendingVersion;
    lastPercent = -1;
    notifyDownloadingRef?.(downloadingVersion);
    await autoUpdater.downloadUpdate();
    return 'started';
  } catch (error) {
    console.error('[driftune] interactive update download failed:', error instanceof Error ? error.message : error);
    return 'not-available';
  }
}
