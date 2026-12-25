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

  // 2. Добавляем только новые id.
  const known = new Set(remaining.map((m) => String(m.id)));
  const added = incoming.filter((m) => !known.has(String(m.id)));

  if (added.length === 0 && consumed.size === 0) {
    return { merged: existing, added: [], changed: false };
  }

  const merged = [...remaining, ...added].sort(
    (a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime() || ID_TIEBREAK(a, b)
  );
  return { merged, added, changed: true };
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
