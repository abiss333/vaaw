/**
 * Форматирование чисел, дат и относительного времени — поверх активного языка (Intl).
 * Русских/английских литералов здесь нет: подписи (Сегодня/Вчера/…) берём из i18n.
 */
import { t } from '../../i18n';
import {
  formatCompactNumber as intlFormatCompactNumber,
  formatDate,
  formatRelativeTime,
  formatTime,
} from '../../i18n/intl';

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** 11,2 тыс. / 18.4K — компактное число в формате локали. */
export function formatCompactNumber(num?: number): string {
  if (!num || num <= 0) return '0';
  return intlFormatCompactNumber(num);
}

export type StatNounKey =
  | 'common.wordsFollowers'
  | 'common.wordsFollowings'
  | 'common.wordsTracks'
  | 'common.wordsLikes'
  | 'common.wordsPlaylists'
  | 'common.wordsReposts'
  | 'common.wordsListens'
  | 'common.wordsComments';

/**
 * Части счётчика: <1000 — сырое число и форма по сырому числу
 * (1 подписчик, 2 подписчика, 5 подписчиков, 11 подписчиков, 21 подписчик, 35 подписчиков, 74 подписки, 100 подписчиков);
 * ≥1000 — компактное число («1,4 тыс.») и форма many/other («1,4 тыс. подписчиков»).
 * Ноль — «0 подписчиков».
 */
export function formatStatParts(value: number | null | undefined, nounKey: StatNounKey): { num: string; word: string; raw: number } {
  const raw = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  const compact = raw >= 1000;
  return {
    num: compact ? intlFormatCompactNumber(raw) : String(raw),
    word: t(nounKey, { count: compact ? 1000 : raw }),
    raw,
  };
}

/** «35 подписчиков» / «1,4 тыс. подписчиков» — один хелпер для карточек, табов и сайдбара. */
export function formatStatCount(value: number | null | undefined, nounKey: StatNounKey): string {
  const parts = formatStatParts(value, nounKey);
  return `${parts.num} ${parts.word}`;
}

/**
 * SoundCloud отдаёт размеры обложек суффиксом в имени файла: `-t300x300.jpg`, `-large.jpg` и т.п.
 * По умолчанию нормализуем к `-t500x500` для крупных карточек; для плотных списков
 * (строки по 40–50px) передайте targetSize=300 — это ~3× меньше пикселей на плитку
 * и заметно меньше декодированной памяти у Chromium. Незнакомые ссылки не трогаем.
 */
/**
 * URL обложки в высоком качестве. Обложку трека НИКОГДА не подменяем аватаром исполнителя:
 * если артворка нет — возвращаем '' и вызывающий код показывает заглушку с инициалами.
 */
export function getHighResArtwork(url?: string | null, targetSize: 300 | 500 = 500): string {
  const src = url || '';
  if (!src) return '';
  if (src.startsWith('data:')) return src;
  // Аватары отдаём как есть: SoundCloud стабильнее всего отдаёт тот размер,
  // который сам вернул в API (обычно t500x500 или large). Переписывание на
  // другой размер может дать 404/зависание CDN — и аватар «не прогружается».
  if (/\/avatars-[^/?#]+/i.test(src)) return src;
  return src
    .replace(/-t\d+x\d+(\.(jpe?g|png|webp))/i, `-t${targetSize}x${targetSize}$1`)
    .replace(/-large(\.)/i, `-t${targetSize}x${targetSize}$1`);
}

export function normalizeTimestampMs(timestampOrIso: number | string): number {
  if (typeof timestampOrIso === 'number') {
    if (!Number.isFinite(timestampOrIso) || timestampOrIso <= 0) return Date.now();
    // SoundCloud иногда возвращает Unix-секунды вместо миллисекунд
    return timestampOrIso < 1e12 ? timestampOrIso * 1000 : timestampOrIso;
  }
  const trimmed = String(timestampOrIso || '').trim();
  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    return num < 1e12 ? num * 1000 : num;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

/** Относительная дата для истории/уведомлений: «только что», «3 минуты назад», «Сегодня, 14:02» и т.д. */
export function formatHistoryDate(timestampOrIso: number | string): string {
  const now = new Date();
  const date = new Date(normalizeTimestampMs(timestampOrIso));
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return formatRelativeTime(date);
  if (diffMin < 60) return formatRelativeTime(date);

  const sameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();

  const timeStr = formatTime(date);
  if (sameDay) return `${t('common.today')}, ${timeStr}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    yesterday.getFullYear() === date.getFullYear() &&
    yesterday.getMonth() === date.getMonth() &&
    yesterday.getDate() === date.getDate();

  if (isYesterday) return `${t('common.yesterday')}, ${timeStr}`;

  return `${formatDate(date, { day: 'numeric', month: 'short' })}, ${timeStr}`;
}

/** Групповая подпись истории: Сегодня / Вчера / На этой неделе / Ранее. */
export function getHistoryGroupLabel(timestampOrIso: number | string): string {
  const now = new Date();
  const date = new Date(normalizeTimestampMs(timestampOrIso));

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOfWeek = startOfToday - 6 * 86400000;

  if (date.getTime() >= startOfToday) return t('common.today');
  if (date.getTime() >= startOfYesterday) return t('common.yesterday');
  if (date.getTime() >= startOfWeek) return t('common.thisWeek');
  return t('common.earlier');
}
