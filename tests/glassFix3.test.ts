import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const css = read('src/renderer/styles.css');
const profile = read('src/renderer/components/ProfileView.tsx');

describe('glass fix stage 3: profile banner dissolves into the card', () => {
  it('banner mask fades the lower half into transparent (with -webkit-)', () => {
    const rule = css.slice(css.indexOf('.profile-banner-mask {'), css.indexOf('.profile-banner-mask {') + 320);
    expect(rule).toContain('-webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 50%, transparent 100%)');
    expect(rule).toContain('mask-image: linear-gradient(to bottom, #000 0%, #000 50%, transparent 100%)');
  });

  it('no black overlay seam under the banner; mask is on the banner layer', () => {
    expect(profile).not.toContain('from-black/70');
    expect(profile).not.toContain('via-black/25');
    expect(profile).toContain('<div className="profile-banner-mask relative h-28 @[560px]:h-36 @[1100px]:h-44">');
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
