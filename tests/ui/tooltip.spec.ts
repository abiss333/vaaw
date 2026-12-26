/**
 * Регрессия: подсказки нижнего бара больше не наслаиваются друг на друга.
 * Сценарий из баг-репорта: мини-плеер-кнопка остаётся с видимой подсказкой (фокус),
 * пользователь наводит на кнопку очереди — раньше обе подсказки были видны одновременно
 * и перекрывали друг друга. Теперь жива не больше одной; новая открывается — старая закрывается.
 * Плюс: подсказка не выходит за правый край окна (clamp).
 *
 * Подсказки рендерятся порталом в body (блок F), поэтому сам span подсказки ищется не внутри
 * обёртки кнопки, а по связи aria-describedby → id подсказки (триггер её получает
 * при клонировании в компоненте Tooltip).
 */
import { test, expect, type Page } from '@playwright/test';
import { openDemoApp } from './helpers';

const MINI = 'button[aria-label="Режим мини-плеера"]';
const QUEUE = 'button[aria-label="Очередь воспроизведения"]';

/** Элемент подсказки конкретного триггера (по aria-describedby → id в портале). */
async function tooltipOf(page: Page, triggerSelector: string) {
  const tipId = await page.locator(triggerSelector).first().evaluate((el) => el.getAttribute('aria-describedby'));
  expect(tipId, 'у триггера есть aria-describedby с id подсказки').toBeTruthy();
  return page.locator(`[role="tooltip"][id="${tipId}"]`);
}

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
});

test('focus on mini-player + hover on queue: only one tooltip visible', async ({ page }) => {
  const mini = page.locator(MINI);
  const queue = page.locator(QUEUE).first();
  await expect(mini).toBeVisible();
  await expect(queue).toBeVisible();

  const miniTip = await tooltipOf(page, MINI);
  const queueTip = await tooltipOf(page, QUEUE);

  // Фокус с клавиатуры открывает подсказку мини-плеера
  await mini.focus();
  await expect(miniTip).toHaveCSS('opacity', '1');

  // Наведение на кнопку очереди открывает её подсказку и закрывает подсказку мини-плеера
  await queue.hover();
  await expect(queueTip).toHaveCSS('opacity', '1');
  await expect(miniTip).toHaveCSS('opacity', '0');
});

test('queue tooltip stays inside the window (no right-edge clipping)', async ({ page }) => {
  const queue = page.locator(QUEUE).first();
  await queue.hover();
  const queueTip = await tooltipOf(page, QUEUE);
  await expect(queueTip).toHaveCSS('opacity', '1');
  const box = await queueTip.boundingBox();
  const viewport = page.viewportSize();
  expect(box, 'подсказка имеет размеры').not.toBeNull();
  expect(viewport, 'у страницы есть вьюпорт').not.toBeNull();
  if (box && viewport) {
    expect(box.x, 'левый край подсказки не левее окна').toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, 'правый край подсказки не правее окна').toBeLessThanOrEqual(viewport.width);
  }
});

test('bottom-bar tooltip floats fully above the player divider', async ({ page }) => {
  const queue = page.locator(QUEUE).first();
  await queue.hover();
  const queueTip = await tooltipOf(page, QUEUE);
  await expect(queueTip).toHaveCSS('opacity', '1');
  const divider = page.locator('.app-playerbar');
  const dividerBox = await divider.boundingBox();
  const tipBox = await queueTip.boundingBox();
  expect(dividerBox, 'у плеера есть разделитель').not.toBeNull();
  expect(tipBox, 'подсказка имеет размеры').not.toBeNull();
  if (dividerBox && tipBox) {
    expect(
      tipBox.y + tipBox.height,
      'нижний край подсказки целиком выше линии-разделителя медиа-плеера'
    ).toBeLessThanOrEqual(dividerBox.y);
  }
});
