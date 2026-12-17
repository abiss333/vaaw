import { describe, expect, it } from 'vitest';
import {
  WAVE_GENRE_GROUPS,
  WAVE_GENRE_OPTIONS,
  WAVE_MAX_GENRES,
  WAVE_MAX_MOODS,
  WAVE_MOODS,
  buildWaveSearchQueries,
  createDefaultWaveSettings,
  dedupeAndRankWaveTracks,
  filterWaveGenreOptions,
  findWaveGenreOption,
  normalizeWaveSettings,
  waveHasCustomFilter,
  type WaveSettings,
} from '../src/shared/wave';
import type { ScTrack } from '../src/shared/types';

describe('WAVE_GENRE_OPTIONS catalogue', () => {
  it('has unique ids, known groups and non-empty search metadata', () => {
    const ids = WAVE_GENRE_OPTIONS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    const groupIds = new Set(WAVE_GENRE_GROUPS.map((g) => g.id));
    for (const g of WAVE_GENRE_OPTIONS) {
      expect(groupIds.has(g.group)).toBe(true);
      expect(g.searchKeywords.length).toBeGreaterThan(0);
      expect(g.tagHints.length).toBeGreaterThan(0);
      expect(g.label.length).toBeGreaterThan(0);
    }
    expect(WAVE_GENRE_OPTIONS.length).toBeGreaterThanOrEqual(30);
  });

  it('filterWaveGenreOptions finds by label substring case-insensitively and by id', () => {
    expect(filterWaveGenreOptions('').length).toBe(WAVE_GENRE_OPTIONS.length);
    expect(filterWaveGenreOptions('PHONK').map((g) => g.id)).toContain('phonk');
    expect(filterWaveGenreOptions('synth').map((g) => g.id)).toEqual(
      expect.arrayContaining(['synthwave'])
    );
    expect(filterWaveGenreOptions('zzz-no-sådan-genre')).toHaveLength(0);
  });

  it('findWaveGenreOption resolves every catalogue id', () => {
    for (const g of WAVE_GENRE_OPTIONS) {
      expect(findWaveGenreOption(g.id)?.id).toBe(g.id);
    }
    expect(findWaveGenreOption('nope')).toBeUndefined();
  });
});

describe('normalizeWaveSettings', () => {
  it('keeps defaults for empty input', () => {
    expect(normalizeWaveSettings(undefined)).toEqual(createDefaultWaveSettings());
    expect(normalizeWaveSettings(null)).toEqual(createDefaultWaveSettings());
    expect(normalizeWaveSettings({})).toEqual(createDefaultWaveSettings());
  });

  it('drops invalid ids, dedupes and caps at WAVE_MAX_GENRES/WAVE_MAX_MOODS', () => {
    const raw: Partial<WaveSettings> = {
      genres: ['phonk', 'bogus', 'phonk', 'trap', 'drill', 'house', 'jazz', 'techno', 'rock'],
      moods: ['calm', 'nope', 'calm', 'sad', 'dark', 'happy', 'energetic'],
    };
    const out = normalizeWaveSettings(raw);
    expect(out.genres).toHaveLength(WAVE_MAX_GENRES);
    expect(new Set(out.genres).size).toBe(out.genres.length);
    expect(out.genres).not.toContain('bogus');
    expect(out.moods).toHaveLength(WAVE_MAX_MOODS);
    expect(out.moods).not.toContain('nope');
  });

  it('migrates legacy genre → genres and legacy mood → moods', () => {
    expect(normalizeWaveSettings({ genre: 'phonk' }).genres).toEqual(['phonk']);
    expect(normalizeWaveSettings({ genre: 'wave-electronic' }).genres).toEqual(['electronic', 'wave']);
    expect(normalizeWaveSettings({ genre: 'ambient-lofi' }).genres).toEqual(['ambient', 'lofi']);
    expect(normalizeWaveSettings({ genre: 'dnb' }).genres).toEqual(['drum-and-bass']);
    expect(normalizeWaveSettings({ mood: 'dark' }).moods).toEqual(['dark']);
    expect(normalizeWaveSettings({ mood: 'any', genre: 'all' })).toEqual(createDefaultWaveSettings());
  });

  it('prefers explicit genres/moods over legacy fields', () => {
    const out = normalizeWaveSettings({ genre: 'phonk', genres: ['jazz'], mood: 'dark', moods: ['calm'] });
    expect(out.genres).toEqual(['jazz']);
    expect(out.moods).toEqual(['calm']);
  });

  it('sanitizes activity and character, canonicalizes legacy single fields', () => {
    const out = normalizeWaveSettings({ activity: 'bogus' as never, character: 'weird' as never });
    expect(out.activity).toBe('any');
    expect(out.character).toBe('balanced');
    expect(out.mood).toBe('any');
    expect(out.genre).toBe('all');
    expect(normalizeWaveSettings({ activity: 'focus', character: 'discovery' }).activity).toBe('focus');
  });
});

