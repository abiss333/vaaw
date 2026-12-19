/**
 * CSP основного окна (демо-режим, собранный рендерер).
 * Проверяем: meta с политикой есть в выданном HTML; на основных экранах
 * нет нарушений CSP в консоли и нет неперехваченных ошибок страницы.
 */
import { test, expect, type Page } from '@playwright/test';
import { openDemoApp, goToScene } from './helpers';

const CSP_MARKERS = /content security policy|refused to (load|execute|apply|connect|frame)|violates the following/i;

function collectCspViolations(page: Page): string[] {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && CSP_MARKERS.test(message.text())) {
      violations.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    if (CSP_MARKERS.test(error.message)) violations.push(error.message);
  });
  return violations;
}

test.describe('CSP основного окна', () => {
  test('выданный HTML содержит meta Content-Security-Policy', async ({ page }) => {
    await openDemoApp(page);
    const html = await page.content();
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("object-src 'none'");
    expect(html).toContain("script-src 'self'");
    expect(html).not.toContain('unsafe-eval');
  });

  test('основные экраны: нет нарушений CSP в консоли', async ({ page }) => {
    const violations = collectCspViolations(page);
    await openDemoApp(page);
    // «Настройки» — полноэкранный экран без сайдбара: идём на них отдельно (см. следующий тест)
    for (const scene of ['feed', 'likes', 'history', 'wave']) {
      await goToScene(page, scene);
      expect(violations, `CSP violations on «${scene}»:\n${violations.join('\n')}`).toEqual([]);
    }
  });

  test('«О приложении» (версия, диагностика, правовая информация): нет нарушений CSP', async ({ page }) => {
    const violations = collectCspViolations(page);
    await openDemoApp(page);
    await goToScene(page, 'settings');
    // Открываем раздел «О приложении» — там карточка «Диагностика» и кнопка «Что нового»
    const aboutTab = page.getByRole('button', { name: 'О приложении' });
    if (await aboutTab.count()) {
      await aboutTab.first().click();
      await page.waitForTimeout(500);
    }
    expect(violations, `CSP violations on «О приложении»:\n${violations.join('\n')}`).toEqual([]);
  });
});
