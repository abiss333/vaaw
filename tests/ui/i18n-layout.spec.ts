/**
 * Вёрстка под переводы — автоматические проверки (демо-режим).
 *
 * Что проверяется на английском (en) и псевдоязыке (xx, строки длиннее на ~40%):
 *   1. Страница горизонтально не скроллится.
 *   2. Ни одного элемента с overflow-x: hidden, у которого scrollWidth > clientWidth
 *      (кроме многоточия: text-overflow: ellipsis — допустимое обрезание по ТЗ).
 *   3. Кнопки/переключатели/вкладки: текст не выходит за кнопку ни по ширине,
 *      ни по высоте (фиксированная высота + длинная строка без переноса — поломка).
 *   Исключение явное и понятное: [data-allow-clip] или контейнер горизонтального
 *   скролла (.overflow-x-auto / .overflow-x-scroll) — там контент скроллится намеренно.
 *
 * Скриншоты английской локали — в screens-en.spec.ts (эталоны только с CI).
 */
import { test, expect } from '@playwright/test';
import { pseudoText } from '../../src/i18n/pseudo';
import { goToScene, openDemoApp } from './helpers';

const LANGS = ['en', 'xx'] as const;
type Lang = (typeof LANGS)[number];

// Названия разделов настроек на языке. ВАЖНО: псевдолокаль xx строится из РУССКИХ
// словарей (pseudoDict(RU_STATIC) в i18n/core.ts), поэтому метки xx — это pseudoText
// от русских строк, а не от английских.
const SECTION_LABELS: Record<Lang, string[]> = {
  en: ['Account', 'Playback', 'Appearance', 'Network & proxy', 'About'],
  xx: ['Аккаунт', 'Воспроизведение', 'Внешний вид', 'Сеть и прокси', 'О приложении'].map(pseudoText),
};

const SCENES = ['wave', 'feed', 'likes', 'history'] as const;

/** Выполняется в странице: возвращает найденные нарушения. */
const auditPage = () => {
  type Issue = { kind: string; tag: string; className: string; text: string; sw: number; cw: number; sh: number; ch: number };
  const issues: Issue[] = [];
  const clipOk = (el: Element): boolean => Boolean(el.closest('[data-allow-clip], .overflow-x-auto, .overflow-x-scroll'));
  const ellipsized = (el: Element, style: CSSStyleDeclaration): boolean =>
    style.textOverflow === 'ellipsis'
    || el.classList.contains('truncate')
    || el.classList.contains('line-clamp-1')
    || el.querySelectorAll('.truncate, [style*="text-overflow: ellipsis"], [style*="text-overflow:ellipsis"]').length > 0;
  const describe = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 90);

  // 1) Страница горизонтально не скроллится
  const doc = document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) {
    issues.push({ kind: 'page-scroll-x', tag: 'HTML', className: '', text: '', sw: doc.scrollWidth, cw: doc.clientWidth, sh: 0, ch: 0 });
  }

  // 2) overflow-x: hidden + scrollWidth > clientWidth и не многоточие
  const all = Array.from(document.querySelectorAll<HTMLElement>('*'));
  for (const el of all) {
    if (clipOk(el)) continue;
    if (el.offsetParent === null && el !== document.body) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
    }
    const style = getComputedStyle(el);
    const overflowX = style.overflowX || style.overflow;
    if (overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 1) {
      if (ellipsized(el, style)) continue;
      issues.push({ kind: 'clip-x', tag: el.tagName, className: String(el.className).slice(0, 90), text: describe(el), sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight });
    }
  }

  // 3) Кнопки и переключатели: текст не вылезает за кнопку
  const controls = Array.from(document.querySelectorAll<HTMLElement>('button, [role="radio"], [role="switch"], [role="tab"], [role="option"], a'));
  for (const el of controls) {
    if (clipOk(el)) continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    if (el.offsetWidth === 0 || el.offsetHeight === 0) continue;
    const widthOverflow = el.scrollWidth > el.clientWidth + 1;
    const heightOverflow = el.scrollHeight > el.clientHeight + 1;
    if (!widthOverflow && !heightOverflow) continue;
    if (ellipsized(el, style)) continue;
    issues.push({ kind: widthOverflow ? 'control-overflow-x' : 'control-overflow-y', tag: el.tagName, className: String(el.className).slice(0, 90), text: describe(el), sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight });
  }

  return issues;
};

const formatIssues = (issues: Array<{ kind: string; tag: string; className: string; text: string }>) =>
  issues
    .slice(0, 12)
    .map((issue) => `  [${issue.kind}] <${issue.tag}> «${issue.text}» :: ${issue.className}`)
    .join('\n');

for (const lang of LANGS) {
  for (const scene of SCENES) {
    test(`вёрстка [${lang}] ← «${scene}»: нет горизонтального скролла и обрезанных элементов`, async ({ page }) => {
      await openDemoApp(page, { language: lang });
      await goToScene(page, scene);
      await page.waitForTimeout(300);
      const issues = await page.evaluate(auditPage);
      expect(issues, `нарушения вёрстки (${lang}/${scene}):\n${formatIssues(issues)}`).toEqual([]);
    });
  }

  for (const section of SECTION_LABELS[lang]) {
    test(`вёрстка [${lang}] ← настройки «${section}»: без переполнения`, async ({ page }) => {
      await openDemoApp(page, { language: lang });
      await goToScene(page, 'settings');
      await page.getByRole('button', { name: section, exact: true }).first().click();
      await page.waitForTimeout(300);
      const issues = await page.evaluate(auditPage);
      expect(issues, `нарушения вёрстки (${lang}/settings:${section}):\n${formatIssues(issues)}`).toEqual([]);
    });
  }
}
