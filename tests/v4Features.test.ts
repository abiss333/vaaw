import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getSurfaceTheme,
  hexToRgba,
  mixWithWhite,
  normalizeHexColor,
  normalizeUiCustomization,
  QUICK_THEME_BUNDLES,
} from '../src/shared/customization';
import {
  buildBilingualSearchQueries,
  matchesBilingualQuery,
  stripSearchHashtags,
  transliterateLatToRu,
  transliterateRuToLat,
} from '../src/shared/translit';
import {
  analyzeTrackDescription,
  cleanTrackQueryForLyrics,
  parseLrcLyrics,
} from '../src/shared/lyrics';
import { buildFallbackPalette } from '../src/renderer/utils/color';
import { normalizeTimestampMs } from '../src/renderer/utils/format';
import {
  classifyWaveTrack,
  dedupeAndRankWaveTracks,
  dedupeTrackList,
  enforceArtistSpacing,
} from '../src/shared/wave';
import * as httpClient from '../src/main/network/httpClient';
import { rewriteM3u8Playlist } from '../src/main/network/mediaRelay';
import {
  computeFollowSignature,
  scoreMirrorCandidate,
  selectPreferredTranscoding,
  type SessionFetchFn,
  SoundCloudApi,
} from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';
import type { ScTrack } from '../src/shared/types';
import {
  createNavHistory,
  pickShuffleIndex,
  pushNavHistory,
  stepNavHistory,
} from '../src/renderer/utils/playbackHistory';

