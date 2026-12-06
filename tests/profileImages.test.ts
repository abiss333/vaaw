import { describe, expect, it, vi, beforeEach } from 'vitest';
import { decodeProfileImage, prepareVisualUpload, profileImageKey } from '../src/main/soundcloud/profileImages';
const mock = vi.hoisted(() => ({ http: vi.fn() }));
vi.mock('../src/main/network/httpClient', () => ({ httpRequest: mock.http }));
import { SoundCloudApi } from '../src/main/soundcloud/api';
const bytes = Buffer.from([255, 216, 255, 224, 1, 2, 255, 217]);
const data = 'data:image/jpeg;base64,' + bytes.toString('base64');
const policy = { url: 'https://sc-visuals.s3.amazonaws.com/', fields: { key: 'visuals/example.jpg', policy: 'signed-value', 'x-amz-signature': 'signature' } };
beforeEach(() => vi.clearAllMocks());
describe('profile image validation and signed upload', () => {
  it('decodes the prepared JPEG without changing bytes', () => { expect(decodeProfileImage('avatar', data)).toEqual(bytes); });
  it.each(['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,YmFk', 'https://example.com/image.jpg'])('rejects unsupported data %s', input => {
    expect(() => decodeProfileImage('banner', input)).toThrow();
  });
  it('rejects invalid kind and oversized data', () => {
    expect(() => decodeProfileImage('track' as 'avatar', data)).toThrow();
    expect(() => decodeProfileImage('avatar', 'data:image/jpeg;base64,' + 'A'.repeat(2800001))).toThrow();
  });
  it.each(['http://sc-visuals.s3.amazonaws.com/', 'https://localhost/', 'https://sc-visuals.s3.amazonaws.com.evil.com/', 'https://user:password@sc-visuals.s3.amazonaws.com/', 'https://169.254.169.254/'])('rejects unsafe policy URL %s', url => {
    expect(() => prepareVisualUpload({ ...policy, url }, bytes)).toThrow();
  });
  it('builds multipart fields and binary file, without an account token', () => {
    const result = prepareVisualUpload(policy, bytes);
    expect(result.imageUrl).toBe(policy.url + policy.fields.key);
    expect(result.body.includes(bytes)).toBe(true);
    expect(result.body.toString()).toContain('name="x-amz-signature"');
    expect(result.body.toString()).not.toContain('Authorization');
  });
  it('rejects malformed fields', () => {
    expect(() => prepareVisualUpload({ ...policy, fields: { key: 'x', 'bad"\r\n': 'evil' } }, bytes)).toThrow();
  });
});
describe('confirmed SoundCloud image writes', () => {
  const before = { id: 123, username: 'test', permalink: 'test', avatar_url: 'https://i1.sndcdn.com/avatars-old-large.jpg' };
  const fresh = { ...before, avatar_url: 'https://i1.sndcdn.com/avatars-new-large.jpg' };
  const freshBanner = { ...before, visuals: { visuals: [{ visual_url: policy.url + policy.fields.key }] } };
  function setup(token: string | null = 'account-secret') {
    const agent = {};
    const api = new SoundCloudApi({} as never, () => agent as never, () => token);
    const request = vi.spyOn(api as unknown as { request: (...args: unknown[]) => Promise<unknown> }, 'request');
    return { api, request, agent };
  }
  it('compares CDN asset identities rather than sizes or query strings', () => {
    expect(profileImageKey('https://i1.sndcdn.com/avatars-abc-large.jpg?a=1')).toBe(profileImageKey('https://i2.sndcdn.com/avatars-abc-t500x500.jpg'));
    expect(profileImageKey('not-a-url')).toBe('');
  });
  it('uses session PUT and only returns after own and public profiles agree', async () => {
    const { api, request } = setup();
    request.mockResolvedValueOnce(before).mockResolvedValueOnce({ avatar_url: fresh.avatar_url }).mockResolvedValueOnce(fresh).mockResolvedValueOnce(fresh);
    expect(await api.uploadProfileImage('avatar', data)).toEqual(fresh);
    expect(request).toHaveBeenCalledWith('/me/profile/avatar', { method: 'PUT', body: { image_data: bytes.toString('base64') }, tokenOverride: 'account-secret', preferSessionFetch: true });
    expect(request.mock.calls[3][1]).toMatchObject({ omitAuth: true });
    expect(mock.http).not.toHaveBeenCalled();
  });
  it('presigns, uploads through selected proxy without token, then confirms the public banner', async () => {
    const { api, request, agent } = setup();
    request.mockResolvedValueOnce(before).mockResolvedValueOnce(policy).mockResolvedValueOnce({ image_url: policy.url + policy.fields.key }).mockResolvedValueOnce(freshBanner).mockResolvedValueOnce(freshBanner);
    mock.http.mockResolvedValue({ status: 204 });
    expect(await api.uploadProfileImage('banner', data)).toEqual(freshBanner);
    expect(mock.http).toHaveBeenCalledWith(policy.url, expect.objectContaining({ agent, maxRedirects: 0, method: 'POST' }));
    expect(JSON.stringify(mock.http.mock.calls[0][1])).not.toContain('account-secret');
    expect(request.mock.calls[2]).toEqual(['/visuals', { method: 'POST', body: { image_url: policy.url + policy.fields.key }, tokenOverride: 'account-secret' }]);
  });
  it('does not commit a failed S3 upload', async () => {
    const { api, request } = setup(); request.mockResolvedValueOnce(before).mockResolvedValueOnce(policy); mock.http.mockResolvedValue({ status: 403 });
    await expect(api.uploadProfileImage('banner', data)).rejects.toThrow('HTTP 403');
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('rejects unauthenticated writes', async () => {
    const { api, request } = setup(null);
    await expect(api.uploadProfileImage('avatar', data)).rejects.toThrow('войдите');
    expect(request).not.toHaveBeenCalled();
  });
  it('does not report success for a 200 response containing errors', async () => {
    const { api, request } = setup(); request.mockResolvedValueOnce(before).mockResolvedValueOnce({ errors: [{ message: 'invalid image' }] });
    await expect(api.uploadProfileImage('avatar', data)).rejects.toThrow('ошибку сохранения');
  });
  it.each(['unchanged', 'public-stale', 'unexpected-asset'])('does not report false success when %s', async mode => {
    vi.useFakeTimers();
    try {
      const { api, request } = setup();
      request.mockImplementation(async (path) => {
        if (path === '/me') return before;
        if (path === '/me/profile/avatar') return { avatar_url: mode === 'unexpected-asset' ? 'https://i1.sndcdn.com/avatars-other-large.jpg' : fresh.avatar_url };
        if (String(path).startsWith('/users/')) return mode === 'unexpected-asset' ? fresh : before;
        return mode === 'unchanged' ? before : fresh;
      });
      const check = expect(api.uploadProfileImage('avatar', data)).rejects.toThrow('IMAGE_NOT_CONFIRMED');
      await vi.runAllTimersAsync(); await check;
    } finally { vi.useRealTimers(); }
  });
  it('waits for eventual processing instead of announcing immediate success', async () => {
    vi.useFakeTimers();
    try {
      const { api, request } = setup();
      request.mockResolvedValueOnce(before).mockResolvedValueOnce({ avatar_url: fresh.avatar_url })
        .mockResolvedValueOnce(before).mockResolvedValueOnce(before)
        .mockResolvedValueOnce(fresh).mockResolvedValueOnce(fresh);
      const operation = api.uploadProfileImage('avatar', data);
      await vi.runAllTimersAsync(); expect(await operation).toEqual(fresh);
    } finally { vi.useRealTimers(); }
  });
  it('rejects an account mismatch in confirmation', async () => {
    const { api, request } = setup();
    request.mockResolvedValueOnce(before).mockResolvedValueOnce({}).mockResolvedValueOnce({ ...fresh, id: 456 }).mockResolvedValueOnce(fresh);
    await expect(api.uploadProfileImage('avatar', data)).rejects.toThrow('другой аккаунт');
  });
});
