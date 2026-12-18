/**
 * Статический сервер для собранного рендерера (dist/) с SPA-фолбэком на index.html.
 * Используется Playwright webServer-ом (tests/ui) и руками: node scripts/serve-dist.mjs [port]
 * Переменная окружения DRIFTUNE_DIST_PORT переопределяет порт (0 — случайный).
 */
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const port = Number(process.env.DRIFTUNE_DIST_PORT ?? process.argv[2] ?? 4189);

if (!existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist/index.html не найден. Сначала выполните сборку: npm run build:renderer');
  process.exit(2);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.map': 'application/json',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(distDir)) { res.writeHead(403); res.end(); return; }
  if (!existsSync(filePath) || urlPath.endsWith('/')) filePath = path.join(distDir, 'index.html');
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(filePath));
});

server.listen(port, '127.0.0.1', () => {
  const actual = server.address().port;
  console.log(`serve-dist: http://127.0.0.1:${actual}/ (dist/)`);
});
