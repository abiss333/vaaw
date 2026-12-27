import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: class {},
  session: { fromPartition: () => ({}), defaultSession: {} },
}));

import {
  buildCaptchaPassedListenerScript,
  isDatadomeCookieString,
  isTrustedCaptchaMessageOrigin,
} from '../src/main/soundcloud/webBridge';

describe('isTrustedCaptchaMessageOrigin', () => {
  it('accepts only https captcha-delivery.com and its subdomains', () => {
    expect(isTrustedCaptchaMessageOrigin('https://captcha-delivery.com')).toBe(true);
    expect(isTrustedCaptchaMessageOrigin('https://geo.captcha-delivery.com')).toBe(true);
    expect(isTrustedCaptchaMessageOrigin('https://evilcaptcha-delivery.com')).toBe(false);
    expect(isTrustedCaptchaMessageOrigin('https://captcha-delivery.com.evil.example')).toBe(false);
    expect(isTrustedCaptchaMessageOrigin('http://geo.captcha-delivery.com')).toBe(false);
    expect(isTrustedCaptchaMessageOrigin('https://soundcloud.com')).toBe(false);
    expect(isTrustedCaptchaMessageOrigin('not a url')).toBe(false);
    expect(isTrustedCaptchaMessageOrigin('')).toBe(false);
  });
});

describe('isDatadomeCookieString', () => {
  it('accepts only strings starting with datadome=', () => {
    expect(isDatadomeCookieString('datadome=abc; path=/')).toBe(true);
    expect(isDatadomeCookieString('session=datadome=abc')).toBe(false);
    expect(isDatadomeCookieString(' datadome=abc')).toBe(false);
    expect(isDatadomeCookieString(42)).toBe(false);
    expect(isDatadomeCookieString(undefined)).toBe(false);
  });
});

/** Прогоняет настоящий скрипт слушателя в поддельное окно и возвращает обработчик message. */
function mountListener() {
  const handlers = new Map<string, (ev: any) => void>();
  const fakeWindow: any = {
    __wcDdState: undefined,
    dataDomeOptions: { ddCookieSessionName: 'dd-session' },
    localStorage: { setItem: vi.fn() },
    addEventListener: (name: string, fn: (ev: any) => void) => handlers.set(name, fn),
    removeEventListener: (name: string) => handlers.delete(name),
  };
  const fakeDocument: any = { getElementById: () => null, cookie: '' };
  const context: any = { window: fakeWindow, document: fakeDocument, URL };
  runInNewContext(buildCaptchaPassedListenerScript(), context);
  return { fakeWindow, fakeDocument, message: handlers.get('message')! };
}

describe('captcha passed listener (real injected script)', () => {
  it('ignores messages from foreign origins even with a datadome cookie', () => {
    const { fakeWindow, fakeDocument, message } = mountListener();
    message({ origin: 'https://evil.example', data: { cookie: 'datadome=stolen' } });
    expect(fakeWindow.__wcDdState).toBe('waiting');
    expect(fakeDocument.cookie).toBe('');
  });

  it('ignores plain-http origins on the trusted host', () => {
    const { fakeWindow, fakeDocument, message } = mountListener();
    message({ origin: 'http://geo.captcha-delivery.com', data: { cookie: 'datadome=stolen' } });
    expect(fakeWindow.__wcDdState).toBe('waiting');
    expect(fakeDocument.cookie).toBe('');
  });

  it('ignores a trusted origin when the cookie name is foreign', () => {
    const { fakeWindow, fakeDocument, message } = mountListener();
    message({ origin: 'https://geo.captcha-delivery.com', data: { cookie: 'other=datadome=stolen' } });
    expect(fakeWindow.__wcDdState).toBe('waiting');
    expect(fakeDocument.cookie).toBe('');
  });

  it('accepts the datadome cookie from a trusted subdomain origin', () => {
    const { fakeWindow, fakeDocument, message } = mountListener();
    message({ origin: 'https://geo.captcha-delivery.com', data: { cookie: 'datadome=good-value; path=/' } });
    expect(fakeWindow.__wcDdState).toBe('passed');
    expect(fakeDocument.cookie).toContain('datadome=good-value');
    expect(fakeWindow.localStorage.setItem).toHaveBeenCalledWith('dd-session', 'good-value');
  });

  it('accepts a JSON string payload from the trusted origin', () => {
    const { fakeWindow, message } = mountListener();
    message({
      origin: 'https://captcha-delivery.com',
      data: JSON.stringify({ cookie: 'datadome=json-value' }),
    });
    expect(fakeWindow.__wcDdState).toBe('passed');
  });
});
