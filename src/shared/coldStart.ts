/**
 * Интересы для «Первого запуска» (холодный старт «Моей волны»).
 * Только локальный сигнал: сохраняются в настройки (`coldStartInterests`)
 * и НЕ отправляются на сервер; используются как подсказки для поиска,
 * пока у пользователя нет лайков и истории.
 */

import { WAVE_GENRE_OPTIONS, WAVE_MOODS } from './wave';

export const COLD_START_INTEREST_MIN = 3;
export const COLD_START_INTEREST_MAX = 10;

export interface ColdStartInterest {
  id: string;
  /** Подпись чипа (RU). */
  label: string;
  /** Поисковый запрос SoundCloud. */
  query: string;
  kind: 'genre' | 'mood';
}

export const COLD_START_INTERESTS: ColdStartInterest[] = [
  // Жанры — из общего каталога WAVE_GENRE_OPTIONS (id совпадают)
  ...WAVE_GENRE_OPTIONS.map((g) => ({
    id: g.id,
    label: g.label,
    query: g.searchKeywords[0] || g.label.toLowerCase(),
    kind: 'genre' as const,
  })),
  // Настроения — из общего каталога WAVE_MOODS (без «любое»)
  ...WAVE_MOODS.filter((m) => m.id !== 'any').map((m) => ({
    id: m.id,
    label: m.label,
    query: m.searchKeywords[0] || m.label.toLowerCase(),
    kind: 'mood' as const,
  })),
];

const byId = new Map(COLD_START_INTERESTS.map((i) => [i.id, i]));

export function isValidColdStartInterest(id: string): boolean {
  return byId.has(id);
}

/** id выбранных интересов → поисковые запросы (в порядке COLD_START_INTERESTS). */
export function interestQueryStrings(ids: readonly string[] | undefined): string[] {
  if (!ids?.length) return [];
  const selected = new Set(ids);
  return COLD_START_INTERESTS.filter((i) => selected.has(i.id)).map((i) => i.query);
}

export interface ColdStartFallback {
  /** Запросы для поиска вместо вкусовых жанров. Пусто — интересы не используются. */
  interestQueries: string[];
  /** Нет ни лайков/истории, ни интересов → показываем популярные чарты SoundCloud. */
  useCharts: boolean;
}

/**
 * Решает, чем заполнить волну холодного старта.
 * Достаточно одного сида (лайк или трек из истории) — интересы больше не участвуют.
 */
export function resolveColdStartFallback(
  seedTrackIds: readonly number[] | undefined,
  coldStartInterests: readonly string[] | undefined
): ColdStartFallback {
  const hasSeeds = (seedTrackIds?.length ?? 0) > 0;
  const interestQueries = hasSeeds ? [] : interestQueryStrings(coldStartInterests);
  return { interestQueries, useCharts: !hasSeeds && interestQueries.length === 0 };
}
