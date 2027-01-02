import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const css = read('src/renderer/styles.css');

describe('glass stage 3: dialogs and shared surfaces (styles.css)', () => {
  it('.app-dialog is near-opaque over the window background (блок 1)', () => {
    const rule = css.slice(css.indexOf('.app-dialog {'), css.indexOf('.app-dialog {') + 420);
    expect(rule).toContain('background:color-mix(in srgb, var(--bg-elevated) 94%, transparent)');
    expect(rule).toContain('backdrop-filter:blur(var(--glass-blur))');
    expect(rule).toContain('border:1px solid var(--glass-border)');
    expect(rule).toContain('border-radius:var(--radius-panel)');
  });

  it('immersive overrides defeating glass are gone', () => {
    expect(css).not.toContain('.profile-surface > header { background-color:var(--bg-elevated); }');
    expect(css).not.toContain('.messages-surface > div:nth-child(2) { border-radius:18px; }');
    expect(css).not.toContain('.app-immersive .app-dialog { background:var(--bg-elevated)');
  });

  it('glass-off fallback covers dialogs and studio queue', () => {
    expect(css).toContain('html[data-glass="off"] .app-dialog');
    expect(css).toContain('html[data-glass="off"] .studio-queue');
  });

  it('feed controls: accent button uses --on-accent, second is glass', () => {
    expect(css).toContain('.feed-controls button:first-child { background:var(--wc-accent); color:var(--on-accent); }');
    const feedRule = css.slice(css.indexOf('.feed-controls button:first-child'), css.indexOf('.feed-controls button:first-child') + 420);
    expect(feedRule).not.toContain('#160b02');
    expect(css).toContain('.wc-btn-primary {');
    expect(css.slice(css.indexOf('.wc-btn-primary {'), css.indexOf('.wc-btn-primary {') + 220)).toContain('color:var(--on-accent)');
    const last = css.slice(css.indexOf('.feed-controls button:last-child'), css.indexOf('.feed-controls button:last-child') + 260);
    expect(last).toContain('background:var(--glass-bg)');
    expect(last).toContain('border:1px solid var(--glass-border)');
  });

  it('studio queue panel is glass', () => {
    const idx = css.indexOf('.studio-queue { width:26.25rem');
    const rule = css.slice(idx, idx + 420);
    // Панель плавает поверх контента: сильное стекло из переменной панелей (фолбэк 88% elevated) + blur.
    expect(rule).toContain('background:var(--panel-cards-bg-strong, color-mix(in srgb,var(--bg-elevated) 88%,transparent))');
    expect(rule).toContain('border-left:1px solid var(--glass-border)');
  });
});

