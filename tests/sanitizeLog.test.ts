import { describe, expect, it } from 'vitest';
import { buildSupportReport, sanitizeLogText } from '../src/shared/sanitizeLog';

describe('sanitizeLogText', () => {
  it('masks full proxy and subscription URLs', () => {
    const input = [
      'vless://11111111-2222-3333-4444-555555555555@nl.example.com:443?type=tcp&security=reality&pbk=SUPERSECRETKEY&sni=addons.mozilla.org#id',
      'ss://YWVzLTI1Ni1nY206dGVzdA@proxy.example.com:10808#node',
      'https://sub.example.com/aaaabbbbccccddddeeeeffff?token=secretsub',
      'socks5://user:pass@127.0.0.1:10808',
      'trojan://mypassword@example.com:443?security=tls#x',
    ].join('\n');
    const out = sanitizeLogText(input);
    for (const leak of ['SUPERSECRETKEY', 'YWVzLTI1Ni1nY206dGVzdA', 'aaaabbbbccccddddeeeeffff', 'user:pass', 'mypassword', 'addons.mozilla.org']) {
      expect(out).not.toContain(leak);
    }
  });

  it('masks token/cookie key-value pairs with and without quotes', () => {
    const input = 'oauth_token=1-234567-890123-abcdef\n"access_token":"abcDEF123456ghi"\ntoken: plainvalue123';
    const out = sanitizeLogText(input);
    expect(out).not.toContain('1-234567-890123-abcdef');
    expect(out).not.toContain('abcDEF123456ghi');
    expect(out).not.toContain('plainvalue123');
  });

  it('masks Authorization headers and Bearer tokens', () => {
    const out = sanitizeLogText('Authorization: Bearer 1-123456-789012-abcdEFGH\nSet-Cookie: datadome=AbCdEfGh1234; path=/');
    expect(out).not.toContain('1-123456-789012-abcdEFGH');
    expect(out).not.toContain('AbCdEfGh1234');
    expect(out.toLowerCase()).toContain('authorization');
  });

  it('masks long opaque secret runs but keeps ordinary words', () => {
    const out = sanitizeLogText('всё хорошо abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789 и нормальный текст');
    expect(out).not.toContain('abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789');
    expect(out).toContain('нормальный текст');
  });

  it('keeps innocuous diagnostics intact', () => {
    const input = 'Startup network diagnostics failed: Error: request timed out (30000ms)\nNetwork initialization completed';
    expect(sanitizeLogText(input)).toBe(input);
  });
});

describe('buildSupportReport', () => {
  it('assembles header and tail, then sanitizes everything', () => {
    const log = `${Array.from({ length: 40 }, (_, i) => `line ${i} oauth_token=secret-token-${i}-value`).join('\n')}`;
    const report = buildSupportReport(
      { appVersion: '0.12.7', platform: 'win32', arch: 'x64', networkMode: 'singbox-uri', networkSummary: 'порт ✓, сайт ✗ (403)' },
      log
    );
    expect(report).toContain('Driftune 0.12.7');
    expect(report).toContain('Режим сети: singbox-uri');
    expect(report).toContain('line 39');
    expect(report).toContain('line 40'.replace('40', '39'));
    for (let i = 30; i < 40; i += 1) {
      expect(report).not.toContain(`secret-token-${i}-value`);
    }
  });

  it('caps the log tail to the last lines', () => {
    const log = Array.from({ length: 500 }, (_, i) => `entry-${i}`).join('\n');
    const report = buildSupportReport({ appVersion: '0.12.7', platform: 'win32', arch: 'x64' }, log, 100);
    expect(report).toContain('entry-499');
    expect(report).not.toContain('entry-399');
  });
});
