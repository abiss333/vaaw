/**
 * Раздел «Внешний вид» (Настройки): каждый элемент управления реально меняет
 * приложение, состояние сохраняется в settings.ui и читается при загрузке.
 * Ключи UiCustomizationSettings не меняются — сохранённый ранее конфиг должен подхватываться.
 */
import { test, expect, type Page } from '@playwright/test';
import { FREEZE_CSS, goToScene, openDemoApp } from './helpers';

const GATE = '1920x1080'; // функциональные проверки — в одном разрешении; геометрия — во всех

const openAppearance = async (page: Page): Promise<void> => {
  await goToScene(page, 'settings');
  await page.getByRole('button', { name: 'Внешний вид', exact: true }).first().click();
  await page.waitForSelector('[data-segmented]', { timeout: 10_000 });
};

const readStoredUi = (page: Page) =>
  page.evaluate(() => {
    try {
      const raw = localStorage.getItem('driftune_browser_settings_v1');
      return raw ? (JSON.parse(raw).ui ?? null) : null;
    } catch {
      return null;
    }
  });

/** В полноэкранных настройках основного сайдбара нет — навигация рейлом слева. */
const railTo = async (page: Page, name: 'Моя волна' | 'Настройки' | 'Мои лайки'): Promise<void> => {
  await page.getByRole('button', { name, exact: true }).first().click();
  await page.waitForTimeout(700);
  await page.addStyleTag({ content: FREEZE_CSS });
};

const computed = (page: Page, selector: string, prop: string) =>
  page.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
});

test('акцент: кружок меняет --wc-accent и реальные строки треков', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await page.getByRole('button', { name: 'Кобальт' }).click();
  const accent = await page.evaluate(() => document.documentElement.style.getPropertyValue('--wc-accent'));
  expect(accent.toLowerCase()).toBe('#3b82f6');
  await railTo(page, 'Мои лайки');
  // Реальная кнопка CTA на экране лайков красится акцентом (inline effectiveAccent)
  const ctaBg = await page
    .getByRole('button', { name: 'Слушать все' })
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(ctaBg).toBe('rgb(59, 130, 246)');
  expect(await readStoredUi(page)).toMatchObject({ accentColor: '#3b82f6' });
});

test('тема фона: OLED Чёрный меняет реальный сайдбар', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await page.getByRole('radio', { name: 'OLED Чёрный' }).click();
  const base = await page.evaluate(() => document.documentElement.style.getPropertyValue('--bg-base'));
  expect(base).toBe('#000000');
  await railTo(page, 'Мои лайки');
  // Этап 1 («стекло»): сайдбар — полупрозрачная стеклянная панель поверх фона окна;
  // OLED-тема меняет именно фон (--bg-base выше), а стекло остаётся белым 5% с размытием.
  const sidebarBg = await computed(page, '.app-sidebar', 'background-color');
  expect(sidebarBg).toBe('rgba(255, 255, 255, 0.05)');
  expect(await computed(page, '.app-sidebar', 'backdrop-filter')).toContain('blur(16px)');
  expect(await readStoredUi(page)).toMatchObject({ themeMode: 'amoled' });
});

test('масштаб: «Крупный»/«Мелкий» меняют zoom корневого контейнера', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await page.getByRole('radio', { name: 'Крупный' }).click();
  expect(await computed(page, '[data-app-root]', 'zoom')).toBe('1.1');
  await page.getByRole('radio', { name: 'Мелкий' }).click();
  expect(await computed(page, '[data-app-root]', 'zoom')).toBe('0.92');
  expect(await readStoredUi(page)).toMatchObject({ fontScale: 'compact' });
});

test('плотность строк: «Компактная» меняет реальные строки', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await page.getByRole('radio', { name: 'Компактная' }).click();
  expect(await readStoredUi(page)).toMatchObject({ density: 'compact' });
  await railTo(page, 'Мои лайки');
  // В плотном режиме обложка в строке 36px (в обычном — 44px)
  await page.waitForSelector('.track-row-art', { timeout: 10_000 });
  const artSize = await computed(page, '.track-row-art', 'width');
  expect(artSize).toBe('36px');
});

