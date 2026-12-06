import { createHash } from 'node:crypto';
import { BrowserWindow, session } from 'electron';

export const tokenHash = (value: string): string => createHash('sha256').update(value).digest('hex');
export function cookieDiagnostic(cookie: { value: string; expirationDate?: number; httpOnly?: boolean; secure?: boolean }) {
  const expiry = cookie.expirationDate;
  return { name: 'oauth_token', expirationDate: typeof expiry === 'number' && Number.isFinite(expiry) && Math.abs(expiry * 1000) <= 8640000000000000 ? new Date(expiry * 1000).toISOString() : 'session',
    httpOnly: Boolean(cookie.httpOnly), secure: Boolean(cookie.secure), length: cookie.value.length, hashSuffix: tokenHash(cookie.value).slice(-4) };
}

/** A best-effort site visit, never a login UI or a refresh-token endpoint. */
export async function visitForSession(active: () => boolean, report: (reason: string) => void): Promise<string | null> {
  if (!active()) return null;
  const ses = session.fromPartition('persist:soundcloud');
  const before = await ses.cookies.get({ url: 'https://soundcloud.com', name: 'oauth_token' });
  if (!active()) return null;
  const previous = new Set(before.map(c => c.value));
  return new Promise(resolve => {
    const win = new BrowserWindow({ show: false, webPreferences: { partition: 'persist:soundcloud', nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false } });
    let done = false;
    const finish = (reason: string, token: string | null = null) => {
      if (done) return; done = true; clearTimeout(timeout);
      ses.cookies.removeListener('changed', changed);
      if (!win.isDestroyed()) win.destroy();
      report(reason); resolve(active() ? token : null);
    };
    const timeout = setTimeout(() => finish(active() ? 'timeout_or_interaction_required' : 'session_changed'), 15000);
    const changed = (_event: Electron.Event, cookie: Electron.Cookie, _cause: string, removed: boolean) => {
      if (!active()) { finish('session_changed'); return; }
      if (!removed && cookie.name === 'oauth_token' && cookie.domain?.replace(/^\./, '') === 'soundcloud.com' && cookie.value && !previous.has(cookie.value)) finish('cookie_changed', cookie.value);
    };
    ses.cookies.on('changed', changed);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => { if (!/^https:\/\/([\w-]+\.)?soundcloud\.com(?:\/|$)/i.test(url)) { event.preventDefault(); finish('external_navigation_or_challenge'); } });
    win.webContents.on('page-title-updated', (_event, title) => {
      if (/captcha|datadome|access denied|verify.*human|just a moment|security check/i.test(title)) finish('challenge_detected');
    });
    win.webContents.on('did-finish-load', () => {
      void win.webContents.executeJavaScript(`Boolean(document.querySelector('iframe[src*="captcha-delivery"],iframe[src*="datadome"],#captcha-container') || /captcha|verify you are human|access denied/i.test(document.title))`)
        .then(blocked => { if (blocked) finish('challenge_detected'); }).catch(() => undefined);
    });
    win.on('closed', () => finish('window_closed'));
    void win.loadURL('https://soundcloud.com/').catch(() => finish('load_failed'));
  });
}
