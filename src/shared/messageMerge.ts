/**
 * «Живые» сообщения: слияние первой страницы с уже загруженным списком,
 * распознавание «дна» скролла и политика опроса открытой переписки.
 * Чистые функции без побочных эффектов — покрыты юнит-тестами.
 */
import type { ScMessage } from './types';

/** Сторона-отправитель сообщения (sender.id либо хвост sender_urn). */
export function messageSenderId(msg: Pick<ScMessage, 'sender' | 'sender_urn'>): number | null {
  if (msg.sender?.id !== undefined && msg.sender?.id !== null) {
    const id = Number(msg.sender.id);
    if (Number.isFinite(id)) return id;
  }
  if (msg.sender_urn) {
    const parts = String(msg.sender_urn).split(':');
    const last = Number(parts[parts.length - 1]);
    if (Number.isFinite(last)) return last;
  }
  return null;
}

const ID_TIEBREAK = (a: ScMessage, b: ScMessage): number => String(a.id).localeCompare(String(b.id));

export interface MergeMessagesResult {
  /** Полный список (старые страницы сохранены, дублей нет, порядок стабилен). */
  merged: ScMessage[];
  /** Сообщения, которых раньше не было в `existing` — кандидаты на уведомление «новые сообщения». */
  added: ScMessage[];
  /** true, если список реально изменился (для пропуска лишних ре-рендеров и скролла). */
  changed: boolean;
}

const OPTIMISTIC_ID = /^local-/;

/**
 * Слияние первой страницы (свежие сообщения с сервера) с уже загруженным списком:
 *  - ранее подгруженные старые страницы не трогаем;
 *  - сообщение с id, который уже есть, не дублируем;
 *  - собственное оптимистично вставленное сообщение (id «local-…») поглощается
 *    серверным аналогом (то же content, отправка в пределах 5 минут) — остаётся
 *    серверная версия с настоящим id;
 *  - порядок стабилен: sent_at, при равенстве — id.
 */
export function mergeLatestMessages(
  existing: ScMessage[],
  incoming: ScMessage[],
  myUserId?: number | null
): MergeMessagesResult {
  if (!incoming.length) {
    return { merged: existing, added: [], changed: false };
  }

  // 1. Поглощаем локальные оптимистичные сообщения серверными аналогами.
  const consumed = new Set<string>();
  const mine = myUserId == null ? null : Number(myUserId);
  const remaining = existing.filter((item) => {
    if (!OPTIMISTIC_ID.test(String(item.id))) return true;
    const twin = incoming.find((srv) => {
      if (String(srv.id) === String(item.id)) return false;
      if (srv.content !== item.content) return false;
      const dt = Math.abs(new Date(srv.sent_at).getTime() - new Date(item.sent_at).getTime());
      if (dt > 5 * 60 * 1000) return false;
      const srvSender = messageSenderId(srv);
      const itemSender = messageSenderId(item);
      if (mine !== null && srvSender !== null && Number(srvSender) !== mine) return false;
      if (mine !== null && itemSender !== null && Number(itemSender) !== mine) return false;
      return true;
    });
    if (twin) {
      consumed.add(String(item.id));
      return false;
    }
    return true;
  });

  // 2. Дедуп существующего списка (блок E): стабильный инвариант «без дублей» на любом слиянии.
  const dedupedRemaining = dedupeMessages(remaining);

  // 3. Добавляем только сообщения, которых ещё нет: ни по id, ни по triple (отправитель, текст, ≤3 с).
  const known = new Set(dedupedRemaining.map((m) => String(m.id)));
  const seenIncoming = new Set<string>();
  const added: ScMessage[] = [];
  for (const srv of incoming) {
    const key = String(srv.id);
    if (known.has(key) || seenIncoming.has(key)) continue;
    if (dedupedRemaining.some((m) => isSameMessage(m, srv))) continue;
    if (added.some((m) => isSameMessage(m, srv))) continue;
    seenIncoming.add(key);
    added.push(srv);
  }

  if (added.length === 0 && consumed.size === 0 && dedupedRemaining.length === existing.length) {
    return { merged: existing, added: [], changed: false };
  }

  const merged = [...dedupedRemaining, ...added].sort(byTimeThenId);
  return { merged, added, changed: true };
}

/** Окно дедупа по triple (отправитель, текст, время) в миллисекундах (блок E). */
export const MESSAGE_DEDUP_WINDOW_MS = 3_000;

