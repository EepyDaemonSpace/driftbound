import { randomFrom } from '../utils/math';

/** Quarters of the shared picture: needles and leaves have holes, bark and stone are solid. */
export const CELL = { needles: [0, 0], leaves: [0.5, 0], bark: [0, 0.5], stone: [0.5, 0.5] } as const;
type Cell = keyof typeof CELL;
type V = readonly [number, number, number];
type RGB = V;

/** Triangles with everything the scenery material reads. */
export class Shape {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  /** RGBA, 0 to 255. */
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  point(p: V, n: V, cell: Cell, u: number, v: number, c: RGB): number {
    const size = Math.hypot(...n) || 1, inset = 0.012;
    this.positions.push(...p);
    this.normals.push(n[0] / size, n[1] / size, n[2] / size);
    this.uvs.push(CELL[cell][0] + inset + u * (0.5 - 2 * inset), CELL[cell][1] + inset + v * (0.5 - 2 * inset));
    this.colors.push(...c.map(x => Math.round(255 * Math.min(1, x))), 255);
    return this.positions.length / 3 - 1;
  }

  quad(p: readonly V[], n: readonly V[], cell: Cell, c: readonly RGB[]): void {
    const [a, b, d, e] = p.map((q, i) => this.point(q, n[i], cell, i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0, c[i]));
    this.indices.push(a, b, d, a, d, e);
  }

