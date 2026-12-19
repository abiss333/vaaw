/**
 * Самодиагностика при сбоях: классификатор причин по серии ошибок (RU).
 *
 * Модуль чистый: ни сети, ни Electron, ни часов без явного параметра.
 * Сигналы собираются в местах, где приложение ловит ошибки (загрузка ленты,
 * лайков, потока, диагностика соединения), а баннер и раздел «Диагностика»
 * только читают вердикт.
 *
 * Правила:
 * - единичный сбой тревогу не вызывает — нужен порог (см. константы);
 * - сигналы старше HEALTH_SIGNAL_TTL_MS забываются — вчерашние ошибки не всплывают;
 * - unknown-сигнатуры в серии не участвуют: приложение не должно «выдумывать»
 *   причину, которую не может доказать;
 * - в отчёт попадает только ключ категории — токены, cookie и URL туда не пишутся.
 */

export type FailureCategory =
  | 'network'
  | 'proxy'
  | 'session'
  | 'throttle'
  | 'upstream'
  | 'unknown';

/** Куда целился запрос (влияет на интерпретацию ошибок соединения). */
export type FailureTarget = 'proxy' | 'soundcloud' | 'clientId';

export interface FailureSignalInput {
  /** Сырое сообщение ошибки (текст исключения). Секретов здесь быть не должно: отчёт всё равно проходит sanitizeLog. */
  message: string;
  /** Выбран ли прокси (прямое подключение — false). */
  proxyInUse?: boolean;
  /** Куда шёл запрос; по умолчанию — SoundCloud. */
  target?: FailureTarget;
}

// ---------- Пороги (намеренно вынесены в константы) ----------

/** Сколько последних сигналов участвуют в оценке. */
export const HEALTH_WINDOW = 5;
/** Серия подряд из одного типа — тревога. */
export const HEALTH_MIN_CONSECUTIVE = 3;
/** Не реже чем N из последних HEALTH_WINDOW — тоже тревога. */
export const HEALTH_MIN_IN_WINDOW = 2;
/** Минимум сигналов, чтобы тревога вообще рассматривалась (единичный сбой — тишина). */
export const HEALTH_MIN_SIGNALS = 2;
/** Сигналы старше этого срока забываются. */
export const HEALTH_SIGNAL_TTL_MS = 10 * 60 * 1000;

// ---------- Разбор сообщения ошибки ----------

const HTTP_STATUS_RE = /\bhttp\s*(?:status\s*)?([1-5]\d\d)\b/i;
const HTTP_STATUS_RE_LOOSE = /\bstatus\s*[:=]\s*([1-5]\d\d)\b/i;
const PROTECTION_RE = /captcha-delivery\.com|datadome/i;
const DNS_RE = /enotfound|eai_again|eai_fail|getaddrinfo/i;
const TIMEOUT_RE = /timed?\s*out|etimedout|esockettimedout|econnaborted|timeout|таймаут/i;
const CONN_RE = /econnrefused|econnreset|epipe|ehostunreach|enetunreach|und_err_socket|socket hang up|fetch failed|network\s*error|connection\s*(?:refused|reset|closed)/i;
const CLIENT_ID_RE = /client[\s_-]?id|js-бандлы/i;
const FORMAT_RE = /unexpected\s*token|unexpected\s*end|invalid\s*json|not\s*valid\s*json|malformed|json\.parse/i;

export function extractHttpStatus(message: string): number | null {
  const lowered = message.toLowerCase();
  const strict = HTTP_STATUS_RE.exec(lowered);
  if (strict) return Number(strict[1]);
  const loose = HTTP_STATUS_RE_LOOSE.exec(lowered);
  if (loose) return Number(loose[1]);
  return null;
}

/**
 * Классификация одного сбоя. Порядок важен: защита/статусы важнее
 * ошибок соединения, client_id и формат — только если сети как таковой не касалось.
 */
