#!/usr/bin/env node
/** Остались ли зашитые кириллические строки в src (кроме исключений). Код возврата 1 — есть. */
import { findCyrillicStrings } from './lib/cyrillicScan.mjs';

const hits = findCyrillicStrings();
if (hits.length) {
  console.error(`Найдены зашитые кириллические строки (${hits.length}):`);
  for (const hit of hits) {
    console.error(`  ${hit.file}:${hit.line}  ${hit.text.slice(0, 160)}`);
  }
  process.exit(1);
}
console.log('Кириллицы вне исключений не найдено.');
