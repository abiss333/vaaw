/**
 * Единая CSP для основного окна (packaged). Применяется через <meta> в сборке
 * (vite-плагин driftune-csp-meta), чтобы dev-сервер Vite не ломался.
 * Политика по реальным потребностям рендерера:
 *  - скрипты и стили — только свои (стили ещё inline: у React атрибуты style= и Vite);
 *  - обложки/аватары — с SoundCloud CDN (*.sndcdn.com) и *.soundcloud.com + data:/blob: (демо, превью);
 *  - звук — локальный ретранслятор 127.0.0.1, blob: (hls.js MSE), CDN SoundCloud;
 *  - HLS работает в blob-воркере;
 *  - без unsafe-eval, без внешних скриптов, object/base-uri/form-action закрыты.
 *    (frame-ancestors в meta не поддерживается браузером и логируется как ошибка — окно десктопного приложения и так не фреймится)
 */
export const DRIFTUNE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.sndcdn.com https://*.soundcloud.com",
  "media-src 'self' blob: http://127.0.0.1:* https://*.sndcdn.com",
  "connect-src 'self' blob: data: http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* https://*.sndcdn.com https://*.soundcloud.com",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "manifest-src 'self'",
].join('; ');

/** Готовый meta-тег для index.html (встраивается только в сборке). */
export function cspMetaTag(): string {
  return `<meta http-equiv="Content-Security-Policy" content="${DRIFTUNE_CSP}" />`;
}
