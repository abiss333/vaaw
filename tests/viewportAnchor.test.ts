/** Блок F: единый механизм позиционирования popover — панель всегда целиком в окне. */
import { describe, expect, it } from 'vitest';
import { computeAnchoredPosition } from '../src/renderer/utils/viewportAnchor';

const VP = { width: 1280, height: 800 };

describe('computeAnchoredPosition', () => {
  it('верхний край окна: якорь у логотипа, «above» не помещается → переворот вниз', () => {
    const pos = computeAnchoredPosition(
      { top: 4, left: 12, width: 90, height: 28 },
      { width: 180, height: 36 },
      VP,
      { preferred: 'above', align: 'start' }
    );
    expect(pos.side).toBe('below');
    expect(pos.top).toBeGreaterThanOrEqual(8);
    expect(pos.top + 36).toBeLessThanOrEqual(VP.height - 8);
    expect(pos.left).toBe(12);
  });

  it('правый край: панель прижата к границе окна, за край не выходит', () => {
    const pos = computeAnchoredPosition(
      { top: 40, left: 1180, width: 80, height: 28 },
      { width: 360, height: 300 },
      VP,
      { preferred: 'below', align: 'end' }
    );
    expect(pos.left + 360).toBeLessThanOrEqual(VP.width - 8);
    expect(pos.left).toBeGreaterThanOrEqual(8);
  });

  it('левый край с align=start клампится к margin', () => {
    const pos = computeAnchoredPosition(
      { top: 40, left: 0, width: 20, height: 28 },
      { width: 200, height: 40 },
      VP,
      { preferred: 'below', align: 'start' }
    );
    expect(pos.left).toBe(8);
  });

  it('обычный случай сверху: предпочитаемая сторона сохраняется', () => {
    const pos = computeAnchoredPosition(
      { top: 700, left: 100, width: 40, height: 28 },
      { width: 120, height: 36 },
      VP,
      { preferred: 'above', align: 'center' }
    );
    expect(pos.side).toBe('above');
    expect(pos.top + 36).toBeLessThanOrEqual(700 - 8);
  });

  it('нижний край: «below» не помещается → переворот наверх', () => {
    const pos = computeAnchoredPosition(
      { top: 760, left: 100, width: 40, height: 28 },
      { width: 120, height: 100 },
      VP,
      { preferred: 'below' }
    );
    expect(pos.side).toBe('above');
    expect(pos.top).toBeGreaterThanOrEqual(8);
    expect(pos.top + 100).toBeLessThanOrEqual(760 - 8);
  });

  it('панель выше окна целиком: позиция всё равно внутри [margin, vh-margin]', () => {
    const pos = computeAnchoredPosition(
      { top: 300, left: 100, width: 40, height: 28 },
      { width: 120, height: 900 },
      VP,
      { preferred: 'below' }
    );
    expect(pos.top).toBeGreaterThanOrEqual(8);
    // нижний край не вылезает за vh-margin даже у гигантской панели — прижата к верху
    expect(pos.top).toBe(8);
  });

  it('узкое окно 320px: широкая панель не выходит за края', () => {
    const pos = computeAnchoredPosition(
      { top: 40, left: 260, width: 30, height: 28 },
      { width: 360, height: 200 },
      { width: 320, height: 480 },
      { preferred: 'below', align: 'end' }
    );
    expect(pos.left).toBeGreaterThanOrEqual(8);
    expect(pos.top).toBeGreaterThanOrEqual(8);
    expect(pos.top + 200).toBeLessThanOrEqual(480 - 8);
  });

  it('align=center выравнивает центры, offset учитывается', () => {
    const pos = computeAnchoredPosition(
      { top: 100, left: 200, width: 100, height: 20 },
      { width: 60, height: 30 },
      VP,
      { preferred: 'below', align: 'center', offset: 4 }
    );
    expect(pos.left).toBe(220); // 200 + 50 - 30
    expect(pos.top).toBe(124); // 100 + 20 + 4
  });
});
