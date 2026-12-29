import type { SurfaceId } from '../physics/SurfaceQuery';
import { clamp, lerp, randomFrom } from '../utils/math';
import { bumps, enlarge } from './surfaceMaps';

/** A close-up of the ground: how high and how light each point is, 0 to 1. Both repeat without a seam. */
export interface Grain { height: Float32Array; tone: Float32Array }

/** Stones packed side by side, `across` of them in each row, each with its own shade and dark gaps between. */
export function stones(size: number, across: number, random: () => number): Grain {
  const cell = size / across, xs = Float32Array.from({ length: across * across }, random), ys = xs.map(random), shades = xs.map(random), height = new Float32Array(size * size), tone = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const x = (i % size + 0.5) / cell, y = (Math.floor(i / size) + 0.5) / cell, cx = Math.floor(x), cy = Math.floor(y);
    let near = 9, next = 9, shade = 0; // squared: this runs millions of times
    for (let q = cy - 1; q <= cy + 1; q++) for (let p = cx - 1; p <= cx + 1; p++) {
      const k = (q < 0 ? q + across : q === across ? 0 : q) * across + (p < 0 ? p + across : p === across ? 0 : p), dx = p + xs[k] - x, dy = q + ys[k] - y, d = dx * dx + dy * dy;
      if (d < near) { next = near; near = d; shade = shades[k]; } else if (d < next) next = d;
    }
    height[i] = clamp((Math.sqrt(next) - Math.sqrt(near)) * 2.2, 0, 1);
    tone[i] = lerp(0.42, 0.58 + 0.42 * shade, height[i]);
  }
  return { height, tone };
}

/** Blades of grass lying every way, the later ones over the earlier. */
export function blades(size: number, count: number, random: () => number): Grain {
  const height = new Float32Array(size * size), tone = new Float32Array(size * size).fill(0.2);
  for (let b = 0; b < count; b++) {
    const long = size * (0.03 + random() * 0.05), turn = random() * 2 * Math.PI, bend = (random() - 0.5) * 1.6, shade = 0.35 + random() * 0.65, over = b / count;
    let x = random() * size, y = random() * size;
    for (let s = 0; s < long; s++) {
      const t = s / long, a = turn + bend * t, i = (Math.floor(y) % size + size) % size * size + (Math.floor(x) % size + size) % size;
      height[i] = over * (0.4 + 0.6 * t);
      tone[i] = shade * (0.45 + 0.55 * t) * (0.5 + 0.5 * over);
      x += Math.cos(a); y += Math.sin(a);
    }
  }
  return { height, tone };
}

/** The close-up of a surface. */
export function grainOf(id: SurfaceId, size: number): Grain {
  const random = randomFrom(5);
  return id === 'grass' ? blades(size, size * 24, random) : stones(size, id === 'gravel' ? 34 : 102, random);
}

/**
 * Wear over a wide stretch of ground, as RGBA pixels tinted from `color` (0 to 255): stains everywhere, and on tarmac also
 * repaired patches, cracks and oil. Repeats without a seam.
 */
export function wear(id: SurfaceId, color: readonly number[], size: number): Uint8Array {
  const random = randomFrom(9), paved = id === 'asphalt' || id === 'wet_asphalt', tone = new Float32Array(size * size).fill(1), at = (x: number, y: number): number => (Math.floor(y) % size + size) % size * size + (Math.floor(x) % size + size) % size;
  const broad = enlarge(bumps(8, 1, random), 8, size / 8), middle = enlarge(bumps(32, 1, random), 32, size / 32), fine = enlarge(bumps(128, 1, random), 128, size / 128);
  const depth = paved ? 0.34 : 0.5;
  tone.forEach((_, i) => { tone[i] = 1 + depth * ((broad[i] - 0.5) * 0.9 + (middle[i] - 0.5) * 0.7 + (fine[i] - 0.5) * 0.5); });
  if (paved) {
    for (let n = 0; n < 5; n++) { // patches of newer, darker tarmac with a sealed edge
      const x0 = random() * size, y0 = random() * size, w = size * (0.05 + random() * 0.12), d = size * (0.04 + random() * 0.08), shade = 0.8 + random() * 0.12;
      for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) tone[at(x0 + x, y0 + y)] *= Math.min(x, y, w - x, d - y) < 1.5 ? 0.62 : shade;
    }
    for (let n = 0; n < 9; n++) { // oil
      const x0 = random() * size, y0 = random() * size, r = size * (0.006 + random() * 0.02);
      for (let y = -r; y < r; y++) for (let x = -r; x < r; x++) { const k = 1 - Math.hypot(x, y) / r; if (k > 0) tone[at(x0 + x, y0 + y)] *= 1 - 0.35 * Math.min(1, k * 2) * (0.5 + 0.5 * random()); }
    }
    for (let n = 0; n < 16; n++) { // cracks
      let x = random() * size, y = random() * size, a = random() * 2 * Math.PI;
      for (let s = size * (0.08 + random() * 0.3); s > 0; s--) { tone[at(x, y)] *= 0.55 + random() * 0.2; a += (random() - 0.5) * 0.7; x += Math.cos(a); y += Math.sin(a); }
    }
  }
  const out = new Uint8Array(size * size * 4).fill(255);
  tone.forEach((t, i) => {
    const dry = id === 'grass' ? clamp((middle[i] + broad[i] - 0.9) * 1.2, 0, 1) * 0.35 : 0; // straw showing through
    for (let c = 0; c < 3; c++) out[i * 4 + c] = clamp(lerp(color[c], [148, 134, 84][c], dry) * t, 0, 255);
  });
  return out;
}
