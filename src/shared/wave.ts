import type { ScTrack } from './types';
import { t } from '../i18n';

export type WaveMood = 'any' | 'energetic' | 'happy' | 'calm' | 'sad' | 'dark' | 'romantic';
export type WaveActivity = 'any' | 'drive' | 'workout' | 'focus' | 'party' | 'sleep';
export type WaveCharacter = 'balanced' | 'favorite' | 'discovery' | 'unfamiliar';
/** Устаревшее одиночное поле жанра (мигрирует в genres при чтении). */
export type WaveGenreFilter =
  | 'all'
  | 'wave-electronic'
  | 'phonk'
  | 'hiphop'
  | 'house-techno'
  | 'dnb'
  | 'ambient-lofi';

/** Максимум жанров / настроений в выборе волны. */
export const WAVE_MAX_GENRES = 5;
export const WAVE_MAX_MOODS = 3;

export interface WaveSettings {
  mood: WaveMood;
  activity: WaveActivity;
  character: WaveCharacter;
  genre: WaveGenreFilter;
  /** Выбранные жанры (id из WAVE_GENRE_OPTIONS), до WAVE_MAX_GENRES. */
  genres: string[];
  /** Выбранные настроения (id из WAVE_MOODS без «any»), до WAVE_MAX_MOODS. */
  moods: string[];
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
  { id: 'any', get label() { return t('shared.waveMood.any'); }, searchKeywords: [], tagHints: [] },
  {
    id: 'energetic',
    get label() { return t('shared.waveMood.energetic'); },
    get description() { return t('shared.waveMood.energeticDescription'); },
    searchKeywords: ['electronic dance', 'drum and bass', 'hyperpop'],
    tagHints: ['electronic', 'dance', 'edm', 'dnb', 'drum', 'bass', 'electro', 'energetic', 'upbeat', 'fast', 'hard', 'hyperpop', 'future'],
  },
  {
    id: 'happy',
    get label() { return t('shared.waveMood.happy'); },
    get description() { return t('shared.waveMood.happyDescription'); },
    searchKeywords: ['nu disco house', 'indie dance', 'funk groove'],
    tagHints: ['house', 'funk', 'disco', 'dance', 'pop', 'happy', 'summer', 'groove', 'soul', 'upbeat'],
  },
  {
    id: 'calm',
    get label() { return t('shared.waveMood.calm'); },
    get description() { return t('shared.waveMood.calmDescription'); },
    searchKeywords: ['ambient chill', 'downtempo electronic'],
    tagHints: ['ambient', 'chill', 'lo-fi', 'lofi', 'downtempo', 'acoustic', 'soft', 'calm', 'relax', 'dream'],
  },
  {
    id: 'sad',
    get label() { return t('shared.waveMood.sad'); },
    get description() { return t('shared.waveMood.sadDescription'); },
    searchKeywords: ['sad wave', 'emotional garage', 'cloud rap'],
    tagHints: ['sad', 'melanchol', 'emo', 'garage', 'cloud', 'rain', 'lonely', 'slow', 'depress', 'tear'],
  },
  {
    id: 'dark',
    get label() { return t('shared.waveMood.dark'); },
    get description() { return t('shared.waveMood.darkDescription'); },
    searchKeywords: ['dark wave', 'witch house', 'night drive synth'],
    tagHints: ['wave', 'witch', 'dark', 'trap', 'drift', 'night', 'noir', 'bass', 'cyber', 'synthwave', 'phonk'],
  },
  {
    id: 'romantic',
    get label() { return t('shared.waveMood.romantic'); },
    get description() { return t('shared.waveMood.romanticDescription'); },
    searchKeywords: ['alt rnb soul', 'dream pop synth'],
    tagHints: ['r&b', 'rnb', 'soul', 'dream', 'love', 'synthpop', 'romantic', 'velvet', 'chillwave'],
  },
];

export type WaveGenreGroupId =
  | 'electronics'
  | 'hiphop'
  | 'rock'
  | 'pop'
  | 'dance'
  | 'calm'
  | 'other';

