import type { NetworkDiagnostics } from './types';

/**
 * Проверка доступности SoundCloud для мастера первого запуска и окна входа.
 * Доступным считаем только честный ответ: сайт отвечает и API отвечает
 * (или клиентский ID валиден). Одного открытого прокси-порта мало.
 */
export function isSoundCloudAvailable(
  diagnostics: NetworkDiagnostics | null | undefined,
): boolean {
  return Boolean(
    diagnostics &&
      diagnostics.webReachable &&
      (diagnostics.apiReachable || diagnostics.clientIdValid === true),
  );
}

export type ConnectionCheckOutcome =
  | { state: 'available'; diagnostics: NetworkDiagnostics }
  | { state: 'unavailable'; diagnostics?: NetworkDiagnostics; error?: string }
  | { state: 'timeout' };

export const CONNECTION_CHECK_TIMEOUT_MS = 35000;

/**
 * Запускает диагностику с понятным таймаутом интерфейса. Таймаут или ошибка
 * вызова дают неуспех, а не «доступен»: успех показываем только по факту
 * ответа SoundCloud.
 */
export async function runConnectionCheck(
  run: () => Promise<NetworkDiagnostics>,
  timeoutMs: number = CONNECTION_CHECK_TIMEOUT_MS,
): Promise<ConnectionCheckOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });
  try {
    const result = await Promise.race([run(), timeout]);
    if (result === 'timeout') return { state: 'timeout' };
    return isSoundCloudAvailable(result)
      ? { state: 'available', diagnostics: result }
      : { state: 'unavailable', diagnostics: result };
  } catch (error) {
    return {
      state: 'unavailable',
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
