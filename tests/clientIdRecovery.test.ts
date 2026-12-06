import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientIdService } from '../src/main/soundcloud/clientId';
import type { AppStore } from '../src/main/store';
import * as http from '../src/main/network/httpClient';
const cid = 'a'.repeat(32);
const response = (body: string, status = 200) => ({ body, status, headers: {}, json: <T>() => JSON.parse(body) as T });
beforeEach(() => vi.restoreAllMocks());
const store = () => ({ getClientId: () => null, setClientId: vi.fn() });
describe('client id discovery recovery', () => {
  it('finds quoted client_id keys and protocol-relative bundle URLs', async () => {
    const saved = store();
    vi.spyOn(http, 'httpRequest').mockImplementation(async (url) => {
      if (url === 'https://soundcloud.com/') return response('<script src="//a-v2.sndcdn.com/assets/new.js"></script>');
      if (url.includes('/assets/')) return response(`{"client_id":"${cid}"}`);
      return response('{}');
    });
    const service = new ClientIdService(saved as unknown as AppStore, () => undefined);
    expect(await service.getClientId()).toBe(cid); expect(saved.setClientId).toHaveBeenCalledWith(cid);
  });
  it('recovers a rejected node request via the same Electron web session', async () => {
    vi.spyOn(http, 'httpRequest').mockResolvedValue(response('blocked', 403));
    const service = new ClientIdService(store() as unknown as AppStore, () => undefined);
    const fallback = vi.fn(async (url: string) => {
      if (url === 'https://soundcloud.com/') return response('<script src="https://a-v2.sndcdn.com/assets/new.js"></script>');
      if (url.includes('/assets/')) return response(`client_id:"${cid}"`);
      return response('{}');
    });
    service.setSessionFetch(fallback);
    const results = await Promise.all([service.getClientId(), service.getClientId()]);
    expect(results).toEqual([cid, cid]); expect(fallback).toHaveBeenCalledTimes(3);
  });
});
