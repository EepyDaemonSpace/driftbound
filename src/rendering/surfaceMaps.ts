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
  const wide = size * times, out = new Float32Array(wide * wide);
  const at = Int32Array.from({ length: wide }, (_, x) => Math.floor(x / times)), next = at.map(c => (c + 1) % size), share = Float64Array.from({ length: wide }, (_, x) => { const t = x / times % 1; return t * t * (3 - 2 * t); });
  for (let y = 0; y < wide; y++) { // plain loops with the sums done ahead: some pictures have a million points
    const a = at[y] * size, b = next[y] * size, v = share[y];
    for (let x = 0; x < wide; x++) { const p = at[x], q = next[x], u = share[x]; out[y * wide + x] = (h[a + p] * (1 - u) + h[a + q] * u) * (1 - v) + (h[b + p] * (1 - u) + h[b + q] * u) * v; }
  }
  return out;
}

/** Tangent-space normal map pixels (RGBA) for a tileable height pattern. */
export function normalPixels(height: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]) * strength;
    const dy = (height[(y + 1) % size * size + x] - height[(y + size - 1) % size * size + x]) * strength;
    const length = Math.sqrt(dx * dx + dy * dy + 1), i = (y * size + x) * 4;
    out[i] = Math.round((-dx / length * 0.5 + 0.5) * 255);
    out[i + 1] = Math.round((-dy / length * 0.5 + 0.5) * 255);
    out[i + 2] = Math.round((1 / length * 0.5 + 0.5) * 255);
    out[i + 3] = 255;
  }
  return out;
}
