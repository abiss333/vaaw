/**
 * Настраиваемые глобальные горячие клавиши медиа-плеера (только действия, не медиаклавиши).
 *
 * Чистые функции без зависимостей от Electron/DOM — общий слой для main-процесса
 * (регистрация через globalShortcut) и рендерера (запись и проверка сочетаний в настройках).
 *
 * Формат акселератора — Electron (https://www.electronjs.org/docs/latest/api/accelerator):
 * модификаторы + клавиша через «+», например «CommandOrControl+Alt+Space».
 * Медиаклавиши (MediaPlayPause и т.д.) здесь не настраиваются — они всегда активны.
 */
import { t } from '../i18n';

export type MediaShortcutAction = 'toggle' | 'next' | 'previous' | 'stop';

export const SHORTCUT_ACTIONS: readonly MediaShortcutAction[] = ['toggle', 'next', 'previous', 'stop'];

export const SHORTCUT_ACTION_LABELS: Record<MediaShortcutAction, string> = {
  get toggle() { return t('shared.shortcutToggle'); },
  get next() { return t('shared.shortcutNext'); },
  get previous() { return t('shared.shortcutPrevious'); },
  get stop() { return t('shared.shortcutStop'); },
};

export const SHORTCUT_ACTION_DESCRIPTIONS: Record<MediaShortcutAction, string> = {
  get toggle() { return t('shared.shortcutToggleDescription'); },
  get next() { return t('shared.shortcutNextDescription'); },
  get previous() { return t('shared.shortcutPreviousDescription'); },
  get stop() { return t('shared.shortcutStopDescription'); },
};

/** Стандартные сочетания = историческое поведение приложения. */
export const DEFAULT_SHORTCUT_BINDINGS: Record<MediaShortcutAction, string> = {
  toggle: 'CommandOrControl+Alt+Space',
  next: 'CommandOrControl+Alt+Right',
  previous: 'CommandOrControl+Alt+Left',
  stop: 'CommandOrControl+Alt+S',
};

/** Необязательная часть AppSettings: только пользовательские отклонения от стандарта. */
export type ShortcutBindings = Partial<Record<MediaShortcutAction, string>>;

/** Состояние регистрации одного действия в main-процессе. */
export type ShortcutRegistrationState = 'ok' | 'conflict';
export type ShortcutRegistrationStatus = Record<MediaShortcutAction, ShortcutRegistrationState>;

// ---------------------------------------------------------------------------
// Разбор акселераторов
// ---------------------------------------------------------------------------

const MODIFIER_ALIASES: Record<string, string> = {
  command: 'Command',
  cmd: 'Command',
  commandorcontrol: 'CommandOrControl',
  cmdorctrl: 'CommandOrControl',
  control: 'Control',
  ctrl: 'Control',
  alt: 'Alt',
  option: 'Alt',
  altgr: 'AltGr',
  shift: 'Shift',
  super: 'Super',
  meta: 'Super',
};

const MODIFIER_ORDER = ['CommandOrControl', 'Command', 'Control', 'Alt', 'AltGr', 'Shift', 'Super'] as const;

const NAMED_KEYS: Record<string, string> = {
  space: 'Space',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
  insert: 'Insert',
  return: 'Enter',
  enter: 'Enter',
  escape: 'Escape',
  esc: 'Escape',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  plus: 'Plus',
  capslock: 'CapsLock',
  printscreen: 'PrintScreen',
  scrolllock: 'ScrollLock',
  pause: 'Pause',
  numdec: 'NumDec',
  numadd: 'NumAdd',
  numsub: 'NumSub',
  nummult: 'NumMult',
  numdiv: 'NumDiv',
  num0: 'num0',
  num1: 'num1',
  num2: 'num2',
  num3: 'num3',
  num4: 'num4',
  num5: 'num5',
  num6: 'num6',
  num7: 'num7',
  num8: 'num8',
  num9: 'num9',
};

const PUNCTUATION_KEYS = new Set(['-', '=', '[', ']', '\\', ';', "'", ',', '.', '/', '`']);

const MEDIA_KEYS: Record<string, string> = {
  mediaplaypause: 'MediaPlayPause',
  mediastop: 'MediaStop',
  medianexttrack: 'MediaNextTrack',
  mediaprevioustrack: 'MediaPreviousTrack',
};

