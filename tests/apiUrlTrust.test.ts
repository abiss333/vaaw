/**
 * api.ts: недоверенный next_href не уходит с токеном на чужой хост —
 * запрос отклоняется до httpRequest, токен никуда не отправляется.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundCloudApi } from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';
import * as http from '../src/main/network/httpClient';

const response = (status: number, data: unknown = {}) => ({
  status,
  headers: {} as http.HttpResponse['headers'],
  body: JSON.stringify(data),
  json: <T>() => data as T,
});
const clientIds = () =>
  ({ getClientId: vi.fn(async () => 'cid'), getAppVersion: () => 'version' } as unknown as ClientIdService);

beforeEach(() => vi.restoreAllMocks());

describe('недоверенный адрес запроса', () => {
  it('недоверенный next_href: токен НЕ отправляется, запрос не выполняется, понятная ошибка', async () => {
    const spy = vi.spyOn(http, 'httpRequest').mockResolvedValue(
      response(200, { collection: [], next_href: 'https://soundcloud.com.evil.example/next?client_id=STEALTOKEN' })
    );
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'top-secret-oauth-token');
    await expect(api.getLikedTrackIds()).rejects.toThrow('Недопустимый адрес запроса');
    // Был ровно один запрос (на доверенный api-v2), чужой хост не открывался
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toBe('https://api-v2.soundcloud.com/me/track_likes/ids?limit=200&linked_partitioning=1&client_id=cid&app_version=version&app_locale=en');
    expect(spy.mock.calls[0][1]?.headers?.Authorization).toBe('OAuth top-secret-oauth-token');
  });

  it('ошибка не содержит адрес целиком и его параметры (только хост)', async () => {
    vi.spyOn(http, 'httpRequest').mockResolvedValue(
      response(200, { collection: [], next_href: 'https://evil-soundcloud.example/collect?secret=STEALSECRET&oauth_token=LEAKED' })
    );
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'top-secret-oauth-token');
    const err: unknown = await api.getLikedTrackIds().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    const message = (err as Error).message;
    expect(message).toContain('Недопустимый адрес запроса');
    expect(message).toContain('evil-soundcloud.example');
    expect(message).not.toContain('STEALSECRET');
    expect(message).not.toContain('LEAKED');
    expect(message).not.toContain('top-secret-oauth-token');
  });

  it('доверенный next_href на api-v2.soundcloud.com работает как раньше', async () => {
    const spy = vi.spyOn(http, 'httpRequest')
      .mockResolvedValueOnce(response(200, { collection: [1, 2], next_href: 'https://api-v2.soundcloud.com/next-page?limit=200' }))
      .mockResolvedValueOnce(response(200, { collection: [3], next_href: null }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'oauth-token');
    expect(await api.getLikedTrackIds()).toEqual([1, 2, 3]);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1][1]?.headers?.Authorization).toBe('OAuth oauth-token');
  });

  it('публичный запрос без токена к доверенному эндпоинту работает', async () => {
    const spy = vi.spyOn(http, 'httpRequest').mockResolvedValue(response(200, { id: 42 }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => null);
    expect(await api.getTrackDetails(42)).toMatchObject({ id: 42 });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
