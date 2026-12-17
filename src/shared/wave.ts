import type { ScTrack } from './types';

export type WaveMood = 'any' | 'energetic' | 'happy' | 'calm' | 'sad' | 'dark' | 'romantic';
export type WaveActivity = 'any' | 'drive' | 'workout' | 'focus' | 'party' | 'sleep';
export type WaveCharacter = 'balanced' | 'favorite' | 'discovery' | 'unfamiliar';
export type WaveGenreFilter =
  | 'all'
  | 'wave-electronic'
  | 'phonk'
  | 'hiphop'
  | 'house-techno'
  | 'dnb'
  | 'ambient-lofi';

export interface WaveSettings {
  mood: WaveMood;
  activity: WaveActivity;
  character: WaveCharacter;
  genre: WaveGenreFilter;
}

export interface WaveTrackItem {
  track: ScTrack;
  reason: string;
  score: number;
}

export interface WaveGenerationParams {
  settings: WaveSettings;
  seedTrackIds?: number[];
  excludeTrackIds?: number[];
  excludeFingerprints?: string[];
  likedTrackIds?: number[];
  historyTrackIds?: number[];
  followingUserIds?: number[];
  tasteGenres?: string[];
  tasteTags?: string[];
  likedArtistIds?: number[];
  /** Session skip signals: artist ids of tracks skipped within ~15s, repeated per skip. */
  skippedArtistIds?: number[];
  /** Artists of locally disliked tracks; other tracks by them are penalized. */
  dislikedArtistIds?: number[];
  /** Lower-cased tag hints from disliked tracks; sharing a tag costs points. */
  dislikedTags?: string[];
  /** History plays from the last 7 days: hard-excluded like history used to be. */
  recentHistoryTrackIds?: number[];
  /** When false, disables the novel-artist exploration slots. Default true. */
  allowExploration?: boolean;
  limit?: number;
  /** Интересы холодного старта (id из COLD_START_INTERESTS). Учитываются только без сидов. */
  coldStartInterests?: string[];
}

export interface WaveGenerationResult {
  tracks: WaveTrackItem[];
  filteredDuplicatesCount: number;
  poolSize: number;
}

export interface WaveOptionMeta<T extends string> {
  id: T;
  label: string;
  description?: string;
  searchKeywords: string[];
  tagHints: string[];
}

export const WAVE_MOODS: WaveOptionMeta<WaveMood>[] = [
  { id: 'any', label: 'Любое', searchKeywords: [], tagHints: [] },
  {
    id: 'energetic',
    label: 'Бодрое',
    description: 'Высокий темп и энергия',
    searchKeywords: ['electronic dance', 'drum and bass', 'hyperpop'],
    tagHints: ['electronic', 'dance', 'edm', 'dnb', 'drum', 'bass', 'electro', 'energetic', 'upbeat', 'fast', 'hard', 'hyperpop', 'future'],
  },
  {
    id: 'happy',
    label: 'Весёлое',
    description: 'Светлый вайб и грув',
    searchKeywords: ['nu disco house', 'indie dance', 'funk groove'],
    tagHints: ['house', 'funk', 'disco', 'dance', 'pop', 'happy', 'summer', 'groove', 'soul', 'upbeat'],
  },
  {
    id: 'calm',
    label: 'Спокойное',
    description: 'Мягкий темп для баланса',
    searchKeywords: ['ambient chill', 'downtempo electronic'],
    tagHints: ['ambient', 'chill', 'lo-fi', 'lofi', 'downtempo', 'acoustic', 'soft', 'calm', 'relax', 'dream'],
  },
  {
    id: 'sad',
    label: 'Грустное',
    description: 'Меланхолия и атмосфера',
    searchKeywords: ['sad wave', 'emotional garage', 'cloud rap'],
    tagHints: ['sad', 'melanchol', 'emo', 'garage', 'cloud', 'rain', 'lonely', 'slow', 'depress', 'tear'],
  },
  {
    id: 'dark',
    label: 'Тёмное',
    description: 'Вейв, ночной драйв и плотный бас',
    searchKeywords: ['dark wave', 'witch house', 'night drive synth'],
    tagHints: ['wave', 'witch', 'dark', 'trap', 'drift', 'night', 'noir', 'bass', 'cyber', 'synthwave', 'phonk'],
  },
  {
    id: 'romantic',
    label: 'Романтика',
    description: 'Мелодичный R&B и соул',
    searchKeywords: ['alt rnb soul', 'dream pop synth'],
    tagHints: ['r&b', 'rnb', 'soul', 'dream', 'love', 'synthpop', 'romantic', 'velvet', 'chillwave'],
  },
];

