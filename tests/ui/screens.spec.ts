/**
 * Визуальные эталоны экранов Driftune (демо-режим) × 3 разрешения × DSF 1/1.5.
 * Эталоны живут в tests/ui/__snapshots__/<project>/screens.spec.ts/*.png.
 */
import { test, expect } from '@playwright/test';
import { goToScene, openDemoApp } from './helpers';

const SCENES = [
  { name: 'wave', nav: 'wave' },
  { name: 'likes', nav: 'likes' },
  { name: 'history', nav: 'history' },
  { name: 'feed', nav: 'feed' },
  { name: 'settings', nav: 'settings' },
] as const;

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
});

for (const scene of SCENES) {
  test(`screen: ${scene.name}`, async ({ page }) => {
    await goToScene(page, scene.nav);
    await expect(page).toHaveScreenshot(`${scene.name}.png`);
  });
}