const SINGLE_ALNUM = /^[a-z0-9]$/i;
const FUNCTION_KEY = /^f([1-9]|1[0-9]|2[0-4])$/i;

export interface ParsedAccelerator {
  /** Модификаторы в каноническом порядке (без дубликатов). */
  modifiers: string[];
  /** Клавиша в каноническом виде. */
  key: string;
}

function normalizeKeyToken(token: string): string | null {
  if (SINGLE_ALNUM.test(token)) return token.toUpperCase();
  const lower = token.toLowerCase();
  const named = NAMED_KEYS[lower];
  if (named) return named;
  const media = MEDIA_KEYS[lower];
  if (media) return media;
  const fn = FUNCTION_KEY.exec(lower);
  if (fn) return `F${Number(fn[1])}`;
  if (PUNCTUATION_KEYS.has(token)) return token;
  return null;
}

/** Разобрать акселератор. Возвращает null при любом отклонении от формата Electron. */
export function parseAccelerator(raw: string | null | undefined): ParsedAccelerator | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const tokens = trimmed.split('+').map((part) => part.trim());
  if (tokens.some((part) => part === '')) return null;
  const keyToken = tokens[tokens.length - 1];
  const modifierTokens = tokens.slice(0, -1);

  const modifiers: string[] = [];
  for (const modRaw of modifierTokens) {
    const canonical = MODIFIER_ALIASES[modRaw.toLowerCase()];
    if (!canonical) return null;
    if (modifiers.includes(canonical)) return null;
    modifiers.push(canonical);
  }
  // Канонический порядок модификаторов — чтобы строки всегда сравнивались одинаково.
  modifiers.sort((a, b) => MODIFIER_ORDER.indexOf(a as (typeof MODIFIER_ORDER)[number]) - MODIFIER_ORDER.indexOf(b as (typeof MODIFIER_ORDER)[number]));

  const key = normalizeKeyToken(keyToken);
  if (!key) return null;
  return { modifiers, key };
}

/** Клавиши, разрешённые без модификаторов (F-клавиши и медиаклавиши). */
export function isStandaloneAllowedKey(key: string): boolean {
  return FUNCTION_KEY.test(key) || key.startsWith('Media');
}

/** Сериализовать разобранный акселератор в каноническую строку. */
export function joinAccelerator(parsed: ParsedAccelerator): string {
  return [...parsed.modifiers, parsed.key].join('+');
}

export type AcceleratorValidation =
  | { ok: true; accelerator: string; parsed: ParsedAccelerator }
  | { ok: false; reason: 'empty' | 'invalid' | 'no-modifier' };

/** Проверить акселератор на формат и правило «хотя бы один модификатор». */
export function validateAccelerator(raw: string | null | undefined): AcceleratorValidation {
  if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, reason: 'empty' };
  const parsed = parseAccelerator(raw);
  if (!parsed) return { ok: false, reason: 'invalid' };
  if (parsed.modifiers.length === 0 && !isStandaloneAllowedKey(parsed.key)) {
    return { ok: false, reason: 'no-modifier' };
  }
  return { ok: true, accelerator: joinAccelerator(parsed), parsed };
}

/** Разобрать и записать в каноническом виде; null, если невалидно. */
export function normalizeAccelerator(raw: string | null | undefined): string | null {
  const result = validateAccelerator(raw);
  return result.ok ? result.accelerator : null;
}

/** Равны ли акселераторы (с нормализацией). */
export function acceleratorsEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeAccelerator(a);
  const nb = normalizeAccelerator(b);
  return na !== null && na === nb;
}

const DISPLAY_MODIFIER: Record<string, string> = {
  CommandOrControl: 'Ctrl',
  Command: 'Win',
  Control: 'Ctrl',
  Alt: 'Alt',
  AltGr: 'AltGr',
  Shift: 'Shift',
  Super: 'Win',
};

/** Человекочитаемый вид сочетания для интерфейса: «Ctrl + Alt + Space». */
export function formatAcceleratorForDisplay(raw: string | null | undefined): string {
  const parsed = parseAccelerator(raw ?? null);
  if (!parsed) return typeof raw === 'string' && raw.trim() ? raw.trim() : '—';
  const parts = parsed.modifiers.map((mod) => DISPLAY_MODIFIER[mod] ?? mod);
  parts.push(parsed.key);
  return parts.join(' + ');
}

