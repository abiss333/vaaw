/** Эпоха сети (часть 1): счётчик растёт по bump, подписчики уведомляются, отписка работает. */
import { describe, expect, it } from 'vitest';
import {
  bumpNetworkEpoch,
  getNetworkEpoch,
  resetNetworkEpochForTests,
} from '../src/renderer/utils/networkEpoch';

describe('networkEpoch', () => {
  it('bump увеличивает счётчик монотонно', () => {
    resetNetworkEpochForTests();
    expect(getNetworkEpoch()).toBe(0);
    expect(bumpNetworkEpoch()).toBe(1);
    expect(bumpNetworkEpoch()).toBe(2);
    expect(getNetworkEpoch()).toBe(2);
  });

  it('reset возвращает счётчик к нулю', () => {
    bumpNetworkEpoch();
    resetNetworkEpochForTests();
    expect(getNetworkEpoch()).toBe(0);
  });
});
