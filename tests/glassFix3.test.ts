import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const css = read('src/renderer/styles.css');
const profile = read('src/renderer/components/ProfileView.tsx');

describe('block F: profile banner shows the whole image over a blurred copy', () => {
  it('no gradient mask on the banner (it caused the vertical seam)', () => {
    expect(css).not.toContain('.profile-banner-mask');
    expect(profile).not.toContain('profile-banner-mask');
  });

  it('main layer is object-contain (whole image), underlay is blurred object-cover; height capped', () => {
    expect(profile).not.toContain('from-black/70');
    expect(profile).not.toContain('via-black/25');
    expect(profile).toContain('<div className="relative h-28 @[560px]:h-36 @[1100px]:h-44 overflow-hidden">');
    expect(profile).toContain('blur-xl scale-125 pointer-events-none');
    expect(profile).toContain('imgObjectFit="contain"');
    expect(profile).not.toContain('imgObjectPosition="50% 35%"');
  });

  it('name scales up on wide containers', () => {
    expect(profile).toContain('text-xl @[560px]:text-2xl @[1100px]:text-[2.5rem] font-bold text-white truncate');
  });

  it('stat strip: 1.25rem number + 0.75rem secondary label on one line (0.28.9)', () => {
    expect(profile).toContain('text-xl font-bold text-white tabular-nums leading-tight');
    expect(profile).toContain('truncate text-xs leading-snug text-[color:var(--text-secondary)]');
    expect(profile).not.toContain('text-[10px] leading-snug break-words text-[color:var(--text-muted)]');
    // Одна полоса 3.5rem на широком контейнере, сетка 3×2 на узком.
    expect(profile).toContain('className="profile-stats"');
    expect(css).toContain('.profile-stats-seg { height:3.5rem; }');
    expect(css).toContain('@container (min-width: 900px)');
  });

  it('top/recent sections do not stretch to the neighbour height', () => {
    expect(profile).toContain('<div className="grid grid-cols-1 @[980px]:grid-cols-2 gap-4 items-start">');
  });
});