describe('Driftune v4 features', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  it('picks non-repeating shuffle indices across the queue', () => {
    const played = new Set<number>([0]);
    const picked: number[] = [];
    let current = 0;

    for (let i = 0; i < 4; i++) {
      const next = pickShuffleIndex(5, current, played, () => 0);
      expect(next).not.toBe(current);
      expect(played.has(next)).toBe(false);
      played.add(next);
      picked.push(next);
      current = next;
    }

    expect(picked).toEqual([1, 2, 3, 4]);
    // Once all 5 are played, pool resets while still avoiding immediate repeat
    const nextCycle = pickShuffleIndex(5, current, played, () => 0);
    expect(nextCycle).not.toBe(current);
  });

  it('tracks back and forward navigation history cleanly', () => {
    type Nav = { type: string; id?: number };
    const eq = (a: Nav, b: Nav) => a.type === b.type && a.id === b.id;

    let hist = createNavHistory<Nav>({ type: 'feed' });
    hist = pushNavHistory(hist, { type: 'feed' }, eq);
    expect(hist.entries).toHaveLength(1);

    hist = pushNavHistory(hist, { type: 'profile', id: 501 }, eq);
    hist = pushNavHistory(hist, { type: 'likes' }, eq);
    expect(hist.index).toBe(2);

    const back1 = stepNavHistory(hist, 'back');
    expect(back1.target).toEqual({ type: 'profile', id: 501 });
    hist = back1.state;

    const fwd1 = stepNavHistory(hist, 'forward');
    expect(fwd1.target).toEqual({ type: 'likes' });

    const backToProfile = stepNavHistory(fwd1.state, 'back').state;
    const branched = pushNavHistory(backToProfile, { type: 'settings' }, eq);
    expect(branched.entries).toEqual([
      { type: 'feed' },
      { type: 'profile', id: 501 },
      { type: 'settings' },
    ]);
    expect(stepNavHistory(branched, 'forward').target).toBeNull();
  });

  it('computes SoundCloud follow signature deterministically in 1:<hex> format', () => {
    const sig = computeFollowSignature(
      123456,
      841130821,
      'zQBXL76oebJv6L1OhUMMtNEmdG6Th0wF',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0'
    );
    expect(sig).toMatch(/^1:[0-9a-f]+$/);
    expect(sig).toBe(
      computeFollowSignature(
        123456,
        841130821,
        'zQBXL76oebJv6L1OhUMMtNEmdG6Th0wF',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0'
      )
    );
  });

  it('recovers from 404 on likeTrack via sessionFetch or v1 fallback and clamps followers limit', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    const sessionFetch = vi.fn<SessionFetchFn>(async () => ({ status: 204, body: '' }));
    const onUserRefreshed = vi.fn();

    const httpSpy = vi
      .spyOn(httpClient, 'httpRequest')
      .mockResolvedValue({
        status: 404,
        headers: {},
        body: '{}',
        json: <T>() => ({} as T),
      });

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-token-1',
      () => sessionFetch,
      onUserRefreshed
    );

    await expect(api.likeTrack(841130821, 2446863069)).resolves.toBeUndefined();
    expect(httpSpy).toHaveBeenCalledTimes(1);
    expect(sessionFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = sessionFetch.mock.calls[0];
    expect(calledUrl).toContain('https://api-v2.soundcloud.com/users/841130821/track_likes/2446863069');
    expect(calledUrl).toContain('app_version=1795781941');
    expect(calledUrl).toContain('app_locale=en');
    expect(calledInit.method).toBe('PUT');

    httpSpy.mockRestore();

    const reqSpy = vi
      .spyOn(api as unknown as { request: (...args: unknown[]) => Promise<unknown> }, 'request')
      .mockResolvedValueOnce({
        collection: [{ id: 10, username: 'f1' }],
        next_href: 'https://api-v2.soundcloud.com/users/99/followers?cursor=abc',
      });

    const followers = await api.getUserFollowers(99, null, 200);
    expect(followers.items).toHaveLength(1);
    expect(reqSpy.mock.calls[0][0]).toContain('/users/99/followers?limit=100');

    reqSpy.mockResolvedValueOnce({
      collection: [{ id: 11, username: 'f2' }],
      next_href: null,
    });
    await api.getUserFollowers(99, null, 10);
    expect(reqSpy.mock.calls[1][0]).toContain('/users/99/followers?limit=50');
  });

  it('clamps followings limit and validates the followings cursor strictly', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-token-1',
      () => undefined
    );

    const reqSpy = vi
      .spyOn(api as unknown as { request: (...args: unknown[]) => Promise<unknown> }, 'request')
      .mockResolvedValueOnce({
        collection: [{ id: 20, username: 'x1' }],
        next_href: 'https://api-v2.soundcloud.com/users/99/followings?cursor=next',
      });

    const followings = await api.getUserFollowings(99, null, 200);
    expect(followings.items).toHaveLength(1);
    expect(reqSpy.mock.calls[0][0]).toContain('/users/99/followings?limit=100');

    reqSpy.mockResolvedValueOnce({
      collection: [{ id: 21, username: 'x2' }],
      next_href: null,
    });
    await api.getUserFollowings(99, 'https://api-v2.soundcloud.com/users/99/followings?cursor=next', 10);
    expect(reqSpy.mock.calls[1][0]).toBe('https://api-v2.soundcloud.com/users/99/followings?cursor=next');

    reqSpy.mockClear();
    await expect(api.getUserFollowings(99, 'https://evil.example.com/users/99/followings')).rejects.toThrow();
    await expect(api.getUserFollowings(99, 'https://api-v2.soundcloud.com/users/99/followers?cursor=abc')).rejects.toThrow();
    await expect(api.getUserFollowings(99, 'not a url')).rejects.toThrow();
    expect(reqSpy).not.toHaveBeenCalled();
  });

  it('upgrades DataDome 403 GET requests to sessionFetch and aborts immediately on user-cancelled captcha', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    const httpSpy = vi.spyOn(httpClient, 'httpRequest').mockResolvedValue({
      status: 403,
      headers: {},
      body: '{"url":"https://geo.captcha-delivery.com/captcha/?initialCid=abc"}',
      json: <T>() => ({} as T),
    });

    const sessionFetch = vi.fn<SessionFetchFn>(async () => ({
      status: 200,
      body: JSON.stringify({ id: 901, username: 'verified-user', followers_count: 3, followings_count: 2 }),
    }));

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-token-1',
      () => sessionFetch
    );

    const me = await api.getMe();
    expect(me.id).toBe(901);
    expect(httpSpy).toHaveBeenCalledTimes(1);
    expect(sessionFetch).toHaveBeenCalledTimes(1);

    const cancelErr = Object.assign(new Error('Cancelled by user'), { captchaCancelled: true });
    sessionFetch.mockRejectedValueOnce(cancelErr);

    await expect(api.likeTrack(901, 555)).rejects.toThrow('Cancelled by user');
    // Should not hammer /me or 5 fallback endpoints after user closed verification modal
    expect(sessionFetch).toHaveBeenCalledTimes(2);
  });

  it('recovers likeTrack via /me or v1 fallback when primary userId fails and sessionFetch is unavailable', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    const httpSpy = vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr, opts) => {
      const url = new URL(urlStr);
      if (url.pathname === '/me') {
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ id: 777, username: 'me', followers_count: 1, followings_count: 1 }),
          json: <T>() => ({ id: 777, username: 'me' } as T),
        };
      }
      if (url.pathname === '/users/777/track_likes/2446863069' && opts?.method === 'PUT') {
        return { status: 204, headers: {}, body: '', json: <T>() => ({} as T) };
      }
      return { status: 404, headers: {}, body: '{}', json: <T>() => ({} as T) };
    });

    const onUserRefreshed = vi.fn();
    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-token-1',
      undefined,
      onUserRefreshed
    );

    await expect(api.likeTrack(111, 2446863069)).resolves.toBeUndefined();
    expect(onUserRefreshed).toHaveBeenCalledWith(expect.objectContaining({ id: 777 }));
    expect(httpSpy).toHaveBeenCalled();
  });

  it('keeps recordPlayHistory off sessionFetch so playback never triggers DataDome bridge windows', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    const sessionFetch = vi.fn<SessionFetchFn>(async () => ({ status: 204, body: '' }));
    const httpSpy = vi.spyOn(httpClient, 'httpRequest').mockResolvedValue({
      status: 201,
      headers: {},
      body: '{}',
      json: <T>() => ({} as T),
    });

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-token-1',
      () => sessionFetch
    );

    await api.recordPlayHistory({
      id: 42,
      urn: 'soundcloud:tracks:42',
      title: 'Test Track',
      duration: 180000,
      artwork_url: null,
      permalink_url: 'https://soundcloud.com/a/b',
      user: { id: 1, username: 'Artist' },
    });

    expect(sessionFetch).not.toHaveBeenCalled();
    expect(httpSpy).toHaveBeenCalledTimes(1);
  });

  it('normalizes UI customization presets, invalid colors, density, mixWithWhite, and RGBA conversion', () => {
    expect(normalizeHexColor('#8B5CF6')).toBe('#8b5cf6');
    expect(normalizeHexColor('invalid-color', '#ff5500')).toBe('#ff5500');
    expect(hexToRgba('#06b6d4', 0.2)).toBe('rgba(6, 182, 212, 0.2)');
    expect(mixWithWhite('#000000', 0.5)).toBe('#808080');
    expect(mixWithWhite('#ff5500', 0)).toBe('#ff5500');

    const ui = normalizeUiCustomization({
      accentColor: 'bad',
      density: 'compact',
      cardBorderLevel: 'bright',
      floatingSidebar: true,
    });
    expect(ui.accentColor).toBe('#ff5500');
    expect(ui.density).toBe('compact');
    expect(ui.cardBorderLevel).toBe('bright');
    expect(ui.floatingSidebar).toBe(true);
    expect(ui.adaptiveGlow).toBe(true);
  });

  it('supports SoundCloud Messenger endpoints and filtered /activities notifications', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    const sessionFetch = vi.fn<SessionFetchFn>(async (urlStr, init) => {
      const url = new URL(urlStr);
      if (init.method === 'POST' && url.pathname === '/users/100/conversations/200') {
        const body = JSON.parse(init.body || '{}');
        return {
          status: 200,
          body: JSON.stringify({
            id: '100:200',
            read: true,
            users: [
              { id: 100, username: 'Me' },
              { id: 200, username: 'ArtistTwo' },
            ],
            last_message: {
              id: 'msg-new',
              conversation_id: '100:200',
              content: body.contents,
              sent_at: '2026-11-30T10:00:00Z',
            },
          }),
        };
      }
      if (init.method === 'PUT' && url.pathname === '/users/100/conversations/200') {
        return { status: 204, body: '' };
      }
      return { status: 404, body: '{}' };
    });

    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      const url = new URL(urlStr);
      if (url.pathname === '/users/100/conversations') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: '100:200',
                  read: false,
                  users: [
                    { id: 100, username: 'Me' },
                    { id: 200, username: 'ArtistTwo' },
                  ],
                  last_message: {
                    conversation_id: '100:200',
                    content: 'Hey there',
                    sent_at: '2026-11-30T09:00:00Z',
                  },
                },
              ],
              next_href: null,
            }) as T,
        };
      }
      if (url.pathname === '/users/100/conversations/unread') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ collection: [{ id: '100:200' }] }) as T,
        };
      }
      if (url.pathname === '/users/100/conversations/200/messages') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: 'm2',
                  conversation_id: '100:200',
                  content: 'Second',
                  sent_at: '2026-11-30T09:05:00Z',
                },
                {
                  id: 'm1',
                  conversation_id: '100:200',
                  content: 'First',
                  sent_at: '2026-11-30T09:00:00Z',
                },
              ],
              next_href: null,
            }) as T,
        };
      }
      if (url.pathname === '/activities/comments') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  uuid: 'act-1',
                  type: 'comment',
                  created_at: '2026-11-30T08:00:00Z',
                  origin: {
                    kind: 'comment',
                    body: 'Nice synth!',
                    user: { id: 200, username: 'ArtistTwo' },
                    track: {
                      id: 77,
                      urn: 'soundcloud:tracks:77',
                      title: 'Demo',
                      duration: 120000,
                      artwork_url: null,
                      permalink_url: 'https://soundcloud.com/a/demo',
                      user: { id: 100, username: 'Me' },
                    },
                  },
                },
              ],
              next_href: null,
            }) as T,
        };
      }
      return { status: 404, headers: {}, body: '{}', json: <T>() => ({}) as T };
    });

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'tok',
      () => sessionFetch
    );

    const convs = await api.getConversations(100);
    expect(convs.items).toHaveLength(1);
    expect(convs.items[0].otherUser?.id).toBe(200);
    expect(convs.items[0].read).toBe(false);

    expect(await api.getUnreadConversationsCount(100)).toBe(1);

    const msgs = await api.getConversationMessages(100, 200);
    expect(msgs.items.map((m) => m.content)).toEqual(['First', 'Second']);

    const sent = await api.sendMessage(100, 200, '  Hello back!  ');
    expect(sent.last_message?.content).toBe('Hello back!');
    await expect(api.markConversationRead(100, 200, true)).resolves.toBeUndefined();

    const notifs = await api.getNotifications(null, 'comments');
    expect(notifs.items).toHaveLength(1);
    expect(notifs.items[0].text).toBe('Nice synth!');
    expect(notifs.items[0].track?.title).toBe('Demo');
  });

  it('separates mixes and albums alongside taste-related tracks in getRecommendations', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      const url = new URL(urlStr);
      if (url.pathname === '/mixed-selections') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: 'sec-1',
                  title: 'Mixes',
                  items: {
                    collection: [
                      {
                        id: 10,
                        kind: 'system-playlist',
                        urn: 'soundcloud:system-playlists:mix-1',
                        title: 'Daily Mix',
                        artwork_url: null,
                      },
                      {
                        id: 20,
                        is_album: true,
                        title: 'Album Inside Selection',
                        artwork_url: null,
                      },
                    ],
                  },
                },
              ],
            }) as T,
        };
      }
      if (url.pathname === '/search/albums') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: 30,
                  title: 'Searched LP',
                  artwork_url: null,
                  permalink_url: 'https://soundcloud.com/a/lp',
                  duration: 300000,
                  track_count: 8,
                  user: { id: 1, username: 'Artist' },
                },
              ],
            }) as T,
        };
      }
      if (url.pathname.includes('/related')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: 99,
                  urn: 'soundcloud:tracks:99',
                  title: 'Taste Track',
                  duration: 180000,
                  artwork_url: null,
                  permalink_url: 'https://soundcloud.com/a/taste',
                  user: { id: 1, username: 'Artist' },
                },
              ],
            }) as T,
        };
      }
      return {
        status: 200,
        headers: {},
        body: '{}',
        json: <T>() => ({ collection: [] }) as T,
      };
    });

    const api = new SoundCloudApi(mockClientIdService, () => undefined, () => 'tok');
    const bundle = await api.getRecommendations('soundcloud:genres:electronic', {
      id: 7,
      urn: 'soundcloud:tracks:7',
      title: 'Seed',
      duration: 120000,
      artwork_url: null,
      permalink_url: 'https://soundcloud.com/a/seed',
      user: { id: 1, username: 'SeedArtist' },
    });

    expect(bundle.relatedTracks).toHaveLength(1);
    expect(bundle.relatedTracks[0].title).toBe('Taste Track');
    expect(bundle.selections[0].items.map((i) => i.title)).toEqual(['Daily Mix']);
    expect(bundle.albums?.map((a) => a.title)).toEqual([
      'Album Inside Selection',
      'Searched LP',
    ]);
  });

  it('deduplicates repeated/re-uploaded tracks, spaces artists, and tunes My Wave by mood/character', () => {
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
      permalink_url: `https://soundcloud.com/${artistId}/${id}`,
      artwork_url: null,
      duration: 185000,
      genre: 'Electronic',
      user: { id: artistId, username: artistName },
      ...overrides,
    });

    const dupPool: ScTrack[] = [
      makeTrack(1, 'Night Drive', 10, 'Kaito'),
      makeTrack(2, 'Night Drive (Original Mix)', 10, 'Kaito'),
      makeTrack(3, 'Night Drive (Official Audio)', 99, 'Mirror Upload', { duration: 186000 }),
      makeTrack(4, 'Solar Flare', 10, 'Kaito'),
      makeTrack(5, 'Deep Pulse', 20, 'Boreal'),
      makeTrack(6, 'Neon Horizon', 30, 'Mori'),
    ];

    const deduped = dedupeTrackList(dupPool, [], 2);
    expect(deduped.removedCount).toBe(2);
    expect(deduped.tracks.map((t) => t.id)).toEqual([1, 5, 6, 4]);

    const spaced = enforceArtistSpacing(
      [
        makeTrack(11, 'A1', 1, 'Same'),
        makeTrack(12, 'A2', 1, 'Same'),
        makeTrack(13, 'B1', 2, 'Other'),
        makeTrack(14, 'C1', 3, 'Third'),
      ],
      2,
      (t) => t.user.id
    );
    expect(spaced[0].user.id).toBe(1);
    expect(spaced[1].user.id).not.toBe(1);

    const waveRes = dedupeAndRankWaveTracks(
      [
        { track: makeTrack(101, 'Blocked Anthem', 1, 'Label', { policy: 'BLOCK' }), sourceReason: 'Chart' },
        { track: makeTrack(102, 'Liked Familiar', 2, 'Fav'), sourceReason: 'Liked' },
        {
          track: makeTrack(103, 'Midnight Drift', 3, 'Korsar', {
            genre: 'Phonk',
            tag_list: 'dark phonk night drive',
          }),
          sourceReason: 'Search',
        },
        {
          track: makeTrack(104, 'Midnight Drift (Free DL)', 3, 'Korsar'),
          sourceReason: 'Dup',
        },
        {
          track: makeTrack(105, 'Happy Sunshine Disco', 4, 'Lumina', {
            genre: 'Disco',
            tag_list: 'happy disco summer',
          }),
          sourceReason: 'Search',
        },
      ],
      {
        settings: { mood: 'any', activity: 'drive', character: 'unfamiliar', genre: 'all', genres: ['phonk'], moods: ['dark'] },
        likedTrackIds: [102],
        historyTrackIds: [],
      },
      () => 0
    );

    expect(waveRes.tracks.map((w) => w.track.id)).toEqual([103, 105]);
    expect(waveRes.filteredDuplicatesCount).toBeGreaterThanOrEqual(3);
  });

  it('bypasses RU/BY regional BLOCK/SNIP restrictions via anon-locale, mirror, and geo-proxy relay', async () => {
    // selectPreferredTranscoding skips DRM encrypted-hls when unencrypted isn't present
    expect(
      selectPreferredTranscoding([
        {
          url: 'https://api-v2.soundcloud.com/media/1',
          preset: 'abr_sq',
          duration: 180000,
          snipped: false,
          format: { protocol: 'ctr-encrypted-hls', mime_type: 'audio/mp4' },
        },
      ])
    ).toBeNull();

    const blockedTrack: ScTrack = {
      id: 777,
      urn: 'soundcloud:tracks:777',
      title: 'Geo Blocked Hit',
      permalink_url: 'https://soundcloud.com/label/geo-blocked-hit',
      artwork_url: null,
      duration: 210000,
      policy: 'BLOCK',
      user: { id: 50, username: 'Major Label' },
      media: { transcodings: [] },
    };

    const goodMirror: ScTrack = {
      id: 888,
      urn: 'soundcloud:tracks:888',
      title: 'Geo Blocked Hit (Original Mix)',
      permalink_url: 'https://soundcloud.com/mirror/geo-blocked-hit',
      artwork_url: null,
      duration: 211000,
      policy: 'ALLOW',
      user: { id: 51, username: 'Major Label Archive' },
      media: {
        transcodings: [
          {
            url: 'https://api-v2.soundcloud.com/media/soundcloud:tracks:888/stream/progressive',
            preset: 'mp3_0_1',
            duration: 211000,
            snipped: false,
            format: { protocol: 'progressive', mime_type: 'audio/mpeg' },
          },
        ],
      },
    };

    const badSlowed: ScTrack = {
      ...goodMirror,
      id: 889,
      title: 'Geo Blocked Hit (Slowed + Reverb)',
    };
    expect(scoreMirrorCandidate(blockedTrack, goodMirror)).toBeGreaterThan(
      scoreMirrorCandidate(blockedTrack, badSlowed)
    );

    // #1: одноимённая чужая песня без совпавшего исполнителя — отклоняем, даже при точном названии
    const foreignSameTitle: ScTrack = {
      ...goodMirror,
      id: 890,
      title: 'Geo Blocked Hit',
      user: { id: 52, username: 'Some American Artist' },
      duration: 250000, // заметно длиннее оригинала (210000)
    };
    expect(scoreMirrorCandidate(blockedTrack, foreignSameTitle)).toBe(-1);

    // одноимённая чужая песня с почти той же длительностью — тоже отклоняем (исполнитель не совпал)
    const foreignSameTitleClose: ScTrack = {
      ...foreignSameTitle,
      id: 891,
      duration: 212000,
    };
    // почти такое же название — неточный title → отклонено раньше; точное название при равной длительности ок (ред-ап той же песни)
    expect(scoreMirrorCandidate(blockedTrack, foreignSameTitleClose)).toBeGreaterThan(0);

    // неточное название без совпавшего исполнителя — всегда отклоняем
    const foreignLooseTitle: ScTrack = {
      ...goodMirror,
      id: 892,
      title: 'Geo Blocked Hit (Unrelated Remix)',
      user: { id: 53, username: 'Someone Else' },
      duration: 211000,
    };
    expect(scoreMirrorCandidate(blockedTrack, foreignLooseTitle)).toBe(-1);

    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      const url = new URL(urlStr);
      if (url.pathname === '/tracks/777') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => blockedTrack as T,
        };
      }
      if (url.pathname === '/search/tracks') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ collection: [badSlowed, goodMirror] }) as T,
        };
      }
      if (url.pathname.includes('888/stream/progressive')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ url: 'https://cf-media.sndcdn.com/unblocked-full.mp3' }) as T,
        };
      }
      if (url.pathname.includes('999/stream/hls')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ url: 'https://cf-hls-media.sndcdn.com/unblocked/index.m3u8' }) as T,
        };
      }
      return { status: 404, headers: {}, body: '{}', json: <T>() => ({}) as T };
    });

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-ru',
      undefined,
      undefined,
      {
        isAutoBypassEnabled: () => true,
        wrapRelayUrl: async (u, bypass) =>
          `http://127.0.0.1:45123/stream?mode=${bypass ? 'bypass' : 'primary'}&url=${encodeURIComponent(u)}`,
      }
    );

    const resolved = await api.resolveTrackStream(blockedTrack, 'auto');
    expect(resolved.url).toBe('https://cf-media.sndcdn.com/unblocked-full.mp3');
    expect(resolved.snipped).toBe(false);

    // Verify auxiliary geo-proxy-relay wraps HLS playlist URL through local MediaRelay
    const geoRelayApi = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-ru',
      undefined,
      undefined,
      {
        isAutoBypassEnabled: () => true,
        ensureGeoBypassAgent: async () => ({} as never),
        wrapRelayUrl: async (u, bypass) =>
          `http://127.0.0.1:45123/stream?mode=${bypass ? 'bypass' : 'primary'}&url=${encodeURIComponent(u)}`,
      }
    );

    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr, opts) => {
      const url = new URL(urlStr);
      if (url.pathname === '/tracks/999') {
        if (opts?.agent) {
          return {
            status: 200,
            headers: {},
            body: '{}',
            json: <T>() =>
              ({
                id: 999,
                urn: 'soundcloud:tracks:999',
                title: 'Proxied Track',
                permalink_url: 'https://soundcloud.com/label/proxied',
                artwork_url: null,
                duration: 200000,
                policy: 'ALLOW',
                user: { id: 60, username: 'Artist' },
                media: {
                  transcodings: [
                    {
                      url: 'https://api-v2.soundcloud.com/media/soundcloud:tracks:999/stream/hls',
                      preset: 'aac_160',
                      duration: 200000,
                      snipped: false,
                      format: { protocol: 'hls', mime_type: 'application/ogg' },
                    },
                  ],
                },
              }) as T,
          };
        }
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              ...blockedTrack,
              id: 999,
              title: 'Proxied Track',
            }) as T,
        };
      }
      if (url.pathname.includes('999/stream/hls')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ url: 'https://cf-hls-media.sndcdn.com/unblocked/index.m3u8' }) as T,
        };
      }
      return { status: 404, headers: {}, body: '{}', json: <T>() => ({}) as T };
    });

    const proxiedRes = await geoRelayApi.resolveTrackStream(
      { ...blockedTrack, id: 999, title: 'Proxied Track' },
      'auto'
    );
    expect(proxiedRes.url).toBe(
      'http://127.0.0.1:45123/stream?mode=bypass&url=https%3A%2F%2Fcf-hls-media.sndcdn.com%2Funblocked%2Findex.m3u8'
    );

    // M3U8 playlist segment & key URI rewriting check
    const m3u8 = '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="https://cf-hls-media.sndcdn.com/key.bin"\nseg1.ts\n';
    const rewritten = rewriteM3u8Playlist(
      m3u8,
      'https://cf-hls-media.sndcdn.com/playlist/index.m3u8',
      'http://127.0.0.1:45123',
      true
    );
    expect(rewritten).toContain('http://127.0.0.1:45123/stream?mode=bypass&url=https%3A%2F%2Fcf-hls-media.sndcdn.com%2Fkey.bin');
    expect(rewritten).toContain('http://127.0.0.1:45123/stream?mode=bypass&url=https%3A%2F%2Fcf-hls-media.sndcdn.com%2Fplaylist%2Fseg1.ts');
  });

  it('normalizes extended UI customization themes, waveforms, corners, and quick bundles', () => {
    const custom = normalizeUiCustomization({
      themeMode: 'amoled',
      waveformStyle: 'minimal',
      glassBlur: false,
      fontScale: 'large',
    });
    expect(custom.themeMode).toBe('amoled');
    expect(custom.waveformStyle).toBe('minimal');
    expect(custom.glassBlur).toBe(false);
    expect(custom.fontScale).toBe('large');
    expect(getSurfaceTheme('amoled').bgBase).toBe('#000000');
    expect(QUICK_THEME_BUNDLES.length).toBeGreaterThanOrEqual(4);
  });

  it('excludes beats, type-beats, mixes, and melodies from My Wave while capping soundtracks to a small quota', () => {
    const mk = (id: number, overrides: Partial<ScTrack>): ScTrack => ({
      id,
      urn: `soundcloud:tracks:${id}`,
      title: `Track ${id}`,
      permalink_url: `https://soundcloud.com/u/${id}`,
      artwork_url: null,
      duration: 185000,
      genre: 'Electronic',
      tag_list: 'wave electronic',
      user: { id: 1000 + id, username: `Artist ${id}` },
      ...overrides,
    });

    expect(classifyWaveTrack(mk(1, { title: 'Dark Phonk Type Beat 2026 (Free)' }))).toBe('exclude');
    expect(classifyWaveTrack(mk(2, { title: 'Бесплатный бит в стиле' }))).toBe('exclude');
    expect(classifyWaveTrack(mk(3, { title: 'Summer Club DJ Mix 1 Hour', duration: 3_600_000 }))).toBe('exclude');
    expect(classifyWaveTrack(mk(4, { title: 'Emotional Piano Melody Loop' }))).toBe('exclude');
    expect(classifyWaveTrack(mk(5, { title: 'Free Instrumental Beat', genre: 'Beats' }))).toBe('exclude');
    expect(classifyWaveTrack(mk(6, { title: 'Short Loop', duration: 25_000 }))).toBe('exclude');
    expect(classifyWaveTrack(mk(7, { title: 'Cyberpunk Original Soundtrack', genre: 'Soundtrack' }))).toBe('soundtrack');
    expect(classifyWaveTrack(mk(8, { title: 'Midnight Echoes', genre: 'Wave' }))).toBe('track');

    // Build 120 candidates: 15 beats/trash, 25 soundtracks, and 95 real tracks + verify limit=100 & small soundtrack quota
    const candidates = [
      { track: mk(901, { title: 'Free Trap Type Beat' }), sourceReason: '', sourceKind: 'station' as const },
      { track: mk(902, { title: 'Минус для рэпа / Биты 2026' }), sourceReason: '', sourceKind: 'station' as const },
      { track: mk(903, { title: 'Chill Melody Pack' }), sourceReason: '', sourceKind: 'station' as const },
      ...Array.from({ length: 20 }, (_, i) => ({
        track: mk(2000 + i, {
          title: `Epic Game OST Track ${i}`,
          genre: 'Soundtrack',
          tag_list: 'ost soundtrack',
        }),
        sourceReason: '',
        sourceKind: 'station' as const,
      })),
      ...Array.from({ length: 96 }, (_, i) => ({
        track: mk(3000 + i, {
          title: `Real Wave Song ${i}`,
          genre: i === 42 ? 'Wave' : 'Electronic',
          tag_list: i === 42 ? 'night drive atmospheric' : 'electronic',
        }),
        sourceReason: '',
        sourceKind: 'station' as const,
        coOccurrenceCount: i === 42 ? 4 : 1,
      })),
    ];

    const result = dedupeAndRankWaveTracks(
      candidates,
      {
        settings: { mood: 'any', activity: 'any', character: 'balanced', genre: 'all', genres: [], moods: [] },
        tasteGenres: ['Wave'],
        tasteTags: ['night', 'drive', 'atmospheric'],
        limit: 100,
      },
      () => 0
    );

    expect(result.tracks).toHaveLength(100);
    // Zero beats/melodies
    expect(result.tracks.some((w) => [901, 902, 903].includes(w.track.id))).toBe(false);
    // Soundtracks strictly capped (<= 8 out of 100)
    const soundtrackCount = result.tracks.filter((w) => classifyWaveTrack(w.track) === 'soundtrack').length;
    expect(soundtrackCount).toBeLessThanOrEqual(8);
    expect(soundtrackCount).toBeGreaterThanOrEqual(1);
    // Co-occurrence across multiple liked stations + taste match puts track 3042 right at the top
    expect(result.tracks[0].track.id).toBe(3042);
  });

  it('builds My Wave from liked track stations and related artists without beat trash', async () => {
    const mockClientIdService = {
      getClientId: vi.fn(async () => 'cid123'),
      getAppVersion: vi.fn(() => '1795781941'),
    } as unknown as ClientIdService;

    const makeTrack = (id: number, title: string, artistId: number, genre = 'Wave'): ScTrack => ({
      id,
      urn: `soundcloud:tracks:${id}`,
      title,
      permalink_url: `https://soundcloud.com/a/${id}`,
      artwork_url: null,
      duration: 195000,
      genre,
      tag_list: 'wave atmospheric',
      user: { id: artistId, username: `Artist_${artistId}` },
    });

    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      const url = new URL(urlStr);
      if (url.pathname === '/tracks/101/related') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                makeTrack(5001, 'Neon Horizon', 71),
                makeTrack(5002, 'Hard Trap Type Beat (Free)', 72, 'Beats'),
                makeTrack(5003, 'Silver Rain', 73),
              ],
            }) as T,
        };
      }
      if (url.pathname === '/tracks/102/related') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                makeTrack(5001, 'Neon Horizon', 71), // overlaps with station 101 -> highest score!
                makeTrack(5004, 'Velvet Pulse', 74),
              ],
            }) as T,
        };
      }
      if (url.pathname.includes('/system-playlists/')) {
        const isFirst = url.pathname.includes('101');
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ tracks: isFirst ? [makeTrack(5005, 'Station Gem', 75)] : [] }) as T,
        };
      }
      if (url.pathname === '/users/80/likes') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ collection: [{ track: makeTrack(5006, 'Artist Favorite', 76) }] }) as T,
        };
      }
      if (url.pathname === '/users/80/relatedartists') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ collection: [{ id: 81, username: 'Related_81' }] }) as T,
        };
      }
      if (url.pathname === '/users/81/tracks') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ collection: [makeTrack(5007, 'Related Artist Cut', 81)] }) as T,
        };
      }
      return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [] }) as T };
    });

    const api = new SoundCloudApi(mockClientIdService, () => undefined, () => 'oauth-test');
    const res = await api.getMyWave({
      settings: { mood: 'any', activity: 'any', character: 'balanced', genre: 'all', genres: [], moods: [] },
      seedTrackIds: [101, 102],
      likedArtistIds: [80],
      tasteGenres: ['Wave'],
      limit: 100,
    });

    const ids = res.tracks.map((w) => w.track.id);
    expect(ids).toContain(5001);
    expect(ids).toContain(5003);
    expect(ids).toContain(5004);
    expect(ids).toContain(5005);
    expect(ids).toContain(5006);
    expect(ids).toContain(5007);
    // Beats must never enter Wave
    expect(ids).not.toContain(5002);
    // Co-occurring station track (5001) should rank at the top
    expect(ids[0]).toBe(5001);
  });
});

