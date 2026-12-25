/**
 * Профиль блоками (демо-режим). Эталоны генерируются джобой visual-update на ubuntu-latest.
 * Открытие: сайдбар → волна → имя артиста в первой строке трека → профиль.
 */
import { test, expect } from '@playwright/test';
import { openDemoApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
});

test('profile: blocks layout, no horizontal overflow', async ({ page }) => {
  await page.click('[data-nav="wave"]');
  await page.waitForTimeout(700);
  // Кнопка артиста в первой строке трека (название там — не кнопка)
  // Первая кнопка в строке — название трека (открывает страницу трека) — артиста берём от противного
  const artist = page.locator('.track-row-info button:not([data-track-title])').first();
  await expect(artist).toBeVisible({ timeout: 15_000 });
  await artist.click();
  await expect(page.locator('.profile-surface')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(700);
  // Горизонтального скролла в колонке контента нет
  const overflow = await page.evaluate(() => {
    const main = document.querySelector('.app-content');
    if (main) return main.scrollWidth - main.clientWidth;
    return document.documentElement.scrollWidth - window.innerWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);
  // Шапка, ячейки статистики, блоки «О себе» / «Топ треки» / «Последние» и вкладки на месте
  await expect(page.locator('.profile-surface header').first()).toBeVisible();
  await expect(page.locator('.profile-surface button[aria-label^="Подписчики"]')).toBeVisible();
  await expect(page.getByText('Топ треки')).toBeVisible();
  await expect(page.getByText('Последние')).toBeVisible();
  await expect(page).toHaveScreenshot('profile.png');
});
