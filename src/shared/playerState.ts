/**
 * Сохранение и восстановление состояния плеера: очередь, индекс, позиция, режимы повтора/перемешивания.
 *
 * Чистые функции без Electron/DOM: хранилище — localStorage-подобное (KeyValueStorage),
 * то же работает в main-процессе (тесты) и в демо-режиме.
 *
 * Стрим-токены и ссылки НЕ сохраняются — только id и метаданные для отображения;
 * ссылки запрашиваются заново при воспроизведении.
 * Громкость здесь не дублируется — она хранится отдельно (settings.volume / громкость плеера).
 */
import type { AppSettings, ScTrack } from './types';

export const PLAYER_STATE_STORAGE_KEY = 'driftune-player-state-v1';
/** Ограничение очереди при сохранении (и защита при чтении). */
export const PLAYER_STATE_LIMIT = 200;

export interface PersistedQueueTrack {
  id: number;
  title: string;
  artwork_url: string | null;
  /** Длительность в миллисекундах. */
  duration: number;
  permalink_url?: string;
  urn?: string;
  user: { id: number; username: string; avatar_url?: string };
}

export interface PlayerStateSnapshot {
  version: 1;
  savedAt: number;
  /** Индекс текущего трека в queue. */
  index: number;
  /** Позиция воспроизведения, мс. */
  positionMs: number;
  repeat: 'off' | 'all' | 'one';
  shuffle: boolean;
  queue: PersistedQueueTrack[];
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const REPEAT_MODES = new Set(['off', 'all', 'one']);

const asFiniteNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const asTrimmedString = (value: unknown, maxLength: number): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, maxLength);
  return trimmed.length > 0 ? trimmed : null;
};

/** Преобразовать ScTrack (полные данные) в запись для хранения. Невалидные треки отбрасываются. */
export function toPersistedTrack(track: ScTrack | null | undefined): PersistedQueueTrack | null {
  if (!track) return null;
  const id = asFiniteNumber(track.id);
  const title = asTrimmedString(track.title, 300);
  const duration = asFiniteNumber(track.duration);
  const userId = asFiniteNumber(track.user?.id);
  const username = asTrimmedString(track.user?.username, 200);
  if (id === null || !Number.isInteger(id) || id <= 0) return null;
  if (!title) return null;
  if (userId === null || !Number.isInteger(userId)) return null;
  if (!username) return null;
  const artwork = typeof track.artwork_url === 'string' && track.artwork_url.trim() ? track.artwork_url : null;
  const avatar = typeof track.user?.avatar_url === 'string' && track.user.avatar_url.trim() ? track.user.avatar_url : undefined;
  const permalink = asTrimmedString(track.permalink_url, 500) ?? undefined;
  const urn = asTrimmedString(track.urn, 200) ?? undefined;
  return {
    id,
    title,
    artwork_url: artwork,
    duration: duration !== null && duration > 0 ? duration : 0,
    ...(permalink ? { permalink_url: permalink } : {}),
    ...(urn ? { urn } : {}),
    user: { id: userId, username, ...(avatar ? { avatar_url: avatar } : {}) },
  };
}

/** Восстановить ScTrack из записи хранения (ссылки на потоки НЕ восстанавливаются). */
export function persistedToScTrack(entry: PersistedQueueTrack): ScTrack {
  return {
    id: entry.id,
    urn: entry.urn ?? `soundcloud:tracks:${entry.id}`,
    title: entry.title,
    permalink_url: entry.permalink_url ?? '',
    artwork_url: entry.artwork_url,
    duration: entry.duration,
    user: {
      id: entry.user.id,
      username: entry.user.username,
      avatar_url: entry.user.avatar_url,
    },
  };
}

/** Проверить и нормализовать запись очереди из хранилища. */
function sanitizePersistedTrack(input: unknown): PersistedQueueTrack | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const userRaw = raw.user;
  const user = userRaw && typeof userRaw === 'object' ? (userRaw as Record<string, unknown>) : null;
  return toPersistedTrack({
    id: raw.id as number,
    title: raw.title as string,
    artwork_url: raw.artwork_url as string | null,
    duration: raw.duration as number,
    permalink_url: raw.permalink_url as string,
    urn: raw.urn as string,
    user: user
      ? {
          id: user.id as number,
          username: user.username as string,
          avatar_url: user.avatar_url as string,
        }
      : (undefined as never),
  } as ScTrack);
}

/**
 * Обрезать очередь до PLAYER_STATE_LIMIT записей, сохранив окно вокруг текущего трека.
 * Индекс пересчитывается к окну.
 */
