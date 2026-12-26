import { parseSingBoxUri } from './proxyParser';
import type { ProxyProfile } from './types';

/**
 * Локальное распознавание возможного конфликта с DPI-обходчиком.
 * Всё локально, без сети: строки лога sing-box, имена процессов Windows,
 * служба WinDivert. Названия программ наружу (в основной интерфейс и
 * отчёт поддержки) не выносятся — там только сам факт конфликта.
 */
export type DpiConflictSource = 'logs' | 'process' | 'service';

/** Известные обходчики, чей процесс сам по себе — сигнал возможного конфликта. */
export const DPI_BYPASS_PROCESS_NAMES: readonly string[] = ['winws.exe', 'goodbyedpi.exe', 'ciadpi.exe'];

/** Подписи в логе sing-box, говорящие о вмешательстве в TLS-рукопожатие. */
const LOG_INTERFERENCE_PATTERNS: readonly RegExp[] = [
  /handshake failure/i,
  /reality verification failed/i,
  /connection reset/i,
];

/** Подписи именно битого REALITY-рукопожатия (подсказка про отпечаток TLS). */
const REALITY_HANDSHAKE_PATTERNS: readonly RegExp[] = [
  /handshake failure/i,
  /reality verification failed/i,
];

const anyLogMatches = (logs: readonly string[] | undefined, patterns: readonly RegExp[]): boolean =>
  (logs ?? []).some((line) => patterns.some((pattern) => pattern.test(line)));

/** Есть ли в логе sing-box признаки вмешательства в рукопожатие. */
export const logsIndicateTlsInterference = (logs: readonly string[] | undefined): boolean =>
  anyLogMatches(logs, LOG_INTERFERENCE_PATTERNS);

/** Есть ли в логе sing-box признаки упавшего REALITY-рукопожатия. */
export const isRealityHandshakeFailureLog = (logs: readonly string[] | undefined): boolean =>
  anyLogMatches(logs, REALITY_HANDSHAKE_PATTERNS);

export interface DpiConflictSignals {
  logs?: readonly string[];
  processes?: readonly string[];
  services?: readonly string[];
}

/**
 * Источники подтверждения конфликта. Пустой массив — конфликт не подтверждён,
 * карточку не показываем.
 */
export function detectDpiConflict(signals: DpiConflictSignals): DpiConflictSource[] {
  const sources: DpiConflictSource[] = [];
  if (logsIndicateTlsInterference(signals.logs)) sources.push('logs');
  const processes = (signals.processes ?? []).map((name) => name.trim().toLowerCase());
  if (processes.some((name) => DPI_BYPASS_PROCESS_NAMES.includes(name))) sources.push('process');
  const services = (signals.services ?? []).map((name) => name.trim().toLowerCase());
  if (services.some((name) => name.includes('windivert'))) sources.push('service');
  return sources;
}

/**
 * Только хост сервера профиля — для списка исключений в обходчике.
 * Без порта, uuid, паролей и пути: копировать секрет нельзя.
 */
export function profileServerHostForExclusion(profile: Pick<ProxyProfile, 'mode' | 'uri' | 'proxyUrl'>): string | null {
  try {
    if (profile.mode === 'singbox-uri') {
      const uri = profile.uri?.trim();
      if (!uri) return null;
      return parseSingBoxUri(uri).server || null;
    }
    if (profile.mode === 'proxy') {
      const raw = profile.proxyUrl?.trim();
      if (!raw) return null;
      return new URL(raw).hostname || null;
    }
  } catch {
    return null;
  }
  return null;
}
