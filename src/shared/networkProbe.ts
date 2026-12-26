/**
 * Классификация ошибок проверки сети в понятные причины.
 * Никакого сетевого жаргона: пользователь должен понять, что делать дальше.
 */
import { t } from '../i18n';
import type { NetworkFailureReason } from './types';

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

type ProbeBranch = NetworkFailureReason | 'proxy-rejected';

/** Ветка отказа без субъекта: один и тот же разбор используют текст и код причины. */
const classifyProbeBranch = (failure: NetworkProbeFailure): ProbeBranch => {
  const { status, error, timedOut } = failure;
  if (typeof status === 'number') return 'http';

  const code = codeOf(error);
  const message = messageOf(error);

  if (
    timedOut ||
    /timeout|timed out|etimedout|esockettimedout|econnaborted/.test(code.toLowerCase()) ||
    message.includes('timeout') ||
    message.includes('timed out')
  ) {
    return 'timeout';
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || message.includes('getaddrinfo')) {
    return 'dns';
  }

  if (/cert|tls|ssl|self.signed|certificate/i.test(code) || message.includes('certificate') || message.includes('ssl') || message.includes('tls')) {
    return 'tls';
  }

  if (/socks/i.test(message) || (message.includes('rejected') && message.includes('proxy'))) {
    // SOCKS-туннель отклонён: локальный порт может быть открыт, но сервер не работает. Токен тут ни при чём.
    return 'proxy-rejected';
  }

  if (code === 'ECONNRESET' || code === 'EPIPE') {
    return 'reset';
  }

  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') {
    return 'no-route';
  }

  if (code === 'ECONNREFUSED' || code === 'UND_ERR_SOCKET' || message.includes('proxy')) {
    return 'proxy-refused';
  }

  return 'other';
};

/**
 * Причина отказа одним кодом для раздела диагностики и отчёта поддержки:
 * обрыв TLS, таймаут, reset, отказ прокси, нет маршрута, DNS, HTTP, прочее.
 */
export const classifyNetworkProbeFailureCode = (failure: NetworkProbeFailure): NetworkFailureReason => {
  const branch = classifyProbeBranch(failure);
  return branch === 'proxy-rejected' ? 'proxy-refused' : branch;
};

export function classifyNetworkProbeFailure(
  subject: NetworkProbeSubject,
  failure: NetworkProbeFailure
): string {
  const branch = classifyProbeBranch(failure);

  switch (branch) {
    case 'http': {
      const status = failure.status ?? 0;
      if (status === 401) return t('network.probe.http401');
      if (status === 403) return t('network.probe.http403');
      if (status === 404) return t('network.probe.http404');
      if (status >= 500) return t('network.probe.http5xx', { status });
      return t('network.probe.httpOther', { status });
    }
    case 'timeout':
      return subject === 'proxy' ? t('network.probe.proxyTimeout') : t('network.probe.directTimeout');
    case 'dns':
      return subject === 'proxy' ? t('network.probe.proxyDns') : t('network.probe.directDns');
    case 'tls':
      return t('network.probe.certError');
    case 'proxy-rejected':
      return subject === 'proxy' ? t('network.probe.proxyRejected') : t('network.probe.directRejected');
    case 'reset':
    case 'no-route':
    case 'proxy-refused':
      return subject === 'proxy' ? PROXY_UNREACHABLE() : DIRECT_UNREACHABLE();
    default: {
      const raw = failure.error instanceof Error ? failure.error.message.trim() : String(failure.error ?? '').trim();
      if (raw) {
        return subject === 'proxy'
          ? `${PROXY_UNREACHABLE()} (${raw.slice(0, 120)})`
          : `${DIRECT_UNREACHABLE()} (${raw.slice(0, 120)})`;
      }
      return subject === 'proxy' ? PROXY_UNREACHABLE() : DIRECT_UNREACHABLE();
    }
  }
}
