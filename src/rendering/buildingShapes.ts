import { SIGN_POST_M, WALL_SINK_M, type RoadSign, type WallSlice } from '../physics/Roadside';
import { GATE_POST } from '../physics/SurfaceQuery';
import { onSheet, type Finish } from './trimSheet';

export type Point = readonly [number, number, number];
type Span = readonly [number, number];
/** Meters of wall that a strip of the trim sheet covers, both ways. */
const TILE_M = 2;

/** Triangles with places on the trim sheet. Colors are RGBA, 0 to 255. */
export interface Part { positions: number[]; normals: number[]; uvs: number[]; colors: number[]; indices: number[] }

/** A building in meters around its own middle, standing at y = 0, with its front toward -z. */
export class Building {
  /** `grimy`: the foot of its walls is darkened, by splashed rain and dust. Not for shapes placed at their height in the world. */
  constructor(private readonly grimy = true) {}

  readonly mesh: Part = { positions: [], normals: [], uvs: [], colors: [], indices: [] };

  /** A flat face; its corners run counterclockwise seen from outside. `ridges` is the level axis the ridges are spaced along, for roofs. */
  face(finish: Finish, corners: readonly Point[], color: string, ridges?: 'x' | 'z'): void {
    const [a, b, c] = corners, u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n) || 1;
    const level = Math.abs(n[1]) > 0.8 * size;
    const across = ridges ?? (Math.abs(n[0]) > Math.abs(n[2]) && !level ? 'z' : 'x');
    const flat = corners.map(p => [...p, (across === 'x' ? p[0] : p[2]) / TILE_M, (level || ridges ? (across === 'x' ? p[2] : p[0]) : p[1]) / TILE_M]);
    const us = flat.map(p => p[3]), vs = flat.map(p => p[4]), low = Math.min(...vs), tall = Math.max(...vs) - low;
    // A strip repeats only sideways: a narrow or low face takes one stretch of it, a larger one is cut into rows.
    const whole = finish === 'glass' || finish === 'lamp' || tall < 0.5 || Math.max(...us) - Math.min(...us) < 0.3, normal: Point = [n[0] / size, n[1] / size, n[2] / size];
    for (let row = Math.floor(low + 1e-6); whole || row < low + tall - 1e-6; row++) {
      const piece = whole ? flat : cut(cut(flat, -1, -row), 1, row + 1), first = this.mesh.positions.length / 3;
      for (const [x, y, z, u, v] of piece) this.add(finish, [x, y, z], normal, u, whole ? (v - low) / Math.max(1, tall) : v - row, color);
      for (let i = 2; i < piece.length; i++) this.mesh.indices.push(first, first + i - 1, first + i);
      if (whole) break;
    }
  }

  box(finish: Finish, [x0, x1]: Span, [y0, y1]: Span, [z0, z1]: Span, color: string): void {
    this.face(finish, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], color);
    this.face(finish, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color);
    this.face(finish, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color);
    this.face(finish, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], color);
    this.face(finish, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], color);
    this.face(finish, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], color);
  }

  /** A square bar from one point to another. */
  beam(a: Point, b: Point, thick: number, color: string, finish: Finish = 'plain'): void {
    const d = b.map((v, i) => v - a[i]), len = Math.hypot(...d), flat = Math.hypot(d[0], d[2]);
    const s = flat > 0.01 * len ? [-d[2] / flat, 0, d[0] / flat] : [1, 0, 0], t = [(d[1] * s[2] - d[2] * s[1]) / len, (d[2] * s[0] - d[0] * s[2]) / len, (d[0] * s[1] - d[1] * s[0]) / len];
    const at = (p: Point, i: number, k: number): Point => [0, 1, 2].map(q => p[q] + (s[q] * i + t[q] * k) * thick / 2) as unknown as Point;
    const around = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    around.forEach(([i, k], q) => { const [m, o] = around[(q + 1) % 4]; this.face(finish, [at(a, m, o), at(a, i, k), at(b, i, k), at(b, m, o)], color); });
  }

  /** A round body turned about the upright line through x, z; rings are [height, radius] from the bottom up. */
  round(finish: Finish, x: number, z: number, rings: readonly Span[], sides: number, color: string): void {
    const part = this.mesh, first = part.positions.length / 3, foot = rings[0][0], tall = Math.max(TILE_M, rings[rings.length - 1][0] - foot);
    rings.forEach(([y, r], k) => {
      const [y0, r0] = rings[Math.max(0, k - 1)], [y1, r1] = rings[Math.min(rings.length - 1, k + 1)], size = Math.hypot(y1 - y0, r0 - r1) || 1;
      for (let i = 0; i <= sides; i++) {
        const a = i / sides * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        this.add(finish, [x + c * r, y, z + s * r], [c * (y1 - y0) / size, (r0 - r1) / size, s * (y1 - y0) / size], Math.round(a * rings[0][1] / TILE_M / 2 / Math.PI * sides) / sides * 2 * Math.PI, Math.max(0, y - foot) / tall, color);
      }
    });
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) {
      const p = first + k * (sides + 1) + i, q = p + sides + 1;
      part.indices.push(p, q, p + 1, p + 1, q, q + 1);
    }
  }

  private add(finish: Finish, p: Point, n: Point, u: number, v: number, color: string): void {
    const part = this.mesh;
    part.positions.push(...p);
    part.normals.push(...n);
    part.uvs.push(...onSheet(finish, u, v));
    const clean = !this.grimy || Math.abs(n[1]) > 0.8 || finish === 'glass' || finish === 'lamp' ? 1 : 0.7 + 0.3 * Math.min(1, Math.max(0, p[1] / 1.6));
    part.colors.push(...[1, 3, 5].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) * clean)), 255);
  }
}

/** The part of a flat face where side * v <= limit; each corner is x, y, z, u, v. */
function cut(face: number[][], side: 1 | -1, limit: number): number[][] {
  return face.flatMap((p, i) => {
    const q = face[(i + 1) % face.length], dp = side * p[4] - limit, dq = side * q[4] - limit;
    return [...(dp <= 0 ? [p] : []), ...((dp < 0 && dq > 0) || (dp > 0 && dq < 0) ? [p.map((x, k) => x + (q[k] - x) * dp / (dp - dq))] : [])];
  });
}

