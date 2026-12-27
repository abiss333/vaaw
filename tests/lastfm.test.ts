/**
 * Last.fm: правила скрабблинга, сервис (подпись, вход, очередь, ретраи)
 * и хранение ключа сессии в сторе (safeStorage-шифртекст, не открытый текст).
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const mocks = vi.hoisted(() => ({ tmp: '', openedUrls: [] as string[] }));

vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.tmp,
    getLocale: () => 'en-US',
    on: vi.fn(),
  },
  net: { fetch: vi.fn(async () => ({ json: async () => ({}) })) },
  shell: {
    openExternal: vi.fn(async (url: string) => {
      mocks.openedUrls.push(url);
    }),
  },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`E:${value}`, 'utf8'),
    decryptString: (buf: Buffer) => {
      const text = buf.toString('utf8');
      return text.startsWith('E:') ? text.slice(2) : text;
    },
  },
}));

import {
  normalizeLastfmScrobbleItem,
  shouldScrobble,
  trimLastfmQueue,
  type LastfmScrobbleItem,
} from '../src/shared/lastfm';
import { LastfmService, signLastfmParams, type LastfmStoreLike } from '../src/main/lastfm';
import { AppStore } from '../src/main/store';

const NOW = 1_700_000_000;

class FakeStore implements LastfmStoreLike {
  key: string | null = null;
  username: string | undefined;
  queue: LastfmScrobbleItem[] = [];
  getLastfmSessionKey() { return this.key; }
  setLastfmCredentials(sessionKey: string, username: string) { this.key = sessionKey; this.username = username; }
  clearLastfmCredentials() { this.key = null; this.username = undefined; this.queue = []; }
  getLastfmUsername() { return this.username; }
  getLastfmQueue() { return [...this.queue]; }
  setLastfmQueue(queue: LastfmScrobbleItem[]) { this.queue = [...queue]; }
}

interface RecordedCall { method: string; body: URLSearchParams }

function makeService(behavior: (method: string, body: URLSearchParams) => unknown) {
  const store = new FakeStore();
  const calls: RecordedCall[] = [];
  const fetchFn = async (_url: string, init: { body: string }) => {
    const body = new URLSearchParams(init.body);
    const method = body.get('method') ?? '';
    calls.push({ method, body });
    const payload = await behavior(method, body);
    return { json: async () => payload };
  };
  const service = new LastfmService(store, {
    creds: { apiKey: 'KEY', apiSecret: 'SECRET' },
    fetchFn,
    openExternal: async (url) => { mocks.openedUrls.push(url); },
    sleep: async () => undefined,
    nowSec: () => NOW,
  });
  return { store, calls, service };
}

const trackItem: LastfmScrobbleItem = {
  artist: 'Boreal Sound', track: 'Ночной город', album: '', durationSec: 194, timestamp: NOW - 100,
};

describe('lastfm rules', () => {
  it('scrobbles after half the track or 4 minutes, whichever comes first', () => {
    expect(shouldScrobble(600, 239)).toBe(false);
    expect(shouldScrobble(600, 240)).toBe(true);
    expect(shouldScrobble(120, 59)).toBe(false);
    expect(shouldScrobble(120, 60)).toBe(true);
    expect(shouldScrobble(480, 240)).toBe(true);
  });

  it('never scrobbles tracks shorter than 30 seconds', () => {
    expect(shouldScrobble(29, 29)).toBe(false);
    expect(shouldScrobble(20, 20)).toBe(false);
    expect(shouldScrobble(30, 15)).toBe(true);
    expect(shouldScrobble(0, 100)).toBe(false);
  });

  it('normalizes queue items and rejects future timestamps', () => {
    expect(normalizeLastfmScrobbleItem(trackItem, NOW)).toEqual(trackItem);
    expect(normalizeLastfmScrobbleItem({ ...trackItem, timestamp: NOW + 3600 }, NOW)).toBeNull();
    expect(normalizeLastfmScrobbleItem({ track: 'No Artist', timestamp: NOW }, NOW)).toBeNull();
  });

  it('trims the queue to the newest 200 items', () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ ...trackItem, track: `T${i}` }));
    const trimmed = trimLastfmQueue(many);
    expect(trimmed).toHaveLength(200);
    expect(trimmed[0].track).toBe('T50');
  });
});

describe('lastfm signing', () => {
  it('signs sorted params + secret, ignoring format', () => {
    const expected = createHash('md5').update('a1b2s3cret', 'utf8').digest('hex');
    expect(signLastfmParams({ b: '2', a: '1', format: 'json' }, 's3cret')).toBe(expected);
  });
});

describe('lastfm service: configuration and auth', () => {
  beforeEach(() => { mocks.openedUrls = []; });

  it('without build creds the section stays unconfigured and no request is made', async () => {
    const store = new FakeStore();
    let fetchCalls = 0;
    const service = new LastfmService(store, {
      creds: { apiKey: '', apiSecret: '' },
      fetchFn: async () => { fetchCalls++; return { json: async () => ({}) }; },
    });
    expect(service.getStatus()).toMatchObject({ configured: false, connected: false });
    service.connect();
    expect(service.getStatus().authError).toBe('not_configured');
    expect(fetchCalls).toBe(0);
  });

  it('connect flow: token, browser page, session polling, credentials stored', async () => {
    let sessionAttempts = 0;
    const { store, calls, service } = makeService((method) => {
      if (method === 'auth.getToken') return { token: 'TOK1' };
      if (method === 'auth.getSession') {
        sessionAttempts++;
        return sessionAttempts === 1 ? { error: 14 } : { session: { key: 'SK-1', name: 'bob' } };
      }
      return {};
    });
    const immediate = service.connect();
    expect(immediate.authPending).toBe(true);
    await vi.waitFor(() => {
      expect(service.getStatus()).toMatchObject({ connected: true, username: 'bob', authPending: false });
    });
    expect(store.key).toBe('SK-1');
    expect(mocks.openedUrls).toEqual(['https://www.last.fm/api/auth/?api_key=KEY&token=TOK1']);
    const getSessionCall = calls.find((c) => c.method === 'auth.getSession');
    expect(getSessionCall?.body.get('api_sig')).toBeTruthy();
    expect(getSessionCall?.body.has('sk')).toBe(false);
  });
});

describe('lastfm service: now playing and scrobble queue', () => {
  beforeEach(() => { mocks.openedUrls = []; });

  it('now playing sends signed request with session key when connected', async () => {
    const { store, calls, service } = makeService(() => ({ track: {} }));
    store.key = 'SK-1';
    expect(await service.nowPlaying({ artist: 'A', track: 'T', album: '', durationSec: 200 })).toBe(true);
    const call = calls.find((c) => c.method === 'track.updateNowPlaying');
    expect(call?.body.get('sk')).toBe('SK-1');
    expect(call?.body.get('api_sig')).toBeTruthy();
    expect(call?.body.get('duration')).toBe('200');
  });

  it('drops events silently while disconnected (no queue buildup)', async () => {
    const { store, service } = makeService(() => ({}));
    expect(await service.nowPlaying({ artist: 'A', track: 'T', album: '', durationSec: 10 })).toBe(false);
    expect(await service.scrobble(trackItem)).toBe(false);
    expect(store.queue).toHaveLength(0);
  });

  it('scrobble is queued and flushed on success', async () => {
    const { store, calls, service } = makeService(() => ({ scrobbles: {} }));
    store.key = 'SK-1';
    expect(await service.scrobble(trackItem)).toBe(true);
    await vi.waitFor(() => expect(store.queue).toHaveLength(0));
    const call = calls.find((c) => c.method === 'track.scrobble');
    expect(call?.body.get('artist[0]')).toBe('Boreal Sound');
    expect(call?.body.get('timestamp[0]')).toBe(String(NOW - 100));
    expect(call?.body.get('duration[0]')).toBe('194');
  });

  it('keeps the queue on network failure and retries later', async () => {
    let online = false;
    const { store, service } = makeService(() => {
      if (!online) throw new Error('offline');
      return { scrobbles: {} };
    });
    store.key = 'SK-1';
    await service.scrobble(trackItem);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(store.queue).toHaveLength(1);
    online = true;
    await service.flushQueue();
    expect(store.queue).toHaveLength(0);
  });

  it('invalid session key (API 9) clears credentials and the queue', async () => {
    const { store, service } = makeService(() => ({ error: 9 }));
    store.key = 'SK-DEAD';
    store.username = 'bob';
    await service.scrobble(trackItem);
    await vi.waitFor(() => expect(store.key).toBeNull());
    expect(store.username).toBeUndefined();
    expect(store.queue).toHaveLength(0);
  });

  it('disconnect clears credentials and queue', async () => {
    const { store, service } = makeService(() => ({}));
    store.key = 'SK-1';
    store.username = 'bob';
    store.queue = [trackItem];
    const status = service.disconnect();
    expect(status.connected).toBe(false);
    expect(store.key).toBeNull();
    expect(store.queue).toHaveLength(0);
  });
});

describe('lastfm store: session key encryption at rest', () => {
  beforeEach(() => { mocks.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-lastfm-test-')); });
  afterEach(() => { fs.rmSync(mocks.tmp, { recursive: true, force: true }); });

  it('session key is stored encrypted and survives saveSettings + reload', () => {
    const store = new AppStore(mocks.tmp);
    store.setLastfmCredentials('SESSIONKEY123', 'bob');
    store.setLastfmQueue([trackItem]);
    const rawText = fs.readFileSync(path.join(mocks.tmp, 'driftune-config.json'), 'utf8');
    expect(rawText).not.toContain('SESSIONKEY123');
    // Сохранение обычных настроек не должно сносить креды и очередь Last.fm.
    store.saveSettings({ ...store.getSettings(), volume: 0.4 });
    const reopened = new AppStore(mocks.tmp);
    expect(reopened.getLastfmSessionKey()).toBe('SESSIONKEY123');
    expect(reopened.getLastfmUsername()).toBe('bob');
    expect(reopened.getLastfmQueue()).toEqual([trackItem]);
  });

  it('clear removes key, username and queue', () => {
    const store = new AppStore(mocks.tmp);
    store.setLastfmCredentials('SESSIONKEY123', 'bob');
    store.setLastfmQueue([trackItem]);
    store.clearLastfmCredentials();
    const reopened = new AppStore(mocks.tmp);
    expect(reopened.getLastfmSessionKey()).toBeNull();
    expect(reopened.getLastfmUsername()).toBeUndefined();
    expect(reopened.getLastfmQueue()).toEqual([]);
  });
});
