/**
 * «Горячие клавиши» в Настройки → Воспроизведение (демо-режим):
 * список действий, запись сочетания, отклонение дубликатов, Esc, сброс к стандарту,
 * персистентность между перезагрузками страницы.
 */
import { test, expect } from '@playwright/test';
import { goToScene, openDemoApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
  await goToScene(page, 'settings');
  // Раздел «Воспроизведение» открыт по умолчанию
  await page.getByRole('button', { name: 'Воспроизведение', exact: true }).first().click();
});

test('блок «Горячие клавиши»: 4 действия со стандартными сочетаниями', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Горячие клавиши' })).toBeVisible();
  await expect(page.getByText('Пауза / Воспроизведение')).toBeVisible();
  await expect(page.getByText('Следующий трек')).toBeVisible();
  await expect(page.getByText('Предыдущий трек')).toBeVisible();
  await expect(page.getByText('Стоп')).toBeVisible();
  // Стандартные сочетания видны рядом с действиями
  await expect(page.getByLabel('Текущее сочетание: Ctrl + Alt + Space')).toBeVisible();
  await expect(page.getByLabel('Текущее сочетание: Ctrl + Alt + Right')).toBeVisible();
  await expect(page.getByLabel('Текущее сочетание: Ctrl + Alt + Left')).toBeVisible();
  await expect(page.getByLabel('Текущее сочетание: Ctrl + Alt + S')).toBeVisible();
});

test('запись нового сочетания: применяется и сохраняется в настройках', async ({ page }) => {
  await page.getByRole('button', { name: 'Изменить сочетание для «Следующий трек»' }).click();
  await expect(page.getByRole('group', { name: /Запись сочетания для действия «Следующий трек»/ })).toBeVisible();
  await page.keyboard.press('Control+Shift+ArrowRight');
  await expect(page.getByLabel('Текущее сочетание: Ctrl + Shift + Right')).toBeVisible();
  // Записали в настройки (демо-мост сохраняет в localStorage)
  const stored = await page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem('driftune_browser_settings_v1') ?? '{}') as Record<string, unknown>;
    } catch {
      return {};
    }
  });
  expect(stored.shortcutBindings).toMatchObject({ next: 'CommandOrControl+Shift+Right' });
});

test('дубликат отклоняется с сообщением; Esc отменяет запись', async ({ page }) => {
  await page.getByRole('button', { name: 'Изменить сочетание для «Стоп»' }).click();
  await page.keyboard.press('Control+Alt+Right'); // уже назначено «Следующий трек»
  await expect(page.getByRole('alert').filter({ hasText: 'уже назначено на «Следующий трек»' })).toBeVisible();
  await expect(page.getByRole('group', { name: /Запись сочетания для действия «Стоп»/ })).toBeVisible();
  // Esc выходит из режима записи, сочетание не меняется
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: /Запись сочетания/ })).toHaveCount(0);
  await expect(page.getByLabel('Текущее сочетание: Ctrl + Alt + S')).toBeVisible();
});

test('сброс к стандартному возвращает исходное сочетание', async ({ page }) => {
  const resetButton = page.getByRole('button', { name: /Сбросить сочетание для «Следующий трек»/ });
  await expect(resetButton).toBeDisabled(); // изначально стандарт — сбрасывать нечего
  await page.getByRole('button', { name: 'Изменить сочетание для «Следующий трек»' }).click();
  await page.keyboard.press('F9');
  await expect(page.getByLabel('Текущее сочетание: F9')).toBeVisible();
  await expect(resetButton).toBeEnabled();
  await resetButton.click();
  await expect(page.getByLabel('Текущее сочетание: Ctrl + Alt + Right')).toBeVisible();
  await expect(resetButton).toBeDisabled();
});
