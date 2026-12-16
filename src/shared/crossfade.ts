/**
 * Кроссфейд: плавное наложение конца одного трека на начало следующего.
 * Чистые функции без побочных эффектов — используются и рендерером, и настройками.
 */
export const CROSSFADE_MIN_SEC = 5;
export const CROSSFADE_MAX_SEC = 12;
export const CROSSFADE_OFF = 0;

/** Значения, которые можно выбрать в настройках: выключен + 5..12 секунд. */
export const CROSSFADE_OPTIONS: readonly number[] = [
  CROSSFADE_OFF,
  ...Array.from({ length: CROSSFADE_MAX_SEC - CROSSFADE_MIN_SEC + 1 }, (_, i) => CROSSFADE_MIN_SEC + i),
];

/**
 * Нормализация значения из настроек.
 * 0 и меньше — выключено; любое положительное значение приводим к [5, 12].
 */
export function normalizeCrossfadeSec(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return CROSSFADE_OFF;
  }
  return Math.min(CROSSFADE_MAX_SEC, Math.max(CROSSFADE_MIN_SEC, Math.round(value)));
}

/**
 * Должен ли кроссфейд стартовать при текущей позиции трека.
 * Требует конечной длительности и трека длиннее fade + 8 с.
 */
export function shouldTriggerCrossfade(
  currentMs: number,
  durationMs: number,
  crossfadeSec: number
): boolean {
  const xf = normalizeCrossfadeSec(crossfadeSec);
  if (xf <= 0) return false;
  if (!Number.isFinite(durationMs) || durationMs <= 0) return false;
  if (durationMs < (xf + 8) * 1000) return false;
  if (!Number.isFinite(currentMs)) return false;
  const remaining = durationMs - currentMs;
  return remaining > 0 && remaining <= xf * 1000;
}

/**
 * Длительность fade с учётом оставшегося времени трека.
 * Если стрим резолвился поздно, fade честно сжимается, но не короче 1 с.
 */
export function computeFadeSec(remainingMs: number, crossfadeSec: number): number {
  const xf = normalizeCrossfadeSec(crossfadeSec);
  if (xf <= 0) return 0;
  const remainingSec = Number.isFinite(remainingMs) ? remainingMs / 1000 : xf;
  return Math.max(1, Math.min(xf, remainingSec > 0 ? remainingSec : xf));
}
