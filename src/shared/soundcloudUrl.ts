/**
 * Проверка доверия к адресу SoundCloud перед отправкой запроса с токеном/кукой.
 * Чистая функция без привязки к Electron/Node — покрыта юнит-тестами.
 *
 * Доверяем только:
 *  - протоколу https:;
 *  - URL без логина/пароля;
 *  - стандартному (или явному 443) порту;
 *  - хосту `soundcloud.com` или `*.soundcloud.com` (после lowercase).
 *
 * Любые поддомены подмены (soundcloud.com.evil.example, evilsoundcloud.com),
 * http:, нестандартный порт, userinfo, управляющие символы, пробелы и
 * переводы строк — отвергаются. IDN-подмены отклоняются самой разборкой
 * (хост становится punycode-формой и не совпадает с soundcloud.com).
 */

// Пробельные и управляющие символы в любом месте адреса — отказ.
import { t } from '../i18n';

const UNSAFE_CHAR_PATTERN = /[\s\u0000-\u001f\u007f]/;

export function isTrustedSoundCloudUrl(url: string): boolean {
  if (!url) return false;
  if (typeof url !== 'string') return false;
  // WHATWG-разбор «зачищает» tab/LF/CR внутри адреса — поэтому проверяем ещё и сырую строку,
  // иначе https://soundcloud.com\n@evil.example прошёл бы разбор.
  if (UNSAFE_CHAR_PATTERN.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username !== '' || parsed.password !== '') return false;
  // Новые URL с нормальным стандартным портом отдают пустую строку; явный 443 — тоже ок.
  if (parsed.port !== '' && parsed.port !== '443') return false;
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'soundcloud.com') return true;
  return hostname.endsWith('.soundcloud.com');
}

/** Безопасная для логов часть: только хост, никогда не весь адрес (в нём может быть client_id/токены). */
export function safeSoundCloudUrlHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return t('shared.invalidHost');
  }
}

/** Понятная ошибка без URL целиком и без секретов. */
export function untrustedUrlError(url: string): Error {
  const host = safeSoundCloudUrlHost(url);
  return new Error(t('shared.untrustedUrlRequest', { host }));
}
