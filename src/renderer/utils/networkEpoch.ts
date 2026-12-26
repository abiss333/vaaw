import { useSyncExternalStore } from 'react';

/**
 * «Эпоха сети» (часть 1): монотонный счётчик, который растёт, когда сеть могла
 * измениться к лучшему: статус сети стал connected, событие online, возврат фокуса
 * в окно. ArtworkImage в состоянии failed по смене эпохи пробует загрузиться заново —
 * обложки, умершие до подключения прокси, не остаются заглушками навсегда.
 */
let epoch = 0;
const listeners = new Set<() => void>();

export function getNetworkEpoch(): number {
  return epoch;
}

/** Увеличить эпоху и уведомить подписчиков. Возвращает новое значение. */
export function bumpNetworkEpoch(): number {
  epoch += 1;
  listeners.forEach((listener) => listener());
  return epoch;
}

function subscribeNetworkEpoch(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Текущая эпоха сети; компонент перерендеривается при её смене. */
export function useNetworkEpoch(): number {
  return useSyncExternalStore(subscribeNetworkEpoch, getNetworkEpoch, () => 0);
}

/** Только для тестов: вернуть счётчик к нулю и уведомить подписчиков. */
export function resetNetworkEpochForTests(): void {
  epoch = 0;
  listeners.forEach((listener) => listener());
}
