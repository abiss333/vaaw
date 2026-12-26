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
  // Собираем ошибки страницы — если клик уронит React, это попадёт в диагностику
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`); });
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
  // Меню действий с треком: CSS-локатор (без role-движка) — меню монтируется порталом в body
  const actionMenu = page.locator('div[role="group"][aria-label^="Действия:"]');
  const openMenuButton = page.locator('button[aria-label^="Действия:"]').first();
  await expect(openMenuButton).toBeVisible();
  const buttonInfo = await openMenuButton.evaluate((el) => {
    const h = el as HTMLElement;
    const r = h.getBoundingClientRect();
    const row = h.closest('[role="button"]') as HTMLElement | null;
    return { label: h.getAttribute('aria-label'), rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`, rowRect: row ? JSON.stringify(row.getBoundingClientRect()) : 'no-row', outerHTML: h.outerHTML.slice(0, 300) };
  });
  await openMenuButton.click();
  // Ждём монтирования портала; если за 5 секунд его нет — бросаем с полной диагностикой (попадёт в аннотации CI)
  const mounted = await actionMenu.first().waitFor({ state: 'attached', timeout: 5_000 }).then(() => true, () => false);
  if (mounted) {
    // Таймлайн: сколько времени меню прожило (аннотация покажет в случае провала toBeVisible)
    const timeline: string[] = [];
    for (const wait of [0, 250, 250, 500, 1000]) {
      if (wait) await page.waitForTimeout(wait);
      timeline.push(`t+${timeline.reduce((acc, _, i) => acc + [0, 250, 250, 500, 1000][i], 0)}ms:${await actionMenu.count()}`);
    }
    console.log('TIMELINE', timeline.join(' '));
  }
  if (!mounted) {
    const diag = await page.evaluate(() => {
      const fixed = Array.from(document.querySelectorAll('div.fixed')).map((el) => {
        const h = el as HTMLElement;
        const cs = getComputedStyle(h);
        const r = h.getBoundingClientRect();
        return { cls: (h.className || '').toString().slice(0, 90), role: h.getAttribute('role'), label: h.getAttribute('aria-label'), display: cs.display, visibility: cs.visibility, opacity: cs.opacity, transform: cs.transform === 'none' ? 'none' : cs.transform.slice(0, 40), zIndex: cs.zIndex, rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}` };
      });
      return { fixed, bodyChildren: Array.from(document.body.children).map((el) => el.tagName + '.' + (el.className || '').toString().slice(0, 40)), activeElement: document.activeElement?.tagName + ':' + (document.activeElement as HTMLElement).getAttribute('aria-label') };
    });
    throw new Error(`меню действий не смонтировалось после клика. button=${JSON.stringify(buttonInfo)} pageErrors=${JSON.stringify(pageErrors)} diag=${JSON.stringify(diag)}`);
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

test('bugfix: подсказка мини-плеера целиком выше разделителя и прижата к своей кнопке', async ({ page }) => {
  const button = page.locator(MINI_PLAYER);
  await button.focus();
  const tooltip = page.getByRole('tooltip', { name: 'Режим мини-плеера' });
  await expect(tooltip).toBeVisible();
  const [buttonBox, tooltipBox, dividerBox] = await Promise.all([button.boundingBox(), tooltip.boundingBox(), page.locator('.app-playerbar').boundingBox()]);
  expect(buttonBox).not.toBeNull();
  expect(tooltipBox).not.toBeNull();
  expect(dividerBox).not.toBeNull();
  // Подсказка прижата к правому краю своей кнопки (align=end — чтобы не вылезти за окно у правого края)
  expect(Math.abs((tooltipBox!.x + tooltipBox!.width) - (buttonBox!.x + buttonBox!.width))).toBeLessThanOrEqual(2);
  // Подсказка ЦЕЛИКОМ выше линии-разделителя медиа-плеера (не «вполовину внутри» бара и не под линией)
  expect(tooltipBox!.y + tooltipBox!.height).toBeLessThanOrEqual(dividerBox!.y + 1);
  // Подсказка целиком внутри окна
  const viewport = page.viewportSize();
  expect(tooltipBox!.x).toBeGreaterThanOrEqual(0);
  expect(tooltipBox!.x + tooltipBox!.width).toBeLessThanOrEqual(viewport!.width);
  expect(tooltipBox!.y).toBeGreaterThanOrEqual(0);
});

/**
 * Геометрический регрессионный тест на длинные счётчики в строках треков (баг «иконки сжимаются до точки»).
 * Проверяет НЕ пиксели, а реальные размеры (getBoundingClientRect) и переполнение текста — ловит
 * именно flex-shrink иконок, которое визуальный допуск 2% пропускал.
 * Ожидает значения из демо-данных (999.9K / 1.2M / 99.9K) — худший случай.
 */
test('регрессия: иконки heart/repost/play ≥14px, счётчики не обрезаны, кнопки в своих контейнерах', async ({ page }) => {
  // Раскладка одинакова на обоих DSF — прогоняем только DSF 1, чтобы не дублировать CI-время
  test.skip(test.info().project.name.includes('@1.5x'), 'DSF не влияет на раскладку — достаточно DSF 1');
  const rows = page.locator('.track-row-opt');
  const rowCount = await rows.count();
  expect(rowCount, 'демо-данные должны рендерить строки треков').toBeGreaterThan(0);

  const collectViolations = () =>
    rows.evaluateAll((rowEls) => {
      const issues: string[] = [];
      const BUTTONS: Array<{ name: string; selector: string; container: 'actions' | 'art' }> = [
        { name: 'heart', selector: 'button[data-track-like]', container: 'actions' },
        { name: 'repost', selector: 'button[aria-label^="Сделать репост"], button[aria-label^="Убрать репост"]', container: 'actions' },
        { name: 'play', selector: 'button[aria-label^="Слушать:"], button[aria-label^="Пауза:"]', container: 'art' },
      ];
      rowEls.forEach((row, index) => {
        const rowRect = (row as HTMLElement).getBoundingClientRect();
        for (const { name, selector, container } of BUTTONS) {
          const btn = row.querySelector(selector) as HTMLElement | null;
          if (!btn) {
            issues.push(`row ${index}: ${name} — кнопка не найдена`);
            continue;
          }
          const br = btn.getBoundingClientRect();
          const svg = btn.querySelector('svg');
          if (!svg) {
            issues.push(`row ${index}: ${name} — svg не найден в кнопке`);
          } else {
            const sr = svg.getBoundingClientRect();
            if (sr.width < 14 || sr.height < 14) {
              issues.push(`row ${index}: ${name} — svg ${sr.width.toFixed(1)}x${sr.height.toFixed(1)} px < 14px (кнопка ${br.width.toFixed(1)}x${br.height.toFixed(1)} px)`);
            }
          }
          // Счётчик не обрезан: scrollWidth не больше clientWidth (+1px допуск на сабпиксель)
          const counter = btn.querySelector('.sm\\:inline') as HTMLElement | null;
          if (counter && counter.scrollWidth > counter.clientWidth + 1) {
            issues.push(`row ${index}: ${name} — счётчик обрезан (scrollWidth ${counter.scrollWidth} > clientWidth ${counter.clientWidth})`);
          }
          // Кнопка не выходит за свой контейнер (.track-row-actions или обложка .track-row-art)
          const c = (container === 'art' ? row.querySelector('.track-row-art') : row.querySelector('.track-row-actions')) as HTMLElement | null;
          if (c) {
            const cr = c.getBoundingClientRect();
            if (br.right > cr.right + 1 || br.left < cr.left - 1) {
              issues.push(`row ${index}: ${name} — кнопка [${br.left.toFixed(1)}..${br.right.toFixed(1)}] вне контейнера [${cr.left.toFixed(1)}..${cr.right.toFixed(1)}]`);
            }
          }
          // И сам контейнер действий не вылезает за строку
          if (container === 'actions' && br.right > rowRect.right + 1) {
            issues.push(`row ${index}: ${name} — кнопка вылезает за правый край строки (${br.right.toFixed(1)} > ${rowRect.right.toFixed(1)})`);
          }
        }
      });
      return issues;
    });

  const initial = await collectViolations();
  expect(initial, `иконки сжаты/обрезаны/вылезают (исходное состояние строк):\n${initial.join('\n')}`).toEqual([]);

  // Переключаем все строки (лайкнут↔не лайкнут, репост↔не репост): у части строк фон/акцент
  // становится шире/уже — проверяем геометрию в обоих состояниях, затем возвращаем как было.
  const likes = rows.locator('button[data-track-like]');
  // Набор кнопок репоста — объединённый селектор (заголовок кнопки меняется при клике),
  // индексы не «плывут» в процессе переключения
  const reposts = rows.locator('button[title="Сделать репост"], button[title="Убрать репост"]');
  const likeCount = await likes.count();
  for (let i = 0; i < likeCount; i++) await likes.nth(i).click();
  const repostCount = await reposts.count();
  for (let i = 0; i < repostCount; i++) await reposts.nth(i).click();
  const active = await collectViolations();
  expect(active, `иконки сжаты/обрезаны/вылезают (состояние «лайкнут/репостнут»):\n${active.join('\n')}`).toEqual([]);
  // Возвращаем исходное состояние
  for (let i = 0; i < likeCount; i++) await rows.locator('button[data-track-like]').nth(i).click();
  for (let i = 0; i < repostCount; i++) await rows.locator('button[title="Сделать репост"], button[title="Убрать репост"]').nth(i).click();
});

/** Блок F: общий viewport-anchor механизм — popover целиком внутри окна у любого края. */
async function expectBoxInsideViewport(
  page: import('@playwright/test').Page,
  box: { x: number; y: number; width: number; height: number } | null,
  label: string
) {
  expect(box, `${label}: у элемента нет размеров`).not.toBeNull();
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  expect(box!.x, `${label}: вылезает за левый край окна`).toBeGreaterThanOrEqual(0);
  expect(box!.y, `${label}: вылезает за верхний край окна`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${label}: вылезает за правый край окна`).toBeLessThanOrEqual(viewport!.width);
  expect(box!.y + box!.height, `${label}: вылезает за нижний край окна`).toBeLessThanOrEqual(viewport!.height);
}

test('bugfix(F): подсказка у логотипа вверху окна переворачивается вниз и целиком в окне', async ({ page }) => {
  const logo = page.getByRole('button', { name: /Driftune|медиатек/i }).first();
  await expect(logo).toBeVisible();
  await logo.focus();
  const tooltip = page.getByRole('tooltip').first();
  await expect(tooltip).toBeVisible();
  const [logoBox, tipBox] = await Promise.all([logo.boundingBox(), tooltip.boundingBox()]);
  await expectBoxInsideViewport(page, tipBox, 'подсказка логотипа');
  // Кнопка у самой верхней кромки окна: подсказке сверху места нет — она обязана быть ПОД кнопкой
  expect(tipBox!.y, 'подсказка у логотипа должна перевернуться под кнопку, а не обрезаться верхом окна').toBeGreaterThanOrEqual(logoBox!.y);
});

test('bugfix(F): подсказки правого края шапки (кнопки окна) целиком в окне', async ({ page }) => {
  for (const name of ['Свернуть', 'Развернуть', 'Закрыть']) {
    const button = page.getByRole('button', { name });
    await expect(button).toBeVisible();
    await button.focus();
    const tooltip = page.getByRole('tooltip', { name }).first();
    await expect(tooltip).toBeVisible();
    await expectBoxInsideViewport(page, await tooltip.boundingBox(), `подсказка «${name}»`);
  }
});

test('bugfix(F): меню профиля у правого края целиком внутри окна', async ({ page }) => {
  const profileButton = page.getByRole('button', { name: /Демо-режим|Войти|Пользователь/i }).first();
  await expect(profileButton).toBeVisible();
  await profileButton.click({ button: 'right' });
  const signOut = page.getByRole('button', { name: 'Выйти из аккаунта' });
  await expect(signOut).toBeVisible();
  const menuBox = await signOut.locator('..').boundingBox();
  await expectBoxInsideViewport(page, menuBox, 'меню профиля');
  await page.keyboard.press('Escape');
});

test('bugfix(F): панель уведомлений у правого края целиком внутри окна', async ({ page }) => {
  const bell = page.getByRole('button', { name: /Уведомления/ }).first();
  await expect(bell).toBeVisible();
  await bell.click();
  const panel = page.locator('div.fixed.z-50', { hasText: 'Уведомления' }).first();
  await expect(panel).toBeVisible();
  await expectBoxInsideViewport(page, await panel.boundingBox(), 'панель уведомлений');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});