/** A drift zone's gate across a road, its board toward -z. The posts match PhysicsWorld's. */
export function gate(halfWidth: number): Building {
  const b = new Building(), x = halfWidth + GATE_POST.gap, h = GATE_POST.half, dark = '#2a3138', red = '#d9542f';
  for (const s of [-1, 1]) {
    b.box('plain', [s * x - h, s * x + h], [-1, 7], [-h, h], dark);
    b.box('plain', [s * x - h - 0.02, s * x + h + 0.02], [0.5, 1.3], [-h - 0.02, h + 0.02], red);
  }
  b.box('plain', [-x, x], [5.2, 6.8], [-0.12, 0.12], dark);
  return b;
}

/** The workshop: open at the front, wide enough to drive in. Its walls match the garage blocks in the world data. */
export function garage(): Building {
  const b = new Building(), wall = '#c9cdc8', trim = '#2f3a44', red = '#b5472f', wood = '#8a6a48', hx = 12, front = -8, back = 8.3;
  b.face('concrete', [[-hx, -0.015, back], [hx, -0.015, back], [hx, -0.015, front], [-hx, -0.015, front]], '#9b9c98');
  for (const s of [-1, 1]) {
    const x: Span = s < 0 ? [-hx, -hx + 0.6] : [hx - 0.6, hx];
    b.box('concrete', [x[0] - 0.03, x[1] + 0.03], [0, 0.9], [front, back], '#7c8286');
    b.box('ridged', x, [0.9, 5.4], [front, back], wall);
    for (const z of [-4.5, 0, 4.5]) { // high windows, seen from both sides
      b.box('plain', [x[0] - 0.06, x[1] + 0.06], [2.6, 4.2], [z - 1.4, z + 1.4], trim);
      b.box('glass', [x[0] - 0.08, x[1] + 0.08], [2.72, 4.08], [z - 1.28, z - 0.06], '#8fb0c0');
      b.box('glass', [x[0] - 0.08, x[1] + 0.08], [2.72, 4.08], [z + 0.06, z + 1.28], '#8fb0c0');
    }
    b.box('plain', [s < 0 ? -hx - 0.05 : hx - 0.65, s < 0 ? -hx + 0.65 : hx + 0.05], [0, 5.4], [front - 0.1, front + 0.35], trim);
  }
  b.box('concrete', [-hx, hx], [0, 0.9], [back - 0.62, back + 0.03], '#7c8286');
  b.box('ridged', [-hx, hx], [0.9, 5.4], [back - 0.6, back], wall);
  b.box('plain', [-hx, hx], [4.5, 5.4], [front - 0.05, front + 0.3], trim);
  // Rolled-up shutter under the beam.
  b.box('ridged', [-hx + 0.65, hx - 0.65], [4.2, 4.5], [front + 0.05, front + 0.35], '#aab0b4');
  // Roof: two shallow slopes along x, over the walls, with a parapet for the sign.
  for (const s of [-1, 1]) {
    const low: Point[] = [[s * (hx + 0.6), 5.4, front - 0.5], [s * (hx + 0.6), 5.4, back + 0.5]], top: Point[] = [[0, 7, back + 0.5], [0, 7, front - 0.5]];
    b.face('ridged', s > 0 ? [low[1], low[0], top[1], top[0]] : [low[0], low[1], top[0], top[1]], red, 'z');
    b.face('lamp', (s > 0 ? [low[0], low[1], top[0], top[1]] : [low[1], low[0], top[1], top[0]]).map(([x, y, z]): Point => [x, y - 0.12, z]), '#34383b'); // faintly lit from within, or it would be black
  }
  b.face('ridged', [[hx, 5.4, front], [-hx, 5.4, front], [0, 6.95, front]], wall);
  b.face('ridged', [[-hx, 5.4, back], [hx, 5.4, back], [0, 6.95, back]], wall);
  b.box('plain', [-6.3, 6.3], [5.0, 6.7], [front - 0.62, front - 0.4], trim); // the sign is hung on this board
  for (const x of [-4.5, 0, 4.5]) { b.beam([x, 7.15, front - 1.3], [x, 6.85, front - 0.5], 0.06, trim); b.box('lamp', [x - 0.35, x + 0.35], [7.0, 7.1], [front - 1.5, front - 1.2], '#fff1cf'); }
  // Inside: strip lights, a workbench along the back, shelves, a tool chest and tire stacks.
  for (const x of [-6, 0, 6]) { b.box('lamp', [x - 0.12, x + 0.12], [5.0, 5.08], [-5, 4.5], '#fdf6e0'); b.box('plain', [x - 0.2, x + 0.2], [5.08, 5.16], [-5.1, 4.6], '#e6e6e2'); }
  b.box('plain', [-7, 4], [0.86, 0.96], [6.5, 7.6], wood);
  for (const x of [-6.8, -3.2, 0.2, 3.8]) b.box('plain', [x - 0.08, x + 0.08], [0, 0.86], [6.6, 7.5], trim);
  b.box('plain', [-7, 4], [1.35, 2.7], [7.6, 7.7], '#d8d2c2');
  for (let i = 0; i < 15; i++) b.box('plain', [-6.6 + i * 0.7, -6.52 + i * 0.7], [1.6 + (i % 3) * 0.12, 2.4], [7.54, 7.6], i % 4 ? '#5b6167' : red);
  for (let i = 0; i < 4; i++) b.box('plain', [4.6, 6.1], [0.1 + i * 0.27, 0.34 + i * 0.27], [6.6, 7.5], red);
  b.box('plain', [4.55, 6.15], [0.05, 1.2], [6.65, 7.6], '#7e2c1d');
  for (const [x, z, n] of [[8, 7, 4], [9.1, 6.9, 5], [10.3, 7.1, 3], [-8.4, 7, 5], [-9.6, 7, 4], [-10.6, 6.9, 2]]) for (let i = 0; i < n; i++)
    b.round('plain', x, z, [[i * 0.23, 0.2], [i * 0.23 + 0.01, 0.29], [i * 0.23 + 0.06, 0.33], [i * 0.23 + 0.17, 0.33], [i * 0.23 + 0.22, 0.29], [i * 0.23 + 0.22, 0.19], [i * 0.23 + 0.1, 0.18]], 14, '#24262a');
  // Fittings: gutters, pipes, vents, a cooler, warning stripes on the door posts and an extinguisher.
  for (const s of [-1, 1]) {
    b.beam([s * (hx + 0.62), 5.36, front - 0.5], [s * (hx + 0.62), 5.36, back + 0.5], 0.14, trim);
    downpipe(b, s * (hx - 0.35), 5.4, back + 0.03, 1, trim);
    for (let i = 0; i < 5; i++) b.box('plain', s < 0 ? [-hx - 0.07, -hx + 0.67] : [hx - 0.67, hx + 0.07], [0.2 + i * 0.2, 0.4 + i * 0.2], [front - 0.12, front + 0.37], i % 2 ? '#1d1f21' : '#d8a520');
  }
  for (const z of [-4, 0, 4]) vent(b, 0, 7.1, z);
  for (const x of [-7, 7]) cooler(b, x, 3, back + 0.2, 1);
  for (let y = 1; y < 5.4; y += 1.5) b.box('plain', [-hx + 0.6, hx - 0.6], [y, y + 0.08], [back - 0.66, back - 0.6], '#9aa1a5');
  b.round('plain', 11.2, 7.3, [[0.9, 0.09], [1.4, 0.09], [1.46, 0.04], [1.55, 0.04]], 10, '#b3261c');
  return b;
}

