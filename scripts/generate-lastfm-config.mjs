// Генерация build-конфига Last.fm из переменных окружения сборки.
// Ключ и секрет нужны только main-процессу (подпись запросов); в репозиторий
// они не попадают: файл gitignored, при отсутствии переменных удаляется.
// Без пары ключ+секрет приложение просто не показывает раздел Last.fm.
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'src', 'main', 'lastfmBuildConfig.ts');

const apiKey = (process.env.DRIFTUNE_LASTFM_API_KEY ?? '').trim();
const apiSecret = (process.env.DRIFTUNE_LASTFM_API_SECRET ?? '').trim();

if (apiKey && apiSecret) {
  const body = [
    '// Сгенерировано scripts/generate-lastfm-config.mjs из переменных окружения сборки.',
    '// НЕ коммитить: файл в .gitignore, секреты сюда попадают только на этапе сборки.',
    `export const LASTFM_API_KEY = ${JSON.stringify(apiKey)};`,
    `export const LASTFM_API_SECRET = ${JSON.stringify(apiSecret)};`,
    '',
  ].join('\n');
  writeFileSync(target, body, 'utf8');
} else if (existsSync(target)) {
  rmSync(target);
}
