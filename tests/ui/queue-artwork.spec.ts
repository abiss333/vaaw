/**
 * Регрессия: обложки в очереди должны быть видимы.
 * Баг (был): дескриптор `.studio-row-cover span { opacity: 0 }` (hover-оверлей с кнопкой Play)
 * совпадал ВСЕМ span'ам внутри плитки — включая обёртку ArtworkImage и скелетон,
 * поэтому загрузившаяся обложка была полностью прозрачной (плитка выглядела пустой).
 * Тест кладёт в очередь data:-URI обложки и проверяет вычисленную непрозрачность:
 * обёртка обложки обязана быть видимой (1), Play-оверлей — скрытым (0) до наведения.
 */
import { test, expect, type Page } from '@playwright/test';
import { DEMO_INIT_SCRIPT } from './helpers';

const PLAYER_STATE_KEY = 'driftune-player-state-v1';

// 2×2 красный PNG — минимальная реальная картинка, чтобы img реально декодировался
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==';

const track = (id: number, title: string) => ({
  id,
  title,
  artwork_url: TINY_PNG,
  duration: 194_000,
  permalink_url: 'https://soundcloud.com',
  urn: `soundcloud:tracks:${id}`,
  user: { id: 501, username: 'Kaito & Northside' },
});

const stateJson = JSON.stringify({
  version: 1,
  savedAt: Date.now(),
  index: 0,
  positionMs: 42_000,
  repeat: 'off',
  shuffle: false,
  queue: [track(1001, 'Night Drive Through Sadovoe (Midnight Flip)'), track(1002, 'Neon Drift'), track(1003, 'Rainy Commute')],
});

const openWithSeed = async (page: Page) => {
  await page.addInitScript(DEMO_INIT_SCRIPT);
  await page.addInitScript(
    `try { localStorage.setItem(${JSON.stringify(PLAYER_STATE_KEY)}, ${JSON.stringify(stateJson)}); } catch (e) { /* ignore */ }`
  );
  await page.goto('/', { waitUntil: 'load', timeout: 45_000 });
  await page.waitForSelector('[data-nav="wave"]', { timeout: 30_000 });
};

test('queue covers render: artwork wrapper opaque, hover overlay hidden, no empty tiles', async ({ page }) => {
  await openWithSeed(page);

  const queueButton = page.locator('button[aria-label="Очередь воспроизведения"]').first();
  await expect(queueButton).toBeVisible({ timeout: 10_000 });
  await queueButton.click();

  // Текущая карточка + строки upcoming
  const currentArt = page.locator('.studio-current-art');
  await expect(currentArt).toBeVisible({ timeout: 10_000 });

  const probe = await page.evaluate(() => {
    const read = (root: Element | null) => {
      if (!root) return { found: false as const };
      const wrapper = Array.from(root.children).find(
        (el) => el.tagName === 'SPAN' && !el.classList.contains('studio-cover-play')
      ) as HTMLElement | undefined;
      const overlay = root.querySelector('.studio-cover-play') as HTMLElement | null;
      const img = wrapper?.querySelector('img') ?? null;
      return {
        found: true as const,
        wrapperOpacity: wrapper ? getComputedStyle(wrapper).opacity : 'missing',
        overlayOpacity: overlay ? getComputedStyle(overlay).opacity : 'missing',
        imgLoaded: img ? img.complete && img.naturalWidth > 0 : null,
        imgOpacity: img ? getComputedStyle(img).opacity : 'missing',
      };
    };
    return {
      current: read(document.querySelector('.studio-current-art')),
      rows: Array.from(document.querySelectorAll('.studio-row-cover')).slice(0, 3).map(read),
    };
  });

  expect(probe.current.found, 'карточка «Сейчас играет» должна быть в DOM').toBe(true);
  expect(probe.current.wrapperOpacity, 'обёртка обложки текущего трека видима').toBe('1');
  expect(probe.current.overlayOpacity, 'Play-оверлей скрыт до наведения').toBe('0');
  expect(probe.current.imgLoaded, 'обложка реально загрузилась').toBe(true);

  expect(probe.rows.length, 'в очереди есть upcoming-строки').toBeGreaterThan(0);
  for (const [i, row] of probe.rows.entries()) {
    expect(row.found, `строка ${i} на месте`).toBe(true);
    if (!row.found) continue;
    expect(row.wrapperOpacity, `обёртка обложки строки ${i} видима`).toBe('1');
    expect(row.overlayOpacity, `Play-оверлей строки ${i} скрыт до наведения`).toBe('0');
    expect(row.imgLoaded, `обложка строки ${i} реально загрузилась`).toBe(true);
  }
});

test('hover overlay reveals play affordance on demand', async ({ page }) => {
  await openWithSeed(page);

  const queueButton = page.locator('button[aria-label="Очередь воспроизведения"]').first();
  await queueButton.click();
  const rowCover = page.locator('.studio-row-cover').first();
  await expect(rowCover).toBeVisible({ timeout: 10_000 });
  await rowCover.hover();
  // Догрузка <img> может подменить узел и сбросить :hover — наводим повторно, пока оверлей не закрепился
  await expect(async () => {
    await rowCover.hover();
    await expect(rowCover.locator('.studio-cover-play')).toHaveCSS('opacity', '1', { timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
});
