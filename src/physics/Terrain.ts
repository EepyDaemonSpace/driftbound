import { clamp } from '../utils/math';
import type { CourseDefinition, Road } from './SurfaceQuery';

/** Rounds of settling. The ground hangs from fixed roads, so its shape stops changing well before this. */
const ROUNDS = 160, OVERSHOOT = 1.7;
/** How strongly open ground follows its hills instead of the roads beside it; smaller makes longer banks. */
const HILL_PULL = 0.02;
const FREE = 0, PAD = 1, ROAD = 2;

/**
 * The height of the ground, on a square grid that physics and drawing share. Roads and pads set the height where they run;
 * the rest settles smoothly between them and the hills, like a sheet laid over it all. Never below 0.
 */
export class Terrain {
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  readonly x0: number;
  readonly z0: number;
  /** (columns + 1) x (rows + 1) heights, m, row by row from the lowest z. */
  readonly heights: Float32Array;

  constructor(course: CourseDefinition, roads: Road[]) {
    const { cell_m, hills } = course.terrain!, { min_x, max_x, min_z, max_z } = course.bounds;
    this.cell = cell_m; this.x0 = min_x; this.z0 = min_z;
    this.columns = Math.ceil((max_x - min_x) / cell_m);
    this.rows = Math.ceil((max_z - min_z) / cell_m);
    const wide = this.columns + 1, deep = this.rows + 1, h = this.heights = new Float32Array(wide * deep), held = new Uint8Array(wide * deep), hill = new Float32Array(wide * deep);
    const each = (xa: number, xb: number, za: number, zb: number, visit: (i: number, x: number, z: number) => void): void => {
      for (let r = Math.max(0, Math.ceil((za - min_z) / cell_m)); r <= Math.min(this.rows, (zb - min_z) / cell_m); r++)
        for (let c = Math.max(0, Math.ceil((xa - min_x) / cell_m)); c <= Math.min(this.columns, (xb - min_x) / cell_m); c++) visit(r * wide + c, min_x + c * cell_m, min_z + r * cell_m);
    };
    const flat = cell_m * 1.45; // a whole cell past the edge, corner to corner, so no paved triangle bends down the bank
    for (const p of course.pads) each(p.x - p.width / 2 - flat, p.x + p.width / 2 + flat, p.z - p.depth / 2 - flat, p.z + p.depth / 2 + flat, i => { held[i] = PAD; h[i] = p.height ?? 0; });
    for (let i = 0; i < h.length; i++) if (i % wide === 0 || i % wide === wide - 1 || i < wide || i >= h.length - wide) held[i] = PAD;

    const near = new Float32Array(h.length);
    for (const road of roads) {
      this.joinEnds(road, roads);
      const reach = road.halfWidth + flat, n = road.line.length, mine = new Uint8Array(h.length);
      for (let s = 0; s < (road.closed ? n : n - 1); s++) {
        const a = road.line[s], b = road.line[(s + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1];
        each(Math.min(a[0], b[0]) - reach, Math.max(a[0], b[0]) + reach, Math.min(a[1], b[1]) - reach, Math.max(a[1], b[1]) + reach, (i, x, z) => {
          if (held[i] !== FREE && !mine[i]) return; // pads and earlier roads keep their ground
          const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), away = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
          if (away > reach || (mine[i] && away >= near[i])) return;
          mine[i] = 1; near[i] = away; held[i] = ROAD;
          h[i] = Math.max(0, a[2] + (b[2] - a[2]) * t);
        });
      }
    }

    for (const m of hills) each(m.x - m.radius, m.x + m.radius, m.z - m.radius, m.z + m.radius, (i, x, z) => {
      hill[i] += m.height * Math.max(0, 1 - ((x - m.x) ** 2 + (z - m.z) ** 2) / m.radius ** 2) ** 2;
    });
    for (let i = 0; i < h.length; i++) if (held[i] === FREE) h[i] = hill[i];
    for (let round = 0; round < ROUNDS; round++) for (let i = wide; i < h.length - wide; i++) {
      if (held[i] !== FREE) continue;
      const rest = (h[i - 1] + h[i + 1] + h[i - wide] + h[i + wide] + 4 * HILL_PULL * hill[i]) / (4 + 4 * HILL_PULL);
      h[i] = Math.max(0, h[i] + OVERSHOOT * (rest - h[i]));
    }
  }

