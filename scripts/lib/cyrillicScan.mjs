/**
 * Поиск зашитых кириллических строк в исходниках (для guard-теста и локального запуска).
 * Исключения: комментарии, src/i18n/** (там лежит исходный русский), src/shared/translit.ts.
 */
import fs from 'node:fs';
import path from 'node:path';

export const SRC_ROOT = path.resolve(process.cwd(), 'src');
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.mjs']);
const ALLOWLIST = new Set([path.join('src', 'shared', 'translit.ts'), path.join('src', 'main', 'supportReport.ts')]);
const EXCLUDED_DIRS = [path.join('src', 'i18n')];

const CYRILLIC_RE = /[\u0400-\u04FF\u0500-\u052F\u2DE0-\u2DFF\uA640-\uA69F]/;
// Чисто логовые строки (журналы) локализовать не требуется — это не UI.
const LOG_LINE_RE = /console\.(log|info|warn|error|debug)\s*\(/;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(process.cwd(), full);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.some((excluded) => rel === excluded || rel.startsWith(excluded + path.sep))) continue;
      walk(full, out);
      continue;
    }
    if (!EXTENSIONS.has(path.extname(entry.name))) continue;
    if (ALLOWLIST.has(rel)) continue;
    out.push(rel);
  }
  return out;
}

/** Грубое удаление комментариев: // … и блочные /* … *\/ (многострочные). Строковые литералы с «//» ложно срезаются редко — сканер для этого и задуман как эвристика. */
export function stripComments(source) {
  let out = source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
  out = out.replace(/(^|[^:"'`])\/\/[^\n]*/g, (match, prefix) => prefix + ' '.repeat(match.length - prefix.length));
  return out;
}

export function findCyrillicStrings() {
  const hits = [];
  for (const rel of walk(SRC_ROOT)) {
    const raw = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    const stripped = stripComments(raw);
    const lines = stripped.split('\n');
    const rawLines = raw.split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      if (!CYRILLIC_RE.test(lines[index])) continue;
      if (LOG_LINE_RE.test(rawLines[index] ?? '')) continue;
      hits.push({ file: rel, line: index + 1, text: (rawLines[index] ?? '').trim() });
    }
  }
  return hits;
}
