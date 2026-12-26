import { describe, expect, it } from 'vitest';
import { classifyNetworkProbeFailure } from '../src/shared/networkProbe';

describe('classifyNetworkProbeFailure', () => {
  it('classifies 401 as token problem', () => {
    expect(classifyNetworkProbeFailure('direct', { status: 401 })).toContain('401');
    expect(classifyNetworkProbeFailure('proxy', { status: 401 })).toContain('Войдите');
  });

  it('classifies 403 without jargon', () => {
    const text = classifyNetworkProbeFailure('proxy', { status: 403 });
    expect(text).toContain('403');
    expect(text).toContain('другой узел');
    expect(text).not.toMatch(/VLESS|sing-box/i);
  });

  it('classifies 5xx as SoundCloud outage', () => {
    expect(classifyNetworkProbeFailure('direct', { status: 503 })).toContain('503');
  });

  it('classifies connection refused as unreachable proxy in proxy mode', () => {
    const text = classifyNetworkProbeFailure('proxy', { error: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    expect(text).toContain('Прокси недоступен');
  });

  it('classifies connection refused as unreachable SoundCloud in direct mode', () => {
    const text = classifyNetworkProbeFailure('direct', { error: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
    expect(text).toContain('Нет соединения с SoundCloud');
  });

  it('classifies timeouts separately', () => {
    const text = classifyNetworkProbeFailure('proxy', { error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) });
    expect(text).toContain('не ответил вовремя');
    expect(classifyNetworkProbeFailure('direct', { timedOut: true })).toContain('не ответил вовремя');
  });

  it('classifies DNS failures', () => {
    const text = classifyNetworkProbeFailure('proxy', { error: Object.assign(new Error('getaddrinfo ENOTFOUND host'), { code: 'ENOTFOUND' }) });
    expect(text).toContain('адрес');
  });

  it('classifies TLS/certificate failures with an allowInsecure caution', () => {
    const text = classifyNetworkProbeFailure('direct', { error: Object.assign(new Error('self-signed certificate'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' }) });
    expect(text).toContain('сертификат');
    expect(text).toContain('allowInsecure');
  });

  it('falls back to a plain reason with the raw detail trimmed', () => {
    const text = classifyNetworkProbeFailure('direct', { error: new Error('weird failure detail') });
    expect(text).toContain('Нет соединения с SoundCloud');
    expect(text).toContain('weird failure detail');
  });
});
