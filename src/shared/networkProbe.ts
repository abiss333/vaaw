/**
 * Классификация ошибок проверки сети в понятные причины (RU).
 * Никакого сетевого жаргона: пользователь должен понять, что делать дальше.
 */

export type NetworkProbeSubject = 'direct' | 'proxy';
export interface NetworkProbeFailure {
  /** HTTP-статус ответа, если ответ был получен. */
  status?: number;
  /** Ошибка соединения (нет ответа). */
  error?: unknown;
  /** Таймаут проверки. */
  timedOut?: boolean;
}

const codeOf = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') return code;
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (cause && typeof cause === 'object') {
    const nested = (cause as { code?: unknown }).code;
    if (typeof nested === 'string') return nested;
  }
  return '';
};
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();

const PROXY_UNREACHABLE =
  'Прокси недоступен: проверьте адрес и порт, убедитесь, что прокси запущен.';
const DIRECT_UNREACHABLE =
  'Нет соединения с SoundCloud: проверьте интернет-соединение.';

export function classifyNetworkProbeFailure(
  subject: NetworkProbeSubject,
  failure: NetworkProbeFailure
): string {
  const { status, error, timedOut } = failure;

  if (typeof status === 'number') {
    if (status === 401) {
      return 'SoundCloud отклонил запрос (HTTP 401): сохранённый токен недействителен — нужно войти в SoundCloud заново.';
    }
    if (status === 403) {
      return 'SoundCloud вернул 403: запрос отклонён (блокировка по региону или проверка браузера). Попробуйте другой узел прокси.';
    }
    if (status === 404) {
      return 'SoundCloud вернул 404: адрес запроса не найден. Проверьте, что прокси не переписывает запросы.';
    }
    if (status >= 500) {
      return `SoundCloud сейчас недоступен (HTTP ${status}). Попробуйте позже или смените узел прокси.`;
    }
    return `SoundCloud вернул HTTP ${status}. Попробуйте сменить узел прокси.`;
  }

  const code = codeOf(error);
  const message = messageOf(error);

  if (
    timedOut ||
    /timeout|timed out|etimedout|esockettimedout|econnaborted/.test(code.toLowerCase()) ||
    message.includes('timeout') ||
    message.includes('timed out')
  ) {
    return subject === 'proxy'
      ? 'Прокси не ответил вовремя: проверьте, запущен ли он и не перегружен ли узел.'
      : 'SoundCloud не ответил вовремя. Проверьте интернет-соединение или попробуйте прокси из настроек сети.';
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || message.includes('getaddrinfo')) {
    return subject === 'proxy'
      ? 'Прокси недоступен: не удалось найти адрес (проверьте DNS и что адрес указан верно).'
      : 'Не удалось найти адрес SoundCloud: проверьте интернет-соединение и DNS.';
  }

  if (/cert|tls|ssl|self.signed|certificate/i.test(code) || message.includes('certificate') || message.includes('ssl') || message.includes('tls')) {
    return 'Ошибка проверки сертификата при подключении. Не включайте «allowInsecure» без доверия к провайдеру — лучше смените узел.';
  }

  if (/socks/i.test(message) || (message.includes('rejected') && message.includes('proxy'))) {
    // SOCKS-туннель отклонён: локальный порт может быть открыт, но сервер не работает. Токен тут ни при чём.
    return subject === 'proxy'
      ? 'Прокси отклонил соединение с SoundCloud: локальный порт открыт, но сервер или туннель не работает. Переподключите профиль или смените узел. Это не ошибка токена.'
      : 'Соединение с SoundCloud отклонено: проверьте интернет-соединение. Это не ошибка токена.';
  }

  if (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'EHOSTUNREACH' ||
    code === 'ENETUNREACH' ||
    code === 'UND_ERR_SOCKET' ||
    message.includes('proxy')
  ) {
    return subject === 'proxy' ? PROXY_UNREACHABLE : DIRECT_UNREACHABLE;
  }

  const raw = error instanceof Error ? error.message.trim() : String(error ?? '').trim();
  if (raw) {
    return subject === 'proxy'
      ? `${PROXY_UNREACHABLE} (${raw.slice(0, 120)})`
      : `${DIRECT_UNREACHABLE} (${raw.slice(0, 120)})`;
  }
  return subject === 'proxy' ? PROXY_UNREACHABLE : DIRECT_UNREACHABLE;
}