/** A three-storey pagoda, about 24 m to the tip. */
export function pagoda(): Building {
  const b = new Building(), post = '#8f2f22', plaster = '#ece6d6', tile = '#46525c', stone = '#9d9a90', gold = '#c39a3e';
  b.box('concrete', [-6.5, 6.5], [-6, 0.7], [-6.5, 6.5], stone);
  b.box('concrete', [-6.8, 6.8], [-6, 0.25], [-6.8, 6.8], '#86847b');
  for (let i = 0; i < 4; i++) b.box('concrete', [-1.6, 1.6], [-1, 0.7 - i * 0.175], [-6.5 - (i + 1) * 0.2, -6.5], stone);
  [[0.7, 4.1, 3.6], [6.1, 3.3, 3], [11, 2.6, 2.7]].forEach(([y, half, tall], storey) => {
    b.box('plain', [-half, half], [y, y + tall], [-half, half], plaster);
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) {
      const p = i / 2 * half, t = 0.16;
      b.box('plain', [p - t, p + t], [y, y + tall], [s * half - t, s * half + t], post);
      b.box('plain', [s * half - t, s * half + t], [y, y + tall], [p - t, p + t], post);
    }
    for (const h of [0.15, tall - 0.2]) b.box('plain', [-half - 0.2, half + 0.2], [y + h - 0.13, y + h + 0.13], [-half - 0.2, half + 0.2], post);
    for (const s of [-1, 1]) { // dark lattice windows between the middle posts
      for (const m of [-1, 1]) {
        b.box('plain', [m * half * 0.25 - half * 0.19, m * half * 0.25 + half * 0.19], [y + 0.9, y + tall - 0.8], [s * half - 0.06, s * half + 0.06], '#3b2a22');
        b.box('plain', [s * half - 0.06, s * half + 0.06], [y + 0.9, y + tall - 0.8], [m * half * 0.25 - half * 0.19, m * half * 0.25 + half * 0.19], '#3b2a22');
      }
    }
    if (storey > 0) for (const s of [-1, 1]) for (const h of [0.45, 0.85]) { // railed gallery
      const r = half + 0.75;
      b.beam([-r, y + h, s * r], [r, y + h, s * r], 0.09, post);
      b.beam([s * r, y + h, -r], [s * r, y + h, r], 0.09, post);
    }
    eaves(b, y + tall - 0.1, storey === 2 ? 0.25 : [0, 3.6, 2.9][storey + 1], half + 2.3 - storey * 0.15, storey === 2 ? 3.2 : 1.9, tile, post);
  });
  b.round('plain', 0, 0, [[16.6, 0.45], [17, 0.5], [17.2, 0.16], [23.6, 0.05], [23.9, 0]], 10, gold);
  for (let i = 0; i < 7; i++) b.round('plain', 0, 0, [[18.2 + i * 0.6, 0.1], [18.22 + i * 0.6, 0.62 - i * 0.05], [18.32 + i * 0.6, 0.62 - i * 0.05], [18.34 + i * 0.6, 0.1]], 14, gold);
  [[0.7, 4.1, 3.6], [6.1, 3.3, 3], [11, 2.6, 2.7]].forEach(([y, half, tall]) => { // lattice, and a lantern under each corner
    for (const s of [-1, 1]) for (const m of [-1, 1]) {
      const r = half + 0.08;
      for (let i = -2; i <= 2; i++) { const p = m * half * 0.25 + i * half * 0.08; b.beam([p, y + 0.9, s * r], [p, y + tall - 0.8, s * r], 0.05, '#c9b78f'); b.beam([s * r, y + 0.9, p], [s * r, y + tall - 0.8, p], 0.05, '#c9b78f'); }
      for (let h = y + 1.2; h < y + tall - 0.8; h += 0.45) { b.beam([m * half * 0.25 - half * 0.19, h, s * r], [m * half * 0.25 + half * 0.19, h, s * r], 0.05, '#c9b78f'); b.beam([s * r, h, m * half * 0.25 - half * 0.19], [s * r, h, m * half * 0.25 + half * 0.19], 0.05, '#c9b78f'); }
      const c = half + 1.1;
      b.beam([m * c, y + tall + 0.2, s * c], [m * c, y + tall - 0.35, s * c], 0.03, '#2b2622');
      b.round('lamp', m * c, s * c, [[y + tall - 0.8, 0.09], [y + tall - 0.7, 0.17], [y + tall - 0.45, 0.17], [y + tall - 0.35, 0.09]], 10, '#ff9d4a');
    }
  });
  return b;
}

