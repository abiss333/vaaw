import { describe, expect, it } from 'vitest';
import { cspMetaTag, DRIFTUNE_CSP } from '../src/shared/csp';

const directive = (name: string): string => {
  const part = DRIFTUNE_CSP.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `));
  return part ?? '';
};

describe('DRIFTUNE_CSP — политика основного окна', () => {
  it('базовые ограничения на месте', () => {
    expect(directive('default-src')).toBe("default-src 'self'");
    expect(directive('object-src')).toBe("object-src 'none'");
    expect(directive('base-uri')).toBe("base-uri 'none'");
    expect(DRIFTUNE_CSP).not.toContain('frame-ancestors');
    expect(directive('form-action')).toBe("form-action 'none'");
    expect(directive('manifest-src')).toBe("manifest-src 'self'");
  });

  it('скрипты только свои, без unsafe-eval и без внешних скриптов', () => {
    expect(directive('script-src')).toBe("script-src 'self'");
    expect(DRIFTUNE_CSP).not.toContain('unsafe-eval');
    expect(DRIFTUNE_CSP).not.toMatch(/script-src[^;]*https?:/);
    expect(DRIFTUNE_CSP).not.toMatch(/script-src[^;]*\*/);
  });

  it('стили: свои + inline (React style-атрибуты), скрипты это не касается', () => {
    expect(directive('style-src')).toContain("'self'");
    expect(directive('style-src')).toContain("'unsafe-inline'");
  });

  it('обложки и аватары: свои, data/blob (превью, демо) и CDN SoundCloud', () => {
    const img = directive('img-src');
    expect(img).toContain("'self'");
    expect(img).toContain('data:');
    expect(img).toContain('blob:');
    expect(img).toContain('https://*.sndcdn.com');
    expect(img).toContain('https://*.soundcloud.com');
    expect(img).toContain('https://*.soundcloud.cloud');
  });

  it('звук: локальный ретранслятор 127.0.0.1, blob: (MSE), CDN SoundCloud; воркер hls.js — blob:', () => {
    expect(directive('media-src')).toContain('http://127.0.0.1:*');
    expect(directive('media-src')).toContain('blob:');
    expect(directive('media-src')).toContain('https://*.sndcdn.com');
    expect(directive('media-src')).toContain('https://*.soundcloud.cloud');
    expect(directive('connect-src')).toContain('http://127.0.0.1:*');
    expect(directive('connect-src')).toContain('https://*.sndcdn.com');
    expect(directive('connect-src')).toContain('https://*.soundcloud.cloud');
    expect(directive('worker-src')).toContain('blob:');
  });

  it('шрифты: свои и data: (встроенных файловых шрифтов нет, системный стек)', () => {
    expect(directive('font-src')).toContain("'self'");
    expect(directive('font-src')).toContain('data:');
  });

  it('meta-тег корректен и содержит всю политику', () => {
    const tag = cspMetaTag();
    expect(tag).toMatch(/^<meta http-equiv="Content-Security-Policy" content="[^"]+" \/>$/);
    expect(tag).toContain('default-src &#39;self&#39;'.replace(/&#39;/g, "'"));
    expect(tag).toContain(DRIFTUNE_CSP);
  });
});