// ---------------------------------------------------------------------------
// Связывание «действие → сочетание»
// ---------------------------------------------------------------------------

/**
 * Нормализовать сохранённые настройки shortcutBindings.
 * Невалидные значения и дубликаты молча отбрасываются (первое действие в порядке
 * toggle → next → previous → stop остаётся). Ничего валидного — undefined.
 */
export function normalizeShortcutBindings(input: unknown): ShortcutBindings | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const record = input as Record<string, unknown>;
  const out: ShortcutBindings = {};
  for (const action of SHORTCUT_ACTIONS) {
    const value = record[action];
    const parsed = parseAccelerator(typeof value === 'string' ? value : null);
    // Медиаклавиши отдельно не настраиваются — выбрасываем и из сохранённых настроек.
    if (!parsed || parsed.key.startsWith('Media')) continue;
    const normalized = normalizeAccelerator(typeof value === 'string' ? value : null);
    if (normalized) out[action] = normalized;
  }
  const seen = new Set<string>();
  for (const action of SHORTCUT_ACTIONS) {
    const accel = out[action];
    if (!accel) continue;
    if (seen.has(accel)) delete out[action];
    else seen.add(accel);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Эффективные привязки: пользовательские + стандартные по умолчанию. */
export function resolveShortcutBindings(input: unknown): Record<MediaShortcutAction, string> {
  const custom = normalizeShortcutBindings(input) ?? {};
  return {
    toggle: custom.toggle ?? DEFAULT_SHORTCUT_BINDINGS.toggle,
    next: custom.next ?? DEFAULT_SHORTCUT_BINDINGS.next,
    previous: custom.previous ?? DEFAULT_SHORTCUT_BINDINGS.previous,
    stop: custom.stop ?? DEFAULT_SHORTCUT_BINDINGS.stop,
  };
}

export type ShortcutValidationError =
  | { ok: true; accelerator: string }
  | { ok: false; reason: 'empty' | 'invalid' | 'no-modifier' | 'duplicate' | 'system'; message: string };

const SHORTCUT_ERROR_MESSAGES = {
  get empty() { return t('shared.shortcutErrorEmpty'); },
  get invalid() { return t('shared.shortcutErrorInvalid'); },
  get 'no-modifier'() { return t('shared.shortcutErrorNoModifier'); },
  get system() { return t('shared.shortcutErrorSystem'); },
} as const;

/** Модификаторы, которые обязательны в записываемом сочетании (кроме F-клавиш). */
const REQUIRED_MODIFIERS: readonly string[] = ['CommandOrControl', 'Control', 'Alt', 'Shift'];

/** Системные/общепринятые сочетания, которые нельзя занимать под плеер. */
const SYSTEM_SHORTCUTS = new Set<string>([
  ...['C', 'V', 'X', 'Z', 'A', 'S', 'F', 'P', 'W', 'Q', 'R', 'N', 'T', 'Y'].map((key) => `CommandOrControl+${key}`),
  'CommandOrControl+Alt+Delete',
  'Alt+F4',
  'Alt+Tab',
  ...['L', 'D', 'E', 'R', 'S', 'Tab'].map((key) => `Super+${key}`),
]);

/**
 * Проверить новое сочетание для действия: формат, правило модификатора
 * и отсутствие совпадения с другим действием приложения.
 */
export function validateNewShortcut(
  raw: string | null | undefined,
  bindings: Record<MediaShortcutAction, string>,
  forAction: MediaShortcutAction,
): ShortcutValidationError {
  const base = validateAccelerator(raw);
  if (!base.ok) {
    return { ok: false, reason: base.reason, message: SHORTCUT_ERROR_MESSAGES[base.reason] };
  }
  // Медиаклавиши регистрируются отдельно и всегда активны — двойная регистрация дала бы ложный «конфликт».
  if (base.parsed.key.startsWith('Media')) {
    return { ok: false, reason: 'invalid', message: t('shared.shortcutMediaFixed') };
  }
  // Системные/общепринятые сочетания не занимаем (проверяем до модификаторов:
  // Super+L должно называться системным, а не «без модификатора»).
  if (SYSTEM_SHORTCUTS.has(base.accelerator)) {
    return { ok: false, reason: 'system', message: SHORTCUT_ERROR_MESSAGES.system };
  }
  // Записываемое сочетание обязано содержать Ctrl/Alt/Shift (Super и AltGr одни не считаются),
  // кроме отдельных F1–F24.
  const isFunctionKey = FUNCTION_KEY.test(base.parsed.key);
  if (!isFunctionKey && !base.parsed.modifiers.some((mod) => REQUIRED_MODIFIERS.includes(mod))) {
    return { ok: false, reason: 'no-modifier', message: SHORTCUT_ERROR_MESSAGES['no-modifier'] };
  }
  for (const other of SHORTCUT_ACTIONS) {
    if (other === forAction) continue;
    if (acceleratorsEqual(bindings[other], base.accelerator)) {
      return {
        ok: false,
        reason: 'duplicate',
        message: t('shared.shortcutDuplicate', { action: SHORTCUT_ACTION_LABELS[other] }),
      };
    }
  }
  return { ok: true, accelerator: base.accelerator };
}

// ---------------------------------------------------------------------------
// Клавиатурное событие → акселератор (режим записи в настройках)
// ---------------------------------------------------------------------------

export interface KeyboardEventLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

const KEY_EVENT_MAP: Record<string, string> = {
  ' ': 'Space',
  arrowup: 'Up',
  arrowdown: 'Down',
  arrowleft: 'Left',
  arrowright: 'Right',
  escape: 'Escape',
  enter: 'Enter',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  '+': 'Plus',
  '=': 'Plus', // «+» на клавиатуре с Shift — трактуем как Plus
};

const PURE_MODIFIER_KEYS = new Set(['control', 'ctrl', 'shift', 'alt', 'altgraph', 'meta', 'os']);

/**
 * Построить акселератор Electron из клавиатурного события.
 * Чистое нажатие модификатора возвращает null (запись продолжается).
 * Ctrl в Windows/Linux трактуется как CommandOrControl — именно так приложение его регистрирует.
 */
export function acceleratorFromKeyboardEvent(event: KeyboardEventLike): string | null {
  const keyRaw = event.key;
  if (!keyRaw) return null;
  const keyLower = keyRaw.toLowerCase();
  if (PURE_MODIFIER_KEYS.has(keyLower)) return null;

  let keyToken: string | null = KEY_EVENT_MAP[keyLower] ?? null;
  if (!keyToken) {
    if (SINGLE_ALNUM.test(keyRaw)) keyToken = keyRaw.toUpperCase();
    else if (FUNCTION_KEY.test(keyLower)) keyToken = `F${Number(keyLower.slice(1))}`;
    else if (PUNCTUATION_KEYS.has(keyRaw)) keyToken = keyRaw;
  }
  if (!keyToken) return null;

  const modifiers: string[] = [];
  if (event.ctrlKey) modifiers.push('CommandOrControl');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');
  if (event.metaKey) modifiers.push('Super');
  return joinAccelerator({ modifiers, key: keyToken });
}

// ---------------------------------------------------------------------------
// Сохранение с откатом, если сочетание не зарегистрировалось
// ---------------------------------------------------------------------------

export interface ShortcutCommitDeps {
  /** Сохранить привязки (уходит в main, где сразу идёт перерегистрация). */
  save: (bindings: ShortcutBindings | undefined) => Promise<void>;
  /** Статус регистрации после сохранения. */
  getStatus: () => Promise<ShortcutRegistrationStatus>;
}

/**
 * Сохраняет новые привязки и проверяет регистрацию затронутых действий.
 * Если главное не смогло зарегистрировать сочетание (занято другой
 * программой) — откатывает на прежние привязки и возвращает действие.
 * Статус недоступен (браузерный предпросмотр) — считаем коммит успешным.
 */
export async function commitShortcutBindings(
  deps: ShortcutCommitDeps,
  next: ShortcutBindings | undefined,
  previous: ShortcutBindings | undefined,
  checkActions: readonly MediaShortcutAction[],
): Promise<{ ok: true } | { ok: false; action: MediaShortcutAction }> {
  await deps.save(next);
  let status: ShortcutRegistrationStatus | null = null;
  try {
    status = await deps.getStatus();
  } catch {
    status = null;
  }
  if (!status) return { ok: true };
  const conflicted = checkActions.find((action) => status?.[action] === 'conflict');
  if (!conflicted) return { ok: true };
  await deps.save(previous);
  return { ok: false, action: conflicted };
}
