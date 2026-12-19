/**
 * «Продолжить с того места» (демо-режим): очередь/позиция сохраняются,
 * после перезагрузки плеер открыт на паузе на сохранённой позиции,
 * без автозапуска; повреждённое состояние игнорируется; настройку можно отключить.
 */
import { test, expect, type Page } from '@playwright/test';
import { DEMO_INIT_SCRIPT } from './helpers';

const PLAYER_STATE_KEY = 'driftune-player-state-v1';
const SETTINGS_KEY = 'driftune_browser_settings_v1';

const playerStateJson = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    version: 1,
    savedAt: Date.now(),
    index: 0,
    positionMs: 42_000,
    repeat: 'off',
    shuffle: false,
    queue: [
      {
        id: 1001,
        title: 'Night Drive Through Sadovoe (Midnight Flip)',
        artwork_url: null,
        duration: 194_000,
        permalink_url: 'https://soundcloud.com',
        urn: 'soundcloud:tracks:1001',
        user: { id: 501, username: 'Kaito & Northside' },
      },
    ],
    ...overrides,
  });

const setItemScript = (key: string, value: string) =>
  `try { localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)}); } catch (e) { /* ignore */ }`;

const openWithInit = async (page: Page, script: string) => {
  await page.addInitScript(DEMO_INIT_SCRIPT);
  await page.addInitScript(script);
  await page.goto('/', { waitUntil: 'load', timeout: 45_000 });
  await page.waitForSelector('[data-nav="wave"]', { timeout: 30_000 });
};

test('восстановление очереди: плеер на паузе на сохранённой позиции, без автозапуска', async ({ page }) => {
  await openWithInit(page, setItemScript(PLAYER_STATE_KEY, playerStateJson()));
  // Трек виден в нижнем плеере
  await expect(page.getByText('Night Drive Through Sadovoe (Midnight Flip)').first()).toBeVisible();
  // Кнопка в состоянии «Воспроизвести» (не играет) — автозапуска не было
  await expect(page.getByRole('button', { name: 'Воспроизвести', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Пауза', exact: true })).toHaveCount(0);
});

test('«Воспроизвести» продолжает с сохранённой позиции и запускает поток', async ({ page }) => {
  await openWithInit(page, setItemScript(PLAYER_STATE_KEY, playerStateJson()));
  await page.getByRole('button', { name: 'Воспроизвести', exact: true }).click();
  // Демо-движок загрузил поток и играет
  await expect(page.getByRole('button', { name: 'Пауза', exact: true })).toBeVisible({ timeout: 15_000 });
});

test('повреждённое сохранённое состояние игнорируется без падения', async ({ page }) => {
  await openWithInit(page, setItemScript(PLAYER_STATE_KEY, '{не json'));
  // Плеер пуст: показывается заглушка «Включить мою волну», приложение не падает
  await expect(page.getByText('Включить мою волну')).toBeVisible();
});

test('выключенная настройка «Запоминать очередь и позицию»: сохранённое состояние не восстанавливается', async ({ page }) => {
  await openWithInit(
    page,
    [
      setItemScript(PLAYER_STATE_KEY, playerStateJson()),
      setItemScript(SETTINGS_KEY, JSON.stringify({ onboardingCompleted: true, rememberPlayerState: false })),
    ].join('\n'),
  );
  await expect(page.getByText('Включить мою волну')).toBeVisible();
  await expect(page.getByText('Night Drive Through Sadovoe (Midnight Flip)')).toHaveCount(0);
});

test('полный цикл: воспроизведение → перезагрузка → состояние восстановлено на паузе', async ({ page }) => {
  // Демо-инициализация, которая чистит хранилище только при ПЕРВОМ открытии вкладки.
  // Иначе обычная DEMO_INIT_SCRIPT стёрла бы состояние плеера при перезагрузке (она чистит localStorage).
  const guardedInit = `
    try {
      if (!sessionStorage.getItem('demo-init-done')) {
        localStorage.clear();
        sessionStorage.setItem('demo-init-done', '1');
        localStorage.setItem('driftune_browser_settings_v1', JSON.stringify({ onboardingCompleted: true }));
      }
    } catch (e) { /* ignore */ }
  `;
  await page.addInitScript(guardedInit);
  await page.goto('/', { waitUntil: 'load', timeout: 45_000 });
  await page.waitForSelector('[data-nav="wave"]', { timeout: 30_000 });
  // Запускаем волну и ждём, что плеер начнёт играть
  await page.getByRole('button', { name: 'Слушать волну' }).first().click();
  await expect(page.getByRole('button', { name: 'Пауза', exact: true })).toBeVisible({ timeout: 15_000 });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-nav="wave"]', { timeout: 30_000 });
  const saved = await page.evaluate(() => {
    try {
      const raw = localStorage.getItem('driftune-player-state-v1');
      return raw ? (JSON.parse(raw) as { queue?: unknown[] }) : null;
    } catch {
      return null;
    }
  });
  expect(saved?.queue?.length ?? 0).toBeGreaterThan(0);
  // Автозапуска не было: плеер на паузе с кнопкой «Воспроизвести»
  await expect(page.getByRole('button', { name: 'Воспроизвести', exact: true })).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Пауза', exact: true })).toHaveCount(0);
});
