import { describe, expect, it } from 'vitest';
import {
  LONG_TRACK_THRESHOLD_MS,
  readLongTrackMemory,
  restoreLongTrackPosition,
  shouldRememberPosition,
  shouldResumeAt,
  writeLongTrackMemory,
  type KeyValueStorage,
} from '../src/shared/longTrackMemory';
import { formatSleepRemaining, sleepTimerDescription } from '../src/shared/sleepTimer';

const fakeStorage = (): KeyValueStorage & { dump: () => Record<string, string> } => {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map),
  };
};

const LONG = LONG_TRACK_THRESHOLD_MS + 5 * 60 * 1000; // 25 минут

describe('long track memory', () => {
  it('only applies to tracks longer than 20 minutes', () => {
    expect(shouldRememberPosition(LONG)).toBe(true);
    expect(shouldRememberPosition(LONG_TRACK_THRESHOLD_MS)).toBe(false);
    expect(shouldRememberPosition(5 * 60 * 1000)).toBe(false);
    expect(shouldRememberPosition(undefined)).toBe(false);
  });

  it('saves and restores a position for a long track', () => {
    const storage = fakeStorage();
    writeLongTrackMemory(storage, 42, 10 * 60 * 1000, LONG, 1_000_000);
    const memory = readLongTrackMemory(storage);
    expect(memory['42'].ms).toBe(10 * 60 * 1000);
    expect(restoreLongTrackPosition(memory, 42, LONG)).toBe(10 * 60 * 1000);
  });

  it('ignores positions under 30s and near the end', () => {
    expect(shouldResumeAt(10_000, LONG)).toBeNull();
    expect(shouldResumeAt(LONG - 20_000, LONG)).toBeNull();
    expect(shouldResumeAt(60_000, LONG)).toBe(60_000);
  });

  it('forgets the position once the track is basically finished', () => {
    const storage = fakeStorage();
    writeLongTrackMemory(storage, 42, 10 * 60 * 1000, LONG, 1_000_000);
    writeLongTrackMemory(storage, 42, LONG - 10_000, LONG, 2_000_000);
    expect(readLongTrackMemory(storage)['42']).toBeUndefined();
  });

  it('does not store anything for short tracks', () => {
    const storage = fakeStorage();
    writeLongTrackMemory(storage, 7, 60_000, 4 * 60 * 1000, 1_000_000);
    expect(readLongTrackMemory(storage)['7']).toBeUndefined();
  });

  it('prunes ancient entries on write', () => {
    const storage = fakeStorage();
    const now = 10_000_000_000;
    for (let i = 0; i < 60; i += 1) {
      writeLongTrackMemory(storage, 1000 + i, 120_000, LONG, now - 100_000 + i);
    }
    // записи старше 90 дней выкидываются
    writeLongTrackMemory(storage, 1, 120_000, LONG, now - 100 * 24 * 60 * 60 * 1000);
    const memory = readLongTrackMemory(storage);
    expect(Object.keys(memory).length).toBeLessThanOrEqual(50);
    expect(memory['1']).toBeUndefined();
  });

  it('survives corrupted storage content', () => {
    const storage = fakeStorage();
    storage.setItem('driftune-long-track-positions', 'not json');
    expect(readLongTrackMemory(storage)).toEqual({});
  });
});

describe('sleep timer helpers', () => {
  it('formats remaining time', () => {
    expect(formatSleepRemaining(15 * 60 * 1000)).toBe('15:00');
    expect(formatSleepRemaining(65_000)).toBe('01:05');
    expect(formatSleepRemaining(3_725_000)).toBe('1:02:05');
    expect(formatSleepRemaining(-1000)).toBe('00:00');
  });

  it('describes the setting', () => {
    expect(sleepTimerDescription(null)).toBe('Таймер сна выключен');
    expect(sleepTimerDescription('track')).toBe('Остановить после окончания трека');
    expect(sleepTimerDescription(30)).toBe('Остановить через 30 мин');
  });
});
