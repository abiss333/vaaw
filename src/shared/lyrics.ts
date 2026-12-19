import type { TrackLyricsLine } from './types';

const LYRICS_HEADER_RE =
  /^(?:lyrics|\u0442\u0435\u043a\u0441\u0442\s*\u043f\u0435\u0441\u043d\u0438|\u0442\u0435\u043a\u0441\u0442|\u0441\u043b\u043e\u0432\u0430|\[(?:verse|chorus|intro|outro|bridge|pre-chorus|hook|\u043f\u0440\u0438\u043f\u0435\u0432|\u043a\u0443\u043f\u043b\u0435\u0442|\u0438\u043d\u0442\u0440\u043e|\u0430\u0443\u0442\u0440\u043e|\u0431\u0440\u0438\u0434\u0436|\u043f\u0440\u0435-\u043f\u0440\u0438\u043f\u0435\u0432)[^\]]*\])\s*:?/i;

const PROMO_LINE_RE =
  /^(?:https?:\/\/|instagram|telegram|tg:|vk\.com|vk:|tiktok|youtube|spotify|apple\s*music|yandex|listen|stream|download|free\s*dl|prod\.?\s*by|beat\s*by|mixed\s*by|mastered\s*by|cover\s*by|follow|subscribe|\u0441\u0432\u044f\u0437\u044c|\u0441\u043e\u0442\u0440\u0443\u0434\u043d\u0438\u0447\u0435\u0441\u0442\u0432\u043e|\u0431\u0438\u0442\u044b|\u0441\u0432\u0435\u0434\u0435\u043d\u0438\u0435|\u043f\u043e\u0434\u043f\u0438\u0448\u0438\u0441\u044c|\u0441\u043b\u0443\u0448\u0430\u0442\u044c|\u043f\u043b\u043e\u0449\u0430\u0434\u043a\u0438)\b/i;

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
  const PARENS_JUNK =
    'slowed|reverb|sped up|speed up|nightcore|8d|bass boosted|official|audio|video|visualizer|lyric video|lyric Video|' +
    'explicit|clean|remaster(?:ed)?|deluxe|anniversary|mono|stereo|karaoke|instrumental|hd|hq|prod\.?|feat\.?|ft\.?';
  let title = (rawTitle || '')
    .replace(new RegExp(`\\([^)]*(?:${PARENS_JUNK})[^)]*\\)`, 'gi'), ' ')
    .replace(new RegExp(`\\[[^\\]]*(?:${PARENS_JUNK})[^\\]]*\\]`, 'gi'), ' ')
    .replace(/[-–—]\s*(?:official(?:\s+(?:music|lyric))?(?:\s+(?:video|audio))?|official\s+visualizer|visualizer|audio|video|explicit|clean|remaster(?:ed)?(?:\s+\d{4})?|prod\.?\s*by\b.*)\s*$/gi, ' ')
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
    /^(?:lyrics|\u0442\u0435\u043a\u0441\u0442\s*\u043f\u0435\u0441\u043d\u0438|\u0442\u0435\u043a\u0441\u0442|\u0441\u043b\u043e\u0432\u0430)\s*:?\s*$/i.test(l.trim()) ||
    /^\[(?:verse|chorus|intro|\u043a\u0443\u043f\u043b\u0435\u0442|\u043f\u0440\u0438\u043f\u0435\u0432|\u0438\u043d\u0442\u0440\u043e)/i.test(l.trim())
  );

  if (explicitStartIdx >= 0) {
    const slice = lines.slice(explicitStartIdx);
    // Drop leading plain header word like "Lyrics:" while keeping section tags like [Куплет 1]
    const first = slice[0].trim();
    const contentLines = /^(?:lyrics|\u0442\u0435\u043a\u0441\u0442\s*\u043f\u0435\u0441\u043d\u0438|\u0442\u0435\u043a\u0441\u0442|\u0441\u043b\u043e\u0432\u0430)\s*:?$/i.test(first)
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

/** Нормализация имени/названия для сравнения: нижний регистр, без диакритики, без пунктуации. */
export function normalizeLyricsMatchKey(input?: string | null): string {
  if (!input) return '';
  return input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:feat\.?|ft\.?|featuring|prod\.?\s*by)\b.*$/i, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface LrclibHitLike {
  trackName?: string | null;
  artistName?: string | null;
  duration?: number | null;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export interface LrclibTarget {
  title: string;
  artist: string;
  durationSec: number;
}

export interface LrclibHitScore {
  score: number;
  /** Точное/сильное совпадение названия. */
  titleMatch: boolean;
  /** Исполнитель совпадает (целиком или по значимым токенам). */
  artistMatch: boolean;
  /** |Δduration| ≤ 6 с. */
  durationClose: boolean;
}

export function scoreLrclibHit(hit: LrclibHitLike, target: LrclibTarget): LrclibHitScore {
  const tHit = normalizeLyricsMatchKey(hit.trackName);
  const aHit = normalizeLyricsMatchKey(hit.artistName);
  const tTarget = normalizeLyricsMatchKey(target.title);
  const aTarget = normalizeLyricsMatchKey(target.artist);

  let score = 0;
  let titleMatch = false;
  if (tHit && tTarget) {
    if (tHit === tTarget) {
      score += 30;
      titleMatch = true;
    } else if (tHit.includes(tTarget) || tTarget.includes(tHit)) {
      score += 12;
      titleMatch = tTarget.length >= 4;
    } else {
      const aTokens = new Set(tTarget.split(' ').filter(Boolean));
      const bTokens = new Set(tHit.split(' ').filter(Boolean));
      let common = 0;
      for (const tok of bTokens) if (aTokens.has(tok)) common += 1;
      if (aTokens.size > 0 && bTokens.size > 0) {
        score += Math.round((common / aTokens.size) * 18);
      }
    }
  }

  let artistMatch = false;
  if (aTarget) {
    if (aHit === aTarget || (aHit && (aHit.includes(aTarget) || aTarget.includes(aHit)))) {
      score += 25;
      artistMatch = true;
    } else {
      const targetTokens = new Set(aTarget.split(' ').filter((w) => w.length > 2));
      let common = 0;
      for (const tok of new Set(aHit.split(' '))) if (targetTokens.has(tok)) common += 1;
      if (targetTokens.size > 0 && common / targetTokens.size >= 0.5) {
        score += 15;
        artistMatch = true;
      }
    }
  }

  // Исполнитель присутствует, но не совпал ни по одному значимому токену —
  // штраф, чтобы одноимённые каверы не забивали оригиналы.
  if (aTarget && !artistMatch) score -= 18;

  let durationClose = false;
  if (target.durationSec > 10 && typeof hit.duration === 'number' && Number.isFinite(hit.duration)) {
    const diff = Math.abs(hit.duration - target.durationSec);
    if (diff <= 6) {
      score += 35;
      durationClose = true;
    } else if (diff <= 15) {
      score += 12;
    } else if (diff <= 45) {
      score += 0;
    } else {
      score -= 40;
    }
  }

  if (hit.syncedLyrics) score += 10; // \u0442\u043e\u043b\u044c\u043a\u043e \u0442\u0430\u0439-\u0431\u0440\u0435\u0439\u043a: \u043b\u0438\u0448\u043d\u0438\u0439 \u043f\u043b\u044e\u0441 \u0437\u0430 \u043d\u0430\u043b\u0438\u0447\u0438\u0435 \u0441\u0438\u043d\u043a\u0430
  return { score, titleMatch, artistMatch, durationClose };
}

/** Жёсткий отбор: лучше «текст не найден», чем чужой текст. */
export function pickBestLrclibHit<T extends LrclibHitLike>(
  hits: ReadonlyArray<T>,
  target: LrclibTarget
): T | null {
  let best: { hit: T; score: number } | null = null;
  for (const hit of hits) {
    if (!hit.syncedLyrics && !hit.plainLyrics) continue;
    const { score, titleMatch, artistMatch, durationClose } = scoreLrclibHit(hit, target);
    // Без подтверждения хотя бы одного из: точного названия, совпавшего исполнителя,
    // совпавшей длительности — фича часто промахивается мимо официальных релизов.
    const confirmed = titleMatch || artistMatch || durationClose;
    if (!confirmed) continue;
    if (score < 42) continue;
    if (!best || score > best.score) best = { hit, score };
  }
  return best?.hit ?? null;
}

const SECTION_MARKER_RE =
  /^(?:\[(?:verse|chorus|pre-chorus|post-chorus|intro|outro|bridge|hook|\u043a\u0443\u043f\u043b\u0435\u0442|\u043f\u0440\u0438\u043f\u0435\u0432|\u0438\u043d\u0442\u0440\u043e|\u0430\u0443\u0442\u0440\u043e|\u0431\u0440\u0438\u0434\u0436|\u043f\u0440\u0435-\u043f\u0440\u0438\u043f\u0435\u0432|\u0445\u0443\u043a)[^\]]*\]|(?:verse|chorus|intro|outro|bridge|\u043a\u0443\u043f\u043b\u0435\u0442|\u043f\u0440\u0438\u043f\u0435\u0432)\s*\d*)$/i;

/**
 * Когда LRC-таймкодов нет (например, текст только в описании трека), строим
 * оценочную синхронизацию: длительность трека распределяется по строкам
 * пропорционально их длине (кириллица/латиница одинаково считаются по символам).
 * Это НЕ настоящий forced alignment — до ± нескольких секунд на входе, но
 * подсветка и клик-по-строке становятся осмысленными; ручной offset тот же.
 */
export function estimateSyncedLines(text: string | null | undefined, durationMs: number): TrackLyricsLine[] {
  if (!text || !Number.isFinite(durationMs) || durationMs <= 30_000) return [];
  const items: Array<{ text: string; weight: number }> = [];
  for (const raw of text.split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    if (SECTION_MARKER_RE.test(t)) {
      items.push({ text: t, weight: 2 });
    } else {
      items.push({ text: t, weight: Math.max(4, t.replace(/\s/g, '').length) });
    }
  }
  if (items.length < 4) return [];
  const total = items.reduce((acc, item) => acc + item.weight, 0);
  if (total <= 0) return [];
  let acc = 0;
  return items.map(({ text: lineText, weight }) => {
    const timeMs = Math.round((acc / total) * durationMs);
    acc += weight;
    return { timeMs, text: lineText };
  });
}
