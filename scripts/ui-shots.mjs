/**
 * ui:shots — сборка демо-бандла с галереей + визуальные UI-тесты (Playwright).
 *
 *   node scripts/ui-shots.mjs            — сравнить со снимками из tests/ui/__snapshots__
 *   node scripts/ui-shots.mjs --update   — переснять эталоны (коммитьте осознанно; база — ubuntu-latest)
 *
 * Пайплайн: VITE_UI_GALLERY=1 vite build → playwright test. dist/ после прогона — релизный вариант НЕ остаётся:
 * галерея есть только в этой сборке и только для тестов; официальные сборки (npm run build) её не включают.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const update = process.argv.includes('--update');

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', shell: false, ...options });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

console.log('ui:shots: сборка рендерера с VITE_UI_GALLERY=1…');
run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build:renderer'], {
  env: { ...process.env, VITE_UI_GALLERY: '1' },
});

console.log(update ? 'ui:shots: пересъёмка эталонов…' : 'ui:shots: сравнение со снимками…');
run(process.platform === 'win32' ? 'npx.cmd' : 'npx', [
  'playwright',
  'test',
  '-c',
  'playwright.config.ts',
  // При пересъёмке эталонов известные баги не участвуют — иначе ui:shots --update падает
  // там, где ассерты ещё красные, и базовые снимки не закоммичены workflow-джобой.
  ...(update ? ['--update-snapshots', '--grep-invert', 'bugfix'] : []),
]);
