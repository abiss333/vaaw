/**
 * Журнал сбоев уровня renderer: синглтон на shared/health.
 * Подписчики (useSyncExternalStore) получают версию счётчика, сам вердикт
 * мемоизируется по версии. Тексты ошибок никуда не утекают — только категории.
 */
import {
  HealthTracker,
  type FailureSignalInput,
  type HealthVerdict,
} from '../../shared/health';

const tracker = new HealthTracker();
const listeners = new Set<() => void>();
let version = 0;
let cachedVersion = -1;
let cachedVerdict: HealthVerdict | null = null;

const notify = (): void => {
  version += 1;
  for (const listener of [...listeners]) listener();
};

export const subscribeHealth = (callback: () => void): (() => void) => {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
};

/** Монотонный номер снимка журнала — стабильный snapshot для useSyncExternalStore. */
export const getHealthVersion = (): number => version;

/** Записать сбой (обычно из showToast с tone='error'). */
export const recordHealthSignal = (input: FailureSignalInput): void => {
  tracker.record(input);
  notify();
};

/** Любой подтверждённый успех данных сбрасывает серию. */
export const clearHealthSignals = (): void => {
  if (tracker.size() === 0) return;
  tracker.clear();
  notify();
};

/** Вердикт по журналу или null, если порог тревоги не достигнут. */
export const getHealthVerdict = (): HealthVerdict | null => {
  if (cachedVersion !== version) {
    cachedVerdict = tracker.verdict();
    cachedVersion = version;
  }
  return cachedVerdict;
};
