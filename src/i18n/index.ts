export {
  AREAS,
  initI18n,
  setLanguage,
  getLanguage,
  getIntlLocale,
  t,
  tKey,
  missingKeys,
  resolveInitialLanguage,
  isPseudoEnabled,
  subscribeLanguage,
  type Area,
  type TranslationKey,
  type MessageParams,
} from './core';
export {
  LANGUAGE_DEFINITIONS,
  LANGUAGE_DEFINITIONS_ALL,
  SOURCE_LANGUAGE,
  DEFAULT_LANGUAGE,
  PSEUDO_LANGUAGE,
  matchLanguageTag,
  isSupportedLanguage,
  isPseudoLanguage,
  isRtlLanguage,
  nativeLanguageName,
  sortedSupportedLanguages,
  type LanguageDefinition,
} from './languages';
export { pseudoText, pseudoDict } from './pseudo';
export {
  formatNumber,
  formatCompactNumber,
  formatDate,
  formatTime,
  formatDateTime,
  formatRelativeTime,
} from './intl';
