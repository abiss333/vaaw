/**
 * Реестр языков приложения. Все новые языки добавляются сюда (и покрываются файлами локалей).
 * Русский — исходный язык текстов; английский — рабочий fallback для остальных.
 */
export interface LanguageDefinition {
  /** Код языка (BCP 47): имя папки в src/i18n/locales/. */
  code: string;
  /** Название языка на этом же языке — для списка выбора в настройках. */
  nativeName: string;
  /** BCP 47-тег для Intl.* API. */
  intlLocale: string;
  /** RTL-язык (арабский, иврит). Пока нет поддерживаемых — но поле обязательно для задела. */
  isRtl: boolean;
  /** Язык только для разработки и тестов (псевдоязык). */
  devOnly?: boolean;
}

/** Поддерживаемые языки первого этапа. Список для выбора в настройках = этот массив. */
export const LANGUAGE_DEFINITIONS: LanguageDefinition[] = [
  { code: 'ru', nativeName: 'Русский', intlLocale: 'ru-RU', isRtl: false },
  { code: 'en', nativeName: 'English', intlLocale: 'en-US', isRtl: false },
  { code: 'de', nativeName: 'Deutsch', intlLocale: 'de-DE', isRtl: false },
  { code: 'uk', nativeName: 'Українська', intlLocale: 'uk-UA', isRtl: false },
  { code: 'pl', nativeName: 'Polski', intlLocale: 'pl-PL', isRtl: false },
  { code: 'fr', nativeName: 'Français', intlLocale: 'fr-FR', isRtl: false },
  { code: 'es', nativeName: 'Español', intlLocale: 'es-ES', isRtl: false },
];

/** Полные определения, включая псевдоязык (только dev/test). */
export const LANGUAGE_DEFINITIONS_ALL: LanguageDefinition[] = [
  ...LANGUAGE_DEFINITIONS,
  { code: 'xx', nativeName: 'Pseudo (xx)', intlLocale: 'en-US', isRtl: false, devOnly: true },
];

/** Исходный язык (источник текстов). */
export const SOURCE_LANGUAGE = 'ru';
/** Язык по умолчанию, если системный не сопоставлен с поддерживаемым. */
export const DEFAULT_LANGUAGE = 'en';
/** Псевдоязык: длинные строки с диакритикой для проверки вёрстки. */
export const PSEUDO_LANGUAGE = 'xx';

export function getLanguageDefinition(code: string): LanguageDefinition | undefined {
  return LANGUAGE_DEFINITIONS_ALL.find((def) => def.code === code);
}

export function isSupportedLanguage(code: string): boolean {
  return LANGUAGE_DEFINITIONS.some((def) => def.code === code);
}

export function isPseudoLanguage(code: string): boolean {
  return code === PSEUDO_LANGUAGE;
}

export function isRtlLanguage(code: string): boolean {
  return getLanguageDefinition(code)?.isRtl ?? false;
}

/**
 * Сопоставление системной локали (app.getLocale() / navigator.language) с поддерживаемым языком.
 * Порядок: полный код → главный подтег (es-MX → es) → false.
 * Для русскоязычной системы возвращается русский; неизвестное → английский.
 */
export function matchLanguageTag(tag: string | null | undefined): string {
  if (!tag || typeof tag !== 'string') return DEFAULT_LANGUAGE;
  const normalized = tag.trim().toLowerCase().replace(/_/g, '-');
  if (!normalized) return DEFAULT_LANGUAGE;
  const primary = normalized.split('-')[0] ?? normalized;
  for (const def of LANGUAGE_DEFINITIONS) {
    const defPrimary = def.code.toLowerCase().split('-')[0] ?? def.code;
    if (normalized === def.code.toLowerCase()) return def.code;
    if (primary === defPrimary) return def.code;
  }
  return DEFAULT_LANGUAGE;
}

/** Название языка на своём языке; неизвестный код — сам код. */
export function nativeLanguageName(code: string): string {
  return getLanguageDefinition(code)?.nativeName ?? code;
}

/** Список поддерживаемых языков, отсортированный по нативному названию — для выбора в настройках. */
export function sortedSupportedLanguages(): LanguageDefinition[] {
  return [...LANGUAGE_DEFINITIONS].sort((a, b) => a.nativeName.localeCompare(b.nativeName, 'en'));
}
