/**
 * Регрессии: сетевой сбой не должен выглядеть как «пустое» состояние.
 * Проверяем, что API отклоняет промис при тотальном сбое (UI покажет ошибку с «Повторить»),
 * догружает списки по next_href и сохраняет частичные данные.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as httpClient from '../src/main/network/httpClient';
import { SoundCloudApi } from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';

const mockClientIdService = {
  getClientId: vi.fn(async () => 'cid123'),
  getAppVersion: vi.fn(() => '1795781941'),
} as unknown as ClientIdService;

const respond = (status: number, body: unknown) => ({
  status,
  headers: {},
  body: JSON.stringify(body),
  json: <T>() => body as T,
});

const newApi = () => new SoundCloudApi(mockClientIdService, () => undefined, () => 'tok');

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('getMyPlaylists', () => {
  it('догружает свои и понравившиеся плейлисты по next_href', async () => {
    const seen: string[] = [];
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr: string) => {
      seen.push(urlStr);
      const url = new URL(urlStr);
      if (url.pathname === '/users/1/playlists_without_albums') {
        if (url.searchParams.has('cursor')) {
          return respond(200, { collection: [{ id: 2, title: 'Mine 2' }], next_href: null });
        }
        return respond(200, {
          collection: [{ id: 1, title: 'Mine 1' }],
          next_href: 'https://api-v2.soundcloud.com/users/1/playlists_without_albums?limit=50&linked_partitioning=1&representation=full&cursor=next',
        });
      }
      if (url.pathname === '/users/1/likes') {
        return respond(200, { collection: [{ playlist: { id: 3, title: 'Liked' } }], next_href: null });
      }
      return respond(404, {});
    });
    const api = newApi();
    const playlists = await api.getMyPlaylists(1);
    expect(playlists.map((p) => p.id)).toEqual([1, 2, 3]);
    expect(seen.some((u) => u.includes('cursor=next'))).toBe(true);
  });

  it('отклоняется, когда упали обе ветки (ошибка, а не «пусто»)', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async () => respond(500, {}));
    const api = newApi();
    await expect(api.getMyPlaylists(1)).rejects.toThrow();
  });

  it('сохраняет частичные данные при сбое одной ветки', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr: string) => {
      const url = new URL(urlStr);
      if (url.pathname === '/users/1/playlists_without_albums') {
        return respond(200, { collection: [{ id: 7, title: 'Own' }], next_href: null });
      }
      return respond(500, {});
    });
    const api = newApi();
    const playlists = await api.getMyPlaylists(1);
    expect(playlists.map((p) => p.id)).toEqual([7]);
  });
});

describe('getPlayHistory', () => {
  it('отклоняется, когда все эндпоинты упали', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async () => respond(500, {}));
    const api = newApi();
    await expect(api.getPlayHistory(null)).rejects.toThrow();
  });
});

describe('getNotifications', () => {
  it('отклоняется, когда все кандидаты упали', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async () => respond(500, {}));
    const api = newApi();
    await expect(api.getNotifications(null, 'all')).rejects.toThrow();
  });
});

describe('getUserProfile', () => {
  it('отклоняется, когда пользователь загружен, но ВСЕ вторичные запросы упали', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr: string) => {
      const url = new URL(urlStr);
      if (url.pathname === '/users/9') {
        return respond(200, { id: 9, username: 'Artist' });
      }
      return respond(500, {});
    });
    const api = newApi();
    await expect(api.getUserProfile(9)).rejects.toThrow();
  });

  it('отдаёт частичный профиль, если упала только часть запросов', async () => {
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr: string) => {
      const url = new URL(urlStr);
      if (url.pathname === '/users/9') {
        return respond(200, { id: 9, username: 'Artist' });
      }
      if (url.pathname === '/users/9/tracks') {
        return respond(200, { collection: [], next_href: null });
      }
      return respond(500, {});
    });
    const api = newApi();
    const profile = await api.getUserProfile(9);
    expect(profile.user.id).toBe(9);
    expect(profile.tracks.items).toEqual([]);
    expect(profile.playlists).toEqual([]);
  });

  it('догружает плейлисты профиля по next_href', async () => {
    const seen: string[] = [];
    vi.spyOn(httpClient, 'httpRequest').mockImplementation(async (urlStr: string) => {
      seen.push(urlStr);
      const url = new URL(urlStr);
      if (url.pathname === '/users/9') {
        return respond(200, { id: 9, username: 'Artist' });
      }
      if (url.pathname === '/users/9/playlists_without_albums') {
        if (url.searchParams.has('cursor')) {
          return respond(200, { collection: [{ id: 12, title: 'P2' }], next_href: null });
        }
        return respond(200, {
          collection: [{ id: 11, title: 'P1' }],
          next_href: 'https://api-v2.soundcloud.com/users/9/playlists_without_albums?limit=30&linked_partitioning=1&cursor=next',
        });
      }
      if (url.pathname === '/users/9/tracks') {
        return respond(200, { collection: [], next_href: null });
      }
      return respond(500, {});
    });
    const api = newApi();
    const profile = await api.getUserProfile(9);
    expect(profile.playlists.map((p) => p.id)).toEqual([11, 12]);
    expect(seen.some((u) => u.includes('cursor=next'))).toBe(true);
  });
});
