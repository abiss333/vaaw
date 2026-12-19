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
export const AREAS = ['common', 'player', 'library', 'profile', 'settings', 'network', 'onboarding', 'diagnostics', 'main', 'shared'];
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

function isPluralObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every((v) => typeof v === 'string');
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
      const srcKeys = Object.keys(src ?? {});
      const dstKeys = Object.keys(dst);
      for (const key of srcKeys) {
        if (!(key in dst)) {
          errors.push(`[${language}] отсутствует ключ ${area}.${key}`);
          continue;
        }
        const srcValue = src[key];
        const dstValue = dst[key];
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
      for (const key of dstKeys) {
        if (!(key in (src ?? {}))) {
          errors.push(`[${language}] лишний ключ ${area}.${key} (нет в ${SOURCE_LANGUAGE})`);
        }
      }
    }
  }
  return { errors, warnings };
}
