import { randomBytes } from 'node:crypto';
import { getLanguage, t } from '../../i18n';

export function createLoginShell(): string {
  const nonce = randomBytes(18).toString('base64');
  // HTML-оболочка: строки подставляются из словарей, язык ставим явно.
  return `<!doctype html><html lang="${getLanguage()}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src data:; connect-src 'none';"><title>${t('main.loginShellTitle')}</title><style>
  *{box-sizing:border-box}body{margin:0;background:#101014;color:#f5f5f7;font:14px -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif}button{font:inherit;cursor:pointer;color:inherit;border:1px solid #ffffff24;background:#ffffff0a;border-radius:12px;padding:11px 15px}button:hover{background:#ffffff15}button:focus-visible{outline:2px solid #fb8734;outline-offset:3px}header{height:76px;padding:18px 24px;display:flex;align-items:center;gap:14px;border-bottom:1px solid #ffffff12}.mark{width:38px;height:38px;border-radius:12px;background:#ff6b25;display:grid;place-items:center;font-weight:900;font-size:24px}.brand{font-size:18px;font-weight:700}.muted{color:#9999aa;font-size:12px}.actions{margin-left:auto;display:flex;gap:8px}.actions button{padding:8px 13px}.providers{height:66px;display:flex;gap:10px;align-items:center;padding:10px 24px}.providers button{flex:1;display:flex;justify-content:center;align-items:center;gap:10px;height:44px}.providers button[aria-pressed=true]{border-color:#ff853d;background:#ff772518}.badge{font-size:17px;font-weight:700}.google{color:#8ab4f8}.facebook{color:#74a8ff}#welcome{position:absolute;inset:142px 0 72px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:50px}#welcome h1{font-size:34px;letter-spacing:-1px;margin:22px 0 10px}#welcome p{color:#a9a9b9;line-height:1.7;max-width:500px}#status{position:fixed;bottom:0;height:72px;left:0;right:0;padding:13px 24px;border-top:1px solid #ffffff15;background:#141419;display:flex;align-items:center;gap:18px}#status div{min-width:0}#text{font-size:12px;line-height:1.5;color:#bbb;overflow-wrap:anywhere}#host{font-size:12px;color:#91d0aa;white-space:nowrap;margin-left:auto}#welcome[hidden]{display:none}
  </style></head><body><header><div class="mark">≋</div><div><div class="brand">Driftune <span style="color:#92929f;font-weight:400">/ SoundCloud</span></div><div class="muted">${t('main.loginShellNoTokenCopy')}</div></div><div class="actions"><button id="reload">${t('main.loginShellRefresh')}</button><button id="close">${t('main.loginShellCancel')}</button></div></header>
  <nav class="providers" aria-label="${t('main.loginShellSignInMethod')}"><button data-method="google"><span class="badge google">G</span>Google</button><button data-method="apple"><span class="badge">●</span>Apple</button><button data-method="facebook"><span class="badge facebook">f</span>Facebook</button><button data-method="email"><span class="badge">@</span>${t('main.loginShellEmail')}</button></nav>
  <main id="welcome"><div class="mark" style="width:64px;height:64px;font-size:40px;border-radius:22px">≋</div><h1>${t('main.loginShellWelcomeTitle')}</h1><p>${t('main.loginShellWelcomeBody')}</p><p style="font-size:12px">${t('main.loginShellWelcomeNote')}</p></main>
  <footer id="status"><div id="text">${t('main.loginShellInitialStatus')}</div><div id="host">${t('main.loginShellWindow')}</div></footer>
  <script nonce="${nonce}">
  const bridge=window.driftuneLogin;
  for(const button of document.querySelectorAll('[data-method]'))button.addEventListener('click',()=>bridge.select(button.dataset.method));
  document.getElementById('reload').addEventListener('click',()=>bridge.reload());
  document.getElementById('close').addEventListener('click',()=>bridge.close());
  bridge.onStatus(status=>{
    document.getElementById('text').textContent=status.text;
    document.getElementById('host').textContent=status.host||'${t('main.loginShellWindow')}';
    document.getElementById('welcome').hidden=status.active;
    for(const button of document.querySelectorAll('[data-method]'))button.setAttribute('aria-pressed',String(button.dataset.method===status.provider));
  });
  </script></body></html>`;
}
