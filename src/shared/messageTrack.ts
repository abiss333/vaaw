/**
 * Вложения треков в личных сообщениях.
 *
 * Контракт SoundCloud: сообщение — это обычный текст (`contents`). Структурированного
 * поля вложения в POST /users/{me}/conversations/{userId} и в ответе
 * GET .../messages нам не подтвердил ни один источник (ни webBridge, ни публичные
 * материалы), поэтому мы ничего не выдумываем: трек отправляется как ссылка в тексте,
 * а карточка в переписке строится локально из ссылки (см. parseMessageTrackAttachment).
 * Поля трека (название, обложка, длительность) заполняются либо локально в момент
 * отправки, либо ленивым resolve пермалинка на стороне рендера (`/resolve?url=`).
 */
import type { ScMessage, ScMessageTrackAttachment, ScTrack } from './types';
import { isTrustedSoundCloudUrl } from './soundcloudUrl';

// Первый сегмент пути, который заведомо не является логином артиста:
// системные разделы SoundCloud. Две равные по длине части дают уверенный детект трека.
const RESERVED_FIRST_SEGMENTS = new Set([
  'you', 'me', 'home', 'discover', 'search', 'upload', 'messages', 'notifications',
  'stream', 'streams', 'charts', 'tags', 'top', 'press', 'jobs', 'terms', 'developers',
  'legal', 'imprint', 'mobile', 'settings', 'inbox', 'feed', 'people', 'pages',
  'mobile-upload', 'get-started', 'stations', 'albums', 'playlists', 'dashboard',
  'sets', 'mix', 'your', 'feeds',
  'user', 'users', 'track', 'tracks', 'comment', 'comments', 'playlist', 'likes', 'reposts',
]);

// Грубая, но безопасная вырезка URL из произвольного текста.
const URL_PATTERN = /https:\/\/[^\s<>()[\]{}"'«»„“”‘’]+/g;
// Завершающая пунктуация, прилипшая к URL при копипасте из чата (точка, запятая и т.п.).
const TRAILING_PUNCTUATION = /[.,;:!?…)\]»"']+$/u;

/**
 * Нормализует ссылку на трек: href считается трековым, только если это https-адрес
 * soundcloud.com (или поддомена) ровно с двумя непустыми сегментами пути,
 * первый не из служебных. Возвращает `https://host/artist/track` без query/hash,
 * иначе null. Никакой сети — чистая функция.
 */
export function normalizeTrackPermalink(url: string): string | null {
  if (!url) return null;
  const trimmed = String(url).trim().replace(TRAILING_PUNCTUATION, '');
  if (!trimmed || !isTrustedSoundCloudUrl(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname !== 'soundcloud.com' && !hostname.endsWith('.soundcloud.com')) return null;
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length !== 2) return null;
  const [artist, track] = segments;
  if (!artist || !track) return null;
  if (RESERVED_FIRST_SEGMENTS.has(artist.toLowerCase())) return null;
  // Сегменты вида %XX — это не человеческие слаги, и в permalink-URL SoundCloud их не бывает.
  if (artist.includes('%') || track.includes('%')) return null;
  return `https://${hostname}/${artist}/${track}`;
}

/** Все трековые пермалинки в тексте, без дублей, в порядке появления. */
export function extractTrackPermalinks(contents: string): string[] {
  if (!contents) return [];
  const matches = String(contents).match(URL_PATTERN) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const normalized = normalizeTrackPermalink(raw);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

/**
 * Разбирает сообщение и, если в нём есть трековая ссылка, возвращает вложение.
 * Берём первую валидную ссылку; сетевые запросы не выполняются.
 */
export function parseMessageTrackAttachment(contents: string): ScMessageTrackAttachment | null {
  const [permalinkUrl] = extractTrackPermalinks(contents);
  if (!permalinkUrl) return null;
  return { type: 'track', permalinkUrl };
}

/**
 * Вложение из известного нам трека (отправка из меню): обложка/название/длительность
 * берутся из объекта, permalink может отсутствовать (демо) или прийти некорректным —
 * карточка тогда строится только из локальных полей.
 */
export function attachmentFromTrack(track: ScTrack | null | undefined): ScMessageTrackAttachment | null {
  if (!track || typeof track.id !== 'number' || !Number.isFinite(track.id)) return null;
  const permalinkUrl = normalizeTrackPermalink(track.permalink_url || '');
  return {
    type: 'track',
    permalinkUrl,
    trackId: track.id,
    title: track.title || null,
    artist: track.user?.username || null,
    artworkUrl: track.artwork_url || track.user?.avatar_url || null,
    durationMs: typeof track.duration === 'number' ? track.duration : null,
  };
}

/**
 * Текст для отображения без трековых ссылок: ссылки всё равно показываются
 * карточкой, дублировать их в «сыром» виде незачем. Если от текста ничего не
 * осталось — возвращаем пустую строку (пузырь не рендерится).
 */
export function stripTrackLinks(contents: string): string {
  if (!contents) return '';
  const links = extractTrackPermalinks(contents);
  if (links.length === 0) return String(contents).trim();
  let result = String(contents);
  for (const raw of result.match(URL_PATTERN) || []) {
    if (links.includes(normalizeTrackPermalink(raw) || '')) {
      result = result.replace(raw, '');
    }
  }
  return result
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Нормализация входящего сообщения: приклеить разобранное вложение к копии сообщения. */
export function withParsedTrackAttachment<T extends ScMessage>(msg: T): T {
  if (!msg || typeof msg.content !== 'string') return msg;
  if (msg.attachment?.type === 'track') return msg; // уже размечено отправителем/нормализатором
  const attachment = parseMessageTrackAttachment(msg.content);
  if (!attachment) return msg;
  return { ...msg, attachment };
}
