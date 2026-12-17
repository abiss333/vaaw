/**
 * Интересы для «Первого запуска» (холодный старт «Моей волны»).
 * Только локальный сигнал: сохраняются в настройки (`coldStartInterests`)
 * и НЕ отправляются на сервер; используются как подсказки для поиска,
 * пока у пользователя нет лайков и истории.
 */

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
  // Жанры
  { id: 'pop', label: 'Поп', query: 'pop', kind: 'genre' },
  { id: 'hip-hop', label: 'Хип-хоп', query: 'hip hop', kind: 'genre' },
  { id: 'trap', label: 'Трэп', query: 'trap', kind: 'genre' },
  { id: 'phonk', label: 'Фонк', query: 'phonk', kind: 'genre' },
  { id: 'lofi', label: 'Лоуфай', query: 'lofi hip hop', kind: 'genre' },
  { id: 'techno', label: 'Техно', query: 'techno', kind: 'genre' },
  { id: 'house', label: 'Хаус', query: 'house', kind: 'genre' },
  { id: 'drum-and-bass', label: 'Драм-н-бейс', query: 'drum and bass', kind: 'genre' },
  { id: 'ambient', label: 'Эмбиент', query: 'ambient', kind: 'genre' },
  { id: 'rock', label: 'Рок', query: 'rock', kind: 'genre' },
  { id: 'indie', label: 'Инди', query: 'indie', kind: 'genre' },
  { id: 'metal', label: 'Метал', query: 'metal', kind: 'genre' },
  { id: 'jazz', label: 'Джаз', query: 'jazz', kind: 'genre' },
  { id: 'classical', label: 'Классика', query: 'classical', kind: 'genre' },
  { id: 'electronic', label: 'Электронная', query: 'electronic', kind: 'genre' },
  { id: 'synthwave', label: 'Синтвейв', query: 'synthwave', kind: 'genre' },
  { id: 'rnb', label: 'R&B', query: 'r&b', kind: 'genre' },
  { id: 'soul', label: 'Соул', query: 'soul', kind: 'genre' },
  { id: 'punk', label: 'Панк', query: 'punk', kind: 'genre' },
  { id: 'blues', label: 'Блюз', query: 'blues', kind: 'genre' },
  { id: 'reggae', label: 'Регги', query: 'reggae', kind: 'genre' },
  { id: 'folk', label: 'Фолк', query: 'folk', kind: 'genre' },
  { id: 'soundtrack', label: 'Саундтреки', query: 'soundtrack', kind: 'genre' },
  { id: 'acoustic', label: 'Акустика', query: 'acoustic', kind: 'genre' },
  // Настроения
  { id: 'chill', label: 'Спокойный', query: 'chill', kind: 'mood' },
  { id: 'melancholic', label: 'Меланхоличный', query: 'melancholic', kind: 'mood' },
  { id: 'energy', label: 'Энергичный', query: 'energy', kind: 'mood' },
  { id: 'dance', label: 'Танцевальный', query: 'dance', kind: 'mood' },
  { id: 'cozy', label: 'Уютный', query: 'cozy', kind: 'mood' },
  { id: 'night-drive', label: 'Ночной', query: 'night drive', kind: 'mood' },
  { id: 'focus', label: 'Для концентрации', query: 'focus', kind: 'mood' },
  { id: 'workout', label: 'Для тренировки', query: 'workout', kind: 'mood' },
  { id: 'romantic', label: 'Романтичный', query: 'romantic', kind: 'mood' },
  { id: 'morning', label: 'Утренний', query: 'morning', kind: 'mood' },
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
