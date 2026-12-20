/**
 * Общие помощники для UI-тестов: детерминированное демо-состояние (как в visual-regression.mjs).
 * Никаких токенов и реальной сети — только services/demoData.
 */
import { expect, type Page } from '@playwright/test';

/** Замораживаем анимации/переходы и курсор, чтобы снимки не «плыли». */
export const FREEZE_CSS =
  '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

/**
 * Тело демо-сида для page.addInitScript. ВАЖНО: addInitScript(функция) сериализует
 * ТОЛЬКО переданную функцию — ссылки на внешние переменные (замыкание на seedDemoState)
 * в странице не определены, скрипт падает с ReferenceError и состояние не сидится
 * (пустой localStorage → открывался онбординг → он перехватывал клики → тесты висли до таймаута).
 * Поэтому ниже — самодостаточные строки-скрипты без замыканий.
 */
const DEMO_SEED_SOURCE = `
  try {
    localStorage.clear();
    sessionStorage.clear();
    // Первый запуск пропускаем: онбординг — модалка поверх всей оболочки
    localStorage.setItem('driftune_browser_settings_v1', JSON.stringify({ onboardingCompleted: true }));
    // Волна тасуется через Math.random — фиксируем генератор
    let seed = 42;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    // «Сейчас» в демо-данных — фиксированная дата, иначе снимки «текут»
    const FROZEN = Date.UTC(2026, 11, 17, 15, 0, 0);
    const NativeDate = Date;
    class FrozenDate extends NativeDate {
      constructor(...args) {
        switch (args.length) {
          case 0: super(FROZEN); break;
          case 1: super(args[0]); break;
          case 2: super(args[0], args[1]); break;
          case 3: super(args[0], args[1], args[2]); break;
          case 4: super(args[0], args[1], args[2], args[3]); break;
          case 5: super(args[0], args[1], args[2], args[3], args[4]); break;
          case 6: super(args[0], args[1], args[2], args[3], args[4], args[5]); break;
          default: super(args[0], args[1], args[2], args[3], args[4], args[5], args[6]);
        }
      }
      static now() { return FROZEN; }
    }
    Object.setPrototypeOf(FrozenDate, NativeDate);
    window.Date = FrozenDate;
  } catch (error) {
    /* ignore */
  }
`;

/** Чистый localStorage + демо-флаги + зафиксированные Math.random и Date (самодостаточный скрипт). */
export const DEMO_INIT_SCRIPT = `(function () {${DEMO_SEED_SOURCE}})();`;

/** Для тестов с page.reload(): очистка localStorage только при ПЕРВОЙ загрузке; состояние переживает перезагрузки. */
export const GUARDED_DEMO_INIT_SCRIPT = `(function () {
  try {
    if (sessionStorage.getItem('driftune-demo-init-done')) return;
  } catch (error) {
    /* ignore */
  }
${DEMO_SEED_SOURCE}
  try {
    sessionStorage.setItem('driftune-demo-init-done', '1');
  } catch (error) {
    /* ignore */
  }
})();`;

export interface OpenDemoAppOptions {
  /** Язык интерфейса: 'en' | 'xx' (псевдо) | не задан = системный (ru-RU). */
  language?: string;
  /** true — localStorage НЕ чистится при перезагрузках (для проверок сохранения); первая загрузка всегда чистая. */
  preserveStateOnReload?: boolean;
}

/** Открыть приложение в демо-режиме и дождаться готовности оболочки. */
export async function openDemoApp(page: Page, options?: OpenDemoAppOptions): Promise<void> {
  await page.addInitScript(options?.preserveStateOnReload ? GUARDED_DEMO_INIT_SCRIPT : DEMO_INIT_SCRIPT);
  if (options?.language) {
    // Поверх базовой очистки пишем язык в настройки ДО загрузки приложения: бут читает его первым.
    await page.addInitScript((language: string) => {
      try {
        const raw = localStorage.getItem('driftune_browser_settings_v1');
        const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        parsed.language = language;
        localStorage.setItem('driftune_browser_settings_v1', JSON.stringify(parsed));
      } catch {
        /* ignore */
      }
    }, options.language);
  }
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
  });
  await page.goto('/', { waitUntil: 'load', timeout: 45_000 });
  await page.addStyleTag({ content: FREEZE_CSS });
  try {
    await page.waitForSelector('[data-nav="wave"]', { timeout: 30_000 });
  } catch (error) {
    const bodySnippet = await page.evaluate(() => (document.body?.innerHTML || '').slice(0, 600)).catch(() => '<evaluate failed>');
    throw new Error(`Driftune не загрузился: ${String((error as Error)?.message || error)} | pageErrors: ${pageErrors.join(' ;; ') || 'none'} | body: ${bodySnippet}`);
  }
}

/** Ждём загрузки веб-шрифтов и декодирования всех картинок — иначе locator-снимки плывут на ~1% пикселей между ранами. */
const waitForMediaReady = () =>
  document.fonts.ready.then(() =>
    Promise.all(
      Array.from(document.images).map((img) =>
        typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve()
      )
    )
  );

