/**
 * Регрессионные тесты на известные визуальные баги Driftune.
 * Проверяют не пиксели, а геометрию и дерево предков (overflow/z-index/transform/filter/backdrop-filter/isolation)
 * плюс elementFromPoint — «не обрезается, не перекрывается, не вылезает за окно, появляется рядом со своей кнопкой».
 */
import { test, expect } from '@playwright/test';
import { assertInsideClipAncestors, auditStackingChain, openDemoApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
});

const MINI_PLAYER = 'button[aria-label="Режим мини-плеера"]';

test('bugfix: «Режим мини-плеера» — рамка/свечение не обрезаются предком и не перекрываются', async ({ page }) => {
  const button = page.locator(MINI_PLAYER);
  await expect(button).toBeVisible();
  await button.focus();
  // Ни один предок с overflow != visible/clip и не clip-path не отрезает расширенный контур (фокус-рамка +3px + запас)
  await assertInsideClipAncestors(page, MINI_PLAYER, 6);
  // elementFromPoint на самом элементе и на внешнем крае рамки — не чужой интерактивный элемент
  const obstructed = await page.evaluate((sel) => {
    const el = document.querySelector(sel) as HTMLElement;
    const r = el.getBoundingClientRect();
    const interactive = (n: Element | null) => !!n?.closest('button,a,input,select,textarea,[role="button"]');
    const points: Array<[number, number]> = [
      [r.left + r.width / 2, r.top + r.height / 2], // центр
      [r.left - 4, r.top + r.height / 2],           // внешний край рамки слева
      [r.right + 4, r.top + r.height / 2],          // внешний край рамки справа
      [r.left + r.width / 2, r.top - 4],            // внешний край рамки сверху
      [r.left + r.width / 2, r.bottom + 4],         // внешний край рамки снизу
    ];
    return points.map(([x, y]) => {
      const hit = document.elementFromPoint(x, y) as HTMLElement | null;
      const covered =
        !!hit &&
        hit !== el &&
        !el.contains(hit) &&
        !hit.contains(el) &&
        interactive(hit) &&
        !el.parentElement?.contains(hit);
      return { x: Math.round(x), y: Math.round(y), covered, hit: hit ? `${hit.tagName}.${(hit.className || '').toString().slice(0, 80)}` : 'null' };
    });
  }, MINI_PLAYER);
  expect(obstructed.filter((p) => p.covered), JSON.stringify(obstructed, null, 2)).toEqual([]);
  // Диагностика в отчёт: цепочка предков с overflow/z-index/transform/filter/backdrop-filter/isolation
  const chain = await auditStackingChain(page, MINI_PLAYER);
  console.log('chain[miniplayer]:', JSON.stringify(chain));
});

test('bugfix: плитки плейлистов — рамка/фокус не обрезаются скролл-контейнером сайдбара', async ({ page }) => {
  const tiles = page.locator('button[data-tile-index]');
  const count = await tiles.count();
  expect(count, 'демо-данные должны содержать плитки плейлистов').toBeGreaterThan(0);
  const indices = Array.from(new Set([0, Math.floor(count / 2), count - 1]));
  for (const index of indices) {
    const selector = `button[data-tile-index="${index}"]`;
    const tile = page.locator(selector);
    await expect(tile).toBeVisible();
    await tile.focus();
    await assertInsideClipAncestors(page, selector, 6);
    const chain = await auditStackingChain(page, selector);
    console.log(`chain[tile-${index}]:`, JSON.stringify(chain));
  }
});

