import { describe, expect, it } from 'vitest';
import { chooseShuffleNext, excludeQueueItems, moveQueueItem, movedIndex, removeQueueItem } from '../src/renderer/utils/queueLogic';

describe('queue playback invariants', () => {
  it('moves occurrences including duplicate IDs and preserves the current occurrence', () => {
    const items = [{ id: 1, occurrence: 'a' }, { id: 2, occurrence: 'b' }, { id: 1, occurrence: 'c' }, { id: 3, occurrence: 'd' }];
    const result = moveQueueItem(items, 2, 0, 3);
    expect(result.items.map(x => x.occurrence)).toEqual(['b', 'c', 'd', 'a']);
    expect(result.items[result.current].occurrence).toBe('c');
    expect(moveQueueItem(items, 2, 2, 0).current).toBe(0);
    expect(moveQueueItem(items, 2, -1, 0).items).toBe(items);
    expect([0, 1, 2, 3].map(i => movedIndex(i, 0, 3))).toEqual([3, 0, 1, 2]);
    expect([0, 1, 2, 3].map(i => movedIndex(i, 3, 0))).toEqual([1, 2, 3, 0]);
  });
  it('removes only the selected occurrence, keeping the current track stable', () => {
    expect(removeQueueItem(['A', 'B', 'A'], 2, 0)).toEqual({ items: ['B', 'A'], current: 1 });
    expect(removeQueueItem(['A', 'B'], 0, 0)).toEqual({ items: ['A', 'B'], current: 0 });
  });
  it('after excluding the current track advances to the next, never an earlier track', () => {
    expect(excludeQueueItems(['A', 'B', 'C', 'D'], 1, x => x === 'B')).toEqual({ items: ['A', 'C', 'D'], current: 1, removedCurrent: true });
    expect(excludeQueueItems(['A', 'B', 'B', 'D'], 2, x => x === 'B')).toEqual({ items: ['A', 'D'], current: 1, removedCurrent: true });
    expect(excludeQueueItems(['A', 'B'], 1, x => x === 'B')).toEqual({ items: ['A'], current: -1, removedCurrent: true });
    expect(excludeQueueItems(['A', 'B', 'C'], 1, x => x === 'A')).toEqual({ items: ['B', 'C'], current: 0, removedCurrent: false });
  });
  it('ends shuffle when repeat is off and only restarts when repeat all is on', () => {
    const played = new Set([0, 1, 2]);
    expect(chooseShuffleNext(3, 2, played, false)).toBeNull();
    expect([...played]).toEqual([0, 1, 2]);
    expect(chooseShuffleNext(3, 2, played, true, () => 0)).toBe(0);
    expect([...played]).toEqual([2]);
    expect(chooseShuffleNext(1, 0, new Set([0]), false)).toBeNull();
  });
});
