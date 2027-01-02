// @vitest-environment jsdom
/**
 * Локальная Студия загрузки (StudioUploadPage, только тестовая сборка):
 * пустая зона без неработающих кнопок, проверка файла по сигнатуре, форма,
 * теги чипами, черновик в localStorage, сброс. Сети в компоненте нет —
 * отправка появится после разведки реальных запросов страницы SoundCloud.
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioUploadPage } from '../src/renderer/components/StudioUploadPage';
import { UPLOAD_DRAFT_STORAGE_KEY } from '../src/shared/studioUpload';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const h = React.createElement;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(async () => {
  if (root) {
    const r = root;
    await act(async () => r.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  window.localStorage.clear();
});

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

async function mount(pageProps: Partial<React.ComponentProps<typeof StudioUploadPage>> = {}): Promise<HTMLDivElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(h(StudioUploadPage, { signedIn: true, ...pageProps }));
  });
  await flush();
  return container;
}

function findButton(el: HTMLDivElement, text: string): HTMLButtonElement | undefined {
  return Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function pickAudioFile(el: HTMLDivElement, file: File): Promise<void> {
  const input = Array.from(el.querySelectorAll('input[type="file"]')).find((i) =>
    (i.getAttribute('accept') ?? '').includes('audio'),
  ) as HTMLInputElement;
  expect(input).toBeDefined();
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await flush();
}

const mp3File = (name = 'song.mp3'): File =>
  new File([new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 1, 2, 3])], name, {
    type: 'audio/mpeg',
  });

describe('StudioUploadPage: локальная подготовка без сети', () => {
  it('пустое состояние: зона перетаскивания и выбор файла; неработающих кнопок нет', async () => {
    const el = await mount();
    expect(el.textContent).toContain('Перетащите аудио сюда');
    expect(findButton(el, 'Выбрать файл')).toBeDefined();
    // Отправка и «Мои треки» зависят от разведки запросов — пока не показываем.
    expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Загрузить')).toBe(false);
    expect(el.textContent).not.toContain('Мои треки');
  });

  it('файл с плохой сигнатурой отклоняется у поля, зона остаётся', async () => {
    const el = await mount();
    await pickAudioFile(
      el,
      new File([new TextEncoder().encode('{"not":"audio"}')], 'fake.mp3', { type: 'audio/mpeg' }),
    );
    expect(el.textContent).toContain('Не удалось определить аудиофайл');
    expect(el.textContent).toContain('Перетащите аудио сюда');
    expect(el.querySelector('#studio-upload-title')).toBeNull();
  });

  it('валидный mp3: форма, имя файла и название из имени файла', async () => {
    const el = await mount();
    await pickAudioFile(el, mp3File('Night_drive.mp3'));
    const title = el.querySelector('#studio-upload-title') as HTMLInputElement;
    expect(title).not.toBeNull();
    expect(title.value).toBe('Night_drive');
    expect(el.textContent).toContain('Night_drive.mp3');
    expect(el.textContent).toContain('MP3');
  });

  it('пустой файл — своя ошибка', async () => {
    const el = await mount();
    await pickAudioFile(el, new File([], 'empty.mp3', { type: 'audio/mpeg' }));
    expect(el.textContent).toContain('Файл пустой');
  });

  it('название обязательно: после blur пустого поля видна ошибка', async () => {
    const el = await mount();
    await pickAudioFile(el, mp3File());
    const title = el.querySelector('#studio-upload-title') as HTMLInputElement;
    setValue(title, '');
    act(() => {
      title.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    await flush();
    expect(el.textContent).toContain('Укажите название трека');
  });

  it('теги чипами: Enter добавляет, дубли не повторяются, × убирает', async () => {
    const el = await mount();
    await pickAudioFile(el, mp3File());
    const tagInput = el.querySelector('input[aria-labelledby="studio-upload-tags-label"]') as HTMLInputElement;
    expect(tagInput).not.toBeNull();
    setValue(tagInput, 'house, deep');
    act(() => {
      tagInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await flush();
    expect(el.textContent).toContain('house');
    expect(el.textContent).toContain('deep');

    setValue(tagInput, 'House');
    act(() => {
      tagInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await flush();
    // Дубль в другом регистре не создаёт второй чип: первый вариант написания сохраняется.
    const houseChips = Array.from(el.querySelectorAll('span')).filter(
      (s) => s.textContent?.trim().toLowerCase() === 'house',
    );
    expect(houseChips.length).toBe(1);

    const deepChip = Array.from(el.querySelectorAll('span')).find((s) => s.textContent?.trim() === 'deep');
    const removeBtn = deepChip?.querySelector('button');
    expect(removeBtn).toBeDefined();
    await act(async () => {
      removeBtn!.click();
    });
    expect(el.textContent).not.toContain('deep');
    expect(el.textContent).toContain('house');
  });

  it('черновик: сохраняется при вводе, восстанавливается после перемонтирования', async () => {
    const el = await mount();
    await pickAudioFile(el, mp3File());
    const title = el.querySelector('#studio-upload-title') as HTMLInputElement;
    setValue(title, 'Мой трек');
    await flush();
    const saved = window.localStorage.getItem(UPLOAD_DRAFT_STORAGE_KEY);
    expect(saved).toContain('Мой трек');

    const el2 = await mount();
    expect(el2.textContent).toContain('Черновик формы восстановлен');
    await pickAudioFile(el2, mp3File('other.mp3'));
    const title2 = el2.querySelector('#studio-upload-title') as HTMLInputElement;
    expect(title2.value).toBe('Мой трек');
  });

  it('«Отмена» сбрасывает файл, форму и черновик', async () => {
    const el = await mount();
    await pickAudioFile(el, mp3File());
    const artist = el.querySelector('#studio-upload-artist') as HTMLInputElement;
    setValue(artist, 'Кто-то');
    await flush();
    expect(window.localStorage.getItem(UPLOAD_DRAFT_STORAGE_KEY)).toContain('Кто-то');

    const cancel = findButton(el, 'Отмена');
    expect(cancel).toBeDefined();
    await act(async () => {
      cancel!.click();
    });
    await flush();
    expect(el.textContent).toContain('Перетащите аудио сюда');
    expect(window.localStorage.getItem(UPLOAD_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('без входа — приглашение войти, зона загрузки не показывается', async () => {
    const onSignIn = vi.fn();
    const el = await mount({ signedIn: false, onSignIn });
    expect(el.textContent).toContain('Нужен вход в SoundCloud');
    expect(el.textContent).not.toContain('Перетащите аудио сюда');
    const btn = findButton(el, 'Войти');
    expect(btn).toBeDefined();
    await act(async () => {
      btn!.click();
    });
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });
});
