import { describe, expect, it } from 'vitest';
import { dedupeFeedReposts } from '../src/shared/feed';
import type { ScStreamItem, ScTrack } from '../src/shared/types';

const track = (id: number, title = `Track ${id}`): ScTrack => ({
  id,
  urn: `soundcloud:tracks:${id}`,
  title,
  permalink_url: `https://soundcloud.com/a/${id}`,
  artwork_url: null,
  duration: 180000,
  policy: 'ALLOW',
  user: { id: 1000 + id, username: `Artist ${id}` },
  media: { transcodings: [] },
});

const original = (id: number): ScStreamItem => ({
  type: 'track',
  created_at: `2026-12-0${Math.min(9, id)}T10:00:00Z`,
  uuid: `orig-${id}`,
  track: track(id),
});

const repost = (id: number, reposter: string, createdAt: string): ScStreamItem => ({
  type: 'track-repost',
  created_at: createdAt,
  uuid: `repost-${id}-${reposter}-${createdAt}`,
  user: { id: reposter.length * 7919, username: reposter },
  track: track(id),
});

describe('dedupeFeedReposts', () => {
  it('keeps original posts without a badge', () => {
    const rows = dedupeFeedReposts([original(1)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].badgeText).toBeUndefined();
  });

  it('folds an original post and a repost of the same track into one row', () => {
    const rows = dedupeFeedReposts([repost(7, 'kritastic', '2026-12-05T10:00:00Z'), original(7)]);
    expect(rows).toHaveLength(1);
    expect(rows[0].track.id).toBe(7);
    expect(rows[0].badgeText).toBe('Репост · kritastic');
  });

  it('aggregates multiple reposters, showing at most two names and +N', () => {
    const rows = dedupeFeedReposts([
      repost(9, 'alpha', '2026-12-05T10:00:00Z'),
      repost(9, 'beta', '2026-12-05T09:00:00Z'),
      repost(9, 'gamma', '2026-12-05T08:00:00Z'),
      repost(9, 'alpha', '2026-12-05T07:00:00Z'),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].badgeText).toBe('Репост · alpha, beta +1');
  });

  it('keeps the order of first appearance and folds duplicates across pages', () => {
    const page1 = [original(1), repost(2, 'alpha', '2026-12-05T10:00:00Z')];
    const page2 = [repost(1, 'beta', '2026-12-04T10:00:00Z'), repost(3, 'gamma', '2026-12-04T09:00:00Z')];
    const rows = dedupeFeedReposts([...page1, ...page2]);
    expect(rows.map((r) => r.track.id)).toEqual([1, 2, 3]);
    expect(rows[0].badgeText).toBe('Репост · beta');
  });

  it('ignores items without a track (playlists, malformed rows)', () => {
    const rows = dedupeFeedReposts([
      { type: 'playlist-repost', created_at: '2026-12-05T10:00:00Z', uuid: 'p1' },
      { type: 'track', created_at: '2026-12-05T10:00:00Z', uuid: 'broken' } as unknown as ScStreamItem,
      original(5),
    ]);
    expect(rows.map((r) => r.track.id)).toEqual([5]);
  });

  it('does not merge different tracks that look alike', () => {
    const rows = dedupeFeedReposts([original(1), repost(2, 'alpha', '2026-12-05T10:00:00Z')]);
    expect(rows).toHaveLength(2);
  });
});
