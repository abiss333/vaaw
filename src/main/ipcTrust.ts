/**
 * Проверка отправителя IPC перед выполнением обработчика: событие должно прийти
 * из webContents главного окна и из рамы с адресом самого приложения.
 * Чистая логика вынесена сюда без привязки к Electron — покрыта тестами;
 * index.ts собирает конкретные значения.
 */
import { isAppOwnUrl, type AppUrlOptions } from '../shared/externalUrl';
import { t } from '../i18n';

export interface SenderLike {
  sender: unknown;
  senderFrame?: { url?: string } | null;
}

export interface TrustedSenderDeps {
  /** webContents главного окна или null, если окна нет. */
  getMainWindowWebContents: () => unknown | null;
  appUrlOptions: () => AppUrlOptions;
}

export function isTrustedSenderEvent(event: SenderLike, deps: TrustedSenderDeps): boolean {
  const contents = deps.getMainWindowWebContents();
  if (!contents) return false;
  if (event.sender !== contents) return false;
  const frameUrl = event.senderFrame?.url;
  if (!frameUrl) return false;
  return isAppOwnUrl(frameUrl, deps.appUrlOptions());
}

export function assertTrustedSender(event: SenderLike, deps: TrustedSenderDeps): void {
  if (!isTrustedSenderEvent(event, deps)) {
    // Адрес рамы в лог не пишем целиком — в нём могут быть параметры.
    const frameHost = (() => {
      try {
        return new URL(event.senderFrame?.url ?? '').hostname.toLowerCase();
      } catch {
        return t('shared.invalidHost');
      }
    })();
    throw new Error(t('shared.untrustedIpcSender', { host: frameHost }));
  }
}
