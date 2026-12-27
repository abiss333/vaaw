import type { Session } from 'electron';

/**
 * Разрешения сессии SoundCloud (persist:soundcloud): запрещаем всё.
 * Камера, микрофон, геолокация, уведомления и прочее веб-страницам внутри
 * окна входа и окна проверки не нужны. Вход и проверка DataDome от
 * разрешений не зависят.
 */
export function denyAllSessionPermissions(ses: Session): void {
  ses.setPermissionRequestHandler((_webContents, permission, callback) => {
    console.warn(`[driftune] Разрешение заблокировано (сессия SoundCloud): ${permission}`);
    callback(false);
  });
  ses.setPermissionCheckHandler(() => false);
}
