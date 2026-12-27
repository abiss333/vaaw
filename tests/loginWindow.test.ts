import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAllowedLoginUrl, isLoginProvider, isSoundCloudAuthFrame, providerSelectionScript } from '../src/shared/auth';
import { createLoginShell } from '../src/main/soundcloud/loginShell';

const state = vi.hoisted(() => ({ windows: [] as any[], views: [] as any[], cookies: null as any, ipc: null as any }));
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  class Contents extends EventEmitter {
    mainFrame = { framesInSubtree: [] as any[] }; destroyed = false; url = '';
    loadURL = vi.fn(async (url: string) => { this.url = url; this.emit('did-finish-load'); });
    send = vi.fn(); openHandler: any;
    setWindowOpenHandler(fn: any) { this.openHandler = fn; }
    getURL() { return this.url; } isDestroyed() { return this.destroyed; }
    close() { this.destroyed = true; }
    executeJavaScript = vi.fn(async () => false);
  }
  class Window extends EventEmitter {
    webContents = new Contents(); contentView = { addChildView: vi.fn() }; destroyed = false;
    show = vi.fn(); focus = vi.fn(); removeMenu = vi.fn();
    constructor(public options: any) { super(); state.windows.push(this); }
    getContentSize() { return [1000, 840]; } isDestroyed() { return this.destroyed; }
    async loadURL(url: string) { await this.webContents.loadURL(url); this.emit('ready-to-show'); }
    close() { if (!this.destroyed) { this.destroyed = true; this.emit('closed'); } }
    destroy() { this.close(); }
  }
  class View {
    webContents = new Contents(); setBounds = vi.fn(); setVisible = vi.fn(); setBackgroundColor = vi.fn();
    constructor(public options: any) { state.views.push(this); }
  }
  const cookies = new EventEmitter() as any;
  cookies.get = vi.fn(async () => []); cookies.remove = vi.fn(async () => undefined);
  state.cookies = cookies; state.ipc = new EventEmitter();
  return { BrowserWindow: Window, WebContentsView: View, ipcMain: state.ipc, session: { fromPartition: () => ({ setUserAgent: vi.fn(), cookies }) } };
});
import { SoundCloudLoginWindow } from '../src/main/soundcloud/loginWindow';
const userState = { isAuthenticated: true, user: { id: 7, username: 'User' } } as never;
function command(value: unknown, sender = state.windows[0]?.webContents) {
  state.ipc.emit('authWindow:command', { sender, senderFrame: sender?.mainFrame }, value);
}
beforeEach(() => {
  vi.useFakeTimers(); state.windows.length = 0; state.views.length = 0;
  state.cookies.get.mockResolvedValue([]); state.cookies.remove.mockClear();
});
afterEach(() => { state.windows.forEach(w => w.close()); vi.useRealTimers(); });

describe('login navigation boundary', () => {
  it.each(['https://soundcloud.com/', 'https://secure.soundcloud.com/sign-in', 'https://accounts.google.com/o/oauth2/auth', 'https://appleid.apple.com/auth/authorize', 'https://www.facebook.com/dialog/oauth'])('allows official auth destination %s', url => expect(isAllowedLoginUrl(url)).toBe(true));
  it.each(['http://soundcloud.com/', 'javascript:alert(1)', 'file:///tmp/secret', 'https://soundcloud.com.evil.com/', 'https://accounts.google.com@evil.com/', 'https://localhost/', 'https://soundcloud.com:8443/'])('blocks unsafe destination %s', url => expect(isAllowedLoginUrl(url)).toBe(false));
  it('only injects provider clicks into SoundCloud frames, never Google credential pages', () => {
    expect(isSoundCloudAuthFrame('https://secure.soundcloud.com/foo')).toBe(true);
    expect(isSoundCloudAuthFrame('https://accounts.google.com/')).toBe(false);
    expect(isSoundCloudAuthFrame('https://soundcloud.com.evil.com/')).toBe(false);
  });
  it('only accepts known provider selectors', () => {
    // Google is not offered: sign-in from the built-in window is blocked by Google.
    expect(isLoginProvider('google')).toBe(false); expect(isLoginProvider('email')).toBe(true);
    expect(isLoginProvider('https://evil.com')).toBe(false);
    expect(providerSelectionScript('apple')).toContain('choice.click()');
    expect(providerSelectionScript('apple')).not.toContain('input[type="password"]');
  });
  it('selects the official provider button without following privacy links', () => {
    const button = { innerText: 'Continue with Apple', value: '', getBoundingClientRect: () => ({ width: 200, height: 40 }), getAttribute: () => 'Continue with Apple', click: vi.fn() };
    const policy = { ...button, innerText: 'Apple privacy policy', getAttribute: () => '', click: vi.fn() };
    const context = { location: { protocol: 'https:', hostname: 'secure.soundcloud.com' }, window: {}, document: { querySelectorAll: () => [policy, button], querySelector: () => null } };
    expect(runInNewContext(providerSelectionScript('apple'), context)).toBe('selected');
    expect(button.click).toHaveBeenCalledTimes(1); expect(policy.click).not.toHaveBeenCalled();
    runInNewContext(providerSelectionScript('apple'), context);
    expect(button.click).toHaveBeenCalledTimes(1);
  });
  it('local shell has a restrictive CSP, provider buttons and no password inputs', () => {
    const shell = createLoginShell();
    expect(shell).toContain("default-src 'none'"); expect(shell).not.toContain('data-method="google"');
    expect(shell).toContain('data-method="apple"'); expect(shell).toContain('data-method="facebook"'); expect(shell).toContain('data-method="email"'); expect(shell).not.toContain('<input');
  });
});

