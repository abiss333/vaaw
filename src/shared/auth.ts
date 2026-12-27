// Google sign-in does not work inside the built-in login window (Google
// blocks embedded-browser sign-ins), so the app does not offer it. Email is
// the primary path; Apple/Facebook stay only as manual choices on the
// official SoundCloud page. accounts.google.com remains navigation-allowed
// because the user may still click Google on SoundCloud's own page.
export type LoginProvider = 'apple' | 'facebook' | 'email';
export const LOGIN_PROVIDERS: LoginProvider[] = ['apple', 'facebook', 'email'];
export function isLoginProvider(value: unknown): value is LoginProvider {
  return LOGIN_PROVIDERS.includes(value as LoginProvider);
}

// Navigation allowlist only, not an authorization grant. Never accept a token
// from a provider page, query string or postMessage; /me must validate it.
export function isAllowedLoginUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return false;
    const host = url.hostname;
    return host === 'soundcloud.com' || host.endsWith('.soundcloud.com') ||
      host === 'accounts.google.com' || host === 'accounts.youtube.com' ||
      host === 'appleid.apple.com' || host === 'account.apple.com' || host === 'idmsa.apple.com' ||
      host === 'facebook.com' || host.endsWith('.facebook.com') ||
      host === 'geo.captcha-delivery.com' || host.endsWith('.captcha-delivery.com');
  } catch { return false; }
}

export function isSoundCloudAuthFrame(value: string): boolean {
  try { return ['soundcloud.com', 'secure.soundcloud.com'].includes(new URL(value).hostname) && new URL(value).protocol === 'https:'; }
  catch { return false; }
}

export function providerSelectionScript(provider: LoginProvider): string {
  return `(() => {
    if (location.protocol !== 'https:' || !['soundcloud.com','secure.soundcloud.com'].includes(location.hostname)) return;
    const method = ${JSON.stringify(provider)};
    const visible = e => !!(e.getBoundingClientRect().width && e.getBoundingClientRect().height);
    const controls = [...document.querySelectorAll('button, a, input[type="button"]')].filter(visible);
    const providerPattern = method === 'email' ? /^(continue with email|sign in with email|\u0432\u043e\u0439\u0442\u0438.*\u043f\u043e\u0447\u0442.*|\u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0438\u0442\u044c.*\u043f\u043e\u0447\u0442.*)$/i : new RegExp('^(?:(?:continue with|sign in with|log in with|\u0432\u043e\u0439\u0442\u0438 \u0447\u0435\u0440\u0435\u0437|\u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0438\u0442\u044c \u0447\u0435\u0440\u0435\u0437|\u043f\u0440\u043e\u0434\u043e\u043b\u0436\u0438\u0442\u044c \u0441)[ ]+)?' + method + '$', 'i');
    const choice = controls.find(e => [e.innerText || e.value || '', e.getAttribute('aria-label') || ''].some(text => providerPattern.test(text.trim().replace(/\\s+/g, ' '))));
    if (choice && window.__driftuneChosenProvider !== method) {
      window.__driftuneChosenProvider = method; choice.click(); return 'selected';
    }
    if (location.hostname === 'soundcloud.com' && !document.querySelector('iframe[src*="secure.soundcloud.com"]')) {
      const signIn = controls.find(e => /^(sign in|log in|\u0432\u043e\u0439\u0442\u0438|\u0432\u0445\u043e\u0434)$/i.test((e.innerText || '').trim()));
      if (signIn && !window.__driftuneOpenedSignIn) { window.__driftuneOpenedSignIn = true; signIn.click(); }
    }
    return 'waiting';
  })()`;
}