/** A four-sided roof that sweeps down from `top` to `edge` (half widths), its corners turned up. */
function eaves(b: Building, y: number, top: number, edge: number, rise: number, tile: string, under: string): void {
  const across = 10, up = 5, at = (side: number, u: number, v: number, drop: number): Point => {
    const r = edge + (top - edge) * v, h = y + rise * v ** 1.5 + 0.75 * Math.abs(u) ** 3 * (1 - v) ** 2 - drop, p = [u * r, -r];
    return side === 0 ? [p[0], h, p[1]] : side === 1 ? [-p[1], h, p[0]] : side === 2 ? [-p[0], h, -p[1]] : [p[1], h, -p[0]];
  };
  for (let s = 0; s < 4; s++) for (let i = 0; i < across; i++) {
    const u0 = i / across * 2 - 1, u1 = (i + 1) / across * 2 - 1, ridges = s % 2 ? 'z' : 'x';
    for (let k = 0; k < up; k++) b.face('tiles', [at(s, u1, k / up, 0), at(s, u0, k / up, 0), at(s, u0, (k + 1) / up, 0), at(s, u1, (k + 1) / up, 0)], tile, ridges);
    b.face('plain', [at(s, u1, 0, 0.22), at(s, u0, 0, 0.22), at(s, u0, 0, 0), at(s, u1, 0, 0)], '#d9cfb8');
    b.face('plain', [at(s, u0, 0, 0.22), at(s, u1, 0, 0.22), at(s, u1, 0.55, 0.45 + rise * 0.4), at(s, u0, 0.55, 0.45 + rise * 0.4)], under);
  }
}

/** A red and white radio mast, 42 m tall, in a fenced yard with a hut. */
export function radioTower(): Building {
  const b = new Building(), levels = 9, top = 36, half = (y: number): number => 2.9 * (1 - y / top) ** 1.25 + 0.55, corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  b.box('concrete', [-5, 5], [-6, 0.12], [-5, 5], '#a3a199');
  for (let k = 0; k < levels; k++) {
    const y0 = top * (k / levels) ** 0.85, y1 = top * ((k + 1) / levels) ** 0.85, r0 = half(y0), r1 = half(y1), color = k % 2 ? '#e9e7e0' : '#c23a2a', thick = 0.3 - k * 0.018;
    corners.forEach(([i, j], q) => {
      const [m, n] = corners[(q + 1) % 4], a: Point = [i * r0, y0, j * r0], c: Point = [m * r0, y0, n * r0], d: Point = [i * r1, y1, j * r1], e: Point = [m * r1, y1, n * r1];
      b.beam(a, d, thick, color);
      b.beam(d, e, thick * 0.7, color);
      b.beam(a, e, thick * 0.5, color);
      b.beam(c, d, thick * 0.5, color);
      if (k === 0) b.box('concrete', [i * r0 - 0.45, i * r0 + 0.45], [0, 0.6], [j * r0 - 0.45, j * r0 + 0.45], '#8d8b84');
    });
  }
  for (const y of [18, 29]) { // platforms
    const r = half(y) + 0.9;
    b.box('plain', [-r, r], [y, y + 0.12], [-r, r], '#7b8085');
    for (const s of [-1, 1]) for (const h of [0.6, 1.1]) { b.beam([-r, y + h, s * r], [r, y + h, s * r], 0.06, '#e9e7e0'); b.beam([s * r, y + h, -r], [s * r, y + h, r], 0.06, '#e9e7e0'); }
  }
  for (const y of [19.2, 30.2]) for (const [i, k] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const m of [-0.7, 0.7]) { // antenna panels
    const r = half(y) + 1, x = i * r + k * m, z = k * r + i * m;
    b.box('plain', [x - 0.17, x + 0.17], [y, y + 2.1], [z - 0.17, z + 0.17], '#f0efea');
  }
  b.beam([0, top - 1, 0], [0, 42, 0], 0.22, '#c23a2a');
  for (let i = 0; i < 4; i++) b.beam([-0.8, 37.2 + i * 1.1, 0], [0.8, 37.2 + i * 1.1, 0], 0.08, '#e9e7e0');
  b.box('lamp', [-0.25, 0.25], [42, 42.45], [-0.25, 0.25], '#ff3b24');
  for (const [x, z] of corners) b.box('lamp', [x * 1.9 - 0.12, x * 1.9 + 0.12], [19.1, 19.35], [z * 1.9 - 0.12, z * 1.9 + 0.12], '#ff3b24');
  b.box('ridged', [-1.4, 1.2], [0.1, 2.5], [-1.2, 1.2], '#b8c0bd');
  b.box('plain', [-1.6, 1.4], [2.5, 2.65], [-1.4, 1.4], '#5f676c');
  b.box('plain', [-0.6, 0.3], [0.1, 2.1], [-1.25, -1.2], '#4b5a52');
  for (let i = -5; i <= 5; i += 2) for (const s of [-1, 1]) { b.beam([i, 0, s * 4.9], [i, 2, s * 4.9], 0.08, '#8b9196'); b.beam([s * 4.9, 0, i], [s * 4.9, 2, i], 0.08, '#8b9196'); }
  for (const h of [0.5, 1, 1.5, 1.95]) for (const s of [-1, 1]) { b.beam([-4.9, h, s * 4.9], [4.9, h, s * 4.9], 0.035, '#a9afb3'); b.beam([s * 4.9, h, -4.9], [s * 4.9, h, 4.9], 0.035, '#a9afb3'); }
  return b;
}

