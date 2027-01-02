// @vitest-environment jsdom
/**
 * Раздел «Загрузить трек» (UploadPage): машина состояний поверх мока моста.
 * loading → ready/captcha/error по событиям main; таймаут 15 с; повтор после
 * ошибки; canGoBack=false → кнопка «Назад» disabled; нет входа / нет Electron —
 * внятные состояния вместо пустого экрана. Мост мокается на уровне модуля:
 * реальный WebContentsView здесь не создаётся (это проверка renderer-логики).
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UploadViewStateEvent } from '../src/shared/uploadView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const hoisted = vi.hoisted(() => {
  const stateHolder: { cb: ((s: UploadViewStateEvent) => void) | null } = { cb: null };
  const bridge = {
    isElectron: true,
    uploadViewShow: vi.fn(async () => true),
    uploadViewSetBounds: vi.fn(async () => true),
    uploadViewSetVisible: vi.fn(async () => true),
    uploadViewNav: vi.fn(async (action: string) => action !== 'back'),
    onUploadViewStateChange: (cb: (s: UploadViewStateEvent) => void) => {
      stateHolder.cb = cb;
      return () => {
        stateHolder.cb = null;
      };
    },
    openExternalUrl: vi.fn(async () => true),
  };
  return { bridge, stateHolder };
});

vi.mock('../src/renderer/services/bridge', () => ({
  getBridge: () => hoisted.bridge,
}));

import { UploadPage } from '../src/renderer/components/UploadPage';

const h = React.createElement;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

class FakeResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const fakeRect = {
  x: 300,
  y: 150,
  width: 900,
  height: 600,
  left: 300,
  top: 150,
  right: 1200,
  bottom: 750,
  toJSON: () => ({}),
};

beforeEach(() => {
  vi.clearAllMocks();
  hoisted.bridge.isElectron = true;
  hoisted.bridge.uploadViewNav.mockImplementation(async (action: string) => action !== 'back');
  hoisted.bridge.uploadViewShow.mockImplementation(async () => true);
  hoisted.stateHolder.cb = null;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver;
  Element.prototype.getBoundingClientRect = () => fakeRect as DOMRect;
  if (typeof window !== 'undefined' && !window.matchMedia) {
    window.matchMedia = () => ({
      matches: false,
      media: '',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }) as MediaQueryList;
  }
});

afterEach(async () => {
  vi.useRealTimers();
  if (root) {
    const r = root;
    await act(async () => r.unmount());
    root = null;
  }
  container?.remove();
  container = null;
});

async function mount(pageProps: Partial<React.ComponentProps<typeof UploadPage>> = {}): Promise<HTMLDivElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      h('main', null, h(UploadPage, { nowPlayingOpen: false, floatingOpen: false, signedIn: true, uiScale: 1, ...pageProps })),
    );
  });
  // Дать rAF-замеру и промису показа моста выполниться.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 60));
  });
  return container;
}

async function mountFake(pageProps: Partial<React.ComponentProps<typeof UploadPage>> = {}): Promise<HTMLDivElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      h('main', null, h(UploadPage, { nowPlayingOpen: false, floatingOpen: false, signedIn: true, uiScale: 1, ...pageProps })),
    );
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(120);
  });
  return container;
}

function emit(state: UploadViewStateEvent): void {
  act(() => {
    hoisted.stateHolder.cb?.(state);
  });
}

function findButton(containerEl: HTMLDivElement, text: string): HTMLButtonElement | undefined {
  return Array.from(containerEl.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
}

describe('UploadPage: состояния', () => {
  it('loading → ready по событию main; показ вида запрашивается с границами области', async () => {
    const el = await mount();
    expect(hoisted.bridge.uploadViewShow).toHaveBeenCalled();
    const showArg = (hoisted.bridge.uploadViewShow.mock.calls[0] as unknown[])[0] as {
      url: string;
      bounds: { width: number; height: number };
    };
    expect(showArg.url).toContain('soundcloud.com/upload');
    expect(showArg.bounds.width).toBeGreaterThan(100);
    expect(el.textContent).toContain('Страница SoundCloud загружается');

    emit({ phase: 'ready', url: 'https://soundcloud.com/upload', canGoBack: true });
    const back = findButton(el, 'Назад');
    expect(back).toBeDefined();
    expect(back!.disabled).toBe(false);
    expect(el.textContent).not.toContain('Страница SoundCloud загружается');
  });

  it('captcha: плашка проверки поверх раздела, страница остаётся', async () => {
    const el = await mount();
    emit({ phase: 'captcha', url: 'https://geo.captcha-delivery.com/captcha/', canGoBack: false });
    expect(el.textContent).toContain('не робот');
  });

  it('canGoBack=false → «Назад» disabled; клик при false от навигации тоже гасит кнопку', async () => {
    const el = await mount();
    emit({ phase: 'ready', url: 'https://soundcloud.com/upload', canGoBack: true });
    const back = findButton(el, 'Назад');
    expect(back!.disabled).toBe(false);
    await act(async () => {
      back!.click();
    });
    expect(hoisted.bridge.uploadViewNav).toHaveBeenCalledWith('back');
    expect(findButton(el, 'Назад')!.disabled).toBe(true);
  });

  it('ошибка main → видимая причина, «Повторить» перезагружает вид', async () => {
    const el = await mount();
    emit({ phase: 'error', errorKind: 'network' });
    expect(el.textContent).toContain('Страница не загрузилась');
    expect(el.textContent).toContain('Нет соединения с сетью');
    const retry = findButton(el, 'Повторить');
    expect(retry).toBeDefined();
    await act(async () => {
      retry!.click();
    });
    expect(hoisted.bridge.uploadViewNav).toHaveBeenCalledWith('reload');
  });

  it('не выполнен вход: состояние с кнопкой входа, вид не запрашивается', async () => {
    const el = await mount({ signedIn: false, onSignIn: () => undefined });
    expect(el.textContent).toContain('Загрузка треков доступна после входа');
    expect(findButton(el, 'Войти')).toBeDefined();
    expect(hoisted.bridge.uploadViewShow).not.toHaveBeenCalled();
  });

  it('нет Electron: объяснение и кнопка браузера вместо пустоты', async () => {
    hoisted.bridge.isElectron = false;
    const el = await mount();
    expect(el.textContent).toContain('Встроенный вид недоступен');
    expect(findButton(el, 'Открыть в браузере')).toBeDefined();
    expect(hoisted.bridge.uploadViewShow).not.toHaveBeenCalled();
  });

  it('отказ uploadViewShow (false) → состояние ошибки моста, а не пустота', async () => {
    hoisted.bridge.uploadViewShow.mockImplementation(async () => false);
    const el = await mount();
    expect(el.textContent).toContain('Страница не загрузилась');
    expect(el.textContent).toContain('Встроенный вид недоступен. Нажмите');
  });

  it('таймаут 15 с без did-finish-load → ошибка', async () => {
    vi.useFakeTimers();
    const el = await mountFake();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_500);
    });
    expect(el.textContent).toContain('Страница не загрузилась');
    expect(el.textContent).toContain('не ответил вовремя');
  });
});
