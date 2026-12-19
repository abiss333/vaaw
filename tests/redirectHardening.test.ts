/**
 * Редиректы без утечки секретов: httpClient выбрасывает Authorization/Cookie при смене
 * origin и запрещает https→http; медиареле принимает редиректы только внутри allow-list.
 * Интеграционные проверки — на локальных http-серверах (DNS подменяется агентом).
 */
import { afterEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import { MediaRelayServer } from '../src/main/network/mediaRelay';
import { httpRequest, prepareRedirect } from '../src/main/network/httpClient';

const SECRET = 'OAuth secret-token-123';

function listen(server: http.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr !== 'object') return reject(new Error('no addr'));
      resolve(addr.port);
    });
  });
}

describe('prepareRedirect', () => {
  it('выбрасывает Authorization/Cookie/Proxy-Authorization при смене origin, сохраняет остальное', () => {
    const decision = prepareRedirect(
      'https://api.soundcloud.com/tracks/1',
      302,
      'https://cdn.example.com/asset.bin',
      { headers: { Authorization: SECRET, Cookie: 'session=abc', 'Proxy-Authorization': 'Basic x', 'X-Trace': 'keep' } }
    );
    expect(decision.nextUrl).toBe('https://cdn.example.com/asset.bin');
    expect(decision.headers.Authorization).toBeUndefined();
    expect(decision.headers.Cookie).toBeUndefined();
    expect(decision.headers['Proxy-Authorization']).toBeUndefined();
    expect(decision.headers['X-Trace']).toBe('keep');
  });

  it('сохраняет секреты на том же origin и не доверяет неизвестным полям', () => {
    const decision = prepareRedirect(
      'https://api.soundcloud.com/a',
      307,
      'https://api.soundcloud.com/b',
      { method: 'PUT', headers: { Authorization: SECRET } }
    );
    expect(decision.headers.Authorization).toBe(SECRET);
    expect(decision.method).toBe('PUT');
  });

  it('запрещает понижение https→http даже на тот же хост', () => {
    expect(() =>
      prepareRedirect('https://api.soundcloud.com/a', 301, 'http://api.soundcloud.com/b', {})
    ).toThrow(/https→http/);
  });

  it('303 переводит в GET', () => {
    const decision = prepareRedirect('https://a.com/x', 303, 'https://a.com/y', { method: 'POST', headers: {} });
    expect(decision.method).toBe('GET');
  });

  it('битый Location отклоняется', () => {
    expect(() => prepareRedirect('https://a.com/x', 302, 'http://[::1', {})).toThrow();
  });
});

describe('httpRequest — редиректы end-to-end', () => {
  const servers: http.Server[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
  });

  it('не пересылает токен на другой origin через редирект', async () => {
    let captured: http.IncomingHttpHeaders = {};
    const target = http.createServer((req, res) => {
      captured = req.headers;
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
    });
    servers.push(target);
    const targetPort = await listen(target);

    const redirector = http.createServer((_req, res) => {
      res.writeHead(302, { location: `http://127.0.0.1:${targetPort}/stolen` });
      res.end();
    });
    servers.push(redirector);
    const redirectPort = await listen(redirector);

    const response = await httpRequest(`http://127.0.0.1:${redirectPort}/start`, {
      headers: { Authorization: SECRET, Cookie: 'session=abc', 'X-Trace': 'keep' },
    });
    expect(response.status).toBe(200);
    expect(captured.authorization).toBeUndefined();
    expect(captured.cookie).toBeUndefined();
    expect(captured['x-trace']).toBe('keep');
  });
});

