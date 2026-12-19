#!/usr/bin/env node
/** Проверка целостности переводов. Запуск: node scripts/check-i18n.mjs */
import { runChecks } from './lib/i18nCheck.mjs';

const { errors, warnings } = runChecks();
for (const warning of warnings) console.warn(`warn: ${warning}`);
if (errors.length) {
  console.error(`Переводы не прошли проверку (${errors.length}):`);
  for (const error of errors) console.error(`  ✗ ${error}`);
  process.exit(1);
}
console.log('Переводы в порядке: ключи, параметры и формы множественного числа согласованы.');
