import { BACKGROUND_RENEWAL_ENABLED, tryBackgroundRenewal } from './renewal-experiment.js';
const HOST = 'app.wavecloud.chrome_bridge';
const COOKIE_URL = 'https://soundcloud.com/';
let running = false;
const messages = {
  app_unavailable: 'Откройте WaveCloud. Повторим связь автоматически.',
  not_paired: 'Связь отключена. Получите новый код в WaveCloud.',
  pairing_denied: 'Неверный или просроченный код. Получите новый код в WaveCloud.',
  account_confirmation_required: 'В Chrome другой аккаунт. Подтвердите переключение в WaveCloud.',
  validation_failed: 'WaveCloud не смог проверить сессию. Проверьте вход и подключение.',
  busy: 'Проверка уже выполняется. Повторим позже.',
};
async function status(text) { await chrome.storage.local.set({ status: text }); }
async function native(request) {
  try { return await chrome.runtime.sendNativeMessage(HOST, request); }
  catch { return { ok: false, code: 'app_unavailable' }; }
}
async function fingerprint(token) {
  const value = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(value)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function synchronize(force = false) {
  if (running) return { ok: false, code: 'busy' };
  running = true;
  try {
    const { linkKey } = await chrome.storage.local.get('linkKey');
    if (!linkKey) return { ok: false, code: 'not_paired' };
    const connection = await native({ action: 'status', linkKey });
    if (!connection.ok) {
      await status(messages[connection.code] || 'Связь с WaveCloud недоступна.');
      if (connection.code === 'not_paired') await chrome.storage.local.remove('linkKey');
      return connection;
    }
    let cookie = await chrome.cookies.get({ url: COOKIE_URL, name: 'oauth_token' });
    if (!cookie?.value && BACKGROUND_RENEWAL_ENABLED) {
      await tryBackgroundRenewal(); cookie = await chrome.cookies.get({ url: COOKIE_URL, name: 'oauth_token' });
    }
    if (!cookie?.value) {
      await native({ action: 'cookie_missing', linkKey });
      await status('В Chrome нет сессии SoundCloud. Войдите на сайте один раз.');
      return { ok: false, code: 'cookie_missing' };
    }
    const hash = await fingerprint(cookie.value);
    const last = await chrome.storage.session.get(['sentHash', 'bootId']);
    if (!force && !connection.needsToken && last.sentHash === hash && last.bootId === connection.bootId) return { ok: true };
    // The access token is never written into extension storage or displayed.
    const reply = await native({ action: 'sync', linkKey, token: cookie.value });
    if (reply.ok) {
      await chrome.storage.session.set({ sentHash: hash, bootId: reply.bootId });
      await status(`Подключено: ${reply.username}. Сессия передана локально в WaveCloud.`);
    } else {
      await status(messages[reply.code] || 'Синхронизация не подтверждена.');
      // Prepared but inactive in this build, including the rejected-token case.
      if (BACKGROUND_RENEWAL_ENABLED && reply.code === 'validation_failed') await tryBackgroundRenewal();
    }
    return { ok: reply.ok, code: reply.code };
  } finally { running = false; }
}
chrome.runtime.onMessage.addListener((request, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return false;
  (async () => {
    if (request.action === 'pair' && /^\d{8}$/.test(request.code || '')) {
      const reply = await native({ action: 'pair', code: request.code });
      if (reply.ok) {
        await chrome.storage.local.set({ linkKey: reply.linkKey });
        await chrome.storage.session.clear();
        await synchronize(true);
      } else await status(messages[reply.code] || 'Не удалось связать расширение.');
      return { ok: reply.ok };
    }
    if (request.action === 'sync') return synchronize(true);
    if (request.action === 'disconnect') {
      const { linkKey } = await chrome.storage.local.get('linkKey');
      if (linkKey) await native({ action: 'unpair', linkKey });
      await chrome.storage.local.clear(); await chrome.storage.session.clear();
      await status('Расширение отключено.'); return { ok: true };
    }
    return { ok: false };
  })().then(respond).catch(() => respond({ ok: false }));
  return true;
});
chrome.cookies.onChanged.addListener(change => {
  if (change.cookie.name === 'oauth_token' && change.cookie.domain.replace(/^\./, '') === 'soundcloud.com') void synchronize().catch(() => undefined);
});
chrome.runtime.onInstalled.addListener(() => {
  void chrome.alarms.create('wavecloud-connection', { periodInMinutes: 1 });
  void status('Свяжите расширение с WaveCloud с помощью одноразового кода.');
});
chrome.runtime.onStartup.addListener(() => { void chrome.alarms.create('wavecloud-connection', { periodInMinutes: 1 }); void synchronize().catch(() => undefined); });
chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === 'wavecloud-connection') void synchronize().catch(() => undefined); });
