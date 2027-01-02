import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

const LOCALES = ['ru', 'en', 'de', 'uk', 'pl', 'fr', 'es'] as const;
const KICKER_KEYS = ['heroPlaylistKicker', 'heroLikesKicker', 'heroHistoryKicker', 'heroFeedKicker'] as const;

describe('glass stage 2: PageHero', () => {
  it('PageHero component exists with pill play + round glass shuffle', () => {
    expect(existsSync(join(root, 'src/renderer/components/PageHero.tsx'))).toBe(true);
    const hero = read('src/renderer/components/PageHero.tsx');
    // Кнопка «Слушать все»: пилюля 2.75rem, акцентный фон, текст --on-accent.
    expect(hero).toContain('h-[2.75rem]');
    expect(hero).toContain('rounded-full');
    expect(hero).toContain('bg-[var(--wc-accent)]');
    expect(hero).toContain('text-[color:var(--on-accent)]');
    // Shuffle: круглая стеклянная кнопка 2.75rem.
    expect(hero).toContain('glass w-[2.75rem] h-[2.75rem] rounded-full');
    // Кикер и заголовок по спеке.
    expect(hero).toContain('tracking-[0.14em]');
    expect(hero).toContain('text-[3.25rem]');
    expect(hero).not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it('hero title scale beats the generic content clamp', () => {
    const css = read('src/renderer/styles.css');
    expect(css).toContain('.app-content h1.page-hero-title { font-size:3.25rem;');
    expect(css).toContain('@container app (min-width: 1280px)');
    expect(css).toContain('--likes-deep: #d92662;');
  });

  it('all collection pages use PageHero with big covers', () => {
    const app = read('src/renderer/App.tsx');
    expect(app).toContain("import { PageHero } from './components/PageHero';");
    for (const key of KICKER_KEYS) {
      expect(app, `App no longer uses ${key}`).not.toContain(`library.${key}`);
    }
    // Компактные обложки разделов 5.5rem с radius-panel и глубокой тенью.
    expect(app).toContain('w-[5.5rem] h-[5.5rem] rounded-[var(--radius-panel)]');
    expect(app).toContain('compact');
    expect(app).toContain('shadow-[0_18px_40px_rgba(0,0,0,0.45)]');
    // «Мои лайки»: градиент акцент → --likes-deep, белое сердце.
    expect(app).toContain('linear-gradient(135deg, var(--wc-accent), var(--likes-deep))');
    expect(app).toContain("t('library.myLikesTitle')");
    expect(app).toContain("t('library.listenAll')");
    expect(app).toContain("t('library.shuffle')");
    // Плейлист: кнопка старта и комментариев сохранены.
    expect(app).toContain("t('library.startPlaylist')");
    expect(app).toContain("t('library.commentsButton')");
  });

  it('wave hero is PageHero with end cover and cosmos preserved', () => {
    const wave = read('src/renderer/components/ImmersiveWave.tsx');
    expect(wave).toContain("import { PageHero } from './PageHero';");
    expect(wave).toContain('coverPosition="end"');
    expect(wave).toContain('wave-hero-cosmos');
    expect(wave).not.toContain("t('library.waveKicker')");
    expect(wave).toContain("t('library.waveTune')");
  });

  it('kicker i18n keys removed from every locale library.json (cleanup)', () => {
    for (const loc of LOCALES) {
      const lib = JSON.parse(read(`src/i18n/locales/${loc}/library.json`)) as Record<string, string>;
      for (const key of KICKER_KEYS) {
        expect(lib[key], `${loc}/${key}`).toBeUndefined();
      }
      expect(lib.listenAll, `${loc}/listenAll`).toBeTruthy();
    }
  });
});

describe('glass stage 2: track rows', () => {
  const list = read('src/renderer/components/TrackList.tsx');

  it('fixed grid columns and row radii/heights', () => {
    expect(list).toContain('grid-cols-[2.5rem_minmax(0,1fr)_6rem_4.5rem_5rem_3.25rem_1.75rem]');
    expect(list).toContain('gap-x-4');
    expect(list).toContain('rounded-[var(--radius-row)]');
    expect(list).toContain("compact ? 'h-[2.75rem]' : 'h-[3.375rem]'");
    // Плотность меняет высоту строки.
    expect(list).toContain('w-9 h-9');
    expect(list).toContain('w-10 h-10');
  });

  it('active row: accent 18% bg, no border', () => {
    expect(list).toContain('color-mix(in srgb, ${accentColor} 18%, transparent)');
    expect(list).not.toContain('color-mix(in srgb, ${accentColor} 45%, transparent)');
  });

  it('rows have no frame: hover highlight only, no border token classes', () => {
    expect(list).not.toContain('wc-track-row wc-row-border');
    expect(list).toContain('track-row-opt');
  });

  it('stats column stays in grid below 560px (visibility, not display)', () => {
    expect(list).toContain('track-row-stats invisible @[560px]:visible');
  });

  it('row glass surface tokens in styles.css', () => {
    const css = read('src/renderer/styles.css');
    const rule = css.slice(css.indexOf('.wc-track-row {'), css.indexOf('.wc-track-row {') + 200);
    expect(rule).toContain('background-color: var(--panel-rows-bg, var(--glass-bg));');
    const hover = css.slice(css.indexOf('.wc-track-row:hover {'), css.indexOf('.wc-track-row:hover {') + 120);
    expect(hover).toContain('background-color: color-mix(in srgb, var(--panel-rows-bg, var(--glass-bg)), #ffffff 3%)');
  });

  it('interactive cells stop propagation (no v1.5 container wrapper)', () => {
    expect(list).not.toContain('track-row-actions');
    expect(list).toContain('e.stopPropagation(); onToggleLike(track);');
    expect(list).toContain('e.stopPropagation(); onToggleRepost(track);');
    // Селекторы регрессионного теста сохранены.
    expect(list).toContain('data-track-like');
    expect(list).toContain('trackListenAria');
  });
});
