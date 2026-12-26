/**
 * a11y-аудит на собранном приложении (демо-режим, без реальной сети).
 * Падает только на serious/critical нарушениях axe — это блокирующая проверка в CI.
 * Запускается в одном viewport (1920x1080) — остальные проекты матрицы её пропускают.
 */
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { goToScene, openDemoApp, openGallery } from './helpers';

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

  test('лента', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    await goToScene(page, 'feed');
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });

  test('мои лайки', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    await goToScene(page, 'likes');
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });

  test('история', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    await goToScene(page, 'history');
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });

  // Все разделы настроек по одному (Аккаунт / Воспроизведение / Внешний вид / Сеть и прокси / О приложении)
  const SETTINGS_SECTIONS = ['Аккаунт', 'Воспроизведение', 'Внешний вид', 'Сеть и прокси', 'О приложении'] as const;
  for (const label of SETTINGS_SECTIONS) {
    test(`настройки — «${label}»`, async ({ page }) => {
      test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
      await openDemoApp(page);
      await goToScene(page, 'settings');
      await page.getByRole('button', { name: label, exact: true }).first().click();
      const results = await new AxeBuilder({ page }).analyze();
      const summary = summarize(results);
      expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
    });
  }

  test('настройки — открытый дропдаун устройства вывода', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    await goToScene(page, 'settings');
    await page.getByRole('button', { name: 'Воспроизведение', exact: true }).first().click();
    await page.getByRole('button', { name: 'Устройство вывода звука' }).click();
    await page.getByRole('listbox', { name: 'Устройство вывода звука' }).waitFor();
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });

  test('большой плеер', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    // Пустой плеер не показывает кнопку разворота — запускаем волну, чтобы плеер наполнился
    await page.getByRole('button', { name: 'Слушать волну' }).first().click();
    const expand = page.getByRole('button', { name: 'Развернуть экран воспроизведения' }).first();
    await expand.waitFor({ state: 'visible', timeout: 10_000 });
    await expand.click();
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });

  test('очередь воспроизведения', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    await page.getByRole('button', { name: 'Очередь воспроизведения' }).click();
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });

  test('модалка «Настроить волну»', async ({ page }) => {
    test.skip(test.info().project.name !== '1920x1080', 'axe-аудит достаточно запускать в одном viewport');
    await openDemoApp(page);
    await page.getByRole('button', { name: 'Настроить' }).click();
    await page.getByRole('heading', { name: 'Настроить волну' }).waitFor();
    const results = await new AxeBuilder({ page }).analyze();
    const summary = summarize(results);
    expect(summary, `серьёзные/критичные нарушения axe:\n${summary}`).toBe('');
  });
});
