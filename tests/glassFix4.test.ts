/**
 * Фикс этап 4: настройки и сайдбар — один вид.
 * Общий NavRow/SectionLabel, плавающее стеклянное подменю настроек,
 * рейка иконок только при плавающем сайдбаре, плотность автоматически,
 * единые материалы меню/тултипа/свитча.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

describe('fix stage 4: shared NavRow and SectionLabel', () => {
  it('NavRow: density heights, accent active states, is-active-nav, label class', () => {
    const nr = src('src/renderer/components/NavRow.tsx');
    expect(nr).toContain("density === 'compact' ? 'h-8' : 'h-[2.5rem]'");
    expect(nr).toContain('is-active-nav');
    expect(nr).toContain("accent ?? 'var(--wc-accent)'");
    expect(nr).toContain('sidebar-nav-label truncate');
    expect(nr).toContain('color-mix(in srgb, ${accentVar} 14%, transparent)');
    expect(nr).toContain('export const SectionLabel');
    expect(nr).toContain('tracking-[0.22em]');
  });

  it('Sidebar uses NavRow + SectionLabel, no local tile/styles left', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain("import { NavRow, SectionLabel } from './NavRow';");
    expect(sb).not.toContain('const NavIconTile');
    expect(sb).not.toContain('navButtonClass');
    expect(sb).not.toContain('styleFor(');
    expect(sb).toContain('<SectionLabel');
    expect(sb).toContain('className="px-1.5 pt-1.5 pb-1.5"');
    expect(sb).toContain("data-nav=\"wave\"");
    expect(sb).toContain("data-nav=\"likes\"");
  });

  it('playlist/album rows are 3rem with 2rem covers (2.5rem in compact density)', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain("density === 'compact' ? 'h-[2.5rem]' : 'h-[3rem]'");
    // Обложка рендерится общим renderCover (0.28.6, этап 2) — класс по умолчанию тот же.
    expect(sb).toContain("'w-8 h-8 rounded-lg shrink-0 bg-zinc-800 border border-white/10'");
  });

  it('density flows from customization settings into the sidebar', () => {
    const app = src('src/renderer/App.tsx');
    expect(app).toContain('density={uiCustomization.density}');
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain("density = 'comfortable'");
    expect(sb).toContain('density={density}');
  });
});

describe('fix stage 4: settings submenu floating glass, rail only when sidebar floats', () => {
  it('App keeps the docked sidebar visible inside settings', () => {
    const app = src('src/renderer/App.tsx');
    expect(app).toContain('(!immersiveFullBleed || !uiCustomization.floatingSidebar)');
  });

  it('sections panel is a floating glass panel with NavRow rows', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain("import { NavRow } from './NavRow';");
    expect(st).toContain('glass rounded-[var(--radius-panel)] mx-[var(--shell-gap)] my-[var(--shell-gap)]');
    expect(st).toContain('density={uiCustomization.density}');
    expect(st).not.toContain("color: '#8e8e96'");
    expect(st).not.toContain('text-[#1a0d00]');
    expect(st).toContain('text-[color:var(--on-accent)]');
  });

  it('icon rail renders only in floating-sidebar mode; root has no opaque bg', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain("{uiCustomization.floatingSidebar && (\n        <nav aria-label={t('settings.sectionsAppAria')}");
    expect(st).not.toContain("style={{ backgroundColor: 'var(--bg-base)' }}");
  });
});

describe('fix stage 4: menus, tooltip and switch share the glass material', () => {
  it('track context menu is glass-strong (no ad-hoc color-mix bg)', () => {
    const m = src('src/renderer/components/TrackActionMenu.tsx');
    expect(m).toContain('glass-strong fixed z-[300]');
    expect(m).not.toContain('bg-[color-mix(in_srgb,var(--wc-accent)_10%,var(--bg-elevated))]');
  });

  it('tooltip is glass-strong (no #15151d); switch off-state uses tokens', () => {
    const tp = src('src/renderer/components/Tooltip.tsx');
    expect(tp).toContain('rounded-lg glass-strong');
    expect(tp).not.toContain('bg-[#15151d]');
    const tg = src('src/renderer/components/Toggle.tsx');
    expect(tg).not.toContain('#26262c');
    expect(tg).toContain('var(--text-muted) 38%');
  });

  it('gallery showcases NavRow/SectionLabel and the glass menu material', () => {
    const g = src('src/renderer/components/UiGallery.tsx');
    expect(g).toContain('id="nav-rows"');
    expect(g).toContain('<SectionLabel');
    expect(g).toContain('<NavRow');
    expect(g).toContain('glass-strong shadow-2xl');
    expect(g).not.toContain('bg-[#15151d]');
  });
});
