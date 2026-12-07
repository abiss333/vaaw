import fs from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { CHROME_EXTENSION_ID } from '../src/shared/chromeBridge';
const root = 'resources/chrome-extension/';
function event() { return { addListener: vi.fn() }; }
function store() {
  const values: Record<string, unknown> = {};
  return { values, get: async (keys: string | string[]) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map(key => [key, values[key]])), set: async (next: object) => { Object.assign(values, next); }, remove: async (key: string) => { delete values[key]; }, clear: async () => { Object.keys(values).forEach(key => delete values[key]); } };
}
describe('Chrome companion least privilege and dormant renewal', () => {
  it('has a stable matching extension ID and no all-sites access', () => {
    const manifest = JSON.parse(fs.readFileSync(root + 'manifest.json', 'utf8'));
    const id = [...createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest().subarray(0, 16)].map(b => String.fromCharCode(97 + (b >> 4), 97 + (b & 15))).join('');
    expect(id).toBe(CHROME_EXTENSION_ID);
    expect(manifest.host_permissions).toEqual(['https://soundcloud.com/*']);
    expect(manifest.permissions).toEqual(['cookies', 'nativeMessaging', 'storage', 'alarms']);
    expect(manifest.content_scripts).toBeUndefined(); expect(manifest.externally_connectable).toBeUndefined();
  });
  it('the disabled renewal function performs zero cookie reads, requests or tab actions', async () => {
    const source = fs.readFileSync(root + 'renewal-experiment.js', 'utf8').replace('export const ', 'const ').replace('export async function ', 'async function ') + '\nglobalThis.check = tryBackgroundRenewal;';
    const browser = { cookies: { get: vi.fn() }, tabs: { create: vi.fn() } }; const fetcher = vi.fn();
    const context = { chrome: browser, fetch: fetcher, check: null as unknown };
    runInNewContext(source, context);
    expect(await (context.check as () => Promise<object>)()).toMatchObject({ attempted: false, reason: 'disabled' });
    expect(fetcher).not.toHaveBeenCalled(); expect(browser.cookies.get).not.toHaveBeenCalled(); expect(browser.tabs.create).not.toHaveBeenCalled();
  });
  it('pairs and transfers a cookie without persisting the access token or using HTTP', async () => {
    const local = store(), session = store(); const token = 'fake-cookie-for-unit-test';
    const native = vi.fn(async (_host, request) => {
      if (request.action === 'pair') return { ok: true, linkKey: 'link-only', bootId: 'boot' };
      if (request.action === 'status') return { ok: true, needsToken: true, bootId: 'boot', experimentalRenewalEnabled: true };
      return { ok: true, username: 'User', bootId: 'boot' };
    });
    const chrome = { runtime: { id: CHROME_EXTENSION_ID, sendNativeMessage: native, onMessage: event(), onInstalled: event(), onStartup: event() }, storage: { local, session }, cookies: { get: vi.fn(async () => ({ value: token })), onChanged: event() }, alarms: { create: vi.fn(), onAlarm: event() } };
    const renewal = vi.fn(); const fetcher = vi.fn();
    const source = fs.readFileSync(root + 'background.js', 'utf8').replace(/^import .*;\r?\n/, '');
    runInNewContext(source, { chrome, crypto: webcrypto, TextEncoder, BACKGROUND_RENEWAL_ENABLED: false, tryBackgroundRenewal: renewal, fetch: fetcher });
    const listener = chrome.runtime.onMessage.addListener.mock.calls[0][0];
    await new Promise(resolve => listener({ action: 'pair', code: '12345678' }, { id: CHROME_EXTENSION_ID }, resolve));
    expect(native).toHaveBeenCalledWith('app.wavecloud.chrome_bridge', { action: 'sync', linkKey: 'link-only', token });
    expect(JSON.stringify(local.values)).not.toContain(token); expect(JSON.stringify(session.values)).not.toContain(token);
    expect(renewal).not.toHaveBeenCalled(); expect(fetcher).not.toHaveBeenCalled();
  });
});
