/**
 * Общее правило: иконки внутри кнопок нигде не схлопываются до точки.
 * Прогоняется на всех экранах демо-оболочки и в галерее компонентов.
 * Геометрия (getBoundingClientRect), а не пиксели — ловит flex-shrink иконок.
 */
import { test } from '@playwright/test';
import { goToScene, openDemoApp, openGallery, assertNoCollapsedIcons } from './helpers';

test.beforeEach(async () => {
  test.skip(test.info().project.name.includes('@1.5x'), 'DSF не влияет на геометрию — достаточно DSF 1');
});

const SCENES = ['wave', 'feed', 'likes', 'history', 'settings'] as const;

for (const scene of SCENES) {
  test(`иконки ≥10px: экран «${scene}»`, async ({ page }) => {
    await openDemoApp(page);
    await goToScene(page, scene);
    await assertNoCollapsedIcons(page, 'body', 10);
  });
}

test('иконки ≥10px: галерея компонентов (все секции)', async ({ page }) => {
  await openGallery(page);
  await assertNoCollapsedIcons(page, 'body', 10);
});

// раскрытые «плавающие» поверхности, которые тоже должны проходить правило
test('иконки ≥10px: большой плеер', async ({ page }) => {
  await openDemoApp(page);
  // Пустой плеер не показывает кнопку разворота — запускаем волну, чтобы плеер наполнился
  await page.getByRole('button', { name: 'Слушать волну' }).first().click();
  const expand = page.getByRole('button', { name: 'Развернуть экран воспроизведения' }).first();
  await expand.waitFor({ state: 'visible', timeout: 10_000 });
  await expand.click();
  await assertNoCollapsedIcons(page, 'body', 10);
});

test('иконки ≥10px: очередь воспроизведения', async ({ page }) => {
  await openDemoApp(page);
  await page.getByRole('button', { name: 'Очередь воспроизведения' }).click();
  await assertNoCollapsedIcons(page, 'body', 10);
});

test('иконки ≥10px: модалка «Настроить волну»', async ({ page }) => {
  await openDemoApp(page);
  await page.getByRole('button', { name: 'Настроить' }).click();
  await page.getByRole('heading', { name: 'Настроить волну' }).waitFor();
  await assertNoCollapsedIcons(page, 'body', 10);
});

// Все разделы настроек по одному
const SETTINGS_SECTIONS = ['Аккаунт', 'Воспроизведение', 'Внешний вид', 'Сеть и прокси', 'О приложении'] as const;
for (const label of SETTINGS_SECTIONS) {
  test(`иконки ≥10px: настройки — «${label}»`, async ({ page }) => {
    await openDemoApp(page);
    await goToScene(page, 'settings');
    await page.getByRole('button', { name: label, exact: true }).first().click();
    await assertNoCollapsedIcons(page, 'body', 10);
  });
}