/** Открыть скрытую галерею компонентов (в тестовой сборке с VITE_UI_GALLERY=1). */
export async function openGallery(page: Page): Promise<void> {
  await page.addInitScript(DEMO_INIT_SCRIPT);
  await page.goto('/#/ui-gallery', { waitUntil: 'load', timeout: 45_000 });
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(waitForMediaReady);
  // Два кадра после декодирования: onLoad → setState → React removes скелетон-плитки — снимок делается только после этого
  await page.evaluate(
    () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  );
  await page.waitForSelector('[data-gallery-section="player-buttons"]', { timeout: 15_000 });
}

/** Перейти на экран приложения по data-nav и дождаться стабилизации. */
export async function goToScene(page: Page, nav: string): Promise<void> {
  await page.click(`[data-nav="${nav}"]`);
  await page.waitForTimeout(700);
  await page.addStyleTag({ content: FREEZE_CSS });
}

/** Проверить, что элемент не обрезан ни одним предком с overflow != visible/clip. */
export interface ClipAudit {
  tag: string;
  className: string;
  overflow: string;
  overflowX: string;
  overflowY: string;
  clipPath: string;
  contains: boolean;
}

export async function assertInsideClipAncestors(
  page: Page,
  selector: string,
  expandPx: number,
): Promise<void> {
  const report = await page.evaluate(
    ({ selector: sel, expandPx: expand }) => {
      const target = document.querySelector(sel) as HTMLElement | null;
      if (!target) return { error: `element not found: ${sel}` };
      const rect = target.getBoundingClientRect();
      const expanded = {
        left: rect.left - expand,
        top: rect.top - expand,
        right: rect.right + expand,
        bottom: rect.bottom + expand,
      };
      const chain: Array<{
        tag: string; className: string; overflow: string; overflowX: string; overflowY: string; clipPath: string; contains: boolean;
      }> = [];
      let node: HTMLElement | null = target.parentElement;
      const violations: string[] = [];
      while (node && node !== document.documentElement) {
        const style = getComputedStyle(node);
        const overflow = style.overflow;
        const overflowX = style.overflowX;
        const overflowY = style.overflowY;
        const clipPath = style.clipPath;
        const clips =
          (overflow !== 'visible' && overflow !== 'clip') ||
          (overflowX !== 'visible' && overflowX !== 'clip') ||
          (overflowY !== 'visible' && overflowY !== 'clip') ||
          (clipPath !== 'none');
        if (clips) {
          const cRect = node.getBoundingClientRect();
          // Диагностика: все CSS-правила (все листы), чьё имя совпадает с элементом — nth сверка каскада
          const matched: string[] = [];
          for (const sheet of Array.from(document.styleSheets)) {
            try {
              for (const rule of Array.from(sheet.cssRules)) {
                const r = rule as CSSStyleRule;
                if (r.selectorText && r.style) {
                  let matchesSel = false;
                  try { matchesSel = node.matches(r.selectorText); } catch { matchesSel = false; }
                  if (matchesSel && /padding|overflow/i.test(r.style.cssText)) {
                    matched.push(`${r.selectorText} => ${r.style.cssText}`.slice(0, 160));
                  }
                }
              }
            } catch { /* cross-origin sheet */ }
          }
          const contains =
            expanded.left >= cRect.left - 0.5 &&
            expanded.top >= cRect.top - 0.5 &&
            expanded.right <= cRect.right + 0.5 &&
            expanded.bottom <= cRect.bottom + 0.5;
          chain.push({
            tag: node.tagName.toLowerCase(),
            className: (node.className || '').toString().slice(0, 120),
            overflow,
            overflowX,
            overflowY,
            clipPath,
            contains,
            ...(matched.length ? { rules: matched.slice(0, 25) } : {}),
          } as ClipAudit & { rules?: string[] });
          if (!contains) {
            const fmt = (r: DOMRect) => `(${Math.round(r.left)},${Math.round(r.top)})–(${Math.round(r.right)},${Math.round(r.bottom)})`;
            violations.push(
              `${node.tagName.toLowerCase()}.${(node.className || '').toString().split(' ')[0]} (overflow=${overflow}/${overflowX}/${overflowY} clipPath=${clipPath}) не вмещает rect ${fmt(expanded as DOMRect)}; cRect ${fmt(cRect)}`,
            );
          }
        }
        node = node.parentElement;
      }
      const tcs = getComputedStyle(target);
      const parent = target.parentElement ? getComputedStyle(target.parentElement) : null;
      const gp = target.parentElement?.parentElement ? getComputedStyle(target.parentElement.parentElement) : null;
      const targetInfo = {
        rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        width: tcs.width, minWidth: tcs.minWidth, maxWidth: tcs.maxWidth, position: tcs.position,
        flexBasis: tcs.flexBasis, gridColumn: tcs.gridColumn, justifySelf: tcs.justifySelf, alignSelf: tcs.alignSelf,
        parentClass: (target.parentElement?.className || '').toString().slice(0, 120),
        parentWidth: parent?.width, parentMinWidth: parent?.minWidth,
        gridTemplateColumns: parent?.gridTemplateColumns, padding: parent?.padding, gap: parent?.gap,
        grandParentClass: (target.parentElement?.parentElement?.className || '').toString().slice(0, 120),
        grandParentWidth: gp?.width,
      };
      return { targetInfo, rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }, expanded, violations, chain };
    },
    { selector, expandPx },
  );
  expect(report, `Аудит обрезки ${selector}`).not.toHaveProperty('error');
  expect(
    (report as { violations: string[] }).violations,
    `Элемент ${selector} обрезается предком(ами):\ntarget: ${JSON.stringify((report as { targetInfo: unknown }).targetInfo, null, 1)}\nchain: ${JSON.stringify((report as { chain: ClipAudit[] }).chain, null, 1)}`,
  ).toEqual([]);
}

