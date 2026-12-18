/**
 * Перекраска фирменного растрового логотипа под выбранный акцент.
 *
 * Идея: фон логотипа (тёмно-синий вертикальный градиент) остаётся как есть, а «свет»,
 * добавленный неоновой волной поверх фона, переносится на оттенок акцента. Так форма,
 * блик и свечение остаются теми же пикселями исходного арта, а не векторной копией.
 * Чистая функция без DOM: данные RGBA на входе и на выходе.
 */

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Перекрашивает неон в `accentHex`. Меняет `data` на месте и возвращает его.
 * Края изображения (скруглённые углы) не трогаются.
 */
export function recolorLogoPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  accentHex: string,
): Uint8ClampedArray {
  const rgb = hexToRgb(accentHex);
  if (!rgb) return data;
  const accent: [number, number, number] = [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255];
  const at = (x: number, y: number) => (y * width + x) * 4;
  const margin = Math.round(width * 0.09);

  // 1. Маска неона: яркие пиксели, расширенные на радиус свечения (separable max-фильтр).
  const radius = Math.round(width * 0.1);
  const strong = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = at(x, y);
      if (Math.max(data[i], data[i + 1], data[i + 2]) > 140) strong[y * width + x] = 1;
    }
  }
  const tmp = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    let last = -1e9;
    const rowReach = new Int32Array(width);
    for (let x = 0; x < width; x++) {
      if (strong[y * width + x]) last = x;
      rowReach[x] = x - last;
    }
    last = 1e9;
    for (let x = width - 1; x >= 0; x--) {
      if (strong[y * width + x]) last = x;
      if (rowReach[x] <= radius || last - x <= radius) tmp[y * width + x] = 1;
    }
  }
  const near = new Uint8Array(width * height);
  for (let x = 0; x < width; x++) {
    let last = -1e9;
    const colReach = new Int32Array(height);
    for (let y = 0; y < height; y++) {
      if (tmp[y * width + x]) last = y;
      colReach[y] = y - last;
    }
    last = 1e9;
    for (let y = height - 1; y >= 0; y--) {
      if (tmp[y * width + x]) last = y;
      if (colReach[y] <= radius || last - y <= radius) near[y * width + x] = 1;
    }
  }

  // 2. Фон: средний цвет по блокам из пикселей вне маски, пустые блоки заполняются соседями.
  const grid = 16;
  const sum = new Float64Array(grid * grid * 3);
  const cnt = new Float64Array(grid * grid);
  for (let y = margin; y < height - margin; y++) {
    const gy = Math.min(grid - 1, Math.floor((y / height) * grid));
    for (let x = margin; x < width - margin; x++) {
      const i = at(x, y);
      if (data[i + 3] < 250 || near[y * width + x]) continue;
      const gx = Math.min(grid - 1, Math.floor((x / width) * grid));
      const k = gy * grid + gx;
      sum[k * 3] += data[i];
      sum[k * 3 + 1] += data[i + 1];
      sum[k * 3 + 2] += data[i + 2];
      cnt[k]++;
    }
  }
  const cell = new Float64Array(grid * grid * 3);
  const known = new Uint8Array(grid * grid);
  const minCount = ((width * height) / (grid * grid)) * 0.08;
  for (let k = 0; k < grid * grid; k++) {
    if (cnt[k] >= minCount) {
      known[k] = 1;
      for (let c = 0; c < 3; c++) cell[k * 3 + c] = sum[k * 3 + c] / cnt[k];
    }
  }
  for (let pass = 0; pass < grid * 2; pass++) {
    let changed = false;
    const next = known.slice();
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const k = gy * grid + gx;
        if (known[k]) continue;
        let n = 0;
        const acc = [0, 0, 0];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || ny < 0 || nx >= grid || ny >= grid) continue;
          const nk = ny * grid + nx;
          if (!known[nk]) continue;
          n++;
          for (let c = 0; c < 3; c++) acc[c] += cell[nk * 3 + c];
        }
        if (n > 0) {
          for (let c = 0; c < 3; c++) cell[k * 3 + c] = acc[c] / n;
          next[k] = 1;
          changed = true;
        }
      }
    }
    known.set(next);
    if (!changed) break;
  }
  const bgAt = (x: number, y: number, out: [number, number, number]): void => {
    const fx = Math.max(0, Math.min(grid - 1, (x / width) * grid - 0.5));
    const fy = Math.max(0, Math.min(grid - 1, (y / height) * grid - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(grid - 1, x0 + 1);
    const y1 = Math.min(grid - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    for (let c = 0; c < 3; c++) {
      const top = cell[(y0 * grid + x0) * 3 + c] * (1 - tx) + cell[(y0 * grid + x1) * 3 + c] * tx;
      const bottom = cell[(y1 * grid + x0) * 3 + c] * (1 - tx) + cell[(y1 * grid + x1) * 3 + c] * tx;
      out[c] = top * (1 - ty) + bottom * ty;
    }
  };

  // 3. «Свет» поверх фона получает цвет акцента; светлые блики остаются светлыми.
  const base: [number, number, number] = [0, 0, 0];
  for (let y = margin; y < height - margin; y++) {
    for (let x = margin; x < width - margin; x++) {
      const i = at(x, y);
      if (data[i + 3] === 0) continue;
      bgAt(x, y, base);
      const dr = Math.max(0, data[i] - base[0]);
      const dg = Math.max(0, data[i + 1] - base[1]);
      const db = Math.max(0, data[i + 2] - base[2]);
      const mx = Math.max(dr, dg, db);
      if (mx < 4) continue;
      const whiteness = Math.min(dr, dg, db) / mx;
      const t = Math.min(1, whiteness * 0.8);
      // Покрытие: чем ярче пиксель относительно фона, тем сильнее он «закрашен» цветом акцента.
      const coverage = Math.min(1, mx / 165);
      for (let c = 0; c < 3; c++) {
        const tone = (accent[c] * (1 - t) + t) * 255;
        data[i + c] = Math.round(base[c] * (1 - coverage) + tone * coverage);
      }
    }
  }
  return data;
}