test('bugfix: всплывающие меню плеера не выходят за край окна', async ({ page }) => {
  const timerButton = page.getByRole('button', { name: 'Таймер сна' });
  await expect(timerButton).toBeVisible();
  await timerButton.click();
  // Меню таймера — fixed-блок с заголовком «Таймер сна»
  const sleepMenu = page.locator('div.fixed.z-50', { hasText: 'Через 15 мин' });
  await expect(sleepMenu).toBeVisible();
  const box = await sleepMenu.boundingBox();
  expect(box, 'меню должно иметь размеры').not.toBeNull();
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  expect(box!.x, 'меню обрезано слева/перекрыто справа').toBeGreaterThanOrEqual(0);
  expect(box!.y, 'меню выше окна').toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, 'меню вылезает за правый край окна').toBeLessThanOrEqual(viewport!.width);
  expect(box!.y + box!.height, 'меню вылезает за нижний край окна').toBeLessThanOrEqual(viewport!.height);

  // Esc закрывает меню таймера сна (фон-бэкдроп больше не перекрывает экран)
  await page.keyboard.press('Escape');
  await expect(sleepMenu).toBeHidden();
  // Меню действий с треком: кнопка «Действия» на первой строке списка (тот же обработчик, что и ПКМ по строке)
  const openMenuButton = page.locator('button[aria-label^="Действия:"]').first();
  await expect(openMenuButton).toBeVisible();
  await openMenuButton.click();
  const actionMenu = page.getByRole('group', { name: /Действия:/ });
  // Диагностика CI: если меню не смонтировалось, вывести состояние DOM в сообщение об ошибке
  await page.screenshot({ path: 'test-results/context-menu-diag.png', fullPage: true });
  const menuCount = await actionMenu.count();
  if (menuCount === 0) {
    const diag = await page.evaluate(() => {
      const groups = Array.from(document.querySelectorAll('[role="group"]')).map((el) => {
        const h = el as HTMLElement;
        const cs = getComputedStyle(h);
        const r = h.getBoundingClientRect();
        return {
          label: el.getAttribute('aria-label'),
          display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
          position: cs.position, zIndex: cs.zIndex,
          rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`,
          offsetParent: h.offsetParent?.tagName ?? 'null',
        };
      });
      const buttons = Array.from(document.querySelectorAll('button[aria-label^="Действия:"]')).slice(0, 6).map((b) => {
        const h = b as HTMLElement;
        const r = h.getBoundingClientRect();
        return { label: h.getAttribute('aria-label'), rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`, disabled: (b as HTMLButtonElement).disabled };
      });
      return { groups, buttons, innerWidth: window.innerWidth, innerHeight: window.innerHeight, scrollY: window.scrollY };
    });
    // Не падаем здесь — пусть toBeVisible() запротоколирует, что именно не нашлось; JSON диагностики выгружаем в ошибку ниже.
    console.log('CONTEXT-MENU-DIAG', JSON.stringify(diag));
  }
  await expect(actionMenu).toBeVisible();
  const menuBox = await actionMenu.boundingBox();
  expect(menuBox).not.toBeNull();
  expect(menuBox!.x).toBeGreaterThanOrEqual(0);
  expect(menuBox!.y).toBeGreaterThanOrEqual(0);
  expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(viewport!.width);
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(viewport!.height);
  // Esc закрывает меню
  await page.keyboard.press('Escape');
  await expect(actionMenu).toBeHidden();
});

test('bugfix: подсказка появляется рядом со своей кнопкой (Режим мини-плеера)', async ({ page }) => {
  const button = page.locator(MINI_PLAYER);
  await button.focus();
  const tooltip = page.getByRole('tooltip', { name: 'Режим мини-плеера' });
  await expect(tooltip).toBeVisible();
  const [buttonBox, tooltipBox] = await Promise.all([button.boundingBox(), tooltip.boundingBox()]);
  expect(buttonBox).not.toBeNull();
  expect(tooltipBox).not.toBeNull();
  // Подсказка прижата к правому краю своей кнопки (align=end — чтобы не вылезти за окно у правого края)
  expect(Math.abs((tooltipBox!.x + tooltipBox!.width) - (buttonBox!.x + buttonBox!.width))).toBeLessThanOrEqual(2);
  // Подсказка над кнопкой и в пределах 12px от неё
  expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(buttonBox!.y + 1);
  expect(buttonBox!.y - (tooltipBox!.y + tooltipBox!.height)).toBeLessThanOrEqual(12);
  // Подсказка целиком внутри окна
  const viewport = page.viewportSize();
  expect(tooltipBox!.x).toBeGreaterThanOrEqual(0);
  expect(tooltipBox!.x + tooltipBox!.width).toBeLessThanOrEqual(viewport!.width);
  expect(tooltipBox!.y).toBeGreaterThanOrEqual(0);
});
