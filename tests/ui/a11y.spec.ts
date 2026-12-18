/**
 * a11y-аудит на собранном приложении (демо-режим, без реальной сети).
 * Падает только на serious/critical нарушениях axe — это блокирующая проверка в CI.
 * Запускается в одном viewport (1920x1080) — остальные проекты матрицы её пропускают.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { openDemoApp, openGallery } from './helpers';

const SERIOUS = new Set(['serious', 'critical']);

function summarize(results: Awaited<ReturnType<AxeBuilder['analyze']>>): string {
  return results.violations
    .filter((violation) => SERIOUS.has(violation.impact ?? ''))
    .map((violation) => {
      const targets = violation.nodes
        .slice(0, 5)
        .map((node) => node.target.join(' '))
        .join(' | ');
      return `${violation.id} (${violation.impact}): ${violation.nodes.length} узл(ов) — ${violation.help} :: ${targets}`;
    })
    .join('\n');
}

test.describe('a11y: серьёзные/критичные нарушения отсутствуют', () => {
  test('демо-оболочка (волна)', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });

  test('галерея компонентов', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openGallery(page);
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });
});
