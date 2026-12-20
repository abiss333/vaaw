/**
 * Визуальные эталоны экранов Driftune в АНГЛИЙСКОЙ локали (демо-режим) — этап 3 локализации.
 * Эталоны создаются/обновляются ТОЛЬКО на CI: gh workflow run checks.yml --ref <ветка>
 * (джоба visual-update на ubuntu-latest). Полноэкранные снимки — допуск 2% (как в gallery.spec.ts).
 */
import { test, expect } from '@playwright/test';
import { goToScene, openDemoApp } from './helpers';

const SCENES = [
  { name: 'en-wave', nav: 'wave' },
  { name: 'en-likes', nav: 'likes' },
  { name: 'en-history', nav: 'history' },
  { name: 'en-feed', nav: 'feed' },
  { name: 'en-settings', nav: 'settings' },
] as const;

test.beforeEach(async ({ page }) => {
  await openDemoApp(page, { language: 'en' });
});

for (const scene of SCENES) {
  test(`screen: ${scene.name}`, async ({ page }) => {
    await goToScene(page, scene.nav);
    await expect(page).toHaveScreenshot(`${scene.name}.png`, { maxDiffPixelRatio: 0.02 });
  });
}
