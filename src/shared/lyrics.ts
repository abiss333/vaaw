import type { TrackLyricsLine } from './types';

const LYRICS_HEADER_RE =
  /^(?:lyrics|текст\s*песни|текст|слова|\[(?:verse|chorus|intro|outro|bridge|pre-chorus|hook|припев|куплет|интро|аутро|бридж|пре-припев)[^\]]*\])\s*:?/i;

const PROMO_LINE_RE =
  /^(?:https?:\/\/|instagram|telegram|tg:|vk\.com|vk:|tiktok|youtube|spotify|apple\s*music|yandex|listen|stream|download|free\s*dl|prod\.?\s*by|beat\s*by|mixed\s*by|mastered\s*by|cover\s*by|follow|subscribe|связь|сотрудничество|биты|сведение|подпишись|слушать|площадки)\b/i;

const LRC_TIME_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_OFFSET_RE = /^\[offset:\s*([+-]?\d+)\s*\]$/im;

/** Насколько строка появляется раньше своего таймстампа: LRC-метка с таймстампом
 *  должна быть уже достигнута к моменту отображения, плюс небольшая опережающая
 *  поправка, чтобы подсветка не «догоняла» вокал. */
export const LYRICS_SYNC_LOOKAHEAD_MS = 200;

/** Индекс активной строки синхронного текста: последняя строка с timeMs <= position + lookahead. */
export function findActiveLyricsLineIndex(
  lines: ReadonlyArray<{ timeMs: number }>,
  positionMs: number,
  lookaheadMs: number = LYRICS_SYNC_LOOKAHEAD_MS
): number {
  if (!lines.length || !Number.isFinite(positionMs)) return -1;
  const target = positionMs + lookaheadMs;
  let idx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].timeMs <= target) idx = i;
    else break;
  }
  return idx;
}

export function parseLrcLyrics(lrc: string | null | undefined): TrackLyricsLine[] {
  if (!lrc || !lrc.trim()) return [];
  // Официальная LRC-метка сдвига: положительное значение — показывать раньше.
  const offsetMatch = lrc.match(LRC_OFFSET_RE);
  const lrcOffsetMs = offsetMatch ? Number(offsetMatch[1]) : 0;
  const lines: TrackLyricsLine[] = [];

  for (const rawLine of lrc.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    LRC_TIME_RE.lastIndex = 0;
    while ((match = LRC_TIME_RE.exec(rawLine)) !== null) {
      const min = Number(match[1]);
      const sec = Number(match[2]);
      const fracRaw = match[3] || '0';
      const fracMs =
        fracRaw.length === 1
          ? Number(fracRaw) * 100
          : fracRaw.length === 2
            ? Number(fracRaw) * 10
            : Number(fracRaw.slice(0, 3));
      timestamps.push(Math.max(0, min * 60_000 + sec * 1000 + fracMs - lrcOffsetMs));
    }
    if (timestamps.length === 0) continue;
    const text = rawLine.replace(LRC_TIME_RE, '').trim();
    if (!text) continue;
    for (const timeMs of timestamps) {
      lines.push({ timeMs, text });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

export function cleanTrackQueryForLyrics(
  rawTitle: string,
  rawArtist?: string
): { title: string; artist: string } {
  let title = (rawTitle || '')
    .replace(
      /\([^)]*(?:slowed|reverb|sped up|speed up|nightcore|8d|bass boosted|official|audio|visualizer|lyric video|prod\.?|feat\.?|ft\.?)[^)]*\)/gi,
      ' '
    )
    .replace(
      /\[[^\]]*(?:slowed|reverb|sped up|official|audio|prod\.?|feat\.?|ft\.?)[^\]]*\]/gi,
      ' '
    )
    .replace(/\b(?:feat\.?|ft\.?|prod\.?\s*by)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  let artist = (rawArtist || '').trim();

  // If title uses "Artist - Track Title" format, extract cleaner halves
  const dashSplit = title.split(/\s+[-–—]\s+/);
  if (dashSplit.length === 2 && dashSplit[0].length >= 2 && dashSplit[1].length >= 2) {
    if (!artist || title.toLowerCase().startsWith(artist.toLowerCase())) {
      artist = dashSplit[0].trim();
      title = dashSplit[1].trim();
    } else if (dashSplit[0].length <= 32) {
      artist = dashSplit[0].trim();
      title = dashSplit[1].trim();
    }
  }

  return { title: title || rawTitle.trim(), artist };
}

