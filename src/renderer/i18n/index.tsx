/**
 * React-привязки для слоя локализации: хук useT() (подписка на смену языка)
 * и провайдер, выставляющий lang/dir на <html>.
 */
import React, { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import {
  getLanguage,
  isRtlLanguage,
  subscribeLanguage,
  t,
  getIntlLocale,
} from '../../i18n';

const I18nLangContext = createContext<string>(getLanguage());

/** Провайдер: выставляет lang/dir на <html> и раздаёт текущий язык подписчикам. */
export const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const lang = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = getIntlLocale();
    root.dir = isRtlLanguage(lang) ? 'rtl' : 'ltr';
  }, [lang]);

  return <I18nLangContext.Provider value={lang}>{children}</I18nLangContext.Provider>;
};

/** Текущий код языка (для сравнений и выбора подписи). Переподписывает компонент на смену языка. */
export function useLanguage(): string {
  return useContext(I18nLangContext);
}

/** Возвращает функцию t(); компонент перерендеривается при смене языка. */
export function useT(): typeof t {
  useContext(I18nLangContext);
  return t;
}
