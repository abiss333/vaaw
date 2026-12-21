/**
 * Логика окна «Что нового»: показывать или нет и какое содержимое.
 *
 * Чистые функции (без React/DOM) — покрыты юнит-тестами.
 * Источники данных по приоритету (ТЗ): сначала данные, полученные при обновлении
 * (releaseNotes из UpdateStatus, без дополнительных запросов), затем встроенная статья
 * текущей версии из services/changelog.ts, затем минимальная заготовка
 * «Версия X установлена» со ссылкой на страницу релиза на GitHub (ссылка только открывается
 * внешне — из приложения никаких запросов не делается).
 */
import { getChangelogEntriesBetween, getChangelogEntry, type ChangelogEntry } from './changelog';
import { sanitizeReleaseNotes } from '../../shared/releaseNotes';
import type { UpdateStatus } from '../../shared/update';

/** Ключ localStorage: какая версия была показана пользователю. */
export const WHATS_NEW_STORAGE_KEY = 'driftune-last-seen-version';
const GITHUB_REPO_RELEASES = 'https://github.com/abiss333/vaaw/releases';

/** «Показывать ли окно» по сохранённому значению. Первый запуск — false (только запомнить версию). */
export function shouldShowWhatsNew(lastSeen: string | null, currentVersion: string): boolean {
  if (!currentVersion || !currentVersion.trim()) return false;
  if (!lastSeen || !lastSeen.trim()) return false;
  return lastSeen !== currentVersion;
}

export type WhatsNewView = {
  version: string;
  /** Дата релиза (ISO) или null — показываем, только если пришла в данных обновления. */
  date: string | null;
  /** Страница релиза на GitHub (ссылка открывается во внешнем браузере). */
  releaseUrl: string;
  mode: 'notes' | 'entry' | 'minimal';
  /** Присутствует при mode='notes': санитайзированный markdown-подобный текст (абзацы/списки/жирный). */
  notes: string | null;
  /** Присутствует при mode='entry': встроенная статья changelog. */
  entry: ChangelogEntry | null;
  /**
   * Непросмотренные версии между since (исключительно) и version (исключительно),
   * от новых к старым. Заполняется только при передаче options.since (показ после обновления);
   * при ручном открытии из «О приложении» — всегда пустой массив.
   */
  previousEntries: ChangelogEntry[];
};

export type UpdateStatusLike = Pick<UpdateStatus, 'releaseNotes' | 'releaseUrl' | 'releaseDate'> | null | undefined;

/** Собрать содержимое окна для версии. Всегда возвращает валидный вид (минимальный — всегда доступен офлайн). */
export function resolveWhatsNewView(version: string, status: UpdateStatusLike, options?: { since?: string | null }): WhatsNewView {
  const releaseUrl =
    status?.releaseUrl && /^https:\/\/github\.com\//.test(status.releaseUrl)
      ? status.releaseUrl
      : `${GITHUB_REPO_RELEASES}/tag/v${version}`;
  const date = status?.releaseDate ?? null;

  // Непросмотренные версии между lastSeen и текущей — показываем все, а не только текущую (кумулятивный режим).
  const previousEntries = options?.since !== undefined ? getChangelogEntriesBetween(options.since, version) : [];

  const remote = sanitizeReleaseNotes(status?.releaseNotes);
  if (remote) {
    return { version, date, releaseUrl, mode: 'notes', notes: remote, entry: null, previousEntries };
  }
  const entry = getChangelogEntry(version);
  if (entry) {
    return { version, date, releaseUrl, mode: 'entry', notes: null, entry, previousEntries };
  }
  return { version, date, releaseUrl, mode: 'minimal', notes: null, entry: null, previousEntries };
}

/** Есть ли содержимое для ручного открытия из настроек («Что нового» → заметки текущей версии). */
export function hasWhatsNewContent(version: string, status: UpdateStatusLike): boolean {
  if (sanitizeReleaseNotes(status?.releaseNotes)) return true;
  return getChangelogEntry(version) !== null;
}
