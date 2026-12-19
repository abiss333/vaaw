import http from 'node:http';
import https from 'node:https';
import type { Agent } from 'node:http';
import { SOUNDCLOUD_USER_AGENT } from './httpClient';

function isAllowedMediaHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'sndcdn.com' ||
    lower.endsWith('.sndcdn.com') ||
    lower === 'soundcloud.com' ||
    lower.endsWith('.soundcloud.com') ||
    lower === 'soundcloud.cloud' ||
    lower.endsWith('.soundcloud.cloud')
  );
}

export function rewriteM3u8Playlist(
  playlistText: string,
  playlistUrl: string,
  relayOrigin: string,
  useGeoBypass: boolean
): string {
  const modeParam = useGeoBypass ? 'bypass' : 'primary';
  const wrapSegmentUrl = (rawRef: string): string => {
    const resolved = new URL(rawRef.trim(), playlistUrl).toString();
    return `${relayOrigin}/stream?mode=${modeParam}&url=${encodeURIComponent(resolved)}`;
  };

  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." attributes inside #EXT-X-KEY / #EXT-X-MAP / #EXT-X-MEDIA
        return line.replace(/URI="([^"]+)"/g, (_m, uriValue: string) => {
          try {
            return `URI="${wrapSegmentUrl(uriValue)}"`;
          } catch {
            return `URI="${uriValue}"`;
          }
        });
      }
      try {
        return wrapSegmentUrl(trimmed);
      } catch {
        return line;
      }
    })
    .join('\n');
}

export class MediaRelayServer {
  private server: http.Server | null = null;
  private port: number | null = null;
  private startPromise: Promise<number> | null = null;

  constructor(
    private getPrimaryAgent: () => Agent | undefined,
    private getGeoBypassAgent: () => Agent | undefined
  ) {}

