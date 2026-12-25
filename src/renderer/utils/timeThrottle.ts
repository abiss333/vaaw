/**
 * Троттл с «хвостовым» вызовом: fn исполняется не чаще раза в intervalMs.
 * Первый вызов — сразу; если за интервал пришло ещё много вызовов,
 * по его истечении выполняется ровно один с последними аргументами.
 * Нужен для onTimeUpdate аудио: раз в 250 мс вместо каждого тика — без потери финальной позиции.
 */
export interface TimeThrottled<A extends unknown[]> {
  (...args: A): void;
  /** Немедленно выполнить отложенный хвостовой вызов (если есть). */
  flush: () => void;
  /** Отменить отложенный хвостовой вызов. */
  cancel: () => void;
}

export function createTimeThrottle<A extends unknown[]>(
  fn: (...args: A) => void,
  intervalMs: number
): TimeThrottled<A> {
  let last = 0;
  let trailingTimer: ReturnType<typeof setTimeout> | null = null;
  let trailingArgs: A | null = null;

  const invoke = (args: A) => {
    last = Date.now();
    fn(...args);
  };

  const throttled = ((...args: A) => {
    const now = Date.now();
    const remaining = intervalMs - (now - last);
    if (remaining <= 0) {
      if (trailingTimer) {
        clearTimeout(trailingTimer);
        trailingTimer = null;
        trailingArgs = null;
      }
      invoke(args);
      return;
    }
    trailingArgs = args;
    if (!trailingTimer) {
      trailingTimer = setTimeout(() => {
        trailingTimer = null;
        const pending = trailingArgs;
        trailingArgs = null;
        if (pending) invoke(pending);
      }, remaining);
    }
  }) as TimeThrottled<A>;

  throttled.flush = () => {
    if (trailingTimer) {
      clearTimeout(trailingTimer);
      trailingTimer = null;
    }
    const pending = trailingArgs;
    trailingArgs = null;
    if (pending) invoke(pending);
  };

  throttled.cancel = () => {
    if (trailingTimer) {
      clearTimeout(trailingTimer);
      trailingTimer = null;
    }
    trailingArgs = null;
  };

  return throttled;
}
