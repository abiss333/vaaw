import { describe, expect, it } from 'vitest';
import {
  SessionExpiryController,
  isSessionContentAllowed,
  isSessionExpired,
  type SessionExpiryProbe,
} from '../src/shared/sessionExpiry';

const authed: SessionExpiryProbe = { isAuthenticated: true, isDemoMode: false, error: undefined };
const expired: SessionExpiryProbe = {
  isAuthenticated: false,
  isDemoMode: false,
  error: 'SoundCloud API HTTP 401: Сессия отклонена. Требуется новый вход в SoundCloud.',
};
const otherError: SessionExpiryProbe = {
  isAuthenticated: false,
  isDemoMode: false,
  error: 'Сеть недоступна: таймаут соединения',
};
const demo: SessionExpiryProbe = { isAuthenticated: false, isDemoMode: true, error: undefined };

describe('isSessionExpired', () => {
  it('detects a rejected session only from HTTP 401 without demo/auth', () => {
    expect(isSessionExpired(expired)).toBe(true);
    expect(isSessionExpired(authed)).toBe(false);
    expect(isSessionExpired(otherError)).toBe(false);
    expect(isSessionExpired(demo)).toBe(false);
    expect(isSessionExpired({ ...expired, error: null })).toBe(false);
  });

  it('keeps account content reachable for the current queue/tab after 401', () => {
    expect(isSessionContentAllowed(false, true)).toBe(true);
    expect(isSessionContentAllowed(false, false)).toBe(false);
    expect(isSessionContentAllowed(true, false)).toBe(true);
  });
});

describe('SessionExpiryController', () => {
  it('shows the reauth window exactly once per expiry episode', () => {
    const controller = new SessionExpiryController();
    expect(controller.update(expired)).toBe('show');
    expect(controller.update(expired)).toBeNull();
    expect(controller.update(expired)).toBeNull();
  });

  it('does not show for other errors or for never-logged-in/demo states', () => {
    const controller = new SessionExpiryController();
    expect(controller.update(otherError)).toBeNull();
    expect(controller.update(demo)).toBeNull();
    expect(controller.update({ isAuthenticated: false, isDemoMode: false, error: undefined })).toBeNull();
  });

  it('resets after re-login: the next 401 opens the window again', () => {
    const controller = new SessionExpiryController();
    expect(controller.update(expired)).toBe('show');
    expect(controller.update(authed)).toBeNull();
    // Сессия снова отклонена — новый эпизод, новое окно.
    expect(controller.update(expired)).toBe('show');
  });

  it('dismiss keeps the window closed for the current episode', () => {
    const controller = new SessionExpiryController();
    expect(controller.update(expired)).toBe('show');
    controller.dismiss();
    expect(controller.update(expired)).toBeNull();
    // После повторного входа — новый эпизод, окно снова доступно.
    controller.update(authed);
    expect(controller.update(expired)).toBe('show');
  });

  it('simulates the 401 → re-login → queue-preserving flow with real snapshots', () => {
    const controller = new SessionExpiryController();
    // Очередь и вкладка — то, что держит renderer; контроллер их не трогает.
    const queue = [{ id: 11, title: 'Track A' }] as Array<{ id: number; title: string }>;
    let tab: 'wave' | 'likes' | 'history' = 'likes';
    const queueRef = queue;

    controller.update(authed);
    // Приходит 401: окно показываем один раз, очередь и вкладку не трогаем.
    expect(controller.update(expired)).toBe('show');
    expect(isSessionContentAllowed(false, isSessionExpired(expired))).toBe(true);
    expect(queue).toBe(queueRef);
    expect(tab).toBe('likes');

    // Повторный вход: окно больше не показывается само, состояние не меняется.
    expect(controller.update(authed)).toBeNull();
    expect(isSessionContentAllowed(true, isSessionExpired(authed))).toBe(true);
    expect(queue).toBe(queueRef);
    expect(tab).toBe('likes');
  });
});
