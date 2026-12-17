/**
 * Память позиции для длинных треков (>20 минут).
 * Только локально (localStorage); на сервер ничего не отправляется.
 */

export const LONG_TRACK_THRESHOLD_MS = 20 * 60 * 1000;
export const LONG_TRACK_MAX_ENTRIES = 50;
export const LONG_TRACK_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'driftune-long-track-positions';
const MIN_RESUME_MS = 30_000;
const END_MARGIN_MS = 45_000;

export interface LongTrackPosition {
  ms: number;
  updatedAt: number;
}
export type LongTrackMemory = Record<string, LongTrackPosition>;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function shouldRememberPosition(durationMs: number | undefined | null): boolean {
  return typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > LONG_TRACK_THRESHOLD_MS;
}

/** Позиция, с которой разумно продолжить, или null. */
export function shouldResumeAt(savedMs: number | undefined, durationMs: number): number | null {
  if (typeof savedMs !== 'number' || !Number.isFinite(savedMs)) return null;
  if (savedMs < MIN_RESUME_MS) return null;
  if (durationMs > 0 && savedMs >= durationMs - END_MARGIN_MS) return null;
  return Math.floor(savedMs);
}

export function readLongTrackMemory(storage: KeyValueStorage): LongTrackMemory {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: LongTrackMemory = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const ms = (value as { ms?: unknown }).ms;
      const updatedAt = (value as { updatedAt?: unknown }).updatedAt;
      if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) continue;
      out[id] = { ms, updatedAt: typeof updatedAt === 'number' ? updatedAt : 0 };
    }
    return out;
  } catch {
    return {};
  }
}

function prune(memory: LongTrackMemory, now: number): LongTrackMemory {
  const entries = Object.entries(memory)
    .filter(([, v]) => v.updatedAt === 0 || now - v.updatedAt <= LONG_TRACK_RETENTION_MS)
    .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
    .slice(0, LONG_TRACK_MAX_ENTRIES);
  return Object.fromEntries(entries);
}

export function writeLongTrackMemory(
  storage: KeyValueStorage,
  trackId: number | string,
  positionMs: number,
  durationMs: number,
  now: number
): LongTrackMemory {
  const memory = readLongTrackMemory(storage);
  if (!shouldRememberPosition(durationMs)) return memory;
  if (!Number.isFinite(positionMs) || positionMs < MIN_RESUME_MS) return memory;
  if (durationMs > 0 && positionMs >= durationMs - END_MARGIN_MS) {
    // Дослушано почти до конца — забываем позицию, чтобы не воскрешать.
    delete memory[String(trackId)];
  } else {
    memory[String(trackId)] = { ms: Math.floor(positionMs), updatedAt: now };
  }
  const pruned = prune(memory, now);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    /* quota — не фатально */
  }
  return pruned;
}

/** Позиция для восстановления при старте длинного трека, или null. */
export function restoreLongTrackPosition(
  memory: LongTrackMemory,
  trackId: number | string,
  durationMs: number
): number | null {
  if (!shouldRememberPosition(durationMs)) return null;
  const saved = memory[String(trackId)]?.ms;
  return shouldResumeAt(saved, durationMs);
}