describe('MediaRelayServer.resolveRedirect', () => {
  it('разрешает редирект внутри allow-list (sndcdn → sndcdn)', () => {
    const next = MediaRelayServer.resolveRedirect('https://a-cf.sndcdn.com/track.mp3', 'https://i1.sndcdn.com/track2.mp3');
    expect(next?.hostname).toBe('i1.sndcdn.com');
  });

  it('отклоняет редирект на хост вне allow-list', () => {
    expect(MediaRelayServer.resolveRedirect('https://a-cf.sndcdn.com/track.mp3', 'https://evil.example.com/x')).toBeNull();
  });

  it('отклоняет понижение https→http', () => {
    expect(MediaRelayServer.resolveRedirect('https://a-cf.sndcdn.com/track.mp3', 'http://i1.sndcdn.com/track2.mp3')).toBeNull();
  });

  it('отклоняет мусорный Location', () => {
    expect(MediaRelayServer.resolveRedirect('https://a-cf.sndcdn.com/track.mp3', 'http://[::1')).toBeNull();
  });

  it('по HTTP-треку редирект на другой http-хост вне списка тоже запрещён', () => {
    expect(MediaRelayServer.resolveRedirect('http://a-cf.sndcdn.com/track.mp3', 'http://127.0.0.1:8080/x')).toBeNull();
  });
});

describe('MediaRelayServer — живой редирект и обрыв клиента (локально, DNS→127.0.0.1)', () => {
  const servers: http.Server[] = [];
  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => new Promise<void>((r) => s.close(() => r()))));
  });

  // Весь DNS резолвим в 127.0.0.1 — так sndcdn.com "существует" только в тестовой песочнице.
  // Node вызывает lookup с { all: true } и ждёт массив адресов — отдаём и так, и так.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const loopbackLookup = ((_hostname: string, options: { all?: boolean }, cb: (...args: any[]) => void) => {
    if (options?.all) cb(null, [{ address: '127.0.0.1', family: 4 }]);
    else cb(null, '127.0.0.1', 4);
  }) as never;
  const loopbackAgent = new http.Agent({ lookup: loopbackLookup } as never) as unknown as import('node:http').Agent;

  it('редирект на хост вне allow-list → 502, чужой хост не дергается', async () => {
    let evilHits = 0;
    const evil = http.createServer((_req, res) => { evilHits += 1; res.end('pwned'); });
    servers.push(evil);
    const evilPort = await listen(evil);

    const redirector = http.createServer((_req, res) => {
      res.writeHead(302, { location: `http://evil.example.com:${evilPort}/x` });
      res.end();
    });
    servers.push(redirector);
    const redirectPort = await listen(redirector);

    const relay = new MediaRelayServer(() => loopbackAgent, () => loopbackAgent);
    await relay.ensureStarted();
    try {
      const listenPort = (relay as unknown as { port: number }).port;
      const status = await new Promise<number>((resolve, reject) => {
        http
          .get(`http://127.0.0.1:${listenPort}/stream?mode=primary&url=${encodeURIComponent(`http://sndcdn.com:${redirectPort}/track`)}`, (res) => {
            res.resume();
            res.on('end', () => resolve(res.statusCode ?? 0));
          })
          .on('error', reject);
      });
      expect(status).toBe(502);
      expect(evilHits).toBe(0);
    } finally {
      await relay.stop();
    }
  });

  it('обрыв клиента глушит upstream-запрос (поток в никуда не качается)', async () => {
    let upstreamClosed = false;
    const slow = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.write(Buffer.from('a'.repeat(1024)));
      res.on('close', () => { upstreamClosed = true; });
      // Поток никогда не завершаем сами — ждём, пока реле отменит запрос.
    });
    servers.push(slow);
    const slowPort = await listen(slow);

    const relay = new MediaRelayServer(() => loopbackAgent, () => loopbackAgent);
    await relay.ensureStarted();
    try {
      const listenPort = (relay as unknown as { port: number }).port;
      await new Promise<void>((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${listenPort}/stream?mode=primary&url=${encodeURIComponent(`http://sndcdn.com:${slowPort}/big`)}`,
          (res) => {
            res.once('data', () => {
              // Клиент получил первый кусок и оборвал соединение.
              req.destroy();
              resolve();
            });
          }
        );
        req.on('error', () => resolve());
        req.setTimeout(5000, () => reject(new Error('relay did not stream anything')));
      });
      // Даём реле время дёрнуть upstream.destroy() по clientRes 'close'.
      const deadline = Date.now() + 3000;
      while (!upstreamClosed && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(upstreamClosed).toBe(true);
    } finally {
      await relay.stop();
    }
  });
});
