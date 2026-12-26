// @vitest-environment jsdom
/**
 * Регрессии Этапа 1 (UI): таймер обложки не срабатывает вне экрана, автоподгрузка
 * останавливается после ошибки, фоновый список диалогов не затирает догруженное.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { ArtworkImage } from '../src/renderer/components/ArtworkImage';
import { bumpNetworkEpoch, resetNetworkEpochForTests } from '../src/renderer/utils/networkEpoch';
import { InfiniteScrollSentinel } from '../src/renderer/components/InfiniteScrollSentinel';
import { LoadErrorBanner } from '../src/renderer/components/LoadErrorBanner';
import { mergeConversations, fetchAllConversations } from '../src/renderer/utils/conversations';
import type { ScConversation } from '../src/shared/types';

class MockIntersectionObserver {
  static instances: MockIntersectionObserver[] = [];
  private callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    MockIntersectionObserver.instances.push(this);
  }
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  trigger(isIntersecting: boolean) {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let savedIO: typeof IntersectionObserver | undefined;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  savedIO = globalThis.IntersectionObserver;
  MockIntersectionObserver.instances = [];
  (globalThis as typeof globalThis).IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  resetNetworkEpochForTests();
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  if (savedIO) (globalThis as typeof globalThis).IntersectionObserver = savedIO;
});

describe('ArtworkImage', () => {
  it('ленивая обложка вне экрана не переключается на инициалы по таймеру', () => {
    act(() => {
      root.render(createElement(ArtworkImage, { src: 'https://example.com/a.jpg', fallbackText: 'Трек', loading: 'lazy' }));
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(host.querySelector('img')).not.toBeNull();
  });

  it('после появления в экране зависшая ленивая обложка проходит все повторы и только потом уходит в инициалы', () => {
    act(() => {
      root.render(createElement(ArtworkImage, { src: 'https://example.com/a.jpg', fallbackText: 'Трек', loading: 'lazy' }));
    });
    expect(MockIntersectionObserver.instances).toHaveLength(1);
    act(() => {
      MockIntersectionObserver.instances[0].trigger(true);
    });
    // Watchdog каждой попытки — 15 с; повторов три, итого четыре загрузки подряд.
    // Шаг за шагом: между попытками нужен рендер, чтобы взвёлся следующий таймер.
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(host.querySelector('img')).not.toBeNull(); // попытка 2 уже идёт
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(host.querySelector('img')).toBeNull(); // все попытки исчерпаны — заглушка
  });

  it('медленная обложка (2 с) показывается вместо инициалов', () => {
    act(() => {
      root.render(createElement(ArtworkImage, { src: 'https://example.com/slow.jpg', fallbackText: 'Прогон', loading: 'eager' }));
    });
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    const img = host.querySelector('img');
    expect(img).not.toBeNull();
    act(() => {
      img!.dispatchEvent(new Event('load'));
    });
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(host.querySelector('img')).not.toBeNull();
  });

  it('ошибка обложки запускает повторы через 1 с, 3 с и 8 с, инициалы — не раньше 15 с', () => {
    act(() => {
      root.render(createElement(ArtworkImage, { src: 'https://example.com/err.jpg', fallbackText: 'Ошибка', loading: 'eager' }));
    });
    const first = host.querySelector('img');
    expect(first).not.toBeNull();
    act(() => {
      first!.dispatchEvent(new Event('error'));
    });
    expect(host.querySelector('img')).toBe(first);
    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    const second = host.querySelector('img');
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    act(() => {
      second!.dispatchEvent(new Event('error'));
    });
    act(() => {
      vi.advanceTimersByTime(3_000);
    });
    const third = host.querySelector('img');
    expect(third).not.toBeNull();
    expect(third).not.toBe(second);
    act(() => {
      third!.dispatchEvent(new Event('error'));
    });
    act(() => {
      vi.advanceTimersByTime(8_000);
    });
    const fourth = host.querySelector('img');
    expect(fourth).not.toBeNull();
    expect(fourth).not.toBe(third);
    act(() => {
      fourth!.dispatchEvent(new Event('error'));
    });
    // Все попытки исчерпаны на 12-й секунде — заглушку показываем не раньше 15-й секунды
    act(() => {
      vi.advanceTimersByTime(2_900);
    });
    expect(host.querySelector('img')).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(host.querySelector('img')).toBeNull();
  });

  it('смена эпохи сети сбрасывает failed: обложка пробует загрузиться заново (часть 1)', () => {
    act(() => {
      root.render(createElement(ArtworkImage, { src: 'https://example.com/epoch.jpg', fallbackText: 'Эпоха', loading: 'eager' }));
    });
    // Исчерпываем лестницу ошибок: 1 с / 3 с / 8 с, затем последняя ошибка.
    const errorAndAdvance = (advanceMs: number) => {
      const img = host.querySelector('img');
      expect(img).not.toBeNull();
      act(() => {
        img!.dispatchEvent(new Event('error'));
      });
      act(() => {
        vi.advanceTimersByTime(advanceMs);
      });
    };
    errorAndAdvance(1_000);
    errorAndAdvance(3_000);
    errorAndAdvance(8_000);
    const last = host.querySelector('img');
    act(() => {
      last!.dispatchEvent(new Event('error'));
    });
    act(() => {
      vi.advanceTimersByTime(5_000); // >=15 с от старта — заглушка
    });
    expect(host.querySelector('img')).toBeNull();
    // Сеть подключилась (эпоха выросла) — картинка возвращается к загрузке с первой попытки.
    act(() => {
      bumpNetworkEpoch();
    });
    const retry = host.querySelector('img');
    expect(retry).not.toBeNull();
    act(() => {
      retry!.dispatchEvent(new Event('load'));
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(host.querySelector('img')).not.toBeNull();
  });

  it('обложка loading="eager" проходит watchdog-лестницу с момента монтирования', () => {
    act(() => {
      root.render(createElement(ArtworkImage, { src: 'https://example.com/a.jpg', fallbackText: 'Трек', loading: 'eager' }));
    });
    // Четыре попытки по 15 с watchdog — дальше только заглушка.
    for (let i = 0; i < 4; i += 1) {
      act(() => {
        vi.advanceTimersByTime(15_000);
      });
    }
    expect(host.querySelector('img')).toBeNull();
  });
});

describe('InfiniteScrollSentinel', () => {
  it('подгружает автоматически при пересечении, пока нет ошибки', () => {
    const onLoadMore = vi.fn();
    act(() => {
      root.render(createElement(InfiniteScrollSentinel, { hasMore: true, loading: false, onLoadMore }));
    });
    act(() => {
      MockIntersectionObserver.instances[0].trigger(true);
    });
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('после ошибки автозагрузка не срабатывает; «Повторить» вызывает onLoadMore', () => {
    const onLoadMore = vi.fn();
    act(() => {
      root.render(createElement(InfiniteScrollSentinel, { hasMore: true, loading: false, failed: true, onLoadMore }));
    });
    expect(MockIntersectionObserver.instances).toHaveLength(0);
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Повторить'));
    expect(button).toBeDefined();
    act(() => {
      button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });
});

describe('LoadErrorBanner', () => {
  it('показывает ошибку и кнопку повторения', () => {
    const onRetry = vi.fn();
    act(() => {
      root.render(createElement(LoadErrorBanner, { onRetry }));
    });
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Повторить'));
    expect(button).toBeDefined();
    act(() => {
      button!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('SoundCloud');
  });
});

const conv = (id: string, sentAt: string): ScConversation =>
  ({
    id,
    last_message: { id: `m-${id}`, conversation_id: id, author_id: 2, text: `t-${id}`, sent_at: sentAt, content: `t-${id}` },
  }) as unknown as ScConversation;

describe('mergeConversations', () => {
  it('свежая страница 1 обновляет записи, старые сверх первой страницы сохраняются', () => {
    const prev = [conv('a', '2026-01-01T00:00:00Z'), conv('b', '2026-01-02T00:00:00Z'), conv('c', '2025-12-01T00:00:00Z')];
    const incoming = [conv('a', '2026-01-03T00:00:00Z'), conv('d', '2026-01-04T00:00:00Z')];
    const merged = mergeConversations(prev, incoming);
    expect(merged.map((c) => c.id)).toEqual(['a', 'd', 'b', 'c']);
    expect(merged[0].last_message?.sent_at).toBe('2026-01-03T00:00:00Z');
  });

  it('пустая свежая страница возвращает прежний список', () => {
    const prev = [conv('a', '2026-01-01T00:00:00Z')];
    expect(mergeConversations(prev, [])).toBe(prev);
  });
});

describe('fetchAllConversations', () => {
  it('идёт по next_href, убирает дубликаты и останавливается на конце', async () => {
    const pages: Record<string, { items: { id: string }[]; nextHref: string | null }> = {
      first: { items: [{ id: '1' }, { id: '2' }], nextHref: 'cursor-2' },
      'cursor-2': { items: [{ id: '2' }, { id: '3' }], nextHref: 'cursor-3' },
      'cursor-3': { items: [{ id: '4' }], nextHref: null },
    };
    const calls: Array<string | null> = [];
    const items = await fetchAllConversations(async (cursor) => {
      calls.push(cursor);
      return pages[cursor ?? 'first'];
    });
    expect(calls).toEqual([null, 'cursor-2', 'cursor-3']);
    expect(items.map((i) => i.id)).toEqual(['1', '2', '3', '4']);
  });

  it('ограничивает число страниц (защита от зацикливания)', async () => {
    const items = await fetchAllConversations(
      async () => ({ items: [{ id: String(Math.random()) }], nextHref: 'again' }),
      3
    );
    expect(items).toHaveLength(3);
  });
});
