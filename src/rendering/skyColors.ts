import { clamp, randomFrom } from '../utils/math';
import { bumps } from './surfaceMaps';

/** The sky at the horizon (sRGB, 0 to 1). Distant land fades to the same color, so the two meet without a line. */
export const HAZE = [0.72, 0.81, 0.89] as const;
const HIGH = [0.27, 0.47, 0.74], SHADE = [0.62, 0.68, 0.77], SUN = [1, 0.96, 0.86];
const NOISE = 64, OCTAVES = 5, CLOUD_SCALE = 5.5;
type Dir = readonly [number, number, number];

const smooth = (v: number, lo: number, hi: number): number => { const t = clamp((v - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t); };

/** Gives the sky's color in a direction (a unit vector, y up), written into `out` as sRGB from 0 to 1. `sun` points at the sun. */
export function skyPainter(sun: Dir): (x: number, y: number, z: number, out: number[], disc?: boolean) => void {
  const h = bumps(NOISE, 1, randomFrom(61));
  const noise = (x: number, y: number): number => {
    const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0, p = x0 & 63, q = (x0 + 1) & 63, r = (y0 & 63) * 64, s = ((y0 + 1) & 63) * 64, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (h[r + p] * (1 - a) + h[r + q] * a) * (1 - b) + (h[s + p] * (1 - a) + h[s + q] * a) * b;
  };
  const heap = (x: number, y: number, octaves: number): number => {
    let sum = 0, size = 0.5;
    for (let i = 0; i < octaves; i++) { sum += noise(x, y) * size; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; size *= 0.5; }
    return sum;
  };
  return (x, y, z, out, disc = true) => {
    const up = Math.max(y, 0), lift = 1 - (1 - up) ** 3.2, toward = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
    const glow = 0.3 * toward ** 6 * (1 - lift * 0.4) + 0.45 * toward ** 90;
    for (let c = 0; c < 3; c++) out[c] = HAZE[c] + (HIGH[c] - HAZE[c]) * lift;
    if (up > 0.02) {
      if (disc) for (let c = 0; c < 3; c++) out[c] += (SUN[c] - out[c]) * Math.min(1, glow);
      if (disc && toward > 0.9994) for (let c = 0; c < 3; c++) out[c] = 1;
      // Clouds lie on a flat sheet overhead, so they crowd together toward the horizon.
      const far = CLOUD_SCALE / (up + 0.13), u = x * far + 9, v = z * far + 3, f = heap(u, v, OCTAVES), cover = smooth(f, 0.5, 0.62) * smooth(up, 0.03, 0.2);
      if (cover > 0) {
        const lit = clamp(0.72 + (f - heap(u + sun[0] * 0.5, v + sun[2] * 0.5, 3)) * 2.6 - (f - 0.5) * 0.9 + glow * 0.4, 0, 1);
        for (let c = 0; c < 3; c++) out[c] += (SHADE[c] + (0.99 - SHADE[c]) * lit - out[c]) * cover * 0.94;
      }
    }
  };
}

/** Lowest height the picture shows, as the sine of the angle above the horizon. */
export const SKY_FLOOR = -0.12;

/** The upper sky as RGBA pixels: around the horizon across, from just below it (first row) to straight up. */
export function skyPicture(width: number, height: number, sun: Dir): Uint8Array {
  const pixels = new Uint8Array(width * height * 4), paint = skyPainter(sun), out = [0, 0, 0], random = randomFrom(7);
  for (let j = 0; j < height; j++) {
    const y = Math.min(1, SKY_FLOOR + (1 - SKY_FLOOR) * j / (height - 1)), flat = Math.sqrt(1 - y * y);
    for (let i = 0; i < width; i++) {
      const a = i / width * 2 * Math.PI, o = (j * width + i) * 4, grain = random(); // the grain hides steps in the smooth blue
      paint(Math.cos(a) * flat, y, Math.sin(a) * flat, out);
      for (let c = 0; c < 3; c++) pixels[o + c] = Math.min(255, out[c] * 255 + grain);
      pixels[o + 3] = 255;
    }
  }
  return pixels;
}