/** A red barn with a two-pitched roof, its ridge along z. */
export function barn(): Building {
  const b = new Building(), red = '#9a3b2c', white = '#e8e4d8', roof = '#6a6f73', hx = 6.5, hz = 11.5, eave = 5, knee: Span = [4.4, 8.2], peak = 10.2;
  b.box('concrete', [-hx - 0.15, hx + 0.15], [-6, 0.5], [-hz - 0.15, hz + 0.15], '#8f8c84');
  for (const s of [-1, 1]) {
    const side: Point[] = [[s * hx, 0.5, -hz], [s * hx, 0.5, hz], [s * hx, eave, hz], [s * hx, eave, -hz]];
    b.face('boards', s < 0 ? side : [...side].reverse(), red);
    const end: Point[] = [[-hx, 0.5, s * hz], [hx, 0.5, s * hz], [hx, eave, s * hz], [knee[0], knee[1], s * hz], [0, peak, s * hz], [-knee[0], knee[1], s * hz], [-hx, eave, s * hz]];
    b.face('boards', s > 0 ? end : [...end].reverse(), red);
    const over = hz + 0.6, slope = (x0: number, y0: number, x1: number, y1: number): void => {
      const q: Point[] = [[s * x0, y0, -over], [s * x1, y1, -over], [s * x1, y1, over], [s * x0, y0, over]];
      b.face('ridged', s > 0 ? q.reverse() : q, roof, 'z');
      b.face('plain', q.map(([x, y, z]): Point => [x, y - 0.14, z]).reverse(), '#4c4f52');
      for (const z of [-over, over]) b.beam([s * x0, y0 - 0.07, z], [s * x1, y1 - 0.07, z], 0.24, white);
    };
    slope(hx + 0.6, eave - 0.75, knee[0], knee[1]);
    slope(knee[0], knee[1], 0, peak);
    for (const x of [-hx, hx]) b.box('plain', [x - 0.14, x + 0.14], [0.5, eave], [s * hz - 0.14, s * hz + 0.14], white);
    const f = s * (hz + 0.08), door = (x0: number, x1: number, y0: number, y1: number): void => {
      b.box('boards', [x0, x1], [y0, y1], [f - 0.05, f + 0.05], '#7f2f23');
      for (const [p, q] of [[[x0, y0], [x1, y0]], [[x0, y1], [x1, y1]], [[x0, y0], [x0, y1]], [[x1, y0], [x1, y1]], [[x0, y0], [x1, y1]], [[x0, y1], [x1, y0]]]) b.beam([p[0], p[1], f + s * 0.08], [q[0], q[1], f + s * 0.08], 0.2, white);
    };
    door(-2.6, -0.05, 0.6, 4.3); door(0.05, 2.6, 0.6, 4.3); door(-0.9, 0.9, 6, 7.8);
    for (const z of [-7.5, -2.5, 2.5, 7.5]) {
      b.box('plain', [s * hx - 0.08, s * hx + 0.08], [2, 3.7], [z - 0.8, z + 0.8], white);
      b.box('glass', [s * hx - 0.1, s * hx + 0.1], [2.15, 3.55], [z - 0.65, z + 0.65], '#5f7480');
    }
  }
  b.box('ridged', [-0.8, 0.8], [peak - 0.6, peak + 1], [-0.8, 0.8], white);
  for (const s of [-1, 1]) b.face('plain', s > 0 ? [[1.1, peak + 1, 1.1], [1.1, peak + 1, -1.1], [0, peak + 2, 0]] : [[-1.1, peak + 1, -1.1], [-1.1, peak + 1, 1.1], [0, peak + 2, 0]], roof);
  for (const s of [-1, 1]) b.face('plain', s > 0 ? [[-1.1, peak + 1, 1.1], [1.1, peak + 1, 1.1], [0, peak + 2, 0]] : [[1.1, peak + 1, -1.1], [-1.1, peak + 1, -1.1], [0, peak + 2, 0]], roof);
  for (const s of [-1, 1]) {
    for (const x of [-2.55, 2.55]) for (const y of [1.1, 3.6]) b.box('plain', [Math.min(x, x * 0.75), Math.max(x, x * 0.75)], [y, y + 0.08], [s * hz - 0.2, s * hz + 0.2], '#23211f'); // hinges
    b.box('lamp', [-0.15, 0.15], [4.75, 4.9], [s * hz - 0.4, s * hz + 0.4], '#fff1cf');
    b.box('plain', [-0.25, 0.25], [4.9, 4.96], [s * hz - 0.5, s * hz + 0.5], '#2a2d2f');
    for (const z of [-7.5, -2.5, 2.5, 7.5]) { b.box('plain', [s * hx - 0.12, s * hx + 0.12], [2.82, 2.88], [z - 0.65, z + 0.65], white); b.box('plain', [s * hx - 0.12, s * hx + 0.12], [2.15, 3.55], [z - 0.03, z + 0.03], white); }
  }
  return b;
}

/** A grain silo, 15 m tall. */
export function silo(): Building {
  const b = new Building();
  b.round('concrete', 0, 0, [[-6, 3.2], [0.5, 3.2], [0.5, 0]], 28, '#8f8c84');
  b.round('ridged', 0, 0, [[0.5, 3], [12, 3]], 28, '#b9bfc2');
  b.round('plain', 0, 0, [[12, 3.1], [13.2, 2.65], [14.2, 1.7], [14.8, 0.6], [14.9, 0]], 28, '#9aa1a5');
  for (let y = 2; y < 12; y += 1.6) b.round('plain', 0, 0, [[y, 3], [y, 3.06], [y + 0.14, 3.06], [y + 0.14, 3]], 28, '#7e868a');
  for (const x of [-0.25, 0.25]) b.beam([x, 0.5, -3.25], [x, 12.4, -3.25], 0.07, '#6d7478');
  for (let y = 1; y < 12.3; y += 0.4) b.beam([-0.25, y, -3.25], [0.25, y, -3.25], 0.05, '#6d7478');
  return b;
}

