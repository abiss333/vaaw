/**
 * Движок локализации Driftune.
 *
 * - Русский — исходный язык; цепочка fallback: выбранный язык → английский → русский.
 * - Ключи типизированы по русским словарям: опечатка ключа — ошибка компиляции.
 * - Множественные числа — через Intl.PluralRules (у каждого языка свои формы).
 * - Языковые файлы грузятся лениво (динамические import()), без сети;
 *   русский встроен статически — он же финальный fallback.
 * - Псевдоязык xx (длинный + диакритика) доступен только вне production-сборки.
 */
import {
  DEFAULT_LANGUAGE,
  PSEUDO_LANGUAGE,
  SOURCE_LANGUAGE,
  getLanguageDefinition,
  matchLanguageTag,
} from './languages';
import { pseudoDict } from './pseudo';

import ruCommon from './locales/ru/common.json';
import ruPlayer from './locales/ru/player.json';
import ruLibrary from './locales/ru/library.json';
import ruProfile from './locales/ru/profile.json';
import ruSettings from './locales/ru/settings.json';
import ruNetwork from './locales/ru/network.json';
import ruOnboarding from './locales/ru/onboarding.json';
import ruDiagnostics from './locales/ru/diagnostics.json';
import ruMain from './locales/ru/main.json';
import ruShared from './locales/ru/shared.json';
import ruDemo from './locales/ru/demo.json';

export const AREAS = [
  'common',
  'player',
  'library',
  'profile',
  'settings',
  'network',
  'onboarding',
  'diagnostics',
  'main',
  'shared',
  'demo',
] as const;
export type Area = (typeof AREAS)[number];

type Dict = Record<string, unknown>;
type PluralMessage = Record<string, string>;

const RU_STATIC = {
  common: ruCommon,
  player: ruPlayer,
  library: ruLibrary,
  profile: ruProfile,
  settings: ruSettings,
  network: ruNetwork,
  onboarding: ruOnboarding,
  diagnostics: ruDiagnostics,
  main: ruMain,
  shared: ruShared,
  demo: ruDemo,
};

