/**
 * webBridge.fetch: недоверенный адрес не уходит с секретом, а редиректы смены
 * origin отбрасывают Authorization/Cookie — как в httpClient.prepareRedirect.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  session: {
    fromPartition: () => ({}),
    defaultSession: {},
  },
}));

import { carriesSecretHeaders, sessionFetchWithRedirects } from '../src/main/soundcloud/webBridge';

type FetchCall = { url: string; init: { method?: string; headers?: Record<string, string>; body?: string } };

function fakeSession(steps: Array<{ status: number; body?: string; location?: string }>) {
  const calls: FetchCall[] = [];
  let i = 0;
  const ses = {
    fetch: async (url: string, init: FetchCall['init']) => {
      calls.push({ url, init: init ?? {} });
      const step = steps[Math.min(i, steps.length - 1)];
      i += 1;
      const headers = new Headers();
      if (step.location) headers.set('location', step.location);
      return new Response(step.body ?? 'ok', { status: step.status, headers });
    },
  };
  return { ses: ses as unknown as Electron.Session, calls };
}

const SECRET_HEADERS = {
  Authorization: 'OAuth secret-token-123',
  Cookie: 'datadome=dd-secret-value',
  'X-Trace': 'keep-me',
};

describe('carriesSecretHeaders', () => {
  it('распознаёт Authorization/Cookie/Proxy-Authorization без учёта регистра', () => {
    expect(carriesSecretHeaders({ authorization: 'x' })).toBe(true);
    expect(carriesSecretHeaders({ Cookie: 'x' })).toBe(true);
    expect(carriesSecretHeaders({ 'PROXY-AUTHORIZATION': 'x' })).toBe(true);
    expect(carriesSecretHeaders({ 'X-Trace': 'x', Accept: 'y' })).toBe(false);
    expect(carriesSecretHeaders(undefined)).toBe(false);
    expect(carriesSecretHeaders({})).toBe(false);
  });
});

describe('sessionFetchWithRedirects — редиректы без утечки секретов', () => {
  it('редирект на другой origin отбрасывает Authorization/Cookie, сохраняет остальное', async () => {
    const { ses, calls } = fakeSession([
      { status: 302, location: 'https://mirror.example.net/stream' },
      { status: 200, body: 'final' },
    ]);
    const res = await sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/tracks/1', {
      method: 'GET',
      headers: SECRET_HEADERS,
    });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe('https://mirror.example.net/stream');
    expect(calls[1].init.headers?.Authorization).toBeUndefined();
    expect(calls[1].init.headers?.Cookie).toBeUndefined();
    expect(calls[1].init.headers?.['X-Trace']).toBe('keep-me');
  });

  it('редирект на том же origin сохраняет секреты', async () => {
    const { ses, calls } = fakeSession([
      { status: 301, location: 'https://api-v2.soundcloud.com/tracks/2' },
      { status: 200, body: 'final' },
    ]);
    await sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/tracks/1', {
      method: 'GET',
      headers: SECRET_HEADERS,
    });
    expect(calls[1].init.headers?.Authorization).toBe(SECRET_HEADERS.Authorization);
    expect(calls[1].init.headers?.Cookie).toBe(SECRET_HEADERS.Cookie);
  });

  it('https→http понижение запрещено, секрет не уходит', async () => {
    const { ses, calls } = fakeSession([
      { status: 302, location: 'http://api-v2.soundcloud.com/tracks/2' },
    ]);
    await expect(
      sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/tracks/1', {
        method: 'GET',
        headers: SECRET_HEADERS,
      })
    ).rejects.toThrow(/https→http/);
    expect(calls).toHaveLength(1);
  });

  it('303 переводит в GET и отбрасывает тело', async () => {
    const { ses, calls } = fakeSession([
      { status: 303, location: 'https://api-v2.soundcloud.com/result' },
      { status: 200, body: 'final' },
    ]);
    await sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/submit', {
      method: 'POST',
      headers: SECRET_HEADERS,
      body: '{"a":1}',
    });
    expect(calls[1].init.method).toBe('GET');
    expect(calls[1].init.body).toBeUndefined();
  });

  it('мусорный Location не отправляется дальше — бросаем ошибку, секрет не уходит', async () => {
    const { ses, calls } = fakeSession([{ status: 302, location: 'https://exa mple.com/' }]);
    await expect(
      sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/tracks/1', {
        method: 'GET',
        headers: SECRET_HEADERS,
      })
    ).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });

  it('бесконечная цепочка редиректов ограничена — без утечки и без зависания', async () => {
    const { ses, calls } = fakeSession([
      { status: 302, location: 'https://api-v2.soundcloud.com/loop' },
    ]);
    const res = await sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/loop', {
      method: 'GET',
      headers: SECRET_HEADERS,
    });
    // 1 исходный + MAX_HOPS редиректов, затем отдаём ответ как есть
    expect(calls.length).toBe(6);
    expect(res.status).toBe(302);
  });

  it('3xx без Location возвращается как есть, секреты дальше не отправляются', async () => {
    const { ses, calls } = fakeSession([{ status: 301 }]);
    const res = await sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/no-location', {
      method: 'GET',
      headers: SECRET_HEADERS,
    });
    expect(res.status).toBe(301);
    expect(calls).toHaveLength(1);
  });
});
