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

export function formatCompactNumber(num?: number): string {
  if (!num || num < 0) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

export function getHighResArtwork(url?: string | null, fallbackAvatar?: string | null): string {
  const src = url || fallbackAvatar || '';
  if (!src) return '';
  if (src.startsWith('data:')) return src;
  return src.replace('-large.', '-t500x500.');
}

export function normalizeTimestampMs(timestampOrIso: number | string): number {
  if (typeof timestampOrIso === 'number') {
    if (!Number.isFinite(timestampOrIso) || timestampOrIso <= 0) return Date.now();
    // SoundCloud sometimes returns Unix seconds instead of milliseconds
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

export function formatHistoryDate(timestampOrIso: number | string): string {
  const now = new Date();
  const date = new Date(normalizeTimestampMs(timestampOrIso));
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);

  if (diffMin < 1) return 'Только что';
  if (diffMin < 60) return `${diffMin} мин назад`;

  const sameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();

  const timeStr = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Сегодня, ${timeStr}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    yesterday.getFullYear() === date.getFullYear() &&
    yesterday.getMonth() === date.getMonth() &&
    yesterday.getDate() === date.getDate();

  if (isYesterday) return `Вчера, ${timeStr}`;

  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + `, ${timeStr}`;
}

export function getHistoryGroupLabel(timestampOrIso: number | string): string {
  const now = new Date();
  const date = new Date(normalizeTimestampMs(timestampOrIso));

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOfWeek = startOfToday - 6 * 86400000;

  if (date.getTime() >= startOfToday) return 'Сегодня';
  if (date.getTime() >= startOfYesterday) return 'Вчера';
  if (date.getTime() >= startOfWeek) return 'На этой неделе';
  return 'Ранее';
}
