/**
 * Регистрация глобальных горячих клавиш плеера (регистрация + проверка isRegistered).
 *
 * Вынесено из index.ts в виде чистой функции с подставным globalShortcut —
 * так успех/конфликт/отключение покрываются юнит-тестами без Electron.
 */
import {
  DEFAULT_SHORTCUT_BINDINGS,
  normalizeShortcutBindings,
  SHORTCUT_ACTIONS,
  type MediaShortcutAction,
  type ShortcutRegistrationStatus,
} from '../shared/shortcuts';

/** Подмножество Electron globalShortcut, нужное для регистрации. */
export interface GlobalShortcutLike {
  unregisterAll(): void;
  register(accelerator: string, callback: () => void): boolean;
  isRegistered(accelerator: string): boolean;
}

export interface RegisterShortcutsResult {
  /** Состояние регистрации каждого действия (медиаклавиши не входят). */
  registration: ShortcutRegistrationStatus;
  /** Эффективные сочетания, которые использовались. */
  bindings: Record<MediaShortcutAction, string>;
}

const ALL_OK: ShortcutRegistrationStatus = { toggle: 'ok', next: 'ok', previous: 'ok', stop: 'ok' };

/**
 * Зарегистрировать медиаклавиши (всегда, если включено) и настраиваемые сочетания.
 * Вызывается сразу после изменений — перезапуск не требуется.
 *
 * Если сочетание не зарегистрировалось (занято системой/другой программой),
 * действие помечается как conflict и дальше не «чинится» молчанием: UI покажет предупреждение.
 * Медиаклавиши по-прежнему регистрируются best-effort, как раньше.
 */
export function registerShortcuts(
  shortcut: GlobalShortcutLike,
  enabled: boolean,
  bindingsInput: unknown,
  onCommand: (action: MediaShortcutAction) => void,
): RegisterShortcutsResult {
  shortcut.unregisterAll();
  const bindings = {
    ...DEFAULT_SHORTCUT_BINDINGS,
    ...(normalizeShortcutBindings(bindingsInput) ?? {}),
  };
  if (!enabled) {
    // Глобальные сочетания отключены — медиаклавиши тоже не трогаем (как и раньше).
    return { registration: { ...ALL_OK }, bindings };
  }

  const mediaKeys: Array<[string, MediaShortcutAction]> = [
    ['MediaPlayPause', 'toggle'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'previous'],
    ['MediaStop', 'stop'],
  ];
  for (const [accel, action] of mediaKeys) {
    try {
      shortcut.register(accel, () => onCommand(action));
    } catch {
      // Медиаклавиши — как раньше: заняты OS/другой программой — просто пропускаем.
    }
  }

  const registration = { ...ALL_OK };
  for (const action of SHORTCUT_ACTIONS) {
    const accel = bindings[action];
    try {
      const registered = shortcut.register(accel, () => onCommand(action));
      const active = shortcut.isRegistered(accel);
      registration[action] = registered !== false && active ? 'ok' : 'conflict';
    } catch {
      registration[action] = 'conflict';
    }
  }
  return { registration, bindings };
}