// Литеральные динамические import(): Vite кода-сплитит, tsc (CommonJS) понижает до require().
const LAZY_LOADERS: Record<string, Record<Area, () => Promise<{ default: Dict }>>> = {
  en: {
    common: () => import('./locales/en/common.json') as Promise<{ default: Dict }>,
    player: () => import('./locales/en/player.json') as Promise<{ default: Dict }>,
    library: () => import('./locales/en/library.json') as Promise<{ default: Dict }>,
    profile: () => import('./locales/en/profile.json') as Promise<{ default: Dict }>,
    settings: () => import('./locales/en/settings.json') as Promise<{ default: Dict }>,
    network: () => import('./locales/en/network.json') as Promise<{ default: Dict }>,
    onboarding: () => import('./locales/en/onboarding.json') as Promise<{ default: Dict }>,
    diagnostics: () => import('./locales/en/diagnostics.json') as Promise<{ default: Dict }>,
    main: () => import('./locales/en/main.json') as Promise<{ default: Dict }>,
    shared: () => import('./locales/en/shared.json') as Promise<{ default: Dict }>,
    demo: () => import('./locales/en/demo.json') as Promise<{ default: Dict }>,
  },
  de: {
    common: () => import('./locales/de/common.json') as Promise<{ default: Dict }>,
    player: () => import('./locales/de/player.json') as Promise<{ default: Dict }>,
    library: () => import('./locales/de/library.json') as Promise<{ default: Dict }>,
    profile: () => import('./locales/de/profile.json') as Promise<{ default: Dict }>,
    settings: () => import('./locales/de/settings.json') as Promise<{ default: Dict }>,
    network: () => import('./locales/de/network.json') as Promise<{ default: Dict }>,
    onboarding: () => import('./locales/de/onboarding.json') as Promise<{ default: Dict }>,
    diagnostics: () => import('./locales/de/diagnostics.json') as Promise<{ default: Dict }>,
    main: () => import('./locales/de/main.json') as Promise<{ default: Dict }>,
    shared: () => import('./locales/de/shared.json') as Promise<{ default: Dict }>,
    demo: () => import('./locales/de/demo.json') as Promise<{ default: Dict }>,
  },
  uk: {
    common: () => import('./locales/uk/common.json') as Promise<{ default: Dict }>,
    player: () => import('./locales/uk/player.json') as Promise<{ default: Dict }>,
    library: () => import('./locales/uk/library.json') as Promise<{ default: Dict }>,
    profile: () => import('./locales/uk/profile.json') as Promise<{ default: Dict }>,
    settings: () => import('./locales/uk/settings.json') as Promise<{ default: Dict }>,
    network: () => import('./locales/uk/network.json') as Promise<{ default: Dict }>,
    onboarding: () => import('./locales/uk/onboarding.json') as Promise<{ default: Dict }>,
    diagnostics: () => import('./locales/uk/diagnostics.json') as Promise<{ default: Dict }>,
    main: () => import('./locales/uk/main.json') as Promise<{ default: Dict }>,
    shared: () => import('./locales/uk/shared.json') as Promise<{ default: Dict }>,
    demo: () => import('./locales/uk/demo.json') as Promise<{ default: Dict }>,
  },
  pl: {
    common: () => import('./locales/pl/common.json') as Promise<{ default: Dict }>,
    player: () => import('./locales/pl/player.json') as Promise<{ default: Dict }>,
    library: () => import('./locales/pl/library.json') as Promise<{ default: Dict }>,
    profile: () => import('./locales/pl/profile.json') as Promise<{ default: Dict }>,
    settings: () => import('./locales/pl/settings.json') as Promise<{ default: Dict }>,
    network: () => import('./locales/pl/network.json') as Promise<{ default: Dict }>,
    onboarding: () => import('./locales/pl/onboarding.json') as Promise<{ default: Dict }>,
    diagnostics: () => import('./locales/pl/diagnostics.json') as Promise<{ default: Dict }>,
    main: () => import('./locales/pl/main.json') as Promise<{ default: Dict }>,
    shared: () => import('./locales/pl/shared.json') as Promise<{ default: Dict }>,
    demo: () => import('./locales/pl/demo.json') as Promise<{ default: Dict }>,
  },
  fr: {
    common: () => import('./locales/fr/common.json') as Promise<{ default: Dict }>,
    player: () => import('./locales/fr/player.json') as Promise<{ default: Dict }>,
    library: () => import('./locales/fr/library.json') as Promise<{ default: Dict }>,
    profile: () => import('./locales/fr/profile.json') as Promise<{ default: Dict }>,
    settings: () => import('./locales/fr/settings.json') as Promise<{ default: Dict }>,
    network: () => import('./locales/fr/network.json') as Promise<{ default: Dict }>,
    onboarding: () => import('./locales/fr/onboarding.json') as Promise<{ default: Dict }>,
    diagnostics: () => import('./locales/fr/diagnostics.json') as Promise<{ default: Dict }>,
    main: () => import('./locales/fr/main.json') as Promise<{ default: Dict }>,
    shared: () => import('./locales/fr/shared.json') as Promise<{ default: Dict }>,
    demo: () => import('./locales/fr/demo.json') as Promise<{ default: Dict }>,
  },
  es: {
    common: () => import('./locales/es/common.json') as Promise<{ default: Dict }>,
    player: () => import('./locales/es/player.json') as Promise<{ default: Dict }>,
    library: () => import('./locales/es/library.json') as Promise<{ default: Dict }>,
    profile: () => import('./locales/es/profile.json') as Promise<{ default: Dict }>,
    settings: () => import('./locales/es/settings.json') as Promise<{ default: Dict }>,
    network: () => import('./locales/es/network.json') as Promise<{ default: Dict }>,
    onboarding: () => import('./locales/es/onboarding.json') as Promise<{ default: Dict }>,
    diagnostics: () => import('./locales/es/diagnostics.json') as Promise<{ default: Dict }>,
    main: () => import('./locales/es/main.json') as Promise<{ default: Dict }>,
    shared: () => import('./locales/es/shared.json') as Promise<{ default: Dict }>,
    demo: () => import('./locales/es/demo.json') as Promise<{ default: Dict }>,
  },
};

type LoadedBundles = Partial<Record<Area, Dict>>;

const loadedBundles: Record<string, LoadedBundles> = {
  [SOURCE_LANGUAGE]: { ...RU_STATIC },
};
const loadingPromises: Record<string, Promise<void>> = {};

let currentLanguage: string = SOURCE_LANGUAGE;
let systemLocaleTag: string | undefined;

const languageListeners = new Set<() => void>();
/** Подписка на смену языка (для React useSyncExternalStore). */
export function subscribeLanguage(listener: () => void): () => void {
  languageListeners.add(listener);
  return () => { languageListeners.delete(listener); };
}
function notifyLanguageChanged(): void {
  for (const listener of [...languageListeners]) {
    try { listener(); } catch { /* noop */ }
  }
}

