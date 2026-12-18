/**
 * Визуальный эталон скрытой галереи компонентов (/#/ui-gallery, тестовая сборка).
 */
import { test, expect } from '@playwright/test';
import { openGallery } from './helpers';

test('screen: ui-gallery (full page)', async ({ page }) => {
  await openGallery(page);
  await expect(page).toHaveScreenshot('ui-gallery.png', { fullPage: true });
});

/**
 * Мелкие компоненты галереи: отдельные locator-снимки с жёстким допуском 0.2%
 * (вместо 2% у полноэкранных снимков). Ловят «плавающую точку вместо иконки»
 * и подобные деградации на уровне отдельных компонентов.
 */
const STRICT = { maxDiffPixelRatio: 0.002 } as const;

const STRICT_SECTIONS = [
  { id: 'track-rows', name: 'gallery-track-rows.png' },
  { id: 'player-buttons', name: 'gallery-player-buttons.png' },
  { id: 'playlist-tiles', name: 'gallery-playlist-tiles.png' },
  { id: 'genre-chips', name: 'gallery-genre-chips.png' },
] as const;

for (const section of STRICT_SECTIONS) {
  test(`галерея: «${section.id}» 0.2% допуск`, async ({ page }) => {
    await openGallery(page);
    const locator = page.locator(`[data-gallery-section="${section.id}"]`);
    await expect(locator).toHaveScreenshot(section.name, STRICT);
  });
}
