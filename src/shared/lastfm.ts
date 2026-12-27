/**
 * Last.fm: общие типы и правила скрабблинга (официальная документация API).
 *
 * - трек короче 30 секунд не скрабблится никогда;
 * - скраббл после прослушивания половины трека или 4 минут — что раньше;
 * - «сейчас играет» отправляется один раз на старт трека.
 * Сеть и ключи живут только в main-процессе; здесь чистая логика и валидация.
 */

export interface LastfmTrackInfo {
  artist: string;
  track: string;
  album: string;
  /** Длительность трека, секунд (0 — неизвестна). */
  durationSec: number;
}

export interface LastfmScrobbleItem extends LastfmTrackInfo {
  /** Когда трек начался, epoch-секунды. */
  timestamp: number;
}

export interface LastfmStatus {
  /** Ключ и секрет заданы при сборке приложения. */
  configured: boolean;
  connected: boolean;
  username?: string;
  /** Идёт ожидание подтверждения входа на сайте Last.fm. */
  authPending: boolean;
  /** Код последней ошибки входа (переводится в UI). */
  authError?: string;
}

export const LASTFM_MIN_SCROBBLE_DURATION_SEC = 30;
export const LASTFM_SCROBBLE_AFTER_SEC = 240;

/** Порог прослушивания в секундах: половина трека или 4 минуты, что раньше. */
export function scrobbleThresholdSec(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return Number.POSITIVE_INFINITY;
  return Math.min(LASTFM_SCROBBLE_AFTER_SEC, durationSec / 2);
}

/** Пора ли скрабблить: трек не короче 30 секунд и прослушано не меньше порога. */
export function shouldScrobble(durationSec: number, listenedSec: number): boolean {
  if (!Number.isFinite(durationSec) || durationSec < LASTFM_MIN_SCROBBLE_DURATION_SEC) return false;
  if (!Number.isFinite(listenedSec) || listenedSec < 0) return false;
  return listenedSec >= scrobbleThresholdSec(durationSec);
}

const MAX_FIELD_LENGTH = 300;

function cleanField(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_FIELD_LENGTH);
}

function cleanDurationSec(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(24 * 60 * 60, Math.round(num));
}

/** Привести данные о треке от рендерера к безопасному виду; нужны исполнитель и название. */
export function normalizeLastfmTrackInfo(raw: unknown): LastfmTrackInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { artist?: unknown; track?: unknown; album?: unknown; durationSec?: unknown };
  const artist = cleanField(obj.artist);
  const track = cleanField(obj.track);
  if (!artist || !track) return null;
  return { artist, track, album: cleanField(obj.album), durationSec: cleanDurationSec(obj.durationSec) };
}

/** Скраббл из очереди: те же поля плюс метка старта; дата не из будущего (допуск — минута). */
export function normalizeLastfmScrobbleItem(raw: unknown, nowSec: number): LastfmScrobbleItem | null {
  const info = normalizeLastfmTrackInfo(raw);
  if (!info) return null;
  const timestampRaw = (raw as { timestamp?: unknown }).timestamp;
  const timestamp = typeof timestampRaw === 'number' ? timestampRaw : Number(timestampRaw);
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > nowSec + 60) return null;
  return { ...info, timestamp: Math.floor(timestamp) };
}

/** Верхняя граница локальной очереди: старые записи дальше не копим. */
export const LASTFM_QUEUE_LIMIT = 200;

export function trimLastfmQueue<T>(queue: readonly T[]): T[] {
  return queue.length > LASTFM_QUEUE_LIMIT ? queue.slice(queue.length - LASTFM_QUEUE_LIMIT) : [...queue];
}
