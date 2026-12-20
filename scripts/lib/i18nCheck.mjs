/**
 * Общая логика проверок переводов (используется и CLI, и тестом).
 * Проверки:
 *  1. Во всех языках одинаковый набор ключей (ru — источник истины).
 *  2. Одинаковый набор параметров {…} у каждого ключа.
 *  3. Достаточно форм множественного числа по Intl.PluralRules языка.
 *  4. Нет пустых значений.
 */
import fs from 'node:fs';
import path from 'node:path';

export const LOCALES_DIR = path.resolve(process.cwd(), 'src/i18n/locales');
export const AREAS = ['common', 'player', 'library', 'profile', 'settings', 'network', 'onboarding', 'diagnostics', 'main', 'shared', 'demo'];
export const SOURCE_LANGUAGE = 'ru';
export const PSEUDO_LANGUAGE = 'xx';
/** Правила множественного числа: сколько и каких ключевых форм обязан иметь файл. */
export const PLURAL_REQUIREMENTS = {
  ru: ['one', 'few', 'many'],
  uk: ['one', 'few', 'many'],
  pl: ['one', 'few', 'many'],
  en: ['one', 'other'],
  de: ['one', 'other'],
  es: ['one', 'other'],
  'pt-BR': ['one', 'other'],
  tr: ['one', 'other'],
  fr: ['one', 'other'],
};

const PARAM_RE = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
const PLURAL_KEYWORDS = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

export function listLanguages() {
  return fs.readdirSync(LOCALES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== PSEUDO_LANGUAGE)
    .map((entry) => entry.name)
    .sort();
}

export function loadBundles(language) {
  const dir = path.join(LOCALES_DIR, language);
  const out = {};
  for (const area of AREAS) {
    const file = path.join(dir, `${area}.json`);
    if (!fs.existsSync(file)) {
      out[area] = null;
      continue;
    }
    try {
      out[area] = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      out[area] = undefined;
      out[`__parseError:${area}`] = String(error);
    }
  }
  return out;
}

function leafStrings(value) {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return Object.values(value).flatMap(leafStrings);
  }
  return [];
}

function leafParams(value) {
  const params = new Set();
  for (const str of leafStrings(value)) {
    for (const match of str.matchAll(PARAM_RE)) params.add(match[1]);
  }
  return params;
}

/** Рекурсивно собрать плоскую карту «путь → лист» (лист = строка или plural-объект). */
function flattenLeaves(value, prefix = '', out = new Map()) {
  if (typeof value === 'string' || isPluralObject(value)) {
    out.set(prefix, value);
    return out;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      const path = prefix ? `${prefix}.${key}` : key;
      flattenLeaves(child, path, out);
    }
    return out;
  }
  out.set(prefix, value); // мусор — отдельная ошибка ниже
  return out;
}

function isPluralObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length > 0
    && Object.entries(value).every(([k, v]) => PLURAL_KEYWORDS.has(k) && typeof v === 'string');
}