export const WAVE_GENRE_GROUPS: Array<{ id: WaveGenreGroupId; label: string }> = [
  { id: 'electronics', get label() { return t('shared.waveGroup.electronics'); } },
  { id: 'hiphop', get label() { return t('shared.waveGroup.hiphop'); } },
  { id: 'rock', get label() { return t('shared.waveGroup.rock'); } },
  { id: 'pop', get label() { return t('shared.waveGroup.pop'); } },
  { id: 'dance', get label() { return t('shared.waveGroup.dance'); } },
  { id: 'calm', get label() { return t('shared.waveGroup.calm'); } },
  { id: 'other', get label() { return t('shared.waveGroup.other'); } },
];

export interface WaveGenreOption {
  id: string;
  label: string;
  group: WaveGenreGroupId;
  searchKeywords: string[];
  tagHints: string[];
}

export const WAVE_GENRE_OPTIONS: WaveGenreOption[] = [
  // Электроника
  { id: 'electronic', label: 'Electronic', group: 'electronics', searchKeywords: ['electronic'], tagHints: ['electronic', 'electronica', 'edm', 'electro'] },
  { id: 'wave', label: 'Wave', group: 'electronics', searchKeywords: ['wave'], tagHints: ['wave', 'dark wave', 'dreamwave', 'outrun'] },
  { id: 'synthwave', label: 'Synthwave', group: 'electronics', searchKeywords: ['synthwave'], tagHints: ['synthwave', 'retrowave', 'outrun', 'synth'] },
  { id: 'future-garage', label: 'Future Garage', group: 'electronics', searchKeywords: ['future garage'], tagHints: ['future garage', 'garage', '2-step', 'uk garage'] },
  { id: 'hyperpop', label: 'Hyperpop', group: 'electronics', searchKeywords: ['hyperpop'], tagHints: ['hyperpop', 'hyper pop', 'digicore', 'gachecore'] },
  { id: 'dubstep', label: 'Dubstep', group: 'electronics', searchKeywords: ['dubstep'], tagHints: ['dubstep', 'brostep', 'riddim', '140'] },
  // Хип-хоп и рэп
  { id: 'hip-hop', label: 'Hip-Hop', group: 'hiphop', searchKeywords: ['hip hop'], tagHints: ['hip-hop', 'hip hop', 'hiphop', 'rap'] },
  { id: 'rap-ru', label: 'Rap RU', group: 'hiphop', searchKeywords: ['\u0440\u0443\u0441\u0441\u043a\u0438\u0439 \u0440\u044d\u043f'], tagHints: ['\u0440\u0443\u0441\u0441\u043a\u0438\u0439 \u0440\u044d\u043f', 'rap ru', 'rus rap', '\u0440\u044d\u043f'] },
  { id: 'trap', label: 'Trap', group: 'hiphop', searchKeywords: ['trap'], tagHints: ['trap', 'future trap', 'trap music'] },
  { id: 'drill', label: 'Drill', group: 'hiphop', searchKeywords: ['drill'], tagHints: ['drill', 'uk drill', 'brooklyn drill', 'ny drill'] },
  { id: 'phonk', label: 'Phonk', group: 'hiphop', searchKeywords: ['phonk'], tagHints: ['phonk', 'drift phonk', 'memphis', 'drift'] },
  // Рок и альтернатива
  { id: 'rock', label: 'Rock', group: 'rock', searchKeywords: ['rock'], tagHints: ['rock', 'rock music', 'classic rock', 'hard rock'] },
  { id: 'alternative', label: 'Alternative', group: 'rock', searchKeywords: ['alternative'], tagHints: ['alternative', 'alt rock', 'alt', 'alt-rock'] },
  { id: 'indie', label: 'Indie', group: 'rock', searchKeywords: ['indie'], tagHints: ['indie', 'indie rock', 'indie pop', 'indie electronic'] },
  { id: 'punk', label: 'Punk', group: 'rock', searchKeywords: ['punk'], tagHints: ['punk', 'punk rock', 'pop punk', 'hardcore'] },
  { id: 'metal', label: 'Metal', group: 'rock', searchKeywords: ['metal'], tagHints: ['metal', 'heavy metal', 'metalcore', 'nu metal'] },
  // Поп и инди
  { id: 'pop', label: 'Pop', group: 'pop', searchKeywords: ['pop'], tagHints: ['pop', 'pop music', 'dance pop', 'electropop'] },
  { id: 'dream-pop', label: 'Dream Pop', group: 'pop', searchKeywords: ['dream pop'], tagHints: ['dream pop', 'dreampop', 'shoegaze', 'dream'] },
  { id: 'r&b', label: 'R&B', group: 'pop', searchKeywords: ['r&b'], tagHints: ['r&b', 'rnb', 'alt r&b', 'contemporary r&b'] },
  { id: 'soul', label: 'Soul', group: 'pop', searchKeywords: ['soul'], tagHints: ['soul', 'neo soul', 'soulful', 'motown'] },
  // Танцевальная
  { id: 'house', label: 'House', group: 'dance', searchKeywords: ['house'], tagHints: ['house', 'deep house', 'tech house', 'progressive house'] },
  { id: 'techno', label: 'Techno', group: 'dance', searchKeywords: ['techno'], tagHints: ['techno', 'melodic techno', 'minimal techno', 'detroit techno'] },
  { id: 'trance', label: 'Trance', group: 'dance', searchKeywords: ['trance'], tagHints: ['trance', 'psytrance', 'progressive trance', 'uplifting trance'] },
  { id: 'drum-and-bass', label: 'Drum & Bass', group: 'dance', searchKeywords: ['drum and bass'], tagHints: ['drum and bass', 'dnb', 'liquid dnb', 'jungle'] },
  // Спокойная
  { id: 'lofi', label: 'Lo-Fi', group: 'calm', searchKeywords: ['lofi hip hop'], tagHints: ['lofi', 'lo-fi', 'lofi hip hop', 'chillhop'] },
  { id: 'ambient', label: 'Ambient', group: 'calm', searchKeywords: ['ambient'], tagHints: ['ambient', 'drone', 'ambient electronic', 'soundscape'] },
  { id: 'classical', label: 'Classical', group: 'calm', searchKeywords: ['classical'], tagHints: ['classical', 'neoclassical', 'piano', 'orchestral'] },
  { id: 'folk', label: 'Folk', group: 'calm', searchKeywords: ['folk'], tagHints: ['folk', 'indie folk', 'folk music', 'singer-songwriter'] },
  // Другое
  { id: 'soundtrack', label: 'Soundtrack', group: 'other', searchKeywords: ['soundtrack'], tagHints: ['soundtrack', 'ost', 'score', 'film score'] },
  { id: 'reggaeton', label: 'Reggaeton', group: 'other', searchKeywords: ['reggaeton'], tagHints: ['reggaeton', 'latin', 'dembow', 'perreo'] },
  { id: 'jazz', label: 'Jazz', group: 'other', searchKeywords: ['jazz'], tagHints: ['jazz', 'jazz rap', 'bebop', 'cool jazz'] },
  { id: 'blues', label: 'Blues', group: 'other', searchKeywords: ['blues'], tagHints: ['blues', 'blues rock', 'electric blues'] },
  { id: 'reggae', label: 'Reggae', group: 'other', searchKeywords: ['reggae'], tagHints: ['reggae', 'dancehall', 'ska', 'dub'] },
  { id: 'acoustic', label: 'Acoustic', group: 'other', searchKeywords: ['acoustic'], tagHints: ['acoustic', 'unplugged', 'acoustic cover'] },
];

