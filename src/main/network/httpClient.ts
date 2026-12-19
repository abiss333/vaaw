import { directLookup } from './dnsFallback';
import http from 'node:http';
import https from 'node:https';
import type { Agent } from 'node:http';

export const SOUNDCLOUD_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

export const SOUNDCLOUD_SEC_CH_UA =
  '"Chromium";v="130", "Google Chrome";v="130", "Not?A_Brand";v="99"';

export interface HttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  json<T = unknown>(): T;
}

export interface HttpRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
  headers?: Record<string, string>;
  body?: string | Buffer;
  agent?: Agent;
  timeoutMs?: number;
  maxRedirects?: number;
}

/** Заголовки, которые нельзя передавать на другой origin при редиректе (токен аккаунта/куки). */
export const SECRET_HEADER_NAMES = new Set(['authorization', 'cookie', 'proxy-authorization']);

function stripSecretHeaders(headers: Record<string, string> | undefined): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (SECRET_HEADER_NAMES.has(key.toLowerCase())) continue;
    next[key] = value;
  }
  return next;
}

export interface RedirectDecision {
  nextUrl: string;
  headers: Record<string, string>;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
}

/**
 * Решение по редиректу: понижение https→http запрещено; при смене origin секретные
 * заголовки выбрасываются. Чистая функция — покрыта юнит-тестами.
 */
export function prepareRedirect(
  urlStr: string,
  status: number,
  location: string,
  options: HttpRequestOptions
): RedirectDecision {
  const fromUrl = new URL(urlStr);
  const next = new URL(location, urlStr); // бросит на мусорном Location — отклонится как редирект
  if (fromUrl.protocol === 'https:' && next.protocol === 'http:') {
    throw new Error(
      `Redirect blocked: https→http downgrade (${fromUrl.host} → ${next.host})`
    );
  }
  const headers =
    next.origin !== fromUrl.origin
      ? stripSecretHeaders(options.headers)
      : { ...(options.headers ?? {}) };
  const method = status === 303 ? 'GET' : options.method ?? 'GET';
  return { nextUrl: next.toString(), headers, method };
}

export function httpRequest(urlStr: string, options: HttpRequestOptions = {}): Promise<HttpResponse> {
  const {
    method = 'GET',
    headers = {},
    body,
    agent,
    timeoutMs = 15000,
    maxRedirects = 5,
  } = options;

  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;

    const reqHeaders: Record<string, string> = {
      'User-Agent': SOUNDCLOUD_USER_AGENT,
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      ...headers,
    };

    if (body !== undefined && !reqHeaders['Content-Length']) {
      reqHeaders['Content-Length'] = String(Buffer.byteLength(body, 'utf8'));
    } else if (body === undefined && (method === 'PUT' || method === 'POST' || method === 'DELETE')) {
      if (!reqHeaders['Content-Length'] && !reqHeaders['content-length']) {
        reqHeaders['Content-Length'] = '0';
      }
    }

    const req = transport.request(
      parsed,
      {
        method,
        headers: reqHeaders,
        agent,
        ...(agent ? {} : { lookup: directLookup }),
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (location && [301, 302, 303, 307, 308].includes(status) && maxRedirects > 0) {
          res.resume();
          try {
            const decision = prepareRedirect(urlStr, status, location, { ...options, headers: options.headers ?? {}, method });
            httpRequest(decision.nextUrl, {
              ...options,
              headers: decision.headers,
              method: decision.method,
              body: decision.method === 'GET' ? undefined : body,
              maxRedirects: maxRedirects - 1,
            })
              .then(resolve)
              .catch(reject);
          } catch (err) {
            reject(err instanceof Error ? err : new Error('Redirect blocked'));
          }
          return;
        }

        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status,
            headers: res.headers,
            body: text,
            json<T = unknown>() {
              return JSON.parse(text) as T;
            },
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Request timeout (${timeoutMs}ms): ${parsed.hostname}`));
    });
    req.on('error', reject);

    if (body !== undefined) {
      req.write(body, 'utf8');
    }
    req.end();
  });
}
