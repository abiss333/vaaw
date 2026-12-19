/**
 * Сохранение/восстановление состояния плеера: очередь, лимит ~200,
 * повреждённые данные, очистка, настройка «Запоминать очередь и позицию».
 */
import { describe, expect, it } from 'vitest';
import {
  buildPlayerState,
  capQueueWindow,
  clearPlayerState,
  parsePlayerState,
  persistedToScTrack,
  PLAYER_STATE_LIMIT,
  PLAYER_STATE_STORAGE_KEY,
  readPlayerState,
  shouldResumePlayerState,
  writePlayerState,
  type KeyValueStorage,
} from '../src/shared/playerState';
import type { ScTrack } from '../src/shared/types';

const fakeStorage = (): KeyValueStorage & { dump: () => Record<string, string> } => {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map),
  };
};

const makeTrack = (id: number, overrides: Partial<ScTrack> = {}): ScTrack => ({
  id,
  urn: `soundcloud:tracks:${id}`,
  title: `Трек ${id}`,
  permalink_url: `https://soundcloud.com/demo/track-${id}`,
  artwork_url: `https://i1.sndcdn.com/artworks-${id}.jpg`,
  duration: 180_000 + id,
  user: { id: 1000 + id, username: `artist${id}` },
  ...overrides,
});

describe('buildPlayerState / parsePlayerState — круг', () => {
  it('сохраняет и восстанавливает очередь, позицию и режимы', () => {
    const queue = [makeTrack(1), makeTrack(2), makeTrack(3)];
    const snapshot = buildPlayerState(queue, 1, 95_000, 'all', true);
    expect(snapshot).not.toBeNull();
    const raw = JSON.stringify(snapshot);
    const parsed = parsePlayerState(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.queue.map((t) => t.id)).toEqual([1, 2, 3]);
    expect(parsed?.index).toBe(1);
    expect(parsed?.positionMs).toBe(95_000);
    expect(parsed?.repeat).toBe('all');
    expect(parsed?.shuffle).toBe(true);
  });

  it('восстанавливает очередь в ScTrack без ссылок на потоки', () => {
    const snapshot = buildPlayerState([makeTrack(7)], 0, 1_000, 'off', false)!;
    const parsed = parsePlayerState(JSON.stringify(snapshot))!;
    const track = persistedToScTrack(parsed.queue[0]);
    expect(track.id).toBe(7);
    expect(track.title).toBe('Трек 7');
    expect(track.user.username).toBe('artist7');
    expect('media' in track).toBe(false);
    expect('stream_url' in track).toBe(false);
  });

  it('очередь длиннее лимита обрезается окном вокруг текущего трека', () => {
    const queue = Array.from({ length: 350 }, (_, i) => makeTrack(i + 1));
    const snapshot = buildPlayerState(queue, 300, 10_000, 'off', false)!;
    expect(snapshot.queue).toHaveLength(PLAYER_STATE_LIMIT);
    const current = snapshot.queue[snapshot.index];
    expect(current.id).toBe(301);
  });

  it('позиция рядом с кончиком трека сбрасывается, доигранный трек начнётся сначала', () => {
    const queue = [makeTrack(5)]; // duration = 180_005
    const snapshot = buildPlayerState(queue, 0, 179_600, 'one', false)!;
    expect(snapshot.positionMs).toBe(179_600); // buildPlayerState хранит как есть…
    const parsed = parsePlayerState(JSON.stringify(snapshot))!;
    expect(parsed.positionMs).toBe(0); // …а чтение учитывает «почти доиграл»
  });

  it('индекс вне очереди / пустая очередь → null', () => {
    expect(buildPlayerState([], 0, 0, 'off', false)).toBeNull();
    expect(buildPlayerState([makeTrack(1)], 5, 0, 'off', false)).toBeNull();
    expect(buildPlayerState([makeTrack(1)], -1, 0, 'off', false)).toBeNull();
  });

  it('невалидный текущий трек отбрасывает всё состояние', () => {
    const queue = [makeTrack(1), makeTrack(2, { title: '' })];
    expect(buildPlayerState(queue, 1, 0, 'off', false)).toBeNull();
  });

  it('битые треки в середине очереди отбрасываются с пересчётом индекса', () => {
    const queue = [makeTrack(1), makeTrack(2, { user: { id: Number.NaN, username: '' } }), makeTrack(3)];
    const snapshot = buildPlayerState(queue, 2, 0, 'off', false)!;
    expect(snapshot.queue.map((t) => t.id)).toEqual([1, 3]);
    expect(snapshot.index).toBe(1);
  });
});

