export interface PlaybackEntry {
  trackId: number;
  index: number;
}

export function pickShuffleIndex(
  queueLength: number,
  currentIndex: number,
  playedSet: Set<number>,
  rand: () => number = Math.random
): number {
  if (queueLength <= 1) return 0;

  const candidates: number[] = [];
  for (let i = 0; i < queueLength; i++) {
    if (i !== currentIndex && !playedSet.has(i)) {
      candidates.push(i);
    }
  }

  if (candidates.length === 0) {
    playedSet.clear();
    if (currentIndex >= 0 && currentIndex < queueLength) {
      playedSet.add(currentIndex);
    }
    for (let i = 0; i < queueLength; i++) {
      if (i !== currentIndex) {
        candidates.push(i);
      }
    }
  }

  if (candidates.length === 0) return 0;
  const idx = Math.floor(rand() * candidates.length) % candidates.length;
  return candidates[idx];
}

export interface NavHistoryState<T> {
  entries: T[];
  index: number;
}

export function createNavHistory<T>(initial: T): NavHistoryState<T> {
  return { entries: [initial], index: 0 };
}

export function pushNavHistory<T>(
  state: NavHistoryState<T>,
  next: T,
  isEqual: (a: T, b: T) => boolean,
  maxLength = 60
): NavHistoryState<T> {
  const current = state.entries[state.index];
  if (current && isEqual(current, next)) {
    return state;
  }

  const sliced = state.entries.slice(0, state.index + 1);
  sliced.push(next);
  if (sliced.length > maxLength) {
    const excess = sliced.length - maxLength;
    return {
      entries: sliced.slice(excess),
      index: sliced.length - excess - 1,
    };
  }
  return {
    entries: sliced,
    index: sliced.length - 1,
  };
}

export function stepNavHistory<T>(
  state: NavHistoryState<T>,
  direction: 'back' | 'forward'
): { state: NavHistoryState<T>; target: T | null } {
  if (direction === 'back') {
    if (state.index <= 0) return { state, target: null };
    const nextIdx = state.index - 1;
    return {
      state: { ...state, index: nextIdx },
      target: state.entries[nextIdx] ?? null,
    };
  }
  if (state.index >= state.entries.length - 1) {
    return { state, target: null };
  }
  const nextIdx = state.index + 1;
  return {
    state: { ...state, index: nextIdx },
    target: state.entries[nextIdx] ?? null,
  };
}
