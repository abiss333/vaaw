/**
 * Рендер-смоук студии «Внешний вид» (vitest, node; без браузера):
 * renderToString не выполняет эффекты, но ловит ошибки времени рендера и
 * фиксирует состав секций/ролей в разметке. Полный UI-контракт — tests/ui/appearance.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { CustomizationModal } from '../src/renderer/components/CustomizationModal';
import { StudioPreview } from '../src/renderer/components/StudioPreview';
import { createDefaultUiCustomization, QUICK_THEME_BUNDLES, SURFACE_THEMES } from '../src/shared/customization';

describe('appearance studio smoke render', () => {
  const value = createDefaultUiCustomization();

  it('inline: одна карточка, все секции и тумблеры', () => {
    const html = renderToString(
      React.createElement(CustomizationModal, { inline: true, open: true, value, onChange: () => {}, onClose: () => {} }),
    );
    for (const needle of [
      'appearance-card',
      'appearance-controls',
      'appearance-preview-cell',
      'Готовые стили',
      'Тема фона',
      'Акцентный цвет',
      'Стиль волны',
      'Масштаб',
      'Плотность строк',
      'Обводка строк',
      'Свечение от обложки',
      'Матовое стекло',
      'Плавающая боковая панель',
      'Сбросить',
      'role="radiogroup"',
      'role="switch"',
    ]) {
      expect(html).toContain(needle);
    }
    for (const bundle of QUICK_THEME_BUNDLES) {
      expect(html).toContain(bundle.name);
    }
    for (const theme of SURFACE_THEMES) {
      expect(html).toContain(theme.name);
    }
    expect(html).not.toContain('Всплывающее меню');
    expect(html).not.toContain('Белая обводка строк');
  });

  it('side panel: dialog с aria-label и кнопкой закрытия', () => {
    const html = renderToString(
      React.createElement(CustomizationModal, { open: true, value, onChange: () => {}, onClose: () => {} }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('Студия кастомизации');
    expect(html).toContain('custom-side-panel');
    expect(html).toContain('is-side');
  });

  it('StudioPreview: мини-экран с панелью, строками и плеером', () => {
    const html = renderToString(React.createElement(StudioPreview, { value }));
    for (const needle of [
      'appearance-preview-window',
      'appearance-preview-titlebar',
      'appearance-preview-sidebar',
      'appearance-preview-row',
      'appearance-preview-player',
      'Мои лайки',
      'Midnight Drift',
      'role="img"',
    ]) {
      expect(html).toContain(needle);
    }
  });

  it('StudioPreview: компактная плотность показывает 5 строк', () => {
    const compact = { ...value, density: 'compact' as const };
    const html = renderToString(React.createElement(StudioPreview, { value: compact }));
    expect((html.match(/appearance-preview-row wc-row-border/g) ?? []).length).toBe(5);
  });
});
