import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundCloudApi } from '../src/main/soundcloud/api';
import type { ClientIdService } from '../src/main/soundcloud/clientId';
import * as http from '../src/main/network/httpClient';
const response = (status: number, data: unknown = {}) => ({ status, headers: {}, body: JSON.stringify(data), json: <T>() => data as T });
const clientIds = () => ({ getClientId: vi.fn(async () => 'cid'), getAppVersion: () => 'version' } as unknown as ClientIdService);
beforeEach(() => vi.restoreAllMocks());

describe('free mode public reads and request coalescing', () => {
  it('loads public tracks without waiting on a rejected account', async () => {
    const gate = vi.fn(async () => { throw new Error('HTTP 401'); });
    vi.spyOn(http, 'httpRequest').mockResolvedValue(response(200, { id: 1 }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'expired', undefined, undefined, { ensureSession: gate });
    expect(await api.getTrackDetails(1)).toMatchObject({ id: 1 });
    expect(gate).not.toHaveBeenCalled();
    await expect(api.getMe()).rejects.toThrow('401');
  });
  it('stops reattaching a rejected token to subsequent public requests', async () => {
    const spy = vi.spyOn(http, 'httpRequest').mockImplementation(async (_url, options) => options?.headers?.Authorization ? response(401) : response(200, { id: 1 }));
    const session = vi.fn();
    const gate = vi.fn(async () => { throw new Error('HTTP 401'); });
    const api = new SoundCloudApi(clientIds(), () => undefined, () => 'expired', () => session, undefined, { ensureSession: gate });
    expect(await api.getTrackDetails(1)).toMatchObject({ id: 1 });
    expect(await api.getTrackDetails(2)).toMatchObject({ id: 1 });
    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy.mock.calls[2][1]?.headers?.Authorization).toBeUndefined();
    expect(session).not.toHaveBeenCalled(); expect(gate).not.toHaveBeenCalled();
  });
  it('tries a new token normally after account rotation', async () => {
    let token = 'expired';
    const spy = vi.spyOn(http, 'httpRequest').mockImplementation(async (_url, options) => options?.headers?.Authorization === 'OAuth expired' ? response(401) : response(200, { id: 1 }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => token);
    await api.getTrackDetails(1); token = 'fresh'; await api.getTrackDetails(2);
    expect(spy.mock.calls[2][1]?.headers?.Authorization).toBe('OAuth fresh');
  });
  it('coalesces simultaneous identical reads, but does not keep stale responses', async () => {
    const spy = vi.spyOn(http, 'httpRequest').mockResolvedValue(response(200, { id: 1 }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => null);
    const values = await Promise.all(Array.from({ length: 8 }, () => api.getTrackDetails(1)));
    expect(values).toHaveLength(8); expect(spy).toHaveBeenCalledTimes(1);
    await api.getTrackDetails(1); expect(spy).toHaveBeenCalledTimes(2);
  });
  it('keeps concurrent reads from different sessions separate', async () => {
    let token = 'first';
    const spy = vi.spyOn(http, 'httpRequest').mockResolvedValue(response(200, { id: 1 }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => token);
    const first = api.getMe(); token = 'second'; const second = api.getMe();
    await Promise.all([first, second]); expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls.map(call => call[1]?.headers?.Authorization)).toEqual(['OAuth first', 'OAuth second']);
  });
  it('cleans failed in-flight requests so the next attempt can succeed', async () => {
    const spy = vi.spyOn(http, 'httpRequest').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(response(200, { id: 1 }));
    const api = new SoundCloudApi(clientIds(), () => undefined, () => null);
    expect(await api.getTrackDetails(1)).toBeNull();
    expect(await api.getTrackDetails(1)).toMatchObject({ id: 1 });
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
