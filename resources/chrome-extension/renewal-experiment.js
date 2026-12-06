// PREPARED EXPERIMENT, INTENTIONALLY OFF. No alarm, request or tab is created
// by this module while false. Enabling requires an explicit future change and
// extension reload after the user's approval; it is not remotely activatable.
export const BACKGROUND_RENEWAL_ENABLED = false;
let nextAttempt = 0;
export async function tryBackgroundRenewal(browser = chrome, fetcher = fetch) {
  if (!BACKGROUND_RENEWAL_ENABLED) return { attempted: false, reason: 'disabled' };
  if (Date.now() < nextAttempt) return { attempted: false, reason: 'cooldown' };
  nextAttempt = Date.now() + 60 * 60 * 1000;
  const before = await browser.cookies.get({ url: 'https://soundcloud.com/', name: 'oauth_token' });
  try {
    // Ordinary site request with the user's existing browser session. There is
    // no token minting, refresh-cookie extraction or authentication bypass.
    await fetcher('https://soundcloud.com/', { credentials: 'include', cache: 'no-store', redirect: 'follow', signal: AbortSignal.timeout(8000) });
    const after = await browser.cookies.get({ url: 'https://soundcloud.com/', name: 'oauth_token' });
    return { attempted: true, changed: Boolean(after?.value && after.value !== before?.value) };
  } catch { return { attempted: true, changed: false }; }
}