/** Собрать "интересные" свойства цепочки предков (для диагностики в отчёте/логах). */
export async function auditStackingChain(page: Page, selector: string): Promise<Array<Record<string, string>>> {
  return page.evaluate((sel) => {
    const target = document.querySelector(sel) as HTMLElement | null;
    if (!target) return [{ error: `element not found: ${sel}` }];
    const out: Array<Record<string, string>> = [];
    let node: HTMLElement | null = target;
    while (node && node !== document.documentElement && out.length < 12) {
      const s = getComputedStyle(node);
      out.push({
        tag: node.tagName.toLowerCase(),
        class: (node.className || '').toString().slice(0, 80),
        overflow: s.overflow,
        zIndex: s.zIndex,
        transform: s.transform === 'none' ? 'none' : 'yes',
        filter: s.filter === 'none' ? 'none' : 'yes',
        backdropFilter: s.backdropFilter === 'none' ? 'none' : 'yes',
        isolation: s.isolation,
        position: s.position,
      });
      node = node.parentElement;
    }
    return out;
  }, selector);
}

/**
 * Общее правило «иконки не схлопываются»: находит все svg внутри кнопок в пределах
 * корней `selector` и падает, если любой svg отрисован меньше minPx по ширине или высоте.
 * По умолчанию 10 px — ниже этого иконка превращается в точку.
 */
export async function assertNoCollapsedIcons(page: Page, selector: string, minPx = 10): Promise<void> {
  const issues = await page.evaluate(
    ({ selector: sel, min }) => {
      const roots = Array.from(document.querySelectorAll(sel));
      const found: string[] = [];
      const isButton = (el: Element) => el.tagName.toLowerCase() === 'button';
      // Накопить масштаб предков (getBoundingClientRect уже включает transform-scale артбордов:
      // в галерее big-player отрендерен в артборде scale(0.58) — иконки 16px там по построению
      // измеряются как ~9.3px без какого-либо дефекта вёрстки). Сравниваем «проектный» размер:
      // svg.width / ancestorScale. Баг «схлопнутая иконка» (flex-shrink: 0) масштабом не маскируется —
      // даже с учётом scale() иконка в 0 px так и останется 0 px.
      const ancestorScale = (el: Element): { sx: number; sy: number } => {
        let sx = 1;
        let sy = 1;
        let node = el.parentElement;
        while (node) {
          const t = getComputedStyle(node).transform;
          if (t && t !== 'none') {
            const m = new DOMMatrixReadOnly(t);
            sx *= Math.hypot(m.a, m.b);
            sy *= Math.hypot(m.c, m.d);
          }
          node = node.parentElement;
        }
        return { sx, sy };
      };
      for (const root of roots) {
        const scope = new Set<Element>();
        if (isButton(root)) scope.add(root);
        for (const btn of Array.from(root.querySelectorAll('button'))) scope.add(btn);
        for (const btn of scope) {
          for (const svg of Array.from(btn.querySelectorAll('svg'))) {
            const r = svg.getBoundingClientRect();
            if (r.width === 0 && r.height === 0) continue; // скрытые иконки (не рендерятся) не считаются
            const { sx, sy } = ancestorScale(svg);
            const design = { width: r.width / sx, height: r.height / sy };
            if (design.width < min || design.height < min) {
              const h = btn as HTMLElement;
              const label = h.getAttribute('aria-label') || h.getAttribute('title') || h.textContent?.trim().slice(0, 40) || h.className.toString().slice(0, 40);
              found.push(`«${label}» :: svg ${design.width.toFixed(1)}x${design.height.toFixed(1)} px < ${min}px (rendered ${r.width.toFixed(1)}x${r.height.toFixed(1)}, ancestor scale x${sx.toFixed(2)})`);
            }
          }
        }
      }
      return found;
    },
    { selector, min: minPx },
  );
  expect(issues, `иконки меньше ${minPx}px в «${selector}»:\n${issues.join('\n')}`).toEqual([]);
}
