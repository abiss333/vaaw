/**
 * Чистые предикаты безопасности для главного окна: внешние ссылки, собственные
 * адреса приложения, разрешения сессии. Без привязки к Electron — покрыты юнит-тестами.
 */

// Управляющие символы и любые пробелы запрещены в адресах куда угодно.
const UNSAFE_CHAR_PATTERN = /[\s\u0000-\u001f\u007f]/;

/** Внешнее открытие (shell.openExternal): только https, без userinfo и управляющих символов. */
export function isSafeExternalUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  if (UNSAFE_CHAR_PATTERN.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username !== '' || parsed.password !== '') return false;
  if (!parsed.hostname) return false;
  return true;
}

/**
 * Адрес для «Открыть страницу релиза»: только github.com и путь репозитория
 * владельца (единственный разрешённый для openUpdatePage внешний адрес).
 */
export function isGitHubReleaseUrl(url: string): boolean {
  if (!isSafeExternalUrl(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com') return false;
  return parsed.pathname === '/abiss333/vaaw' || parsed.pathname.startsWith('/abiss333/vaaw/');
}

/** Нормализация пути (slash-разделятели, без хвостовой точки у Windows-путей). */
function normalizeDir(dir: string): string {
  return dir.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export interface AppUrlOptions {
  packaged: boolean;
  /** Адрес Vite-девсервера (например, http://localhost:5173) — разрешён только в dev. */
  devServerUrl?: string;
  /** Абсолютный путь к dist-каталогу сборки (только packaged). */
  distDir?: string;
}

/**
 * Собственный адрес приложения: file:// внутри dist-каталога (сборка)
 * или origin dev-сервера (dev). Всё остальное — навигация запрещена.
 */
export function isAppOwnUrl(url: string, options: AppUrlOptions): boolean {
  if (!url || typeof url !== 'string') return false;
  if (UNSAFE_CHAR_PATTERN.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (options.packaged) {
    if (parsed.protocol !== 'file:') return false;
    if (!options.distDir) return false;
    const dist = normalizeDir(options.distDir);
    const distUrlPrefix = dist.startsWith('/') ? `file://${dist}` : `file:///${dist}`;
    const normalizedUrl = decodeURIComponent(url).replace(/\\/g, '/').toLowerCase();
    return normalizedUrl === distUrlPrefix || normalizedUrl.startsWith(`${distUrlPrefix}/`);
  }
  const dev = options.devServerUrl || 'http://localhost:5173';
  let devOrigin: string | null = null;
  try {
    devOrigin = new URL(dev).origin;
  } catch {
    return false;
  }
  return parsed.origin === devOrigin;
}

/**
 * Разрешения сессии главного окна.
 * clipboard-* — всегда (копия отчёта/вставка прокси).
 * media — ТОЛЬКО аудио и только для показа названий устройств вывода:
 * без него enumerateDevices отдаёт пустые метки и deviceId. Видео не выдаём.
 */
const ALLOWED_PERMISSIONS = new Set(['clipboard-read', 'clipboard-sanitized-write']);

export function isPermissionAllowed(permission: string): boolean {
  return typeof permission === 'string' && ALLOWED_PERMISSIONS.has(permission);
}

/**
 * Проверка разрешения с типами медиа (Electron: details.mediaTypes).
 * media допускается только если ВСЕ запрошенные типы — audio.
 * Рантайм может не передать детали (старый Electron / нет параметров): считаем аудио —
 * renderer наше собственное приложение, видео всё равно отказываем при известных типах.
 */
export function isPermissionAllowedWithDetails(
  permission: string,
  mediaTypes?: readonly string[] | null,
): boolean {
  if (typeof permission !== 'string') return false;
  if (ALLOWED_PERMISSIONS.has(permission)) return true;
  if (permission === 'media') {
    if (!mediaTypes || mediaTypes.length === 0) return true;
    return mediaTypes.every((type) => type === 'audio');
  }
  return false;
}

export const ALLOWED_PERMISSION_NAMES = Object.freeze([...ALLOWED_PERMISSIONS]);
