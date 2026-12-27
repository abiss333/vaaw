const fs = require('node:fs');
for (const file of ['resources/bin/sing-box.exe', 'resources/icon.ico', 'resources/icon.png']) {
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) throw new Error(`Missing required resource: ${file}. Refusing to create an incomplete release.`);
}
const header = fs.readFileSync('resources/bin/sing-box.exe').subarray(0, 2).toString();
if (header !== 'MZ') throw new Error('Invalid Windows proxy binary');

