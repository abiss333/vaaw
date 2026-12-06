const fs = require('node:fs');
for (const file of ['resources/bin/sing-box.exe', 'resources/icon.ico', 'resources/icon.png']) {
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) throw new Error(`Missing required resource: ${file}. Refusing to create an incomplete release.`);
}
const header = fs.readFileSync('resources/bin/sing-box.exe').subarray(0, 2).toString();
if (header !== 'MZ') throw new Error('Invalid Windows proxy binary');

for (const file of ['resources/chrome-bridge/NativeHost.cs', 'resources/chrome-bridge/Install.ps1', 'resources/chrome-bridge/Uninstall.ps1', 'resources/chrome-extension/manifest.json', 'resources/chrome-extension/background.js', 'resources/chrome-extension/renewal-experiment.js']) {
  if (!fs.existsSync(file) || !fs.statSync(file).size) throw new Error(`Missing Chrome companion resource: ${file}`);
}
const crypto = require('node:crypto');
const manifest = JSON.parse(fs.readFileSync('resources/chrome-extension/manifest.json', 'utf8'));
const extensionId = [...crypto.createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest().subarray(0, 16)].map(b => String.fromCharCode(97 + (b >> 4), 97 + (b & 15))).join('');
if (!fs.readFileSync('src/shared/chromeBridge.ts', 'utf8').includes(extensionId)) throw new Error('Chrome extension ID mismatch');
