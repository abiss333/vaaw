/**
 * Ручная подстройка синхронного текста для конкретного трека (±0.5 с шагом).
 * Хранится локально в localStorage, никуда не отправляется.
 */
const STORAGE_KEY = 'driftune_lyrics_offset_v1';
export const LYRICS_OFFSET_STEP_MS = 500;
export const LYRICS_OFFSET_MAX_MS = 5000;

function readAll(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed || {})) {
      const num = Number(value);
      if (Number.isFinite(num) && num !== 0) out[key] = clampOffset(num);
    }
    return out;
  } catch {
    return {};
  }
}

export function clampLyricsOffsetMs(ms: number): number {
  return clampOffset(ms);
}

function clampOffset(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(-LYRICS_OFFSET_MAX_MS, Math.min(LYRICS_OFFSET_MAX_MS, Math.round(ms)));
}

export function loadLyricsOffsetMs(trackId: number | null | undefined): number {
  if (trackId == null) return 0;
  const all = readAll();
  return clampOffset(all[String(trackId)] ?? 0);
}

/** Потолок словаря оффсетов — иначе localStorage растёт бесконечно (запись на каждый прослушанный трек). */
const LYRICS_OFFSET_CAP = 300;

export function saveLyricsOffsetMs(trackId: number | null | undefined, ms: number): void {
  if (trackId == null) return;
  const all = readAll();
  const clamped = clampOffset(ms);
  if (clamped === 0) delete all[String(trackId)];
  else all[String(trackId)] = clamped;
  // Ключи с целочисленными именами упорядочены по возрастанию — отбрасываем самые старые (наименьшие id)
  const keys = Object.keys(all);
  if (keys.length > LYRICS_OFFSET_CAP) {
    const sorted = [...keys].sort((a, b) => Number(a) - Number(b));
    for (const key of sorted.slice(0, keys.length - LYRICS_OFFSET_CAP)) {
      delete all[key];
    }
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // игнорируем переполнение хранилища
  }
}
