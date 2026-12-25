/**
 * webBridge.fetch: недоверенный адрес не уходит с секретом, а редиректы смены
 * origin отбрасывают Authorization/Cookie — как в httpClient.prepareRedirect.
 */
import { describe, expect, it, vi } from 'vitest';

const electronState = vi.hoisted(() => ({ ses: null as unknown }));

vi.mock('electron', () => ({
  BrowserWindow: class {},
  session: {
    fromPartition: () => electronState.ses ?? {},
    defaultSession: {},
  },
}));

import { carriesSecretHeaders, sessionFetchWithRedirects, SoundCloudWebBridge,
  WEB_BRIDGE_HTTP_TIMEOUT_MS } from '../src/main/soundcloud/webBridge';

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


describe('sessionFetchWithRedirects — тайм-аут и 429', () => {
  it('зависший ses.fetch отклоняется по тайм-ауту, а не ждёт вечно', async () => {
    vi.useFakeTimers();
    try {
      const ses = {
        fetch: () => new Promise<Response>(() => {}),
      } as unknown as Electron.Session;
      const pending = sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/tracks/1', { method: 'GET' });
      const assertion = expect(pending).rejects.toThrow(/аймаут/);
      await vi.advanceTimersByTimeAsync(WEB_BRIDGE_HTTP_TIMEOUT_MS + 1000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('429 с retry-after: ждёт паузу и повторяет один раз', async () => {
    let n = 0;
    const ses = {
      fetch: async () => {
        n += 1;
        if (n === 1) {
          return new Response('rate', { status: 429, headers: new Headers({ 'retry-after': '0' }) });
        }
        return new Response('ok', { status: 200, headers: new Headers() });
      },
    } as unknown as Electron.Session;
    const res = await sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/tracks/1', { method: 'GET' });
    expect(res.status).toBe(200);
    expect(n).toBe(2); // исходный запрос + один повтор после паузы
  });

  it('дважды подряд 429 — возвращает 429 без бесконечных повторов', async () => {
    let n = 0;
    const ses = {
      fetch: async () => {
        n += 1;
        return new Response('rate', { status: 429, headers: new Headers({ 'retry-after': '0' }) });
      },
    } as unknown as Electron.Session;
    const res = await sessionFetchWithRedirects(ses, 'https://api-v2.soundcloud.com/tracks/1', { method: 'GET' });
    expect(res.status).toBe(429);
    expect(n).toBe(2); // исходный запрос + один повтор
  });
});

describe('SoundCloudWebBridge.fetch — пул не более 4 одновременных запросов', () => {
  it('шестая задача ждёт освобождения слота', async () => {
    let active = 0;
    let peak = 0;
    const releases: Array<() => void> = [];
    electronState.ses = {
      fetch: () => new Promise<Response>((resolve) => {
        active += 1;
        peak = Math.max(peak, active);
        releases.push(() => {
          active -= 1;
          resolve(new Response('ok', { status: 200, headers: new Headers() }));
        });
      }),
    };
    const bridge = new SoundCloudWebBridge(() => null, () => null, () => null);
    const runs = Array.from({ length: 6 }, () =>
      bridge.fetch('https://example.com/api', { method: 'GET' })
    );
    // Дать микрозадачам прогреться
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    expect(peak).toBeLessThanOrEqual(4);
    expect(active).toBe(4);
    while (releases.length > 0) {
      releases.shift()!();
      await new Promise((r) => setImmediate(r));
    }
    const results = await Promise.all(runs);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(peak).toBeLessThanOrEqual(4);
  });
});
