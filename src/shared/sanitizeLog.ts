/**
 * Санитизация диагностического отчёта: никаких токенов, cookie, заголовков
 * Authorization и URL прокси/подписок. Только метаданные.
 */

const URL_PATTERN = /(?:https?|socks5h?|ss|trojan|vless|vmess):\/\/[^\s"'<>)\]]+/gi;
const SECRET_KEY_NAMES =
  /oauth_token|access_token|refresh_token|id_token|token|client_id|client_secret|authorization|cookie|set-cookie|api[_-]?key|password|secret|signature|key/.source;
// Граница слева — чтобы «monkey=» и «apikey_x=» не считались «key=»/«token=».
const KV_PATTERN = new RegExp(
  `(^|[^A-Za-z0-9_-])("?(?:${SECRET_KEY_NAMES})"?\\s*[:=]\\s*"?)[^",\\s};&]+`,
  'gi'
);
const AUTH_HEADER_PATTERN = /((?:authorization|proxy-authorization|cookie|set-cookie|x-soundcloud|x-resonance)[^:=\n]{0,40}[:=]\s*)[^\n;]+/gi;
const BEARER_PATTERN = /bearer\s+[A-Za-z0-9._~\-+/=]{6,}/gi;
// SoundCloud-токен: \d+-\d+-\d+-<хвост>, хвост — буквы/цифры (с запасом по длинам, в хвосте хотя бы одна буква,
// иначе «1-234-567-8901» (короткое числовое) маскировать не будем).
const SC_TOKEN_PATTERN = /\b\d{1,3}-\d{3,10}-\d{3,10}-(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{4,48}\b/g;
// JWT: три base64url-частини, начинается с eyJ (header).
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g;
const DATADOME_PATTERN = /(datadome\s*[:=]?\s*)[A-Za-z0-9._~\-+/=]{6,}/gi;
const LONG_RUN_PATTERN = /[A-Za-z0-9+_\-/]{48,}={0,2}/g;
const MASK = '«скрыто»';

export function sanitizeLogText(input: string): string {
  if (!input) return '';
  let out = input;
  // URL целиком заменяем: в ссылке подписки сидят ключи и хост провайдера.
  out = out.replace(URL_PATTERN, (match) => {
    const scheme = match.slice(0, match.indexOf('://') + 3).toLowerCase();
    return `${scheme}${MASK}`;
  });
  out = out.replace(KV_PATTERN, `$1$2${MASK}`);
  out = out.replace(AUTH_HEADER_PATTERN, `$1${MASK}`);
  out = out.replace(BEARER_PATTERN, `Bearer ${MASK}`);
  out = out.replace(DATADOME_PATTERN, `$1${MASK}`);
  out = out.replace(SC_TOKEN_PATTERN, MASK);
  out = out.replace(JWT_PATTERN, MASK);
  // Длинные непрозрачные строки — только от 48 символов: номера версий, коды ошибок
  // и короткие числовые идентификаторы под этот шаблон не попадают.
  out = out.replace(LONG_RUN_PATTERN, MASK);
  return out;
}

export interface SupportReportMeta {
  appVersion: string;
  platform: string;
  arch: string;
  networkMode?: string;
  networkSummary?: string;
  generatedAt?: string;
  /** Ключ категории сбоя из классификатора (network, proxy, session, throttle, upstream). */
  failureCategory?: string;
}

/** Собирает отчёт для «Сообщить о проблеме». Весь текст проходит санитизацию. */
export function buildSupportReport(meta: SupportReportMeta, rawLogTail: string, maxLogLines = 300): string {
  const logLines = rawLogTail.split(/\r?\n/).filter(Boolean);
  const tail = logLines.slice(-maxLogLines).join('\n');
  const header = [
    `Driftune ${meta.appVersion}`,
    `Платформа: ${meta.platform} (${meta.arch})`,
    `Сформировано: ${meta.generatedAt ?? new Date().toISOString()}`,
    `Режим сети: ${meta.networkMode ?? 'неизвестно'}`,
    `Диагностика: ${meta.networkSummary ?? 'не выполнялась'}`,
    ...(meta.failureCategory ? [`Категория сбоя: ${meta.failureCategory}`] : []),
    '--- startup.log (хвост, очищен от секретов) ---',
  ].join('\n');
  return sanitizeLogText(`${header}\n${tail}\n`);
}