const GENRE_OPTION_BY_ID = new Map(WAVE_GENRE_OPTIONS.map((g) => [g.id, g]));

export function findWaveGenreOption(id: string): WaveGenreOption | undefined {
  return GENRE_OPTION_BY_ID.get(id);
}

/** Поиск по названию жанра для пикера: подстрока без учёта регистра по label и id. */
export function filterWaveGenreOptions(query: string): WaveGenreOption[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return WAVE_GENRE_OPTIONS;
  return WAVE_GENRE_OPTIONS.filter(
    (g) => g.label.toLowerCase().includes(q) || g.id.toLowerCase().includes(q)
  );
}

const LEGACY_GENRE_TO_NEW: Record<WaveGenreFilter, string[]> = {
  all: [],
  'wave-electronic': ['electronic', 'wave'],
  phonk: ['phonk'],
  hiphop: ['hip-hop'],
  'house-techno': ['house', 'techno'],
  dnb: ['drum-and-bass'],
  'ambient-lofi': ['ambient', 'lofi'],
};

/** Нормализация настроек волны: валидация id, дедупликация, лимиты, миграция legacy-полей. */
export function normalizeWaveSettings(raw: Partial<WaveSettings> | null | undefined): WaveSettings {
  const source = raw || {};
  const genres: string[] = [];
  const moodIds: string[] = [];
  const moodSet = new Set(WAVE_MOODS.filter((m) => m.id !== 'any').map((m) => m.id));
  if (Array.isArray(source.genres)) {
    for (const id of source.genres) {
      if (typeof id === 'string' && GENRE_OPTION_BY_ID.has(id) && !genres.includes(id)) genres.push(id);
      if (genres.length >= WAVE_MAX_GENRES) break;
    }
  }
  if (genres.length === 0 && source.genre && source.genre !== 'all') {
    for (const id of LEGACY_GENRE_TO_NEW[source.genre] || []) {
      if (GENRE_OPTION_BY_ID.has(id) && !genres.includes(id) && genres.length < WAVE_MAX_GENRES) {
        genres.push(id);
      }
    }
  }
  if (Array.isArray(source.moods)) {
    for (const id of source.moods) {
      if (typeof id === 'string' && moodSet.has(id as WaveMood) && !moodIds.includes(id)) moodIds.push(id);
      if (moodIds.length >= WAVE_MAX_MOODS) break;
    }
  }
  if (moodIds.length === 0 && source.mood && source.mood !== 'any' && moodSet.has(source.mood)) {
    moodIds.push(source.mood);
  }
  return {
    mood: 'any',
    activity: source.activity && WAVE_ACTIVITIES.some((a) => a.id === source.activity) ? source.activity : 'any',
    character: source.character && WAVE_CHARACTERS.some((c) => c.id === source.character) ? source.character : 'balanced',
    genre: 'all',
    genres,
    moods: moodIds,
  };
}

