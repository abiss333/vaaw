/** Юнит-тесты слияния первой страницы сообщений и политики опроса открытой переписки. */
import { describe, expect, it } from 'vitest';
import {
  applySentMessage,
  extractSentMessage,
  isNearBottom,
  isSameMessage,
  mergeLatestMessages,
  messageSenderId,
  shouldPollMessages,
} from '../src/shared/messageMerge';
import type { ScMessage } from '../src/shared/types';

const stubUser = (id: number) =>
  ({ id, username: 'u', avatar_url: '', permalink_url: '', followers_count: 0, followings_count: 0 }) as never;

const msg = (id: string, sentAt: string, content = `c-${id}`, senderId?: number): ScMessage => ({
  id,
  conversation_id: 'conv',
  content,
  sent_at: sentAt,
  ...(senderId !== undefined ? { sender: stubUser(senderId) } : {}),
});

describe('mergeLatestMessages', () => {
  const base = [
    msg('a', '2026-12-01T10:00:00Z'),
    msg('b', '2026-12-01T10:05:00Z'),
  ];

  it('добавляет только новые сообщения и сортирует стабильно', () => {
    const incoming = [
      msg('c', '2026-12-01T10:09:00Z'),
      msg('b', '2026-12-01T10:05:00Z'), // дубль
      msg('d', '2026-12-01T10:07:00Z'),
    ];
    const { merged, added, changed } = mergeLatestMessages(base, incoming);
    expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'd', 'c']);
    expect(added.map((m) => m.id).sort()).toEqual(['c', 'd']);
    expect(changed).toBe(true);
  });

  it('пустой ответ — список и ссылка не меняются', () => {
    const { merged, added, changed } = mergeLatestMessages(base, []);
    expect(merged).toBe(base);
    expect(added).toEqual([]);
    expect(changed).toBe(false);
  });

  it('ответ только со старыми сообщениями ничего не дублирует', () => {
    const { merged, added, changed } = mergeLatestMessages(base, [
      msg('a', '2026-12-01T10:00:00Z'),
      msg('b', '2026-12-01T10:05:00Z'),
    ]);
    expect(merged.map((m) => m.id)).toEqual(['a', 'b']);
    expect(added).toEqual([]);
    expect(changed).toBe(false);
  });

  it('сохраняет ранее подгруженные старые страницы вне первой', () => {
    const withOlder = [
      msg('old-1', '2026-11-30T09:00:00Z'),
      msg('old-2', '2026-11-30T09:10:00Z'),
      ...base,
    ];
    const { merged } = mergeLatestMessages(withOlder, [msg('c', '2026-12-01T11:00:00Z')]);
    expect(merged.map((m) => m.id)).toEqual(['old-1', 'old-2', 'a', 'b', 'c']);
  });

  it('поглощает собственное оптимистичное сообщение серверным аналогом (id, content, время)', () => {
    const optimistic = msg('local-1700000000000', '2026-12-02T12:00:10Z', 'привет', 100);
    const serverTwin = msg('srv-77', '2026-12-02T12:00:30Z', 'привет', 100);
    const { merged, added, changed } = mergeLatestMessages([...base, optimistic], [serverTwin], 100);
    expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'srv-77']);
    expect(changed).toBe(true);
    expect(added.map((m) => m.id)).toEqual(['srv-77']);
  });

  it('оптимистичное сообщение чужого отправителя с тем же текстом не поглощается', () => {
    const optimistic = msg('local-1700000000000', '2026-12-02T12:00:10Z', 'привет', 100);
    const stranger = msg('srv-88', '2026-12-02T12:00:30Z', 'привет', 200);
    const { merged } = mergeLatestMessages([...base, optimistic], [stranger], 100);
    expect(merged.map((m) => m.id)).toContain('local-1700000000000');
    expect(merged.map((m) => m.id)).toContain('srv-88');
  });

  it('слияние идемпотентно: повторный проход с тем же ответом ничего не меняет', () => {
    const first = mergeLatestMessages(base, [msg('c', '2026-12-01T11:00:00Z')]);
    const second = mergeLatestMessages(first.merged, [msg('c', '2026-12-01T11:00:00Z')]);
    expect(second.changed).toBe(false);
    expect(second.merged.map((m) => m.id)).toEqual(first.merged.map((m) => m.id));
  });

  it('стабильный порядок при равном sent_at — по id', () => {
    const same = '2026-12-01T10:00:00Z';
    const { merged } = mergeLatestMessages(
      [],
      [msg('b', same), msg('a', same), msg('c', same)]
    );
    expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('isNearBottom', () => {
  it('граница порога ~80px включительно', () => {
    expect(isNearBottom(0, 1000, 920, 80)).toBe(true); // ровно 80
    expect(isNearBottom(0, 1000, 919, 80)).toBe(false); // 81
    expect(isNearBottom(500, 1000, 500, 80)).toBe(true); // в самом низу
  });

  it('невалидные числа трактуем как «внизу» (не дублируем плашку)', () => {
    expect(isNearBottom(Number.NaN, 1000, 500)).toBe(true);
    expect(isNearBottom(0, Number.NaN, 500)).toBe(true);
  });
});

describe('shouldPollMessages', () => {
  const gate = { navType: 'messages', windowVisible: true, hasSelection: true, canLoad: true };

  it('опрос только в разделе сообщений, при видимом окне, с выбранным диалогом и доступом к данным', () => {
    expect(shouldPollMessages(gate)).toBe(true);
    expect(shouldPollMessages({ ...gate, navType: 'wave' })).toBe(false);
    expect(shouldPollMessages({ ...gate, windowVisible: false })).toBe(false);
    expect(shouldPollMessages({ ...gate, hasSelection: false })).toBe(false);
    expect(shouldPollMessages({ ...gate, canLoad: false })).toBe(false);
  });
});

describe('messageSenderId', () => {
  it('читает id из sender.id и из хвоста sender_urn', () => {
    expect(messageSenderId({ sender: stubUser(42) })).toBe(42);
    expect(messageSenderId({ sender_urn: 'soundcloud:users:1001' })).toBe(1001);
    expect(messageSenderId({ sender: null, sender_urn: 'garbage' })).toBeNull();
    expect(messageSenderId({})).toBeNull();
  });
});

describe('дедуп блока E (отправитель + текст + ≤3 с)', () => {
  const at = (sec: number) => `2026-12-02T12:00:${String(sec).padStart(2, '0')}Z`;

  it('разные id, один отправитель/текст, 2 с разницы — одно сообщение', () => {
    const a = msg('srv-1', at(10), 'ок', 100);
    const b = msg('srv-2', at(12), 'ок', 100);
    expect(isSameMessage(a, b)).toBe(true);
  });

  it('тот же текст позже 3 с или от другого отправителя — разные сообщения', () => {
    const a = msg('srv-1', at(10), 'ок', 100);
    expect(isSameMessage(a, msg('srv-2', at(14), 'ок', 100))).toBe(false);
    expect(isSameMessage(a, msg('srv-3', at(11), 'ок', 200))).toBe(false);
    expect(isSameMessage(a, msg('srv-4', at(11), 'не ок', 100))).toBe(false);
  });

  it('слияние не добавляет второе сообщение по triple (перезагрузка ленты без дублей)', () => {
    const first = mergeLatestMessages([], [msg('srv-1', at(10), 'привет', 100)], 100);
    const second = mergeLatestMessages(first.merged, [msg('srv-1', at(10), 'привет', 100), msg('srv-9', at(11), 'привет', 100)], 100);
    expect(second.merged.map((m) => m.id)).toEqual(['srv-1']);
  });

  it('extractSentMessage: берёт только реально наше новое сообщение', () => {
    const now = Date.parse('2026-12-02T12:00:30Z');
    const sentAfter = now - 30_000;
    const ours = msg('srv-5', '2026-12-02T12:00:29Z', 'привет', 100);
    expect(extractSentMessage(ours, 100, 'привет', sentAfter)?.id).toBe('srv-5');
    // чужое или старое («устаревший» last_message) отклоняем
    expect(extractSentMessage(msg('srv-6', '2026-12-02T12:00:29Z', 'привет', 200), 100, 'привет', sentAfter)).toBeNull();
    expect(extractSentMessage(msg('srv-7', '2026-12-02T11:00:00Z', 'привет', 100), 100, 'привет', sentAfter)).toBeNull();
    expect(extractSentMessage(msg('srv-8', '2026-12-02T12:00:29Z', 'другой текст', 100), 100, 'привет', sentAfter)).toBeNull();
    expect(extractSentMessage(null, 100, 'привет', sentAfter)).toBeNull();
  });

  it('applySentMessage заменяет локальный пузырёк серверным без дубля', () => {
    const local = msg('local-123-abc', at(10), 'привет', 100);
    const server = msg('srv-77', at(11), 'привет', 100);
    const out = applySentMessage([msg('a', '2026-12-02T11:59:00Z'), msg('b', '2026-12-02T11:59:30Z'), local], server);
    expect(out.map((m) => m.id)).toEqual(['a', 'b', 'srv-77']);
  });
});
