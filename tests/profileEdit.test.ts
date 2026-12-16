import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoundCloudApi } from '../src/main/soundcloud/api';
import { changedProfileFields, normalizeProfileEdit } from '../src/shared/profileEdit';
import type { ScUser } from '../src/shared/types';

const before = { id: 123, username: 'old', first_name: 'Anna', last_name: '', city: 'Berlin', country_code: 'DE', description: 'Bio', avatar_url: '', permalink_url: '', followers_count: 0, followings_count: 0 } satisfies ScUser;
const fresh = { ...before, username: 'new', city: '', country_code: 'FR' };
function setup(initialToken: string | null = 'secret') {
  let token = initialToken;
  const refreshed = vi.fn();
  const api = new SoundCloudApi({} as never, () => undefined, () => token, undefined, refreshed);
  const request = vi.spyOn(api as unknown as { request: (...args: unknown[]) => Promise<unknown> }, 'request');
  return { api, request, refreshed, setToken: (value: string | null) => { token = value; } };
}
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('profile fields', () => {
  it('normalizes only allowed fields and permits clearing optional fields', () => {
    expect(normalizeProfileEdit({ username: ' Name ', description: '  bio\n', city: ' ', country_code: ' fr ' })).toEqual({ username: 'Name', description: '  bio\n', city: '', country_code: 'FR' });
    expect(changedProfileFields(before, { username: 'old', city: '', first_name: 'Anna' })).toEqual({ city: '' });
  });
  it.each([null, [], { username: ' ' }, { country_code: 'Germany' }, { city: 123 }, { id: 1 }, { city: 'x'.repeat(10001) }])('rejects invalid IPC input %j', input => {
    expect(() => normalizeProfileEdit(input)).toThrow();
  });
});

describe('profile writes', () => {
  it('pins the account, sends only changed fields and confirms via /me before refreshing', async () => {
    const { api, request, refreshed } = setup();
    request.mockResolvedValueOnce(before).mockResolvedValueOnce({}).mockResolvedValueOnce(fresh);
    expect(await api.updateProfile(123, { username: 'new', first_name: 'Anna', city: '', country_code: 'fr' })).toEqual(fresh);
    expect(request.mock.calls[1]).toEqual(['/me', { method: 'PUT', body: { username: 'new', city: '', country_code: 'FR' }, tokenOverride: 'secret', preferSessionFetch: true }]);
    expect(request.mock.calls[2][0]).toMatch(/^\/me\?_wc_profile=/);
    expect(request.mock.calls[2][1]).toEqual({ tokenOverride: 'secret' });
    expect(refreshed).toHaveBeenCalledOnce();
    expect(refreshed).toHaveBeenCalledWith(fresh);
  });
  it('does not write for no changes or unauthenticated users', async () => {
    const one = setup(); one.request.mockResolvedValueOnce(before);
    expect(await one.api.updateProfile(123, { username: 'old' })).toEqual(before);
    expect(one.request).toHaveBeenCalledTimes(1);
    const two = setup(null);
    await expect(two.api.updateProfile(123, { city: 'Paris' })).rejects.toThrow('войдите');
    expect(two.request).not.toHaveBeenCalled();
  });
  it('rejects invalid fields before any request', async () => {
    const { api, request } = setup();
    await expect(api.updateProfile(123, { id: '456' } as never)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it('prevents writing to another account and detects token rotation before the write', async () => {
    const a = setup(); a.request.mockResolvedValueOnce({ ...before, id: 456 });
    await expect(a.api.updateProfile(123, { city: 'Paris' })).rejects.toThrow('Аккаунт изменился');
    expect(a.request).toHaveBeenCalledTimes(1);
    const b = setup(); b.request.mockImplementationOnce(async () => { b.setToken('new-token'); return before; });
    await expect(b.api.updateProfile(123, { city: 'Paris' })).rejects.toThrow('Аккаунт изменился');
    expect(b.request).toHaveBeenCalledTimes(1);
  });
  it('does not refresh state on API errors or account rotation during confirmation', async () => {
    const a = setup(); a.request.mockResolvedValueOnce(before).mockResolvedValueOnce({ errors: [{ message: 'bad' }] });
    await expect(a.api.updateProfile(123, { city: 'Paris' })).rejects.toThrow('ошибку');
    expect(a.refreshed).not.toHaveBeenCalled();
    const b = setup(); b.request.mockResolvedValueOnce(before).mockResolvedValueOnce({}).mockImplementationOnce(async () => { b.setToken(null); return fresh; });
    await expect(b.api.updateProfile(123, { username: 'new' })).rejects.toThrow('Аккаунт изменился');
    expect(b.refreshed).not.toHaveBeenCalled();
  });
  it('waits for eventual consistency but never treats HTTP success as confirmation', async () => {
    vi.useFakeTimers();
    const a = setup(); a.request.mockResolvedValueOnce(before).mockResolvedValueOnce({}).mockResolvedValueOnce(before).mockResolvedValueOnce(fresh);
    const operation = a.api.updateProfile(123, { username: 'new' });
    await vi.runAllTimersAsync(); expect(await operation).toEqual(fresh);
    const b = setup(); b.request.mockResolvedValueOnce(before).mockResolvedValueOnce({}).mockResolvedValue(before);
    const check = expect(b.api.updateProfile(123, { username: 'new' })).rejects.toThrow('не подтвердил');
    await vi.runAllTimersAsync(); await check;
    expect(b.refreshed).not.toHaveBeenCalled();
  });
  it('rejects a different user in the confirmation response', async () => {
    const { api, request, refreshed } = setup();
    request.mockResolvedValueOnce(before).mockResolvedValueOnce({}).mockResolvedValueOnce({ ...fresh, id: 999 });
    await expect(api.updateProfile(123, { username: 'new' })).rejects.toThrow('Аккаунт изменился');
    expect(refreshed).not.toHaveBeenCalled();
  });
});

describe('profile transport', () => {
  it('sends a flat JSON PUT through the session and reads the confirmation using the pinned account', async () => {
    const http = await import('../src/main/network/httpClient');
    const response = (data: unknown) => ({ status: 200, headers: {}, body: JSON.stringify(data), json: <T>() => data as T });
    const reads = vi.spyOn(http, 'httpRequest').mockResolvedValueOnce(response(before)).mockResolvedValueOnce(response(fresh));
    const sessionFetch = vi.fn(async () => ({ status: 200, body: '{}' }));
    const api = new SoundCloudApi({ getClientId: async () => 'client', getAppVersion: () => '1' } as never, () => undefined, () => 'test-token', () => sessionFetch);
    await expect(api.updateProfile(123, { username: 'new' })).resolves.toEqual(fresh);
    expect(sessionFetch).toHaveBeenCalledOnce();
    const [url, init] = sessionFetch.mock.calls[0] as unknown as [string, { method: string; headers: Record<string, string>; body: string }];
    expect(new URL(url).pathname).toBe('/me');
    expect(init.method).toBe('PUT');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers.Authorization).toBe('OAuth test-token');
    expect(JSON.parse(init.body)).toEqual({ username: 'new' });
    expect(reads).toHaveBeenCalledTimes(2);
  });
});
