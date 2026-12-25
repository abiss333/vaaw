/**
 * Форматирование счётчиков и дат профиля:
 * P1 — плюрализация Подписчики/Прослушивания (ru/en) для набора кейсов;
 * P2 — единый compact-хелпер (stat-карточки/табы/сайдбар);
 * P3 — единый критерий даты «Последние» (display_date ?? created_at).
 */
import { describe, expect, it, beforeEach } from 'vitest';
/* eslint-disable @typescript-eslint/no-explicit-any */
import { setLanguage, formatCompactNumber, t } from '../src/i18n';
import { formatStatCount, formatStatParts, formatDuration } from '../src/renderer/utils/format';
import { pickTrackDate, pickReleaseDate, sortByTrackDateDesc } from '../src/shared/track';

const CASES = [1, 2, 4, 5, 11, 12, 21, 22, 35, 74, 100, 1000, 1400];

beforeEach(async () => {
  await setLanguage('ru');
});

describe('formatStatCount — плюрализация по сырому числу (ru)', () => {
  const followers: Record<number, string> = {
    1: '1 подписчик', 2: '2 подписчика', 4: '4 подписчика', 5: '5 подписчиков',
    11: '11 подписчиков', 12: '12 подписчиков', 21: '21 подписчик', 22: '22 подписчика',
    35: '35 подписчиков', 74: '74 подписчика', 100: '100 подписчиков',
  };
  const listens: Record<number, string> = {
    1: '1 прослушивание', 2: '2 прослушивания', 4: '4 прослушивания', 5: '5 прослушиваний',
    11: '11 прослушиваний', 12: '12 прослушиваний', 21: '21 прослушивание', 22: '22 прослушивания',
    35: '35 прослушиваний', 74: '74 прослушивания', 100: '100 прослушиваний',
  };
  for (const n of CASES.slice(0, 11)) {
    it(`${n} подписчиков`, () => expect(formatStatCount(n, 'common.wordsFollowers')).toBe(followers[n]));
    it(`${n} прослушиваний`, () => expect(formatStatCount(n, 'common.wordsListens')).toBe(listens[n]));
  }
  it('1000 — компактно и в форме "many"', () => {
    expect(formatStatCount(1000, 'common.wordsFollowers')).toBe('1\u00A0тыс. подписчиков');
    expect(formatStatCount(1000, 'common.wordsListens')).toBe('1\u00A0тыс. прослушиваний');
  });
  it('1400 — компактно с одним знаком и в форме "many"', () => {
    expect(formatStatCount(1400, 'common.wordsFollowers')).toBe('1,4\u00A0тыс. подписчиков');
    expect(formatStatCount(1400, 'common.wordsListens')).toBe('1,4\u00A0тыс. прослушиваний');
  });
  it('ноль — форма "many"', () => {
    expect(formatStatCount(0, 'common.wordsFollowers')).toBe('0 подписчиков');
    expect(formatStatCount(undefined, 'common.wordsListens')).toBe('0 прослушиваний');
  });
});

describe('formatStatCount — плюрализация (en)', () => {
  beforeEach(async () => {
    await setLanguage('en');
  });
  const followers: Record<number, string> = {
    1: '1 follower', 2: '2 followers', 5: '5 followers', 11: '11 followers',
    21: '21 followers', 74: '74 followers', 100: '100 followers',
  };
  for (const [n, expected] of Object.entries(followers)) {
    it(expected, () => expect(formatStatCount(Number(n), 'common.wordsFollowers')).toBe(expected));
  }
  it('1 play / 2 plays', () => {
    expect(formatStatCount(1, 'common.wordsListens')).toBe('1 play');
    expect(formatStatCount(2, 'common.wordsListens')).toBe('2 plays');
  });
  it('1000 — компактно в форме "other"', () => expect(formatStatCount(1000, 'common.wordsFollowers')).toBe('1K followers'));
  it('1400 — компактно в форме "other"', () => expect(formatStatCount(1400, 'common.wordsFollowers')).toBe('1.4K followers'));
  it('ноль — "0 followers"', () => expect(formatStatCount(0, 'common.wordsFollowers')).toBe('0 followers'));
});

