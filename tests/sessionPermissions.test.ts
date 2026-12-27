import { describe, expect, it, vi } from 'vitest';
import { denyAllSessionPermissions } from '../src/main/sessionPermissions';

function fakeSession() {
  const handlers: { request?: (...args: any[]) => void; check?: (...args: any[]) => boolean } = {};
  const ses = {
    setPermissionRequestHandler: vi.fn((fn: any) => { handlers.request = fn; }),
    setPermissionCheckHandler: vi.fn((fn: any) => { handlers.check = fn; }),
  };
  return { ses, handlers };
}

describe('denyAllSessionPermissions (persist:soundcloud)', () => {
  it('denies every permission request', () => {
    const { ses, handlers } = fakeSession();
    denyAllSessionPermissions(ses as never);
    const callback = vi.fn();
    for (const permission of ['media', 'geolocation', 'notifications', 'midi', 'pointerLock', 'fullscreen']) {
      callback.mockClear();
      handlers.request?.(null, permission, callback, {});
      expect(callback).toHaveBeenCalledWith(false);
    }
  });

  it('permission checks always answer false', () => {
    const { ses, handlers } = fakeSession();
    denyAllSessionPermissions(ses as never);
    for (const permission of ['media', 'geolocation', 'notifications']) {
      expect(handlers.check?.(null, permission, 'https://soundcloud.com', {})).toBe(false);
    }
  });
});
