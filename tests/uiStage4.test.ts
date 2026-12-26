/**
 * Этап 4 (0.28.8): плеер — капсула 4.5rem, сетка 1fr/auto/1fr, центр
 * flex-колонкой по центру: ряд кнопок 2.25rem (play 2.25, остальные 2),
 * зазор 0.25rem, прогресс 1rem; все кнопки на одной оси. Левый блок:
 * обложка 2.75rem, зазоры 0.5rem. Тултип названия — только при обрезке.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Нормализуем окончания строк: в Windows-чекауте CI файлы с CRLF.
const src = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

describe('stage 4: capsule and center column geometry', () => {
  it('capsule is 4.5rem via the token; grid is 1fr/auto/1fr', () => {
    expect(src('src/renderer/styles.css')).toContain('--player-height: 4.5rem;');
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]');
    expect(pb).toContain('w-[min(440px,36vw)]');
  });

  it('transport column is vertically centered with 0.25rem row gap', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('flex flex-col items-center justify-center gap-1');
    expect(pb).toContain('flex h-9 items-center gap-3');
  });

  it('transport buttons: play 2.25rem, others 2rem, icons per spec', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('w-9 h-9 rounded-full wc-media-play-btn');
    expect(pb).toContain('<Shuffle className="w-4 h-4" />');
    expect(pb).toContain('<Repeat className="w-4 h-4" />');
    expect(pb).toContain('<Repeat1 className="w-4 h-4" />');
    expect(pb).toContain('<SkipBack className="w-[1.125rem] h-[1.125rem] fill-current" />');
    expect(pb).toContain('<SkipForward className="w-[1.125rem] h-[1.125rem] fill-current" />');
  });

  it('progress row is 1rem with fixed-width tabular times', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('flex h-4 w-full items-center gap-2');
    expect(pb).toContain('height={16}');
    expect(pb).toContain('w-10 text-right text-[11px] text-zinc-400 tabular-nums shrink-0');
    expect(pb).toContain('w-10 text-left text-[11px] text-zinc-400 tabular-nums shrink-0');
  });
});

describe('stage 4: left and right blocks share the axis', () => {
  it('cover is 2.75rem and block gaps are 0.5rem', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('player-track justify-self-start flex items-center gap-2 min-w-0');
    expect(pb).toContain('relative w-11 h-11 rounded-xl overflow-hidden');
    expect(pb).toContain('flex items-center gap-2 shrink-0');
  });

  it('title tooltip renders only when the title is truncated', () => {
    const pb = src('src/renderer/components/PlayerBar.tsx');
    expect(pb).toContain('el.scrollWidth > el.clientWidth');
    expect(pb).toContain('titleTruncated ? (');
    expect(pb).toContain('ref={titleRef}');
  });
});
