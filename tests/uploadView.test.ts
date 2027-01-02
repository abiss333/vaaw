/**
 * Встроенный вид SoundCloud: политика навигации и URL загрузок/редактирования.
 * Вид может ходить только по https на soundcloud.com (+поддомены) и
 * captcha-delivery.com (+поддомены) — всё остальное уходит внешнему браузеру.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  UPLOAD_PAGE_URL,
  buildMyTracksUrl,
  buildTrackEditUrl,
  cssRectToDip,
  intersectUploadBounds,
  isAllowedUploadViewUrl,
  normalizeUploadViewBounds,
} from '../src/shared/uploadView';

describe('isAllowedUploadViewUrl', () => {
  it('разрешает официальные страницы SoundCloud и поддомены', () => {
    expect(isAllowedUploadViewUrl('https://soundcloud.com/upload')).toBe(true);
    expect(isAllowedUploadViewUrl('https://soundcloud.com/bizbtw/german-flow/edit')).toBe(true);
    expect(isAllowedUploadViewUrl('https://m.soundcloud.com/upload')).toBe(true);
    expect(isAllowedUploadViewUrl('https://w.soundcloud.com/player/?url=x')).toBe(true);
    expect(isAllowedUploadViewUrl(UPLOAD_PAGE_URL)).toBe(true);
  });

  it('разрешает captcha-delivery.com и поддомены (проверка DataDome)', () => {
    expect(isAllowedUploadViewUrl('https://captcha-delivery.com/c.js')).toBe(true);
    expect(isAllowedUploadViewUrl('https://geo.captcha-delivery.com/captcha/')).toBe(true);
  });

  it('запрещает http, чужие хосты и хосты-двойники', () => {
    expect(isAllowedUploadViewUrl('http://soundcloud.com/upload')).toBe(false);
    expect(isAllowedUploadViewUrl('https://soundcloud.com.evil.com/upload')).toBe(false);
    expect(isAllowedUploadViewUrl('https://evilsoundcloud.com/upload')).toBe(false);
    expect(isAllowedUploadViewUrl('https://not-soundcloud.com/')).toBe(false);
    expect(isAllowedUploadViewUrl('https://captcha-delivery.com.evil.org/')).toBe(false);
    expect(isAllowedUploadViewUrl('https://google.com/')).toBe(false);
  });

  it('запрещает не-https схемы, креды в URL и мусор', () => {
    expect(isAllowedUploadViewUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedUploadViewUrl('data:text/html,<h1>x</h1>')).toBe(false);
    expect(isAllowedUploadViewUrl('file:///etc/passwd')).toBe(false);
    expect(isAllowedUploadViewUrl('https://user:pass@soundcloud.com/upload')).toBe(false);
    expect(isAllowedUploadViewUrl('')).toBe(false);
    expect(isAllowedUploadViewUrl('не url')).toBe(false);
  });
});

describe('buildTrackEditUrl', () => {
  it('строит /edit из permalink_url трека', () => {
    expect(buildTrackEditUrl('https://soundcloud.com/bizbtw/german-flow')).toBe(
      'https://soundcloud.com/bizbtw/german-flow/edit',
    );
  });

  it('отрезает query/hash и сегменты сверх двух не принимает', () => {
    expect(buildTrackEditUrl('https://soundcloud.com/artist/track?in=playlist/1#x')).toBe(
      'https://soundcloud.com/artist/track/edit',
    );
    expect(buildTrackEditUrl('https://soundcloud.com/onlyone')).toBeNull();
    expect(buildTrackEditUrl('https://soundcloud.com/a/b/c')).toBeNull();
  });

  it('отклоняет чужие хосты, http и мусор', () => {
    expect(buildTrackEditUrl('https://evil.com/artist/track')).toBeNull();
    expect(buildTrackEditUrl('http://soundcloud.com/artist/track')).toBeNull();
    expect(buildTrackEditUrl('https://soundcloud.com.evil.com/a/b')).toBeNull();
    expect(buildTrackEditUrl('')).toBeNull();
    expect(buildTrackEditUrl('garbage')).toBeNull();
  });
});

describe('buildMyTracksUrl', () => {
  it('строит страницу треков пользователя', () => {
    expect(buildMyTracksUrl('bizbtw')).toBe('https://soundcloud.com/bizbtw/tracks');
    expect(buildMyTracksUrl('/bizbtw')).toBe('https://soundcloud.com/bizbtw/tracks');
  });

  it('отклоняет пустой и подозрительный permalink', () => {
    expect(buildMyTracksUrl('')).toBeNull();
    expect(buildMyTracksUrl('../evil')).toBeNull();
    expect(buildMyTracksUrl('a/b')).toBeNull();
    expect(buildMyTracksUrl('user name')).toBeNull();
  });
});

describe('normalizeUploadViewBounds', () => {
  it('принимает валидные границы и округляет', () => {
    expect(normalizeUploadViewBounds({ x: 290.4, y: 120.6, width: 900, height: 600 }, 1280, 820)).toEqual({
      x: 290,
      y: 121,
      width: 900,
      height: 600,
    });
  });

  it('зажимает границы в окно и убирает отрицательные', () => {
    expect(normalizeUploadViewBounds({ x: -50, y: 10, width: 99999, height: 600 }, 1280, 820)).toEqual({
      x: 0,
      y: 10,
      width: 1280,
      height: 600,
    });
  });

  it('нули и отрицательные размеры клампятся в 0 (валидация высоты — на стороне renderer)', () => {
    expect(normalizeUploadViewBounds({ x: 0, y: 0, width: 0, height: -5 }, 1280, 820)).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });

  it('отклоняет мусор (не числа, не объект, NaN)', () => {
    expect(normalizeUploadViewBounds(null, 1280, 820)).toBeNull();
    expect(normalizeUploadViewBounds('bounds', 1280, 820)).toBeNull();
    expect(normalizeUploadViewBounds({ x: '1', y: 0, width: 10, height: 10 }, 1280, 820)).toBeNull();
    expect(normalizeUploadViewBounds({ x: Number.NaN, y: 0, width: 10, height: 10 }, 1280, 820)).toBeNull();
    expect(normalizeUploadViewBounds({ x: 0, y: 0, width: 10 }, 1280, 820)).toBeNull();
  });
});

describe('cssRectToDip (rect под CSS zoom → DIP)', () => {
  const layout = { x: 390, y: 190, width: 500, height: 420 };

  it.each([0.8, 1, 1.1, 1.25, 1.5])('uiScale %s: отмасштабированный rect возвращается в исходный', (scale) => {
    const scaled = {
      x: layout.x * scale,
      y: layout.y * scale,
      width: layout.width * scale,
      height: layout.height * scale,
    };
    expect(cssRectToDip(scaled, scale)).toEqual(layout);
  });

  it('дробные значения округляются', () => {
    expect(cssRectToDip({ x: 151, y: 76, width: 301, height: 201 }, 1.5)).toEqual({
      x: 101,
      y: 51,
      width: 201,
      height: 134,
    });
  });

  it('нулевой/крошечный rect и мусор → null', () => {
    expect(cssRectToDip({ x: 0, y: 0, width: 0, height: 100 }, 1)).toBeNull();
    expect(cssRectToDip({ x: 0, y: 0, width: 100, height: 4 }, 1)).toBeNull();
    expect(cssRectToDip(null, 1)).toBeNull();
    expect(cssRectToDip({ x: Number.NaN, y: 0, width: 100, height: 100 }, 1)).toBeNull();
  });

  it('битый uiScale → 1', () => {
    expect(cssRectToDip(layout, 0)).toEqual(layout);
    expect(cssRectToDip(layout, Number.NaN)).toEqual(layout);
  });
});

describe('intersectUploadBounds', () => {
  it('обрезает вид по контентной области', () => {
    expect(
      intersectUploadBounds(
        { x: 100, y: 500, width: 900, height: 600 },
        { x: 290, y: 120, width: 900, height: 600 },
      ),
    ).toEqual({ x: 290, y: 500, width: 710, height: 220 });
  });

  it('пустое пересечение → null', () => {
    expect(
      intersectUploadBounds(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 500, y: 500, width: 100, height: 100 },
      ),
    ).toBeNull();
  });
});

describe('исходный инвариант UploadPage', () => {
  it('нет глухих catch на вызовах моста', () => {
    const src = readFileSync(join(process.cwd(), 'src/renderer/components/UploadPage.tsx'), 'utf8');
    expect(src).not.toMatch(/catch\(\(\) => undefined\)/);
    expect(src).not.toMatch(/\.catch\(\(\) => undefined\)/);
  });
});