  /** A tube along y through rings of [height, radius]. */
  tube(rings: readonly (readonly [number, number])[], sides: number, cell: Cell, color: (h: number) => RGB, wobble = (): number => 1): void {
    const first = this.positions.length / 3;
    rings.forEach(([y, r], k) => { for (let i = 0; i <= sides; i++) {
      const a = (i % sides) / sides * 2 * Math.PI, w = r * (i === sides ? 1 : wobble());
      this.point([Math.cos(a) * w, y, Math.sin(a) * w], [Math.cos(a), 0.25, Math.sin(a)], cell, i / sides * 0.98, k / Math.max(1, rings.length - 1), color(y));
    } });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) {
      const p = first + k * (sides + 1) + i, q = p + sides + 1;
      this.indices.push(p, q, p + 1, p + 1, q, q + 1);
    }
  }

  /** A thin three-sided branch between two points, thinning to nothing. */
  limb(from: V, to: V, radius: number, color: RGB): void {
    const first = this.positions.length / 3;
    for (let i = 0; i < 3; i++) { const a = i / 3 * 2 * Math.PI, n: V = [Math.cos(a), 0.25, Math.sin(a)]; this.point([from[0] + n[0] * radius, from[1], from[2] + n[2] * radius], n, 'bark', i / 3, 0, color); }
    const tip = this.point(to, [0, 1, 0], 'bark', 0.5, 1, color);
    for (let i = 0; i < 3; i++) this.indices.push(first + i, tip, first + (i + 1) % 3);
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB): void {
    const f = (n: V, ...p: V[]): void => this.quad(p, [n, n, n, n], 'stone', [c, c, c, c]);
    f([1, 0, 0], [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]); f([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    f([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); f([0, 0, -1], [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
    f([0, 1, 0], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
  }
}

const BARK: RGB = [0.42, 0.33, 0.26];
const tint = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** A cedar 1 m tall: a straight trunk with drooping sprays, long at the bottom and short at the top. */
export function cedar(seed: number, detail: boolean): Shape {
  const s = new Shape(), r = randomFrom(seed), green: RGB = seed % 2 ? [0.36, 0.5, 0.27] : [0.31, 0.46, 0.3];
  s.tube([[-0.03, 0.026], [0.5, 0.016], [0.94, 0.002]], detail ? 7 : 4, 'bark', () => BARK);
  const sprays = detail ? 205 : 40, low = 0.12;
  // A dark core, so no sky shows through the middle.
  s.tube([[low + 0.02, 0.02], [low + 0.08, 0.075], [0.55, 0.035], [0.85, 0.004]], detail ? 7 : 5, 'stone', () => tint(green, 0.42));
  // The sprays wind up the trunk, every one at its own height, droop and roll: rings of them would look like shelves.
  for (let i = 0; i < sprays; i++) {
    const f = (i + r()) / sprays, y = low + (0.96 - low) * f, a = i * 2.39996 + r() * 0.9, c = Math.cos(a), d = Math.sin(a);
    const long = (0.2 * (1 - f) ** 0.8 + (detail ? 0.045 : 0.018)) * (0.7 + r() * 0.55), wide = long * (detail ? 0.55 : 0.85), drop = long * (0.2 + r() * 0.65), roll = (r() - 0.5) * (detail ? 1.9 : 1.2), lift = 0.05 * (1 - f);
    const at = (along: number, side: number, dy: number): V => [c * along - d * side * Math.cos(roll), y + dy + side * Math.sin(roll), d * along + c * side * Math.cos(roll)];
    const inner = tint(green, 0.5), outer = tint(green, 0.8 + r() * 0.45), up: V = [c * 0.6, 0.8, d * 0.6], out: V = [c, 0.6, d];
    s.quad([at(0, -wide * 0.6, lift), at(0, wide * 0.6, lift), at(long, wide, lift - drop), at(long, -wide, lift - drop)], [up, up, out, out], 'needles', [inner, inner, outer, outer]);
  }
  return s;
}

/** Cards of leaves around a few round clumps, leaning every way, and lit as something between a ball each and one crown. */
function clumps(s: Shape, balls: readonly (readonly [number, number, number, number])[], cards: number, green: RGB, r: () => number, big: number): void {
  const mid = balls[0], low = Math.min(...balls.map(b => b[1] - b[3])), high = Math.max(...balls.map(b => b[1] + b[3]));
  for (const [bx, by, bz, br] of balls) for (let i = 0; i < cards; i++) {
    const h = 1 - 2 * (i + 0.5) / cards, a = i * 2.39996 + r(), flat = Math.sqrt(1 - h * h), out: V = [Math.cos(a) * flat, h, Math.sin(a) * flat], depth = br * (0.55 + r() * 0.35);
    const c: V = [bx + out[0] * depth, by + out[1] * depth, bz + out[2] * depth], half = br * big * (0.8 + r() * 0.4);
    // Two directions square to `out`, rolled at random and leaning a little.
    const lean = r() * 6.3, u0: V = Math.abs(h) > 0.9 ? [1, 0, 0] : [-out[2] / flat, 0, out[0] / flat], v0: V = [out[1] * u0[2] - out[2] * u0[1], out[2] * u0[0] - out[0] * u0[2], out[0] * u0[1] - out[1] * u0[0]];
    const u = u0.map((q, k) => q * Math.cos(lean) + v0[k] * Math.sin(lean)), tilt = (r() - 0.5) * 2, v = u0.map((q, k) => (-q * Math.sin(lean) + v0[k] * Math.cos(lean)) * Math.cos(tilt) + out[k] * Math.sin(tilt));
    const shade = 0.75 + r() * 0.35, p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i1, k1]): V => [c[0] + (u[0] * i1 + v[0] * k1) * half, c[1] + (u[1] * i1 + v[1] * k1) * half, c[2] + (u[2] * i1 + v[2] * k1) * half]);
    s.quad(p, p.map((q): V => [q[0] - (bx + mid[0]) / 2, q[1] - (by + mid[1]) / 2 + br * 0.35, q[2] - (bz + mid[2]) / 2]), 'leaves', p.map(q => tint(green, shade * (0.55 + 0.6 * Math.min(1, Math.max(0, (q[1] - low) / (high - low)))))));
  }
}

/** A round-headed tree 1 m tall. */
export function broadleaf(seed: number, detail: boolean): Shape {
  const s = new Shape(), r = randomFrom(seed), balls: [number, number, number, number][] = [[0, 0.7, 0, 0.27]], wood = tint(BARK, 0.9);
  s.tube([[-0.03, 0.036], [0.06, 0.025], [0.3, 0.02], [0.7, 0.008]], detail ? 7 : 4, 'bark', () => wood);
  for (let i = 0; i < 5; i++) { // clumps deep inside one another, so the crown is one uneven mass, each on a branch
    const a = (i + r() * 0.7) / 5 * 2 * Math.PI, d = 0.12 + r() * 0.1, y = 0.5 + r() * 0.24, x = Math.cos(a) * d, z = Math.sin(a) * d;
    balls.push([x, y, z, 0.16 + r() * 0.07]);
    if (detail) s.limb([0, 0.3 + r() * 0.12, 0], [x, y, z], 0.011, wood);
  }
  clumps(s, balls, detail ? 33 : 7, seed % 2 ? [0.42, 0.56, 0.24] : [0.5, 0.58, 0.25], r, detail ? 0.38 : 0.8);
  return s;
}

/** A bush 1 m tall. */
export function bush(seed: number, detail: boolean): Shape {
  const s = new Shape(), r = randomFrom(seed);
  clumps(s, [[0, 0.5, 0, 0.5], [0.4, 0.34, 0.15, 0.36], [-0.32, 0.36, -0.22, 0.38]], detail ? 24 : 5, [0.42, 0.52, 0.27], r, detail ? 0.42 : 0.85);
  return s;
}

/** A boulder 1 m across, sunk a little into the ground. */
export function rock(seed: number, detail: boolean): Shape {
  const s = new Shape(), r = randomFrom(seed), sides = detail ? 9 : 5, levels: [number, number][] = [[-0.25, 0.5], [0.1, 0.52], [0.36, 0.4], [0.5, 0.2], [0.53, 0]];
  s.tube(levels, sides, 'stone', y => tint([0.6, 0.59, 0.55], 0.75 + y * 0.6), () => 0.82 + r() * 0.3);
  // Round normals from the middle, so the top catches the sky.
  for (let i = 0; i < s.positions.length; i += 3) {
    const [x, y, z] = s.positions.slice(i, i + 3), size = Math.hypot(x, y + 0.1, z) || 1;
    s.normals[i] = x / size; s.normals[i + 1] = (y + 0.1) / size; s.normals[i + 2] = z / size;
  }
  return s;
}

/** A tuft of grass about 0.3 m tall. Each blade is one plain triangle: see-through pictures would cost far more. */
export function grass(seed: number): Shape {
  const s = new Shape(), r = randomFrom(seed), up: V = [0, 1, 0], dry = seed % 2 ? 1.12 : 0.95;
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.3, d = Math.sqrt(r()) * 0.42, x = Math.cos(a) * d, z = Math.sin(a) * d, face = r() * 6.3, half = 0.014 + r() * 0.014, tall = 0.13 + r() * 0.2, lean = 0.05 + r() * 0.13, way = r() * 6.3, k = 0.85 + r() * 0.3;
    const root: RGB = [0.34 * k * dry, 0.45 * k, 0.24 * k], tip: RGB = [0.5 * k * dry, 0.63 * k, 0.3 * k];
    const p = [s.point([x - Math.cos(face) * half, -0.03, z - Math.sin(face) * half], up, 'stone', 0.4, 0.4, root), s.point([x + Math.cos(face) * half, -0.03, z + Math.sin(face) * half], up, 'stone', 0.45, 0.4, root)];
    s.indices.push(...p, s.point([x + Math.cos(way) * lean, tall, z + Math.sin(way) * lean], up, 'stone', 0.42, 0.45, tip));
  }
  return s;
}

/** A white marker post with an orange reflector. */
export function post(): Shape {
  const s = new Shape();
  s.box(-0.05, 0.05, -0.1, 0.9, -0.03, 0.03, [0.95, 0.95, 0.92]);
  s.box(-0.055, 0.055, 0.68, 0.8, -0.035, 0.035, [1, 0.42, 0.08]);
  return s;
}

/** One meter of guardrail along z, with its post in the middle; it is stretched to the length needed. */
export function rail(): Shape {
  const s = new Shape(), steel: RGB = [0.8, 0.83, 0.86], wave: [number, number][] = [[0.02, 0.42], [0.1, 0.48], [0.1, 0.53], [0.03, 0.59], [0.1, 0.65], [0.1, 0.7], [0.02, 0.76]];
  for (const side of [-1, 1]) for (let i = 0; i < wave.length - 1; i++) {
    const [x0, y0] = wave[i], [x1, y1] = wave[i + 1], n: V = [(y1 - y0) * side, x0 - x1, 0];
    s.quad([[x0 * side, y0, -0.5], [x0 * side, y0, 0.5], [x1 * side, y1, 0.5], [x1 * side, y1, -0.5]], [n, n, n, n], 'stone', [steel, steel, steel, steel]);
  }
  s.box(-0.05, 0.05, -0.4, 0.8, -0.015, 0.015, tint(steel, 0.7));
  return s;
}
