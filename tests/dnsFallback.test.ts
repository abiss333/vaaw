import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ lookup: vi.fn(), resolve4: vi.fn() }));
vi.mock('node:dns', () => ({ default: { lookup: mocks.lookup } }));
vi.mock('node:dns/promises', () => ({ Resolver: class { setServers() {} resolve4 = mocks.resolve4; } }));
import { directLookup, setCloudflareDnsEnabled } from '../src/main/network/dnsFallback';
const run = (host: string) => new Promise((resolve) => directLookup(host, { all: true }, (error, addresses) => resolve({ error, addresses })));
beforeEach(() => { vi.clearAllMocks(); setCloudflareDnsEnabled(false); });
describe('optional direct DNS fallback', () => {
  it('does not contact Cloudflare when disabled', async () => {
    mocks.lookup.mockImplementation((_host, _options, callback) => callback({ code: 'ENOTFOUND' }));
    expect(await run('disabled.example')).toMatchObject({ error: { code: 'ENOTFOUND' } });
    expect(mocks.resolve4).not.toHaveBeenCalled();
  });
  it('keeps successful system DNS results', async () => {
    setCloudflareDnsEnabled(true);
    mocks.lookup.mockImplementation((_host, _options, callback) => callback(null, [{ address: '192.0.2.1', family: 4 }]));
    expect(await run('success.example')).toMatchObject({ error: null, addresses: [{ address: '192.0.2.1' }] });
    expect(mocks.resolve4).not.toHaveBeenCalled();
  });
  it('recovers failed system DNS when explicitly enabled', async () => {
    setCloudflareDnsEnabled(true);
    mocks.lookup.mockImplementation((_host, _options, callback) => callback({ code: 'EAI_AGAIN' }));
    mocks.resolve4.mockResolvedValue(['192.0.2.2']);
    expect(await run('retry.example')).toMatchObject({ error: null, addresses: [{ address: '192.0.2.2', family: 4 }] });
  });
});