export const WAVE_ACTIVITIES: WaveOptionMeta<WaveActivity>[] = [
  { id: 'any', get label() { return t('shared.waveActivity.any'); }, searchKeywords: [], tagHints: [] },
  {
    id: 'drive',
    get label() { return t('shared.waveActivity.drive'); },
    searchKeywords: ['night drive wave', 'synthwave'],
    tagHints: ['wave', 'synthwave', 'night', 'drive', 'outrun', 'retrowave', 'cyber', 'phonk'],
  },
  {
    id: 'workout',
    get label() { return t('shared.waveActivity.workout'); },
    searchKeywords: ['workout drum and bass', 'hard electronic'],
    tagHints: ['hard', 'trap', 'bass', 'dnb', 'techno', 'workout', 'gym', 'rage', 'phonk'],
  },
  {
    id: 'focus',
    get label() { return t('shared.waveActivity.focus'); },
    searchKeywords: ['deep focus ambient', 'minimal dub techno'],
    tagHints: ['ambient', 'minimal', 'deep', 'study', 'focus', 'downtempo', 'lofi', 'lo-fi'],
  },
  {
    id: 'party',
    get label() { return t('shared.waveActivity.party'); },
    searchKeywords: ['uk garage dance', 'tech house'],
    tagHints: ['house', 'club', 'party', 'dance', 'tech', 'ukg', 'garage', 'disco'],
  },
  {
    id: 'sleep',
    get label() { return t('shared.waveActivity.sleep'); },
    searchKeywords: ['ambient sleep', 'chillout soundscape'],
    tagHints: ['ambient', 'sleep', 'drone', 'chill', 'calm', 'meditation', 'rain'],
  },
];

export const WAVE_CHARACTERS: Array<{ id: WaveCharacter; label: string; description: string }> = [
  { id: 'balanced', get label() { return t('shared.waveCharacter.balanced'); }, get description() { return t('shared.waveCharacter.balancedDescription'); }, },
  { id: 'favorite', get label() { return t('shared.waveCharacter.favorite'); }, get description() { return t('shared.waveCharacter.favoriteDescription'); }, },
  { id: 'discovery', get label() { return t('shared.waveCharacter.discovery'); }, get description() { return t('shared.waveCharacter.discoveryDescription'); }, },
  { id: 'unfamiliar', get label() { return t('shared.waveCharacter.unfamiliar'); }, get description() { return t('shared.waveCharacter.unfamiliarDescription'); }, },
];

