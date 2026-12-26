import { defineConfig } from '@playwright/test';

/**
 * Визуальные и интерактивные UI-тесты Driftune (демо-режим, собранный рендерер).
 * Сборка dist выполняется скриптом npm run ui:shots (с VITE_UI_GALLERY=1 — иначе галереи не будет).
 *
 * Проекты = 4 разрешения × 2 deviceScaleFactor (1 и 1.5); 940×620 — минимальное окно (часть 2).
 * Эталоны — в tests/ui/__snapshots__/<project>/…
 * Обновление эталонов: npm run ui:update (только на CI-раннере Ubuntu, см. checks.yml).
 */
const port = Number(process.env.DRIFTUNE_UI_PORT ?? 4189);

export default defineConfig({
  testDir: './tests/ui',
  timeout: 90_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      // Допуск на сглаживание шрифтов: пороговое сходство пикселя и доля отличающихся пикселей
      threshold: 0.25,
      maxDiffPixelRatio: 0.02,
    },
  },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  outputDir: 'test-results',
  snapshotPathTemplate: '{testDir}/__snapshots__/{projectName}/{testFileName}/{arg}{ext}',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    colorScheme: 'dark',
    locale: 'ru-RU',
  },
  projects: [
    { name: '940x620', use: { viewport: { width: 940, height: 620 }, deviceScaleFactor: 1 } },
    { name: '940x620@1.5x', use: { viewport: { width: 940, height: 620 }, deviceScaleFactor: 1.5 } },
    { name: '1280x720', use: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 } },
    { name: '1280x720@1.5x', use: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 } },
    { name: '1920x1080', use: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } },
    { name: '1920x1080@1.5x', use: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1.5 } },
    { name: '2560x1440', use: { viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 } },
    { name: '2560x1440@1.5x', use: { viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1.5 } },
  ],
  webServer: {
    command: 'node scripts/serve-dist.mjs',
    port,
    timeout: 30_000,
    reuseExistingServer: !process.env.CI,
  },
});
