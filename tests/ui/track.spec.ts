/**
 * Страница трека: открытие по клику на название, снимок страницы, возврат по Escape.
 * Эталоны генерируются джобой visual-update на ubuntu-latest (см. checks.yml).
 */
import { test, expect } from '@playwright/test';
import { openDemoApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
});

test('track page: title click opens the page, Escape goes back', async ({ page }) => {
  // Открываем первую страницу «Моей волны» через сайдбар (данные детерминированы сидом)
  await page.click('[data-nav="wave"]');
  await page.waitForTimeout(700);
  const firstTitle = page.locator('[data-track-title]').first();
  await expect(firstTitle).toBeVisible({ timeout: 15_000 });
  await firstTitle.click();
  await expect(page.locator('[data-track-page]')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('track.png');
  // Escape — назад в волну
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-track-page]')).toHaveCount(0);
});
