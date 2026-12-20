/** Intl-утилиты поверх активного языка: числа, компактные числа, даты, относительное время. */
import { getIntlLocale } from './core';

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(getIntlLocale(), options).format(value);
}

/** 11.2K / 1.3M в форме локали (например, «11,2 тыс.» для ru). */
export function formatCompactNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(getIntlLocale(), {
    notation: 'compact',
    maximumFractionDigits: 1,
    ...options,
  }).format(value);
}

export function formatDate(value: number | string | Date, options?: Intl.DateTimeFormatOptions): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat(getIntlLocale(), options).format(date);
}

export function formatTime(value: number | string | Date, options?: Intl.DateTimeFormatOptions): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat(getIntlLocale(), { hour: '2-digit', minute: '2-digit', ...options }).format(date);
}

export function formatDateTime(value: number | string | Date, options?: Intl.DateTimeFormatOptions): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat(getIntlLocale(), options).format(date);
}

/** «3 мин назад» / "3 minutes ago" — через Intl.RelativeTimeFormat. */
export function formatRelativeTime(value: number | string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(getIntlLocale(), { numeric: 'auto' });
  if (abs < 60) return rtf.format(diffSec >= 0 ? 0 : 0, 'second');
  const minutes = Math.trunc(diffSec / 60);
  if (Math.abs(minutes) < 60) return rtf.format(minutes, 'minute');
  const hours = Math.trunc(diffSec / 3600);
  if (Math.abs(hours) < 24) return rtf.format(hours, 'hour');
  const days = Math.trunc(diffSec / 86400);
  if (Math.abs(days) < 7) return rtf.format(days, 'day');
  const weeks = Math.trunc(diffSec / (86400 * 7));
  if (Math.abs(weeks) < 5) return rtf.format(weeks, 'week');
  const months = Math.trunc(diffSec / (86400 * 30));
  if (Math.abs(months) < 12) return rtf.format(months, 'month');
  return rtf.format(Math.trunc(diffSec / (86400 * 365)), 'year');
}
