/**
 * Этап 5 (0.28.9): компактные блоки информации.
 * Профиль: «О себе» px-4 py-3 с зазором 0.25rem (пустое био чужого не
 * показываем), статистика — полоса 3.5rem / сетка 3×2 <900px, секции
 * треков p-4, шапка 2.25rem, строки 3rem, обложка 2.25rem.
 * Настройки: шапка карточки py-3, строки min-h 3.5rem, панели 1rem.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

describe('stage 5: profile blocks are compact', () => {
  it('About is slim; empty bio hidden for others, hint+CTA for own profile', () => {
    const pv = src('src/renderer/components/ProfileView.tsx');
    expect(pv).toContain('glass rounded-[var(--radius-panel)] px-4 py-3');
    expect(pv).toContain('mt-1 text-sm text-zinc-200 whitespace-pre-line');
    expect(pv).toContain("user.description?.trim() || isOwnProfile ? (");
    expect(pv).toContain("t('profile.aboutEmptyOwn')");
    expect(pv).toContain("t('profile.aboutEmptyCta')");
    expect(pv).toContain('onClick={onEditProfile}');
  });

  it('stats strip: one glass band 3.5rem wide, 3x2 tiles under 900px', () => {
    const css = src('src/renderer/styles.css');
    expect(css).toContain('.profile-stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:0.625rem; }');
    expect(css).toContain('.profile-stats-seg { height:3.5rem; }');
    expect(css).toContain('@container (min-width: 900px)');
    expect(css).toContain('border-width:0 0 0 1px');
    expect(css).toContain('.profile-stats-seg:first-child { border-left-width:0; }');
    const pv = src('src/renderer/components/ProfileView.tsx');
    expect(pv).toContain('className="profile-stats"');
    expect(pv).toContain('profile-stats-seg glass');
  });

  it('top/recent: panel padding 1rem, header 2.25rem, rows 3rem, covers 2.25rem', () => {
    const pv = src('src/renderer/components/ProfileView.tsx');
    expect(pv).not.toContain('p-4 @[560px]:p-5');
    expect(pv).toContain('glass rounded-[var(--radius-panel)] p-4');
    expect(pv).toContain('flex h-9 items-center justify-between gap-3');
    expect(pv).toContain('group flex h-12 items-center gap-3 px-1');
    expect(pv).toContain('relative w-9 h-9 shrink-0');
  });
});

describe('stage 5: settings cards and rows are compact', () => {
  it('card header is py-3 and rows are at least 3.5rem with 1rem panel padding', () => {
    const st = src('src/renderer/components/ImmersiveSettings.tsx');
    expect(st).toContain('gap-4 px-4 py-3 border-b border-white/[0.06]');
    expect(st).toContain('gap-6 px-4 py-3 min-h-[3.5rem]');
    expect(st).not.toContain('px-5');
  });

  it('gallery settings-card demo mirrors the compact rows', () => {
    const g = src('src/renderer/components/UiGallery.tsx');
    expect(g).toContain('gap-6 px-4 py-3 min-h-[3.5rem]');
  });
});
