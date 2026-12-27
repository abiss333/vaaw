import { describe, expect, it } from 'vitest';
import {
  normalizeTrackChangeInfo,
  shouldShowTrackNotification,
} from '../src/shared/trackNotification';

describe('track change notification: visibility decision', () => {
  it('shows when enabled and window is minimized', () => {
    expect(shouldShowTrackNotification({ enabled: true, windowMinimized: true, windowVisible: true })).toBe(true);
  });

  it('shows when enabled and window is hidden in the tray', () => {
    expect(shouldShowTrackNotification({ enabled: true, windowMinimized: false, windowVisible: false })).toBe(true);
  });

  it('stays silent while the window is visible (default off covers this too)', () => {
    expect(shouldShowTrackNotification({ enabled: true, windowMinimized: false, windowVisible: true })).toBe(false);
  });

  it('never shows while the setting is off, whatever the window state', () => {
    expect(shouldShowTrackNotification({ enabled: false, windowMinimized: true, windowVisible: false })).toBe(false);
    expect(shouldShowTrackNotification({ enabled: false, windowMinimized: false, windowVisible: false })).toBe(false);
  });
});

describe('track change notification: payload normalization', () => {
  it('trims whitespace and caps field length', () => {
    const info = normalizeTrackChangeInfo({ title: '  My   Track  ', artist: '  Some Artist ' });
    expect(info).toEqual({ title: 'My Track', artist: 'Some Artist' });
    const long = normalizeTrackChangeInfo({ title: 'x'.repeat(500), artist: 'y'.repeat(500) });
    expect(long?.title).toHaveLength(200);
    expect(long?.artist).toHaveLength(200);
  });

  it('rejects payloads without a track title', () => {
    expect(normalizeTrackChangeInfo(null)).toBeNull();
    expect(normalizeTrackChangeInfo({ title: '   ' })).toBeNull();
    expect(normalizeTrackChangeInfo({ artist: 'No title' })).toBeNull();
    expect(normalizeTrackChangeInfo('track')).toBeNull();
  });
});