describe('glass stage 3: screens', () => {
  it('track page header is PageHero over the old card', () => {
    const tp = read('src/renderer/components/TrackPage.tsx');
    expect(tp).toContain("import { PageHero } from './PageHero';");
    expect(tp).toContain('data-track-page');
    expect(tp).toContain('playAllAriaLabel=');
    expect(tp).toContain("t('library.playTrack')");
    expect(tp).toContain('glass h-[2.75rem] w-[2.75rem] rounded-full');
    expect(tp).toContain('<section className="glass rounded-[var(--radius-panel)] p-5">');
    expect(tp).not.toContain('rounded-3xl border border-white/10 bg-[color-mix');
  });

  it('profile cards are glass panels; stats are glass rows', () => {
    const pv = read('src/renderer/components/ProfileView.tsx');
    expect(pv).toContain('<header className="glass relative overflow-hidden rounded-[var(--radius-panel)]">');
    expect(pv).toContain('<section className="glass rounded-[var(--radius-panel)] px-4 py-3">');
    expect(pv.match(/<section className="glass rounded-\[var\(--radius-panel\)\] p-4">/g)?.length).toBe(2);
    expect(pv).toContain('profile-stats-seg glass');
    expect(pv).not.toContain('bg-[color-mix(in_srgb,var(--wc-accent)_5%,var(--bg-elevated))]');
  });

  it('profile section cards and empty states are glass', () => {
    const ps = read('src/renderer/components/ProfileSectionView.tsx');
    expect(ps).toContain('glass track-row-opt p-3 rounded-[var(--radius-row)]');
    expect(ps).toContain('glass group p-3 rounded-[var(--radius-panel)]');
    expect(ps).toContain('glass flex flex-col items-center justify-center py-14');
    expect(ps).toContain('glass col-span-full py-12');
  });

  it('messages shell is a glass-strong panel', () => {
    const mv = read('src/renderer/components/MessagesView.tsx');
    expect(mv).toContain('glass-strong h-[calc(100vh-340px)] min-h-[380px] flex rounded-[var(--radius-panel)]');
  });

  it('notification rows are glass panels', () => {
    const nv = read('src/renderer/components/NotificationsView.tsx');
    expect(nv).toContain('glass group flex items-center gap-3.5 p-3 rounded-[var(--radius-panel)]');
    expect(nv).toContain('glass flex flex-col items-center justify-center py-16');
  });

  it('track comments card is glass', () => {
    const tc = read('src/renderer/components/TrackComments.tsx');
    expect(tc).toContain('className="glass rounded-[var(--radius-panel)] p-4 sm:p-5"');
  });

  it('settings Card is glass; appearance has no studio side panel anymore (stage C)', () => {
    const sc = read('src/renderer/components/SectionCard.tsx');
    expect(sc).toContain('<section className="glass rounded-[var(--radius-panel)] overflow-hidden">');
    const st = read('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain('<AppearanceSection');
    expect(st).not.toContain('CustomizationModal');
    expect(st).not.toContain('custom-side-panel');
  });

  it('search page input/buttons and discover cards are glass', () => {
    const app = read('src/renderer/App.tsx');
    expect(app).toContain('glass w-full h-11 pl-10 pr-4 rounded-full');
    expect(app).toContain('h-11 px-5 rounded-full hover:brightness-110');
    expect(app).toContain('glass p-3 rounded-[var(--radius-panel)] hover:bg-[color-mix(in_srgb,var(--wc-accent)_14%,transparent)]');
    expect(app.match(/glass group p-3 rounded-\[var\(--radius-panel\)\]/g)?.length).toBe(2);
  });
});

describe('glass stage 3: UiGallery', () => {
  const gallery = read('src/renderer/components/UiGallery.tsx');

  it('replica row follows the stage-2 grid', () => {
    expect(gallery).toContain('grid-cols-[2.5rem_minmax(0,1fr)_6rem_4.5rem_5rem_3.25rem_1.75rem]');
    expect(gallery).toContain('h-[3.375rem] rounded-[var(--radius-row)]');
    expect(gallery).not.toContain('flex items-center gap-3 px-3 py-2 rounded-xl');
  });

  it('gallery sections and replicas use glass material', () => {
    expect(gallery).toContain('className="glass rounded-[var(--radius-panel)] p-5 sm:p-6 space-y-4"');
    expect(gallery).toContain('glass group text-left flex items-center gap-4 rounded-[var(--radius-panel)]');
    expect(gallery).toContain('glass group p-3 rounded-[var(--radius-panel)]');
  });

  it('PageHero demo section exists with locale keys', () => {
    expect(gallery).toContain("import { PageHero } from './PageHero';");
    expect(gallery).toContain('id="page-hero"');
    expect(gallery).toContain("t('demo.gallery.secPageHeroTitle')");
    for (const loc of ['ru', 'en', 'de', 'uk', 'pl', 'fr', 'es'] as const) {
      const demo = JSON.parse(read(`src/i18n/locales/${loc}/demo.json`)) as { gallery: Record<string, string> };
      expect(demo.gallery.secPageHeroTitle, `${loc}/secPageHeroTitle`).toBeTruthy();
      expect(demo.gallery.secPageHeroHint, `${loc}/secPageHeroHint`).toBeTruthy();
    }
  });
});