describe('v4.7 Bilingual translit search, play history & albums', () => {
  const mockClientIdService = {
    getClientId: vi.fn(async () => 'cid123'),
    getAppVersion: vi.fn(() => '1795781941'),
  } as unknown as ClientIdService;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('strips hashtags and translates Russian <-> Latin song/artist queries', () => {
    expect(stripSearchHashtags('#Wave #Lo-Fi   ночной драйв')).toBe('Wave Lo-Fi ночной драйв');
    expect(transliterateRuToLat('мияги')).toBe('miyagi');
    expect(transliterateRuToLat('привет мир')).toBe('privet mir');
    expect(transliterateLatToRu('skriptonit')).toContain('скриптонит');

    const queries = buildBilingualSearchQueries('#Мияги');
    expect(queries[0]).toBe('Мияги');
    expect(queries.some((q) => q.toLowerCase() === 'miyagi')).toBe(true);

    const aliasQueries = buildBilingualSearchQueries('скриптонит');
    expect(aliasQueries.some((q) => q.toLowerCase() === 'skriptonit')).toBe(true);

    expect(matchesBilingualQuery('Kaito Shoma - Night Drive', 'Кайто')).toBe(true);
    expect(matchesBilingualQuery('Ночной город', 'nochnoy')).toBe(true);
  });

  it('normalizes Unix seconds, milliseconds, and ISO timestamps for play history', () => {
    expect(normalizeTimestampMs(1700000000)).toBe(1700000000 * 1000);
    expect(normalizeTimestampMs(1700000000123)).toBe(1700000000123);
    expect(normalizeTimestampMs('2025-05-01T12:00:00Z')).toBe(Date.parse('2025-05-01T12:00:00Z'));
  });

  it('falls back to /me/play-history when /me/play-history/tracks fails and normalizes timestamps', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (url: string) => {
      if (url.includes('/me/play-history/tracks')) {
        return {
          status: 404,
          headers: {},
          body: '{}',
          json: <T>() => ({}) as T,
        };
      }
      if (url.includes('/me/play-history')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  played_at: 1730000000,
                  track_id: 901,
                  track: {
                    id: 901,
                    title: 'History Track',
                    duration: 180000,
                    permalink_url: 'https://soundcloud.com/a/h',
                    user: { id: 1, username: 'Artist', permalink_url: '' },
                  },
                },
              ],
              next_href: null,
            }) as T,
        };
      }
      return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [] }) as T };
    });

    const api = new SoundCloudApi(mockClientIdService, () => undefined, () => 'oauth-test');
    const history = await api.getPlayHistory(null);
    expect(history.items).toHaveLength(1);
    expect(history.items[0].track_id).toBe(901);
    expect(history.items[0].played_at).toBe(1730000000 * 1000);
  });

  it('queries bilingual search endpoints and separates users, tracks, albums, and playlists', async () => {
    const requestedUrls: string[] = [];
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (url: string) => {
      requestedUrls.push(url);
      if (url.includes('/search/users')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                { id: 10, username: 'Miyagi', permalink_url: 'https://soundcloud.com/miyagi', followers_count: 500000 },
              ],
            }) as T,
        };
      }
      if (url.includes('/search/tracks')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: 20,
                  title: 'Captain',
                  duration: 210000,
                  permalink_url: 'https://soundcloud.com/miyagi/captain',
                  user: { id: 10, username: 'Miyagi', permalink_url: '' },
                },
              ],
            }) as T,
        };
      }
      if (url.includes('/search/albums')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: 30,
                  title: 'Hajime Pt. 3',
                  is_album: true,
                  track_count: 9,
                  tracks: [],
                  user: { id: 10, username: 'Miyagi', permalink_url: '' },
                },
              ],
            }) as T,
        };
      }
      if (url.includes('/search/playlists')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ({
              collection: [
                {
                  id: 40,
                  title: 'Miyagi Night Mix',
                  is_album: false,
                  track_count: 15,
                  tracks: [],
                  user: { id: 99, username: 'Curator', permalink_url: '' },
                },
              ],
            }) as T,
        };
      }
      return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [] }) as T };
    });

    const api = new SoundCloudApi(mockClientIdService, () => undefined, () => 'oauth-test');
    const result = await api.searchAll('#Мияги');

    expect(requestedUrls.some((u) => u.includes('q=miyagi') || u.includes('q=Miyagi'))).toBe(true);
    expect(result.users[0]?.username).toBe('Miyagi');
    expect(result.tracks[0]?.title).toBe('Captain');
    expect(result.albums[0]?.title).toBe('Hajime Pt. 3');
    expect(result.playlists[0]?.title).toBe('Miyagi Night Mix');
  });
});

