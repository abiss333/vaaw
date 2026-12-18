// @vitest-environment jsdom
/**
 * Дымовой тест галереи компонентов: страница должна рендериться без исключений
 * и содержать все обязательные секции. Визуальное сравнение — отдельно, через npm run ui:shots.
 */
import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { UiGallery } from '../src/renderer/components/UiGallery';

const REQUIRED_SECTIONS = [
  'player-buttons',
  'miniplayer-button',
  'track-rows',
  'track-cards',
  'playlist-tiles',
  'genre-chips',
  'toggles',
  'inputs',
  'settings-cards',
  'menus',
  'tooltips',
  'player-bar',
  'big-player',
  'queue',
  'artworks',
  'errors',
  'empty-states',
];

describe('UiGallery (smoke)', () => {
  it('renders every gallery section without crashing', () => {
    const html = renderToString(createElement(UiGallery));
    for (const id of REQUIRED_SECTIONS) {
      expect(html).toContain(`data-gallery-section="${id}"`);
    }
    // Демонстрационный баннер обязан присутствовать — страница только для dev/demo
    expect(html).toContain('dev · demo');
  });
});
