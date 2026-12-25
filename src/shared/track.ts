/**
 * Чистые хелперы страницы трека: выбор даты релиза и разбор tag_list SoundCloud.
 * Без привязки к UI — покрыты юнит-тестами.
 */

/**
 * Дата релиза: `display_date` приоритетнее `created_at`. Пустые/битые значения
 * пропускаются до валидного; если валидной даты нет вовсе — null
 * (блок даты на странице просто не показывается, а не рендерится прочерк).
 */
export function pickReleaseDate(track: {
  display_date?: string | null;
  created_at?: string | null;
}): string | null {
  const ok = (value?: string | null): string | null => {
    if (!value) return null;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    return Number.isNaN(Date.parse(trimmed)) ? null : trimmed;
  };
  return ok(track.display_date) ?? ok(track.created_at);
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