test('обводка строк: «Яркая»/«Мягкая» меняет реальные строки', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await page.getByRole('radio', { name: 'Яркая' }).click();
  expect(await readStoredUi(page)).toMatchObject({ cardBorderLevel: 'bright' });
  await railTo(page, 'Мои лайки');
  await page.waitForSelector('.track-row-opt', { timeout: 10_000 });
  // Строки треков без рамки: рамка не рисуется ни в одном уровне обводки.
  expect(await computed(page, '.track-row-opt', 'border-top-width')).toBe('0px');
});

test('свечение от обложки: тумблер управляет свечением сцены', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  const bgCover = await computed(page, '[data-stage-glow]', 'background-image');
  expect(bgCover).toContain('900px 520px');
  await page.getByRole('switch', { name: 'Свечение от обложки' }).click();
  const bgAccent = await computed(page, '[data-stage-glow]', 'background-image');
  expect(bgAccent).toContain('900px 520px');
  expect(bgAccent, 'без свечения от обложки слой подкрашивается акцентом').not.toBe(bgCover);
  expect(await readStoredUi(page)).toMatchObject({ adaptiveGlow: false });
  await page.getByRole('switch', { name: 'Свечение от обложки' }).click();
  await expect.poll(async () => computed(page, '[data-stage-glow]', 'background-image')).toBe(bgCover);
});

test('матовое стекло: тумблер управляет размытием плеера и панелей', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  expect(await computed(page, '.app-playerbar', 'backdrop-filter')).toBe('blur(16px)');
  await page.getByRole('switch', { name: 'Матовое стекло' }).click();
  expect(await computed(page, '.app-playerbar', 'backdrop-filter')).toBe('none');
  expect(await readStoredUi(page)).toMatchObject({ glassBlur: false });
});

test('плавающая боковая панель: сайдбар открепляется и открывается кнопкой Driftune', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await expect(page.locator('.sidebar-floating-panel')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Плавающая боковая панель' }).click();
  expect(await readStoredUi(page)).toMatchObject({ floatingSidebar: true });
  // В полноэкранных настройках основного сайдбара нет — выходим рейлом
  await railTo(page, 'Моя волна');
  await expect(page.locator('.sidebar-floating-panel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Открыть медиатеку' }).click();
  await expect(page.locator('.sidebar-floating-panel')).toBeVisible();
  // Возвращаемся в настройки и выключаем тумблер
  await railTo(page, 'Настройки');
  await page.getByRole('button', { name: 'Внешний вид', exact: true }).first().click();
  await page.waitForSelector('[data-segmented]', { timeout: 10_000 });
  await page.getByRole('switch', { name: 'Плавающая боковая панель' }).click();
  expect(await readStoredUi(page)).toMatchObject({ floatingSidebar: false });
  await railTo(page, 'Моя волна');
  await expect(page.locator('.sidebar-floating-panel')).toHaveCount(0);
});

test('стиль волны: сегмент передаётся в реальный WaveformBar плеера', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await page.getByRole('radio', { name: 'Плотная' }).click();
  await expect(page.locator('.app-playerbar canvas[data-waveform-variant]')).toHaveAttribute('data-waveform-variant', 'classic');
  await page.getByRole('radio', { name: 'Линия' }).click();
  await expect(page.locator('.app-playerbar canvas[data-waveform-variant]')).toHaveAttribute('data-waveform-variant', 'minimal');
  expect(await readStoredUi(page)).toMatchObject({ waveformStyle: 'minimal' });
});

test('пресет «OLED Минимал» применяет всю связку сразу', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  await page.getByRole('button', { name: /OLED Минимал/ }).click();
  await expect(page.getByRole('radio', { name: 'OLED Чёрный' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Мелкий' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Компактная' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Мягкая' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Линия' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Свечение от обложки' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', { name: 'Матовое стекло' })).toHaveAttribute('aria-checked', 'false');
  expect(await computed(page, '.app-playerbar', 'backdrop-filter')).toBe('none');
  await expect(page.locator('.app-playerbar canvas[data-waveform-variant]')).toHaveAttribute('data-waveform-variant', 'minimal');
  expect(await readStoredUi(page)).toMatchObject({ themeMode: 'amoled', density: 'compact', fontScale: 'compact' });
});