export function classifyFailure(input: FailureSignalInput): FailureCategory {
  const message = (input.message ?? '').toLowerCase();
  if (!message.trim()) return 'unknown';

  if (PROTECTION_RE.test(message)) return 'throttle';

  const status = extractHttpStatus(message);
  if (status === 401) return 'session';
  if (status === 429) return 'throttle';
  if (status === 403) return 'throttle';
  if (status !== null && status >= 500) return 'upstream';

  if (DNS_RE.test(message) || TIMEOUT_RE.test(message) || CONN_RE.test(message)) {
    if (input.target === 'proxy' || input.proxyInUse) return 'proxy';
    return 'network';
  }

  if (CLIENT_ID_RE.test(message)) return 'upstream';
  if (FORMAT_RE.test(message)) return 'upstream';

  return 'unknown';
}

// ---------- Вердикт по серии ----------

export type HealthPrimaryAction = 'relogin' | 'check-proxy' | 'retry';

export interface HealthVerdict {
  category: FailureCategory;
  /** Сколько сигналов категории учтено в серии. */
  count: number;
  headline: string;
  detail: string;
  primaryAction: HealthPrimaryAction;
  primaryLabel: string;
  /** 2–4 понятных шага, без технических трассировок. */
  hints: string[];
}

export const FAILURE_CATEGORY_LABEL: Record<FailureCategory, string> = {
  network: 'Сеть или DNS',
  proxy: 'Прокси',
  session: 'Сессия SoundCloud',
  throttle: 'Лимит запросов SoundCloud',
  upstream: 'Изменения на стороне SoundCloud',
  unknown: 'Неизвестно',
};

const VERDICTS: Record<Exclude<FailureCategory, 'unknown'>, Omit<HealthVerdict, 'count' | 'category'>> = {
  network: {
    headline: 'Нет соединения с SoundCloud',
    detail: 'Не удаётся выйти в сеть — похоже, дело в интернет-соединении или DNS, а не у SoundCloud.',
    primaryAction: 'retry',
    primaryLabel: 'Повторить',
    hints: [
      'Проверьте, что интернет включён: откройте любую страницу в браузере',
      'Проверьте, что в браузере открывается soundcloud.com',
      'Если используется VPN или фильтрация трафика — попробуйте временно выключить',
      'Проверьте, не блокирует ли соединение фаервол или антивирус',
    ],
  },
  proxy: {
    headline: 'Прокси не отвечает',
    detail: 'SoundCloud не загружается через выбранный прокси.',
    primaryAction: 'check-proxy',
    primaryLabel: 'Проверить прокси',
    hints: [
      'Проверьте, что включён нужный прокси в «Настройки → Сеть и прокси»',
      'Убедитесь, что прокси запущен и его порт отвечает',
      'Попробуйте другой узел из списка или обновите подписку',
      'Откройте SoundCloud в браузере и убедитесь, что сайт открывается',
    ],
  },
  session: {
    headline: 'Сессия SoundCloud истекла',
    detail: 'SoundCloud отклонил сохранённый вход — нужна повторная авторизация.',
    primaryAction: 'relogin',
    primaryLabel: 'Войти заново',
    hints: [
      'Нажмите «Войти заново» и авторизуйтесь в открывшемся окне',
      'Проверьте, что SoundCloud открывается в браузере',
      'Если проблема повторяется, выйдите из аккаунта в настройках и войдите снова',
    ],
  },
  throttle: {
    headline: 'SoundCloud ограничил запросы',
    detail: 'Сработала временная защита или лимит — обычно снимается само через пару минут.',
    primaryAction: 'retry',
    primaryLabel: 'Повторить',
    hints: [
      'Подождите пару минут и повторите попытку',
      'Откройте SoundCloud в браузере: если и там «проверка», подождите её завершения',
      'Попробуйте другой узел прокси',
      'Не нажимайте кнопки подряд — лимит считает запросы',
    ],
  },
  upstream: {
    headline: 'SoundCloud изменил что-то на своей стороне',
    detail: 'Клиент не может получить ответ в ожидаемом формате — сайт или API могли обновиться.',
    primaryAction: 'retry',
    primaryLabel: 'Повторить',
    hints: [
      'Подождите и попробуйте позже — возможно, это временное состояние',
      'Откройте SoundCloud в браузере и убедитесь, что сайт открывается',
      'Проверьте, нет ли обновления Driftune («Настройки → О приложении»)',
      'Если повторяется — сообщите о проблеме, отчёт поможет разобраться',
    ],
  },
};

