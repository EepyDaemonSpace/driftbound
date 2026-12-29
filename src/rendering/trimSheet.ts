import { randomFrom } from '../utils/math';
import { bumps, normalPixels } from './surfaceMaps';

/** What a face is made of: ridged sheet, tiles or boards; smooth plaster, wood or concrete; window glass; a lit lamp. */
export type Finish = 'ridged' | 'plain' | 'glass' | 'lamp';

/** Pixels across and down. Every finish is a strip right across, repeating sideways, so one material covers every building. */
export const SHEET = { width: 256, height: 512 };
/** Rows on each side of a strip that repeat its far end, so neighbors never bleed in as it shrinks. */
const GUTTER = 8, RIDGES = 10; // ridges in each 2 m of sheet
interface Strip { from: number; rows: number; gloss: number; metal: number; glow: number }
export const STRIPS: Record<Finish, Strip> = {
  ridged: { from: 0, rows: 256, gloss: 0.45, metal: 0, glow: 0 },
  plain: { from: 256, rows: 224, gloss: 0.25, metal: 0, glow: 0 },
  glass: { from: 480, rows: 16, gloss: 0.95, metal: 0.6, glow: 0 }, // mirrors the sky, as a window does by day
  lamp: { from: 496, rows: 16, gloss: 0.25, metal: 0, glow: 1 },
};

/** Where a point is on the sheet. `v` runs from 0 to 1 over the strip; glass and lamps are even all over, so they use a tiny spot, but never a single point: lighting needs a direction. */
export function onSheet(finish: Finish, u: number, v: number): [number, number] {
  const s = STRIPS[finish];
  return finish === 'glass' || finish === 'lamp' ? [0.5 + u * 0.01, (s.from + s.rows / 2 - 0.5 + v) / SHEET.height] : [u, (s.from + GUTTER + v * (s.rows - 2 * GUTTER)) / SHEET.height];
}

/** RGBA pixels: color to tint; bumps; and glow, gloss and metal in red, green and blue. */
export function paintSheet(): { color: Uint8Array; normal: Uint8Array; surface: Uint8Array } {
  const { width: w, height } = SHEET, color = new Uint8Array(w * height * 4).fill(255), normal = new Uint8Array(w * height * 4), surface = new Uint8Array(w * height * 4).fill(255);
  for (const [finish, s] of Object.entries(STRIPS)) {
    const ridged = finish === 'ridged', even = finish === 'glass' || finish === 'lamp', random = randomFrom(ridged ? 41 : 43), stains = bumps(w, 6, random), grain = bumps(w, 1, random);
    const ridge = (x: number): number => ridged ? Math.min(1, 1.6 * Math.abs(Math.sin(x / w * Math.PI * RIDGES))) : 1;
    const bumpy = normalPixels(grain.map((g, i) => ridge(i % w) * 0.9 + g * 0.1), w, even ? 0 : ridged ? 3 : 0.7);
    for (let r = 0; r < s.rows; r++) for (let x = 0; x < w; x++) {
      const row = even ? 0 : Math.round((r - GUTTER) / (s.rows - 2 * GUTTER) * w), from = ((row % w + w) % w) * w + x, to = ((s.from + r) * w + x) * 4;
      if (!even) color.fill(255 * (0.8 + stains[from] * 0.2) * (0.82 + ridge(x) * 0.18), to, to + 3);
      normal.set(bumpy.subarray(from * 4, from * 4 + 4), to);
      surface.set([s.glow * 255, s.gloss * 255, s.metal * 255], to);
    }
  }
  return { color, normal, surface };
}