describe('v4.8 Lyrics extraction/fallback, artwork palette gradients & DataDome direct-first fix', () => {
  const mockClientIdService = {
    getClientId: vi.fn(async () => 'cid123'),
    getAppVersion: vi.fn(() => '1795781941'),
  } as unknown as ClientIdService;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts lyrics from SoundCloud track descriptions and ignores pure promo links', () => {
    const withHeader = analyzeTrackDescription(
      'Follow me https://t.me/test\n\nLyrics:\n[Куплет 1]\nНочной проспект горит огнями\nВолна несёт нас над домами\n\nTelegram: @artist'
    );
    expect(withHeader.kind).toBe('lyrics');
    expect(withHeader.cleanedLyrics).toContain('Ночной проспект горит огнями');
    expect(withHeader.cleanedLyrics).not.toContain('https://t.me/test');

    const promoOnly = analyzeTrackDescription(
      'Instagram: https://instagram.com/test\nTelegram: https://t.me/test\nProd. by Beatmaker'
    );
    expect(promoOnly.kind).toBe('info');
    expect(promoOnly.cleanedLyrics).toBeNull();
  });

  it('parses synced LRC timestamps and cleans slowed/reverb suffixes for lyrics lookup', () => {
    const parsed = parseLrcLyrics('[00:12.50] First line\n[00:18.10][01:02.00] Repeated hook');
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toEqual({ timeMs: 12500, text: 'First line' });
    expect(parsed[2].timeMs).toBe(62000);

    const cleaned = cleanTrackQueryForLyrics('Kaito - Midnight Drive (slowed + reverb) [Official]', 'Upload Channel');
    expect(cleaned.artist).toBe('Kaito');
    expect(cleaned.title).toBe('Midnight Drive');
  });

  it('fetches synced lyrics from lrclib.net when track description has no lyrics', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (url: string) => {
      if (url.includes('lrclib.net/api/search')) {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() =>
            ([
              {
                id: 1,
                trackName: 'Midnight Drive',
                artistName: 'Kaito',
                duration: 195,
                plainLyrics: 'Driving through the city lights',
                syncedLyrics: '[00:05.00] Driving through the city lights\n[00:10.00] Neon reflections',
              },
            ]) as T,
        };
      }
      return { status: 404, headers: {}, body: '{}', json: <T>() => ({}) as T };
    });

    const api = new SoundCloudApi(mockClientIdService, () => undefined, () => 'oauth-test');
    const res = await api.getTrackLyrics({
      id: 777,
      urn: 'soundcloud:tracks:777',
      title: 'Midnight Drive (slowed)',
      permalink_url: 'https://soundcloud.com/kaito/midnight-drive',
      artwork_url: null,
      description: 'Stream everywhere: https://soundcloud.com',
      duration: 194000,
      user: { id: 10, username: 'Kaito' },
    });

    expect(res.source).toBe('lrclib');
    expect(res.syncedLines).toHaveLength(2);
    expect(res.syncedLines?.[0].text).toBe('Driving through the city lights');
    expect(res.description).toContain('Stream everywhere');
  });

  it('tries direct httpRequest first on write actions before touching DataDome webBridge', async () => {
    const httpSpy = vi.spyOn(httpClient, 'httpRequest').mockResolvedValue({
      status: 200,
      headers: {},
      body: '{}',
      json: <T>() => ({}) as T,
    });
    const sesFetchSpy = vi.fn<SessionFetchFn>(async () => ({ status: 200, body: '{}' }));

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-test',
      () => sesFetchSpy
    );
    await api.likeTrack(123, 456);

    expect(httpSpy).toHaveBeenCalledTimes(1);
    expect(sesFetchSpy).not.toHaveBeenCalled();
  });

  it('stops retrying fallback like endpoints immediately when DataDome reports a hard IP block', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockResolvedValue({
      status: 403,
      headers: {},
      body: '{"url":"https://geo.captcha-delivery.com/captcha/?t=fe"}',
      json: <T>() => ({}) as T,
    });
    const ipBlockErr = Object.assign(new Error('DataDome hard IP block'), { ipBlocked: true });
    const sesFetchSpy = vi.fn<SessionFetchFn>(async () => {
      throw ipBlockErr;
    });

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-test',
      () => sesFetchSpy
    );

    await expect(api.likeTrack(123, 456)).rejects.toThrow('DataDome hard IP block');
    expect(sesFetchSpy).toHaveBeenCalledTimes(1);
  });

  it('generates multi-stop cover gradient palettes from fallback colors', () => {
    const pal = buildFallbackPalette('#3b82f6');
    expect(pal.primary).toMatch(/^rgb\(/);
    expect(pal.secondary).toMatch(/^rgb\(/);
    expect(pal.highlight).toMatch(/^rgb\(/);
    expect(pal.glow).toMatch(/^rgba\(/);
    expect(pal.backdrop).toMatch(/^rgb\(/);
  });

  it('strongly ranks selected mood and genre in My Wave and runs targeted search even with full station pools', async () => {
    const { dedupeAndRankWaveTracks } = await import('../src/shared/wave');

    const phonkTrack = {
      id: 901,
      urn: 'soundcloud:tracks:901',
      title: 'Drift Overdrive',
      permalink_url: 'https://soundcloud.com/a/drift',
      artwork_url: null,
      duration: 160000,
      genre: 'Phonk',
      tag_list: 'phonk drift energetic gym boost',
      likes_count: 5000,
      user: { id: 11, username: 'Kordhell Demo' },
    };
    const lofiTrack = {
      id: 902,
      urn: 'soundcloud:tracks:902',
      title: 'Midnight Tea',
      permalink_url: 'https://soundcloud.com/b/tea',
      artwork_url: null,
      duration: 180000,
      genre: 'Lo-Fi',
      tag_list: 'lofi ambient calm chill study sleep',
      likes_count: 5000,
      user: { id: 12, username: 'Chill Artist' },
    };

    const energeticPhonk = dedupeAndRankWaveTracks(
      [
        { track: lofiTrack, sourceReason: '', sourceKind: 'station' },
        { track: phonkTrack, sourceReason: '', sourceKind: 'station' },
      ],
      {
        settings: { mood: 'any', activity: 'any', character: 'balanced', genre: 'all', genres: ['phonk'], moods: ['energetic'] },
        limit: 10,
      },
      () => 0.5
    );
    expect(energeticPhonk.tracks[0].track.id).toBe(901);

    const calmLofi = dedupeAndRankWaveTracks(
      [
        { track: phonkTrack, sourceReason: '', sourceKind: 'station' },
        { track: lofiTrack, sourceReason: '', sourceKind: 'station' },
      ],
      {
        settings: { mood: 'any', activity: 'any', character: 'balanced', genre: 'all', genres: ['lofi', 'ambient'], moods: ['calm'] },
        limit: 10,
      },
      () => 0.5
    );
    expect(calmLofi.tracks[0].track.id).toBe(902);

    const searchedUrls: string[] = [];
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      searchedUrls.push(urlStr);
      const url = new URL(urlStr);
      if (url.pathname === '/tracks') {
        return { status: 200, headers: {}, body: '[]', json: <T>() => [] as T };
      }
      if (url.pathname.includes('/related')) {
        const manyTracks = Array.from({ length: 65 }, (_, i) => ({
          ...lofiTrack,
          id: 5000 + i,
          urn: `soundcloud:tracks:${5000 + i}`,
          title: `Station Calm ${i}`,
          user: { id: 600 + i, username: `User ${i}` },
        }));
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ collection: manyTracks }) as T,
        };
      }
      if (url.pathname === '/search/tracks') {
        return {
          status: 200,
          headers: {},
          body: '{}',
          json: <T>() => ({ collection: [phonkTrack] }) as T,
        };
      }
      return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [] }) as T };
    });

    const api = new SoundCloudApi(
      mockClientIdService,
      () => undefined,
      () => 'oauth-test'
    );
    const waveRes = await api.getMyWave({
      settings: { mood: 'any', activity: 'any', character: 'balanced', genre: 'all', genres: ['phonk'], moods: ['energetic'] },
      seedTrackIds: [1, 2],
      limit: 50,
    });

    expect(searchedUrls.some((u) => u.includes('/search/tracks'))).toBe(true);
    expect(waveRes.tracks[0].track.id).toBe(901);
  });
});




