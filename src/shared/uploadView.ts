/**
 * Встроенный вид SoundCloud (загрузка и редактирование треков): чистая политика навигации и URL.
 * Вид рисуется официальными страницами SoundCloud в сессии приложения; скрипты в страницу
 * не внедряются, внутренние API загрузки не вызываются — решает только то, куда виду можно ходить.
 */

export const UPLOAD_PAGE_URL = 'https://soundcloud.com/upload';

const UPLOAD_VIEW_HOST = 'soundcloud.com';
const CAPTCHA_HOST = 'captcha-delivery.com';

/** Хост разрешён, если это сам домен или его поддомен (точка перед суффиксом обязательна). */
function hostAllowed(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/**
 * Навигация внутри встроенного вида: только https на soundcloud.com (с поддоменами)
 * и captcha-delivery.com (с поддоменами). Всё остальное — внешнему браузеру.
 */
export function isAllowedUploadViewUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username !== '' || parsed.password !== '') return false;
  const host = parsed.hostname.toLowerCase();
  return hostAllowed(host, UPLOAD_VIEW_HOST) || hostAllowed(host, CAPTCHA_HOST);
}

/**
 * URL редактирования трека: у владельца кнопка «Edit track» живёт на странице трека;
 * суффикс /edit ведёт к той же точке (для не-владельца — просто страница трека).
 * permalink_url приходит из API SoundCloud; всё равно проверяем хост и форму пути.
 */
export function buildTrackEditUrl(permalinkUrl: string): string | null {
  if (!permalinkUrl || typeof permalinkUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(permalinkUrl);
  } catch {
    return null;
  }
  if (!isAllowedUploadViewUrl(parsed.toString())) return null;
  const host = parsed.hostname.toLowerCase();
  if (!hostAllowed(host, UPLOAD_VIEW_HOST)) return null;
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length !== 2) return null;
  return `https://${host}/${segments[0]}/${segments[1]}/edit`;
}

/** Страница «мои треки» пользователя: https://soundcloud.com/{permalink}/tracks */
export function buildMyTracksUrl(userPermalink: string): string | null {
  if (!userPermalink || typeof userPermalink !== 'string') return null;
  const slug = userPermalink.trim().replace(/^\/+/, '');
  if (!/^[a-z0-9_-]+$/i.test(slug)) return null;
  return `https://soundcloud.com/${slug}/tracks`;
}

export interface UploadViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Границы вида от рендерера привести к безопасным: конечные числа, внутри окна, неотрицательные. */
export function normalizeUploadViewBounds(raw: unknown, windowWidth: number, windowHeight: number): UploadViewBounds | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { x?: unknown; y?: unknown; width?: unknown; height?: unknown };
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const x = num(obj.x);
  const y = num(obj.y);
  const width = num(obj.width);
  const height = num(obj.height);
  if (x === null || y === null || width === null || height === null) return null;
  const clamp = (v: number, max: number) => Math.min(Math.max(0, Math.round(v)), Math.max(0, Math.round(max)));
  return {
    x: clamp(x, windowWidth),
    y: clamp(y, windowHeight),
    width: clamp(width, windowWidth),
    height: clamp(height, windowHeight),
  };
}

/** Селектор оверлеев приложения: пока открыто окно или меню, нативный вид прячется под ними нельзя — скрываем сам вид. */
export const UPLOAD_VIEW_OVERLAY_SELECTOR =
  '[role="dialog"][aria-modal="true"], .app-backdrop, .wc-anim-menu, [role="listbox"]';
