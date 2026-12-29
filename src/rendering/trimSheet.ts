import { clamp, lerp, randomFrom } from '../utils/math';
import { stones } from './groundTextures';
import { bumps, enlarge, normalPixels } from './surfaceMaps';

/** What a face is made of: ridged metal sheet; upright boards; roof tiles; concrete; smooth painted plaster, wood or steel; window glass; a lit lamp. */
export type Finish = 'ridged' | 'boards' | 'tiles' | 'concrete' | 'plain' | 'glass' | 'lamp';

/** Pixels across and down. Every finish is a strip right across, repeating sideways, so one material covers every building. */
export const SHEET = { width: 512, height: 2048 };
/** Rows on each side of a strip that repeat its far end, so neighbors never bleed in as it shrinks. */
const GUTTER = 16;
/** In each 2 m: ridges of a metal sheet, boards, and tiles across and up a roof. */
const RIDGES = 10, BOARDS = 12, TILES = 8, COURSES = 6;
interface Strip { from: number; rows: number; gloss: number; metal: number; glow: number; /** How strongly its bumps catch the light. */ bump: number }
export const STRIPS: Record<Finish, Strip> = {
  ridged: { from: 0, rows: 400, gloss: 0.5, metal: 0, glow: 0, bump: 7 },
  boards: { from: 400, rows: 400, gloss: 0.22, metal: 0, glow: 0, bump: 4 },
  tiles: { from: 800, rows: 400, gloss: 0.38, metal: 0, glow: 0, bump: 9 },
  concrete: { from: 1200, rows: 400, gloss: 0.2, metal: 0, glow: 0, bump: 1.6 },
  plain: { from: 1600, rows: 384, gloss: 0.32, metal: 0, glow: 0, bump: 0.8 },
  glass: { from: 1984, rows: 32, gloss: 0.95, metal: 0.6, glow: 0, bump: 0 }, // mirrors the sky, as a window does by day
  lamp: { from: 2016, rows: 32, gloss: 0.25, metal: 0, glow: 1, bump: 0 },
};

/** Where a point is on the sheet. `v` runs from 0 to 1 over the strip; glass and lamps are even all over, so they use a tiny spot, but never a single point: lighting needs a direction. */
export function onSheet(finish: Finish, u: number, v: number): [number, number] {
  const s = STRIPS[finish];
  return finish === 'glass' || finish === 'lamp' ? [0.5 + u * 0.01, (s.from + s.rows / 2 - 0.5 + v) / SHEET.height] : [u, (s.from + GUTTER + v * (s.rows - 2 * GUTTER)) / SHEET.height];
}

/** RGBA pixels: color to tint; bumps; and glow, gloss and metal in red, green and blue. */
export function paintSheet(): { color: Uint8Array; normal: Uint8Array; surface: Uint8Array } {
  const { width: w, height } = SHEET, color = new Uint8Array(w * height * 4).fill(255), normal = new Uint8Array(w * height * 4), surface = new Uint8Array(w * height * 4).fill(255);
  for (const [finish, s] of Object.entries(STRIPS) as [Finish, Strip][]) {
    const random = randomFrom(41 + s.from), even = s.bump === 0;
    const soft = (cells: number): Float32Array => enlarge(bumps(cells, 1, random), cells, w / cells), stains = soft(8), blots = soft(32), grain = bumps(w, 1, random), shades = Array.from({ length: 64 }, random);
    const drips = soft(64).map((_, i, all) => all[(Math.floor(i / w) >> 4) * w + i % w]); // drawn out downward, as rain leaves dirt
    const pits = finish === 'concrete' ? stones(w, 64, random) : null, high = new Float32Array(w * w), tone = new Float32Array(w * w);
    if (!even) for (let i = 0; i < w * w; i++) {
      const x = i % w / w, y = Math.floor(i / w) / w;
      let h = 1, t = 1;
      if (finish === 'ridged') {
        h = Math.min(1, 1.6 * Math.abs(Math.sin(x * Math.PI * RIDGES)));
        t = 0.84 + h * 0.16;
        const seam = Math.min(y, 1 - y) * w, screw = Math.hypot((x * RIDGES / 2 % 1 - 0.5) * w / RIDGES * 2, (y - 0.04) * w);
        if (seam < 2) { h *= 0.5; t *= 0.62; }
        if (screw < 4) { h += 0.35; t *= screw < 2.6 ? 0.72 : 0.55; }
      } else if (finish === 'boards') {
        const b = Math.floor(x * BOARDS), gap = Math.min(x * BOARDS % 1, 1 - x * BOARDS % 1) * w / BOARDS, streak = grain[(Math.floor(i / w) >> 5) * w + i % w];
        h = gap < 1.5 ? 0 : 0.8 + 0.2 * streak;
        t = gap < 1.5 ? 0.5 : (0.78 + 0.22 * shades[b]) * (0.84 + 0.16 * streak);
      } else if (finish === 'tiles') {
        const row = Math.floor(y * COURSES), up = y * COURSES % 1, across = x * TILES + row % 2 / 2, k = across % 1;
        h = Math.sin(k * Math.PI) * 0.45 + 0.55 * up;
        t = (0.76 + 0.24 * shades[(row * TILES + Math.floor(across) % TILES) % 64]) * (0.72 + 0.28 * Math.min(1, up * 5)) * (0.75 + 0.25 * Math.min(1, Math.min(k, 1 - k) * 8));
      } else if (finish === 'concrete') {
        const seam = Math.min(y, 1 - y, x, 1 - x) * w;
        h = 0.7 + 0.3 * pits!.height[i];
        t = 0.9 + 0.1 * pits!.tone[i];
        if (seam < 1.5) { h = 0; t *= 0.68; }
      }
      const dirt = finish === 'plain' ? 0.5 : 1;
      high[i] = h * 0.92 + grain[i] * 0.08;
      tone[i] = clamp(t * (1 - dirt * (0.16 * stains[i] + 0.12 * blots[i] + 0.16 * drips[i] ** 2)) * (0.96 + 0.06 * grain[i]), 0.42, 1);
    }
    const bumpy = normalPixels(high, w, s.bump);
    for (let r = 0; r < s.rows; r++) for (let x = 0; x < w; x++) {
      const row = even ? 0 : Math.round((r - GUTTER) / (s.rows - 2 * GUTTER) * w), from = ((row % w + w) % w) * w + x, to = ((s.from + r) * w + x) * 4;
      if (!even) color.fill(255 * tone[from], to, to + 3);
      normal.set(bumpy.subarray(from * 4, from * 4 + 4), to);
      surface.set([s.glow * 255, s.gloss * (even ? 1 : lerp(0.7, 1.15, tone[from])) * 255, s.metal * 255], to);
    }
  }
  return { color, normal, surface };
}
