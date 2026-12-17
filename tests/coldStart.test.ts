import { describe, expect, it } from 'vitest';
import {
  COLD_START_INTEREST_MAX,
  COLD_START_INTEREST_MIN,
  COLD_START_INTERESTS,
  interestQueryStrings,
  isValidColdStartInterest,
  resolveColdStartFallback,
} from '../src/shared/coldStart';
import {
  buildWaveSearchQueries,
  waveEmptyState,
  waveHasCustomFilter,
  type WaveSettings,
} from '../src/shared/wave';

const plainSettings: WaveSettings = {
  mood: 'any',
  activity: 'any',
  character: 'balanced',
  genre: 'all',
  genres: [],
  moods: [],
};
const filteredSettings: WaveSettings = { ...plainSettings, genres: ['electronic'] };
const moodFilteredSettings: WaveSettings = { ...plainSettings, moods: ['calm'] };

describe('cold start interests catalogue', () => {
  it('has at least 12 interests across genres and moods', () => {
    expect(COLD_START_INTERESTS.length).toBeGreaterThanOrEqual(12);
    expect(COLD_START_INTERESTS.some((i) => i.kind === 'genre')).toBe(true);
    expect(COLD_START_INTERESTS.some((i) => i.kind === 'mood')).toBe(true);
  });

  it('maps valid ids to search queries and drops unknown ids', () => {
    const queries = interestQueryStrings(['phonk', 'nope-not-an-interest', 'calm']);
    expect(queries).toContain('phonk');
    expect(queries).toContain('ambient chill');
    expect(queries).toHaveLength(2);
    expect(isValidColdStartInterest('techno')).toBe(true);
    expect(isValidColdStartInterest('bogus')).toBe(false);
  });

  it('selection bounds are 3..10', () => {
    expect(COLD_START_INTEREST_MIN).toBe(3);
    expect(COLD_START_INTEREST_MAX).toBe(10);
  });
});

describe('resolveColdStartFallback — the four cold-start paths', () => {
  it('path 1: no likes/history but interests chosen → interests feed the fallback search', () => {
    const result = resolveColdStartFallback([], ['phonk', 'techno', 'jazz']);
    expect(result.useCharts).toBe(false);
    expect(result.interestQueries).toEqual(['phonk', 'techno', 'jazz']);
    const queries = buildWaveSearchQueries(plainSettings, result.interestQueries);
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.join(' ')).toMatch(/phonk|techno|jazz/);
  });

  it('path 2: no likes/history and interests skipped → popular SoundCloud charts', () => {
    const result = resolveColdStartFallback([], []);
    expect(result.interestQueries).toEqual([]);
    expect(result.useCharts).toBe(true);
  });

  it('path 3: enough seeds → interests stop being used', () => {
    const result = resolveColdStartFallback([123, 456, 789], ['phonk', 'techno', 'jazz']);
    expect(result.interestQueries).toEqual([]);
    expect(result.useCharts).toBe(false);
  });

  it('treats undefined seeds like an empty cold start', () => {
    expect(resolveColdStartFallback(undefined, undefined).useCharts).toBe(true);
  });
});

describe('waveEmptyState (empty «Моя волна»)', () => {
  it('path 4a: no filters selected → invitation to like', () => {
    const state = waveEmptyState(plainSettings);
    expect(state.title).toBe('Лайкните несколько треков, и волна подстроится под вас');
    expect(waveHasCustomFilter(plainSettings)).toBe(false);
  });

  it('path 4b: filters selected → honest «нет треков под выбранные фильтры»', () => {
    const state = waveEmptyState(filteredSettings);
    expect(state.title).toBe('Нет треков под выбранные фильтры');
    expect(waveHasCustomFilter(filteredSettings)).toBe(true);
  });

  it('character counts as an active filter', () => {
    expect(waveHasCustomFilter({ ...plainSettings, character: 'unfamiliar' as never })).toBe(true);
  });

  it('a mood selection counts as an active filter', () => {
    expect(waveHasCustomFilter(moodFilteredSettings)).toBe(true);
  });
});
