import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChromeBridge } from '../src/main/chrome/bridge';
import { challenge, digest, matchesSignature, signature, validToken } from '../src/main/chrome/protocol';
import type { ScAuthState, ScUser } from '../src/shared/types';
const roots: string[] = [];
afterEach(() => { roots.splice(0).forEach(root => fs.rmSync(root, { recursive: true, force: true })); vi.useRealTimers(); });
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wavecloud-bridge-test-')); roots.push(root);
  let user: ScUser | null = null; let token: string | null = null;
  const validate = vi.fn(async (_token: string) => ({ id: 1, username: 'Chrome User' } as ScUser));
  const adopt = vi.fn(async (next: string, active: () => boolean) => {
    if (!active()) throw new Error('revoked');
    token = next; user = { id: 1, username: 'Chrome User' } as ScUser;
    return { isAuthenticated: true, user } as ScAuthState;
  });
  const bridge = new ChromeBridge({ root, resources: root, prepare: async () => undefined, getUser: () => user, getToken: () => token, validate, adopt });
  const pair = async () => {
    const { pairingCode } = bridge.beginPairing();
    const response = await bridge.handleMessage({ action: 'pair', code: pairingCode }) as { ok: boolean; linkKey: string };
    expect(response.ok).toBe(true); return response.linkKey;
  };
  return { bridge, pair, root, validate, adopt, setUser: (value: ScUser | null) => { user = value; } };
}
const ACCESS = 'soundcloud-access-token-test-only';
describe('local Chrome bridge protocol', () => {
  it('authenticates the server and binds each request to its challenge', () => {
    const secret = 's'.repeat(64), hello = challenge(secret);
    expect(matchesSignature(secret, `server\n${hello.nonce}`, hello.mac)).toBe(true);
    const payload = '{"action":"status"}';
    const mac = signature(secret, `client\n${hello.nonce}\n${payload}`);
    expect(matchesSignature(secret, `client\n${hello.nonce}\n${payload}`, mac)).toBe(true);
    expect(matchesSignature(secret, `client\nother\n${payload}`, mac)).toBe(false);
    expect(matchesSignature('other', `server\n${hello.nonce}`, hello.mac)).toBe(false);
    expect(matchesSignature(secret, 'x', '../secret')).toBe(false);
  });
  it.each([null, '', 'short', 'token with whitespace', 'A'.repeat(8193), 'токен-токен-токен'])('rejects invalid token %s', token => { expect(validToken(token)).toBe(false); });
  it('accepts bounded ASCII tokens', () => expect(validToken(ACCESS)).toBe(true));
  it('does not store the access token or raw link key in pairing state', async () => {
    const { bridge, pair, root } = fixture(); const linkKey = await pair();
    await bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS });
    const saved = fs.readFileSync(path.join(root, 'link.json'), 'utf8');
    expect(saved).not.toContain(ACCESS); expect(saved).not.toContain(linkKey); expect(saved).toContain(digest(linkKey));
    expect(JSON.stringify(bridge.getStatus())).not.toContain(ACCESS);
  });
  it('requires pairing before a token can be validated or imported', async () => {
    const { bridge, adopt, validate } = fixture();
    expect(await bridge.handleMessage({ action: 'sync', linkKey: 'fake', token: ACCESS })).toMatchObject({ ok: false, code: 'not_paired' });
    expect(adopt).not.toHaveBeenCalled(); expect(validate).not.toHaveBeenCalled();
  });
  it('expires pairing and caps incorrect attempts', async () => {
    vi.useFakeTimers(); const { bridge } = fixture(); const status = bridge.beginPairing();
    for (let i = 0; i < 5; i++) await bridge.handleMessage({ action: 'pair', code: 'incorrect' });
    expect(await bridge.handleMessage({ action: 'pair', code: status.pairingCode })).toMatchObject({ ok: false });
    const fresh = bridge.beginPairing(); vi.advanceTimersByTime(180001);
    expect(await bridge.handleMessage({ action: 'pair', code: fresh.pairingCode })).toMatchObject({ ok: false });
  });
  it('validates a same-account session and avoids duplicate imports', async () => {
    const { bridge, pair, adopt } = fixture(); const linkKey = await pair();
    expect(await bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS })).toMatchObject({ ok: true, username: 'Chrome User' });
    await bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS });
    expect(adopt).toHaveBeenCalledTimes(1);
    expect(await bridge.handleMessage({ action: 'status', linkKey })).toMatchObject({ ok: true, needsToken: false, experimentalRenewalEnabled: false });
  });
  it('requires explicit desktop confirmation to switch accounts', async () => {
    const { bridge, pair, setUser, adopt } = fixture(); setUser({ id: 99, username: 'Current' } as ScUser);
    const linkKey = await pair();
    expect(await bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS })).toMatchObject({ code: 'account_confirmation_required' });
    expect(adopt).not.toHaveBeenCalled(); expect(bridge.getStatus().pendingAccount).toEqual({ id: 1, username: 'Chrome User' });
    await bridge.confirmAccount(); expect(adopt).toHaveBeenCalledTimes(1);
  });
  it('rejects malformed successful validation responses', async () => {
    const { bridge, pair, validate, adopt } = fixture(); const linkKey = await pair(); validate.mockResolvedValue({} as ScUser);
    expect(await bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS })).toMatchObject({ code: 'validation_failed' });
    expect(adopt).not.toHaveBeenCalled();
  });
  it('does not overwrite the application session when validation fails', async () => {
    const { bridge, pair, validate, adopt } = fixture(); const linkKey = await pair(); validate.mockRejectedValue(new Error('401'));
    expect(await bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS })).toMatchObject({ code: 'validation_failed' });
    expect(adopt).not.toHaveBeenCalled();
  });
  it('revokes pairing and refuses late validation results after disconnect', async () => {
    const { bridge, pair, validate, adopt } = fixture(); const linkKey = await pair();
    let finish!: (user: ScUser) => void; validate.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const pending = bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS });
    await Promise.resolve(); bridge.disconnect(); finish({ id: 1, username: 'User' } as ScUser);
    expect(await pending).toMatchObject({ code: 'not_paired' }); expect(adopt).not.toHaveBeenCalled();
    expect(await bridge.handleMessage({ action: 'status', linkKey })).toMatchObject({ code: 'not_paired' });
  });
  it('keeps only one in-flight browser import', async () => {
    const { bridge, pair, validate } = fixture(); const linkKey = await pair();
    let finish!: (user: ScUser) => void; validate.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const first = bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS }); await Promise.resolve();
    expect(await bridge.handleMessage({ action: 'sync', linkKey, token: ACCESS + '2' })).toMatchObject({ code: 'busy' });
    finish({ id: 1, username: 'User' } as ScUser); await first;
  });
  it('does not delete the application token when Chrome loses its cookie', async () => {
    const { bridge, pair, adopt } = fixture(); const linkKey = await pair();
    expect(await bridge.handleMessage({ action: 'cookie_missing', linkKey })).toMatchObject({ ok: true });
    expect(adopt).not.toHaveBeenCalled();
  });
  it('does not provide any remote activation path for the experiment', async () => {
    const { bridge, pair } = fixture(); const linkKey = await pair();
    expect(await bridge.handleMessage({ action: 'enableRenewal', linkKey })).toMatchObject({ ok: false });
    expect(bridge.getStatus().experimentalRenewalEnabled).toBe(false);
  });
});