export const WAVE_ACTIVITIES: WaveOptionMeta<WaveActivity>[] = [
  { id: 'any', label: 'Любое', searchKeywords: [], tagHints: [] },
  {
    id: 'drive',
    label: 'В дороге',
    searchKeywords: ['night drive wave', 'synthwave'],
    tagHints: ['wave', 'synthwave', 'night', 'drive', 'outrun', 'retrowave', 'cyber', 'phonk'],
  },
  {
    id: 'workout',
    label: 'Тренировка',
    searchKeywords: ['workout drum and bass', 'hard electronic'],
    tagHints: ['hard', 'trap', 'bass', 'dnb', 'techno', 'workout', 'gym', 'rage', 'phonk'],
  },
  {
    id: 'focus',
    label: 'Фокус',
    searchKeywords: ['deep focus ambient', 'minimal dub techno'],
    tagHints: ['ambient', 'minimal', 'deep', 'study', 'focus', 'downtempo', 'lofi', 'lo-fi'],
  },
  {
    id: 'party',
    label: 'Вечеринка',
    searchKeywords: ['uk garage dance', 'tech house'],
    tagHints: ['house', 'club', 'party', 'dance', 'tech', 'ukg', 'garage', 'disco'],
  },
  {
    id: 'sleep',
    label: 'Отдых',
    searchKeywords: ['ambient sleep', 'chillout soundscape'],
    tagHints: ['ambient', 'sleep', 'drone', 'chill', 'calm', 'meditation', 'rain'],
  },
];

export const WAVE_CHARACTERS: Array<{ id: WaveCharacter; label: string; description: string }> = [
  { id: 'balanced', label: 'Баланс', description: 'Похожее на лайки и новые открытия' },
  { id: 'favorite', label: 'Любимое', description: 'Ближе к любимым артистам и жанрам' },
  { id: 'discovery', label: 'Новинки', description: 'Свежие релизы под ваш вкус' },
  { id: 'unfamiliar', label: 'Незнакомое', description: 'Только новые треки, которых ещё не было' },
];

export const WAVE_GENRES: WaveOptionMeta<WaveGenreFilter>[] = [
  { id: 'all', label: 'Все', searchKeywords: [], tagHints: [] },
  {
    id: 'wave-electronic',
    label: 'Wave / Electronic',
    searchKeywords: ['wave electronic', 'future garage'],
    tagHints: ['wave', 'electronic', 'future', 'garage', 'synth'],
  },
  {
    id: 'phonk',
    label: 'Phonk',
    searchKeywords: ['phonk drift'],
    tagHints: ['phonk', 'drift', 'memphis'],
  },
  {
    id: 'hiphop',
    label: 'Hip-Hop / Rap',
    searchKeywords: ['cloud rap', 'alternative hip hop'],
    tagHints: ['hip-hop', 'hip hop', 'rap', 'trap', 'cloud'],
  },
  {
    id: 'house-techno',
    label: 'House / Techno',
    searchKeywords: ['deep house', 'melodic techno'],
    tagHints: ['house', 'techno', 'tech', 'deep'],
  },
  {
    id: 'dnb',
    label: 'Drum & Bass',
    searchKeywords: ['liquid drum and bass', 'jungle dnb'],
    tagHints: ['drum', 'bass', 'dnb', 'liquid', 'jungle'],
  },
  {
    id: 'ambient-lofi',
    label: 'Ambient / Lo-Fi',
    searchKeywords: ['ambient electronic', 'chillwave'],
    tagHints: ['ambient', 'lofi', 'lo-fi', 'chill', 'downtempo'],
  },
];

