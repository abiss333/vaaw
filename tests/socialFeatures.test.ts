import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundCloudApi } from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';
import * as http from '../src/main/network/httpClient';
const client = { getClientId: async () => 'cid', getAppVersion: () => '1' } as unknown as ClientIdService;
const api = () => new SoundCloudApi(client, () => undefined, () => 'oauth-test');
const response = (data: unknown) => ({ status: 200, headers: {}, body: JSON.stringify(data), json: <T>() => data as T });
beforeEach(() => vi.restoreAllMocks());
describe('SoundCloud comments', () => {
  it('loads real comment pages with their pagination cursors', async () => {
    const next = 'https://api-v2.soundcloud.com/tracks/123/comments?offset=30';
    const spy = vi.spyOn(http, 'httpRequest').mockResolvedValue(response({ collection: [{ id: 7, body: 'Great' }], next_href: next }));
    expect(await api().getTrackComments(123)).toMatchObject({ items: [{ id: 7 }], nextHref: next });
    expect(new URL(spy.mock.calls[0][0]).pathname).toBe('/tracks/123/comments');
  });
  it('rejects unrelated pagination origins and other tracks without a network call', async () => {
    const spy = vi.spyOn(http, 'httpRequest');
    await expect(api().getTrackComments(123, 'https://example.com/tracks/123/comments')).rejects.toThrow();
    await expect(api().getTrackComments(123, 'https://api-v2.soundcloud.com/tracks/456/comments')).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });
  it('publishes trimmed text to the selected track', async () => {
    const spy = vi.spyOn(http, 'httpRequest').mockResolvedValue(response({ id: 9, body: 'Hello' }));
    expect(await api().postTrackComment(123, ' Hello ')).toMatchObject({ id: 9 });
    expect(spy.mock.calls[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ body: 'Hello' }) });
  });
  it('validates IDs, blank comments and maximum length before sending', async () => {
    const spy = vi.spyOn(http, 'httpRequest');
    await expect(api().postTrackComment(0, 'Hello')).rejects.toThrow();
    await expect(api().postTrackComment(123, ' ')).rejects.toThrow();
    await expect(api().postTrackComment(123, 'x'.repeat(1001))).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });
});
describe('lightweight search suggestions', () => {
  it('uses one bounded mixed search and splits result kinds', async () => {
    const spy = vi.spyOn(http, 'httpRequest').mockResolvedValue(response({ collection: [
      { id: 1, kind: 'track', title: 'Track' }, { id: 2, kind: 'user', username: 'Artist' },
      { id: 3, kind: 'playlist', is_album: true }, { id: 4, kind: 'playlist' },
    ] }));
    const result = await api().getSearchSuggestions('hello');
    expect(result.tracks[0].id).toBe(1); expect(result.users[0].id).toBe(2);
    expect(result.albums[0].id).toBe(3); expect(result.playlists[0].id).toBe(4);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(new URL(spy.mock.calls[0][0]).searchParams.get('limit')).toBe('12');
  });
  it('does not query one-character or empty input', async () => {
    const spy = vi.spyOn(http, 'httpRequest');
    expect((await api().getSearchSuggestions('a')).tracks).toEqual([]);
    await api().getSearchSuggestions(''); expect(spy).not.toHaveBeenCalled();
  });
});
