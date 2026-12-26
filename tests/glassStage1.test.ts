/**
 * Этап 1 («стекло + обложка»): каркас — шапка без шва, стеклянный сайдбар
 * (широкий/компактный/плавающий), плавающая капсула плеера.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8');
const css = () => src('src/renderer/styles.css');

describe('stage 1: titlebar without a seam', () => {
  it('immersive titlebar rule keeps only the inset token (no bg/border/blur)', () => {
    const rule = css().match(/\.app-immersive \.app-titlebar \{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('padding-left:var(--app-inline-pad)');
    expect(rule).not.toContain('background');
    expect(rule).not.toContain('border');
    expect(rule).not.toContain('backdrop-filter');
  });

  it('search input and user chip are glass pills of 2.125rem', () => {
    const tb = src('src/renderer/components/TitleBar.tsx');
    expect(tb).toContain('wc-search-input glass w-full h-[2.125rem]');
    expect(tb).toContain('glass h-[2.125rem] pl-1 pr-2.5 rounded-full');
  });
});

describe('stage 1: sidebar one glass material, three modes', () => {
  it('docked wide is a floating glass panel 15.5rem, no border-r', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain("'app-sidebar glass flex flex-col select-none rounded-[var(--radius-panel)] p-[0.5rem] '");
    expect(sb).toContain("'m-[var(--shell-gap)] shrink-0 ' + (compact ? 'w-[3.5rem]' : 'w-[15.5rem]')");
    expect(sb).not.toContain('border-r');
    expect(css()).not.toContain('.app-immersive .app-sidebar {');
  });

  it('floating keeps z-46 layer and clears the player capsule', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain('sidebar-floating-panel fixed left-[var(--shell-gap)] top-[calc(var(--titlebar-height)_+_var(--shell-gap))] bottom-[calc(var(--player-height)_+_var(--shell-gap)*2)] z-[46]');
    expect(sb).toContain('sidebar-floating-backdrop fixed inset-0 z-[45]');
    expect(sb).not.toContain('bottom-[98px]');
  });

  it('nav items: 2.5rem rows, icon tiles, active accent tile with --on-accent', () => {
    // Строка навигации вынесена в общий NavRow (фикс этап 4) — проверяем там.
    const nr = src('src/renderer/components/NavRow.tsx');
    expect(nr).toContain('h-[2.5rem]');
    expect(nr).toContain('rounded-[0.75rem]');
    expect(nr).toContain('w-[1.75rem] h-[1.75rem] rounded-lg');
    expect(nr).toContain("color: 'var(--on-accent)'");
    expect(nr).toContain('backgroundColor: accentColor ??');
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain("from './NavRow'");
    expect(sb).toContain('sidebar-likes-chip');
    expect(sb).toContain('tabular-nums');
  });

  it('playlist rows show cover+name+count and scroll with mask fade', () => {
    const sb = src('src/renderer/components/Sidebar.tsx');
    expect(sb).toContain('sidebar-playlist-details min-w-0 flex-1');
    expect(sb).not.toContain('sidebar-playlist-details hidden');
    // Этап B (0.28.14): отступы скролл-контейнера зависят от режима; обычный — прежние px-1.5 py-1.5.
    expect(sb).toContain('sidebar-playlist-icons sidebar-scroll-fade flex-1 min-h-0 overflow-y-auto');
    expect(sb).toContain("'px-0 py-1' : 'px-1.5 py-1.5'");
    expect(sb).toContain('className="flex flex-col gap-1"');
    expect(sb).toContain('data-tile-index={tileIndex}');
    const styles = css();
    expect(styles).toContain('.sidebar-scroll-fade {');
    expect(styles).toContain('-webkit-mask-image: linear-gradient(to bottom, transparent, black 1.25rem');
    // legacy compact hacks are gone
    expect(styles).not.toContain('.sidebar-compact { width:');
    expect(styles).not.toContain('.sidebar-compact > div:nth-child(2)');
    expect(styles).not.toContain('.sidebar-compact > div:nth-of-type(3)');
  });

  it('compact hides labels via classes', () => {
    const styles = css();
    expect(styles).toContain('.sidebar-compact .sidebar-nav-label,');
    expect(styles).toContain('.sidebar-compact .sidebar-playlist-details,');
    // Шапка сайдбара с меню «…» убрана (0.28.5, этап 1).
    expect(styles).not.toContain('.sidebar-tools');
    expect(styles).not.toContain('.sidebar-header-row');
  });
});

describe('stage 1: player is a floating glass capsule', () => {
  it('footer capsule: glass, radius-panel, margin, no border-top strip', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('app-playerbar glass h-[var(--player-height)] shrink-0 mx-[var(--shell-gap)] mb-[var(--shell-gap)] rounded-[var(--radius-panel)]');
    const footerClass = pb.match(/className="(app-playerbar[^"]*)"/)?.[1] ?? '';
    expect(footerClass).not.toContain('border-t');
    expect(css()).not.toContain('.app-immersive .app-playerbar { background:');
  });

  it('grid 1fr / auto / 1fr (0.28.8, этап 4)', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');
    expect(pb).toContain('player-track justify-self-start');
    expect(pb).toContain('player-tools justify-self-end');
    expect(pb).not.toContain('max-w-[1200px]');
  });

  it('play button 2.25rem accent with --on-accent glyph', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('w-9 h-9 rounded-full wc-media-play-btn');
    expect(pb).toContain("color: 'var(--on-accent)'");
    expect(pb).toContain('fill-current ml-0.5');
    expect(css()).not.toContain('.wc-media-play-btn { background:#fff;');
  });

  it('content bottom padding and studio queue clear the capsule footprint', () => {
    expect(css()).toContain('--player-height: 4.5rem;');
    expect(css()).toContain('bottom:calc(var(--player-height) + 1.5rem);');
    expect(src('src/renderer/App.tsx')).toContain('pb-[calc(var(--player-height)_+_0.75rem)]');
  });
});