test('сохранённое ранее оформление подхватывается при запуске', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  // Свежая «загрузка» с заранее сохранённым конфигом (ключ driftune_browser_settings_v1)
  await page.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem(
        'driftune_browser_settings_v1',
        JSON.stringify({
          onboardingCompleted: true,
          ui: {
            accentColor: '#3b82f6',
            adaptiveGlow: false,
            density: 'compact',
            cardBorderLevel: 'bright',
            floatingSidebar: false,
            lastProxyProfileId: 'singbox-vless',
            themeMode: 'midnight',
            waveformStyle: 'classic',
            glassBlur: false,
            fontScale: 'large',
          },
        }),
      );
    } catch {
      /* noop */
    }
  });
  await page.goto('/', { waitUntil: 'load', timeout: 45_000 });
  await page.waitForSelector('[data-nav="wave"]', { timeout: 30_000 });
  await goToScene(page, 'settings');
  await page.getByRole('button', { name: 'Внешний вид', exact: true }).first().click();
  await page.waitForSelector('[data-segmented]', { timeout: 10_000 });
  // Старые сохранённые значения нормализуются, но применяются как есть
  const accent = await page.evaluate(() => document.documentElement.style.getPropertyValue('--wc-accent'));
  expect(accent.toLowerCase()).toBe('#3b82f6');
  expect(await computed(page, '[data-app-root]', 'zoom')).toBe('1.1');
  expect(await computed(page, '.app-playerbar', 'backdrop-filter')).toBe('none');
  await expect(page.getByRole('radio', { name: 'Компактная' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radio', { name: 'Яркая' })).toHaveAttribute('aria-checked', 'true');
});

test('клавиатура: стрелки двигают сегмент, виден фокус; модальной студии больше нет', async ({ page }) => {
  test.skip(test.info().project.name !== GATE, 'функциональная проверка в одном разрешении');
  await openAppearance(page);
  const waveGroup = page.getByRole('radiogroup', { name: 'Стиль волны' });
  const first = waveGroup.getByRole('radio', { name: 'Зеркальная' });
  await first.focus();
  await page.keyboard.press('ArrowRight');
  const dense = waveGroup.getByRole('radio', { name: 'Плотная' });
  await expect(dense).toHaveAttribute('aria-checked', 'true');
  await expect(dense).toBeFocused();
  const outline = await dense.evaluate((el) => getComputedStyle(el).outlineWidth);
  expect(parseFloat(outline)).toBeGreaterThan(0);
  await page.keyboard.press('End');
  await expect(waveGroup.getByRole('radio', { name: 'Линия' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Home');
  await expect(first).toHaveAttribute('aria-checked', 'true');
  // Модальной «студии» больше нет (этап C): Esc в настройках ничего не закрывает,
  // раздел остаётся на месте, диалога «Студия кастомизации» не существует.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Стиль' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Студия кастомизации' })).toHaveCount(0);
});

test('геометрия: нет горизонтальной прокрутки; карточки и сегменты ровные', async ({ page }) => {
  await openAppearance(page);
  const scrollDelta = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(scrollDelta).toBeLessThanOrEqual(1);
  // Три карточки «Внешнего вида» — одна ширина и общие левый/правый края (колонка 60rem).
  const edges = await page.locator('[data-testid="settings-content"] section.glass').evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), width: r.width };
    }),
  );
  expect(edges.length).toBe(3);
  for (const box of edges) {
    expect(Math.abs(box.left - edges[0].left)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.right - edges[0].right)).toBeLessThanOrEqual(1);
  }
  // Все сегменты внутри группы одной ширины и высоты (общий Segmented).
  const segs = await page.locator('[role="radiogroup"]').evaluateAll((groups) =>
    groups.map((group) =>
      Array.from(group.querySelectorAll('button')).map((btn) => {
        const r = btn.getBoundingClientRect();
        return { w: r.width, h: r.height };
      }),
    ),
  );
  expect(segs.length).toBeGreaterThanOrEqual(5);
  for (const group of segs) {
    for (const btn of group) {
      expect(Math.abs(btn.w - group[0].w)).toBeLessThanOrEqual(1);
      expect(Math.abs(btn.h - group[0].h)).toBeLessThanOrEqual(1);
    }
  }
  // Карточки не шире колонки 60rem (960px + рамки) и не уже вёрстки
  expect(edges[0].width).toBeLessThanOrEqual(962);
  expect(edges[0].width).toBeGreaterThan(320);
});
