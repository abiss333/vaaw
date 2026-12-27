/**
 * Уведомление Windows о смене трека: чистая логика решения и валидация данных.
 * Само показ в main-процессе (Electron Notification), здесь — только правила,
 * чтобы их можно было тестировать без Electron.
 */

export interface TrackChangeInfo {
  title: string;
  artist: string;
}

export interface TrackNotificationContext {
  /** Настройка пользователя включена. */
  enabled: boolean;
  /** Главное окно свёрнуто. */
  windowMinimized: boolean;
  /** Главное окно видимо (не спрятано в трей). */
  windowVisible: boolean;
}

/** Показывать уведомление только когда окно не на виду: свёрнуто или спрятано в трей. */
export function shouldShowTrackNotification(ctx: TrackNotificationContext): boolean {
  if (!ctx.enabled) return false;
  return ctx.windowMinimized || !ctx.windowVisible;
}

const MAX_FIELD_LENGTH = 200;

function cleanField(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD_LENGTH);
}

/** Привести данные от рендерера к безопасному виду; без названия трека уведомление не нужно. */
export function normalizeTrackChangeInfo(raw: unknown): TrackChangeInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { title?: unknown; artist?: unknown };
  const title = cleanField(obj.title);
  if (!title) return null;
  return { title, artist: cleanField(obj.artist) };
}