describe('401 authorization recovery', () => {
  const clientIds = () => ({
    getClientId: vi.fn(async () => 'fresh-cid'),
    getAppVersion: () => '1795781941',
  } as unknown as ClientIdService);
  const response = (status: number, data: unknown = {}) => ({
    status, headers: {}, body: JSON.stringify(data), json: <T>() => data as T,
  });

  it('does not launch private network requests before shared auth validation', async () => {
    const spy = vi.spyOn(httpClient, 'httpRequest');
    const gate = vi.fn(async () => { throw new Error('SoundCloud API HTTP 401: rejected'); });
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'expired', undefined, undefined, { ensureSession: gate });
    await expect(api.getMe()).rejects.toThrow('401');
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not recursively gate explicit-token validation', async () => {
    const spy = vi.spyOn(httpClient, 'httpRequest').mockResolvedValue(response(200, { id: 42 }));
    const gate = vi.fn(async () => undefined);
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'old', undefined, undefined, { ensureSession: gate });
    await api.getMe('candidate');
    expect(gate).not.toHaveBeenCalled();
    expect(spy.mock.calls[0][1]?.headers?.Authorization).toBe('OAuth candidate');
  });

  it('replays with a validated rotated token, never anonymously for /me', async () => {
    let token = 'old';
    const spy = vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (_url, options) =>
      options?.headers?.Authorization === 'OAuth old' ? response(401) : response(200, { id: 42 })
    );
    const gate = vi.fn(async (rejected?: string) => { if (rejected === 'old') token = 'rotated'; });
    const api = new SoundCloudApi(clientIds(), () => undefined, () => token, undefined, undefined, { ensureSession: gate });
    await expect(api.getMe()).resolves.toMatchObject({ id: 42 });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1][1]?.headers?.Authorization).toBe('OAuth rotated');
  });

  it('tries the Electron session once without scraping client IDs for expired auth', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockResolvedValue(response(401));
    const sessionFetch = vi.fn<SessionFetchFn>(async () => ({
      status: 200, body: JSON.stringify({ id: 42, username: 'Restored' }),
    }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'expired', () => sessionFetch);
    await expect(api.getMe()).resolves.toMatchObject({ id: 42 });
    expect(sessionFetch).toHaveBeenCalledTimes(1);
  });

  it('recovers public track reads without a rejected token, with bounded retries', async () => {
    const spy = vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (_url, options) =>
      options?.headers?.Authorization ? response(401) : response(200, { id: 123 })
    );
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'expired');
    await expect(api.getTrackDetails(123)).resolves.toMatchObject({ id: 123 });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('does not retry account requests anonymously and explains how to sign in again', async () => {
    const spy = vi.spyOn(httpClient, 'httpRequest').mockResolvedValue(response(401));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'expired');
    await expect(api.getMe()).rejects.toThrow('Войдите в SoundCloud заново');
    expect(spy).toHaveBeenCalledTimes(1);
    for (const [, options] of spy.mock.calls) expect(options?.headers?.Authorization).toBe('OAuth expired');
  });

  it('stops retrying when anonymous access is also rejected', async () => {
    const spy = vi.spyOn(httpClient, 'httpRequest').mockResolvedValue(response(401));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'expired');
    await expect(api.getTrackDetails(123)).resolves.toBeNull();
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe('My Wave «Новинки» — taste-artist releases first, popular recent fallback', () => {
  const clientIds = () => ({
    getClientId: vi.fn(async () => 'cid123'),
    getAppVersion: vi.fn(() => '1795781941'),
  } as unknown as ClientIdService);

  const makeTrack = (id: number, title: string, artistId: number, overrides: Partial<ScTrack> = {}): ScTrack => ({
    id,
    urn: `soundcloud:tracks:${id}`,
    title,
    permalink_url: `https://soundcloud.com/a/${id}`,
    artwork_url: null,
    duration: 195000,
    genre: 'House',
    tag_list: 'house',
    playback_count: 1000,
    user: { id: artistId, username: `Artist_${artistId}` },
    ...overrides,
  } as ScTrack);

  const day = 86_400_000;
  const freshIso = () => new Date(Date.now() - 15 * day).toISOString();
  const staleIso = () => new Date(Date.now() - 900 * day).toISOString();

  it('fetches taste-artist fresh tracks and ranks the new release first', async () => {
    const requested: string[] = [];
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      const url = new URL(urlStr);
      requested.push(url.pathname + url.search);
      if (url.pathname === '/users/80/tracks' && url.search.includes('limit=12')) {
        return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [
          makeTrack(9101, 'Fresh Single', 80, { created_at: freshIso(), playback_count: 500 }),
          makeTrack(9103, 'Fresh EP Track', 80, { created_at: freshIso(), playback_count: 300 }),
          makeTrack(9104, 'Fresh Collab', 80, { created_at: freshIso(), playback_count: 700 }),
        ] }) as T };
      }
      if (url.pathname === '/tracks/101/related') {
        return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [makeTrack(9102, 'Old Related Hit', 90, { created_at: staleIso(), playback_count: 9_000_000 })] }) as T };
      }
      return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [] }) as T };
    });

    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'oauth-test');
    const res = await api.getMyWave({
      settings: { mood: 'any', activity: 'any', character: 'discovery', genre: 'all', genres: [], moods: [] },
      seedTrackIds: [101],
      likedArtistIds: [80],
      limit: 20,
    });

    expect(requested.some((u) => u.startsWith('/users/80/tracks'))).toBe(true);
    expect(res.tracks.map((w) => w.track.id)).toContain(9101);
    // Ядро подборки — свежие треки вкусового артиста
    expect([9101, 9103, 9104]).toContain(res.tracks[0].track.id);
    // Свежак есть в достатке — недавние-популярные и чарты-фолбэк не запрашиваем
    expect(requested.some((u) => u.startsWith('/charts'))).toBe(false);
    expect(requested.some((u) => u.startsWith('/search/tracks'))).toBe(false);
  });

  it('falls back to recent popular tracks when taste artists have no new releases', async () => {
    const requested: string[] = [];
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr) => {
      const url = new URL(urlStr);
      requested.push(url.pathname + url.search);
      if (url.pathname === '/users/80/tracks') {
        return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [makeTrack(9201, 'Old Artist Track', 80, { created_at: staleIso(), playback_count: 300_000 })] }) as T };
      }
      if (url.pathname === '/search/tracks' && url.search.includes('q=house')) {
        return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [makeTrack(9202, 'Recent Popular House', 95, { created_at: freshIso(), playback_count: 2_000_000 })] }) as T };
      }
      return { status: 200, headers: {}, body: '{}', json: <T>() => ({ collection: [] }) as T };
    });

    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'oauth-test');
    const res = await api.getMyWave({
      settings: { mood: 'any', activity: 'any', character: 'discovery', genre: 'all', genres: [], moods: [] },
      seedTrackIds: [101],
      likedArtistIds: [80],
      tasteGenres: ['house'],
      limit: 20,
    });

    expect(requested.some((u) => u.startsWith('/search/tracks'))).toBe(true);
    expect(res.tracks.map((w) => w.track.id)).toContain(9202);
    expect(res.tracks[0].track.id).toBe(9202);
  });
});
