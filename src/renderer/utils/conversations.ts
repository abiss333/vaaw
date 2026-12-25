import type { ScConversation } from '../../shared/types';

/**
 * Свежие диалоги (страница 1) объединяются с уже загруженными (страницы 2+):
 * обновляем существующие по id и сохраняем те, которых в свежей странице нет
 * (иначе фоновый опрос затирал бы диалоги за пределами первой страницы).
 */
export function mergeConversations(prev: ScConversation[], incoming: ScConversation[]): ScConversation[] {
  if (incoming.length === 0) return prev;
  const byId = new Map<string, ScConversation>();
  for (const conv of prev) byId.set(String(conv.id), conv);
  for (const conv of incoming) byId.set(String(conv.id), conv);
  // Порядок: свежие сверху — как они пришли (last_message отсортирован в API), новинки без даты не теряем.
  const incomingIds = new Set(incoming.map((conv) => String(conv.id)));
  const rest = prev.filter((conv) => !incomingIds.has(String(conv.id)));
  return [...incoming, ...rest].map((conv) => byId.get(String(conv.id)) ?? conv);
}

/** Полная загрузка диалогов со всеми страницами next_href (ограничение — защита от зацикливания). */
export async function fetchAllConversations<C extends { id: string }>(
  fetchPage: (cursor: string | null) => Promise<{ items: C[]; nextHref: string | null }>,
  maxPages = 10
): Promise<C[]> {
  const first = await fetchPage(null);
  const all = [...first.items];
  const seen = new Set(all.map((item) => String(item.id)));
  let next = first.nextHref;
  for (let page = 1; page < maxPages && next; page += 1) {
    const res = await fetchPage(next);
    for (const item of res.items) {
      if (seen.has(String(item.id))) continue;
      seen.add(String(item.id));
      all.push(item);
    }
    next = res.nextHref;
  }
  return all;
}
