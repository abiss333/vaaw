/**
 * Этап B (0.28.14): компактный сайдбар — колонка квадратов 2.5rem по одной
 * вертикальной оси: иконки 1.25rem, обложки 2.25rem, активное — кольцо
 * акцентом, точка-индикатор в углу, скрытая полоса прокрутки.
 * Ассерты по исходникам (как в glassStage и uiStage наборах): рендер Electron здесь не поднять.
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

const sidebar = read('src/renderer/components/Sidebar.tsx');
const navRow = read('src/renderer/components/NavRow.tsx');
const css = read('src/renderer/styles.css');

describe('compact sidebar geometry (stage B)', () => {
  it('nav buttons are 2.5rem squares, icon 1.25rem bare (no tile) in compact', () => {
    expect(navRow).toContain('mx-auto flex h-[2.5rem] w-[2.5rem] items-center justify-center');
    expect(navRow).toContain('[&>svg]:h-[1.25rem] [&>svg]:w-[1.25rem]');
    // Обычный режим не тронут: плашка иконки и полная строка.
    expect(navRow).toContain('nav-row relative w-full flex');
    expect(navRow).toContain('NavIconTile');
  });

  it('playlist tiles: cover 2.25rem centered; active is an accent ring, not a fill', () => {
    expect(sidebar).toContain("'w-[2.25rem] h-[2.25rem] rounded-lg shrink-0 bg-zinc-800 border border-white/10'");
    expect(sidebar).toContain("{ outline: '2px solid var(--wc-accent)', outlineOffset: 2 }");
    // Компактная подсказка с названием плитки.
    expect(sidebar).toContain('<Tooltip key={pl.id} label={pl.title} className="w-full justify-center">');
  });

  it('album group: two-cover stack centered in the 2.5rem square, count badge bottom-right', () => {
    expect(sidebar).toContain('absolute left-[0.25rem] top-[0.25rem] z-10 w-[2.25rem] h-[2.25rem]');
    expect(sidebar).toContain('absolute bottom-0 right-0 z-20 flex h-4 min-w-4');
    // Бейдж читается на любом акценте.
    expect(sidebar).toContain("color: 'var(--on-accent)'");
  });

  it('"+" and limit buttons are centered, 2rem tall in compact', () => {
    expect(sidebar).toContain('mx-auto flex h-8 w-[2.5rem] items-center justify-center rounded-[0.75rem]');
  });

  it('likes counter and wave-playing indicator become corner dots in compact', () => {
    expect(sidebar).toContain('absolute right-1 top-1 w-2 h-2 rounded-full');
    expect(sidebar.match(/absolute right-1 top-1 w-2 h-2/g)).toHaveLength(2);
  });

  it('compact containers have zero inner padding (working width 2.5rem)', () => {
    expect(sidebar).toContain("compact ? 'px-0 py-1 space-y-1' : 'px-1 py-1 space-y-1'");
    expect(sidebar).toContain("compact ? 'px-0 py-1' : 'px-1.5 py-1.5'");
  });

  it('scrollbar is hidden in compact so it cannot shift the column', () => {
    expect(css).toContain('.sidebar-compact { scrollbar-width:none; }');
    expect(css).toContain('.sidebar-compact .sidebar-playlist-icons { scrollbar-width:none; }');
    expect(css).toContain('.sidebar-compact .sidebar-playlist-icons::-webkit-scrollbar { display:none; }');
    expect(css).not.toContain('.sidebar-compact { scrollbar-width:thin; }');
  });

  it('labels and details stay hidden in compact (icon-only column)', () => {
    expect(css).toContain('.sidebar-compact .sidebar-nav-label,');
    expect(css).toContain('.sidebar-compact .sidebar-playlist-details,');
  });
});