describe('multi-genre wave tuning', () => {
  const plain: WaveSettings = { ...createDefaultWaveSettings() };

  it('waveHasCustomFilter respects genres and moods arrays', () => {
    expect(waveHasCustomFilter(plain)).toBe(false);
    expect(waveHasCustomFilter({ ...plain, genres: ['phonk'] })).toBe(true);
    expect(waveHasCustomFilter({ ...plain, moods: ['sad'] })).toBe(true);
    expect(waveHasCustomFilter({ ...plain, activity: 'drive' })).toBe(true);
  });

  it('buildWaveSearchQueries queries taste genres when nothing is selected and selected genres otherwise', () => {
    expect(buildWaveSearchQueries(plain, ['synthwave', 'jazz'])).toContain('synthwave');
    const tuned = buildWaveSearchQueries({ ...plain, genres: ['jazz', 'phonk'], moods: ['sad'] });
    expect(tuned).toContain('jazz');
    expect(tuned).toContain('phonk');
    expect(tuned.length).toBeLessThanOrEqual(3);
  });

  const makeTrack = (id: number, genre: string, tagList: string): ScTrack => ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title: `Track ${id}`,
    permalink_url: `https://soundcloud.com/artist/${id}`,
    artwork_url: null,
    duration: 185000,
    genre,
    tag_list: tagList,
    policy: 'ALLOW',
    user: { id: 100 + id, username: `Artist ${id}` },
    media: { transcodings: [] },
  });

  it('scoring boosts tracks matching ANY of the selected genres', () => {
    const jazz = makeTrack(1, 'Jazz', 'jazz bebop cool');
    const phonk = makeTrack(2, 'Phonk', 'phonk drift memphis');
    const disco = makeTrack(3, 'Disco', 'disco funk groove summer');
    const res = dedupeAndRankWaveTracks(
      [
        { track: disco, sourceReason: '' },
        { track: jazz, sourceReason: '' },
        { track: phonk, sourceReason: '' },
      ],
      { settings: { ...plain, genres: ['jazz', 'phonk'] }, limit: 2 },
      () => 0
    );
    const ids = res.tracks.map((w) => w.track.id);
    expect(ids).toEqual(expect.arrayContaining([1, 2]));
    expect(ids).not.toContain(3);
  });

  it('legacy single-genre settings passed to the ranker are migrated on the fly', () => {
    const phonk = makeTrack(1, 'Phonk', 'phonk drift');
    const disco = makeTrack(2, 'Disco', 'disco funk');
    const legacy = {
      mood: 'any',
      activity: 'any',
      character: 'balanced',
      genre: 'phonk',
      genres: [],
      moods: [],
    } as WaveSettings;
    const res = dedupeAndRankWaveTracks(
      [
        { track: disco, sourceReason: '' },
        { track: phonk, sourceReason: '' },
      ],
      { settings: legacy, limit: 1 },
      () => 0
    );
    // Пустой genres[] при наличии legacy genre: 'phonk' мигрирует из legacy-поля.
    expect(res.tracks[0].track.id).toBe(1);
  });

  it('WAVE_MOODS excludes the «any» sentinel from mood scoring candidates', () => {
    const moodIds = WAVE_MOODS.filter((m) => m.id !== 'any').map((m) => m.id);
    expect(moodIds).not.toContain('any');
    expect(moodIds.length).toBeGreaterThanOrEqual(6);
  });
});