  /** Height at a point, on the same triangles that are drawn and driven on. */
  at(x: number, z: number): number {
    const u = clamp((x - this.x0) / this.cell, 0, this.columns - 1e-6), v = clamp((z - this.z0) / this.cell, 0, this.rows - 1e-6);
    const c = Math.floor(u), r = Math.floor(v), s = u - c, t = v - r, wide = this.columns + 1, i = r * wide + c, h = this.heights;
    const a = h[i], b = h[i + 1], d = h[i + wide], e = h[i + wide + 1];
    return s + t <= 1 ? a + (b - a) * s + (d - a) * t : e + (d - e) * (1 - s) + (b - e) * (1 - t);
  }

  /** The way the ground faces, smoothed over a cell. */
  normal(x: number, z: number): [number, number, number] {
    const d = this.cell, nx = (this.at(x - d, z) - this.at(x + d, z)) / (2 * d), nz = (this.at(x, z - d) - this.at(x, z + d)) / (2 * d), size = Math.hypot(nx, 1, nz);
    return [nx / size, 1 / size, nz / size];
  }

  /** Lays flat triangles over the ground, cut along its grid so they follow it exactly. Their own y becomes height above it. */
  drape(positions: number[], indices: number[]): { positions: number[]; indices: number[] } {
    const out = { positions: [] as number[], indices: [] as number[] };
    const cut = (poly: number[][], a: number, b: number, c: number): number[][] => poly.flatMap((p, i) => { // keeps a * u + b * v <= c
      const q = poly[(i + 1) % poly.length], dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c, t = dp / (dp - dq);
      return [...(dp <= 0 ? [p] : []), ...((dp < 0 && dq > 0) || (dp > 0 && dq < 0) ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : [])];
    });
    for (let i = 0; i < indices.length; i += 3) {
      const tri = [0, 1, 2].map(k => [(positions[indices[i + k] * 3] - this.x0) / this.cell, (positions[indices[i + k] * 3 + 2] - this.z0) / this.cell]), above = positions[indices[i] * 3 + 1];
      const us = tri.map(p => p[0]), vs = tri.map(p => p[1]);
      for (let c = Math.floor(Math.min(...us)); c < Math.max(...us); c++) {
        const column = cut(cut(tri, -1, 0, -c), 1, 0, c + 1);
        for (let r = Math.floor(Math.min(...vs)); r < Math.max(...vs); r++) {
          const square = cut(cut(column, 0, -1, -r), 0, 1, r + 1);
          for (const half of [cut(square, 1, 1, c + r + 1), cut(square, -1, -1, -(c + r + 1))]) {
            const first = out.positions.length / 3;
            if (half.length < 3) continue;
            for (const [u, v] of half) { const x = this.x0 + u * this.cell, z = this.z0 + v * this.cell; out.positions.push(x, this.at(x, z) + above, z); }
            for (let k = 2; k < half.length; k++) out.indices.push(first, first + k - 1, first + k);
          }
        }
      }
    }
    return out;
  }

  /** An open road takes the height of an earlier road where they meet, and leaves it gently. */
  private joinEnds(road: Road, roads: Road[]): void {
    if (road.closed) return;
    const earlier = roads.slice(0, roads.indexOf(road)), ease = 30;
    for (const line of [road.line, [...road.line].reverse()]) {
      const other = earlier.map(r => ({ r, p: nearest(r, line[0][0], line[0][1]) })).find(o => o.p.away <= o.r.halfWidth);
      if (!other) continue;
      let gap = 0, left = 0;
      line.forEach((p, i) => {
        const on = nearest(other.r, p[0], p[1]);
        if (left === 0 && on.away <= other.r.halfWidth + this.cell * 1.45) { gap = on.y - p[2]; p[2] = on.y; return; }
        left += Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]);
        const k = clamp(1 - left / ease, 0, 1);
        p[2] += gap * k * k * (3 - 2 * k);
      });
    }
  }
}

/** The nearest point of a road's middle line: how far, and how high the road is there. */
export function nearest(r: Road, x: number, z: number): { away: number; y: number } {
  const n = r.line.length;
  let least = Infinity, y = 0; // squared, and no objects made on the way: this runs millions of times while loading
  for (let i = 0; i < (r.closed ? n : n - 1); i++) {
    const a = r.line[i], b = r.line[i + 1 === n ? 0 : i + 1], dx = b[0] - a[0], dz = b[1] - a[1], px = x - a[0], pz = z - a[1];
    let t = (px * dx + pz * dz) / (dx * dx + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ez = pz - dz * t, d = ex * ex + ez * ez;
    if (d < least) { least = d; y = a[2] + (b[2] - a[2]) * t; }
  }
  return { away: Math.sqrt(least), y };
}