/** A roof of two slopes with its ridge along x, over walls `hx` by `hz` (half sizes), and the wall ends that close it. */
function gable(b: Building, hx: number, hz: number, eave: number, rise: number, tile: string, wall: string, roof: Finish = 'tiles', ends: Finish = 'plain'): void {
  const o = 0.5, drop = o * rise / hz;
  for (const s of [-1, 1]) {
    const q: Point[] = [[-hx - o, eave - drop, s * (hz + o)], [hx + o, eave - drop, s * (hz + o)], [hx + o, eave + rise, 0], [-hx - o, eave + rise, 0]];
    b.face(roof, s > 0 ? q : [...q].reverse(), tile, 'x');
    b.face('plain', (s > 0 ? [...q].reverse() : q).map(([x, y, z]): Point => [x, y - 0.12, z]), '#5a5148');
    b.beam([-hx - o, eave - drop - 0.06, s * (hz + o)], [hx + o, eave - drop - 0.06, s * (hz + o)], 0.16, '#e4ded0');
    const end: Point[] = [[s * hx, eave, -hz], [s * hx, eave, hz], [s * hx, eave + rise, 0]];
    b.face(ends, s < 0 ? end : [...end].reverse(), wall);
  }
}

/** A window or door on a wall facing -z (`side` -1) or +z (1). */
function opening(b: Building, x0: number, x1: number, y0: number, y1: number, z: number, side: 1 | -1, fill: string, finish: Finish = 'glass'): void {
  const at = (d: number): Span => (side < 0 ? [z - d, z] : [z, z + d]);
  b.box('plain', [x0 - 0.1, x1 + 0.1], [y0 - 0.1, y1 + 0.1], at(0.05), '#e9e4d8');
  b.box(finish, [x0, x1], [y0, y1], at(0.08), fill);
  if (finish !== 'glass') return;
  const mid = (x0 + x1) / 2, bar = y0 + (y1 - y0) * 0.66;
  b.box('plain', [mid - 0.03, mid + 0.03], [y0, y1], at(0.11), '#e9e4d8');
  b.box('plain', [x0, x1], [bar - 0.025, bar + 0.025], at(0.11), '#e9e4d8');
  b.box('concrete', [x0 - 0.18, x1 + 0.18], [y0 - 0.18, y0 - 0.1], at(0.2), '#b5b1a6');
}

/** A rainwater pipe down a wall facing -z (`side` -1) or +z (1), held by brackets. */
function downpipe(b: Building, x: number, top: number, z: number, side: 1 | -1, color: string): void {
  const out = z + side * 0.09;
  b.beam([x, 0.12, out], [x, top, out], 0.09, color);
  b.beam([x, 0.14, out], [x, 0.04, out + side * 0.16], 0.09, color);
  for (let y = 0.8; y < top; y += 1.3) b.box('plain', [x - 0.08, x + 0.08], [y, y + 0.05], side < 0 ? [out - 0.06, z] : [z, out + 0.06], color);
}

/** An air conditioner's outdoor unit, its fan toward -z (`side` -1) or +z (1). */
function cooler(b: Building, x: number, y: number, z: number, side: 1 | -1): void {
  b.box('plain', [x - 0.45, x + 0.45], [y, y + 0.7], [z - 0.17, z + 0.17], '#d9d8d1');
  const f = z + side * 0.18;
  for (let i = 0; i < 6; i++) b.box('plain', [x - 0.38, x + 0.2], [y + 0.08 + i * 0.1, y + 0.12 + i * 0.1], [f - 0.02, f + 0.02], '#4a4f52');
  for (const k of [-0.35, 0.35]) b.box('plain', [x + k - 0.03, x + k + 0.03], [y - 0.08, y], [z - 0.17, z + 0.17], '#6d7478');
}

/** A turning roof vent. */
function vent(b: Building, x: number, y: number, z: number): void {
  b.round('plain', x, z, [[y - 0.4, 0.2], [y + 0.15, 0.2], [y + 0.2, 0.32], [y + 0.36, 0.36], [y + 0.5, 0.26], [y + 0.56, 0]], 14, '#a7adb0');
}

/** A two-storey house with its door toward -z. */
export function house(): Building {
  const b = new Building(), wall = '#d9cdb4', hx = 5, hz = 4;
  b.box('concrete', [-hx - 0.1, hx + 0.1], [-4, 0.5], [-hz - 0.1, hz + 0.1], '#8a867c');
  b.box('plain', [-hx, hx], [0.5, 5.4], [-hz, hz], wall);
  b.box('plain', [-hx - 0.06, hx + 0.06], [2.9, 3.1], [-hz - 0.06, hz + 0.06], '#6b4a35');
  gable(b, hx, hz, 5.4, 2.4, '#6a4038', wall);
  opening(b, -0.6, 0.6, 0.55, 2.6, -hz, -1, '#5b3626', 'plain');
  for (const x of [-3.4, 3.4]) for (const y of [1.2, 3.6]) for (const s of [-1, 1] as const) opening(b, x - 0.8, x + 0.8, y, y + 1.2, s * hz, s, '#7f9aa6');
  for (const s of [-1, 1] as const) opening(b, -0.6, 0.6, 3.6, 4.8, s * hz, s, '#7f9aa6');
  b.box('ridged', [-1.3, 1.3], [2.75, 2.87], [-hz - 1.1, -hz], '#6a4038');
  for (const x of [-1.2, 1.2]) b.beam([x, 0, -hz - 1], [x, 2.75, -hz - 1], 0.1, '#e9e4d8');
  b.box('plain', [2.4, 3.1], [6, 8.4], [0.6, 1.3], '#8c4a3a');
  for (const x of [-hx + 0.25, hx - 0.25]) for (const s of [-1, 1] as const) downpipe(b, x, 5.2, s * hz, s, '#cfc8b8');
  cooler(b, 1.8, 3.2, hz + 0.2, 1);
  b.box('concrete', [2.3, 3.2], [8.4, 8.52], [0.5, 1.4], '#8a867c');
  for (const z of [0.8, 1.1]) b.round('plain', 2.75, z, [[8.5, 0.1], [8.85, 0.09], [8.85, 0.05]], 8, '#7a4032');
  b.box('plain', [0.38, 0.46], [1.45, 1.6], [-hz - 0.13, -hz], '#c9a24a');
  b.box('lamp', [0.85, 1], [2.1, 2.35], [-hz - 0.14, -hz], '#fff1cf');
  for (const y of [1.3, 2, 2.7, 3.4, 4.1, 4.8]) for (const s of [-1, 1]) b.box('plain', s < 0 ? [-hx - 0.02, -hx] : [hx, hx + 0.02], [y, y + 0.03], [-hz, hz], '#b8ad95');
  return b;
}

