import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Одноразовая очистка следов удалённого Chrome-расширения и моста:
 * ключ Native Messaging в реестре и папка ChromeBridge в данных приложения.
 * Сессию SoundCloud (persist:soundcloud) не трогаем.
 * Ошибки очистки никогда не пробрасываем: они не должны мешать запуску.
 */
export const CHROME_BRIDGE_REG_KEY =
  'HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\app.driftune.chrome_bridge';
export const CHROME_CLEANUP_MARKER = 'chrome-bridge-cleanup-done.txt';
export const CHROME_BRIDGE_DIR_NAME = 'ChromeBridge';

export type CleanupExec = (file: string, args: string[]) => Promise<unknown>;

const defaultExec: CleanupExec = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, args, (error) => (error ? reject(error) : resolve(undefined)));
  });

export interface ChromeCleanupDeps {
  userDataDir: string;
  platform?: NodeJS.Platform;
  exec?: CleanupExec;
  removeDir?: (target: string) => Promise<void>;
  writeMarker?: (target: string, contents: string) => Promise<void>;
  markerExists?: (target: string) => boolean;
}

/**
 * Возвращает true, если очистка запускалась в этом вызове, false если уже
 * помечена завершённой. Никогда не бросает.
 */
export async function cleanupLegacyChromeBridge(deps: ChromeCleanupDeps): Promise<boolean> {
  const markerPath = path.join(deps.userDataDir, CHROME_CLEANUP_MARKER);
  const markerExists = deps.markerExists ?? ((target) => fs.existsSync(target));
  try {
    if (markerExists(markerPath)) return false;
  } catch {
    // Не смогли проверить метку: всё равно пробуем очистку ниже.
  }

  const platform = deps.platform ?? process.platform;
  if (platform === 'win32') {
    const exec = deps.exec ?? defaultExec;
    try {
      await exec('reg', ['delete', CHROME_BRIDGE_REG_KEY, '/f']);
    } catch {
      // Ключ мог отсутствовать или реестр недоступен. Не блокируем запуск.
    }
  }

  const removeDir =
    deps.removeDir ??
    ((target) => fs.promises.rm(target, { recursive: true, force: true }));
  try {
    await removeDir(path.join(deps.userDataDir, CHROME_BRIDGE_DIR_NAME));
  } catch {
    // Папка могла отсутствовать. Не блокируем запуск.
  }

  const writeMarker =
    deps.writeMarker ??
    ((target, contents) => fs.promises.writeFile(target, contents, 'utf8'));
  try {
    await writeMarker(markerPath, 'cleanup attempted\n');
  } catch {
    // Метка не записалась: следующий запуск повторит безвредную очистку.
  }
  return true;
}
