/**
 * Живой предпросмотр студии: чистые helpers (без Web Audio).
 * Проверяем детерминизм ГПСЧ, переходы между демо-треками и форматирование времени.
 */
import { describe, it, expect } from 'vitest';
import {
  STUDIO_DEMO_TRACKS,
  STUDIO_BAR_COUNT,
  formatClock,
  idleBarLevels,
  midiToFreq,
  mulberry32,
  nextDemoIndex,
} from '../src/renderer/services/studioPreviewPlayer';

describe('STUDIO_DEMO_TRACKS', () => {
  it('минимум 2 трека, уникальные id, корректные поля', () => {
    expect(STUDIO_DEMO_TRACKS.length).toBeGreaterThanOrEqual(2);
    const ids = new Set(STUDIO_DEMO_TRACKS.map((t) => t.id));
    expect(ids.size).toBe(STUDIO_DEMO_TRACKS.length);
    for (const t of STUDIO_DEMO_TRACKS) {
      expect(t.title.length).toBeGreaterThan(0);
      expect(t.artistLine.length).toBeGreaterThan(0);
      expect(t.durationSec).toBeGreaterThanOrEqual(60);
      expect(t.bpm).toBeGreaterThanOrEqual(60);
      expect(t.bpm).toBeLessThanOrEqual(160);
      expect(t.seed).not.toBe(0);
    }
  });

  it('STUDIO_BAR_COUNT соответствует превью (46 полос)', () => {
    expect(STUDIO_BAR_COUNT).toBe(46);
  });
});

describe('idleBarLevels', () => {
  it('длина и диапазон [0.2, 0.95]', () => {
    const levels = idleBarLevels(STUDIO_BAR_COUNT);
    expect(levels.length).toBe(STUDIO_BAR_COUNT);
    for (const level of levels) {
      expect(level).toBeGreaterThanOrEqual(0.2);
      expect(level).toBeLessThanOrEqual(0.95);
    }
  });

  it('детерминирована (стабильна между кадрами)', () => {
    const a = idleBarLevels(STUDIO_BAR_COUNT);
    const b = idleBarLevels(STUDIO_BAR_COUNT);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('не плоская: ощутимый разброс высот баров', () => {
    const levels = idleBarLevels(STUDIO_BAR_COUNT);
    let min = Infinity;
    let max = -Infinity;
    for (const level of levels) {
      if (level < min) min = level;
      if (level > max) max = level;
    }
    expect(max - min).toBeGreaterThan(0.25);
  });

  it('0 и 1 бар — не падает', () => {
    expect(idleBarLevels(0).length).toBe(0);
    expect(idleBarLevels(1).length).toBe(1);
  });
});

describe('mulberry32', () => {
  it('детерминирован и в диапазоне [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i += 1) {
      const v = a();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(v).toBe(b());
    }
  });

  it('разные зёрна дают разные последовательности', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toBe(b());
  });
});

describe('midiToFreq', () => {
  it('A4 = 440 Гц', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 6);
  });

  it('октава вверх удваивает частоту', () => {
    expect(midiToFreq(81)).toBeCloseTo(880, 6);
  });
});

describe('formatClock', () => {
  it('mm:ss без ведущего нуля у минут', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(9)).toBe('0:09');
    expect(formatClock(222)).toBe('3:42');
    expect(formatClock(612.7)).toBe('10:12');
  });

  it('мусор → 0:00', () => {
    expect(formatClock(Number.NaN)).toBe('0:00');
    expect(formatClock(-5)).toBe('0:00');
  });
});

describe('nextDemoIndex', () => {
  it('repeat=one — тот же трек', () => {
    expect(nextDemoIndex(1, 3, false, 'one', 0.5)).toBe(1);
  });

  it('shuffle — любой, кроме текущего', () => {
    for (const random of [0, 0.01, 0.37, 0.5, 0.99]) {
      const next = nextDemoIndex(1, 3, true, 'all', random);
      expect(next).not.toBe(1);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(3);
    }
  });

  it('по порядку: следующий трек; на последнем при repeat=off — null (стоп)', () => {
    expect(nextDemoIndex(0, 3, false, 'off', 0)).toBe(1);
    expect(nextDemoIndex(2, 3, false, 'off', 0)).toBeNull();
  });

  it('repeat=all — с последнего переход на первый', () => {
    expect(nextDemoIndex(2, 3, false, 'all', 0)).toBe(0);
  });

  it('пустой список — null', () => {
    expect(nextDemoIndex(0, 0, false, 'all', 0.5)).toBeNull();
  });
});

describe('levelsDifferEnough', () => {
  it('true при выходе любой полосы за epsilon, false если изменения мелкие', async () => {
    const { levelsDifferEnough } = await import('../src/renderer/services/studioPreviewPlayer');
    const base = new Float32Array([0.1, 0.2, 0.08, 0.3]);
    const nearlySame = new Float32Array([0.1, 0.201, 0.08, 0.301]);
    const changed = new Float32Array([0.1, 0.2, 0.09, 0.3]);
    expect(levelsDifferEnough(base, nearlySame)).toBe(false);
    expect(levelsDifferEnough(base, changed)).toBe(true);
    // одинаковый массив и NaN-безопасность граничных значений
    expect(levelsDifferEnough(base, base)).toBe(false);
    expect(levelsDifferEnough(base, new Float32Array([0.1, 0.2, 0.08]))).toBe(true);
  });
});
