/**
 * Классификация ошибок проверки сети в понятные причины.
 * Никакого сетевого жаргона: пользователь должен понять, что делать дальше.
 */
import { t } from '../i18n';

export type NetworkProbeSubject = 'direct' | 'proxy';
export interface NetworkProbeFailure {
  /** HTTP-статус ответа, если ответ был получен. */
  status?: number;
  /** Ошибка соединения (нет ответа). */
  error?: unknown;
  /** Таймаут проверки. */
  timedOut?: boolean;
}

/** Код операционной ошибки сети (включая вложенный cause): ENETUNREACH, ENOTFOUND… */
export const networkErrorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string') return code;
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (cause && typeof cause === 'object') {
    const nested = (cause as { code?: unknown }).code;
    if (typeof nested === 'string') return nested;
  }
  // https-proxy-agent/socks-proxy-agent иногда кладут код в message — вытаскиваем из текста.
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/\b(ENETUNREACH|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|EPIPE)\b/i);
  return match ? match[1].toUpperCase() : '';
};
const codeOf = networkErrorCode;

/**
 * «Переходные» ошибки переключения сети: ОС ещё применяет новый маршрут/DNS,
 * старые сокеты умирают. В первые секунды после apply это норма — не повод для ошибки.
 */
export const TRANSITIONAL_NETWORK_CODES: ReadonlySet<string> = new Set([
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNRESET',
]);

export const isTransitionalNetworkError = (error: unknown): boolean => {
  const code = networkErrorCode(error).toUpperCase();
  return TRANSITIONAL_NETWORK_CODES.has(code);
};

export const isTransitionalNetworkCode = (code: string | undefined | null): boolean =>
  Boolean(code) && TRANSITIONAL_NETWORK_CODES.has(String(code).toUpperCase());
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase();

const PROXY_UNREACHABLE = () => t('network.probe.proxyUnreachable');
const DIRECT_UNREACHABLE = () => t('network.probe.directUnreachable');

export function classifyNetworkProbeFailure(
  subject: NetworkProbeSubject,
  failure: NetworkProbeFailure
): string {
  const { status, error, timedOut } = failure;

  if (typeof status === 'number') {
    if (status === 401) {
      return t('network.probe.http401');
    }
    if (status === 403) {
      return t('network.probe.http403');
    }
    if (status === 404) {
      return t('network.probe.http404');
    }
    if (status >= 500) {
      return t('network.probe.http5xx', { status });
    }
    return t('network.probe.httpOther', { status });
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
      ? t('network.probe.proxyTimeout')
      : t('network.probe.directTimeout');
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || message.includes('getaddrinfo')) {
    return subject === 'proxy'
      ? t('network.probe.proxyDns')
      : t('network.probe.directDns');
  }

  if (/cert|tls|ssl|self.signed|certificate/i.test(code) || message.includes('certificate') || message.includes('ssl') || message.includes('tls')) {
    return t('network.probe.certError');
  }

  if (/socks/i.test(message) || (message.includes('rejected') && message.includes('proxy'))) {
    // SOCKS-туннель отклонён: локальный порт может быть открыт, но сервер не работает. Токен тут ни при чём.
    return subject === 'proxy'
      ? t('network.probe.proxyRejected')
      : t('network.probe.directRejected');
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
    return subject === 'proxy' ? PROXY_UNREACHABLE() : DIRECT_UNREACHABLE();
  }

  const raw = error instanceof Error ? error.message.trim() : String(error ?? '').trim();
  if (raw) {
    return subject === 'proxy'
      ? `${PROXY_UNREACHABLE()} (${raw.slice(0, 120)})`
      : `${DIRECT_UNREACHABLE()} (${raw.slice(0, 120)})`;
  }
  return subject === 'proxy' ? PROXY_UNREACHABLE() : DIRECT_UNREACHABLE();
}
