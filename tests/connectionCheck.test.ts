import { describe, expect, it } from 'vitest';
import {
  isSoundCloudAvailable,
  runConnectionCheck,
} from '../src/shared/connectionCheck';
import type { NetworkDiagnostics } from '../src/shared/types';

function diag(partial: Partial<NetworkDiagnostics>): NetworkDiagnostics {
  return {
    proxyReachable: true,
    webReachable: false,
    apiReachable: false,
    cdnReachable: false,
    checkedAt: 0,
    ...partial,
  };
}

describe('isSoundCloudAvailable', () => {
  it('requires the site and the API (or a valid client id)', () => {
    expect(isSoundCloudAvailable(diag({ webReachable: true, apiReachable: true }))).toBe(true);
    expect(isSoundCloudAvailable(diag({ webReachable: true, clientIdValid: true }))).toBe(true);
    expect(isSoundCloudAvailable(diag({ webReachable: true }))).toBe(false);
    expect(isSoundCloudAvailable(diag({ apiReachable: true }))).toBe(false);
    expect(isSoundCloudAvailable(diag({ proxyReachable: true, cdnReachable: true }))).toBe(false);
    expect(isSoundCloudAvailable(null)).toBe(false);
    expect(isSoundCloudAvailable(undefined)).toBe(false);
  });
});

describe('runConnectionCheck', () => {
  it('reports available only on a real successful answer', async () => {
    const outcome = await runConnectionCheck(async () => diag({ webReachable: true, apiReachable: true }));
    expect(outcome.state).toBe('available');
  });

  it('reports unavailable when the site does not answer', async () => {
    const outcome = await runConnectionCheck(async () => diag({ error: 'blocked' }));
    expect(outcome.state).toBe('unavailable');
    if (outcome.state === 'unavailable') expect(outcome.diagnostics?.error).toBe('blocked');
  });

  it('reports unavailable (not a false success) when the call throws', async () => {
    const outcome = await runConnectionCheck(async () => {
      throw new Error('ipc down');
    });
    expect(outcome.state).toBe('unavailable');
    if (outcome.state === 'unavailable') expect(outcome.error).toContain('ipc down');
  });

  it('times out instead of hanging forever', async () => {
    const outcome = await runConnectionCheck(
      () => new Promise<NetworkDiagnostics>(() => undefined),
      20,
    );
    expect(outcome.state).toBe('timeout');
  });
});
