/**
 * Last.fm: now playing + скрабблинг из main-процесса.
 *
 * - ключ и секрет API берутся только из build-конфига (scripts/generate-lastfm-config.mjs;
 *   файл собирается из env и не коммитится) — без них раздел в настройках скрыт;
 * - подпись запросов и ключ сессии живут только здесь; ключ сессии хранится
 *   в сторе шифртекстом safeStorage (см. store.setLastfmCredentials);
 * - запросы идут через net.fetch основного процесса — прокси приложения
 *   (defaultSession) применяется автоматически;
 * - неотправленные скрабблы лежат в локальной очереди стора и повторяются
 *   при следующем треке и при запуске, пока не уйдут или не сбросится вход.
 */
import { createHash } from 'node:crypto';
import { net } from 'electron';
import {
  normalizeLastfmScrobbleItem,
  normalizeLastfmTrackInfo,
  trimLastfmQueue,
  type LastfmScrobbleItem,
  type LastfmStatus,
  type LastfmTrackInfo,
} from '../shared/lastfm';
import { safeOpenExternal } from './openExternal';

const API_URL = 'https://ws.audioscrobbler.com/2.0/';
const AUTH_URL = 'https://www.last.fm/api/auth/';
const REQUEST_TIMEOUT_MS = 15_000;
/** Ожидание подтверждения входа: 60 попыток с интервалом 2 с = 2 минуты. */
const AUTH_POLL_ATTEMPTS = 60;
const AUTH_POLL_INTERVAL_MS = 2_000;
/** Один запрос track.scrobble принимает до 50 треков. */
const SCROBBLE_BATCH_SIZE = 50;
/** Last.fm: 14 — пользователь ещё не авторизовал токен; 9 — недействительный ключ сессии. */
const API_ERROR_TOKEN_NOT_AUTHORIZED = 14;
const API_ERROR_INVALID_SESSION_KEY = 9;

export interface LastfmBuildCreds {
  apiKey: string;
  apiSecret: string;
}

export interface LastfmStoreLike {
  getLastfmSessionKey(): string | null;
  setLastfmCredentials(sessionKey: string, username: string): void;
  clearLastfmCredentials(): void;
  getLastfmUsername(): string | undefined;
  getLastfmQueue(): LastfmScrobbleItem[];
  setLastfmQueue(queue: LastfmScrobbleItem[]): void;
}

export interface LastfmServiceDeps {
  fetchFn?: (url: string, init: { method: string; body: string; signal: AbortSignal }) => Promise<{ json(): Promise<unknown> }>;
  openExternal?: (url: string) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
  nowSec?: () => number;
  creds?: LastfmBuildCreds;
}

/** Ошибка API Last.fm с числовым кодом (или 'network' при недоступности сети). Ключей в сообщении нет. */
export class LastfmApiError extends Error {
  readonly code: number | string;
  constructor(code: number | string) {
    super(`Last.fm API error ${code}`);
    this.code = code;
  }
}

/** Build-конфиг из env сборки; отсутствует — пары нет, раздел скрыт. */
export function loadLastfmBuildCreds(): LastfmBuildCreds {
  try {
    // Сгенерированный модуль может отсутствовать — это штатный случай (локальная сборка без env).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('./lastfmBuildConfig') as { LASTFM_API_KEY?: unknown; LASTFM_API_SECRET?: unknown };
    return {
      apiKey: typeof mod.LASTFM_API_KEY === 'string' ? mod.LASTFM_API_KEY : '',
      apiSecret: typeof mod.LASTFM_API_SECRET === 'string' ? mod.LASTFM_API_SECRET : '',
    };
  } catch {
    return { apiKey: '', apiSecret: '' };
  }
}