export function createDefaultWaveSettings(): WaveSettings {
  return {
    mood: 'any',
    activity: 'any',
    character: 'balanced',
    genre: 'all',
    genres: [],
    moods: [],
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
    .replace(/[^a-z\u0430-\u044f\u04510-9]+/gi, ' ')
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
  /(?:\b(?:type\s*beats?|free\s*beats?|free\s*for\s*profit|beat\s*tape|beat\s*pack|drum\s*kit|loop\s*kit|sample\s*pack|fl\s*studio|flp\b|ableton\s*project|instrumental(?:\s+(?:beat|version|only))?|karaoke|acapella|a\s*capella|backing\s*track|melody(?:\s+loop)?|melodies|loop\s*pack|stems?\b|buy\s*\d+\s*get|lease\s*beats?|dj\s*mix|full\s*mix|live\s*set|dj\s*set|megamix|continuous\s*mix|podcast|interview|radio\s*show|episode\s*#?\d+|1\s*hour|30\s*min|mashup)\b|(?<!heart|dead|up|off|down)\bbeats?\b|(?:^|[\s([\-–.,])(?:\u0431\u0438\u0442(?:\u044b|\u043e\u043a|\u0430\u043c\u0438)?|\u043c\u0438\u043d\u0443\u0441(?:\u043e\u0432\u043a\u0430|\u043e\u043a)?|\u0438\u043d\u0441\u0442\u0440\u0443\u043c\u0435\u043d\u0442\u0430\u043b|\u043c\u0435\u043b\u043e\u0434\u0438\u044f|\u043c\u0435\u043b\u043e\u0434\u0438\u0438|\u043a\u0430\u0440\u0430\u043e\u043a\u0435|\u0430\u043a\u0430\u043f\u0435\u043b\u043b\u0430|\u043f\u043e\u0434\u043a\u0430\u0441\u0442|\u0438\u043d\u0442\u0435\u0440\u0432\u044c\u044e|\u0440\u0430\u0434\u0438\u043e\u0448\u043e\u0443|\u0441\u044d\u043c\u043f\u043b|\u043b\u0443\u043f)(?:$|[\s)\]\-–!.,]))/i;

const BEAT_TRASH_GENRE_RE =
  /^(?:beats?|instrumentals?|type\s*beat|podcast|audiobooks?|speech|spoken|sound\s*effects?|comedy|news|religion|business|storytelling)$/i;

const BEAT_TRASH_USER_RE =
  /(?:\b(?:type\s*beats?|free\s*beats?|beatmaker|beats?\s*(?:store|shop|channel))\b|\u0431\u0438\u0442\u043c\u0435\u0439\u043a\u0435\u0440)/i;

const BEAT_TAG_RE =
  /\b(?:typebeat|type\s*beat|freebeat|free\s*beat|beatmaker|drumkit|loopkit|flstudio|\u0431\u0438\u0442\u044b|\u043c\u0438\u043d\u0443\u0441)\b/i;

const SOUNDTRACK_RE =
  /(?:\b(?:soundtrack|ost|original\s*(?:motion\s*picture\s*)?score|film\s*score|game\s*music|anime\s*ost)\b|(?:^|[\s([\-–])(?:\u0441\u0430\u0443\u043d\u0434\u0442\u0440\u0435\u043a|\u043e\u0441\u0442)(?:$|[\s)\]\-–!.,]))/i;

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
  const wave = normalizeWaveSettings(settings);
  return (
    wave.moods.length > 0 ||
    wave.genres.length > 0 ||
    wave.activity !== 'any' ||
    wave.character !== 'balanced'
  );
}

/** Тексты пустого состояния волны: без фильтров — приглашение лайкнуть; с фильтрами — честное «не найдено». */
export function waveEmptyState(settings: WaveSettings): { title: string; subtitle: string } {
  if (waveHasCustomFilter(settings)) {
    return {
      title: t('shared.waveFilteredTitle'),
      subtitle: t('shared.waveFilteredSubtitle'),
    };
  }
  return {
    title: t('shared.waveEmptyTitle'),
    subtitle: t('shared.waveEmptySubtitle'),
  };
}

export function buildWaveSearchQueries(settings: WaveSettings, tasteGenres: string[] = []): string[] {
  const normalized = normalizeWaveSettings(settings);
  const queries: string[] = [];
  // Каждый выбранный жанр даёт свой поисковый запрос (до 2), плюс один по настроению.
  for (const id of normalized.genres.slice(0, 2)) {
    const opt = findWaveGenreOption(id);
    if (opt) queries.push(...opt.searchKeywords.slice(0, 1));
  }
  const moodMeta = WAVE_MOODS.find((m) => normalized.moods.includes(m.id));
  if (moodMeta) queries.push(...moodMeta.searchKeywords.slice(0, 1));
  const actMeta = findOption(WAVE_ACTIVITIES, normalized.activity);
  queries.push(...actMeta.searchKeywords.slice(0, 1));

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

  const wave = normalizeWaveSettings(settings);
  const actMeta = findOption(WAVE_ACTIVITIES, wave.activity);
  const selectedMoods = WAVE_MOODS.filter((m) => m.id !== 'any' && wave.moods.includes(m.id));
  const selectedGenres = wave.genres
    .map((id) => findWaveGenreOption(id))
    .filter((g): g is WaveGenreOption => Boolean(g));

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

    if (wave.character === 'unfamiliar' && (likedSet.has(t.id) || historySet.has(t.id))) {
      filteredDuplicatesCount++;
      continue;
    }

    if (wave.character !== 'favorite' && recentHistorySet.has(t.id)) {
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

    if (selectedMoods.length > 0) {
      let best = Number.NEGATIVE_INFINITY;
      for (const m of selectedMoods) {
        const hits = m.tagHints.filter((h) => textBlob.includes(h)).length;
        best = Math.max(best, hits > 0 ? Math.min(44, 18 + hits * 11) : -18);
      }
      score += best;
    }

    if (actMeta.id !== 'any') {
      const hits = actMeta.tagHints.filter((h) => textBlob.includes(h)).length;
      score += hits > 0 ? Math.min(36, 14 + hits * 10) : -14;
    }

    if (selectedGenres.length > 0) {
      let best = Number.NEGATIVE_INFINITY;
      for (const g of selectedGenres) {
        const hits = g.tagHints.filter((h) => textBlob.includes(h)).length;
        best = Math.max(best, hits > 0 ? Math.min(48, 28 + hits * 10) : -28);
      }
      score += best;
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
      score += wave.character === 'favorite' ? 24 : wave.character === 'unfamiliar' ? -10 : 14;
    }

    if (wave.character === 'favorite' && likedSet.has(t.id)) {
      score += 20;
    } else if (likedSet.has(t.id)) {
      score -= 8;
    }

    // Older history no longer blocks: it is a soft demotion so the pool stays large.
    if (wave.character !== 'favorite' && historySet.has(t.id)) {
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

    if (wave.character === 'discovery') {
      const ageDays = t.created_at
        ? Math.max(0, (Date.now() - new Date(t.created_at).getTime()) / 86_400_000)
        : 365;
      const fromTasteArtist = artistId !== 0 && (likedArtistSet.has(artistId) || followingSet.has(artistId));
      // Ядро «Новинок» — свежий релиз артиста по вкусу (недавний трек того, кого слушаешь).
      if (fromTasteArtist && ageDays <= 90) score += 48;
      else if (fromTasteArtist && ageDays <= 180) score += 22;
      // Фолбэк, когда новинок нет: недавно вышедшие популярные треки, похожие по вкусу.
      else if (entry.sourceReason === 'recent-fallback' && ageDays <= 180) score += 34;
      else if (!fromTasteArtist && ageDays <= 30) score += 8;
      else if (!fromTasteArtist && ageDays <= 90) score += 5;
      else score -= 12;
      if (!likedSet.has(t.id) && !historySet.has(t.id)) score += 6;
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