/** A service station: a lit canopy over the pumps with a shop behind, its middle between the two. */
export function gasStation(): Building {
  const b = new Building(), red = '#c2402c', white = '#ecebe6', steel = '#5b656d', hx = 7, z0 = 1.5, z1 = 8.5, pumps = -6.5;
  b.box('concrete', [-hx, hx], [0, 0.4], [z0, z1], '#8d8b84');
  b.box('plain', [-hx, hx], [0.4, 3.7], [z0 + 0.02, z1], white);
  b.box('plain', [-hx - 0.2, hx + 0.2], [3.3, 4], [z0 - 0.2, z1 + 0.2], red);
  for (const x of [-4.6, -1.6, 4.2]) opening(b, x - 1.25, x + 1.25, 0.7, 2.9, z0, -1, '#9db9c4');
  opening(b, 0.5, 2.1, 0.45, 2.7, z0, -1, '#6f8c98');
  b.box('plain', [-8, 8], [4.1, 5], [pumps - 3.4, pumps + 3.4], white);
  b.box('plain', [-8.04, 8.04], [4.1, 4.35], [pumps - 3.44, pumps + 3.44], red);
  for (const x of [-5, 0, 5]) for (const z of [-1.6, 1.6]) b.box('lamp', [x - 0.6, x + 0.6], [4.03, 4.1], [pumps + z - 0.3, pumps + z + 0.3], '#fff6dc');
  b.box('concrete', [-4.6, 4.6], [0, 0.18], [pumps - 0.6, pumps + 0.6], '#b9b6ac');
  for (const x of [-4.2, 4.2]) b.box('plain', [x - 0.16, x + 0.16], [0.18, 4.1], [pumps - 0.16, pumps + 0.16], steel);
  for (const x of [-2, 2]) {
    b.box('plain', [x - 0.42, x + 0.42], [0.18, 1.75], [pumps - 0.28, pumps + 0.28], red);
    b.box('plain', [x - 0.36, x + 0.36], [1.05, 1.6], [pumps - 0.31, pumps + 0.31], '#20262b');
    b.box('plain', [x - 0.44, x + 0.44], [1.75, 1.9], [pumps - 0.3, pumps + 0.3], white);
    b.beam([x + 0.5, 1.4, pumps], [x + 0.5, 0.5, pumps], 0.06, '#1b1d1f');
  }
  // Fittings: seams in the canopy, bollards, hoses, a drinks machine and an ice box, and coolers on the roof.
  for (let x = -6; x <= 6; x += 2) for (const s of [-1, 1]) b.box('plain', [x - 0.015, x + 0.015], [4.35, 5], s < 0 ? [pumps - 3.41, pumps - 3.4] : [pumps + 3.4, pumps + 3.41], '#8f8e88');
  for (const s of [-1, 1]) {
    for (const z of [-0.35, 0.35]) b.round('plain', s * 4.45, pumps + z, [[0.1, 0.07], [0.85, 0.07], [0.9, 0]], 10, '#d8a520');
    for (const x of [-2, 2]) for (let i = 0; i < 6; i++) { // a hose hangs in a curve
      const at = (k: number): Point => [x + s * (0.44 + 0.12 * Math.sin(k / 6 * Math.PI)), 1.5 - 0.95 * Math.sin(k / 6 * Math.PI), pumps - 0.2 + k / 6 * 0.4];
      b.beam(at(i), at(i + 1), 0.045, '#17191b');
    }
    downpipe(b, s * (hx - 0.3), 3.3, z1, 1, steel);
  }
  b.box('plain', [2.3, 2.85], [0.1, 1.95], [z0 - 0.45, z0], '#b3261c');
  b.box('lamp', [2.36, 2.79], [0.95, 1.8], [z0 - 0.47, z0 - 0.44], '#cfe4ea');
  for (let i = 0; i < 4; i++) b.box('plain', [2.36, 2.79], [1.1 + i * 0.18, 1.13 + i * 0.18], [z0 - 0.48, z0 - 0.45], '#5b2b26');
  b.box('plain', [-3.3, -2.9], [0.1, 1.3], [z0 - 0.4, z0], white);
  for (const x of [-4, 2]) cooler(b, x, 4.08, 5, -1);
  b.beam([-hx - 0.2, 4.04, z0 - 0.15], [hx + 0.2, 4.04, z0 - 0.15], 0.1, '#8a2d20');
  return b;
}

/** A tin workshop with two shutters toward -z. */
export function workshop(): Building {
  const b = new Building(), wall = '#8aa0a0', hx = 9, hz = 6;
  b.box('concrete', [-hx - 0.1, hx + 0.1], [-4, 0.6], [-hz - 0.1, hz + 0.1], '#85827a');
  b.box('ridged', [-hx, hx], [0.6, 4.6], [-hz, hz], wall);
  gable(b, hx, hz, 4.6, 1.8, '#5d666b', wall, 'ridged', 'ridged');
  for (const x of [-5, 1]) opening(b, x - 2, x + 2, 0.3, 3.5, -hz, -1, '#c9ccc6', 'ridged');
  opening(b, 5.2, 6.4, 0.3, 2.5, -hz, -1, '#41525a', 'plain');
  for (const x of [-5.5, 0, 5.5]) opening(b, x - 1, x + 1, 2, 3.2, hz, 1, '#7f9aa6');
  for (const x of [-5, 1]) b.box('lamp', [x - 0.3, x + 0.3], [3.85, 4], [-hz - 0.35, -hz], '#fff1cf');
  for (let i = 0; i < 4; i++) b.round('plain', 8, -hz + 0.5, [[0.6 + i * 0.23, 0.2], [0.62 + i * 0.23, 0.33], [0.8 + i * 0.23, 0.33], [0.82 + i * 0.23, 0.2]], 12, '#24262a');
  for (const x of [-hx + 0.3, hx - 0.3]) for (const s of [-1, 1] as const) downpipe(b, x, 4.4, s * hz, s, '#5d666b');
  for (const x of [-5, 0, 5]) vent(b, x, 6.35, 0);
  for (const x of [-3, 3]) cooler(b, x, 3.4, hz + 0.2, 1);
  for (const x of [-5, 1]) for (const k of [-2.1, 2.1]) for (let i = 0; i < 5; i++) b.box('plain', [x + k - 0.09, x + k + 0.09], [0.3 + i * 0.2, 0.5 + i * 0.2], [-hz - 0.12, -hz], i % 2 ? '#1d1f21' : '#d8a520');
  return b;
}

