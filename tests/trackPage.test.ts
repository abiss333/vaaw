// @vitest-environment jsdom
/**
 * Страница трека: выбор даты релиза, теги, навигация туда-обратно,
 * встроенные комментарии (отправка через мост, подгрузка следующей страницы).
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScComment } from '../src/shared/types';
import { parseTagList, pickReleaseDate } from '../src/shared/track';
import {
  createNavHistory,
  getNavKey,
  isSameNav,
  pushNavHistory,
  stepNavHistory,
} from '../src/renderer/utils/playbackHistory';
import { TrackComments } from '../src/renderer/components/TrackComments';
import type { DriftuneBridge } from '../src/shared/types';

describe('pickReleaseDate: display_date против created_at', () => {
  it('display_date приоритетнее created_at', () => {
    expect(
      pickReleaseDate({ display_date: '2025-11-20T00:00:00Z', created_at: '2024-01-01T00:00:00Z' })
    ).toBe('2025-11-20T00:00:00Z');
  });

  it('display_date отсутствует/пуст — берём created_at', () => {
    expect(pickReleaseDate({ created_at: '2024-05-06T00:00:00Z' })).toBe('2024-05-06T00:00:00Z');
    expect(pickReleaseDate({ display_date: '   ', created_at: '2024-05-06T00:00:00Z' })).toBe(
      '2024-05-06T00:00:00Z'
    );
  });

  it('битый display_date откатывается к created_at', () => {
    expect(
      pickReleaseDate({ display_date: 'не дата', created_at: '2024-05-06T00:00:00Z' })
    ).toBe('2024-05-06T00:00:00Z');
  });

  it('обе даты отсутствуют или битые — null (блок не рисуется)', () => {
    expect(pickReleaseDate({})).toBeNull();
    expect(pickReleaseDate({ display_date: 'x', created_at: 'y' })).toBeNull();
    expect(pickReleaseDate({ display_date: null, created_at: null })).toBeNull();
  });
});

describe('parseTagList: quoted и обычные токены', () => {
  it('разбирает кавычки и простые слова', () => {
    expect(parseTagList('phonk "night drive" drift')).toEqual(['phonk', 'night drive', 'drift']);
  });

  it('пустой и мусорный ввод даёт пустой массив', () => {
    expect(parseTagList('')).toEqual([]);
    expect(parseTagList(null)).toEqual([]);
    expect(parseTagList('   ')).toEqual([]);
  });
});

describe('навигация: заход на страницу трека и обратно', () => {
  type Nav =
    | { type: 'wave' }
    | { type: 'messages' }
    | { type: 'track'; trackId: number };

  it('туда и обратно восстанавливает стек; ESC/«Назад» идут по истории', () => {
    const wave: Nav = { type: 'wave' };
    const track: Nav = { type: 'track', trackId: 4242 };

    const initial = createNavHistory<Nav>(wave);
    const withTrack = pushNavHistory(initial, track, isSameNav);
    expect(withTrack.entries).toHaveLength(2);

    const back = stepNavHistory(withTrack, 'back');
    expect(back.target).toEqual(wave);
    const fwd = stepNavHistory(back.state, 'forward');
    expect(fwd.target).toEqual(track);
  });

  it('два захода в один и тот же трек не плодят историю, разные id — плодят', () => {
    const wave: Nav = { type: 'wave' };
    const track: Nav = { type: 'track', trackId: 4242 };
    const other: Nav = { type: 'track', trackId: 777 };

    const h1 = pushNavHistory(createNavHistory<Nav>(wave), track, isSameNav);
    const h2 = pushNavHistory(h1, { type: 'track', trackId: 4242 }, isSameNav);
    expect(h2).toBe(h1); // тот же объект — ветка не росла
    const h3 = pushNavHistory(h1, other, isSameNav);
    expect(h3.entries).toHaveLength(3);
  });

  it('ключи скролла у track/wave разные и стабильны', () => {
    expect(getNavKey({ type: 'track', trackId: 42 })).toBe('track:42');
    expect(getNavKey({ type: 'track', trackId: 43 })).toBe('track:43');
    expect(getNavKey({ type: 'wave' })).toBe('wave');
    expect(new Set([getNavKey({ type: 'track', trackId: 42 }), getNavKey({ type: 'wave' })]).size).toBe(2);
  });
});

const stubComment = (id: number, body: string, username = 'anna'): ScComment =>
  ({
    id,
    body,
    created_at: '2026-12-01T10:00:00Z',
    user: { id: 1, username, avatar_url: '', permalink_url: 'https://soundcloud.com/anna' },
  } as unknown as ScComment);

function makeBridge(overrides: Partial<{
  getTrackComments: (trackId: number, cursor?: string | null) => Promise<{ items: ScComment[]; nextHref: string | null }>;
  postTrackComment: (trackId: number, body: string) => Promise<ScComment>;
}> = {}) {
  const getTrackComments = overrides.getTrackComments ?? vi.fn(async () => ({
    items: [stubComment(1, 'первый комментарий')],
    nextHref: null,
  }));
  const postTrackComment = overrides.postTrackComment ?? vi.fn(async (_id: number, body: string) => stubComment(999, body, 'me'));
  return {
    getTrackComments,
    postTrackComment,
  } as unknown as DriftuneBridge & {
    getTrackComments: ReturnType<typeof vi.fn>;
    postTrackComment: ReturnType<typeof vi.fn>;
  };
}

describe('TrackComments: отправка и подгрузка через мост', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  const input = () => host.querySelector('input') as HTMLInputElement;
  const setInputValue = (value: string) => {
    const el = input();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };

  it('Enter отправляет комментарий через мост и показывает его в списке', async () => {
    const bridge = makeBridge();
    await act(async () => {
      root.render(createElement(TrackComments, { bridge, trackId: 7 }));
    });
    expect(host.textContent).toContain('первый комментарий');

    await act(async () => setInputValue('привет из теста'));
    await act(async () => {
      input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    expect(bridge.postTrackComment).toHaveBeenCalledTimes(1);
    expect(bridge.postTrackComment).toHaveBeenCalledWith(7, 'привет из теста');
    expect(host.textContent).toContain('привет из теста');
    expect(input().value).toBe('');
  });

  it('кнопка «отправить» тоже отправляет; пустое тело не отправляется', async () => {
    const bridge = makeBridge();
    await act(async () => {
      root.render(createElement(TrackComments, { bridge, trackId: 7 }));
    });
    const sendButton = host.querySelector('button[type="submit"]') as HTMLButtonElement;
    // пустой ввод: кнопка disabled, текст не уходит
    expect(sendButton.disabled).toBe(true);
    await act(async () => {
      sendButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(bridge.postTrackComment).not.toHaveBeenCalled();

    await act(async () => setInputValue('кнопкой'));
    const submit = host.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    await act(async () => {
      submit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(bridge.postTrackComment).toHaveBeenCalledWith(7, 'кнопкой');
  });

  it('подгрузка следующей страницы: курсор уходит в мост, дубли схлопываются', async () => {
    const pages: Array<{ items: ScComment[]; nextHref: string | null }> = [
      { items: [stubComment(1, 'первый'), stubComment(2, 'второй')], nextHref: 'cursor-2' },
      { items: [stubComment(2, 'второй'), stubComment(3, 'третий')], nextHref: null },
    ];
    const getTrackComments = vi.fn(async () => pages.shift()!);
    const bridge = makeBridge({ getTrackComments });
    await act(async () => {
      root.render(createElement(TrackComments, { bridge, trackId: 7 }));
    });
    expect(host.textContent).toContain('первый');

    const moreButton = [...host.querySelectorAll('button')].find((b) =>
      /Показать|Show more/i.test(b.textContent ?? '')
    );
    expect(moreButton).toBeDefined();
    await act(async () => {
      moreButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(getTrackComments).toHaveBeenNthCalledWith(1, 7, null);
    expect(getTrackComments).toHaveBeenNthCalledWith(2, 7, 'cursor-2');
    expect(host.textContent).toContain('третий');
    // дубликат «второй» схлопнут по id
    expect(host.textContent!.match(/второй/g)).toHaveLength(1);
  });

  it('ошибка загрузки показывается в role=alert', async () => {
    const bridge = makeBridge({
      getTrackComments: vi.fn(async () => {
        throw new Error('сеть недоступна');
      }),
    });
    await act(async () => {
      root.render(createElement(TrackComments, { bridge, trackId: 7 }));
    });
    const alert = host.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('сеть недоступна');
  });
});