describe('formatStatParts — единый compact-вывод с formatCompactNumber', () => {
  for (const n of [1000, 1400, 12000, 999900]) {
    it(`${n}: части совпадают с formatCompactNumber`, () => {
      expect(formatStatParts(n, 'common.wordsTracks').num).toBe(formatCompactNumber(n));
    });
  }
  it('до 1000 — сырое число без компакта', () => {
    expect(formatStatParts(999, 'common.wordsTracks').num).toBe('999');
  });
});

describe('pickTrackDate / pickReleaseDate / sortByTrackDateDesc — единая дата «Последних»', () => {
  const track = (id: number, display_date?: string | null, created_at?: string | null) =>
    ({ id, display_date, created_at } as any);

  it('приоритет display_date над created_at', () => {
    const result = pickTrackDate(track(1, '2025-05-01T00:00:00Z', '2020-01-01T00:00:00Z'));
    expect(result?.kind).toBe('release');
    expect(result?.date).toBe('2025-05-01T00:00:00Z');
    expect(pickReleaseDate(track(1, '2025-05-01T00:00:00Z', '2020-01-01T00:00:00Z'))).toBe('2025-05-01T00:00:00Z');
  });
  it('created_at используется только при отсутствии/битой display_date', () => {
    expect(pickTrackDate(track(2, undefined, '2024-06-01T00:00:00Z'))?.kind).toBe('upload');
    expect(pickTrackDate(track(3, 'не-дата', '2024-06-01T00:00:00Z'))?.kind).toBe('upload');
    expect(pickTrackDate(track(4, '', ''))).toBeNull();
    expect(pickTrackDate(track(5, null, null))).toBeNull();
    expect(pickTrackDate(track(6, '  ', '2023-01-01T00:00:00Z'))?.kind).toBe('upload');
  });
  it('смешанная сортировка: display_date и created_at сравниваются как единый таймстамп', () => {
    const items = [
      track(1, undefined, '2026-01-10T00:00:00Z'),       // загрузка, свежая
      track(2, '2025-12-01T00:00:00Z'),                   // релиз, старее первой
      track(3, '2026-02-01T00:00:00Z', '2020-01-01T00:00:00Z'), // релиз, самая свежая
      track(4),                                           // без дат — в конец
    ];
    const sorted = sortByTrackDateDesc(items).map((item) => item.id);
    expect(sorted).toEqual([3, 1, 2, 4]);
  });
  it('сортировка стабильна и не мутирует исходный массив', () => {
    const items = [track(1), track(2, '2024-01-01T00:00:00Z'), track(3), track(4, '2024-06-01T00:00:00Z')];
    const copy = [...items];
    const sorted = sortByTrackDateDesc(items);
    expect(items).toEqual(copy);
    expect(sorted.map((t) => t.id)).toEqual([4, 2, 1, 3]);
  });
});

describe('formatDuration — напоминание о формате времени', () => {
  it('0 и нечисловое — 0:00', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
  });
  it('часы форматируются как h:mm:ss', () => {
    expect(formatDuration(3661_000)).toBe('1:01:01');
  });
});

describe('t() с plural-формами — кастомный ключ wordsTracks', () => {
  it('ru: few/many', () => {
    expect(t('common.wordsTracks', { count: 2 })).toBe('трека');
    expect(t('common.wordsTracks', { count: 5 })).toBe('треков');
  });
  it('en: other', async () => {
    await setLanguage('en');
    expect(t('common.wordsTracks', { count: 2 })).toBe('tracks');
    expect(t('common.wordsTracks', { count: 1 })).toBe('track');
  });
});
