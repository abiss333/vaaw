/**
 * «Настройки без заглушек» — автоматическая проверка (демо-режим).
 *
 * Правило (AGENTS.md): элемент можно добавлять только вместе с реальной работающей
 * функцией и тестом, проверяющим эффект. В настройках не должно быть:
 *   1. строк [data-settings-row] без включённого интерактивного элемента
 *      (разделы «Аккаунт», «Воспроизведение», «О приложении» — там используются Row);
 *   2. элементов с постоянным disabled: допустимы только «динамически отключённые»,
 *      у которых есть реальный путь включения — список ALLOWED_REST_DISABLED;
 *   3. разделов без единого включённого интерактивного элемента.
 *
 * Исключения (информационные строки без интерактивного элемента) заданы ЯВНО —
 * атрибут data-info-row и список INFO_ROWS. Других исключений нет: новое исключение —
 * только через изменение этого списка и заметку в AGENTS.md.
 * Состав исключений:
 *   accountStatus  — строка аккаунта в «Аккаунте»: аватар/логин/режим, действия ниже;
 *   storageWarning — предупреждение о защите данных (только когда защита недоступна);
 *   version        — установленная версия (информационная);
 *   status         — статус приложения (информационный);
 *   author         — автор приложения (информационный).
 */
import { test, expect, type Page } from '@playwright/test';
import { goToScene, openDemoApp } from './helpers';

const ROW_SECTIONS = ['Аккаунт', 'Воспроизведение', 'О приложении'] as const;
const ALL_SECTIONS = ['Аккаунт', 'Воспроизведение', 'Внешний вид', 'Сеть и прокси', 'О приложении'] as const;

// Явный и понятный список исключений (информационные строки «О приложении» + статус аккаунта).
const INFO_ROWS = ['accountStatus', 'storageWarning', 'version', 'status', 'author'] as const;

// Элементы, которые допустимо отключены на старте (есть реальный путь включения пользователем).
// «Сбросить к стандартному» — disabled={!isCustom}: включается после назначения своего
// сочетания (проверено в shortcuts.spec.ts).
const ALLOWED_REST_DISABLED = [/^Сбросить к стандартному/];

const openSection = async (page: Page, name: string) => {
  await goToScene(page, 'settings');
  await page.getByRole('button', { name, exact: true }).first().click();
  await page.waitForTimeout(150);
};

const INTERACTIVE = [
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[role="switch"]:not([disabled]):not([aria-disabled="true"])',
  '[role="radio"]:not([disabled]):not([aria-disabled="true"])',
].join(', ');

test.beforeEach(async ({ page }) => {
  await openDemoApp(page);
});

for (const section of ROW_SECTIONS) {
  test(`настройки → «${section}»: каждая интерактивная строка содержит действие`, async ({ page }) => {
    await openSection(page, section);
    const rows = page.locator('[data-settings-row]');
    expect(await rows.count(), 'в разделе ожидаются строки настройки').toBeGreaterThan(0);
    for (let i = 0; i < (await rows.count()); i += 1) {
      const row = rows.nth(i);
      const info = await row.getAttribute('data-info-row');
      if (info !== null) {
        // Исключение допустимо только из явного списка
        expect(INFO_ROWS, `неизвестное информационное исключение: ${info}`).toContain(info);
        continue;
      }
      const actionable = row.locator(INTERACTIVE);
      const text = (await row.innerText()).replace(/\s+/g, ' ').slice(0, 120);
      expect(
        await actionable.count(),
        `строка без включённого интерактивного элемента: «${text}»`
      ).toBeGreaterThan(0);
    }
  });
}

for (const section of ALL_SECTIONS) {
  test(`настройки → «${section}»: нет постоянно отключённых элементов`, async ({ page }) => {
    await openSection(page, section);
    const content = page.getByTestId('settings-content');
    await expect(content).toBeVisible();
    const disabled = content.locator('[disabled], [aria-disabled="true"]');
    for (let i = 0; i < (await disabled.count()); i += 1) {
      const el = disabled.nth(i);
      const label = (
        ((await el.getAttribute('aria-label')) ?? (await el.innerText().catch(() => '')) ?? '')
      ).replace(/\s+/g, ' ').trim();
      const allowed = ALLOWED_REST_DISABLED.some((pattern) => pattern.test(label));
      expect(allowed, `элемент без реального пути включения отключён: «${label}»`).toBe(true);
    }
    // Раздел не должен быть «мёртвым»: хотя бы один включённый элемент управления
    expect(await content.locator(INTERACTIVE).count()).toBeGreaterThan(0);
  });
}
