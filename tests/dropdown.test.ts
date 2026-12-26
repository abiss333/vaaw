// @vitest-environment jsdom
/**
 * Блок D: единый кастомный Dropdown — клавиатура, Esc, клик вне,
 * позиционирование у краёв окна; чистка меток устройств вывода.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import {
  Dropdown,
  computeDropdownPosition,
  nextEnabledIndex,
  type DropdownOption,
} from '../src/renderer/components/Dropdown';
import { cleanAudioOutputLabel } from '../src/renderer/services/audioOutput';

const OPTIONS: DropdownOption[] = [
  { value: '', label: 'По умолчанию (системное)' },
  { value: 'spk', label: 'Колонки' },
  { value: 'hp', label: 'Наушники', hint: 'hp (08bb:2902)' },
  { value: 'hidden', label: 'Устройство 3', disabled: true },
];

let root: Root | null = null;
let container: HTMLDivElement | null = null;

const renderDropdown = (onChange = vi.fn(), value = '') => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      React.createElement(Dropdown, { value, options: OPTIONS, onChange, ariaLabel: 'Устройства' }),
    );
  });
  return onChange;
};

const tick = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
};

const keydown = async (target: Element, key: string) => {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
};

const trigger = () => container!.querySelector('button[aria-haspopup="listbox"]') as HTMLButtonElement;
const listbox = () => document.querySelector('[role="listbox"]');
const optionEls = () => Array.from(document.querySelectorAll('[role="option"]')) as HTMLButtonElement[];

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = '';
});

describe('Dropdown — взаимодействие', () => {
  it('триггер показывает выбранное; клик открывает список с aria', async () => {
    renderDropdown(vi.fn(), 'hp');
    expect(trigger().textContent).toContain('Наушники');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    await act(async () => { trigger().click(); });
    await tick();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(listbox()).not.toBeNull();
    expect(optionEls()).toHaveLength(4);
    expect(optionEls()[2].getAttribute('aria-selected')).toBe('true');
    expect(optionEls()[2].getAttribute('title')).toContain('08bb:2902');
  });

  it('стрелки двигают фокус, Enter выбирает, disabled пропускается', async () => {
    const onChange = renderDropdown(vi.fn(), '');
    await act(async () => { trigger().click(); });
    await tick();
    // Открытие ставит фокус на выбранный пункт (0).
    expect(document.activeElement).toBe(optionEls()[0]);
    await keydown(document.activeElement as Element, 'ArrowDown');
    expect(document.activeElement).toBe(optionEls()[1]);
    await keydown(document.activeElement as Element, 'ArrowDown');
    expect(document.activeElement).toBe(optionEls()[2]);
    // Дальше — только disabled, фокус не уходит.
    await keydown(document.activeElement as Element, 'ArrowDown');
    expect(document.activeElement).toBe(optionEls()[2]);
    await keydown(document.activeElement as Element, 'Enter');
    expect(onChange).toHaveBeenCalledWith('hp');
    expect(listbox()).toBeNull();
  });

  it('Esc закрывает без выбора и возвращает фокус триггеру', async () => {
    const onChange = renderDropdown(vi.fn(), '');
    await act(async () => { trigger().click(); });
    await tick();
    await keydown(document.activeElement as Element, 'ArrowDown');
    await keydown(document.activeElement as Element, 'Escape');
    expect(onChange).not.toHaveBeenCalled();
    expect(listbox()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('клик вне закрывает список без выбора', async () => {
    const onChange = renderDropdown(vi.fn(), '');
    await act(async () => { trigger().click(); });
    await tick();
    expect(listbox()).not.toBeNull();
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    });
    expect(listbox()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Home/End прыгают к краям из доступных', async () => {
    renderDropdown(vi.fn(), '');
    await act(async () => { trigger().click(); });
    await tick();
    await keydown(document.activeElement as Element, 'End');
    expect(document.activeElement).toBe(optionEls()[2]);
    await keydown(document.activeElement as Element, 'Home');
    expect(document.activeElement).toBe(optionEls()[0]);
  });
});

describe('Dropdown — чистая логика', () => {
  it('nextEnabledIndex пропускает disabled и не зацикливается', () => {
    expect(nextEnabledIndex(OPTIONS, 0, 1)).toBe(1);
    expect(nextEnabledIndex(OPTIONS, 2, 1)).toBe(-1);
    expect(nextEnabledIndex(OPTIONS, 3, -1)).toBe(2);
    expect(nextEnabledIndex(OPTIONS, 0, -1)).toBe(-1);
  });

  it('позиция: под триггером в обычном случае', () => {
    const pos = computeDropdownPosition({ left: 100, top: 100, bottom: 140, width: 200 }, { width: 1280, height: 800 }, 200, 200);
    expect(pos.placement).toBe('below');
    expect(pos.top).toBe(146);
    expect(pos.left).toBe(100);
  });

  it('позиция: у нижнего края меню уходит наверх', () => {
    const pos = computeDropdownPosition({ left: 100, top: 700, bottom: 740, width: 200 }, { width: 1280, height: 800 }, 200, 200);
    expect(pos.placement).toBe('above');
    expect(pos.top).toBeLessThan(700);
  });

  it('позиция: у правого края прижимается к окну', () => {
    const pos = computeDropdownPosition({ left: 1200, top: 100, bottom: 140, width: 200 }, { width: 1280, height: 800 }, 200, 200);
    expect(pos.left + pos.width).toBeLessThanOrEqual(1280 - 8);
  });
});

describe('cleanAudioOutputLabel', () => {
  it('убирает идентификаторы (08bb:2902) и лишние пробелы', () => {
    expect(cleanAudioOutputLabel('USB Audio Device (08bb:2902)')).toBe('USB Audio Device');
    expect(cleanAudioOutputLabel('Headphones  [1234:5678]')).toBe('Headphones');
    expect(cleanAudioOutputLabel('  Speakers   (Realtek)  ')).toBe('Speakers (Realtek)');
    expect(cleanAudioOutputLabel('')).toBe('');
  });
});
