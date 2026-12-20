/**
 * Guard-тесты инструментов локализации.
 *
 * 1. tests/cyrillic-baseline.json — список файлов с зашитой кириллицей и числом её строк.
 *    Тест падает, если появляется новая кириллица (новый файл или больше строк в старом).
 *    Этап 2 обязан вывести baseline в ноль.
 * 2. Проверка паритета переводов: ключи, параметры, формы множественного числа.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// @ts-expect-error — .mjs без деклараций
import { findCyrillicStrings } from '../scripts/lib/cyrillicScan.mjs';
// @ts-expect-error — .mjs без деклараций
import { runChecks } from '../scripts/lib/i18nCheck.mjs';

const BASELINE_PATH = path.resolve(process.cwd(), 'tests/cyrillic-baseline.json');

describe('зашитая кириллица в src', () => {
  it('не появляется новая (сверх зафиксированного baseline)', () => {
    const baseline: Record<string, number> = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
    const actual: Record<string, number> = {};
    for (const hit of /** @type {{ file: string }[]} */ (findCyrillicStrings())) {
      actual[hit.file] = (actual[hit.file] ?? 0) + 1;
    }
    const problems: string[] = [];
    for (const [file, count] of Object.entries(actual)) {
      const allowed = baseline[file] ?? 0;
      if (count > allowed) {
        problems.push(`${file}: ${count} строк с кириллицей (baseline: ${allowed})`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('полностью перенесённые файлы не содержат кириллицы', () => {
    const migrated = [
      'src/renderer/components/TitleBar.tsx',
      'src/renderer/components/Sidebar.tsx',
      'src/renderer/utils/format.ts',
    ];
    /** @type {{ file: string }[]} */
    const hits = (findCyrillicStrings() as Array<{ file: string }>).filter((hit) => migrated.includes(hit.file));
    expect(hits).toEqual([]);
  });
});

describe('паритет переводов', () => {
  it('ключи, параметры и формы множественного числа согласованы во всех языках', () => {
    const { errors } = runChecks();
    expect(errors).toEqual([]);
  });
});

describe('используемые в коде ключи', () => {
  it('каждый t(\'...\') имеет ключ в русском словаре', async () => {
    // @ts-expect-error — .mjs без деклараций
    const { checkUsedKeys } = await import('../scripts/lib/i18nCheck.mjs');
    expect((checkUsedKeys as () => string[])()).toEqual([]);
  });
});
