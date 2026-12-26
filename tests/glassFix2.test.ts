import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const css = read('src/renderer/styles.css');

describe('glass fix stage 2: one shell rhythm', () => {
  it('--shell-gap is the single frame gap token', () => {
    expect(css).toContain('--shell-gap: 0.75rem;');
    expect(css).toContain('--titlebar-height: 3rem;');
    expect(css).toContain('--app-inline-pad: var(--shell-gap);');
    expect(css.match(/--app-inline-pad:/g)?.length).toBe(1);
    expect(css).not.toContain('--app-inline-pad: 1rem');
    expect(css).not.toContain('--app-inline-pad: 1.5rem');
  });

  it('player height fits controls + waveform inside the capsule', () => {
    // Этап 4 (0.28.8): капсула снова 4.5rem, центр перемерян —
    // кнопки 36px + зазор 4px + прогресс 16px = 56px < 72px, отступы равны сверху и снизу.
    expect(css).toContain('--player-height: 4.5rem;');
    const player = read('src/renderer/components/PlayerBar.tsx');
    expect(player).toContain('<WaveformBar');
    expect(player).toContain('height={16}');
    expect(player).toContain('player-transport min-w-0 w-[min(440px,36vw)] flex flex-col items-center justify-center gap-1');
  });

  it('frame pieces use --shell-gap (no doubled margins between panels)', () => {
    const sidebar = read('src/renderer/components/Sidebar.tsx');
    expect(sidebar).toContain("'m-[var(--shell-gap)] shrink-0 '");
    expect(sidebar).toContain('left-[var(--shell-gap)]');
    expect(sidebar).toContain('top-[calc(var(--titlebar-height)_+_var(--shell-gap))]');
    expect(sidebar).toContain('bottom-[calc(var(--player-height)_+_var(--shell-gap)*2)]');
    const player = read('src/renderer/components/PlayerBar.tsx');
    expect(player).toContain('mx-[var(--shell-gap)] mb-[var(--shell-gap)]');
    expect(player).not.toContain('m-[0.75rem]');
    const title = read('src/renderer/components/TitleBar.tsx');
    expect(title).toContain('h-[var(--titlebar-height)]');
  });

  it('track title and buttons keep at least shell-gap breathing room', () => {
    const player = read('src/renderer/components/PlayerBar.tsx');
    expect(player).toContain('player-track justify-self-start flex items-center gap-2 min-w-0');
    expect(player).toContain('<div className="flex items-center gap-2 shrink-0">');
    expect(player).not.toContain('gap-0.5 shrink-0');
  });

  it('content column is wider: no empty strip next to the sidebar', () => {
    const app = read('src/renderer/App.tsx');
    expect(app).toContain('max-w-[1680px] mx-auto space-y-6 pb-8');
    expect(app).not.toContain('max-w-[1440px]');
  });
});
