import { it, expect } from 'vitest';
import { dedupeAndRankWaveTracks } from '../src/shared/wave';
import type { ScTrack } from '../src/shared/types';

const makeTrack = (
  id: number,
  title: string,
  artistId: number,
  artistName: string,
  overrides: Partial<ScTrack> = {}
): ScTrack => ({
  id,
  urn: `soundcloud:tracks:${id}`,
  title,
  permalink_url: `https://soundcloud.com/${artistName}/${id}`,
  artwork_url: null,
  duration: 185000,
  genre: 'Phonk',
  tag_list: 'dark phonk night',
  policy: 'ALLOW',
  user: { id: artistId, username: artistName },
  playback_count: 250_000,
  media: { transcodings: [] },
  ...overrides,
} as ScTrack);

const baseSettings = { mood: 'any' as const, activity: 'any' as const, character: 'balanced' as const, genre: 'all' as const, genres: [] as string[], moods: [] as string[] };
const candidate = (id: number, title: string, artistId: number, artistName: string, overrides: Partial<ScTrack> = {}) => ({
  track: makeTrack(id, title, artistId, artistName, overrides),
  sourceReason: '',
});
const ids = (res: ReturnType<typeof dedupeAndRankWaveTracks>) => res.tracks.map((item) => item.track.id);

it('session skips down-vote the artist instead of merely excluding one track', () => {
  const candidates = [candidate(1, 'Skipped Song', 7, 'SkipArtist'), candidate(2, 'Sibling Track', 7, 'SkipArtist'), candidate(3, 'Fresh Pick', 8, 'OtherArtist')];
  const boosted = dedupeAndRankWaveTracks(candidates, { settings: baseSettings, skippedArtistIds: [7, 7] }, () => 0.5);
  expect(ids(boosted)[0]).toBe(3);
  expect(ids(boosted)).toContain(1);
  expect(ids(boosted)).toContain(2);
});

it('disliked artist and tag hints penalize sibling tracks', () => {
  const candidates = [
    candidate(4, 'Sibling Of Blocked', 9, 'BlockedArtist'),
    candidate(5, 'Bright Happy Tune', 10, 'NiceArtist', { genre: 'Disco', tag_list: 'happy disco summer' }),
  ];
  const res = dedupeAndRankWaveTracks(candidates, { settings: baseSettings, dislikedArtistIds: [9], dislikedTags: ['phonk'] }, () => 0.5);
  expect(ids(res)[0]).toBe(5);
});

it('recent history is excluded while older history only demotes', () => {
  const candidates = [
    candidate(6, 'Heard Yesterday', 11, 'A1'),
    candidate(7, 'Heard Last Month', 12, 'A2'),
  ];
  const res = dedupeAndRankWaveTracks(
    candidates,
    { settings: baseSettings, historyTrackIds: [6, 7], recentHistoryTrackIds: [6] },
    () => 0.5
  );
  expect(ids(res)).not.toContain(6);
  expect(ids(res)).toContain(7);
});

it('reserves exploration slots for unheard artists when the pool overflows', () => {
  // Force the pool over the limit with 12 head tracks by liked artists and 8 tail tracks by fresh artists.
  const liked = Array.from({ length: 12 }, (_, i) => candidate(100 + i, `Head ${i}`, 1, 'LikedArtist', { genre: 'Phonk' }));
  const fresh = Array.from({ length: 8 }, (_, i) => candidate(200 + i, `Fresh ${i}`, 900 + i, `NewArtist${i}`, { genre: ['Disco', 'House', 'Ambient', 'Dub', 'Jazz', 'Folk', 'Techno', 'Pop'][i] }));
  const res = dedupeAndRankWaveTracks([...liked, ...fresh], { settings: baseSettings, likedArtistIds: [1], limit: 10 }, () => 0.99);
  expect(res.tracks.length).toBe(10);
  const freshIds = res.tracks.map((item) => item.track.id).filter((id) => id >= 200);
  expect(freshIds.length).toBeGreaterThanOrEqual(1);
});

