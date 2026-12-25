/**
 * Чистые хелперы страницы трека: выбор даты релиза и разбор tag_list SoundCloud.
 * Без привязки к UI — покрыты юнит-тестами.
 */

/**
 * Дата релиза: `display_date` приоритетнее `created_at`. Пустые/битые значения
 * пропускаются до валидного; если валидной даты нет вовсе — null
 * (блок даты на странице просто не показывается, а не рендерится прочерк).
 */
const okDate = (value?: string | null): string | null => {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  return Number.isNaN(Date.parse(trimmed)) ? null : trimmed;
};

export function pickReleaseDate(track: {
  display_date?: string | null;
  created_at?: string | null;
}): string | null {
  return okDate(track.display_date) ?? okDate(track.created_at);
}

export type TrackDateKind = 'release' | 'upload';
export interface TrackDate {
  /** Исходная строка даты (как пришла из API) — показывать через форматтер локали. */
  date: string;
  kind: TrackDateKind;
  ts: number;
}

/**
 * Единое поле даты для «Последних»: дата релиза приоритетнее даты загрузки;
 * пустое/битое значение пропускается до валидного. Если нет ни того ни другого — null.
 * Вид подписи (release/upload) всегда соответствует фактически выбранному полю.
 */
export function pickTrackDate(track: {
  display_date?: string | null;
  created_at?: string | null;
}): TrackDate | null {
  const release = okDate(track.display_date);
  if (release) return { date: release, kind: 'release', ts: Date.parse(release) };
  const upload = okDate(track.created_at);
  if (upload) return { date: upload, kind: 'upload', ts: Date.parse(upload) };
  return null;
}

/** «Последние»: свежие первыми по единой дате (display_date ?? created_at); записи без дат — в конец, порядок стабилен. */
export function sortByTrackDateDesc<T extends { display_date?: string | null; created_at?: string | null; id?: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const da = pickTrackDate(a)?.ts ?? 0;
    const db = pickTrackDate(b)?.ts ?? 0;
    if (db !== da) return db - da;
    return (a.id ?? 0) - (b.id ?? 0);
  });
}

/**
 * tag_list SoundCloud: токены через пробел, двойные кавычки группируют слова
 * (`phonk "night drive" drift` → ['phonk', 'night drive', 'drift']).
 */
export function parseTagList(tagList?: string | null): string[] {
  if (!tagList) return [];
  const out: string[] = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tagList)) !== null) {
    const token = (m[1] ?? m[2] ?? '').trim();
    if (token) out.push(token);
  }
  return out;
}