function pseudoEnabled(): boolean {
  try {
    // Production-сборка скрывает псевдоязык, КРОМЕ тестовой visual-сборки рендерера.
    // Рендерерный код видит VITE_UI_GALLERY через process.env (Vite подставляет),
    // main-процесс (CommonJS) — через то же окружение сборки; основной сценарий — визуальные тесты.
    if (typeof process !== 'undefined' && process.env) {
      if (process.env.VITE_UI_GALLERY === '1') return true;
      if (process.env.NODE_ENV === 'production') {
        return process.env.VITEST === 'true';
      }
    }
    return true;
  } catch {
    return true;
  }
}

export function isPseudoEnabled(): boolean {
  return pseudoEnabled();
}

function bundlesFor(language: string): LoadedBundles | undefined {
  if (language === PSEUDO_LANGUAGE) return loadedBundles[PSEUDO_LANGUAGE];
  return loadedBundles[language];
}

async function loadLanguage(language: string): Promise<void> {
  if (language === SOURCE_LANGUAGE || (language === PSEUDO_LANGUAGE && loadedBundles[PSEUDO_LANGUAGE])) return;
  const existing = loadingPromises[language];
  if (existing) return existing;
  const task = (async () => {
    if (language === PSEUDO_LANGUAGE) {
      const out: LoadedBundles = {};
      for (const area of AREAS) out[area] = pseudoDict(RU_STATIC[area]);
      loadedBundles[PSEUDO_LANGUAGE] = out;
      return;
    }
    const loaders = LAZY_LOADERS[language];
    if (!loaders) {
      loadedBundles[language] = {};
      return;
    }
    const entries = await Promise.all(
      AREAS.map(async (area) => {
        try {
          const mod = await loaders[area]();
          return [area, (mod?.default ?? {}) as Dict] as const;
        } catch {
          return [area, {} as Dict] as const;
        }
      })
    );
    const bundles: LoadedBundles = {};
    for (const [area, dict] of entries) bundles[area] = dict;
    loadedBundles[language] = bundles;
  })();
  loadingPromises[language] = task;
  try {
    await task;
  } finally {
    if (loadingPromises[language] === task) delete loadingPromises[language];
  }
}

export interface I18nInitOptions {
  /** Системная локаль (app.getLocale() / navigator.language). Используется, если storageLanguage пуст. */
  systemLocale?: string | null;
  /** Язык из настроек (может быть undefined/«auto»). */
  storedLanguage?: string | null;
}

/** Разрешить активный язык: настройка → системная локаль → дефолт (ru/en). */
export function resolveInitialLanguage(options: I18nInitOptions = {}): string {
  const stored = options.storedLanguage;
  if (stored && stored !== 'auto' && getLanguageDefinition(stored) && (stored !== PSEUDO_LANGUAGE || pseudoEnabled())) {
    return stored;
  }
  return matchLanguageTag(options.systemLocale);
}

export async function initI18n(options: I18nInitOptions = {}): Promise<string> {
  systemLocaleTag = options.systemLocale ?? systemLocaleTag;
  const language = resolveInitialLanguage(options);
  await loadLanguage(language);
  if (language !== SOURCE_LANGUAGE) await loadLanguage(DEFAULT_LANGUAGE);
  currentLanguage = language;
  notifyLanguageChanged();
  return language;
}

export async function setLanguage(language: string): Promise<string> {
  // 'auto' — как в настройках: применяем язык системы для этого устройства.
  const resolved = language === 'auto' ? matchLanguageTag(systemLocaleTag) : language;
  if (!getLanguageDefinition(resolved)) {
    currentLanguage = DEFAULT_LANGUAGE;
    await loadLanguage(DEFAULT_LANGUAGE);
    notifyLanguageChanged();
    return DEFAULT_LANGUAGE;
  }
  if (resolved === PSEUDO_LANGUAGE && !pseudoEnabled()) {
    currentLanguage = DEFAULT_LANGUAGE;
    await loadLanguage(DEFAULT_LANGUAGE);
    notifyLanguageChanged();
    return DEFAULT_LANGUAGE;
  }
  await loadLanguage(resolved);
  if (resolved !== SOURCE_LANGUAGE) await loadLanguage(DEFAULT_LANGUAGE);
  currentLanguage = resolved;
  notifyLanguageChanged();
  return currentLanguage;
}

export function getLanguage(): string {
  return currentLanguage;
}

export function getIntlLocale(): string {
  return getLanguageDefinition(currentLanguage)?.intlLocale ?? 'en-US';
}