const timeOf = (m: ScMessage): number => new Date(m.sent_at).getTime();
const byTimeThenId = (a: ScMessage, b: ScMessage): number =>
  timeOf(a) - timeOf(b) || ID_TIEBREAK(a, b);

/**
 * Одно ли это физическое сообщение (блок E): совпадает серверный id
 * ИЛИ совпадают отправитель + текст + время в пределах 3 секунд.
 * Оптимистичные id («local-…») по id не равны никогда — только по triple.
 * Компромисс по ТЗ: два подряд одинаковых текста одного отправителя с интервалом
 * ≤3 с считаются одним сообщением при слиянии.
 */
export function isSameMessage(a: ScMessage, b: ScMessage): boolean {
  const aId = String(a.id);
  const bId = String(b.id);
  if (aId === bId && !OPTIMISTIC_ID.test(aId)) return true;
  const aSender = messageSenderId(a);
  const bSender = messageSenderId(b);
  if (aSender === null || bSender === null || aSender !== bSender) return false;
  if ((a.content ?? '').trim() !== (b.content ?? '').trim()) return false;
  const dt = Math.abs(timeOf(a) - timeOf(b));
  return Number.isFinite(dt) && dt <= MESSAGE_DEDUP_WINDOW_MS;
}

/**
 * Без дублей на любом слиянии (блок E): серверные версии приоритетнее оптимистичных.
 * Порядок не навязываем — вызывающий сортирует по sent_at.
 */
export function dedupeMessages(list: ScMessage[]): ScMessage[] {
  const server = list.filter((m) => !OPTIMISTIC_ID.test(String(m.id)));
  const local = list.filter((m) => OPTIMISTIC_ID.test(String(m.id)));
  const kept: ScMessage[] = [];
  for (const m of [...server, ...local]) {
    if (!kept.some((k) => isSameMessage(k, m))) kept.push(m);
  }
  return kept;
}

/**
 * Ответ POST /conversations нельзя доверять вслепую (блок E, п.3): last_message
 * берём за пузырёк отправленного ТОЛЬКО если это реально наше сообщение:
 * текст совпадает с отправленным, отправитель — мы (если известен),
 * sent_at не раньше момента отправки (минус допуск на часы).
 */
export function extractSentMessage(
  lastMessage: ScMessage | null | undefined,
  myUserId: number | null | undefined,
  expectedContent: string,
  sentAfterMs: number
): ScMessage | null {
  if (!lastMessage) return null;
  if ((lastMessage.content ?? '').trim() !== expectedContent.trim()) return null;
  const sender = messageSenderId(lastMessage);
  const mine = myUserId == null ? null : Number(myUserId);
  if (mine !== null && sender !== null && sender !== mine) return null;
  const ts = Date.parse(lastMessage.sent_at);
  if (Number.isFinite(ts) && ts < sentAfterMs) return null;
  return lastMessage;
}

/**
 * Встраивает подтверждённое сервером сообщение в ленту открытой переписки:
 * локальный близнец (или любой дубль по isSameMessage) заменяется серверной версией,
 * остальной список дедупится и сортируется стабильно.
 */
export function applySentMessage(existing: ScMessage[], sent: ScMessage): ScMessage[] {
  const without = existing.filter(
    (m) => String(m.id) !== String(sent.id) && !isSameMessage(m, sent)
  );
  return dedupeMessages([...without, sent]).sort(byTimeThenId);
}

/** Пользователь «внизу» ленты (порог в пикселях): тогда автоскролл уместен. */
export function isNearBottom(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  thresholdPx = 80
): boolean {
  if (!Number.isFinite(scrollTop) || !Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight)) {
    return true;
  }
  return scrollHeight - scrollTop - clientHeight <= thresholdPx;
}

export interface PollMessagesGate {
  /** Раздел навигации (опрос имеет смысл только в «Сообщениях»). */
  navType: string;
  /** document.visibilityState === 'visible'. */
  windowVisible: boolean;
  /** Выбран диалог (нечего опрашивать). */
  hasSelection: boolean;
  /** Доступ к данным аккаунта (вошли или демо). */
  canLoad: boolean;
}

/** Опрашиваем открытую переписку только когда раздел активен, окно видимо и есть что опрашивать. */
export function shouldPollMessages(gate: PollMessagesGate): boolean {
  return gate.navType === 'messages' && gate.windowVisible && gate.hasSelection && gate.canLoad;
}
