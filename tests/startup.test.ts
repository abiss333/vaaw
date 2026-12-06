import { describe, expect, it, vi } from 'vitest';
import { launchWithNetwork } from '../src/main/startup';
describe('startup independent of proxy', () => {
  it('shows the window before starting a slow network connection', async () => {
    const order: string[] = [];
    let finish!: () => void;
    const ready = launchWithNetwork(() => order.push('window'), () => {
      order.push('network'); return new Promise<void>((resolve) => { finish = resolve; });
    }, vi.fn());
    expect(order).toEqual(['window']);
    await Promise.resolve(); expect(order).toEqual(['window', 'network']);
    finish(); await ready;
  });
  it('does not tear down the UI when the proxy fails', async () => {
    const window = vi.fn(), error = vi.fn();
    await launchWithNetwork(window, async () => { throw new Error('SOCKS unavailable'); }, error);
    expect(window).toHaveBeenCalledTimes(1); expect(error).toHaveBeenCalledTimes(1);
  });
  it('handles synchronous network initialization errors too', async () => {
    const error = vi.fn();
    await launchWithNetwork(vi.fn(), () => { throw new Error('failed'); }, error);
    expect(error).toHaveBeenCalledTimes(1);
  });
});