describe('parsePlayerState — устойчивость к повреждённым данным', () => {
  it('невалидный JSON → null', () => {
    expect(parsePlayerState('not json')).toBeNull();
    expect(parsePlayerState('')).toBeNull();
    expect(parsePlayerState(null)).toBeNull();
    expect(parsePlayerState(undefined)).toBeNull();
  });

  it('версия ≠ 1 → null', () => {
    expect(parsePlayerState(JSON.stringify({ version: 2, queue: [makeTrack(1)], index: 0 }))).toBeNull();
  });

  it('очередь не массив / все записи битые → null', () => {
    expect(parsePlayerState(JSON.stringify({ version: 1, queue: 'x', index: 0 }))).toBeNull();
    expect(parsePlayerState(JSON.stringify({ version: 1, queue: [{ id: -1 }], index: 0 }))).toBeNull();
  });

  it('мусорные записи очереди выкидываются, остальные выживают', () => {
    const valid = {
      version: 1,
      savedAt: Date.now(),
      index: 2,
      positionMs: 42_000,
      repeat: 'one',
      shuffle: true,
      queue: [
        { id: 1, title: 'A', artwork_url: null, duration: 100_000, user: { id: 11, username: 'a' } },
        { id: 'boom', title: 'broken' },
        { id: 3, title: 'C', artwork_url: 'https://i1.sndcdn.com/x.jpg', duration: 120_000, user: { id: 13, username: 'c' } },
      ],
    };
    const parsed = parsePlayerState(JSON.stringify(valid));
    expect(parsed).not.toBeNull();
    expect(parsed?.queue.map((t) => t.id)).toEqual([1, 3]);
    expect(parsed?.positionMs).toBe(42_000);
    expect(parsed?.repeat).toBe('one');
    expect(parsed?.shuffle).toBe(true);
    // индекс 2 за пределами выжившей очереди — зажимается к последнему
    expect(parsed?.index).toBe(1);
  });

  it('режим повтора/перемешивания с мусорными значениями заменяются безопасными', () => {
    const raw = {
      version: 1,
      savedAt: 1,
      index: 0,
      positionMs: -5000,
      repeat: 'sometimes',
      shuffle: 'yes',
      queue: [{ id: 1, title: 'A', artwork_url: null, duration: 90_000, user: { id: 1, username: 'a' } }],
    };
    const parsed = parsePlayerState(JSON.stringify(raw))!;
    expect(parsed.repeat).toBe('off');
    expect(parsed.positionMs).toBe(0);
    expect(parsed.shuffle).toBe(true);
  });

  it('queue > лимита при чтении тоже обрезается', () => {
    const queue = Array.from({ length: 260 }, (_, i) => ({
      id: i + 1,
      title: `T${i + 1}`,
      artwork_url: null,
      duration: 60_000,
      user: { id: i + 1, username: `u${i + 1}` },
    }));
    const raw = { version: 1, savedAt: 1, index: 250, positionMs: 0, repeat: 'off', shuffle: false, queue };
    const parsed = parsePlayerState(JSON.stringify(raw))!;
    expect(parsed.queue.length).toBeLessThanOrEqual(PLAYER_STATE_LIMIT);
    expect(parsed.index).toBeLessThan(parsed.queue.length);
  });
});

describe('хранилище (localStorage-подобное)', () => {
  it('write → read → clear', () => {
    const storage = fakeStorage();
    const snapshot = buildPlayerState([makeTrack(9)], 0, 12_000, 'all', false)!;
    writePlayerState(storage, snapshot);
    expect(storage.getItem(PLAYER_STATE_STORAGE_KEY)).toBeTruthy();
    const restored = readPlayerState(storage);
    expect(restored?.queue[0]?.id).toBe(9);
    expect(restored?.positionMs).toBe(12_000);
    clearPlayerState(storage);
    expect(readPlayerState(storage)).toBeNull();
  });

  it('битый JSON в хранилище читается как null', () => {
    const storage = fakeStorage();
    storage.setItem(PLAYER_STATE_STORAGE_KEY, '{broken');
    expect(readPlayerState(storage)).toBeNull();
  });
});

describe('shouldResumePlayerState / capQueueWindow', () => {
  it('по умолчанию включено; выключается только явным false', () => {
    expect(shouldResumePlayerState(undefined)).toBe(true);
    expect(shouldResumePlayerState(null)).toBe(true);
    expect(shouldResumePlayerState({})).toBe(true);
    expect(shouldResumePlayerState({ rememberPlayerState: true })).toBe(true);
    expect(shouldResumePlayerState({ rememberPlayerState: false })).toBe(false);
  });

  it('capQueueWindow сохраняет текущий элемент и ограничивает размер', () => {
    const items = Array.from({ length: 500 }, (_, i) => i);
    const capped = capQueueWindow(items, 250);
    expect(capped.items.length).toBe(PLAYER_STATE_LIMIT);
    expect(capped.items[capped.index]).toBe(250);
    const head = capQueueWindow(items, 3);
    expect(head.index).toBe(3);
    expect(head.items[0]).toBe(0);
  });
});