/** Подпись запроса: md5 от конкатенации пар ключ+значение по алфавиту (без format и api_sig) + секрет. */
export function signLastfmParams(params: Record<string, string>, secret: string): string {
  const keys = Object.keys(params)
    .filter((key) => key !== 'format' && key !== 'api_sig')
    .sort();
  const payload = keys.map((key) => `${key}${params[key]}`).join('') + secret;
  return createHash('md5').update(payload, 'utf8').digest('hex');
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class LastfmService {
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly fetchFn: NonNullable<LastfmServiceDeps['fetchFn']>;
  private readonly openExternal: NonNullable<LastfmServiceDeps['openExternal']>;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly nowSec: () => number;

  private authPending = false;
  private authError: string | undefined;
  private flushing = false;
  private flushAgain = false;

  constructor(
    private readonly store: LastfmStoreLike,
    deps: LastfmServiceDeps = {},
  ) {
    const creds = deps.creds ?? loadLastfmBuildCreds();
    this.apiKey = creds.apiKey;
    this.apiSecret = creds.apiSecret;
    this.fetchFn = deps.fetchFn ?? ((url, init) => net.fetch(url, init));
    this.openExternal = deps.openExternal ?? safeOpenExternal;
    this.sleep = deps.sleep ?? defaultSleep;
    this.nowSec = deps.nowSec ?? (() => Math.floor(Date.now() / 1000));
  }

  isConfigured(): boolean {
    return this.apiKey.length > 0 && this.apiSecret.length > 0;
  }

  private sessionKey(): string | null {
    return this.store.getLastfmSessionKey();
  }

  isConnected(): boolean {
    return this.sessionKey() !== null;
  }

  getStatus(): LastfmStatus {
    const username = this.store.getLastfmUsername();
    return {
      configured: this.isConfigured(),
      connected: this.isConfigured() && this.sessionKey() !== null,
      ...(username ? { username } : {}),
      authPending: this.authPending,
      ...(this.authError ? { authError: this.authError } : {}),
    };
  }

  /** Начать вход: токен → браузер → опрос сессии. Возвращает статус сразу; ход виден через getStatus. */
  connect(): LastfmStatus {
    if (!this.isConfigured()) {
      this.authError = 'not_configured';
      return this.getStatus();
    }
    if (this.authPending) return this.getStatus();
    this.authPending = true;
    this.authError = undefined;
    void this.runAuthFlow().finally(() => {
      this.authPending = false;
    });
    return this.getStatus();
  }

  disconnect(): LastfmStatus {
    this.store.clearLastfmCredentials();
    this.authError = undefined;
    return this.getStatus();
  }

  private async runAuthFlow(): Promise<void> {
    try {
      const tokenData = await this.apiCall('auth.getToken', { api_key: this.apiKey }, false);
      const token = (tokenData as { token?: unknown }).token;
      if (typeof token !== 'string' || !token) throw new LastfmApiError('bad_response');
      await this.openExternal(`${AUTH_URL}?api_key=${encodeURIComponent(this.apiKey)}&token=${encodeURIComponent(token)}`);
      for (let attempt = 0; attempt < AUTH_POLL_ATTEMPTS; attempt++) {
        if (attempt > 0) await this.sleep(AUTH_POLL_INTERVAL_MS);
        try {
          const sessionData = await this.apiCall('auth.getSession', { api_key: this.apiKey, token }, true);
          const session = (sessionData as { session?: { key?: unknown; name?: unknown } }).session;
          const key = session?.key;
          const name = session?.name;
          if (typeof key !== 'string' || !key || typeof name !== 'string' || !name) {
            throw new LastfmApiError('bad_response');
          }
          this.store.setLastfmCredentials(key, name);
          this.authError = undefined;
          void this.flushQueue();
          return;
        } catch (err) {
          if (err instanceof LastfmApiError && err.code === API_ERROR_TOKEN_NOT_AUTHORIZED) continue;
          throw err;
        }
      }
      this.authError = 'auth_timeout';
    } catch (err) {
      this.authError = err instanceof LastfmApiError ? String(err.code) : 'network';
      console.warn('[driftune] Last.fm: вход не завершён', this.authError);
    }
  }

  /** «Сейчас играет»: без подключения игнорируется, ошибки глотаются (не критично для звучания). */
  async nowPlaying(raw: unknown): Promise<boolean> {
    const info = normalizeLastfmTrackInfo(raw);
    if (!info || !this.isConnected()) return false;
    try {
      const params: Record<string, string> = {
        artist: info.artist,
        track: info.track,
        ...(info.album ? { album: info.album } : {}),
        ...(info.durationSec > 0 ? { duration: String(info.durationSec) } : {}),
      };
      await this.apiCall('track.updateNowPlaying', params, true);
      return true;
    } catch (err) {
      console.warn('[driftune] Last.fm: now playing не ушёл', err instanceof LastfmApiError ? err.code : 'network');
      return false;
    }
  }

  /** Поставить скраббл в очередь и попытаться отправить. Без подключения — молча теряем (не копим). */
  async scrobble(raw: unknown): Promise<boolean> {
    const item = normalizeLastfmScrobbleItem(raw, this.nowSec());
    if (!item || !this.isConnected()) return false;
    const queue = trimLastfmQueue([...this.store.getLastfmQueue(), item]);
    this.store.setLastfmQueue(queue);
    void this.flushQueue();
    return true;
  }

  /** Отправить накопленное пачками по 50; транзиентный сбой оставляет очередь для повтора. */
  async flushQueue(): Promise<void> {
    if (this.flushing) {
      this.flushAgain = true;
      return;
    }
    if (!this.isConnected()) return;
    this.flushing = true;
    try {
      for (;;) {
        const queue = this.store.getLastfmQueue();
        if (queue.length === 0) break;
        const batch = queue.slice(0, SCROBBLE_BATCH_SIZE);
        try {
          await this.sendScrobbleBatch(batch);
        } catch (err) {
          const code = err instanceof LastfmApiError ? err.code : 'network';
          if (code === API_ERROR_INVALID_SESSION_KEY) {
            // Ключ сессии мёртв: очередь этого аккаунта больше не нужна, вход сбрасываем.
            console.warn('[driftune] Last.fm: ключ сессии недействителен, вход сброшен');
            this.store.clearLastfmCredentials();
          } else {
            console.warn('[driftune] Last.fm: очередь скрабблов ждёт повтора', code);
          }
          break;
        }
        this.store.setLastfmQueue(queue.slice(batch.length));
      }
    } finally {
      this.flushing = false;
      if (this.flushAgain) {
        this.flushAgain = false;
        void this.flushQueue();
      }
    }
  }

  private async sendScrobbleBatch(batch: LastfmScrobbleItem[]): Promise<void> {
    const params: Record<string, string> = {};
    batch.forEach((item, i) => {
      params[`artist[${i}]`] = item.artist;
      params[`track[${i}]`] = item.track;
      params[`timestamp[${i}]`] = String(item.timestamp);
      if (item.album) params[`album[${i}]`] = item.album;
      if (item.durationSec > 0) params[`duration[${i}]`] = String(item.durationSec);
    });
    await this.apiCall('track.scrobble', params, true);
  }

  private async apiCall(method: string, params: Record<string, string>, signed: boolean): Promise<Record<string, unknown>> {
    const body: Record<string, string> = { method, format: 'json', ...params };
    if (signed) {
      const sessionKey = this.sessionKey();
      if (!sessionKey && method !== 'auth.getSession') throw new LastfmApiError('no_session');
      if (sessionKey) body.sk = sessionKey;
      body.api_sig = signLastfmParams(body, this.apiSecret);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response: { json(): Promise<unknown> };
    try {
      response = await this.fetchFn(API_URL, {
        method: 'POST',
        body: new URLSearchParams(body).toString(),
        signal: controller.signal,
      });
    } catch {
      throw new LastfmApiError('network');
    } finally {
      clearTimeout(timer);
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new LastfmApiError('bad_response');
    }
    if (!data || typeof data !== 'object') throw new LastfmApiError('bad_response');
    const errCode = (data as { error?: unknown }).error;
    if (typeof errCode === 'number') throw new LastfmApiError(errCode);
    return data as Record<string, unknown>;
  }
}

export type { LastfmTrackInfo };
