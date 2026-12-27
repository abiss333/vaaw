import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('design refresh: accent volume, compact heroes, frameless rows', () => {
  it('volume slider fills with accent color only (no artwork gradient)', () => {
    const vol = read('src/renderer/components/VolumeSlider.tsx');
    expect(vol).not.toContain('fillGrad');
    expect(vol).not.toContain('palette');
    expect(vol).toContain('background: fillColor');
    const player = read('src/renderer/components/PlayerBar.tsx');
    expect(player).not.toContain('palette={coverPalette}');
  });

  it('collection heroes are compact while the main wave hero stays large', () => {
    expect(existsSync(join(root, 'src/renderer/components/PageHero.tsx'))).toBe(true);
    const hero = read('src/renderer/components/PageHero.tsx');
    expect(hero).toContain('page-hero-title-compact');
    const app = read('src/renderer/App.tsx');
    expect(app).toContain('w-[5.5rem] h-[5.5rem]');
    const wave = read('src/renderer/components/ImmersiveWave.tsx');
    // Главный экран волны не получает compact: единственное вхождение — тип плотности.
    expect(wave.match(/\bcompact\b/g)).toHaveLength(1);
    const css = read('src/renderer/styles.css');
    expect(css).toContain('.app-immersive .app-content h1.page-hero-title { font-size:3.25rem;');
    expect(css).toContain('line-height:1.12');
  });

  it('track rows: hover only, like/repost counters without plates', () => {
    const list = read('src/renderer/components/TrackList.tsx');
    expect(list).not.toContain("'wc-track-row wc-row-border'");
    expect(list).not.toContain('bg-emerald-500/15');
    expect(list).not.toContain('15%, transparent');
    const css = read('src/renderer/styles.css');
    expect(css).toContain('.track-row-opt:hover');
  });

  it('muted text is lighter than the previous token', () => {
    const css = read('src/renderer/styles.css');
    expect(css).toContain('--text-muted: #94949e;');
  });

  it('title bar has no duplicate settings gear; proxy label always visible', () => {
    const tb = read('src/renderer/components/TitleBar.tsx');
    expect(tb).not.toContain('onOpenNetworkSettings');
    expect(tb).toContain('common.directConnection');
  });

  it('compact sidebar nav rows carry tooltips', () => {
    const nav = read('src/renderer/components/NavRow.tsx');
    expect(nav).toContain('<Tooltip label={tooltipLabel}');
  });
});
