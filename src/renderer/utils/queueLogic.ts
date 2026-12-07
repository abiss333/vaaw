/** Queue helpers operate on occurrences, not track IDs: duplicates are valid. */
export function moveQueueItem<T>(items: T[], current: number, from: number, to: number): { items: T[]; current: number } {
  if (from < 0 || to < 0 || from >= items.length || to >= items.length || from === to) return { items, current };
  const next = items.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  const index = current === from ? to : from < current && to >= current ? current - 1 : from > current && to <= current ? current + 1 : current;
  return { items: next, current: index };
}

export function removeQueueItem<T>(items: T[], current: number, index: number): { items: T[]; current: number } {
  if (index < 0 || index >= items.length || index === current) return { items, current };
  return { items: items.filter((_, i) => i !== index), current: index < current ? current - 1 : current };
}

export function excludeQueueItems<T>(items: T[], current: number, matches: (item: T) => boolean): { items: T[]; current: number; removedCurrent: boolean } {
  const removedCurrent = current >= 0 && current < items.length && matches(items[current]);
  const next = items.filter(item => !matches(item));
  if (!removedCurrent) return { items: next, current: items.slice(0, current + 1).filter(item => !matches(item)).length - 1, removedCurrent };
  const followingIndex = items.slice(0, current).filter(item => !matches(item)).length;
  return { items: next, current: followingIndex < next.length ? followingIndex : -1, removedCurrent };
}

export function chooseShuffleNext(length: number, current: number, played: Set<number>, repeatAll: boolean, random: () => number = Math.random): number | null {
  if (length <= 1) return repeatAll && length === 1 ? 0 : null;
  let candidates = Array.from({ length }, (_, i) => i).filter(i => i !== current && !played.has(i));
  if (!candidates.length && repeatAll) {
    played.clear();
    if (current >= 0) played.add(current);
    candidates = Array.from({ length }, (_, i) => i).filter(i => i !== current);
  }
  if (!candidates.length) return null;
  return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
}

export function movedIndex(index: number, from: number, to: number): number {
  return index === from ? to : from < index && to >= index ? index - 1 : from > index && to <= index ? index + 1 : index;
}