/** Внутренняя выборка с fallback-цепочкой: selected → en → ru. */
function lookupInDict(dict: Dict | undefined, name: string): unknown {
  if (!dict) return undefined;
  if (name in dict) return dict[name];
  // Вложенные словари: name = «a.b.c»
  const parts = name.split('.');
  let node: unknown = dict;
  for (const part of parts) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return undefined;
    node = (node as Dict)[part];
    if (node === undefined) return undefined;
  }
  return node;
}

function lookupRaw(key: string): unknown {
  const area = key.split('.', 1)[0] as Area;
  const name = key.slice(area.length + 1);
  if (!name) return undefined;
  const order = [currentLanguage, DEFAULT_LANGUAGE, SOURCE_LANGUAGE];
  for (const lang of order) {
    const bundles = bundlesFor(lang);
    const dict = bundles?.[area];
    const value = lookupInDict(dict, name);
    if (value !== undefined) return value;
  }
  return undefined;
}

export type MessageParams = Record<string, string | number | boolean | undefined>;

const PLURAL_KEYWORDS = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
function isPluralMessage(value: unknown): value is PluralMessage {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return false;
  return entries.every(([k, v]) => PLURAL_KEYWORDS.has(k) && typeof v === 'string');
}

function selectPluralKeyword(count: number, locale: string): string {
  try {
    return new Intl.PluralRules(locale).select(count);
  } catch {
    return 'other';
  }
}

function pluralCandidateOrder(keyword: string): string[] {
  const tail = ['other', 'many', 'few', 'one', 'two', 'zero'];
  const rest = tail.filter((k) => k !== keyword);
  return [keyword, ...rest];
}

function interpolate(template: string, params: MessageParams | undefined): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (match, name: string) => {
    const value = params[name];
    if (value === undefined) return match;
    return String(value);
  });
}

/** Выбрать строку по ключу. Неизвестный ключ возвращает сам ключ (заметно в UI и в тестах). */
export function t(key: string, params?: MessageParams): string {
  const raw = lookupRaw(key);
  if (raw === undefined) {
    if (typeof console !== 'undefined') {
      console.warn(`[driftune i18n] missing key: ${key}`);
    }
    return key;
  }
  if (typeof raw === 'string') {
    return interpolate(raw, params);
  }
  if (isPluralMessage(raw)) {
    const count = Number(params?.count ?? 0);
    const keyword = selectPluralKeyword(count, getIntlLocale());
    for (const candidate of pluralCandidateOrder(keyword)) {
      const value = raw[candidate];
      if (typeof value === 'string') return interpolate(value, params);
    }
    return key;
  }
  return key;
}

/** Типизация ключей: плоская карта листьев русских словарей (источник истины). */
/**
 * Plural-объект — record, все ключи которого являются plural-ключевыми формами.
 * Иначе объект с строковыми значениями (например, раздел changelog) — ветка, а не лист.
 */
type PluralKeyword = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';
type IsPluralMessage<T> = T extends PluralMessage
  ? (keyof T & string) extends PluralKeyword ? true : false
  : false;

type LeafKeys<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : T[K] extends Dict
      ? IsPluralMessage<T[K]> extends true
        ? K
        : `${K}.${LeafKeys<T[K]>}`
      : never;
}[keyof T & string];

export type TranslationKey = {
  [A in Area]: `${A}.${LeafKeys<(typeof RU_STATIC)[A]>}`;
}[Area];

/** Строго типизированный вариант t(): опечатка ключа — ошибка компиляции. */
export function tKey(key: TranslationKey, params?: MessageParams): string {
  return t(key, params);
}

/** Все ли ключи загруженного языка существуют в ru (для тестов). */
export function missingKeys(language: string): string[] {
  const missing: string[] = [];
  const bundles = bundlesFor(language);
  for (const area of AREAS) {
    const base = RU_STATIC[area];
    const other = bundles?.[area];
    const walk = (node: unknown, prefix: string): void => {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return;
      if (isPluralMessage(node)) {
        if (other === undefined || lookupInDict(other, prefix) === undefined) {
          missing.push(`${area}.${prefix}`);
        }
        return;
      }
      for (const [key, value] of Object.entries(node as Dict)) {
        const child = prefix ? `${prefix}.${key}` : key;
        if (typeof value === 'string') {
          if (other === undefined || typeof lookupInDict(other, child) !== 'string') {
            missing.push(`${area}.${child}`);
          }
        } else {
          walk(value, child);
        }
      }
    };
    walk(base, '');
  }
  return missing;
}