export function analyzeTrackDescription(rawDescription?: string | null): {
  kind: 'lyrics' | 'info' | 'empty';
  cleanedLyrics: string | null;
  rawText: string;
} {
  const rawText = (rawDescription || '').replace(/\r\n/g, '\n').trim();
  if (!rawText) {
    return { kind: 'empty', cleanedLyrics: null, rawText: '' };
  }

  const lines = rawText.split('\n').map((l) => l.trimEnd());
  const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
  if (nonEmptyLines.length === 0) {
    return { kind: 'empty', cleanedLyrics: null, rawText: '' };
  }

  // Check if description starts or contains an explicit "Lyrics:" / "Текст:" section
  const explicitStartIdx = lines.findIndex((l) =>
    /^(?:lyrics|текст\s*песни|текст|слова)\s*:?\s*$/i.test(l.trim()) ||
    /^\[(?:verse|chorus|intro|куплет|припев|интро)/i.test(l.trim())
  );

  if (explicitStartIdx >= 0) {
    const slice = lines.slice(explicitStartIdx);
    // Drop leading plain header word like "Lyrics:" while keeping section tags like [Куплет 1]
    const first = slice[0].trim();
    const contentLines = /^(?:lyrics|текст\s*песни|текст|слова)\s*:?$/i.test(first)
      ? slice.slice(1)
      : slice;
    const filtered = contentLines.filter((l) => {
      const t = l.trim();
      if (!t) return true;
      return !/^https?:\/\//i.test(t) && !PROMO_LINE_RE.test(t);
    });
    const text = filtered.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length >= 25) {
      return { kind: 'lyrics', cleanedLyrics: text, rawText };
    }
  }

  // Heuristic for descriptions containing lyrics without an explicit "Lyrics:" header
  let lyricLikeLines = 0;
  let urlOrPromoLines = 0;
  let sectionMarkers = 0;
  const keptLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (keptLines.length > 0 && keptLines[keptLines.length - 1] !== '') {
        keptLines.push('');
      }
      continue;
    }

    if (/^https?:\/\//i.test(trimmed) || PROMO_LINE_RE.test(trimmed) || trimmed.startsWith('@')) {
      urlOrPromoLines++;
      continue;
    }

    if (LYRICS_HEADER_RE.test(trimmed)) {
      sectionMarkers++;
    }

    // Verse lines typically have multiple words, aren't purely hashtags, and aren't huge CSV tags
    const isHashtagLine = /^(?:#\S+\s*)+$/.test(trimmed);
    const wordCount = trimmed.split(/\s+/).length;
    if (!isHashtagLine && (wordCount >= 2 || sectionMarkers > 0)) {
      lyricLikeLines++;
      keptLines.push(trimmed);
    }
  }

  while (keptLines.length > 0 && keptLines[keptLines.length - 1] === '') {
    keptLines.pop();
  }

  const candidateText = keptLines.join('\n').trim();
  const hasExplicitStructure = sectionMarkers >= 1 && lyricLikeLines >= 3;
  const looksLikeVerseBlock =
    lyricLikeLines >= 5 &&
    candidateText.length >= 80 &&
    lyricLikeLines > urlOrPromoLines;

  if (hasExplicitStructure || looksLikeVerseBlock) {
    return { kind: 'lyrics', cleanedLyrics: candidateText, rawText };
  }

  return { kind: 'info', cleanedLyrics: null, rawText };
}
