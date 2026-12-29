/** A tileable bumpy height pattern from 0 to 1. More `blur` gives broader bumps. */
export function bumps(size: number, blur: number, random: () => number): Float32Array {
  let h = Float32Array.from({ length: size * size }, random);
  for (let pass = 0; pass < blur; pass++) {
    const from = h;
    h = from.map((_, i) => {
      const x = i % size, y = (i - x) / size, row = y * size;
      return (from[i] * 2 + from[row + (x + 1) % size] + from[row + (x + size - 1) % size]
        + from[(y + 1) % size * size + x] + from[(y + size - 1) % size * size + x]) / 6;
    });
  }
  let min = Infinity, max = -Infinity;
  for (const v of h) { min = Math.min(min, v); max = Math.max(max, v); }
  return h.map(v => (v - min) / (max - min || 1));
}

/** Enlarges a square tileable pattern `times` over, blending smoothly between its points. */
export function enlarge(h: Float32Array, size: number, times: number): Float32Array {
  const wide = size * times, ease = (t: number): number => t * t * (3 - 2 * t);
  return Float32Array.from({ length: wide * wide }, (_, i) => {
    const x = (i % wide) / times, y = Math.floor(i / wide) / times, x0 = Math.floor(x), y0 = Math.floor(y), u = ease(x - x0), v = ease(y - y0);
    const at = (a: number, b: number): number => h[(b % size) * size + (a % size)];
    return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
  });
}

/** Tangent-space normal map pixels (RGBA) for a tileable height pattern. */
export function normalPixels(height: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) * strength;
    const dy = (height[(y + 1) % size * size + x] - height[(y + size - 1) % size * size + x]) * strength;
    const length = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    out[i] = Math.round((-dx / length * 0.5 + 0.5) * 255);
    out[i + 1] = Math.round((-dy / length * 0.5 + 0.5) * 255);
    out[i + 2] = Math.round((1 / length * 0.5 + 0.5) * 255);
    out[i + 3] = 255;
  }
  return out;
}
