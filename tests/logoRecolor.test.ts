import { describe, expect, it } from 'vitest';
import { recolorLogoPixels } from '../src/shared/logoRecolor';

/** Синтетический логотип: тёмный вертикальный градиент и яркая «волна» посередине. */
function makeImage(size = 128) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const wave = x > size * 0.45 && x < size * 0.55 && y > size * 0.25 && y < size * 0.75;
      if (wave) {
        data[i] = 120; data[i + 1] = 220; data[i + 2] = 255; // светлый голубой неон
      } else {
        data[i] = 30; data[i + 1] = 50; data[i + 2] = Math.round(110 - (y / size) * 40); // фон
      }
      data[i + 3] = 255;
    }
  }
  return { data, size };
}

describe('recolorLogoPixels', () => {
  it('turns the neon toward the accent hue and leaves the background alone', () => {
    const { data, size } = makeImage();
    const bgIndex = (10 * size + 10) * 4;
    const bgBefore = [data[bgIndex], data[bgIndex + 1], data[bgIndex + 2]];
    const waveIndex = (Math.floor(size / 2) * size + Math.floor(size / 2)) * 4;
    recolorLogoPixels(data, size, size, '#ff5500');
    expect([data[bgIndex], data[bgIndex + 1], data[bgIndex + 2]]).toEqual(bgBefore);
    // у оранжевого акцента красный канал выше синего
    expect(data[waveIndex]).toBeGreaterThan(data[waveIndex + 2]);
  });

  it('does not touch the outer rim (rounded corners and edge pixels)', () => {
    const { data, size } = makeImage();
    const rim = (0 * size + 0) * 4;
    data[rim] = 250; data[rim + 1] = 250; data[rim + 2] = 250;
    recolorLogoPixels(data, size, size, '#10b981');
    expect([data[rim], data[rim + 1], data[rim + 2]]).toEqual([250, 250, 250]);
  });

  it('ignores an invalid accent', () => {
    const { data, size } = makeImage();
    const copy = data.slice();
    recolorLogoPixels(data, size, size, 'not-a-color');
    expect(Array.from(data)).toEqual(Array.from(copy));
  });
});
