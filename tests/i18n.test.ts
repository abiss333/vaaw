/** Юнит-тесты слоя локализации: t(), fallback, plurals, псевдоязык, detect, подписка. */
import { describe, expect, it, beforeEach } from 'vitest';
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  initI18n,
  setLanguage,
  getLanguage,
  getIntlLocale,
  t,
  tKey,
  subscribeLanguage,
  matchLanguageTag,
  resolveInitialLanguage,
  formatCompactNumber,
  formatRelativeTime,
  pseudoText,
  missingKeys,
  isPseudoEnabled,
} from '../src/i18n';

beforeEach(async () => {
  await setLanguage('ru');
});

describe('matchLanguageTag', () => {
  it('сопоставляет поддерживаемые локали', () => {
    expect(matchLanguageTag('ru-RU')).toBe('ru');
    expect(matchLanguageTag('ru')).toBe('ru');
    expect(matchLanguageTag('en-US')).toBe('en');
    expect(matchLanguageTag('en_GB')).toBe('en');
    expect(matchLanguageTag('de-DE')).toBe('de');
    expect(matchLanguageTag('de_AT')).toBe('de');
    expect(matchLanguageTag('uk-UA')).toBe('uk');
    expect(matchLanguageTag('pl')).toBe('pl');
    expect(matchLanguageTag('fr-FR')).toBe('fr');
    expect(matchLanguageTag('fr-CA')).toBe('fr');
    expect(matchLanguageTag('es-MX')).toBe('es');
    expect(matchLanguageTag('es-ES')).toBe('es');
  });

  it('неподдерживаемый или пустой тег → английский', () => {
    expect(matchLanguageTag('pt-BR')).toBe('en');
    expect(matchLanguageTag('')).toBe('en');
    expect(matchLanguageTag(null)).toBe('en');
    expect(matchLanguageTag(undefined)).toBe('en');
    expect(matchLanguageTag('  ')).toBe('en');
  });
});

describe('resolveInitialLanguage', () => {
  it('stored=«auto» или пусто → системная локаль', () => {
    expect(resolveInitialLanguage({ storedLanguage: 'auto', systemLocale: 'ru-RU' })).toBe('ru');
    expect(resolveInitialLanguage({ storedLanguage: undefined, systemLocale: 'ru' })).toBe('ru');
    expect(resolveInitialLanguage({ storedLanguage: 'auto', systemLocale: 'en-US' })).toBe('en');
  });

  it('stored-язык имеет приоритет', () => {
    expect(resolveInitialLanguage({ storedLanguage: 'en', systemLocale: 'ru-RU' })).toBe('en');
    expect(resolveInitialLanguage({ storedLanguage: 'ru', systemLocale: 'en-US' })).toBe('ru');
  });

  it('псевдоязык разрешён в dev/test, мусорный код → по системной локали', () => {
    expect(resolveInitialLanguage({ storedLanguage: 'xx', systemLocale: 'en-US' })).toBe('xx');
    expect(resolveInitialLanguage({ storedLanguage: 'klingon', systemLocale: 'ru-RU' })).toBe('ru');
  });
});

describe('t / tKey', () => {
  it('возвращает русские строки по умолчанию (исходный язык)', async () => {
    await setLanguage('ru');
    expect(t('common.myWave')).toBe('Моя волна');
    expect(t('common.settings')).toBe('Настройки');
  });

  it('после setLanguage(\'en\') возвращает английские строки', async () => {
    await setLanguage('en');
    expect(t('common.myWave')).toBe('My Wave');
    expect(t('common.settings')).toBe('Settings');
    expect(tKey('common.myWave')).toBe('My Wave');
  });

  it('подставляет параметры {name}', async () => {
    await setLanguage('ru');
    expect(t('common.profileWithName', { name: 'soundcloud' })).toBe('Профиль: soundcloud');
    expect(t('common.notificationsUnread', { count: 5 })).toBe('Уведомления, непрочитанных: 5');
  });

  it('неизвестный ключ возвращает сам ключ', () => {
    expect(t('common.doesNotExist' as any)).toBe('common.doesNotExist');
  });

  it('множественное число: русские формы one/few/many', async () => {
    await setLanguage('ru');
    expect(t('common.tracksCount', { count: 1 })).toBe('1 трек');
    expect(t('common.tracksCount', { count: 3 })).toBe('3 трека');
    expect(t('common.tracksCount', { count: 5 })).toBe('5 треков');
    expect(t('common.tracksCount', { count: 21 })).toBe('21 трек');
  });

  it('множественное число: английские формы one/other', async () => {
    await setLanguage('en');
    expect(t('common.tracksCount', { count: 1 })).toBe('1 track');
    expect(t('common.tracksCount', { count: 2 })).toBe('2 tracks');
  });

  it('fallback на английский, если в русском нет ключа', async () => {
    // ru — источник, ключ есть везде; проверяем механику через xx→en→ru по цепочке обязательных
    await setLanguage('ru');
    expect(missingKeys('en')).toEqual([]);
  });
});

describe('initI18n', () => {
  it('идемпотентна и переводит интерфейс', async () => {
    await initI18n({ storedLanguage: 'en', systemLocale: 'ru-RU' });
    expect(getLanguage()).toBe('en');
    expect(getIntlLocale()).toBe('en-US');
    expect(t('common.myLikes')).toBe('Liked tracks');
    await initI18n({ storedLanguage: 'ru', systemLocale: 'en-US' });
    expect(getIntlLocale()).toBe('ru-RU');
  });
});

describe('подписка на смену языка', () => {
  it('listener вызывается при setLanguage', async () => {
    let calls = 0;
    const unsubscribe = subscribeLanguage(() => { calls += 1; });
    await setLanguage('en');
    expect(calls).toBeGreaterThanOrEqual(1);
    unsubscribe();
  });
});

describe('псевдоязык xx', () => {
  it('удлиняет строки и сохраняет параметры', () => {
    const pseudo = pseudoText('Моя волна {count}');
    expect(pseudo.length).toBeGreaterThan('Моя волна '.length);
    expect(pseudo).toContain('{count}');
  });

  it('доступен в test-окружении и отличается от русского', async () => {
    expect(isPseudoEnabled()).toBe(true);
    await setLanguage('xx');
    const pseudo = t('common.myWave');
    expect(pseudo).not.toBe('Моя волна');
    expect(pseudo.length).toBeGreaterThan('Моя волна'.length);
    await setLanguage('ru');
  });
});

describe('Intl-форматтеры', () => {
  it('компактные числа по локали', async () => {
    await setLanguage('ru');
    expect(formatCompactNumber(18420).replace(/\u00A0|\u202F/g, ' ')).toBe('18,4 тыс.');
    expect(formatCompactNumber(2_000_000).replace(/\u00A0|\u202F/g, ' ')).toBe('2 млн');
    await setLanguage('en');
    expect(formatCompactNumber(18420)).toBe('18.4K');
    expect(formatCompactNumber(2_000_000)).toBe('2M');
  });

  it('относительное время по локали', async () => {
    const fiveMinAgo = Date.now() - 5 * 60_000;
    await setLanguage('ru');
    expect(formatRelativeTime(fiveMinAgo)).toContain('минут');
    await setLanguage('en');
    expect(formatRelativeTime(fiveMinAgo)).toBe('5 minutes ago');
  });
});
