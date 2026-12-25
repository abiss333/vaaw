/** Регрессии Этапа 3 (пункт 12): троттл React-state позиции воспроизведения. */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createTimeThrottle } from '../src/renderer/utils/timeThrottle';

describe('createTimeThrottle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('первый вызов выполняется сразу', () => {
    const fn = vi.fn();
    const throttled = createTimeThrottle(fn, 250);
    throttled(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith(1);
  });

  it('вызовы внутри интервала схлопываются в один хвостовой с последними аргументами', () => {
    const fn = vi.fn();
    const throttled = createTimeThrottle(fn, 250);
    throttled(1);
    vi.advanceTimersByTime(50); throttled(2);
    vi.advanceTimersByTime(50); throttled(3);
    vi.advanceTimersByTime(50); throttled(4);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(250);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(4);
  });

  it('после интервала снова ведёт себя ведущим вызовом', () => {
    const fn = vi.fn();
    const throttled = createTimeThrottle(fn, 250);
    throttled(1);
    vi.advanceTimersByTime(300);
    throttled(2);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(2);
  });

  it('flush догоняет отложенный вызов немедленно, cancel — отменяет', () => {
    const fn = vi.fn();
    const a = createTimeThrottle(fn, 250);
    a(1); a(2);
    a.flush();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(2);

    const b = createTimeThrottle(fn, 250);
    b('x'); b('y');
    b.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(3); // последним был flush: 'x' один раз
  });

  it('на сетке тиков 150 мс за 10 секунд — не более 41 коммита вместо 66', () => {
    const fn = vi.fn();
    const throttled = createTimeThrottle(fn, 250);
    for (let t = 0; t < 10_000; t += 150) {
      throttled(t, 1);
      vi.advanceTimersByTime(150);
    }
    vi.advanceTimersByTime(500);
    const calls = fn.mock.calls.length;
    expect(calls).toBeLessThanOrEqual(41);
    expect(calls).toBeGreaterThanOrEqual(30);
  });
});
