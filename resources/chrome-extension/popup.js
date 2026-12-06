const text = document.getElementById('status');
async function render() {
  const data = await chrome.storage.local.get(['status', 'linkKey']);
  text.textContent = data.status || 'Введите код из WaveCloud.';
  document.getElementById('pair-form').hidden = Boolean(data.linkKey);
  document.getElementById('sync').disabled = !data.linkKey;
  document.getElementById('disconnect').disabled = !data.linkKey;
}
async function command(request) {
  for (const button of document.querySelectorAll('button')) button.disabled = true;
  try { await chrome.runtime.sendMessage(request); } finally { await render(); for (const button of document.querySelectorAll('button')) button.disabled = false; await render(); }
}
document.getElementById('pair-form').addEventListener('submit', event => { event.preventDefault(); const code = document.getElementById('code').value; document.getElementById('code').value = ''; void command({ action: 'pair', code }); });
document.getElementById('sync').addEventListener('click', () => void command({ action: 'sync' }));
document.getElementById('disconnect').addEventListener('click', () => void command({ action: 'disconnect' }));
document.getElementById('open').addEventListener('click', () => chrome.tabs.create({ url: 'https://soundcloud.com/' }));
chrome.storage.onChanged.addListener(() => void render());
void render();
