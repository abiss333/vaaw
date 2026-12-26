/**
 * Рендер-смоук раздела «Внешний вид» (этап C): AppearanceSection вместо бывшей
 * модальной «Студии» — три карточки одной колонки, без превью и модалки
 * (vitest, node; без браузера). Полный UI-контракт — tests/ui/appearance.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { AppearanceSection } from '../src/renderer/components/AppearanceSection';
import { createDefaultUiCustomization, QUICK_THEME_BUNDLES, SURFACE_THEMES } from '../src/shared/customization';

describe('appearance section smoke render (stage C)', () => {
  const value = createDefaultUiCustomization();

  const html = () =>
    renderToString(
      React.createElement(AppearanceSection, {
        value,
        onChange: () => {},
        language: undefined,
        onLanguageChange: () => {},
      }),
    );

  it('три карточки: все секции, сегменты, тумблеры, язык-выпадашка', () => {
    const out = html();
    for (const needle of [
      'Стиль',
      'Интерфейс',
      'Волна',
      'Готовые стили',
      'Акцентный цвет',
      'Тема фона',
      'Масштаб',
      'Плотность строк',
      'Обводка строк',
      'Язык',
      'Плавающая боковая панель',
      'Матовое стекло',
      'Свечение от обложки',
      'Стиль волны',
      'role="radiogroup"',
      'role="switch"',
      'aria-haspopup="listbox"',
    ]) {
      expect(out).toContain(needle);
    }
    for (const bundle of QUICK_THEME_BUNDLES) {
      expect(out).toContain(bundle.name);
    }
    for (const theme of SURFACE_THEMES) {
      expect(out).toContain(theme.name);
    }
    // Подписи-подсказки и тексты бывшей студии удалены (п.9 этапа C).
    expect(out).not.toContain('Все параметры меняют реальный интерфейс');
    expect(out).not.toContain('Студия кастомизации');
    expect(out).not.toContain('Подсветка сцены под трек');
    expect(out).not.toContain('Размытие панелей и подложек');
    // Превью-студии больше нет.
    expect(out).not.toContain('Midnight Drift');
    expect(out).not.toContain('appearance-preview');
  });

  it('кастомный акцентный HEX показан рядом с кнопкой «свой цвет»', () => {
    const custom = { ...value, accentColor: '#123abc' };
    const out = renderToString(
      React.createElement(AppearanceSection, {
        value: custom,
        onChange: () => {},
        language: undefined,
        onLanguageChange: () => {},
      }),
    );
    expect(out).toContain('#123ABC');
  });
});