export function createDefaultWaveSettings(): WaveSettings {
  return {
    mood: 'any',
    activity: 'any',
    character: 'balanced',
    genre: 'all',
  };
}

const NOISE_BRACKET_RE =
  /\s*[\(\[]\s*(?:official(?:\s+(?:audio|video|music\s+video|lyric))?|original\s+mix|radio\s+edit|free\s+(?:dl|download)|prod\.?\s*[^)\]]*|feat\.?\s*[^)\]]*|ft\.?\s*[^)\]]*|explicit|remaster(?:ed)?(?:\s+\d{4})?|full\s+version)\s*[\)\]]/gi;

const FEAT_TAIL_RE = /\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i;

export function normalizeTitleCore(rawTitle: string): string {
  return (rawTitle || '')
    .toLowerCase()
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(FEAT_TAIL_RE, '')
    .replace(/[«»"'`~|!?.,:;()\[\]{}\\/\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTrackFingerprint(track: Pick<ScTrack, 'title' | 'user' | 'duration'>): {
  exactKey: string;
  titleKey: string;
  durationBucket: number;
} {
  const artist = (track.user?.username || '')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .trim();
  const title = normalizeTitleCore(track.title);
  const durationBucket = Math.round((track.duration || 0) / 8000);
  return {
    exactKey: `${artist}::${title}`,
    titleKey: title,
    durationBucket,
  };
}

export function buildFingerprintString(track: Pick<ScTrack, 'title' | 'user' | 'duration'>): string {
  const fp = normalizeTrackFingerprint(track);
  return `${fp.exactKey}#${fp.durationBucket}`;
}

export function isSnippedOrBlockedTrack(track: ScTrack): boolean {
  if (track.policy === 'BLOCK' || track.policy === 'SNIP') return true;
  const trans = track.media?.transcodings;
  if (Array.isArray(trans) && trans.length > 0 && trans.every((t) => t.snipped)) {
    return true;
  }
  return false;
}

export type WaveTrackCategory = 'track' | 'soundtrack' | 'exclude';

const BEAT_TRASH_TITLE_RE =
  /(?:\b(?:type\s*beats?|free\s*beats?|free\s*for\s*profit|beat\s*tape|beat\s*pack|drum\s*kit|loop\s*kit|sample\s*pack|fl\s*studio|flp\b|ableton\s*project|instrumental(?:\s+(?:beat|version|only))?|karaoke|acapella|a\s*capella|backing\s*track|melody(?:\s+loop)?|melodies|loop\s*pack|stems?\b|buy\s*\d+\s*get|lease\s*beats?|dj\s*mix|full\s*mix|live\s*set|dj\s*set|megamix|continuous\s*mix|podcast|interview|radio\s*show|episode\s*#?\d+|1\s*hour|30\s*min|mashup)\b|(?<!heart|dead|up|off|down)\bbeats?\b|(?:^|[\s([\-–.,])(?:бит(?:ы|ок|ами)?|минус(?:овка|ок)?|инструментал|мелодия|мелодии|караоке|акапелла|подкаст|интервью|радиошоу|сэмпл|луп)(?:$|[\s)\]\-–!.,]))/i;

const BEAT_TRASH_GENRE_RE =
  /^(?:beats?|instrumentals?|type\s*beat|podcast|audiobooks?|speech|spoken|sound\s*effects?|comedy|news|religion|business|storytelling)$/i;

const BEAT_TRASH_USER_RE =
  /(?:\b(?:type\s*beats?|free\s*beats?|beatmaker|beats?\s*(?:store|shop|channel))\b|битмейкер)/i;

const BEAT_TAG_RE =
  /\b(?:typebeat|type\s*beat|freebeat|free\s*beat|beatmaker|drumkit|loopkit|flstudio|биты|минус)\b/i;

const SOUNDTRACK_RE =
  /(?:\b(?:soundtrack|ost|original\s*(?:motion\s*picture\s*)?score|film\s*score|game\s*music|anime\s*ost)\b|(?:^|[\s([\-–])(?:саундтрек|ост)(?:$|[\s)\]\-–!.,]))/i;

/**
 * Classifies a SoundCloud track for My Wave:
 * - 'exclude': producer type beats, instrumentals, loops, melodies, DJ sets/mixes, podcasts, too short (<55s) or too long (>8.5m)
 * - 'soundtrack': allowed only in small controlled quota
 * - 'track': regular full-length track
 */
export function classifyWaveTrack(track: ScTrack): WaveTrackCategory {
  if (!track || !track.title || track.policy === 'BLOCK') return 'exclude';

  const dur = track.full_duration || track.duration || 0;
  if (dur > 0 && (dur < 55_000 || dur > 510_000)) {
    return 'exclude';
  }

  const title = track.title || '';
  const genre = (track.genre || '').trim();
  const tags = track.tag_list || '';
  const username = track.user?.username || '';

  if (
    BEAT_TRASH_TITLE_RE.test(title) ||
    BEAT_TRASH_GENRE_RE.test(genre) ||
    BEAT_TRASH_USER_RE.test(username) ||
    BEAT_TAG_RE.test(tags)
  ) {
    return 'exclude';
  }

  if (SOUNDTRACK_RE.test(title) || /soundtrack|score/i.test(genre) || /\b(?:ost|soundtrack)\b/i.test(tags)) {
    return 'soundtrack';
  }

  return 'track';
}

/**
 * Removes exact ID duplicates, normalized artist+title duplicates, same-title+same-duration re-uploads,
 * and spaces out tracks by the same artist so stations/recommendations never feel repetitive.
 */
export function dedupeTrackList(
  tracks: ScTrack[],
  excludeIds: Iterable<number> = [],
  minArtistGap = 3
): { tracks: ScTrack[]; removedCount: number } {
  const seenIds = new Set<number>(excludeIds);
  const seenExact = new Set<string>();
  const seenTitleDurations = new Set<string>();
  const unique: ScTrack[] = [];
  let removedCount = 0;

  for (const track of tracks) {
    if (!track?.id || !track.title) continue;
    if (seenIds.has(track.id)) {
      removedCount++;
      continue;
    }
    const fp = normalizeTrackFingerprint(track);
    const titleDurKey = fp.titleKey ? `${fp.titleKey}::${fp.durationBucket}` : '';

    if (fp.titleKey && seenExact.has(fp.exactKey)) {
      removedCount++;
      continue;
    }
    if (titleDurKey && seenTitleDurations.has(titleDurKey)) {
      removedCount++;
      continue;
    }

    seenIds.add(track.id);
    if (fp.titleKey) {
      seenExact.add(fp.exactKey);
      seenTitleDurations.add(titleDurKey);
    }
    unique.push(track);
  }

  return {
    tracks: enforceArtistSpacing(unique, minArtistGap, (t) => t.user?.id),
    removedCount,
  };
}

export function enforceArtistSpacing<T>(
  items: T[],
  minGap: number,
  getArtistId: (item: T) => number | undefined | null
): T[] {
  if (items.length <= 2 || minGap <= 0) return [...items];

  const remaining = [...items];
  const result: T[] = [];

  while (remaining.length > 0) {
    const recentArtists = new Set(
      result
        .slice(-minGap)
        .map(getArtistId)
        .filter((id): id is number => Boolean(id))
    );

    let chosenIdx = remaining.findIndex((item) => {
      const aid = getArtistId(item);
      return !aid || !recentArtists.has(aid);
    });

    if (chosenIdx === -1) {
      const lastArtist = result.length > 0 ? getArtistId(result[result.length - 1]) : null;
      chosenIdx = remaining.findIndex((item) => {
        const aid = getArtistId(item);
        return !aid || aid !== lastArtist;
      });
    }

    if (chosenIdx === -1) chosenIdx = 0;
    result.push(remaining.splice(chosenIdx, 1)[0]);
  }

  return result;
}

function findOption<T extends string>(list: WaveOptionMeta<T>[], id: T): WaveOptionMeta<T> {
  return list.find((item) => item.id === id) || list[0];
}

/** Есть ли у пользователя выбранные фильтры волны (кроме характера по умолчанию «balanced»). */
export function waveHasCustomFilter(settings: WaveSettings): boolean {
  return (
    settings.mood !== 'any' ||
    settings.activity !== 'any' ||
    settings.genre !== 'all' ||
    settings.character !== 'balanced'
  );
}

/** Тексты пустого состояния волны: без фильтров — приглашение лайкнуть; с фильтрами — честное «не найдено». */
export function waveEmptyState(settings: WaveSettings): { title: string; subtitle: string } {
  if (waveHasCustomFilter(settings)) {
    return {
      title: 'Нет треков под выбранные фильтры',
      subtitle: 'Попробуйте выбрать другое настроение или жанр',
    };
  }
  return {
    title: 'Лайкните несколько треков, и волна подстроится под вас',
    subtitle: 'Лайки синхронизируются с вашим аккаунтом SoundCloud',
  };
}

export function buildWaveSearchQueries(settings: WaveSettings, tasteGenres: string[] = []): string[] {
  const queries: string[] = [];
  const moodMeta = findOption(WAVE_MOODS, settings.mood);
  const actMeta = findOption(WAVE_ACTIVITIES, settings.activity);
  const genreMeta = findOption(WAVE_GENRES, settings.genre);

  queries.push(...moodMeta.searchKeywords);
  queries.push(...actMeta.searchKeywords);
  queries.push(...genreMeta.searchKeywords);

  if (queries.length === 0 && tasteGenres.length > 0) {
    for (const g of tasteGenres.slice(0, 2)) {
      if (g.trim()) queries.push(g.trim());
    }
  }

  return Array.from(new Set(queries)).slice(0, 3);
}

export interface ScoredCandidateInput {
  track: ScTrack;
  sourceReason: string;
  sourceKind?: 'station' | 'artist' | 'search';
  coOccurrenceCount?: number;
}


/** Greedy diversity pass: at most `maxPerGenre` tracks with the same leading genre token per sliding window. */
export function enforceGenreSpread<T extends { track: { genre?: string | null } }>(
  items: T[],
  windowSize: number,
  maxPerGenre: number
): T[] {
  const keyOf = (item: T): string => {
    const genre = (item.track.genre || '').toLowerCase().trim();
    if (!genre) return '';
    return genre.split(/[\s/,_-]+/)[0] || '';
  };
  const out: T[] = [];
  const deferred: T[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (key) {
      const recent = out.slice(-windowSize);
      if (recent.filter((r) => keyOf(r) === key).length >= maxPerGenre) {
        deferred.push(item);
        continue;
      }
    }
    out.push(item);
  }
  return [...out, ...deferred];
}

export function dedupeAndRankWaveTracks(
  candidates: ScoredCandidateInput[],
  params: WaveGenerationParams,
  rng: () => number = Math.random
): WaveGenerationResult {
  const {
    settings,
    excludeTrackIds = [],
    excludeFingerprints = [],
    likedTrackIds = [],
    historyTrackIds = [],
    followingUserIds = [],
    tasteGenres = [],
    tasteTags = [],
    likedArtistIds = [],
    skippedArtistIds = [],
    dislikedArtistIds = [],
    dislikedTags = [],
    recentHistoryTrackIds = [],
    allowExploration = true,
    limit = 100,
  } = params;

  const excludeIdSet = new Set<number>(excludeTrackIds);
  const excludeFpSet = new Set<string>(excludeFingerprints);
  const likedSet = new Set<number>(likedTrackIds);
  const historySet = new Set<number>(historyTrackIds);
  const followingSet = new Set<number>(followingUserIds);
  const likedArtistSet = new Set<number>(likedArtistIds);
  const tasteGenreSet = new Set(tasteGenres.map((g) => g.toLowerCase().trim()).filter(Boolean));
  const tasteTagSet = new Set(tasteTags.map((t) => t.toLowerCase().trim()).filter((t) => t.length >= 3));
  const recentHistorySet = new Set<number>(recentHistoryTrackIds);
  const skipWeight = new Map<number, number>();
  for (const id of skippedArtistIds) skipWeight.set(id, (skipWeight.get(id) || 0) + 1);
  const dislikedArtistSet = new Set<number>(dislikedArtistIds);
  const dislikedTagSet = new Set(dislikedTags.map((t) => t.toLowerCase().trim()).filter((t) => t.length >= 3));

  const moodMeta = findOption(WAVE_MOODS, settings.mood);
  const actMeta = findOption(WAVE_ACTIVITIES, settings.activity);
  const genreMeta = findOption(WAVE_GENRES, settings.genre);

  const seenIds = new Set<number>(excludeIdSet);
  const seenExact = new Set<string>();
  const seenTitleDurations = new Set<string>();
  const artistCountInBatch = new Map<number, number>();
  let filteredDuplicatesCount = 0;

  const scored: Array<WaveTrackItem & { isSoundtrack: boolean }> = [];

  for (const entry of candidates) {
    const t = entry.track;
    if (!t?.id || !t.title) continue;

    // Hard-exclude beats, type-beats, mixes, melodies, podcasts, and abnormal lengths
    const category = classifyWaveTrack(t);
    if (category === 'exclude') {
      filteredDuplicatesCount++;
      continue;
    }

    const fp = normalizeTrackFingerprint(t);
    const fullFpString = `${fp.exactKey}#${fp.durationBucket}`;
    const titleDurKey = fp.titleKey ? `${fp.titleKey}::${fp.durationBucket}` : '';

    if (
      seenIds.has(t.id) ||
      excludeFpSet.has(fullFpString) ||
      (fp.titleKey && (seenExact.has(fp.exactKey) || (titleDurKey && seenTitleDurations.has(titleDurKey))))
    ) {
      filteredDuplicatesCount++;
      continue;
    }

    if (settings.character === 'unfamiliar' && (likedSet.has(t.id) || historySet.has(t.id))) {
      filteredDuplicatesCount++;
      continue;
    }

    if (settings.character !== 'favorite' && recentHistorySet.has(t.id)) {
      filteredDuplicatesCount++;
      continue;
    }

    seenIds.add(t.id);
    if (fp.titleKey) {
      seenExact.add(fp.exactKey);
      seenTitleDurations.add(titleDurKey);
    }

    const artistId = t.user?.id || 0;
    const prevArtistCount = artistCountInBatch.get(artistId) || 0;
    const maxPerArtist = Math.max(2, Math.ceil(limit / 35));
    if (artistId && prevArtistCount >= maxPerArtist) {
      filteredDuplicatesCount++;
      continue;
    }
    if (artistId) artistCountInBatch.set(artistId, prevArtistCount + 1);

    let score = 40;
    const textBlob = `${t.genre || ''} ${t.tag_list || ''} ${t.title || ''}`.toLowerCase();

    if (isSnippedOrBlockedTrack(t)) {
      score -= 35;
    }

    // Liked-track station & co-occurrence affinity (core engine)
    if (entry.sourceKind === 'station') {
      score += 20;
      const coOcc = entry.coOccurrenceCount ?? 1;
      if (coOcc > 1) {
        score += Math.min(48, (coOcc - 1) * 16);
      }
    } else if (entry.sourceKind === 'artist') {
      score += 14;
    }

    // Soundtracks get slight down-weight and strict quota cap
    if (category === 'soundtrack') {
      score -= 8;
    }

    if (moodMeta.id !== 'any') {
      const hits = moodMeta.tagHints.filter((h) => textBlob.includes(h)).length;
      score += hits > 0 ? Math.min(44, 18 + hits * 11) : -18;
    }

    if (actMeta.id !== 'any') {
      const hits = actMeta.tagHints.filter((h) => textBlob.includes(h)).length;
      score += hits > 0 ? Math.min(36, 14 + hits * 10) : -14;
    }

    if (genreMeta.id !== 'all') {
      const hits = genreMeta.tagHints.filter((h) => textBlob.includes(h)).length;
      score += hits > 0 ? Math.min(48, 28 + hits * 10) : -28;
    }

    // User likes profile affinity (genres + tags + liked artists)
    const trackGenre = (t.genre || '').toLowerCase().trim();
    if (trackGenre && tasteGenreSet.has(trackGenre)) {
      score += 18;
    }
    if (tasteTagSet.size > 0) {
      let tagHits = 0;
      for (const tag of tasteTagSet) {
        if (textBlob.includes(tag)) tagHits++;
      }
      if (tagHits > 0) score += Math.min(18, tagHits * 5);
    }

    if (artistId && (likedArtistSet.has(artistId) || followingSet.has(artistId))) {
      score += settings.character === 'favorite' ? 24 : settings.character === 'unfamiliar' ? -10 : 14;
    }

    if (settings.character === 'favorite' && likedSet.has(t.id)) {
      score += 20;
    } else if (likedSet.has(t.id)) {
      score -= 8;
    }

    // Older history no longer blocks: it is a soft demotion so the pool stays large.
    if (settings.character !== 'favorite' && historySet.has(t.id)) {
      score -= 12;
    }

    // Session skip telemetry: one skip is a nudge, repeats are a strong downvote.
    const skipCount = skipWeight.get(artistId) || 0;
    if (skipCount > 0) {
      score -= skipCount === 1 ? 12 : skipCount === 2 ? 25 : 36;
    }

    // Disliked-track siblings: down-weight the artist and shared tags.
    if (artistId && dislikedArtistSet.has(artistId)) {
      score -= 15;
    }
    if (dislikedTagSet.size > 0) {
      let tagHits = 0;
      for (const tag of dislikedTagSet) {
        if (textBlob.includes(tag)) tagHits++;
      }
      if (tagHits > 0) score -= 8;
    }

    if (settings.character === 'discovery') {
      const ageDays = t.created_at
        ? Math.max(0, (Date.now() - new Date(t.created_at).getTime()) / 86_400_000)
        : 365;
      if (ageDays <= 60) score += 16;
      else if (ageDays <= 180) score += 8;
      if (!likedSet.has(t.id) && !historySet.has(t.id)) score += 10;
    }

    const plays = t.playback_count || 0;
    if (plays > 1000 && plays < 5_000_000) score += 6;
    score += rng() * 12;

    scored.push({
      track: t,
      reason: '',
      score: Math.round(score * 10) / 10,
      isSoundtrack: category === 'soundtrack',
    });
  }

  scored.sort((a, b) => b.score - a.score);

  // Enforce strict soundtrack quota (max ~8% of batch, minimum 2)
  const maxSoundtracks = Math.max(2, Math.floor(limit * 0.08));
  let soundtrackCount = 0;
  const quotaFiltered: WaveTrackItem[] = [];
  for (const item of scored) {
    if (item.isSoundtrack) {
      if (soundtrackCount >= maxSoundtracks) {
        filteredDuplicatesCount++;
        continue;
      }
      soundtrackCount++;
    }
    quotaFiltered.push({ track: item.track, reason: item.reason, score: item.score });
  }

  // Reserve ~10% of the batch for genuinely unheard artists to widen the discovery loop.
  if (allowExploration && quotaFiltered.length > limit) {
    const exploreSlots = Math.max(1, Math.floor(limit * 0.1));
    const headLimit = limit - exploreSlots;
    const head = quotaFiltered.slice(0, headLimit);
    const tail = quotaFiltered.slice(headLimit);
    const fresh = tail.filter((item) => {
      const artistId = item.track.user?.id || 0;
      return (
        artistId !== 0 &&
        !likedArtistSet.has(artistId) &&
        !followingSet.has(artistId) &&
        !likedSet.has(item.track.id) &&
        !historySet.has(item.track.id)
      );
    });
    const chosen = fresh.slice(0, exploreSlots);
    const chosenIds = new Set(chosen.map((item) => item.track.id));
    quotaFiltered.length = 0;
    quotaFiltered.push(...head, ...chosen, ...tail.filter((item) => !chosenIds.has(item.track.id)));
  }

  const spaced = enforceArtistSpacing(quotaFiltered, 3, (item) => item.track.user?.id);
  const spread = enforceGenreSpread(spaced, 5, 2);
  return {
    tracks: spread.slice(0, limit),
    filteredDuplicatesCount,
    poolSize: candidates.length,
  };
}
