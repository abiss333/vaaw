/**
 * Этап 2 (0.28.6): чистая логика группировки альбомов сайдбара —
 * группы по артисту от двух альбомов, порядок API, «Мои»/«Сохранённые»,
 * автораскрытие активного альбома, лимит строк и состояние разделов.
 */
import { describe, it, expect } from 'vitest';
import {
  buildAlbumSubsections,
  locateAlbum,
  visibleSlice,
  parseSidebarSections,
  serializeSidebarSections,
  SIDEBAR_ROW_LIMIT,
} from '../src/renderer/utils/sidebarGroups';
import type { ScPlaylist } from '../src/shared/types';

const album = (id: number, artistId: number, username = `artist${artistId}`): ScPlaylist =>
  ({
    id,
    title: `Album ${id}`,
    permalink_url: `https://example.com/a${id}`,
    artwork_url: null,
    duration: 0,
    track_count: 3,
    is_album: true,
    user: { id: artistId, username },
  }) as ScPlaylist;

describe('sidebarGroups: grouping by artist', () => {
  it('two albums of one artist become a single group node', () => {
    const subs = buildAlbumSubsections([album(1, 10), album(2, 10)], 999);
    expect(subs).toHaveLength(1);
    expect(subs[0].kind).toBe('saved');
    expect(subs[0].nodes).toHaveLength(1);
    const node = subs[0].nodes[0];
    expect(node.type).toBe('group');
    if (node.type === 'group') {
      expect(node.artistId).toBe(10);
      expect(node.artistName).toBe('artist10');
      expect(node.albums.map((a) => a.id)).toEqual([1, 2]);
    }
  });

  it('a single album stays a plain row without a group', () => {
    const subs = buildAlbumSubsections([album(1, 10)], 999);
    expect(subs[0].nodes).toEqual([{ type: 'album', playlist: expect.objectContaining({ id: 1 }) }]);
  });

  it('group stands at the position of its first album (API order preserved)', () => {
    const subs = buildAlbumSubsections([album(1, 10), album(2, 20), album(3, 10), album(4, 30)], 999);
    const nodes = subs[0].nodes;
    expect(nodes.map((n) => n.type)).toEqual(['group', 'album', 'album']);
    expect(nodes[1].type === 'album' && nodes[1].playlist.id).toBe(2);
    expect(nodes[2].type === 'album' && nodes[2].playlist.id).toBe(4);
  });
});

describe('sidebarGroups: own vs saved subsections', () => {
  it('splits mine and saved, hides the empty one', () => {
    const subs = buildAlbumSubsections([album(1, 7), album(2, 8), album(3, 8)], 7);
    expect(subs.map((s) => s.kind)).toEqual(['own', 'saved']);
    expect(subs[0].nodes).toHaveLength(1);
    expect(subs[1].nodes[0].type).toBe('group');
  });

  it('only saved subsection when the user is unknown', () => {
    const subs = buildAlbumSubsections([album(1, 7)], null);
    expect(subs).toHaveLength(1);
    expect(subs[0].kind).toBe('saved');
  });

  it('empty input yields no subsections', () => {
    expect(buildAlbumSubsections([], 7)).toEqual([]);
  });
});

describe('sidebarGroups: locateAlbum for auto-expand', () => {
  const list = [album(1, 10), album(2, 10), album(3, 20)];

  it('album inside a group reports its artist', () => {
    expect(locateAlbum(list, 999, 2)).toEqual({ subsection: 'saved', artistId: 10 });
  });

  it('single album reports no group', () => {
    expect(locateAlbum(list, 999, 3)).toEqual({ subsection: 'saved', artistId: null });
  });

  it('own album reports the own subsection', () => {
    expect(locateAlbum(list, 10, 1)?.subsection).toBe('own');
  });

  it('unknown album is not located', () => {
    expect(locateAlbum(list, 999, 404)).toBeNull();
  });
});

describe('sidebarGroups: row limit and section state', () => {
  it('visibleSlice caps rows and counts the hidden rest; expanded shows all', () => {
    const nodes = Array.from({ length: 12 }, (_, i) => i);
    const capped = visibleSlice(nodes, false);
    expect(capped.visible).toHaveLength(SIDEBAR_ROW_LIMIT);
    expect(capped.hiddenCount).toBe(12 - SIDEBAR_ROW_LIMIT);
    expect(visibleSlice(nodes, true)).toEqual({ visible: nodes, hiddenCount: 0 });
    expect(visibleSlice(nodes.slice(0, 3), false).hiddenCount).toBe(0);
  });

  it('sections default to expanded and round-trip through storage format', () => {
    expect(parseSidebarSections(null)).toEqual({ albums: true, playlists: true });
    expect(parseSidebarSections('not json')).toEqual({ albums: true, playlists: true });
    const state = { albums: false, playlists: true };
    expect(parseSidebarSections(serializeSidebarSections(state))).toEqual(state);
    expect(parseSidebarSections('{"albums":false}')).toEqual({ albums: false, playlists: true });
  });
});
