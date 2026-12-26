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

  it('stat tiles: 1.75rem number, 0.75rem secondary label (contrast tokens)', () => {
    expect(profile).toContain('text-xl @[560px]:text-[1.75rem] font-bold text-white tabular-nums');
    expect(profile).toContain('text-left text-xs leading-snug break-words text-[color:var(--text-secondary)]');
    expect(profile).not.toContain('text-[10px] leading-snug break-words text-[color:var(--text-muted)]');
    // Плитки одной высоты — сетка уже на auto-rows-fr, проверяем, что не сломали.
    expect(profile).toContain('auto-rows-fr');
  });

  it('top/recent sections do not stretch to the neighbour height', () => {
    expect(profile).toContain('<div className="grid grid-cols-1 @[980px]:grid-cols-2 gap-4 items-start">');
  });
});
