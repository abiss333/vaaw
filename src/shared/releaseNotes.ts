/**
 * Безопасная обработка заметок релиза (недоверенные данные из GitHub или из встроенного changelog).
 *
 * Никакого HTML: теги вычищаются, ссылки не становятся ссылками (URL либо отбрасывается,
 * либо остаётся обычным текстом). Поддерживаются только: абзацы, списки и **жирный**.
 * Длина ограничена RELEASE_NOTES_MAX_LENGTH.
 */

export const RELEASE_NOTES_MAX_LENGTH = 1500;
const MAX_BLOCKS = 60;
const MAX_INLINE_BOLD = 400;

export interface NotesInlineSegment {
  text: string;
  bold: boolean;
}

export type NotesBlock =
  | { type: 'paragraph'; segments: NotesInlineSegment[] }
  | { type: 'list'; items: NotesInlineSegment[][] };

/** Санитайз сырого текста заметок. Возвращает null, если после очистки ничего не осталось. */
export function sanitizeReleaseNotes(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  let text = raw.replace(/\r\n?/g, '\n');
  // HTML-теги выкидываем целиком (их содержимое — тоже текст, команд не выполняем).
  text = text.replace(/<[^>]*>/g, ' ');
  // Markdown-ссылки [text](url) → text; голые URL остаются обычным текстом без автолинка.
  text = text.replace(/\[([^\]]{1,300})\]\(([^)]{1,600})\)/g, '$1');
  // markdown-заголовки превращаем в обычный текст со смысловым выделением — жирным.
  text = text.replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '');
  // Управляющие символы (кроме \n и \t).
  // eslint-disable-next-line no-control-regex
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
  // Таблицы/код-заборы упрощаем до текста.
  text = text.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  if (!text) return null;
  if (text.length > RELEASE_NOTES_MAX_LENGTH) {
    text = `${text.slice(0, RELEASE_NOTES_MAX_LENGTH).trimEnd()}…`;
  }
  return text;
}

/** Разбор inline-разметки: **жирный**. Всё остальное — обычный текст. */
export function parseInlineSegments(text: string): NotesInlineSegment[] {
  const segments: NotesInlineSegment[] = [];
  const pattern = /\*\*([^*]{1,400})\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), bold: false });
    }
    segments.push({ text: match[1].slice(0, MAX_INLINE_BOLD), bold: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), bold: false });
  }
  // Убираем пустые сегменты; на случай отсутствия разметки возвращаем текст как есть.
  const compact = segments.filter((seg) => seg.text.length > 0);
  return compact.length > 0 ? compact : [{ text, bold: false }];
}

const LIST_MARKER = /^[ \t]{0,3}(?:[-*•]|—)[ \t]+(.*)$/;

/**
 * Разобрать заметки в блоки: абзацы и ненумерованные списки.
 * Ссылки и скрипты не выполняются — результат предназначен только для отрисовки как текст.
 */
export function parseReleaseNotes(raw: string | null | undefined): NotesBlock[] {
  const clean = sanitizeReleaseNotes(raw);
  if (!clean) return [];
  const lines = clean.split('\n');
  const blocks: NotesBlock[] = [];
  let paragraphBuffer: string[] = [];
  let listBuffer: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const joined = paragraphBuffer.join(' ').replace(/[ \t]{2,}/g, ' ').trim();
    if (joined) {
      blocks.push({ type: 'paragraph', segments: parseInlineSegments(joined) });
    }
    paragraphBuffer = [];
  };
  const flushList = () => {
    if (listBuffer.length === 0) return;
    blocks.push({
      type: 'list',
      items: listBuffer.map((item) => parseInlineSegments(item.trim())),
    });
    listBuffer = [];
  };

  for (const rawLine of lines) {
    if (blocks.length >= MAX_BLOCKS) break;
    const line = rawLine.trimEnd();
    const listMatch = LIST_MARKER.exec(line);
    if (listMatch && listMatch[1].trim()) {
      flushParagraph();
      listBuffer.push(listMatch[1]);
      continue;
    }
    if (line.trim() === '') {
      flushParagraph();
      flushList();
      continue;
    }
    flushList();
    paragraphBuffer.push(line.trim());
  }
  flushParagraph();
  flushList();
  return blocks.slice(0, MAX_BLOCKS);
}