export function runChecks() {
  const errors = [];
  const warnings = [];
  const languages = listLanguages();
  if (!languages.includes(SOURCE_LANGUAGE)) {
    errors.push(`Исходный язык «${SOURCE_LANGUAGE}» отсутствует в ${LOCALES_DIR}`);
    return { errors, warnings };
  }
  const source = loadBundles(SOURCE_LANGUAGE);
  for (const area of AREAS) {
    if (source[area] === null) errors.push(`[${SOURCE_LANGUAGE}] нет файла области ${area}.json`);
    else if (source[area] === undefined) errors.push(`[${SOURCE_LANGUAGE}] ${area}.json: ${source[`__parseError:${area}`]}`);
  }

  for (const language of languages) {
    if (language === SOURCE_LANGUAGE) continue;
    const bundles = loadBundles(language);
    for (const area of AREAS) {
      const src = source[area];
      const dst = bundles[area];
      if (dst === null) {
        errors.push(`[${language}] нет файла области ${area}.json`);
        continue;
      }
      if (dst === undefined) {
        errors.push(`[${language}] ${area}.json: ${bundles[`__parseError:${area}`]}`);
        continue;
      }
      const srcFlat = flattenLeaves(src ?? {});
      const dstFlat = flattenLeaves(dst);
      for (const [key, srcValue] of srcFlat) {
        if (!dstFlat.has(key)) {
          errors.push(`[${language}] отсутствует ключ ${area}.${key}`);
          continue;
        }
        const dstValue = dstFlat.get(key);
        if (isPluralObject(srcValue)) {
          if (!isPluralObject(dstValue)) {
            errors.push(`[${language}] ${area}.${key}: ожидается объект форм множественного числа`);
            continue;
          }
          const need = PLURAL_REQUIREMENTS[language] ?? ['one', 'other'];
          for (const form of need) {
            if (typeof dstValue[form] !== 'string' || !dstValue[form].trim()) {
              errors.push(`[${language}] ${area}.${key}: отсутствует форма «${form}»`);
            }
          }
        } else if (typeof srcValue !== 'string' || typeof dstValue !== 'string') {
          errors.push(`[${language}] ${area}.${key}: тип значения не совпадает с источником`);
        }
        // Пустые строки
        for (const str of leafStrings(dstValue)) {
          if (!str.trim()) errors.push(`[${language}] ${area}.${key}: пустая строка`);
        }
        // Параметры
        const srcParams = leafParams(srcValue);
        const dstParams = leafParams(dstValue);
        for (const param of srcParams) {
          if (!dstParams.has(param)) errors.push(`[${language}] ${area}.${key}: потерян параметр {{${param}}}`);
        }
        for (const param of dstParams) {
          if (!srcParams.has(param)) errors.push(`[${language}] ${area}.${key}: лишний параметр {{${param}}}`);
        }
      }
      for (const key of dstFlat.keys()) {
        if (!srcFlat.has(key)) {
          errors.push(`[${language}] лишний ключ ${area}.${key} (нет в ${SOURCE_LANGUAGE})`);
        }
      }
    }
  }
  return { errors, warnings };
}

/** Используемые в коде ключи: статические литералы и динамические шаблоны t(`a.${x}.b`). */
export function findUsedKeys({ srcRoot = path.resolve(process.cwd(), 'src') } = {}) {
  const staticKeys = new Set();
  const dynamicPatterns = [];
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(srcRoot);
  const staticRe = /\bt(?:Key)?\(\s*'([a-z][A-Za-z0-9_.-]+)'/g;
  const dynamicRe = /\bt(?:Key)?\(\s*`([^`]+)`\s*[,)]/g;
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(staticRe)) staticKeys.add(match[1]);
    for (const match of text.matchAll(dynamicRe)) dynamicPatterns.push({ pattern: match[1], file });
  }
  return { staticKeys: [...staticKeys].sort(), dynamicPatterns };
}

/** Проверка: существует ли каждый используемый ключ (или совпадение по шаблону) в исходном словаре ru. */
export function checkUsedKeys() {
  const source = loadBundles(SOURCE_LANGUAGE);
  const paths = new Set();
  for (const area of AREAS) {
    for (const pathKey of flattenLeaves(source[area] ?? {}).keys()) {
      paths.add(`${area}.${pathKey}`);
    }
  }
  const errors = [];
  const { staticKeys, dynamicPatterns } = findUsedKeys();
  for (const key of staticKeys) {
    if (!paths.has(key)) errors.push(`нет ключа ${key} (используется в коде)`);
  }
  for (const { pattern, file } of dynamicPatterns) {
    // a.${x}.b → regex ^a\.[^.]+\.b$
    const regexSource = pattern
      .split('${')
      .map((segment, index) => {
        const escaped = segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return index === 0 ? escaped : escaped.replace(/^[^}]*}/, '.+');
      })
      .join('');
    let regex;
    try {
      regex = new RegExp(`^${regexSource}$`);
    } catch {
      continue;
    }
    const matched = [...paths].some((p) => regex.test(p));
    if (!matched) errors.push(`нет ключей по шаблону \`${pattern}\` (${path.relative(process.cwd(), file)})`);
  }
  return errors;
}
