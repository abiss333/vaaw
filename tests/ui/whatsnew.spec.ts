/**
 * «Что нового» (демо-режим): окно после обновления при первом запуске новой версии,
 * отсутствие окна при самом первом запуске, повторное открытие из «О приложении», axe.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { DEMO_INIT_SCRIPT, goToScene, openDemoApp } from './helpers';
import pkg from '../../package.json';

const APP_VERSION = pkg.version;
const LAST_SEEN_KEY = 'driftune-last-seen-version';

const openWithInit = async (page: Page, script: string) => {
  await page.addInitScript(DEMO_INIT_SCRIPT);
  if (script) await page.addInitScript(script);
  await page.goto('/', { waitUntil: 'load', timeout: 45_000 });
  await page.waitForSelector('[data-nav="wave"]', { timeout: 30_000 });
};

const seedLastSeen = (version: string) =>
  `try { localStorage.setItem(${JSON.stringify(LAST_SEEN_KEY)}, ${JSON.stringify(version)}); } catch (e) { /* ignore */ }`;

test('окно «Что нового» показывается один раз при первом запуске новой версии', async ({ page }) => {
  await openWithInit(page, seedLastSeen('0.0.1'));
  const dialog = page.getByRole('dialog', { name: 'Что нового' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole('heading', { name: /Что нового в Driftune/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Понятно' })).toBeVisible();
  // Esc закрывает
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // После закрытия хранится текущая версия — повторного показа нет
  const lastSeen = await page.evaluate(() => localStorage.getItem('driftune-last-seen-version'));
  expect(lastSeen).toBe(APP_VERSION);
});

test('кумулятивно показывает статьи всех непросмотренных версий, а не только текущей', async ({ page }) => {
  await openWithInit(page, seedLastSeen('0.0.1'));
  const dialog = page.getByRole('dialog', { name: 'Что нового' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText('Также в пропущенных версиях')).toBeVisible();
  // Текущая версия — вот статья 0.26.1 про пропущенный хотфикс, она должна быть в списке
  await expect(dialog.getByText('v0.26.1', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Тихое исправление переключения разделов')).toBeVisible();
});

test('закрытие по клику вне окна', async ({ page }) => {
  await openWithInit(page, seedLastSeen('0.0.1'));
  const dialog = page.getByRole('dialog', { name: 'Что нового' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  // Кликаем по затемнённой подложке (в угол, вне панели)
  await page.mouse.click(10, 10);
  await expect(dialog).toHaveCount(0);
});

test('при самом первом запуске после установки окно не показывается', async ({ page }) => {
  await openWithInit(page, ''); // ключа нет вовсе
  await expect(page.getByRole('dialog', { name: 'Что нового' })).toHaveCount(0);
});

test('та же версия — окно не показывается', async ({ page }) => {
  await openWithInit(page, seedLastSeen(APP_VERSION));
  await expect(page.getByRole('dialog', { name: 'Что нового' })).toHaveCount(0);
});

test('«Что нового» в «О приложении» повторно открывает заметки текущей версии', async ({ page }) => {
  await openDemoApp(page);
  await goToScene(page, 'settings');
  await page.getByRole('button', { name: 'О приложении', exact: true }).first().click();
  await page.getByRole('button', { name: 'Открыть', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Что нового' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole('heading', { name: /Что нового в Driftune/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Понятно' }).click();
  await expect(dialog).toHaveCount(0);
});

test('axe: окно «Что нового» без серьёзных/критичных нарушений', async ({ page }) => {
  test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
  await openWithInit(page, seedLastSeen('0.0.1'));
  const dialog = page.getByRole('dialog', { name: 'Что нового' });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations
    .filter((violation) => ['serious', 'critical'].includes(violation.impact ?? ''))
    .map((violation) => `${violation.id} (${violation.impact}): ${violation.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
    .join('\n');
  expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
});
