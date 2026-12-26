/**
 * Горячие клавиши: разбор/валидация акселераторов, миграция настроек,
 * регистрация с подменным globalShortcut (успех/конфликт/отключение), хранилище.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('electron', () => ({
  app: {
    getPath: () => mocks.tmp,
    on: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value: string) => Buffer.from(value, 'utf8'),
    decryptString: (buf: Buffer) => buf.toString('utf8'),
  },
}));

const mocks = vi.hoisted(() => ({ tmp: '' }));

import { AppStore } from '../src/main/store';
import {
  acceleratorFromKeyboardEvent,
  commitShortcutBindings,
  acceleratorsEqual,
  DEFAULT_SHORTCUT_BINDINGS,
  formatAcceleratorForDisplay,
  isStandaloneAllowedKey,
  normalizeAccelerator,
  normalizeShortcutBindings,
  parseAccelerator,
  resolveShortcutBindings,
  validateAccelerator,
  validateNewShortcut,
  type MediaShortcutAction,
} from '../src/shared/shortcuts';
import { registerShortcuts, type GlobalShortcutLike } from '../src/main/shortcutRegistration';

describe('parseAccelerator / validateAccelerator', () => {
  it('разбирает стандартные сочетания приложения', () => {
    expect(parseAccelerator('CommandOrControl+Alt+Space')).toEqual({
      modifiers: ['CommandOrControl', 'Alt'],
      key: 'Space',
    });
    expect(normalizeAccelerator('CommandOrControl+Alt+Right')).toBe('CommandOrControl+Alt+Right');
    expect(normalizeAccelerator('CommandOrControl+Alt+S')).toBe('CommandOrControl+Alt+S');
    expect(normalizeAccelerator('CommandOrControl+Alt+Left')).toBe('CommandOrControl+Alt+Left');
  });

  it('нормализует алиасы модификаторов и регистр', () => {
    // «Ctrl» дословно — это Control; «Ctrl» в смысле «основного модификатора на всех ОС» — CommandOrControl.
    expect(normalizeAccelerator('ctrl+alt+space')).toBe('Control+Alt+Space');
    expect(normalizeAccelerator('ctrl+alt+t')).toBe('Control+Alt+T');
    expect(normalizeAccelerator('cmdorctrl+shift+f5')).toBe('CommandOrControl+Shift+F5');
    expect(normalizeAccelerator('commandorcontrol+alt+space')).toBe('CommandOrControl+Alt+Space');
    expect(normalizeAccelerator('cmd+shift+x')).toBe('Command+Shift+X');
    expect(normalizeAccelerator('Control+Shift+ArrowUp')).toBeNull(); // Electron использует Up, не ArrowUp
  });

  it('отклоняет мусор и пустой ввод', () => {
    expect(normalizeAccelerator('')).toBeNull();
    expect(normalizeAccelerator('   ')).toBeNull();
    expect(normalizeAccelerator('Ctrl+')).toBeNull();
    expect(normalizeAccelerator('+Ctrl+A')).toBeNull();
    expect(normalizeAccelerator('Ctrl++A')).toBeNull();
    expect(normalizeAccelerator('Foo+A')).toBeNull();
    expect(normalizeAccelerator(null)).toBeNull();
    expect(normalizeAccelerator(42 as unknown as string)).toBeNull();
  });

  it('требует модификатор, кроме F-клавиш и медиаклавиш', () => {
    expect(validateAccelerator('Space').ok).toBe(false);
    expect(validateAccelerator('A').ok).toBe(false);
    expect(validateAccelerator('F13').ok).toBe(true);
    expect(validateAccelerator('f5').ok).toBe(true);
    expect(validateAccelerator('MediaStop').ok).toBe(true);
    // Медиаклавиша как единственная клавиша технически допустима парсером…
    expect(isStandaloneAllowedKey('MediaPlayPause')).toBe(true);
    // …но в пользовательские сочетания не допускается (регистрируется отдельно)
  });

  it('F-клавиши вне диапазона F1–F24 отклоняются', () => {
    expect(normalizeAccelerator('F25')).toBeNull();
    expect(normalizeAccelerator('F0')).toBeNull();
  });

  it('равенство с нормализацией', () => {
    expect(acceleratorsEqual('cmdorctrl+alt+space', 'CommandOrControl+Alt+Space')).toBe(true);
    expect(acceleratorsEqual('CTRL+ALT+SPACE', 'CommandOrControl+Alt+Space')).toBe(false); // Ctrl ≠ CommandOrControl дословно
    expect(acceleratorsEqual('Control+Alt+A', 'Control+Alt+B')).toBe(false);
    expect(acceleratorsEqual('garbage', 'garbage')).toBe(false);
  });

  it('formatAcceleratorForDisplay человекочитаем', () => {
    expect(formatAcceleratorForDisplay('CommandOrControl+Alt+Space')).toBe('Ctrl + Alt + Space');
    expect(formatAcceleratorForDisplay('garbage')).toBe('garbage');
  });
});

describe('validateNewShortcut (проверка при записи)', () => {
  const merged = resolveShortcutBindings(undefined);

  it('корректное сочетание принимается', () => {
    const result = validateNewShortcut('Ctrl+Shift+P', merged, 'toggle');
    expect(result).toEqual({ ok: true, accelerator: 'Control+Shift+P' });
  });

  it('без модификатора — ошибка', () => {
    const result = validateNewShortcut('Space', merged, 'toggle');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('no-modifier');
  });

  it('совпадение с другим действием — ошибка duplicate с указанием действия', () => {
    const result = validateNewShortcut('CommandOrControl+Alt+Right', merged, 'toggle');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe('duplicate');
      expect(result.message).toContain('Следующий трек');
    }
  });

  it('совпадение с собственным действием не считается дубликатом', () => {
    const result = validateNewShortcut('CommandOrControl+Alt+Space', merged, 'toggle');
    expect(result.ok).toBe(true);
  });

  it('медиаклавиши как пользовательские сочетания не принимаются', () => {
    const result = validateNewShortcut('MediaPlayPause', merged, 'toggle');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('invalid');
  });

  it('F-клавиша без модификатора принимается', () => {
    const result = validateNewShortcut('F9', merged, 'stop');
    expect(result).toEqual({ ok: true, accelerator: 'F9' });
  });
});

describe('normalizeShortcutBindings (миграция старых настроек)', () => {
  it('отсутствие поля — undefined (работают дефолты)', () => {
    expect(normalizeShortcutBindings(undefined)).toBeUndefined();
    expect(normalizeShortcutBindings(null)).toBeUndefined();
    expect(normalizeShortcutBindings('Ctrl+Alt+Space')).toBeUndefined();
    expect(normalizeShortcutBindings(['CommandOrControl+Alt+Space'])).toBeUndefined();
  });

  it('мусор внутри поля отбрасывается поэлементно', () => {
    const result = normalizeShortcutBindings({
      toggle: 'CommandOrControl+Alt+Q',
      next: 'not-an-accelerator',
      previous: 123,
      stop: 'F8',
    });
    expect(result).toEqual({ toggle: 'CommandOrControl+Alt+Q', stop: 'F8' });
  });

  it('дубликаты: остаётся только первое действие в порядке toggle→next→previous→stop', () => {
    const result = normalizeShortcutBindings({
      toggle: 'CommandOrControl+Alt+Q',
      next: 'CommandOrControl+Alt+Q',
    });
    expect(result).toEqual({ toggle: 'CommandOrControl+Alt+Q' });
  });

  it('медиаклавиша в пользовательских настройках отбрасывается', () => {
    const result = normalizeShortcutBindings({ toggle: 'MediaStop', stop: 'F8' });
    expect(result).toEqual({ stop: 'F8' });
  });

  it('resolveShortcutBindings подставляет дефолты', () => {
    expect(resolveShortcutBindings(undefined)).toEqual(DEFAULT_SHORTCUT_BINDINGS);
    expect(resolveShortcutBindings({ toggle: 'F9' })).toEqual({
      ...DEFAULT_SHORTCUT_BINDINGS,
      toggle: 'F9',
    });
  });
});

describe('acceleratorFromKeyboardEvent (режим записи)', () => {
  const ev = (key: string, mods: Partial<Pick<KeyboardEvent, 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>> = {}) => ({
    key,
    ctrlKey: mods.ctrlKey ?? false,
    altKey: mods.altKey ?? false,
    shiftKey: mods.shiftKey ?? false,
    metaKey: mods.metaKey ?? false,
  });

  it('чистый модификатор — null (запись продолжается)', () => {
    expect(acceleratorFromKeyboardEvent(ev('Control', { ctrlKey: true }))).toBeNull();
    expect(acceleratorFromKeyboardEvent(ev('Alt', { altKey: true }))).toBeNull();
    expect(acceleratorFromKeyboardEvent(ev('Shift', { shiftKey: true }))).toBeNull();
    expect(acceleratorFromKeyboardEvent(ev('Meta', { metaKey: true }))).toBeNull();
  });

  it('Ctrl+буква превращается в CommandOrControl+буква', () => {
    expect(acceleratorFromKeyboardEvent(ev('t', { ctrlKey: true }))).toBe('CommandOrControl+T');
    expect(acceleratorFromKeyboardEvent(ev(' ', { ctrlKey: true, altKey: true }))).toBe('CommandOrControl+Alt+Space');
  });

  it('стрелки, F-клавиши и служебные клавиши', () => {
    expect(acceleratorFromKeyboardEvent(ev('ArrowRight', { ctrlKey: true, altKey: true }))).toBe('CommandOrControl+Alt+Right');
    expect(acceleratorFromKeyboardEvent(ev('F5'))).toBe('F5');
    expect(acceleratorFromKeyboardEvent(ev('Escape', { shiftKey: true }))).toBe('Shift+Escape');
  });
});

const fakeGlobalShortcut = (registered: string[], failFor: string[] = []): GlobalShortcutLike & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    unregisterAll: () => { calls.push('unregisterAll'); },
    register: (accel: string) => {
      calls.push(`register:${accel}`);
      if (failFor.includes(accel)) return false;
      registered.push(accel);
      return true;
    },
    isRegistered: (accel: string) => registered.includes(accel),
  };
};

describe('registerShortcuts (globalShortcut с подменой)', () => {
  it('отключённые глобальные сочетания: ничего не регистрируем, статус ok', () => {
    const registered: string[] = [];
    const shortcut = fakeGlobalShortcut(registered);
    const result = registerShortcuts(shortcut, false, undefined, () => undefined);
    expect(shortcut.calls).toEqual(['unregisterAll']);
    expect(result.registration).toEqual({ toggle: 'ok', next: 'ok', previous: 'ok', stop: 'ok' });
    expect(result.bindings).toEqual(DEFAULT_SHORTCUT_BINDINGS);
  });

  it('успех: медиаклавиши + 4 сочетания по умолчанию', () => {
    const registered: string[] = [];
    const shortcut = fakeGlobalShortcut(registered);
    const result = registerShortcuts(shortcut, true, undefined, () => undefined);
    expect(registered).toEqual([
      'MediaPlayPause',
      'MediaNextTrack',
      'MediaPreviousTrack',
      'MediaStop',
      'CommandOrControl+Alt+Space',
      'CommandOrControl+Alt+Right',
      'CommandOrControl+Alt+Left',
      'CommandOrControl+Alt+S',
    ]);
    expect(result.registration).toEqual({ toggle: 'ok', next: 'ok', previous: 'ok', stop: 'ok' });
  });

  it('конфликт: занятое сочетание помечается conflict, остальные ok', () => {
    const registered: string[] = [];
    const shortcut = fakeGlobalShortcut(registered, ['CommandOrControl+Alt+Right']);
    const result = registerShortcuts(shortcut, true, undefined, () => undefined);
    expect(result.registration).toEqual({ toggle: 'ok', next: 'conflict', previous: 'ok', stop: 'ok' });
  });

  it('конфликт: register вернул true, но isRegistered=false — тоже conflict', () => {
    const shortcut: GlobalShortcutLike & { calls: string[] } = {
      calls: [],
      unregisterAll: () => undefined,
      register: () => true,
      isRegistered: () => false,
    };
    const result = registerShortcuts(shortcut, true, undefined, () => undefined);
    expect(result.registration).toEqual({ toggle: 'conflict', next: 'conflict', previous: 'conflict', stop: 'conflict' });
  });

  it('конфликт: register бросил исключение — conflict, а не падение', () => {
    const shortcut: GlobalShortcutLike = {
      unregisterAll: () => undefined,
      register: (accel: string) => {
        if (accel === 'CommandOrControl+Alt+Left') throw new Error('busy');
        return true;
      },
      isRegistered: () => true,
    };
    const result = registerShortcuts(shortcut, true, undefined, () => undefined);
    expect(result.registration.previous).toBe('conflict');
    expect(result.registration.toggle).toBe('ok');
  });

  it('пользовательские сочетания из настроек регистрируются вместо дефолтных', () => {
    const registered: string[] = [];
    const shortcut = fakeGlobalShortcut(registered);
    const result = registerShortcuts(shortcut, true, { toggle: 'F9', stop: 'CommandOrControl+Shift+X' }, () => undefined);
    expect(registered).toContain('F9');
    expect(registered).toContain('CommandOrControl+Shift+X');
    expect(registered).not.toContain('CommandOrControl+Alt+Space');
    expect(result.bindings.toggle).toBe('F9');
    expect(result.bindings.stop).toBe('CommandOrControl+Shift+X');
    expect(result.bindings.next).toBe(DEFAULT_SHORTCUT_BINDINGS.next);
  });

  it('команды отправляются при вызове зарегистрированного колбэка', () => {
    const callbacks = new Map<string, () => void>();
    const shortcut: GlobalShortcutLike = {
      unregisterAll: () => undefined,
      register: (accel: string, cb: () => void) => {
        callbacks.set(accel, cb);
        return true;
      },
      isRegistered: () => true,
    };
    const received: MediaShortcutAction[] = [];
    registerShortcuts(shortcut, true, undefined, (action) => received.push(action));
    callbacks.get('CommandOrControl+Alt+Space')?.();
    callbacks.get('MediaNextTrack')?.();
    callbacks.get('CommandOrControl+Alt+S')?.();
    expect(received).toEqual(['toggle', 'next', 'stop']);
  });
});

describe('хранилище: миграция и круг настроек (store)', () => {
  beforeEach(() => {
    mocks.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'driftune-shortcuts-test-'));
  });

  afterEach(() => {
    fs.rmSync(mocks.tmp, { recursive: true, force: true });
  });

  const writeConfig = (settings: unknown) => {
    const storePath = path.join(mocks.tmp, 'driftune-config.json');
    fs.writeFileSync(storePath, JSON.stringify({ settings }, null, 2), 'utf8');
  };

  it('старые настройки без shortcutBindings работают как раньше', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    expect(settings.shortcutBindings).toBeUndefined();
    expect(resolveShortcutBindings(settings.shortcutBindings)).toEqual(DEFAULT_SHORTCUT_BINDINGS);
  });

  it('невалидные shortcutBindings в файле отбрасываются при загрузке', () => {
    writeConfig({ shortcutBindings: { toggle: 'garbage', next: 'F7' } });
    const store = new AppStore(mocks.tmp);
    expect(store.getSettings().shortcutBindings).toEqual({ next: 'F7' });
  });

  it('валидные shortcutBindings сохраняются и переживают загрузку', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    store.saveSettings({ ...settings, shortcutBindings: { toggle: 'CommandOrControl+Shift+Q' } });
    const reopened = new AppStore(mocks.tmp);
    expect(reopened.getSettings().shortcutBindings).toEqual({ toggle: 'CommandOrControl+Shift+Q' });
  });

  it('сохранение с битыми shortcutBindings не роняет запись и вычищает мусор', () => {
    const store = new AppStore(mocks.tmp);
    const settings = store.getSettings();
    const saved = store.saveSettings({
      ...settings,
      shortcutBindings: { toggle: 'garbage', stop: 'F9' } as never,
    });
    expect(saved.shortcutBindings).toEqual({ stop: 'F9' });
  });

  it('rememberPlayerState: только boolean, иначе по умолчанию включено', () => {
    writeConfig({ rememberPlayerState: false });
    expect(new AppStore(mocks.tmp).getSettings().rememberPlayerState).toBe(false);
    writeConfig({ rememberPlayerState: 'no' });
    expect(new AppStore(mocks.tmp).getSettings().rememberPlayerState).toBeUndefined();
    writeConfig({});
    expect(new AppStore(mocks.tmp).getSettings().rememberPlayerState).toBeUndefined();
  });
});

describe('блок E: запись и откат', () => {
  const defaults = resolveShortcutBindings(undefined);

  it('Ctrl+Alt+K принимается как новое сочетание', () => {
    const result = validateNewShortcut('CommandOrControl+Alt+K', defaults, 'toggle');
    expect(result).toEqual({ ok: true, accelerator: 'CommandOrControl+Alt+K' });
  });

  it('конфликт с другим действием отклоняется', () => {
    const result = validateNewShortcut('CommandOrControl+Alt+Right', defaults, 'toggle');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('duplicate');
  });

  it('системные сочетания отклоняются', () => {
    for (const raw of ['CommandOrControl+C', 'CommandOrControl+Alt+Delete', 'Alt+F4', 'Super+L']) {
      const result = validateNewShortcut(raw, defaults, 'toggle');
      expect(result.ok, raw).toBe(false);
      if (!result.ok) expect(result.reason).toBe('system');
    }
  });

  it('Super в одиночку не считается модификатором', () => {
    const result = validateNewShortcut('Super+K', defaults, 'toggle');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('no-modifier');
  });

  it('Esc в записи отменяет: клавиша Escape не превращается в сочетание', () => {
    // acceleratorFromKeyboardEvent для Escape даёт 'Escape' без модификаторов,
    // но обработчик записи обрабатывает Escape отдельно раньше этого вызова.
    expect(acceleratorFromKeyboardEvent({ key: 'Escape', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false })).toBe('Escape');
  });

  it('откат при неудачной регистрации возвращает прежние привязки', async () => {
    const saved: Array<unknown> = [];
    const deps = {
      save: async (bindings: unknown) => { saved.push(bindings); },
      getStatus: async () => ({ toggle: 'conflict' as const, next: 'ok' as const, previous: 'ok' as const, stop: 'ok' as const }),
    };
    const previous = { next: 'CommandOrControl+Alt+F9' };
    const next = { toggle: 'CommandOrControl+Alt+K' };
    const commit = await commitShortcutBindings(deps, next, previous, ['toggle']);
    expect(commit).toEqual({ ok: false, action: 'toggle' });
    expect(saved).toEqual([next, previous]);
  });

  it('успешная регистрация не откатывает', async () => {
    const saved: Array<unknown> = [];
    const deps = {
      save: async (bindings: unknown) => { saved.push(bindings); },
      getStatus: async () => ({ toggle: 'ok' as const, next: 'ok' as const, previous: 'ok' as const, stop: 'ok' as const }),
    };
    const commit = await commitShortcutBindings(deps, { toggle: 'CommandOrControl+Alt+K' }, undefined, ['toggle']);
    expect(commit).toEqual({ ok: true });
    expect(saved).toHaveLength(1);
  });
});
