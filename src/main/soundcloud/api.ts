import { changedProfileFields, normalizeProfileEdit, type ProfileEditFields } from '../../shared/profileEdit';
import { t } from '../../i18n';
import { decodeProfileImage, prepareVisualUpload, profileImageKey, type ProfileImageKind } from './profileImages';
import type { Agent } from 'node:http';
import type {
  PaginatedResult,
  ScComment,
  ScConversation,
  ScLikedTrackEntry,
  ScMessage,
  ScNotificationFilter,
  ScNotificationItem,
  ScPlayHistoryEntry,
  ScPlaylist,
  ScRecommendationsBundle,
  ScSelectionCard,
  ScSelectionSection,
  ScStreamItem,
  ScTrack,
  ScTranscoding,
  ScUser,
  ScUserProfileData,
  ScWaveformData,
  SearchResultBundle,
  StreamResolveOptions,
  StreamResolveResult,
  TrackLyricsResult,
} from '../../shared/types';
import {
  analyzeTrackDescription,
  cleanTrackQueryForLyrics,
  parseLrcLyrics,
  extractTimedLrcFromDescription,
  pickBestLrclibHit,
} from '../../shared/lyrics';
import {
  buildBilingualSearchQueries,
  stripSearchHashtags,
} from '../../shared/translit';
import { resolveColdStartFallback } from '../../shared/coldStart';
import {
  buildWaveSearchQueries,
  classifyWaveTrack,
  waveHasCustomFilter,
  dedupeAndRankWaveTracks,
  dedupeTrackList,
  normalizeTitleCore,
  type ScoredCandidateInput,
  type WaveGenerationParams,
  type WaveGenerationResult,
} from '../../shared/wave';
import { httpRequest, SOUNDCLOUD_USER_AGENT } from '../network/httpClient';
import { isTrustedSoundCloudUrl, safeSoundCloudUrlHost, untrustedUrlError } from '../../shared/soundcloudUrl';
import { attachmentFromTrack, normalizeTrackPermalink, parseMessageTrackAttachment, withParsedTrackAttachment } from '../../shared/messageTrack';
import type { ClientIdService } from './clientId';

const API_BASE = 'https://api-v2.soundcloud.com';
const FOLLOWS_SIGNATURE_SECRET = '5Dpr3ubBw8LFtbvQcd4Hx6hU';
const FOLLOWS_SIGNATURE_VERSION = '1';

export type SessionFetchFn = (
  url: string,
  init: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    headers?: Record<string, string>;
    body?: string;
  }
) => Promise<{ status: number; body: string }>;

function isCaptchaCancelledError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      (('captchaCancelled' in err && (err as { captchaCancelled?: boolean }).captchaCancelled) ||
        ('ipBlocked' in err && (err as { ipBlocked?: boolean }).ipBlocked))
  );
}


/**
 * SoundCloud web bundle follow signature algorithm (r(1347) + r(1348)):
 * sign(currentUserId, targetUserId, clientId, secret, userAgent)
 */