  async ensureStarted(): Promise<number> {
    if (this.port !== null && this.server) return this.port;
    if (this.startPromise) return this.startPromise;

    this.startPromise = new Promise<number>((resolve, reject) => {
      const server = http.createServer((req, res) => {
        void this.handleRequest(req, res);
      });
      server.once('error', (err) => {
        this.startPromise = null;
        reject(err);
      });
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const assignedPort = typeof addr === 'object' && addr ? addr.port : 0;
        this.server = server;
        this.port = assignedPort;
        this.startPromise = null;
        resolve(assignedPort);
      });
    });

    return this.startPromise;
  }

  async wrapUrl(targetUrl: string, useGeoBypass: boolean): Promise<string> {
    const port = await this.ensureStarted();
    const mode = useGeoBypass ? 'bypass' : 'primary';
    return `http://127.0.0.1:${port}/stream?mode=${mode}&url=${encodeURIComponent(targetUrl)}`;
  }

  private async handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      const parsedReq = new URL(req.url || '/', 'http://127.0.0.1');
      if (parsedReq.pathname !== '/stream') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const targetRaw = parsedReq.searchParams.get('url');
      if (!targetRaw) {
        res.writeHead(400);
        res.end('Missing url');
        return;
      }

      const targetUrl = new URL(targetRaw);
      if (
        (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') ||
        !isAllowedMediaHost(targetUrl.hostname)
      ) {
        res.writeHead(403);
        res.end('Forbidden host');
        return;
      }

      const mode = parsedReq.searchParams.get('mode') || 'primary';
      const agent =
        mode === 'bypass'
          ? this.getGeoBypassAgent() || this.getPrimaryAgent()
          : this.getPrimaryAgent();

      this.proxyUpstream(targetUrl.toString(), req, res, agent, mode === 'bypass', 4);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(502);
      }
      res.end(err instanceof Error ? err.message : 'Relay error');
    }
  }

  /**
   * Разрешён ли редирект апстрима: только http/https, та же https-схема (без понижения)
   * и только хосты из allow-list. Чистая функция — покрыта тестами.
   */
  static resolveRedirect(upstreamUrl: string, location: string): URL | null {
    let next: URL | null = null;
    try {
      next = new URL(location, upstreamUrl);
    } catch {
      return null;
    }
    const current = new URL(upstreamUrl);
    if (next.protocol !== 'https:' && next.protocol !== 'http:') return null;
    if (current.protocol === 'https:' && next.protocol === 'http:') return null;
    if (!isAllowedMediaHost(next.hostname)) return null;
    return next;
  }

  private proxyUpstream(
    upstreamUrl: string,
    clientReq: http.IncomingMessage,
    clientRes: http.ServerResponse,
    agent: Agent | undefined,
    useGeoBypass: boolean,
    redirectsLeft: number
  ): void {
    const parsed = new URL(upstreamUrl);
    const transport = parsed.protocol === 'https:' ? https : http;
    const headers: Record<string, string> = {
      'User-Agent': SOUNDCLOUD_USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
    };
    if (clientReq.headers.range) {
      headers.Range = String(clientReq.headers.range);
    }

    const upReq = transport.request(
      parsed,
      {
        method: clientReq.method === 'HEAD' ? 'HEAD' : 'GET',
        headers,
        agent,
        timeout: 20000,
      },
      (upRes) => {
        const status = upRes.statusCode ?? 502;
        const location = upRes.headers.location;
        if (location && [301, 302, 303, 307, 308].includes(status) && redirectsLeft > 0) {
          upRes.resume();
          // Редирект принимаем только в пределах allow-list'а и только без понижения https→http:
          // иначе allow-list первого хоста обходится через Location на произвольный хост.
          const validated = MediaRelayServer.resolveRedirect(upstreamUrl, location);
          if (!validated) {
            if (!clientRes.headersSent) clientRes.writeHead(502);
            clientRes.end('Redirect target is not allowed');
            return;
          }
          this.proxyUpstream(validated.toString(), clientReq, clientRes, agent, useGeoBypass, redirectsLeft - 1);
          return;
        }

        const contentType = String(upRes.headers['content-type'] || '');
        const isPlaylist =
          contentType.includes('mpegurl') || parsed.pathname.toLowerCase().endsWith('.m3u8');

        if (isPlaylist && status >= 200 && status < 300) {
          const chunks: Buffer[] = [];
          upRes.on('data', (c: Buffer) => chunks.push(c));
          upRes.on('end', () => {
            if (clientRes.destroyed || clientRes.writableEnded) return;
            const rawText = Buffer.concat(chunks).toString('utf8');
            const relayOrigin = `http://127.0.0.1:${this.port}`;
            const rewritten = rewriteM3u8Playlist(rawText, upstreamUrl, relayOrigin, useGeoBypass);
            const buf = Buffer.from(rewritten, 'utf8');
            clientRes.writeHead(200, {
              'Content-Type': contentType || 'application/vnd.apple.mpegurl',
              'Content-Length': String(buf.length),
              'Cache-Control': 'no-cache',
            });
            clientRes.end(buf);
          });
          return;
        }

        const outHeaders: http.OutgoingHttpHeaders = {};
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
          if (upRes.headers[h]) outHeaders[h] = upRes.headers[h];
        }
        clientRes.writeHead(status, outHeaders);
        upRes.pipe(clientRes);
      }
    );

    // Клиент (медиаплеер) отключился — отменяем upstream, чтобы не качать поток в никуда.
    clientRes.on('close', () => {
      if (!upReq.destroyed) upReq.destroy(new Error('Client connection closed'));
    });
    upReq.on('timeout', () => {
      upReq.destroy(new Error('Upstream media timeout'));
    });
    upReq.on('error', (err) => {
      if (clientRes.destroyed || clientRes.writableEnded) return;
      if (!clientRes.headersSent) {
        clientRes.writeHead(502);
      }
      clientRes.end(err.message);
    });
    upReq.end();
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    this.port = null;
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }
}