export function verdictForCategory(category: FailureCategory, count: number): HealthVerdict | null {
  if (category === 'unknown') return null;
  const preset = VERDICTS[category];
  return { category, count, ...preset, hints: [...preset.hints] };
}

interface TrackedSignal {
  category: FailureCategory;
  at: number;
}

/** Кольцевой журнал последних сбоев + вердикт по порогам. Не хранит тексты ошибок. */
export class HealthTracker {
  private signals: TrackedSignal[] = [];

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** Записать сбой; возвращает классификацию (полезно для тестов и отладки). */
  record(input: FailureSignalInput): FailureCategory {
    const category = classifyFailure(input);
    this.signals.push({ category, at: this.now() });
    this.prune();
    return category;
  }

  /** Успех любого из наблюдаемых потоков данных сбрасывает серию. */
  clear(): void {
    this.signals = [];
  }

  /** Сколько сигналов сейчас в журнале (после отсечения устаревших). */
  size(): number {
    this.prune();
    return this.signals.length;
  }

  snapshot(): TrackedSignal[] {
    this.prune();
    return [...this.signals];
  }

  private prune(): void {
    const cutoff = this.now() - HEALTH_SIGNAL_TTL_MS;
    if (this.signals.length > 0 && this.signals[0].at < cutoff) {
      this.signals = this.signals.filter((s) => s.at >= cutoff);
    }
  }

  /** Тревога по серии: 3 подряд одной категории или не реже чем 2 из последних HEALTH_WINDOW. */
  verdict(): HealthVerdict | null {
    this.prune();
    const raw = this.signals;
    if (raw.length === 0) return null;

    const nonUnknown = raw.filter((s) => s.category !== 'unknown');
    if (nonUnknown.length < HEALTH_MIN_SIGNALS) return null;

    const tailCategory = raw[raw.length - 1].category;
    if (tailCategory !== 'unknown') {
      let streak = 0;
      for (let i = raw.length - 1; i >= 0 && raw[i].category === tailCategory; i -= 1) {
        streak += 1;
      }
      if (streak >= HEALTH_MIN_CONSECUTIVE) {
        return verdictForCategory(tailCategory, streak);
      }
    }

    const window = nonUnknown.slice(-HEALTH_WINDOW);
    const counts = new Map<FailureCategory, { count: number; lastAt: number }>();
    for (const s of window) {
      const entry = counts.get(s.category) ?? { count: 0, lastAt: 0 };
      entry.count += 1;
      entry.lastAt = Math.max(entry.lastAt, s.at);
      counts.set(s.category, entry);
    }
    let best: { category: FailureCategory; count: number; lastAt: number } | null = null;
    for (const [category, entry] of counts) {
      if (entry.count < HEALTH_MIN_IN_WINDOW) continue;
      if (
        !best ||
        entry.count > best.count ||
        (entry.count === best.count && entry.lastAt > best.lastAt)
      ) {
        best = { category, ...entry };
      }
    }
    if (!best) return null;
    return verdictForCategory(best.category, best.count);
  }
}

// ---------- Раздел «Диагностика» (статус каждой проверки) ----------

export type DiagnosisState = 'ok' | 'fail' | 'unknown';