export function computeFollowSignature(
  currentUserId: number | string,
  targetUserId: number | string,
  clientId: string,
  userAgent = SOUNDCLOUD_USER_AGENT
): string {
  const uaParts = userAgent.split(/[ /]/);
  const uaPart = uaParts[uaParts[0].length % uaParts.length] || '';
  const raw =
    FOLLOWS_SIGNATURE_VERSION +
    FOLLOWS_SIGNATURE_SECRET +
    clientId +
    FOLLOWS_SIGNATURE_SECRET +
    String(targetUserId) +
    String(currentUserId) +
    uaPart;

  const utf8Bytes = encodeURIComponent(raw).replace(/%([0-9A-F]{2})/g, (_m, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );

  let hash = 7996111;
  for (let i = 0; i < utf8Bytes.length; i++) {
    hash = ((hash >> 1) + ((1 & hash) << 23)) + utf8Bytes.charCodeAt(i);
    hash &= 16777215;
  }
  return `${FOLLOWS_SIGNATURE_VERSION}:${hash.toString(16)}`;
}

export function selectPreferredTranscoding(
  transcodings: ScTranscoding[],
  preference: 'auto' | 'hls' | 'progressive' = 'auto',
  allowSnipped = false
): ScTranscoding | null {
  if (!transcodings || transcodings.length === 0) return null;

  const unencrypted = transcodings.filter(
    (t) => t.format?.protocol === 'hls' || t.format?.protocol === 'progressive'
  );
  if (unencrypted.length === 0) return null;

  const nonSnipped = unencrypted.filter((t) => !t.snipped);
  const pool = nonSnipped.length > 0 ? nonSnipped : allowSnipped ? unencrypted : [];
  if (pool.length === 0) return null;

  const sorted = [...pool].sort((a, b) => {
    if (a.snipped !== b.snipped) return a.snipped ? 1 : -1;

    const aProto = a.format?.protocol || '';
    const bProto = b.format?.protocol || '';

    if (preference === 'progressive') {
      if (aProto === 'progressive' && bProto !== 'progressive') return -1;
      if (bProto === 'progressive' && aProto !== 'progressive') return 1;
    } else if (preference === 'hls') {
      if (aProto === 'hls' && bProto !== 'hls') return -1;
      if (bProto === 'hls' && aProto !== 'hls') return 1;
    } else {
      const score = (t: ScTranscoding): number => {
        let s = t.quality === 'hq' ? 100 : 0;
        if (/aac_(?:256|320)|mp3_320/i.test(t.preset || '')) s += 20;
        if (t.format?.protocol === 'hls') s += 3;
        if (t.format?.protocol === 'progressive') s += 2;
        if (t.preset?.includes('aac_160')) s += 2;
        if (t.preset?.includes('mp3')) s += 1;
        return s;
      };
      return score(b) - score(a);
    }

    return 0;
  });

  return sorted[0] ?? null;
}

/**
 * Несколько лучших вариантов транскодирования (до limit), в приоритетном порядке.
 * Нужно, чтобы при недоступном прямом варианте не падать сразу в обход через ретранслятор:
 * сначала пробуем альтернативы (например, progressive вместо HLS) напрямую.
 */
export function selectPreferredTranscodings(
  transcodings: ScTranscoding[],
  preference: 'auto' | 'hls' | 'progressive' = 'auto',
  allowSnipped = false,
  limit = 3
): ScTranscoding[] {
  const best = selectPreferredTranscoding(transcodings, preference, allowSnipped);
  if (!best) return [];
  const rest = selectPreferredTranscoding(
    transcodings.filter((t) => t.url !== best.url),
    preference,
    allowSnipped
  );
  const candidates = [best];
  let _rest = rest;
  while (_rest && candidates.length < limit) {
    candidates.push(_rest);
    const pickedUrls = new Set(candidates.map((c) => c.url));
    _rest = selectPreferredTranscoding(
      transcodings.filter((t) => !pickedUrls.has(t.url)),
      preference,
      allowSnipped
    );
  }
  return candidates;
}

export function hasFullPlayableTranscoding(track: ScTrack | null | undefined): boolean {
  if (!track || track.policy === 'BLOCK' || track.policy === 'SNIP') return false;
  return Boolean(selectPreferredTranscoding(track.media?.transcodings || [], 'auto', false));
}

const VARIANT_TAG_WORDS = [
  'slowed',
  'reverb',
  'sped up',
  'speed up',
  'nightcore',
  '8d',
  'instrumental',
  'karaoke',
  'remix',
  'cover',
  'bass boosted',
  'live',
];

export function scoreMirrorCandidate(original: ScTrack, candidate: ScTrack): number {
  if (!candidate || candidate.id === original.id) return -1;
  if (!hasFullPlayableTranscoding(candidate)) return -1;

  const origTitle = normalizeTitleCore(original.title);
  const candTitle = normalizeTitleCore(candidate.title);
  if (!origTitle || !candTitle) return -1;

  const origArtist = (original.user?.username || '').toLowerCase().trim();
  const candArtist = (candidate.user?.username || '').toLowerCase().trim();
  const candFullBlob = `${candArtist} ${candidate.title.toLowerCase()}`;

  const origTokens = new Set(origTitle.split(' ').filter((w) => w.length >= 2));
  const candTokens = new Set(candTitle.split(' ').filter((w) => w.length >= 2));
  if (origTokens.size === 0 || candTokens.size === 0) return -1;

  let overlap = 0;
  for (const tok of origTokens) {
    if (candTokens.has(tok)) overlap++;
  }
  const titleSimilarity = overlap / Math.max(origTokens.size, 1);
  if (titleSimilarity < 0.55) return -1;

  const origDur = original.full_duration || original.duration || 0;
  const candDur = candidate.full_duration || candidate.duration || 0;
  const durationKnown = origDur >= 45000 && candDur >= 30000;
  const diffRatio = durationKnown ? Math.abs(candDur - origDur) / origDur : null;

  // Исполнитель: токены оригинального артиста должны встретиться в «исполнитель + название» зеркала.
  const artistTokens = origArtist ? origArtist.split(/\s+/).filter((w) => w.length >= 2) : [];
  const artistMatched =
    artistTokens.length > 0 && artistTokens.some((tok) => candFullBlob.includes(tok));

  // Без совпавшего исполнителя требуем И точное название, И почти ту же длительность —
  // иначе в зеркало попадает чужая одноимённая песня (чаще всего зарубежная версия
  // русского хита). Лучше тишина/30-сек отрывок, чем «не то».
  const exactTitle = candTitle === origTitle;
  if (!artistMatched) {
    if (!exactTitle) return -1;
    if (diffRatio === null || diffRatio > 0.12) return -1;
  }

  let score = titleSimilarity * 50;
  if (exactTitle) score += 20;
  if (artistMatched) score += 26;

  if (durationKnown && diffRatio !== null) {
    if (diffRatio <= 0.08) score += 25;
    else if (diffRatio <= 0.16) score += 10;
    else if (diffRatio > 0.35) score -= 25;
    else score -= 5;
  }

  // Penalize unwanted edits unless present in original title
  const origRawLower = (original.title || '').toLowerCase();
  const candRawLower = (candidate.title || '').toLowerCase();
  for (const word of VARIANT_TAG_WORDS) {
    if (candRawLower.includes(word) && !origRawLower.includes(word)) {
      score -= 28;
    }
  }

  if ((candidate.playback_count || 0) > 1000) score += 4;
  return score;
}

export interface SoundCloudBypassHooks {
  ensureSession?: (rejectedToken?: string) => Promise<void>;
  isAutoBypassEnabled?: () => boolean;
  ensureGeoBypassAgent?: () => Promise<Agent | undefined>;
  wrapRelayUrl?: (url: string, useGeoBypass: boolean) => Promise<string>;
  /**
   * Активен ли Electron session proxy (весь renderer идёт через профиль пользователя).
   * Тогда медиа и так ходит через прокси — локальный CDN-ретранслятор не используется
   * для основных путей (остаётся резервом на случай сбоя прокси / forceProxyRelay).
   */
  isSessionProxyActive?: () => boolean;
  getSessionCookieHeader?: () => Promise<string>;
  syncDatadomeSetCookie?: (setCookie: string | string[] | undefined) => Promise<void>;
}

export class SoundCloudApi {
  private pendingReads = new Map<string, Promise<unknown>>();
  private rejectedPublicToken: string | null = null;
  constructor(
    private clientIdService: ClientIdService,
    private getAgent: () => Agent | undefined,
    private getToken: () => string | null,
    private getSessionFetch?: () => SessionFetchFn | undefined,
    private onUserRefreshed?: (user: ScUser) => void,
    private bypassHooks?: SoundCloudBypassHooks
  ) {}

  private buildRequestUrl(pathOrUrl: string, clientId: string): URL {
    const url = new URL(pathOrUrl.startsWith('http') ? pathOrUrl : `${API_BASE}${pathOrUrl}`);
    // Always override client_id because next_href cursors can carry a stale client_id
    url.searchParams.set('client_id', clientId);
    if (url.hostname === 'api-v2.soundcloud.com') {
      if (!url.searchParams.has('app_version')) {
        url.searchParams.set('app_version', this.clientIdService.getAppVersion());
      }
      if (!url.searchParams.has('app_locale')) {
        url.searchParams.set('app_locale', 'en');
      }
    }
    return url;
  }

  private async request<T>(
    pathOrUrl: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
      body?: unknown;
      tokenOverride?: string;
      authScheme?: 'OAuth' | 'Bearer';
      retryOn401?: boolean;
      forceRefreshClientId?: boolean;
      useSessionFetchFallback?: boolean;
      preferSessionFetch?: boolean;
      omitAuth?: boolean;
      agentOverride?: Agent;
    } = {}
  ): Promise<T> {
    if ((options.method || 'GET') !== 'GET' || options.agentOverride || this.pendingReads.size >= 100) return this.performRequest<T>(pathOrUrl, options);
    // Share only active reads. No persistent response cache and never coalesce
    // writes or requests from different sessions.
    const key = JSON.stringify([this.getToken(), pathOrUrl, options]);
    const existing = this.pendingReads.get(key);
    if (existing) return existing as Promise<T>;
    const request = this.performRequest<T>(pathOrUrl, options).finally(() => {
      if (this.pendingReads.get(key) === request) this.pendingReads.delete(key);
    });
    this.pendingReads.set(key, request);
    return request;
  }

  private async performRequest<T>(
    pathOrUrl: string,
    options: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
      body?: unknown;
      tokenOverride?: string;
      authScheme?: 'OAuth' | 'Bearer';
      retryOn401?: boolean;
      forceRefreshClientId?: boolean;
      useSessionFetchFallback?: boolean;
      preferSessionFetch?: boolean;
      omitAuth?: boolean;
      agentOverride?: Agent;
    } = {}
  ): Promise<T> {
    const method = options.method || 'GET';
    const pathname = new URL(pathOrUrl, API_BASE).pathname;
    const publicRead = method === 'GET' && (
      /^\/(search(?:\/|$)|resolve$|tracks(?:\/|$))/.test(pathname) ||
      /^\/users\/[^/]+(?:\/(tracks|playlists|reposts))?$/.test(pathname)
    );
    // A rejected account must not stall public search, tracks and profiles.
    if (!publicRead && !options.omitAuth && options.tokenOverride === undefined && this.getToken() && this.bypassHooks?.ensureSession) {
      await this.bypassHooks.ensureSession();
    }
    const candidate = options.omitAuth ? null : (options.tokenOverride ?? this.getToken());
    const token = publicRead && options.tokenOverride === undefined && candidate === this.rejectedPublicToken ? null : candidate;
    const clientId = await this.clientIdService.getClientId(Boolean(options.forceRefreshClientId));
    const url = this.buildRequestUrl(pathOrUrl, clientId);
    // Секрет не должен уходить на чужой хост: адрес недоверенный → запрос с токеном не отправляем.
    // Публичные запросы без токена (omitAuth) работают как раньше.
    const urlTrusted = isTrustedSoundCloudUrl(url.toString());
    if (!urlTrusted && token) {
      console.warn(`[driftune] Блокировка запроса: недоверенный адрес (${safeSoundCloudUrlHost(url.toString())}), токен не отправлен`);
      throw untrustedUrlError(url.toString());
    }
    const scheme = options.authScheme || 'OAuth';
    const headers: Record<string, string> = {
      Origin: 'https://soundcloud.com',
      Referer: 'https://soundcloud.com/',
      Accept: 'application/json, text/javascript, */*; q=0.1',
    };
    if (token) {
      headers.Authorization = `${scheme} ${token}`;
    }

    let bodyStr: string | undefined;
    if (options.body !== undefined) {
      bodyStr = JSON.stringify(options.body);
      headers['Content-Type'] = 'application/json';
    }

    const unauthorized = async (): Promise<T> => {
      if (token && publicRead) {
        this.rejectedPublicToken = token;
        return this.request<T>(pathOrUrl, { ...options, omitAuth: true, retryOn401: false, forceRefreshClientId: false });
      }
      if (token && options.tokenOverride === undefined && this.bypassHooks?.ensureSession) {
        await this.bypassHooks.ensureSession(token);
        if (this.getToken() !== token) return this.request<T>(pathOrUrl, { ...options, retryOn401: false });
      }
      throw new Error(t('main.apiSessionExpired'));
    };

    const sesFetch = this.getSessionFetch?.();
    const preferSessionFetch = options.preferSessionFetch ?? false;

    // Only route directly through Electron web session when explicitly requested
    if (preferSessionFetch && sesFetch) {
      let sesRes: { status: number; body: string } | null = null;
      try {
        sesRes = await sesFetch(url.toString(), {
          method,
          headers,
          body: bodyStr,
        });
      } catch (err) {
        if (isCaptchaCancelledError(err)) {
          throw err;
        }
        sesRes = null;
      }

      if (sesRes) {
        if (sesRes.status >= 200 && sesRes.status < 300) {
          if (!sesRes.body.trim()) return undefined as T;
          return JSON.parse(sesRes.body) as T;
        }

        if (sesRes.status === 401 && token) return unauthorized();
        const isDataDomeChallenge =
          sesRes.status === 403 && sesRes.body.includes('captcha-delivery.com');
        if (
          (sesRes.status === 401 || (sesRes.status === 403 && !isDataDomeChallenge)) &&
          options.retryOn401 !== false &&
          !options.forceRefreshClientId
        ) {
          return this.request<T>(pathOrUrl, {
            ...options,
            retryOn401: false,
            forceRefreshClientId: true,
          });
        }

        if (sesRes.status === 401) return unauthorized();
        throw new Error(`SoundCloud API HTTP ${sesRes.status}: ${sesRes.body.slice(0, 180)}`);
      }
    }

    const requestHeaders = { ...headers };
    if (urlTrusted && this.bypassHooks?.getSessionCookieHeader) {
      // Куку Datadome прикрепляем только доверенному адресу — иначе значение утечёт на чужой хост.
      const cookieHdr = await this.bypassHooks.getSessionCookieHeader().catch(() => '');
      if (cookieHdr) {
        requestHeaders.Cookie = cookieHdr;
      }
    }

    const activeAgent = options.agentOverride ?? this.getAgent();
    const res = await httpRequest(url.toString(), {
      method,
      headers: requestHeaders,
      body: bodyStr,
      agent: activeAgent,
      timeoutMs: 15000,
    });

    if (res.headers['set-cookie'] && this.bypassHooks?.syncDatadomeSetCookie) {
      await this.bypassHooks.syncDatadomeSetCookie(res.headers['set-cookie']).catch(() => undefined);
    }

    if (res.status === 401 && token && publicRead) return unauthorized();
    if (res.status === 401 && token && !options.forceRefreshClientId && /invalid_client|invalid.{0,20}client[_ -]?id/i.test(res.body)) {
      return this.request<T>(pathOrUrl, { ...options, forceRefreshClientId: true, retryOn401: false });
    }
    if (res.status === 401 && token) {
      // A node-only rejection can still be accepted by the authenticated web
      // session. Try it once, not client-ID scraping for every stale token.
      if (sesFetch && !options.preferSessionFetch) {
        return this.request<T>(pathOrUrl, { ...options, preferSessionFetch: true, retryOn401: false });
      }
      return unauthorized();
    }
    const isDataDomeBlock = res.status === 403 && res.body.includes('captcha-delivery.com');

    if (
      (res.status === 401 || (res.status === 403 && !isDataDomeBlock)) &&
      options.retryOn401 !== false &&
      !options.forceRefreshClientId
    ) {
      return this.request<T>(pathOrUrl, {
        ...options,
        retryOn401: false,
        forceRefreshClientId: true,
      });
    }

    if (
      (res.status < 200 || res.status >= 300) &&
      (isDataDomeBlock || res.status === 401 || options.useSessionFetchFallback) &&
      sesFetch
    ) {
      try {
        const sesRes = await sesFetch(url.toString(), {
          method,
          headers,
          body: bodyStr,
        });
        if (sesRes.status >= 200 && sesRes.status < 300) {
          if (!sesRes.body.trim()) return undefined as T;
          return JSON.parse(sesRes.body) as T;
        }
        if (sesRes.status === 401) return unauthorized();
        throw new Error(`SoundCloud API HTTP ${sesRes.status}: ${sesRes.body.slice(0, 180)}`);
      } catch (sesErr) {
        // Respect the selected route; never retry outside its proxy on an IP block.
        throw sesErr;
      }
    }

    if (res.status === 401) return unauthorized();

    if (res.status < 200 || res.status >= 300) {
      throw new Error(`SoundCloud API HTTP ${res.status}: ${res.body.slice(0, 180)}`);
    }

    if (!res.body.trim()) {
      return undefined as T;
    }
    return res.json<T>();
  }

  private async collectPaginatedIds(
    firstPaths: string[],
    tokenOverride?: string,
    maxPages = 25
  ): Promise<number[]> {
    let page: { collection?: number[]; next_href?: string | null } | null = null;
    let lastFailure: unknown;
    for (const p of firstPaths) {
      try {
        page = await this.request<{ collection: number[]; next_href: string | null }>(p, {
          tokenOverride,
        });
        break;
      } catch (error) {
        lastFailure = error;
        if (error instanceof Error && /HTTP 401\b/.test(error.message)) throw error;
      }
    }
    if (!page) throw lastFailure || new Error(t('main.apiSyncFailed'));

    const seen = new Set<number>();
    for (const id of page.collection || []) {
      if (typeof id === 'number') seen.add(id);
    }

    for (let i = 0; page.next_href && i < maxPages; i++) {
      page = await this.request<{ collection: number[]; next_href: string | null }>(page.next_href, {
        tokenOverride,
      });
      for (const id of page.collection || []) {
        if (typeof id === 'number') seen.add(id);
      }
    }

    return Array.from(seen);
  }

  async updateProfile(expectedUserId: number, fields: ProfileEditFields): Promise<ScUser> {
    const normalized = normalizeProfileEdit(fields);
    if (!Number.isSafeInteger(expectedUserId) || expectedUserId <= 0) throw new Error(t('main.apiBadAccount'));
    await this.bypassHooks?.ensureSession?.();
    const token = this.getToken();
    if (!token) throw new Error(t('main.apiSignInFirst'));
    const before = await this.getMe(token);
    if (this.getToken() !== token || before.id !== expectedUserId) throw new Error(t('main.apiAccountChangedReopen'));
    const changes = changedProfileFields(before, normalized);
    if (!Object.keys(changes).length) return before;
    const response = await this.request<{ error?: unknown; errors?: unknown } | undefined>('/me', {
      method: 'PUT', body: changes, tokenOverride: token, preferSessionFetch: true,
    });
    if (response?.error || (response?.errors && (!Array.isArray(response.errors) || response.errors.length))) {
      throw new Error(t('main.apiSaveProfileFailed'));
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 1000));
      if (this.getToken() !== token) throw new Error(t('main.apiAccountChangedCheckProfile'));
      const user = await this.request<ScUser>(`/me?_wc_profile=${Date.now()}-${attempt}`, { tokenOverride: token });
      if (this.getToken() !== token || user.id !== before.id) throw new Error(t('main.apiAccountChangedSaveNotConfirmed'));
      if (!Object.keys(changedProfileFields(user, changes)).length) {
        this.onUserRefreshed?.(user);
        return user;
      }
    }
    throw new Error(t('main.apiSaveNotConfirmed'));
  }

  async uploadProfileImage(kind: ProfileImageKind, dataUrl: string): Promise<ScUser> {
    await this.bypassHooks?.ensureSession?.();
    const token = this.getToken();
    if (!token) throw new Error(t('main.apiSignInFirst'));
    const bytes = decodeProfileImage(kind, dataUrl);
    // Pin every request to the same account; do not mutate after session rotation.
    const before = await this.getMe(token);
    const keyOf = (user: ScUser) => profileImageKey(kind === 'avatar'
      ? user.avatar_url
      : (Array.isArray(user.visuals) ? user.visuals : user.visuals?.visuals)?.[0]?.visual_url);
    const oldKey = keyOf(before);
    if (this.getToken() !== token) throw new Error(t('main.apiAccountChangedReopen'));
    let response: { avatar_url?: string; image_url?: string; errors?: unknown; error?: unknown } | undefined;
    if (kind === 'avatar') {
      // Same PUT + image_data as SoundCloud's actual image uploader. Use the
      // existing authenticated session transport, including its anti-bot context.
      response = await this.request('/me/profile/avatar', {
        method: 'PUT', body: { image_data: bytes.toString('base64') },
        tokenOverride: token, preferSessionFetch: true,
      });
    } else {
      const policy = await this.request<{ url: string; fields: Record<string, string> }>('/presign/visuals?contentType=image%2Fjpeg', { tokenOverride: token });
      const upload = prepareVisualUpload(policy, bytes);
      const result = await httpRequest(upload.url, {
        method: 'POST', body: upload.body, headers: { 'Content-Type': upload.contentType },
        agent: this.getAgent(), timeoutMs: 60000, maxRedirects: 0,
      });
      if (result.status < 200 || result.status >= 300) throw new Error(t('main.apiBannerUploadHttp', { status: result.status }));
      if (this.getToken() !== token) throw new Error(t('main.apiAccountChangedBanner'));
      response = await this.request('/visuals', { method: 'POST', body: { image_url: upload.imageUrl }, tokenOverride: token });
    }
    if (response?.error || (response?.errors && (!Array.isArray(response.errors) || response.errors.length))) {
      throw new Error(t('main.apiSaveImageFailed'));
    }
    // Expected CDN key is only available for the avatar response. For the banner,
    // response.image_url is the temporary S3 object, which never matches the
    // CDN avatar/visual key — requiring it would make confirmation impossible.
    const expectedKey = kind === 'avatar' ? profileImageKey(response?.avatar_url) : '';
    // An HTTP 2xx is NOT confirmation of a profile change. Check both /me and
    // the public user endpoint, with cache-busting, before returning success.
    for (let attempt = 0; attempt < 12; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 1500));
      if (this.getToken() !== token) throw new Error(t('main.apiAccountChangedCheckImage'));
      const nonce = `${Date.now()}-${attempt}`;
      const [own, publicUser] = await Promise.all([
        this.request<ScUser>(`/me?_wc_image=${nonce}`, { tokenOverride: token }),
        this.request<ScUser>(`/users/${before.id}?_wc_image=${nonce}`, { tokenOverride: token, omitAuth: true }),
      ]);
      if (own.id !== before.id || publicUser.id !== before.id) throw new Error(t('main.apiDifferentAccountReturned'));
      const ownKey = keyOf(own), publicKey = keyOf(publicUser);
      if (ownKey && ownKey !== oldKey && publicKey === ownKey && (!expectedKey || expectedKey === ownKey)) {
        this.onUserRefreshed?.(own);
        return own;
      }
    }
    throw new Error(t('main.apiImageNotConfirmed', { kind: kind === 'avatar' ? t('main.avatarGenitive') : t('main.bannerGenitive'), permalink: before.permalink || before.username, id: before.id }));
  }

  async getMe(tokenOverride?: string): Promise<ScUser> {
    return this.request<ScUser>('/me', { tokenOverride });
  }

  async getLikedTrackIds(tokenOverride?: string): Promise<number[]> {
    return this.collectPaginatedIds(
      ['/me/track_likes/ids?limit=200&linked_partitioning=1'],
      tokenOverride
    );
  }

  async getRepostedTrackIds(tokenOverride?: string): Promise<number[]> {
    return this.collectPaginatedIds(
      [
        '/e1/me/track_reposts/ids?limit=200&linked_partitioning=1',
        '/me/track_reposts/ids?limit=200&linked_partitioning=1',
      ],
      tokenOverride
    );
  }

  async getFollowingUserIds(userId: number, tokenOverride?: string): Promise<number[]> {
    return this.collectPaginatedIds(
      [
        `/users/${userId}/followings/ids?limit=200&linked_partitioning=1`,
        '/me/followings/ids?limit=200&linked_partitioning=1',
      ],
      tokenOverride
    );
  }

  async getTrackLikes(
    userId: number,
    cursor?: string | null,
    limit = 50
  ): Promise<PaginatedResult<ScLikedTrackEntry>> {
    if (cursor) {
      const res = await this.request<{
        collection: ScLikedTrackEntry[];
        next_href: string | null;
      }>(cursor);
      return {
        items: (res.collection || []).filter((e) => Boolean(e?.track?.id)),
        nextHref: res.next_href || null,
      };
    }

    const seenIds = new Set<number>();
    const allItems: ScLikedTrackEntry[] = [];
    let nextHref: string | null =
      `/users/${userId}/track_likes?limit=${limit}&offset=0&linked_partitioning=1`;

    for (let pageIdx = 0; pageIdx < 4 && nextHref; pageIdx++) {
      const res: {
        collection: ScLikedTrackEntry[];
        next_href: string | null;
      } = await this.request(nextHref);

      for (const entry of res.collection || []) {
        if (entry?.track?.id && !seenIds.has(entry.track.id)) {
          seenIds.add(entry.track.id);
          allItems.push(entry);
        }
      }
      nextHref = res.next_href || null;
    }

    return {
      items: allItems,
      nextHref,
    };
  }

  async likeTrack(userId: number, trackId: number): Promise<void> {
    try {
      await this.request<unknown>(`/users/${userId}/track_likes/${trackId}`, {
        method: 'PUT',
        useSessionFetchFallback: true,
      });
      return;
    } catch (primaryErr) {
      if (isCaptchaCancelledError(primaryErr)) throw primaryErr;

      let effectiveUserId = userId;
      try {
        const freshMe = await this.getMe();
        if (freshMe?.id) {
          effectiveUserId = freshMe.id;
          this.onUserRefreshed?.(freshMe);
        }
      } catch (meErr) {
        if (isCaptchaCancelledError(meErr)) throw meErr;
      }

      try {
        await this.request<unknown>(`/users/${effectiveUserId}/track_likes/${trackId}`, {
          method: 'PUT',
          forceRefreshClientId: true,
          useSessionFetchFallback: true,
        });
        return;
      } catch (retryErr) {
        if (isCaptchaCancelledError(retryErr)) throw retryErr;
      }

      const fallbacks: Array<{
        url: string;
        method: 'PUT' | 'POST';
        authScheme?: 'OAuth' | 'Bearer';
      }> = [
        { url: `https://api-v2.soundcloud.com/me/track_likes/${trackId}`, method: 'PUT' },
        { url: `https://api.soundcloud.com/e1/me/track_likes/${trackId}`, method: 'PUT' },
        { url: `https://api.soundcloud.com/likes/tracks/${trackId}`, method: 'POST', authScheme: 'OAuth' },
        { url: `https://api.soundcloud.com/likes/tracks/${trackId}`, method: 'POST', authScheme: 'Bearer' },
        { url: `https://api.soundcloud.com/me/favorites/${trackId}`, method: 'PUT' },
      ];

      for (const fb of fallbacks) {
        try {
          await this.request<unknown>(fb.url, {
            method: fb.method,
            authScheme: fb.authScheme,
            useSessionFetchFallback: true,
          });
          return;
        } catch (fbErr) {
          if (isCaptchaCancelledError(fbErr)) throw fbErr;
        }
      }

      throw primaryErr;
    }
  }

  async unlikeTrack(userId: number, trackId: number): Promise<void> {
    try {
      await this.request<unknown>(`/users/${userId}/track_likes/${trackId}`, {
        method: 'DELETE',
        useSessionFetchFallback: true,
      });
      return;
    } catch (primaryErr) {
      if (isCaptchaCancelledError(primaryErr)) throw primaryErr;

      let effectiveUserId = userId;
      try {
        const freshMe = await this.getMe();
        if (freshMe?.id) {
          effectiveUserId = freshMe.id;
          this.onUserRefreshed?.(freshMe);
        }
      } catch (meErr) {
        if (isCaptchaCancelledError(meErr)) throw meErr;
      }

      try {
        await this.request<unknown>(`/users/${effectiveUserId}/track_likes/${trackId}`, {
          method: 'DELETE',
          forceRefreshClientId: true,
          useSessionFetchFallback: true,
        });
        return;
      } catch (retryErr) {
        if (isCaptchaCancelledError(retryErr)) throw retryErr;
      }

      const fallbacks: Array<{ url: string; authScheme?: 'OAuth' | 'Bearer' }> = [
        { url: `https://api-v2.soundcloud.com/me/track_likes/${trackId}` },
        { url: `https://api.soundcloud.com/e1/me/track_likes/${trackId}` },
        { url: `https://api.soundcloud.com/likes/tracks/${trackId}`, authScheme: 'OAuth' },
        { url: `https://api.soundcloud.com/likes/tracks/${trackId}`, authScheme: 'Bearer' },
        { url: `https://api.soundcloud.com/me/favorites/${trackId}` },
      ];

      for (const fb of fallbacks) {
        try {
          await this.request<unknown>(fb.url, {
            method: 'DELETE',
            authScheme: fb.authScheme,
            useSessionFetchFallback: true,
          });
          return;
        } catch (fbErr) {
          if (isCaptchaCancelledError(fbErr)) throw fbErr;
        }
      }

      // If SoundCloud already reports 404 (not in likes), check liked IDs before failing
      if (primaryErr instanceof Error && primaryErr.message.includes('HTTP 404')) {
        try {
          const likedIds = await this.getLikedTrackIds();
          if (!likedIds.includes(trackId)) {
            return;
          }
        } catch {
          // Ignore verification error
        }
      }

      throw primaryErr;
    }
  }

  async repostTrack(trackId: number): Promise<void> {
    try {
      await this.request<unknown>(`/me/track_reposts/${trackId}`, {
        method: 'PUT',
        useSessionFetchFallback: true,
      });
    } catch (err) {
      if (isCaptchaCancelledError(err)) throw err;
      await this.request<unknown>(`/e1/me/track_reposts/${trackId}`, {
        method: 'PUT',
        useSessionFetchFallback: true,
      });
    }
  }

  async unrepostTrack(trackId: number): Promise<void> {
    try {
      await this.request<unknown>(`/me/track_reposts/${trackId}`, {
        method: 'DELETE',
        useSessionFetchFallback: true,
      });
    } catch (err) {
      if (isCaptchaCancelledError(err)) throw err;
      await this.request<unknown>(`/e1/me/track_reposts/${trackId}`, {
        method: 'DELETE',
        useSessionFetchFallback: true,
      });
    }
  }

  async followUser(targetUserId: number, currentUserId?: number): Promise<void> {
    const clientId = await this.clientIdService.getClientId();
    let meId = currentUserId;
    if (!meId) {
      const me = await this.getMe();
      meId = me.id;
      this.onUserRefreshed?.(me);
    }
    const signature = computeFollowSignature(meId, targetUserId, clientId);
    try {
      await this.request<unknown>(
        `/me/followings/${targetUserId}?signature=${encodeURIComponent(signature)}`,
        {
          method: 'POST',
          useSessionFetchFallback: true,
        }
      );
    } catch (err) {
      if (isCaptchaCancelledError(err)) throw err;
      await this.request<unknown>(`/me/followings/${targetUserId}`, {
        method: 'PUT',
        useSessionFetchFallback: true,
      });
    }
  }

  async unfollowUser(targetUserId: number): Promise<void> {
    await this.request<unknown>(`/me/followings/${targetUserId}`, {
      method: 'DELETE',
      useSessionFetchFallback: true,
    });
  }

  private async putPlaylistTracks(
    playlistId: number,
    current: ScPlaylist,
    nextIds: number[]
  ): Promise<ScPlaylist> {
    try {
      await this.request<unknown>(`/playlists/${playlistId}`, {
        method: 'PUT',
        body: {
          playlist: {
            title: current.title,
            sharing: current.sharing || 'public',
            tracks: nextIds,
          },
        },
        useSessionFetchFallback: true,
      });
    } catch (err) {
      if (isCaptchaCancelledError(err)) throw err;
      await this.request<unknown>(`/playlists/${playlistId}`, {
        method: 'PUT',
        body: {
          playlist: {
            title: current.title,
            sharing: current.sharing || 'public',
            tracks: nextIds.map((id) => ({ id })),
          },
        },
        useSessionFetchFallback: true,
      });
    }
    return this.getPlaylistDetails(playlistId);
  }

  async addTrackToPlaylist(playlistId: number, trackId: number): Promise<ScPlaylist> {
    const current = await this.request<ScPlaylist>(`/playlists/${playlistId}?representation=full`);
    const existingIds = (current.tracks || []).map((t) => t.id).filter(Boolean);
    const nextIds = existingIds.includes(trackId) ? existingIds : [...existingIds, trackId];
    return this.putPlaylistTracks(playlistId, current, nextIds);
  }

  async removeTrackFromPlaylist(playlistId: number, trackId: number): Promise<ScPlaylist> {
    const current = await this.request<ScPlaylist>(`/playlists/${playlistId}?representation=full`);
    const existingIds = (current.tracks || []).map((t) => t.id).filter(Boolean);
    const nextIds = existingIds.filter((id) => id !== trackId);
    return this.putPlaylistTracks(playlistId, current, nextIds);
  }

  async createPlaylist(
    title: string,
    isPublic = true,
    initialTrackId?: number
  ): Promise<ScPlaylist> {
    const cleanTitle = title.trim();
    if (!cleanTitle) throw new Error(t('main.apiPlaylistTitleRequired'));

    const created = await this.request<ScPlaylist>('/playlists', {
      method: 'POST',
      body: {
        playlist: {
          title: cleanTitle,
          sharing: isPublic ? 'public' : 'private',
          tracks: initialTrackId ? [initialTrackId] : [],
        },
      },
      useSessionFetchFallback: true,
    });

    if (created?.id) {
      return this.getPlaylistDetails(created.id).catch(() => created);
    }
    return created;
  }

  async getPlayHistory(cursor?: string | null, limit = 40): Promise<PaginatedResult<ScPlayHistoryEntry>> {
    const candidates = cursor
      ? [cursor]
      : [
          `/me/play-history/tracks?limit=${limit}&offset=0&linked_partitioning=1`,
          `/me/play-history?limit=${limit}&offset=0&linked_partitioning=1`,
        ];

    for (const endpoint of candidates) {
      try {
        const res = await this.request<{
          collection?: Array<
            Omit<Partial<ScPlayHistoryEntry>, 'played_at'> & {
              played_at?: number | string;
              track?: ScTrack;
            }
          >;
          next_href?: string | null;
        }>(endpoint);

        const normalized: ScPlayHistoryEntry[] = [];
        for (const raw of res.collection || []) {
          const t = raw?.track;
          if (!t?.id) continue;
          let ts = Date.now();
          if (typeof raw.played_at === 'number' && Number.isFinite(raw.played_at)) {
            ts = raw.played_at < 1e12 ? raw.played_at * 1000 : raw.played_at;
          } else if (typeof raw.played_at === 'string') {
            const trimmed = raw.played_at.trim();
            if (/^\d+$/.test(trimmed)) {
              const n = Number(trimmed);
              ts = n < 1e12 ? n * 1000 : n;
            } else {
              const parsed = Date.parse(trimmed);
              if (Number.isFinite(parsed)) ts = parsed;
            }
          }
          normalized.push({
            played_at: ts,
            track_id: raw.track_id || t.id,
            track: t,
          });
        }

        return {
          items: normalized,
          nextHref: res.next_href || null,
        };
      } catch {
        // try next fallback endpoint
      }
    }

    // Все кандидаты упали — это ошибка, а не «пустая история»: пусть вызывающий покажет повтор.
    throw new Error(t('common.toastLoadSoundCloudFailed'));
  }

  async recordPlayHistory(track: ScTrack): Promise<void> {
    if (!this.getToken() || !track?.id) return;
    const trackUrn = track.urn || `soundcloud:tracks:${track.id}`;
    try {
      await this.request<unknown>('/me/play-history', {
        method: 'POST',
        body: {
          track_urn: trackUrn,
        },
        preferSessionFetch: false,
        useSessionFetchFallback: false,
      });
    } catch {
      // Never break playback when remote play-history endpoint rejects or rate-limits
    }
  }

  async getStreamFeed(cursor?: string | null, limit = 30): Promise<PaginatedResult<ScStreamItem>> {
    const endpoint = cursor || `/stream?limit=${limit}&offset=0&linked_partitioning=1`;
    const res = await this.request<{
      collection: ScStreamItem[];
      next_href: string | null;
    }>(endpoint);

    return {
      items: (res.collection || []).filter((item) => Boolean(item?.track || item?.playlist)),
      nextHref: res.next_href || null,
    };
  }

  async getRecommendations(
    genre = 'soundcloud:genres:all-music',
    seedTrack?: ScTrack | null
  ): Promise<ScRecommendationsBundle> {
    const albumQuery =
      seedTrack?.genre?.trim() ||
      seedTrack?.user?.username?.trim() ||
      (genre !== 'soundcloud:genres:all-music' ? genre.split(':').pop() : '') ||
      'electronic';

    const [selectionsRes, chartsRes, relatedRes, albumsRes] = await Promise.allSettled([
      this.request<{
        collection?: Array<{
          id?: string;
          urn?: string;
          title?: string;
          description?: string | null;
          items?: {
            collection?: Array<{
              id?: number | string;
              urn?: string;
              kind?: string;
              is_album?: boolean;
              title?: string;
              description?: string | null;
              artwork_url?: string | null;
              track_count?: number;
              user?: { username?: string };
              tracks?: ScTrack[];
            }>;
          };
        }>;
      }>('/mixed-selections?limit=10&offset=0&linked_partitioning=1'),
      this.request<{
        collection?: Array<{ track?: ScTrack; score?: number }>;
      }>(
        `/charts?kind=trending&genre=${encodeURIComponent(genre)}&limit=25&offset=0&linked_partitioning=1`
      ),
      seedTrack?.id
        ? this.request<{ collection?: ScTrack[] }>(`/tracks/${seedTrack.id}/related?limit=25`)
        : Promise.resolve({ collection: [] as ScTrack[] }),
      this.request<{
        collection?: ScPlaylist[];
      }>(`/search/albums?q=${encodeURIComponent(albumQuery)}&limit=12`),
    ]);

    const selections: ScSelectionSection[] = [];
    const albumsMap = new Map<string, ScSelectionCard>();

    if (selectionsRes.status === 'fulfilled' && Array.isArray(selectionsRes.value?.collection)) {
      for (const sec of selectionsRes.value.collection) {
        const rawItems = sec.items?.collection || [];
        const mixCards: ScSelectionCard[] = [];
        for (const item of rawItems) {
          const key = item.urn?.includes('system-playlists')
            ? item.urn
            : item.id !== undefined
              ? String(item.id)
              : '';
          if (!key || !item.title) continue;
          const fallbackArt = item.tracks?.find((t) => t.artwork_url)?.artwork_url || null;
          const isAlbumItem = Boolean(item.is_album);
          const card: ScSelectionCard = {
            key,
            title: item.title,
            description: item.description,
            artwork_url: item.artwork_url || fallbackArt,
            track_count: item.track_count ?? item.tracks?.length,
            subtitle:
              item.user?.username ||
              (isAlbumItem
                ? t('main.album')
                : item.kind === 'system-playlist'
                  ? t('main.soundCloudMix')
                  : t('main.playlist')),
            isAlbum: isAlbumItem,
          };
          if (isAlbumItem) {
            if (!albumsMap.has(key)) albumsMap.set(key, card);
          } else {
            mixCards.push(card);
          }
        }
        if (mixCards.length > 0 && sec.title) {
          selections.push({
            id: sec.urn || sec.id || sec.title,
            title: sec.title,
            description: sec.description,
            items: mixCards,
          });
        }
      }
    }

    if (albumsRes.status === 'fulfilled' && Array.isArray(albumsRes.value?.collection)) {
      for (const alb of albumsRes.value.collection) {
        if (!alb?.id || !alb?.title) continue;
        const key = String(alb.id);
        if (albumsMap.has(key)) continue;
        const fallbackArt = alb.tracks?.find((t) => t.artwork_url)?.artwork_url || null;
        albumsMap.set(key, {
          key,
          title: alb.title,
          description: alb.description,
          artwork_url: alb.artwork_url || fallbackArt || alb.user?.avatar_url || null,
          track_count: alb.track_count,
          subtitle: alb.user?.username || t('main.album'),
          isAlbum: true,
        });
      }
    }

    const rawTrending =
      chartsRes.status === 'fulfilled'
        ? (chartsRes.value?.collection || [])
            .map((entry) => entry.track)
            .filter((t): t is ScTrack => Boolean(t?.id && t?.title))
        : [];

    const rawRelated =
      relatedRes.status === 'fulfilled'
        ? (relatedRes.value?.collection || []).filter((t): t is ScTrack => Boolean(t?.id && t?.title))
        : [];

    const relatedTracks = dedupeTrackList(
      rawRelated,
      seedTrack?.id ? [seedTrack.id] : [],
      2
    ).tracks;

    const trendingTracks = dedupeTrackList(rawTrending, [], 2).tracks;

    return {
      selections,
      albums: Array.from(albumsMap.values()),
      relatedTracks,
      relatedSeedTrack: seedTrack ?? null,
      trendingTracks,
      genre,
    };
  }

  async getMyWave(params: WaveGenerationParams): Promise<WaveGenerationResult> {
    const limit = Math.min(100, Math.max(20, params.limit ?? 100));
    const seeds = Array.from(new Set(params.seedTrackIds || [])).slice(0, 10);
    const artistSeeds = Array.from(
      new Set([...(params.likedArtistIds || []), ...(params.followingUserIds || [])])
    ).slice(0, 3);

    const candidateMap = new Map<number, ScoredCandidateInput>();
    const addCandidate = (
      track: ScTrack,
      sourceKind: 'station' | 'artist' | 'search',
      sourceReason = ''
    ) => {
      if (!track?.id || !track.title) return;
      if (classifyWaveTrack(track) === 'exclude') return;
      const existing = candidateMap.get(track.id);
      if (existing) {
        existing.coOccurrenceCount = (existing.coOccurrenceCount ?? 1) + 1;
        if (sourceKind === 'station' && existing.sourceKind !== 'station') {
          existing.sourceKind = 'station';
        }
        // Reason влияет на скоринг (например, «recent-fallback» в Новинках) — не теряем его при слиянии.
        if (sourceReason && !existing.sourceReason) {
          existing.sourceReason = sourceReason;
        }
      } else {
        candidateMap.set(track.id, {
          track,
          sourceReason,
          sourceKind,
          coOccurrenceCount: 1,
        });
      }
    };

    const stationTasks: Array<Promise<void>> = [];
    const isDiscovery = params.settings?.character === 'discovery';
    // Для «Новинок»: свежие треки вкусовых артистов — ядро подбора (их новинки важнее всего).
    const tasteArtistIds = Array.from(
      new Set([...(params.likedArtistIds || []), ...(params.followingUserIds || [])])
    ).slice(0, 10);
    if (isDiscovery) {
      for (const artistId of tasteArtistIds) {
        stationTasks.push(
          this.request<{ collection?: ScTrack[] }>(`/users/${artistId}/tracks?limit=12`)
            .then((res) => {
              for (const t of res.collection || []) {
                addCandidate(t, 'artist', 'new-release');
              }
            })
            .catch(() => undefined)
        );
      }
    }

    // 1. Primary: Track Stations (/tracks/{likedId}/related) from liked songs
    for (const seedId of seeds) {
      stationTasks.push(
        this.request<{ collection?: ScTrack[] }>(`/tracks/${seedId}/related?limit=40`)
          .then((res) => {
            for (const t of res.collection || []) {
              addCandidate(t, 'station');
            }
          })
          .catch(() => undefined)
      );
    }

    // 2. Official SoundCloud track-station system-playlists for top 3 liked seeds
    for (const seedId of seeds.slice(0, 3)) {
      const stationUrn = `soundcloud:system-playlists:track-stations:${seedId}`;
      stationTasks.push(
        this.request<{ tracks?: ScTrack[] }>(
          `/system-playlists/${encodeURIComponent(stationUrn)}`
        )
          .then((res) => {
            for (const t of res.tracks || []) {
              addCandidate(t, 'station');
            }
          })
          .catch(() => undefined)
      );
    }

    // 3. Secondary: Tracks liked by artists you love + related artists' tracks
    for (const artistId of artistSeeds) {
      stationTasks.push(
        this.request<{ collection?: Array<{ track?: ScTrack }> }>(
          `/users/${artistId}/likes?limit=25`
        )
          .then((res) => {
            for (const entry of res.collection || []) {
              if (entry?.track) addCandidate(entry.track, 'artist');
            }
          })
          .catch(() => undefined)
      );
      stationTasks.push(
        this.request<{ collection?: ScUser[] }>(
          `/users/${artistId}/relatedartists?limit=4`
        )
          .then(async (res) => {
            const relArtists = (res.collection || []).slice(0, 2);
            await Promise.all(
              relArtists.map((ra) =>
                this.request<{ collection?: ScTrack[] }>(`/users/${ra.id}/tracks?limit=15`)
                  .then((trRes) => {
                    for (const t of trRes.collection || []) {
                      addCandidate(t, 'artist');
                    }
                  })
                  .catch(() => undefined)
              )
            );
          })
          .catch(() => undefined)
      );
    }

    await Promise.all(stationTasks);

    const hasCustomFilter = waveHasCustomFilter(params.settings);

    // Холодный старт: без лайков и истории интересы из первого запуска заменяют вкусовые жанры;
    // если интересы пропущены — популярные чарты SoundCloud. Достаточно одного сида — интересы не используются.
    const coldStart = resolveColdStartFallback(params.seedTrackIds, params.coldStartInterests);
    const fallbackTasteGenres = coldStart.interestQueries.length
      ? coldStart.interestQueries
      : params.tasteGenres || [];

    // 4. Fetch targeted tracks whenever mood/activity/genre is selected OR pool is still small
    if (hasCustomFilter || candidateMap.size < Math.max(35, Math.floor(limit * 0.55))) {
      const searchQueries = buildWaveSearchQueries(params.settings, fallbackTasteGenres);
      await Promise.all(
        searchQueries.slice(0, hasCustomFilter ? 3 : 2).map((q) =>
          this.request<{ collection?: ScTrack[] }>(
            `/search/tracks?q=${encodeURIComponent(q)}&limit=35`
          )
            .then((res) => {
              for (const t of res.collection || []) {
                addCandidate(t, 'search');
              }
            })
            .catch(() => undefined)
        )
      );
    }

    if (coldStart.useCharts && !hasCustomFilter && candidateMap.size < Math.max(20, Math.floor(limit * 0.4))) {
      // Новый аккаунт без лайков и без выбранных интересов: популярные чарты как стартовая подборка.
      try {
        const chartsRes = await this.request<{
          collection?: Array<{ track?: ScTrack }>;
        }>('/charts?kind=trending&genre=soundcloud:genres:all-music&limit=50');
        for (const entry of chartsRes.collection || []) {
          if (entry?.track) addCandidate(entry.track, 'search', 'charts');
        }
      } catch {
        // Чарты недоступны — волна может остаться пустой, это честно показано пользователю.
      }
    }

    if (isDiscovery) {
      const tasteSet = new Set(tasteArtistIds);
      const ageDaysOf = (track: ScTrack): number => {
        const created = track?.created_at ? new Date(track.created_at).getTime() : NaN;
        return Number.isFinite(created) ? Math.max(0, (Date.now() - created) / 86_400_000) : 365;
      };
      let freshTasteReleases = 0;
      for (const { track } of candidateMap.values()) {
        if (track.user?.id && tasteSet.has(track.user.id) && ageDaysOf(track) <= 90) freshTasteReleases += 1;
      }
      // Новинок вкусовых артистов слишком мало, чтобы собрать волну — добираем недавно вышедшие популярные треки, близкие по вкусу.
      if (freshTasteReleases < Math.max(3, Math.floor(limit * 0.15))) {
        const fallbackQueries = Array.from(
          new Set(
            [...(params.tasteGenres || []), ...(params.tasteTags || [])]
              .map((value) => String(value || '').trim())
              .filter(Boolean)
          )
        ).slice(0, 2);
        const fallbackPool: ScTrack[] = [];
        await Promise.all(
          fallbackQueries.map((query) =>
            this.request<{ collection?: ScTrack[] }>(
              `/search/tracks?q=${encodeURIComponent(query)}&limit=35`
            )
              .then((res) => {
                fallbackPool.push(...(res.collection || []));
              })
              .catch(() => undefined)
          )
        );
        const byPopularity = (a: ScTrack, b: ScTrack) => (b.playback_count || 0) - (a.playback_count || 0);
        const freshPopular = fallbackPool
          .filter((track) => track?.id && ageDaysOf(track) <= 180)
          .sort(byPopularity)
          .slice(0, 25);
        for (const track of freshPopular) {
          addCandidate(track, 'search', 'recent-fallback');
        }
        if (freshPopular.length < 10) {
          try {
            const chartsRes = await this.request<{
              collection?: Array<{ track?: ScTrack }>;
            }>('/charts?kind=trending&genre=soundcloud:genres:all-music&limit=50');
            const chartsFresh = (chartsRes.collection || [])
              .map((entry) => entry?.track)
              .filter((track): track is ScTrack => Boolean(track?.id) && ageDaysOf(track as ScTrack) <= 180)
              .sort(byPopularity)
              .slice(0, 25);
            for (const track of chartsFresh) {
              addCandidate(track, 'search', 'recent-fallback');
            }
          } catch {
            // Чарты недоступны — возвращаем то, что есть: меньше не станет.
          }
        }
      }
    }

    return dedupeAndRankWaveTracks(Array.from(candidateMap.values()), {
      ...params,
      limit,
    });
  }

  async getMyPlaylists(userId: number): Promise<ScPlaylist[]> {
    // Список не помещается на одну страницу — идём по next_href (с ограничением на случай зацикливания).
    const collectPages = async (firstUrl: string, pick: (collection: unknown[]) => ScPlaylist[]): Promise<ScPlaylist[]> => {
      const out: ScPlaylist[] = [];
      let next: string | null = firstUrl;
      for (let page = 0; page < 20 && next; page += 1) {
        const res: { collection?: unknown[]; next_href?: string | null } = await this.request<{ collection?: unknown[]; next_href?: string | null }>(next);
        out.push(...pick(res.collection || []));
        next = res.next_href || null;
      }
      return out;
    };
    const [ownRes, likedRes] = await Promise.allSettled([
      collectPages(`/users/${userId}/playlists_without_albums?limit=50&linked_partitioning=1&representation=full`, (collection) => collection as ScPlaylist[]),
      collectPages(`/users/${userId}/likes?limit=50&linked_partitioning=1`, (collection) =>
        (collection as Array<{ playlist?: ScPlaylist }>)
          .map((entry) => entry?.playlist)
          .filter((pl): pl is ScPlaylist => Boolean(pl))
      ),
    ]);
    if (ownRes.status !== 'fulfilled' && likedRes.status !== 'fulfilled') {
      // Обе ветки упали — это ошибка загрузки, пусть вызывающий покажет «Повторить».
      throw ownRes.reason instanceof Error
        ? ownRes.reason
        : new Error(t('common.toastLoadSoundCloudFailed'));
    }
    const ownPlaylists = ownRes.status === 'fulfilled' ? ownRes.value : [];
    const likedPlaylists = likedRes.status === 'fulfilled' ? likedRes.value : [];

    const seen = new Set<string | number>();
    const combined: ScPlaylist[] = [];

    for (const pl of ownPlaylists) {
      if (pl?.id && !seen.has(pl.id)) {
        seen.add(pl.id);
        combined.push(pl);
      }
    }
    for (const pl of likedPlaylists) {
      if (pl?.id && !seen.has(pl.id)) {
        seen.add(pl.id);
        combined.push(pl);
      }
    }
    // Обложка плейлиста: если SoundCloud её не отдал, берём обложку первого трека (если треки включены в ответ).
    for (const pl of combined) {
      if (!pl.artwork_url) {
        pl.artwork_url = pl.tracks?.find((t) => t?.artwork_url)?.artwork_url || null;
      }
    }
    return combined;
  }

  async getPlaylistDetails(playlistKey: string | number): Promise<ScPlaylist> {
    const keyStr = String(playlistKey);
    const endpoint = keyStr.includes('system-playlists')
      ? `/system-playlists/${encodeURIComponent(keyStr)}?representation=full`
      : `/playlists/${keyStr}?representation=full`;

    const playlist = await this.request<ScPlaylist>(endpoint);
    const tracks = playlist.tracks || [];
    const missingIds = tracks.filter((t) => !t.title || !t.media).map((t) => t.id);

    if (missingIds.length === 0) {
      return playlist;
    }

    const hydratedMap = new Map<number, ScTrack>();
    for (let i = 0; i < missingIds.length; i += 50) {
      const chunk = missingIds.slice(i, i + 50);
      const fullTracks = await this.request<ScTrack[]>(`/tracks?ids=${chunk.join(',')}`);
      for (const ft of fullTracks || []) {
        hydratedMap.set(ft.id, ft);
      }
    }

    playlist.tracks = tracks
      .map((t) => hydratedMap.get(t.id) || t)
      .filter((t) => Boolean(t.title));

    return playlist;
  }

  async getUserTracks(userId: number, cursor?: string | null): Promise<PaginatedResult<ScTrack>> {
    const endpoint = cursor || `/users/${userId}/tracks?limit=30&offset=0&linked_partitioning=1`;
    const res = await this.request<{ collection: ScTrack[]; next_href: string | null }>(endpoint);
    return {
      items: (res.collection || []).filter((t) => Boolean(t?.id && t?.title)),
      nextHref: res.next_href || null,
    };
  }

  async getUserLikes(
    userId: number,
    cursor?: string | null
  ): Promise<PaginatedResult<ScLikedTrackEntry>> {
    const endpoint =
      cursor || `/users/${userId}/track_likes?limit=30&offset=0&linked_partitioning=1`;
    try {
      const res = await this.request<{
        collection: ScLikedTrackEntry[];
        next_href: string | null;
      }>(endpoint);
      return {
        items: (res.collection || []).filter((e) => Boolean(e?.track?.id)),
        nextHref: res.next_href || null,
      };
    } catch {
      const fallbackUrl =
        cursor || `/users/${userId}/likes?limit=30&offset=0&linked_partitioning=1`;
      const res = await this.request<{
        collection: ScLikedTrackEntry[];
        next_href: string | null;
      }>(fallbackUrl);
      return {
        items: (res.collection || []).filter((e) => Boolean(e?.track?.id)),
        nextHref: res.next_href || null,
      };
    }
  }

  async getUserReposts(
    userId: number,
    cursor?: string | null
  ): Promise<PaginatedResult<ScStreamItem>> {
    if (cursor) {
      const res = await this.request<{ collection: ScStreamItem[]; next_href: string | null }>(
        cursor
      );
      return {
        items: (res.collection || []).filter((i) => Boolean(i?.track || i?.playlist)),
        nextHref: res.next_href || null,
      };
    }

    try {
      const res = await this.request<{ collection: ScStreamItem[]; next_href: string | null }>(
        `/stream/users/${userId}/reposts?limit=30&offset=0&linked_partitioning=1`
      );
      return {
        items: (res.collection || []).filter((i) => Boolean(i?.track || i?.playlist)),
        nextHref: res.next_href || null,
      };
    } catch {
      const res = await this.request<{ collection: ScStreamItem[]; next_href: string | null }>(
        `/stream/users/${userId}?limit=30&offset=0&linked_partitioning=1`
      );
      return {
        items: (res.collection || []).filter(
          (i) => Boolean(i?.track || i?.playlist) && String(i.type).includes('repost')
        ),
        nextHref: res.next_href || null,
      };
    }
  }

  async getUserFollowers(
    userId: number,
    cursor?: string | null,
    limit = 80
  ): Promise<PaginatedResult<ScUser>> {
    const clampedLimit = Math.max(50, Math.min(100, Math.round(limit || 80)));
    const endpoint =
      cursor || `/users/${userId}/followers?limit=${clampedLimit}&offset=0&linked_partitioning=1`;
    const res = await this.request<{ collection: ScUser[]; next_href: string | null }>(endpoint);
    return {
      items: (res.collection || []).filter((u) => Boolean(u?.id && u?.username)),
      nextHref: res.next_href || null,
    };
  }

  /**
   * Кого читает пользователь (лента «Подписки»). Те же правила, что у подписчиков:
   * linked_partitioning, next_href как курсор. Курсор валидируем строго — как у комментариев:
   * origin и pathname должны совпадать с эндпоинтом, иначе запрос отклоняем.
   */
  async getUserFollowings(
    userId: number,
    cursor?: string | null,
    limit = 80
  ): Promise<PaginatedResult<ScUser>> {
    const clampedLimit = Math.max(50, Math.min(100, Math.round(limit || 80)));
    const normalize = (res: { collection?: ScUser[]; next_href?: string | null }) => ({
      items: (res.collection || []).filter((u) => Boolean(u?.id && u?.username)),
      nextHref: res.next_href || null,
    });
    if (cursor) {
      let url: URL;
      try {
        url = new URL(cursor);
      } catch {
        throw new Error(t('main.apiFollowingsPageInvalid'));
      }
      if (url.origin !== API_BASE || url.pathname !== `/users/${userId}/followings`) {
        throw new Error(t('main.apiFollowingsPageInvalid'));
      }
      const res = await this.request<{ collection: ScUser[]; next_href: string | null }>(cursor);
      return normalize(res);
    }
    const res = await this.request<{ collection: ScUser[]; next_href: string | null }>(
      `/users/${userId}/followings?limit=${clampedLimit}&offset=0&linked_partitioning=1`
    );
    return normalize(res);
  }

  async getUserProfile(userId: number): Promise<ScUserProfileData> {
    const collectPlaylists = async (): Promise<ScPlaylist[]> => {
      const out: ScPlaylist[] = [];
      let next: string | null = `/users/${userId}/playlists_without_albums?limit=30&linked_partitioning=1`;
      for (let page = 0; page < 20 && next; page += 1) {
        const res: { collection?: ScPlaylist[]; next_href?: string | null } = await this.request(next);
        out.push(...(res.collection || []));
        next = res.next_href || null;
      }
      return out;
    };
    const [user, tracksRes, playlistsRes, likesRes, repostsRes] = await Promise.allSettled([
      this.request<ScUser>(`/users/${userId}`),
      this.getUserTracks(userId),
      collectPlaylists(),
      this.getUserLikes(userId),
      this.getUserReposts(userId),
    ]);

    if (user.status !== 'fulfilled') {
      throw user.reason instanceof Error ? user.reason : new Error(t('main.apiProfileLoadFailed'));
    }
    if (
      tracksRes.status !== 'fulfilled' &&
      playlistsRes.status !== 'fulfilled' &&
      likesRes.status !== 'fulfilled' &&
      repostsRes.status !== 'fulfilled'
    ) {
      // Ни один вторичный запрос не удался — не рендерим «пустые» вкладки профиля.
      throw tracksRes.reason instanceof Error ? tracksRes.reason : new Error(t('main.apiProfileLoadFailed'));
    }

    return {
      user: user.value,
      tracks:
        tracksRes.status === 'fulfilled' ? tracksRes.value : { items: [], nextHref: null },
      playlists: playlistsRes.status === 'fulfilled' ? playlistsRes.value : [],
      likes: likesRes.status === 'fulfilled' ? likesRes.value : { items: [], nextHref: null },
      reposts:
        repostsRes.status === 'fulfilled' ? repostsRes.value : { items: [], nextHref: null },
    };
  }

  async getNotifications(
    cursor?: string | null,
    filter: ScNotificationFilter = 'all'
  ): Promise<PaginatedResult<ScNotificationItem>> {
    type RawActivity = {
      uuid?: string;
      id?: string | number;
      type?: string;
      created_at?: string;
      tags?: string;
      text?: string;
      origin?: {
        kind?: string;
        id?: number;
        title?: string;
        body?: string;
        track?: ScTrack;
        playlist?: ScPlaylist;
        user?: ScUser;
        permalink_url?: string;
        artwork_url?: string | null;
        duration?: number;
        track_count?: number;
        username?: string;
        avatar_url?: string;
        verified?: boolean;
      };
      user?: ScUser;
      track?: ScTrack;
      playlist?: ScPlaylist;
    };

    const filterSuffix = filter && filter !== 'all' ? `/${encodeURIComponent(filter)}` : '';
    const candidates = cursor
      ? [cursor]
      : [
          `/activities${filterSuffix}?limit=30&linked_partitioning=1`,
          `/activities?limit=30&linked_partitioning=1`,
          `/me/activities${filterSuffix}?limit=30&linked_partitioning=1`,
          '/me/activities/all/own?limit=30&linked_partitioning=1',
          '/stream/notifications?limit=30&linked_partitioning=1',
        ];

    let raw: { collection?: RawActivity[]; next_href?: string | null } | null = null;
    for (const ep of candidates) {
      try {
        raw = await this.request<{ collection?: RawActivity[]; next_href?: string | null }>(ep);
        if (raw && Array.isArray(raw.collection)) break;
      } catch {
        // try next fallback endpoint
      }
    }

    if (!raw) {
      // Все эндпоинты упали — это ошибка, а не «уведомлений нет»: пусть вызывающий покажет повтор.
      throw new Error(t('common.toastLoadSoundCloudFailed'));
    }

    const mapped: ScNotificationItem[] = (raw.collection || []).map((act, index) => {
      const origin = act.origin;
      const track =
        act.track ||
        origin?.track ||
        (origin?.kind === 'track' ? (origin as unknown as ScTrack) : null);
      const playlist =
        act.playlist ||
        origin?.playlist ||
        (origin?.kind === 'playlist' ? (origin as unknown as ScPlaylist) : null);
      const actor =
        act.user ||
        origin?.user ||
        (origin?.kind === 'user' ? (origin as unknown as ScUser) : null) ||
        track?.user ||
        playlist?.user ||
        null;

      return {
        id: String(act.uuid || act.id || `${act.created_at || Date.now()}-${index}`),
        type: act.type || origin?.kind || 'activity',
        created_at: act.created_at || new Date().toISOString(),
        text: act.text || origin?.body,
        user: actor
          ? {
              id: actor.id,
              username: actor.username,
              avatar_url: actor.avatar_url,
              verified: actor.verified,
            }
          : null,
        track,
        playlist,
      };
    });

    const filteredItems =
      filter === 'all'
        ? mapped
        : mapped.filter((item) => {
            if (filter === 'likes') return item.type.includes('like');
            if (filter === 'reposts') return item.type.includes('repost');
            if (filter === 'follows') {
              return item.type.includes('follow') || item.type.includes('affiliation');
            }
            if (filter === 'comments') {
              return item.type.includes('comment') || item.type.includes('mention');
            }
            return true;
          });

    return {
      items: filteredItems,
      nextHref: raw.next_href || null,
    };
  }

  private normalizeConversation(conv: ScConversation, myUserId: number): ScConversation {
    const users = Array.isArray(conv.users)
      ? conv.users.map((u) =>
          String(u.id) === 'system'
            ? { ...u, id: 1, username: u.username || 'SoundCloud' }
            : u
        )
      : [];
    const otherUser = users.find((u) => Number(u.id) !== Number(myUserId)) || users[0] || null;
    const lastMsgRaw = conv.last_message
      ? {
          ...conv.last_message,
          id: String(
            conv.last_message.id ||
              `${conv.last_message.conversation_id || conv.id}_${conv.last_message.sent_at || ''}`
          ),
        }
      : null;
    const lastMsg = lastMsgRaw ? withParsedTrackAttachment(lastMsgRaw) : null;

    return {
      ...conv,
      id: String(conv.id),
      read: Boolean(conv.read),
      users,
      otherUser,
      last_message: lastMsg,
    };
  }

  async getConversations(
    myUserId: number,
    cursor?: string | null
  ): Promise<PaginatedResult<ScConversation>> {
    const endpoint =
      cursor || `/users/${myUserId}/conversations?limit=30&offset=0&linked_partitioning=1`;
    const res = await this.request<{ collection?: ScConversation[]; next_href?: string | null }>(
      endpoint
    );
    const items = (res.collection || [])
      .filter((c) => Boolean(c?.id))
      .map((c) => this.normalizeConversation(c, myUserId));
    return {
      items,
      nextHref: res.next_href || null,
    };
  }

  async getUnreadConversationsCount(myUserId: number): Promise<number> {
    try {
      const res = await this.request<{
        collection?: ScConversation[];
        unread_count?: number;
      }>(`/users/${myUserId}/conversations/unread?force=1&limit=30&linked_partitioning=1`);
      if (typeof res.unread_count === 'number') return res.unread_count;
      return Array.isArray(res.collection) ? res.collection.length : 0;
    } catch {
      return 0;
    }
  }

  async getConversationMessages(
    myUserId: number,
    otherUserId: number,
    cursor?: string | null
  ): Promise<PaginatedResult<ScMessage>> {
    const endpoint =
      cursor ||
      `/users/${myUserId}/conversations/${otherUserId}/messages?limit=40&offset=0&linked_partitioning=1`;
    const res = await this.request<{ collection?: ScMessage[]; next_href?: string | null }>(
      endpoint
    );
    const items = (res.collection || []).map((msg, idx) =>
      withParsedTrackAttachment({
        ...msg,
        id: String(msg.id || `${msg.conversation_id}_${msg.sent_at}_${idx}`),
        conversation_id: String(msg.conversation_id || `${myUserId}:${otherUserId}`),
        content: msg.content || '',
        sent_at: msg.sent_at || new Date().toISOString(),
      })
    );
    items.sort((a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime());
    return {
      items,
      nextHref: res.next_href || null,
    };
  }

  /**
   * Отправка сообщения. Если задан `track`, он НЕ уходит в POST-теле (у API сообщений
   * нет подтверждённого поля вложения) — отправитель обязан включить пермалинк трека
   * в сам `contents` (см. renderer: compose contents = caption + permalink).
   * Параметр `track` используется только локально: приклеить богатый attachment к
   * last_message ответа, чтобы карточка отрисовалась без повторного resolve.
   */
  async sendMessage(
    myUserId: number,
    otherUserId: number,
    contents: string,
    track?: ScTrack | null
  ): Promise<ScConversation> {
    const trimmed = contents.trim();
    if (!trimmed) {
      throw new Error(t('main.apiMessageEmpty'));
    }
    try {
      const res = await this.request<ScConversation>(
        `/users/${myUserId}/conversations/${otherUserId}`,
        {
          method: 'POST',
          body: { contents: trimmed },
          preferSessionFetch: true,
        }
      );
      const conv = this.normalizeConversation(res, myUserId);
      if (conv.last_message) {
        const attachment =
          attachmentFromTrack(track) ?? parseMessageTrackAttachment(trimmed) ?? conv.last_message.attachment ?? null;
        conv.last_message = { ...conv.last_message, attachment };
      }
      return conv;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/confirmed their address/i.test(msg)) {
        throw new Error(t('main.apiEmailNotConfirmed'));
      }
      if (/sender must be followed/i.test(msg)) {
        throw new Error(t('main.apiMessagesFromFollowersOnly'));
      }
      if (/rate limit/i.test(msg)) {
        throw new Error(t('main.apiMessagesRateLimited'));
      }
      throw err;
    }
  }

  async markConversationRead(
    myUserId: number,
    otherUserId: number,
    read = true
  ): Promise<void> {
    await this.request(`/users/${myUserId}/conversations/${otherUserId}`, {
      method: 'PUT',
      body: { read },
      preferSessionFetch: true,
    });
  }

  /**
   * Ленивый resolve пермалинка в трек: GET /resolve?url= — тот же эндпоинт,
   * которым клиент валидирует client_id (см. clientId.ts). Используется карточкой
   * вложения в переписке. Возвращает null, если ссылка не трек или недоступна.
   */
  async resolveTrackPermalink(url: string): Promise<ScTrack | null> {
    const normalized = normalizeTrackPermalink(url);
    if (!normalized) return null;
    let raw: Record<string, unknown> | null = null;
    try {
      raw = await this.request<Record<string, unknown>>(
        `/resolve?url=${encodeURIComponent(normalized)}`
      );
    } catch {
      return null;
    }
    if (!raw || raw.kind !== 'track') return null;
    const id = Number(raw.id);
    if (!Number.isFinite(id)) return null;
    const rawUser = (raw.user ?? null) as Partial<ScUser> | null;
    return {
      ...(raw as unknown as ScTrack),
      id,
      urn: typeof raw.urn === 'string' ? raw.urn : `soundcloud:tracks:${id}`,
      title: typeof raw.title === 'string' ? raw.title : String(raw.title ?? ''),
      artwork_url: (raw.artwork_url as string | null | undefined) ?? null,
      permalink_url: (raw.permalink_url as string | undefined) || normalized,
      duration: typeof raw.duration === 'number' ? raw.duration : 0,
      user: {
        id: Number(rawUser?.id ?? 0) || 0,
        username: rawUser?.username || 'SoundCloud',
        avatar_url: rawUser?.avatar_url,
        permalink_url: rawUser?.permalink_url,
        verified: rawUser?.verified,
      },
    };
  }

  async getSearchSuggestions(query: string): Promise<SearchResultBundle> {
    const clean = stripSearchHashtags(query).trim().slice(0, 160);
    if (clean.length < 2) return { tracks: [], users: [], albums: [], playlists: [] };
    const result = await this.request<{ collection?: Array<(ScTrack | ScUser | ScPlaylist) & { kind: string }> }>(`/search?q=${encodeURIComponent(clean)}&limit=12`);
    const items = result.collection || [];
    return {
      tracks: items.filter((item) => item.kind === 'track') as ScTrack[],
      users: items.filter((item) => item.kind === 'user') as ScUser[],
      albums: items.filter((item) => item.kind === 'playlist' && (item as ScPlaylist).is_album) as ScPlaylist[],
      playlists: items.filter((item) => item.kind === 'playlist' && !(item as ScPlaylist).is_album) as ScPlaylist[],
    };
  }

  async searchAll(query: string): Promise<SearchResultBundle> {
    const clean = stripSearchHashtags(query);
    if (!clean) return { tracks: [], albums: [], playlists: [], users: [] };

    const queryVariants = buildBilingualSearchQueries(clean);
    const tracksMap = new Map<number, ScTrack>();
    const albumsMap = new Map<string | number, ScPlaylist>();
    const playlistsMap = new Map<string | number, ScPlaylist>();
    const usersMap = new Map<number, ScUser>();

    await Promise.all(
      queryVariants.map(async (variant) => {
        const q = encodeURIComponent(variant);
        const [usersRes, tracksRes, albumsRes, playlistsRes] = await Promise.allSettled([
          this.request<{ collection?: ScUser[] }>(`/search/users?q=${q}&limit=15`),
          this.request<{ collection?: ScTrack[] }>(`/search/tracks?q=${q}&limit=25`),
          this.request<{ collection?: ScPlaylist[] }>(`/search/albums?q=${q}&limit=12`),
          this.request<{ collection?: ScPlaylist[] }>(`/search/playlists?q=${q}&limit=12`),
        ]);

        if (usersRes.status === 'fulfilled') {
          for (const u of usersRes.value.collection || []) {
            if (u?.id && !usersMap.has(u.id)) usersMap.set(u.id, u);
          }
        }
        if (tracksRes.status === 'fulfilled') {
          for (const t of tracksRes.value.collection || []) {
            if (t?.id && !tracksMap.has(t.id)) tracksMap.set(t.id, t);
          }
        }
        if (albumsRes.status === 'fulfilled') {
          for (const a of albumsRes.value.collection || []) {
            if (a?.id && !albumsMap.has(a.id)) albumsMap.set(a.id, { ...a, is_album: true });
          }
        }
        if (playlistsRes.status === 'fulfilled') {
          for (const pl of playlistsRes.value.collection || []) {
            if (!pl?.id) continue;
            if (pl.is_album) {
              if (!albumsMap.has(pl.id)) albumsMap.set(pl.id, pl);
            } else if (!playlistsMap.has(pl.id)) {
              playlistsMap.set(pl.id, pl);
            }
          }
        }
      })
    );

    return {
      users: Array.from(usersMap.values()),
      tracks: Array.from(tracksMap.values()),
      albums: Array.from(albumsMap.values()),
      playlists: Array.from(playlistsMap.values()),
    };
  }

  private async resolveTranscodingUrl(
    sourceTrack: ScTrack,
    transcoding: ScTranscoding,
    reqOptions: { omitAuth?: boolean; agentOverride?: Agent } = {}
  ): Promise<string | null> {
    const url = new URL(transcoding.url);
    if (sourceTrack.track_authorization) {
      url.searchParams.set('track_authorization', sourceTrack.track_authorization);
    }
    try {
      const streamData = await this.request<{ url?: string }>(url.toString(), {
        omitAuth: reqOptions.omitAuth,
        agentOverride: reqOptions.agentOverride,
      });
      return streamData?.url || null;
    } catch {
      return null;
    }
  }

  private async findPlayableMirrorTrack(
    originalTrack: ScTrack,
    agentOverride?: Agent
  ): Promise<ScTrack | null> {
    const cleanTitle = normalizeTitleCore(originalTrack.title);
    const artist = (originalTrack.user?.username || '').replace(/\s+/g, ' ').trim();
    const queries = Array.from(
      new Set([`${artist} ${cleanTitle}`.trim(), cleanTitle].filter(Boolean))
    );

    let bestTrack: ScTrack | null = null;
    let bestScore = 44;

    for (const q of queries) {
      try {
        const res = await this.request<{ collection?: ScTrack[] }>(
          `/search/tracks?q=${encodeURIComponent(q)}&limit=18`,
          { omitAuth: true, agentOverride }
        );
        for (const cand of res.collection || []) {
          const s = scoreMirrorCandidate(originalTrack, cand);
          if (s > bestScore) {
            bestScore = s;
            bestTrack = cand;
          }
        }
        if (bestTrack && bestScore >= 68) break;
      } catch {
        // Ignore mirror search failure on this query
      }
    }

    return bestTrack;
  }

  async resolveTrackStream(
    track: ScTrack,
    quality: 'auto' | 'hls' | 'progressive' = 'auto',
    options?: StreamResolveOptions
  ): Promise<StreamResolveResult> {
    const effectivePref = options?.preferredProtocol ?? quality;
    const autoBypass = this.bypassHooks?.isAutoBypassEnabled?.() ?? true;

    let sourceTrack = track;
    if (!options?.skipOriginal) {
      if (!hasFullPlayableTranscoding(sourceTrack)) {
        try {
          sourceTrack = await this.request<ScTrack>(`/tracks/${track.id}`);
        } catch {
          // Keep original metadata if refresh fails
        }
      }

      const directCandidates = selectPreferredTranscodings(
        sourceTrack.media?.transcodings || [],
        effectivePref,
        false,
        3
      );
      for (const directTrans of directCandidates) {
        const directUrl = await this.resolveTranscodingUrl(sourceTrack, directTrans);
        if (!directUrl) continue;
        const finalUrl =
          options?.forceProxyRelay && this.bypassHooks?.wrapRelayUrl
            ? await this.bypassHooks.wrapRelayUrl(directUrl, false)
            : directUrl;
        return {
          url: finalUrl,
          protocol: directTrans.format.protocol === 'progressive' ? 'progressive' : 'hls',
          mimeType: directTrans.format.mime_type,
          preset: directTrans.preset,
          snipped: false,
        };
      }
    }

    // Geo-Bypass Stage 2: Anonymous non-RU locale + Widget API (bypasses account-region locks)
    if (autoBypass && !options?.skipOriginal) {
      const anonEndpoints = [
        { url: `/tracks/${track.id}`, src: 'anon-locale' as const },
        { url: `https://api-widget.soundcloud.com/tracks/${track.id}`, src: 'widget-api' as const },
      ];
      for (const ep of anonEndpoints) {
        try {
          const anonTrack = await this.request<ScTrack>(ep.url, { omitAuth: true });
          const anonCandidates = selectPreferredTranscodings(
            anonTrack.media?.transcodings || [],
            effectivePref,
            false,
            2
          );
          if (hasFullPlayableTranscoding(anonTrack)) {
            let anonUrl: string | null = null;
            let anonTrans: ScTranscoding | null = null;
            for (const candidate of anonCandidates) {
              anonUrl = await this.resolveTranscodingUrl(anonTrack, candidate, { omitAuth: true });
              if (anonUrl) { anonTrans = candidate; break; }
            }
            if (anonUrl && anonTrans) {
              const finalUrl =
                options?.forceProxyRelay && this.bypassHooks?.wrapRelayUrl
                  ? await this.bypassHooks.wrapRelayUrl(anonUrl, false)
                  : anonUrl;
              return {
                url: finalUrl,
                protocol: anonTrans.format.protocol === 'progressive' ? 'progressive' : 'hls',
                mimeType: anonTrans.format.mime_type,
                preset: anonTrans.preset,
                snipped: false,
              };
            }
          }
        } catch {
          // Continue to next bypass layer
        }
      }
    }

    // Geo-Bypass Stage 3: Auxiliary non-RU/BY Proxy Agent + Local MediaRelay Tunnel
    let geoAgent: Agent | undefined;
    if (autoBypass && this.bypassHooks?.ensureGeoBypassAgent) {
      geoAgent = await this.bypassHooks.ensureGeoBypassAgent().catch(() => undefined);
      if (geoAgent && !options?.skipOriginal) {
        try {
          const proxiedTrack = await this.request<ScTrack>(`/tracks/${track.id}`, {
            omitAuth: true,
            agentOverride: geoAgent,
          });
          const proxiedTrans = selectPreferredTranscoding(
            proxiedTrack.media?.transcodings || [],
            effectivePref,
            false
          );
          if (proxiedTrans && hasFullPlayableTranscoding(proxiedTrack)) {
            const rawUrl = await this.resolveTranscodingUrl(proxiedTrack, proxiedTrans, {
              omitAuth: true,
              agentOverride: geoAgent,
            });
            if (rawUrl) {
              // Session proxy уже несёт медиа-трафик — локальный ретранслятор не нужен
              // (открывает 127.0.0.1-чанки без прокси). Ретранслятор — только резерв.
              const viaSessionProxy = Boolean(this.bypassHooks?.isSessionProxyActive?.());
              const relayedUrl =
                !viaSessionProxy && this.bypassHooks.wrapRelayUrl
                  ? await this.bypassHooks.wrapRelayUrl(rawUrl, true)
                  : rawUrl;
              return {
                url: relayedUrl,
                protocol: proxiedTrans.format.protocol === 'progressive' ? 'progressive' : 'hls',
                mimeType: proxiedTrans.format.mime_type,
                preset: proxiedTrans.preset,
                snipped: false,
              };
            }
          }
        } catch {
          // Continue to mirror search
        }
      }
    }

    // Geo-Bypass Stage 4: Smart SoundCloud Unblocked Mirror Search (works even without any proxy!)
    if (autoBypass) {
      const mirror = await this.findPlayableMirrorTrack(track, geoAgent);
      if (mirror) {
        const mirrorTrans = selectPreferredTranscoding(
          mirror.media?.transcodings || [],
          effectivePref,
          false
        );
        if (mirrorTrans) {
          const mirrorUrl = await this.resolveTranscodingUrl(mirror, mirrorTrans, {
            omitAuth: true,
            agentOverride: geoAgent,
          });
          if (mirrorUrl) {
            const shouldRelay =
              !this.bypassHooks?.isSessionProxyActive?.() && Boolean(geoAgent || options?.forceProxyRelay);
            const finalUrl =
              shouldRelay && this.bypassHooks?.wrapRelayUrl
                ? await this.bypassHooks.wrapRelayUrl(mirrorUrl, Boolean(geoAgent))
                : mirrorUrl;
            return {
              url: finalUrl,
              protocol: mirrorTrans.format.protocol === 'progressive' ? 'progressive' : 'hls',
              mimeType: mirrorTrans.format.mime_type,
              preset: mirrorTrans.preset,
              snipped: false,
            };
          }
        }
      }
    }

    // Stage 5: 30-second snippet fallback (if label restricted full track to SNIP everywhere)
    const snippedTrans = selectPreferredTranscoding(
      sourceTrack.media?.transcodings || [],
      effectivePref,
      true
    );
    if (snippedTrans) {
      const snipUrl = await this.resolveTranscodingUrl(sourceTrack, snippedTrans);
      if (snipUrl) {
        const finalSnipUrl =
          options?.forceProxyRelay && this.bypassHooks?.wrapRelayUrl
            ? await this.bypassHooks.wrapRelayUrl(snipUrl, false)
            : snipUrl;
        return {
          url: finalSnipUrl,
          protocol: snippedTrans.format.protocol === 'progressive' ? 'progressive' : 'hls',
          mimeType: snippedTrans.format.mime_type,
          preset: snippedTrans.preset,
          snipped: true,
        };
      }
    }

    throw new Error(
      t('main.regionBlockedError')
    );
  }

  async getWaveform(waveformUrl: string): Promise<ScWaveformData | null> {
    if (!waveformUrl) return null;
    const jsonUrl = waveformUrl.replace(/\.png(\?.*)?$/i, '.json$1');
    const res = await httpRequest(jsonUrl, {
      agent: this.getAgent(),
      timeoutMs: 10000,
    });
    if (res.status < 200 || res.status >= 300) {
      return null;
    }
    const parsed = res.json<ScWaveformData>();
    if (!Array.isArray(parsed?.samples)) return null;
    return parsed;
  }

  async getTrackDetails(trackId: number): Promise<ScTrack | null> {
    try {
      return await this.request<ScTrack>(`/tracks/${trackId}`);
    } catch {
      return null;
    }
  }

  async getTrackComments(trackId: number, cursor?: string | null): Promise<PaginatedResult<ScComment>> {
    if (!Number.isSafeInteger(trackId) || trackId <= 0) throw new Error(t('main.apiBadTrack'));
    if (cursor) {
      const url = new URL(cursor);
      if (url.origin !== API_BASE || url.pathname !== `/tracks/${trackId}/comments`) throw new Error(t('main.apiCommentsPageInvalid'));
    }
    const result = await this.request<{ collection: ScComment[]; next_href?: string }>(
      cursor || `/tracks/${trackId}/comments?limit=30&threaded=1&filter_replies=0&linked_partitioning=1`,
      { useSessionFetchFallback: true }
    );
    return { items: result.collection || [], nextHref: result.next_href || null };
  }

  async postTrackComment(trackId: number, body: string): Promise<ScComment> {
    if (!Number.isSafeInteger(trackId) || trackId <= 0) throw new Error(t('main.apiBadTrack'));
    const text = body.trim();
    if (!text || text.length > 1000) throw new Error(t('main.apiCommentLength'));
    return this.request<ScComment>(`/tracks/${trackId}/comments`, {
      method: 'POST', body: { body: text },
    });
  }

  async getTrackLyrics(track: ScTrack): Promise<TrackLyricsResult> {
    let fullTrack = track;
    if (fullTrack.description === undefined && fullTrack.id) {
      const fetched = await this.getTrackDetails(track.id);
      if (fetched) {
        fullTrack = { ...track, ...fetched };
      }
    }

    const targetDurSec = Math.round((fullTrack.full_duration || fullTrack.duration || 0) / 1000);

    // 1) Настоящая синхронизация из описания: LRC-метки «[00:12.50] текст».
    const timed = extractTimedLrcFromDescription(fullTrack.description);
    if (timed) {
      return {
        trackId: track.id,
        source: 'description',
        plainLyrics: timed.plainText,
        syncedLines: timed.lines,
        description: (fullTrack.description || '').trim() || null,
        hasDescriptionLyrics: true,
      };
    }

    // 2) Текст в описании без таймкодов — показываем как есть, без фейковой подсветки.
    const descAnalysis = analyzeTrackDescription(fullTrack.description);
    if (descAnalysis.kind === 'lyrics' && descAnalysis.cleanedLyrics) {
      return {
        trackId: track.id,
        source: 'description',
        plainLyrics: descAnalysis.cleanedLyrics,
        description: descAnalysis.rawText || null,
        hasDescriptionLyrics: true,
      };
    }

    // Fallback to public lrclib.net database when description has no lyrics
    const cleaned = cleanTrackQueryForLyrics(fullTrack.title, fullTrack.user?.username);
    const queries = Array.from(
      new Set(
        [
          `${cleaned.artist} ${cleaned.title}`.trim(),
          ...buildBilingualSearchQueries(cleaned.title),
        ].filter(Boolean)
      )
    ).slice(0, 2);

    // Точный /api/get был слишком доверчив (±12 с и без сверки исполнителя —
    // подмешивались чужие версии того же названия), поэтому остаётся строгий поиск.
    for (const q of queries) {
      try {
        const res = await httpRequest(
          `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
          {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'Driftune/0.1.0 (https://github.com/driftune)',
            },
            agent: this.getAgent(),
            timeoutMs: 6500,
          }
        );
        if (res.status < 200 || res.status >= 300) continue;
        const hits = res.json<
          Array<{
            id?: number;
            trackName?: string;
            artistName?: string;
            duration?: number;
            plainLyrics?: string | null;
            syncedLyrics?: string | null;
          }>
        >();
        if (!Array.isArray(hits) || hits.length === 0) continue;

        const best = pickBestLrclibHit(hits, {
          title: cleaned.title,
          artist: cleaned.artist,
          durationSec: targetDurSec,
        });
        if (best) {
          const syncedLines = best.syncedLyrics ? parseLrcLyrics(best.syncedLyrics) : undefined;
          const plain =
            best.plainLyrics?.trim() ||
            (syncedLines && syncedLines.length > 0
              ? syncedLines.map((l) => l.text).join('\n')
              : null);
          if (plain) {
            return {
              trackId: track.id,
              source: 'lrclib',
              plainLyrics: plain,
              syncedLines: syncedLines && syncedLines.length > 0 ? syncedLines : undefined,
              description: descAnalysis.rawText || null,
              hasDescriptionLyrics: false,
            };
          }
        }
      } catch {
        // Ignore lrclib network failures gracefully
      }
    }

    return {
      trackId: track.id,
      source: 'none',
      plainLyrics: null,
      description: descAnalysis.rawText || null,
      hasDescriptionLyrics: false,
    };
  }
}
