/**
 * Визуальный эталон скрытой галереи компонентов (/#/ui-gallery, тестовая сборка).
 */
import { test, expect } from '@playwright/test';
import { openGallery } from './helpers';

test('screen: ui-gallery (full page)', async ({ page }) => {
  await openGallery(page);
  await expect(page).toHaveScreenshot('ui-gallery.png', { fullPage: true });
});
