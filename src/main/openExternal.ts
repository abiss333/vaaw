/**
 * Единая точка открытия внешних ссылок: только https, без userinfo и управляющих символов.
 * Для «страницы релиза» — дополнительно github.com/abiss333/vaaw.
 */
import { shell } from 'electron';
import { isGitHubReleaseUrl, isSafeExternalUrl } from '../shared/externalUrl';

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '(некорректный адрес)';
  }
}

/** Открыть внешнюю https-ссылку в браузере. Недопустимый адрес — ошибка без URL и параметров. */
export async function safeOpenExternal(url: string): Promise<void> {
  if (!isSafeExternalUrl(url)) {
    const host = hostOf(url);
    console.warn(`[driftune] Внешняя ссылка заблокирована: ${host}`);
    throw new Error(`Недопустимый адрес ссылки (${host}). Открывать можно только https-ссылки`);
  }
  await shell.openExternal(url);
}

/** Открыть страницу релиза: разрешён только github.com/abiss333/vaaw. */
export async function safeOpenReleasePage(url: string): Promise<void> {
  if (!isGitHubReleaseUrl(url)) {
    const host = hostOf(url);
    console.warn(`[driftune] Ссылка на релиз заблокирована: ${host}`);
    throw new Error(`Недопустимый адрес страницы релиза (${host})`);
  }
  await shell.openExternal(url);
}