export interface DiagnosisRow {
  id: 'internet' | 'dns' | 'proxy' | 'session' | 'soundcloud';
  label: string;
  state: DiagnosisState;
  detail?: string;
}

/** Структурный тип: провайдеры диагностики могут не импортировать shared/types. */
export interface DiagnosisDiagnosticsLike {
  webReachable?: boolean;
  dnsReachable?: boolean;
  proxyReachable?: boolean;
  apiReachable?: boolean;
  clientIdValid?: boolean;
  latencyMs?: number;
}

export interface DiagnosisInput {
  diagnostics?: DiagnosisDiagnosticsLike | null;
  /** Активный режим соединения: direct | proxy | singbox-uri. */
  activeMode?: string | null;
  authState?: {
    isAuthenticated: boolean;
    isDemoMode: boolean;
    error?: string;
  } | null;
}

const SESSION_ERROR_RE = /401|сессия/i;

/** Пять проверок раздела «Диагностика»: интернет, DNS, прокси, сессия, доступ к API. */
export function deriveDiagnosisRows(input: DiagnosisInput): DiagnosisRow[] {
  const d = input.diagnostics ?? null;
  const proxyActive = Boolean(input.activeMode && input.activeMode !== 'direct');

  const rows: DiagnosisRow[] = [
    {
      id: 'internet',
      label: 'Интернет',
      state: d ? (d.webReachable ? 'ok' : 'fail') : 'unknown',
      detail: d ? (d.webReachable ? (d.latencyMs ? `ответ за ${d.latencyMs} мс` : 'soundcloud.com доступен') : 'soundcloud.com недоступен') : 'не проверялась',
    },
  ];

  let dnsState: DiagnosisState = 'unknown';
  let dnsDetail = 'не проверялась';
  if (d && d.dnsReachable === true) {
    dnsState = 'ok';
    dnsDetail = 'адрес soundcloud.com определяется';
  } else if (d && d.dnsReachable === false) {
    if (proxyActive) {
      dnsState = 'unknown';
      dnsDetail = 'проверяется через прокси';
    } else {
      dnsState = 'fail';
      dnsDetail = 'адрес soundcloud.com не определяется';
    }
  }
  rows.push({ id: 'dns', label: 'DNS', state: dnsState, detail: dnsDetail });

  let proxyState: DiagnosisState = 'unknown';
  let proxyDetail = 'не проверялась';
  if (!proxyActive) {
    proxyState = 'ok';
    proxyDetail = 'прямое подключение';
  } else if (d) {
    proxyState = d.proxyReachable ? 'ok' : 'fail';
    proxyDetail = d.proxyReachable ? 'локальный порт отвечает' : 'локальный порт недоступен';
  }
  rows.push({ id: 'proxy', label: 'Прокси', state: proxyState, detail: proxyDetail });

  const auth = input.authState ?? null;
  let sessionState: DiagnosisState = 'unknown';
  let sessionDetail = 'вход не выполнен';
  if (auth) {
    if (auth.isAuthenticated) {
      sessionState = 'ok';
      sessionDetail = 'вход выполнен';
    } else if (auth.isDemoMode) {
      sessionState = 'ok';
      sessionDetail = 'демо-режим';
    } else if (auth.error && SESSION_ERROR_RE.test(auth.error)) {
      sessionState = 'fail';
      sessionDetail = 'сессия отклонена — войдите заново';
    }
  }
  rows.push({ id: 'session', label: 'Сессия SoundCloud', state: sessionState, detail: sessionDetail });

  rows.push({
    id: 'soundcloud',
    label: 'Доступ к SoundCloud (API)',
    state: d ? (d.apiReachable ? 'ok' : 'fail') : 'unknown',
    detail: d
      ? d.apiReachable
        ? 'api-v2 отвечает, client_id рабочий'
        : d.clientIdValid === false
          ? 'client_id не прошёл проверку'
          : 'api-v2 не отвечает'
      : 'не проверялась',
  });

  return rows;
}