describe('native login window lifecycle', () => {
  it('starts with a local chooser, without loading the old /signin landing route', async () => {
    const flow = new SoundCloudLoginWindow({ parent: null, acceptToken: vi.fn() });
    const cancelled = expect(flow.result).rejects.toThrow('отменён');
    expect(state.windows[0].webContents.url).toMatch(/^data:text\/html/);
    expect(state.views[0].webContents.loadURL).not.toHaveBeenCalled();
    expect(state.views[0].options.webPreferences).toMatchObject({ partition: 'persist:soundcloud', nodeIntegration: false, sandbox: true });
    state.windows[0].close(); await cancelled;
  });
  it('selects a provider through authenticated IPC and loads the official home flow', async () => {
    const flow = new SoundCloudLoginWindow({ parent: null, acceptToken: vi.fn() });
    const cancelled = expect(flow.result).rejects.toThrow('отменён');
    command({ action: 'select', provider: 'apple' });
    await Promise.resolve();
    expect(state.views[0].webContents.loadURL).toHaveBeenCalledWith('https://soundcloud.com/', expect.anything());
    state.windows[0].close(); await cancelled;
    expect(state.ipc.listenerCount('authWindow:command')).toBe(0);
    expect(state.cookies.listenerCount('changed')).toBe(0);
    expect(state.views[0].webContents.isDestroyed()).toBe(true);
  });
  it('does not accept window commands from remote contents', async () => {
    const flow = new SoundCloudLoginWindow({ parent: null, acceptToken: vi.fn() });
    const cancelled = expect(flow.result).rejects.toThrow('отменён');
    command({ action: 'select', provider: 'apple' }, state.views[0].webContents);
    expect(state.views[0].webContents.loadURL).not.toHaveBeenCalled();
    state.windows[0].close(); await cancelled;
  });
  it('resolves only after the access cookie is validated into an authenticated account', async () => {
    const accept = vi.fn(async () => userState);
    const flow = new SoundCloudLoginWindow({ parent: null, acceptToken: accept });
    command({ action: 'select', provider: 'email' });
    state.cookies.get.mockResolvedValue([{ value: 'new-token' }]);
    state.cookies.emit('changed', {}, { name: 'oauth_token', domain: 'soundcloud.com' }, 'explicit', false);
    expect(await flow.result).toEqual(userState);
    expect(accept).toHaveBeenCalledWith('new-token', expect.any(Function));
    expect(state.windows[0].destroyed).toBe(true);
  });
  it('supports provider popups with shared session and denies arbitrary destinations', async () => {
    const flow = new SoundCloudLoginWindow({ parent: null, acceptToken: vi.fn() });
    const cancelled = expect(flow.result).rejects.toThrow('отменён');
    const popup = state.views[0].webContents.openHandler({ url: 'https://accounts.google.com/oauth' });
    expect(popup.action).toBe('allow');
    expect(popup.overrideBrowserWindowOptions.webPreferences).toMatchObject({ partition: 'persist:soundcloud', sandbox: true, nodeIntegration: false });
    expect(state.views[0].webContents.openHandler({ url: 'https://evil.com' }).action).toBe('deny');
    state.windows[0].close(); await cancelled;
  });
  it('does not close or claim success on a rejected cookie', async () => {
    const flow = new SoundCloudLoginWindow({ parent: null, acceptToken: vi.fn(async () => { throw new Error('HTTP 401'); }) });
    const cancelled = expect(flow.result).rejects.toThrow('отменён');
    command({ action: 'select', provider: 'email' });
    state.cookies.get.mockResolvedValue([{ value: 'expired' }]);
    state.cookies.emit('changed', {}, { name: 'oauth_token', domain: '.soundcloud.com' }, 'explicit', false);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(state.windows[0].destroyed).toBe(false);
    state.windows[0].close(); await cancelled;
  });
});
