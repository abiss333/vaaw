/**
 * Визуальная регрессия ключевых экранов Driftune (артефактная сборка в браузере, демо-режим).
 *
 * Использование:
 *   node scripts/visual-regression.mjs            — сравнить со снимками в tests/visual/__snapshots__
 *   node scripts/visual-regression.mjs --update   — переснять базовые снимки (коммитьте осознанно!)
 *
 * Переменные окружения:
 *   DRIFTUNE_VISUAL_CHROMIUM — путь к chromium/chrome (по умолчанию — штатный браузер playwright)
 *   DRIFTUNE_VISUAL_PORT     — порт статического сервера (по умолчанию 0 — случайный)
 *
 * Сценарии: волна, лайки, история, лента, настройки. Разрешение 1440×900, тёмная тема, анимации выключены.
 * Допуск: не более 0.5% пикселей отличаются (pixelmatch threshold 0.1).
 */
import http from 'node:http';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

// В CI лог недоступен из этого окружения — печатаем причину сбоя как аннотацию check-run
const annotate = (level, title, message) => {
  const flat = String(message).replace(/[\r\n]+/g, ' ⏎ ').slice(0, 480);
  console.error(`::${level} title=${title}::${flat}`);
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const baselineDir = path.join(root, 'tests', 'visual', '__snapshots__');
const outDir = path.join(root, 'tests', 'visual', '.actual');
const update = process.argv.includes('--update');
const maxDiffRatio = Number(process.env.DRIFTUNE_VISUAL_MAX_DIFF_RATIO ?? '0.005');
const width = 1440;
const height = 900;

if (!existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist/index.html не найден. Сначала выполните: npm run build:renderer');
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

const scenes = [
  { name: 'wave', nav: 'wave' },
  { name: 'likes', nav: 'likes' },
  { name: 'history', nav: 'history' },
  { name: 'feed', nav: 'feed' },
  { name: 'settings', nav: 'settings' },
];

const FREEZE_CSS = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

async function main() {
  await new Promise((resolve) => server.listen(Number(process.env.DRIFTUNE_VISUAL_PORT ?? 0), '127.0.0.1', resolve));
  const { port } = server.address();
  const executablePath = process.env.DRIFTUNE_VISUAL_CHROMIUM;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: 'dark',
    locale: 'ru-RU',
    deviceScaleFactor: 1,
  });
  // Детерминированный старт: без сохранённого состояния демо-режима и без случайностей по времени
  await context.addInitScript(() => {
    try {
      localStorage.clear();
      sessionStorage.clear();
      // Первый запуск пропускаем: онбординг — это модалка поверх всей оболочки
      localStorage.setItem('driftune_browser_settings_v1', JSON.stringify({ onboardingCompleted: true }));
      // Волна тасуется через Math.random — фиксируем генератор, иначе каждый запуск даёт свой порядок
      let seed = 42;
      Math.random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      // Время в демо-данных и подписи «N мин назад» — фиксируем дату, иначе снимки «текут»
      const FROZEN = Date.UTC(2026, 11, 17, 15, 0, 0);
      const NativeDate = Date;
      class FrozenDate extends NativeDate {
        constructor(...args) {
          if (args.length === 0) super(FROZEN); else super(...args);
        }
        static now() { return FROZEN; }
      }
      Object.setPrototypeOf(FrozenDate, NativeDate);
      window.Date = FrozenDate;
    } catch { /* ignore */ }
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`); });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 45000 });
  await page.addStyleTag({ content: FREEZE_CSS });
  try {
    await page.waitForSelector('[data-nav="wave"]', { timeout: 30000 });
  } catch (error) {
    const bodySnippet = await page.evaluate(() => (document.body?.innerHTML || '').slice(0, 600)).catch(() => '<evaluate failed>');
    annotate('error', 'Driftune app did not boot in CI chromium', `${String(error?.message || error).split('\n')[0]} | pageErrors: ${pageErrors.join(' ;; ') || 'none'} | body: ${bodySnippet}`);
    throw error;
  }

  await mkdir(update ? baselineDir : outDir, { recursive: true });
  const failures = [];
  for (const scene of scenes) {
    let shot;
    try {
      await page.click(`[data-nav="${scene.nav}"]`);
      await page.waitForTimeout(700);
      await page.addStyleTag({ content: FREEZE_CSS });
      shot = await page.screenshot({ type: 'png', fullPage: false });
    } catch (error) {
      // Даже при сбое сцены сохраняем снимок, чтобы артефакты CI были полезны
      await mkdir(outDir, { recursive: true });
      await page.screenshot({ path: path.join(outDir, `${scene.name}.png`) }).catch(() => {});
      failures.push(`${scene.name}: сцена упала — ${String(error?.message || error).split('\n')[0]}`);
      annotate('error', `visual scene crashed: ${scene.name}`, error?.stack || error);
      continue;
    }
    const baselinePath = path.join(baselineDir, `${scene.name}.png`);
    const actualPath = path.join(outDir, `${scene.name}.png`);
    if (update) {
      await writeFile(baselinePath, shot);
      console.log(`updated ${scene.name}`);
      continue;
    }
    if (!existsSync(baselinePath)) {
      await writeFile(actualPath, shot);
      failures.push(`${scene.name}: нет базового снимка (сохранён как ${path.relative(root, actualPath)})`);
      annotate('error', `visual missing baseline: ${scene.name}`, 'базовый снимок отсутствует');
      continue;
    }
    const base = PNG.sync.read(await readFile(baselinePath));
    const actual = PNG.sync.read(shot);
    if (base.width !== actual.width || base.height !== actual.height) {
      await writeFile(actualPath, shot);
      failures.push(`${scene.name}: размер ${actual.width}x${actual.height} != базового ${base.width}x${base.height}`);
      annotate('error', `visual size: ${scene.name}`, `размер ${actual.width}x${actual.height} против базового ${base.width}x${base.height}`);
      continue;
    }
    const diff = new PNG({ width: base.width, height: base.height });
    const diffPixels = pixelmatch(base.data, actual.data, diff.data, base.width, base.height, { threshold: 0.1 });
    const ratio = diffPixels / (base.width * base.height);
    if (ratio > maxDiffRatio) {
      await mkdir(outDir, { recursive: true });
      await writeFile(actualPath, shot);
      await writeFile(path.join(outDir, `${scene.name}.diff.png`), PNG.sync.write(diff));
      failures.push(`${scene.name}: ${(ratio * 100).toFixed(2)}% пикселей отличаются (${diffPixels} px)`);
      annotate('error', `visual diff: ${scene.name}`, `${(ratio * 100).toFixed(2)}% пикселей (${diffPixels} px) отличаются от базового снимка`);
    } else {
      console.log(`ok ${scene.name} (${(ratio * 100).toFixed(3)}% отличие)`);
      annotate('notice', `visual ok: ${scene.name}`, `отличие ${(ratio * 100).toFixed(3)}% пикселей (${diffPixels} px)`);
    }
  }

  await browser.close();
  await new Promise((resolve) => server.close(resolve));

  if (!update && failures.length > 0) {
    console.error('\nВизуальная регрессия обнаружена:');
    for (const failure of failures) console.error(' -', failure);
    console.error('Свежие снимки и диффы: tests/visual/.actual/. Если изменения сознательные: npm run test:visual -- --update');
    process.exit(1);
  }
  if (!update) console.log('\nВизуальных регрессий не найдено.');
}

main().catch((error) => {
  annotate('error', 'Visual regression harness failed', error?.stack || error);
  console.error(error);
  server.close();
  process.exit(2);
});