it('spreads genres inside a sliding window', () => {
  const genres = ['Phonk', 'Phonk', 'Phonk', 'Disco', 'Disco', 'House'];
  const candidates = genres.map((genre, i) =>
    candidate(300 + i, `Track ${i}`, 500 + i, `Artist${i}`, { genre, tag_list: `tag${genre.toLowerCase()}` })
  );
  const res = dedupeAndRankWaveTracks(candidates, { settings: baseSettings, limit: 6 }, () => 0.5);
  const keys = res.tracks.map((item) => (item.track.genre || '').toLowerCase());
  // No 3 same-genre tracks inside any window of 5.
  for (let i = 0; i < keys.length; i++) {
    const window = keys.slice(i, i + 5);
    for (const genre of new Set(window)) {
      expect(window.filter((g) => g === genre).length).toBeLessThanOrEqual(2);
    }
  }
});

it('discovery: fresh release from a taste artist outranks older tracks', () => {
  const now = Date.now();
  const fresh = new Date(now - 12 * 86_400_000).toISOString();
  const stale = new Date(now - 800 * 86_400_000).toISOString();
  const discoverySettings = { ...baseSettings, character: 'discovery' as const };
  const candidates = [
    { ...candidate(11, 'Old Station Track', 3, 'StationArtist', { created_at: stale, playback_count: 5_000_000 }), sourceKind: 'station' as const, coOccurrenceCount: 3 },
    candidate(12, 'Old Hit By Liked Artist', 42, 'LikedArtist', { created_at: stale, playback_count: 8_000_000 }),
    candidate(13, 'Fresh Release By Liked Artist', 42, 'LikedArtist', { created_at: fresh, playback_count: 1_000 }),
  ];
  const res = dedupeAndRankWaveTracks(candidates, { settings: discoverySettings, likedArtistIds: [42] }, () => 0.5);
  expect(ids(res)[0]).toBe(13);
});

it('discovery: recent popular fallback outranks stale digressions when there are no new releases', () => {
  const now = Date.now();
  const fresh = new Date(now - 20 * 86_400_000).toISOString();
  const stale = new Date(now - 900 * 86_400_000).toISOString();
  const discoverySettings = { ...baseSettings, character: 'discovery' as const };
  const candidates = [
    { track: makeTrack(21, 'Stale Station Track', 3, 'StationArtist', { created_at: stale, playback_count: 4_000_000 }), sourceKind: 'station' as const, sourceReason: '' },
    { track: makeTrack(22, 'Recent Popular Match', 77, 'UnknownArtist', { created_at: fresh, playback_count: 2_500_000 }), sourceKind: 'search' as const, sourceReason: 'recent-fallback' },
  ];
  const res = dedupeAndRankWaveTracks(candidates, { settings: discoverySettings, tasteGenres: ['Phonk'] }, () => 0.5);
  expect(ids(res)[0]).toBe(22);
});

it('discovery: a fresh taste-artist release still beats the recent-popular fallback', () => {
  const now = Date.now();
  const fresh = new Date(now - 60 * 86_400_000).toISOString();
  const veryFresh = new Date(now - 10 * 86_400_000).toISOString();
  const discoverySettings = { ...baseSettings, character: 'discovery' as const };
  const candidates = [
    { track: makeTrack(31, 'Fallback Banger', 77, 'UnknownArtist', { created_at: veryFresh, playback_count: 9_000_000 }), sourceKind: 'search' as const, sourceReason: 'recent-fallback' },
    candidate(32, 'Taste Artist New Single', 42, 'LikedArtist', { created_at: fresh, playback_count: 800 }),
  ];
  const res = dedupeAndRankWaveTracks(candidates, { settings: discoverySettings, likedArtistIds: [42] }, () => 0.5);
  expect(ids(res)[0]).toBe(32);
});