export function capQueueWindow<T>(items: T[], currentIndex: number): { items: T[]; index: number } {
  if (items.length <= PLAYER_STATE_LIMIT) return { items, index: currentIndex };
  const start = Math.min(Math.max(currentIndex - Math.floor(PLAYER_STATE_LIMIT / 2), 0), items.length - PLAYER_STATE_LIMIT);
  return { items: items.slice(start, start + PLAYER_STATE_LIMIT), index: currentIndex - start };
}

/**
 * Построить снимок из полных треков. Возвращает null, если сохранять нечего.
 * Недопустимые треки в середине очереди отбрасываются с пересчётом индекса.
 */
export function buildPlayerState(
  queue: readonly ScTrack[],
  index: number,
  positionMs: number,
  repeat: 'off' | 'all' | 'one',
  shuffle: boolean,
  now: number = Date.now(),
): PlayerStateSnapshot | null {
  if (!Array.isArray(queue) || queue.length === 0) return null;
  if (!Number.isInteger(index) || index < 0 || index >= queue.length) return null;
  const persisted = queue.map(toPersistedTrack);
  // Разрешено отбрасывать записи по краям/середине, но текущий трек обязан сохраниться.
  if (!persisted[index]) return null;
  const kept: PersistedQueueTrack[] = [];
  let newIndex = -1;
  for (let i = 0; i < persisted.length; i += 1) {
    const entry = persisted[i];
    if (!entry) continue;
    if (i === index) newIndex = kept.length;
    kept.push(entry);
  }
  const capped = capQueueWindow(kept, newIndex);
  const safePosition = Math.max(0, Math.floor(asFiniteNumber(positionMs) ?? 0));
  return {
    version: 1,
    savedAt: now,
    index: capped.index,
    positionMs: safePosition,
    repeat: REPEAT_MODES.has(repeat) ? repeat : 'off',
    shuffle: Boolean(shuffle),
    queue: capped.items,
  };
}

export function serializePlayerState(snapshot: PlayerStateSnapshot): string {
  return JSON.stringify(snapshot);
}

/** Разобрать и провалидировать сохранённые данные. Любая повреждённость → null (без падения). */
export function parsePlayerState(raw: string | null | undefined): PlayerStateSnapshot | null {
  if (!raw || typeof raw !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  if (record.version !== 1) return null;
  if (!Array.isArray(record.queue)) return null;
  const entries: PersistedQueueTrack[] = [];
  for (const item of record.queue) {
    const entry = sanitizePersistedTrack(item);
    if (entry) entries.push(entry);
    if (entries.length > PLAYER_STATE_LIMIT) break;
  }
  if (entries.length === 0) return null;
  let index = asFiniteNumber(record.index);
  if (index === null || !Number.isInteger(index)) index = 0;
  // Индекс мог указывать на отброшенную/повреждённую запись — держим в пределах.
  if (index < 0) index = 0;
  if (index >= entries.length) index = entries.length - 1;
  const capped = capQueueWindow(entries, index);
  let positionMs = asFiniteNumber(record.positionMs) ?? 0;
  if (positionMs < 0) positionMs = 0;
  positionMs = Math.floor(positionMs);
  const currentDuration = capped.items[capped.index]?.duration ?? 0;
  // Доигранный почти до конца трек имеет смысл начать сначала.
  if (currentDuration > 0 && positionMs > currentDuration - 1000) positionMs = 0;
  const repeatRaw = typeof record.repeat === 'string' && REPEAT_MODES.has(record.repeat) ? (record.repeat as PlayerStateSnapshot['repeat']) : 'off';
  const savedAt = asFiniteNumber(record.savedAt) ?? Date.now();
  return {
    version: 1,
    savedAt,
    index: capped.index,
    positionMs,
    repeat: repeatRaw,
    shuffle: Boolean(record.shuffle),
    queue: capped.items,
  };
}

export function writePlayerState(storage: KeyValueStorage, snapshot: PlayerStateSnapshot): void {
  try {
    storage.setItem(PLAYER_STATE_STORAGE_KEY, serializePlayerState(snapshot));
  } catch {
    // Хранилище недоступно/переполнено — состояние просто не сохранится.
  }
}

export function readPlayerState(storage: KeyValueStorage): PlayerStateSnapshot | null {
  try {
    return parsePlayerState(storage.getItem(PLAYER_STATE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearPlayerState(storage: KeyValueStorage): void {
  try {
    storage.removeItem(PLAYER_STATE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Восстанавливать ли очередь/позицию при запуске. По умолчанию включено. */
export function shouldResumePlayerState(settings: Pick<AppSettings, 'rememberPlayerState'> | null | undefined): boolean {
  return settings?.rememberPlayerState !== false;
}
