/**
 * Помощники фонового обновления списков.
 * Проблема: возврат в окно и минутный таймер подменяли список первой страницей,
 * затирая догруженные страницы и откатывая курсор пагинации.
 * Здесь: новая первая страница добавляется сверху, дубликаты отсекаются, старый курсор сохраняется.
 */
import type { PaginatedResult, ScUserProfileData } from '../../shared/types';

/** Новая первая страница поверх пролистанного списка; при отсутствии свежих данных возвращает прежний массив (identity). */
export function mergeFirstPage<T>(
  prev: T[],
  fresh: T[],
  keyOf: (item: T) => string | number
): T[] {
  if (fresh.length === 0) return prev;
  const freshKeys = new Set(fresh.map(keyOf));
  return [...fresh, ...prev.filter((item) => !freshKeys.has(keyOf(item)))];
}

/** Хвост свежей страницы к пролистанному списку (load more); дубликаты отсекаются. */
export function appendUniqueItems<T>(
  prev: T[],
  fresh: T[],
  keyOf: (item: T) => string | number
): T[] {
  if (fresh.length === 0) return prev;
  const seen = new Set(prev.map(keyOf));
  const added = fresh.filter((item) => !seen.has(keyOf(item)));
  return added.length === 0 ? prev : [...prev, ...added];
}

/** Курсор после фонового обновления первой страницы: пролистанный цепочкой курсор не откатывается. */
export function keepPagedCursor(prev: string | null, fresh: string | null): string | null {
  return prev ?? fresh;
}

type ProfileSection = 'tracks' | 'likes' | 'reposts';

/**
 * Догрузка секции профиля (tracks/likes/reposts). Ответ применяется только к профилю,
 * для которого запрос выполнялся: если пользователь успел переключить профиль,
 * изменения отклоняются, и чужие данные не перетрут новый экран.
 */
export function appendProfileSection<T>(
  prev: ScUserProfileData | null,
  requestedUserId: number,
  section: ProfileSection,
  page: PaginatedResult<T>,
  keyOf: (item: T) => string | number
): ScUserProfileData | null {
  if (!prev || prev.user.id !== requestedUserId) return prev;
  const current = prev[section] as unknown as PaginatedResult<T>;
  return {
    ...prev,
    [section]: {
      items: appendUniqueItems(current.items, page.items, keyOf),
      nextHref: page.nextHref,
    },
  };
}