/** A timber lookout with a roofed platform, 9 m tall. */
export function lookout(): Building {
  const b = new Building(), wood = '#7a5638', dark = '#4f3826', h = 2.6;
  b.box('concrete', [-3.1, 3.1], [-3, 0.3], [-3.1, 3.1], '#8f8b80');
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.beam([x * h, 0.3, z * h], [x * 2.2, 8, z * 2.2], 0.3, wood);
  for (const s of [-1, 1]) {
    b.beam([-h, 0.6, s * h], [2.3, 4.6, s * 2.3], 0.16, dark);
    b.beam([h, 0.6, s * h], [-2.3, 4.6, s * 2.3], 0.16, dark);
    b.beam([s * h, 0.6, -h], [s * 2.3, 4.6, 2.3], 0.16, dark);
    b.beam([s * h, 0.6, h], [s * 2.3, 4.6, -2.3], 0.16, dark);
    for (const y of [5.4, 5.9]) { b.beam([-2.9, y, s * 2.9], [2.9, y, s * 2.9], 0.1, wood); b.beam([s * 2.9, y, -2.9], [s * 2.9, y, 2.9], 0.1, wood); }
  }
  b.box('boards', [-3, 3], [4.7, 4.9], [-3, 3], wood);
  for (let y = 0.5; y < 4.7; y += 0.35) b.beam([-0.4, y, -2.95], [0.4, y, -2.95], 0.07, dark);
  for (const x of [-0.4, 0.4]) b.beam([x, 0.3, -2.95], [x, 5, -2.95], 0.1, dark);
  gable(b, 2.7, 2.7, 7.8, 1.5, '#4b5a4a', wood, 'boards', 'boards');
  return b;
}

/** Half the width of a route sign's board, and its lower and upper edge, m. */
export const SIGN_BOARD = { half: 1.6, low: 1.7, high: 3.3 };
/** The posts and backs of all route signs, where they stand in the world. */
export function signFrames(signs: readonly RoadSign[]): Building {
  const b = new Building(false), steel = '#8b9299', { half, low, high } = SIGN_BOARD;
  for (const s of signs) {
    const c = Math.cos(s.heading), d = Math.sin(s.heading), at = (right: number, y: number, on: number): Point => [s.x + c * right - d * on, s.y + y, s.z - d * right - c * on]; // `on` is further along the road
    for (const k of [-1, 1]) b.beam(at(k * SIGN_POST_M, -0.5, 0.06), at(k * SIGN_POST_M, high - 0.1, 0.06), 0.11, steel);
    b.face('plain', [at(half, low, 0), at(half, high, 0), at(-half, high, 0), at(-half, low, 0)].reverse(), steel);
  }
  return b;
}

/** A concrete wall with a coping, and the earth filled in behind it, where it stands in the world. */
export function retainingWall(slices: readonly WallSlice[]): Building {
  const b = new Building(false), stone = '#a5a198', coping = '#c2beb3', joint = '#55524b', earth = '#2a4f14', COPE = 0.4, LIP = 0.08, THICK = 0.2;
  const at = (p: WallSlice, into: number, y: number): Point => { const d = Math.hypot(p.backX - p.x, p.backZ - p.z); return [p.x + (p.backX - p.x) / d * into, y, p.z + (p.backZ - p.z) / d * into]; };
  const deep = (p: WallSlice): number => Math.hypot(p.backX - p.x, p.backZ - p.z);
  for (let i = 1; i < slices.length; i++) {
    const a = slices[i - 1], q = slices[i];
    const strip = (finish: Finish, color: string, i0: number, y0: (p: WallSlice) => number, i1: number, y1: (p: WallSlice) => number): void => b.face(finish, [at(q, i0, y0(q)), at(a, i0, y0(a)), at(a, i1, y1(a)), at(q, i1, y1(q))], color);
    strip('concrete', stone, 0, p => p.foot, 0, p => p.top - THICK);
    strip('concrete', coping, -LIP, p => p.top - THICK, -LIP, p => p.top);
    strip('concrete', coping, 0, p => p.top - THICK, -LIP, p => p.top - THICK);
    strip('concrete', coping, -LIP, p => p.top, COPE, p => p.top);
    b.face('plain', [at(q, COPE, q.top - 0.04), at(a, COPE, a.top - 0.04), at(a, deep(a), a.top - WALL_SINK_M), at(q, deep(q), q.top - WALL_SINK_M)], earth); // sinks into the hill
    if (i % 2 === 0) b.beam(at(a, 0, a.foot), at(a, 0, a.top - THICK), 0.05, joint);
  }
  for (const [p, last] of [[slices[0], false], [slices[slices.length - 1], true]] as const) {
    const end = [at(p, 0, p.foot), at(p, 0, p.top), at(p, deep(p), p.top - WALL_SINK_M), at(p, deep(p), p.foot)];
    b.face('concrete', last ? end : end.reverse(), stone);
  }
  return b;
}

/** Every building the course data may name. */
export const BUILDINGS = { garage, pagoda, radio_tower: radioTower, barn, silo, house, gas_station: gasStation, workshop, lookout };
export type BuildingKind = keyof typeof BUILDINGS;
