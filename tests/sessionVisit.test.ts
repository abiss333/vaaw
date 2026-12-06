import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ make: vi.fn(), get: vi.fn(), cookies: null as unknown }));
vi.mock('electron', () => ({ BrowserWindow: class { constructor(options: unknown) { return mocks.make(options); } }, session: { fromPartition: () => ({ cookies: mocks.cookies }) } }));
import { visitForSession } from '../src/main/soundcloud/sessionMaintenance';
function fixture() {
  const cookies = Object.assign(new EventEmitter(), { get: mocks.get }); mocks.cookies = cookies;
  mocks.get.mockResolvedValue([{ value: 'old' }]);
  const contents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn(), executeJavaScript: vi.fn(async () => false) });
  let destroyed = false;
  const win = Object.assign(new EventEmitter(), { webContents: contents, loadURL: vi.fn(async () => undefined), isDestroyed: () => destroyed, destroy: vi.fn(() => { destroyed = true; win.emit('closed'); }) });
  mocks.make.mockReturnValue(win);
  return { win, contents, cookies };
}
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });
describe('bounded hidden SoundCloud visit', () => {
  it('never creates a window after cancellation', async () => {
    fixture(); expect(await visitForSession(() => false, vi.fn())).toBeNull(); expect(mocks.make).not.toHaveBeenCalled();
  });
  it('captures only the SoundCloud access cookie and removes listeners', async () => {
    const { cookies, win } = fixture(); const report = vi.fn();
    const pending = visitForSession(() => true, report); await Promise.resolve();
    cookies.emit('changed', {}, { name: 'oauth_token', domain: '.soundcloud.com', value: 'new' }, 'explicit', false);
    expect(await pending).toBe('new'); expect(win.destroy).toHaveBeenCalled(); expect(cookies.listenerCount('changed')).toBe(0);
    expect(mocks.make.mock.calls[0][0]).toMatchObject({ show: false, webPreferences: { partition: 'persist:soundcloud', sandbox: true, nodeIntegration: false } });
  });
  it('silently closes on a captcha title without retrying', async () => {
    const { contents, win, cookies } = fixture(); const report = vi.fn();
    const pending = visitForSession(() => true, report); await Promise.resolve();
    contents.emit('page-title-updated', {}, 'DataDome captcha');
    expect(await pending).toBeNull(); expect(report).toHaveBeenCalledWith('challenge_detected'); expect(win.destroy).toHaveBeenCalledTimes(1); expect(cookies.listenerCount('changed')).toBe(0);
  });
  it('times out at 15 seconds and does not retry', async () => {
    vi.useFakeTimers(); const { win } = fixture(); const report = vi.fn();
    const pending = visitForSession(() => true, report); await Promise.resolve();
    await vi.advanceTimersByTimeAsync(15000);
    expect(await pending).toBeNull(); expect(report).toHaveBeenCalledWith('timeout_or_interaction_required'); expect(win.loadURL).toHaveBeenCalledTimes(1);
  });
});
