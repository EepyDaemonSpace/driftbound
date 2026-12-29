import data from '../data/scenery.json';
import { randomFrom } from '../utils/math';
import type { CourseDefinition, SurfaceQuery } from './SurfaceQuery';

export type PlantKind = keyof typeof data.kinds;
export const PLANT_KINDS = Object.keys(data.kinds) as PlantKind[];
/** Something standing on the ground. `size` is its height, m (a rock's is its width); `solid` is the radius that stops a car, 0 for none. */
export interface Plant { kind: PlantKind; x: number; y: number; z: number; yaw: number; size: number; solid: number }

/** Scatters the course's groves over the ground, the same way every time, clear of roads, pads, buildings and barriers. */
export function plantGroves(course: CourseDefinition, surfaces: SurfaceQuery): Plant[] {
  const out: Plant[] = [], random = randomFrom(29), tight = tightCorners(surfaces), rails = surfaces.barrierPieces(), gates = surfaces.gatePosts(), { bounds: b } = course;
  for (const grove of course.groves ?? []) for (const kind of PLANT_KINDS) {
    const k = data.kinds[kind];
    for (let i = 0; i < (grove[kind] ?? 0); i++) {
      const turn = random() * 2 * Math.PI, far = Math.sqrt(random()) * grove.radius, share = random(), yaw = random() * 2 * Math.PI;
      const x = grove.x + Math.cos(turn) * far, z = grove.z + Math.sin(turn) * far, size = k.size[0] + (k.size[1] - k.size[0]) * share ** 1.5, [, up] = surfaces.normal(x, z);
      const near = (o: { x: number; z: number }, gap: number): boolean => Math.hypot(o.x - x, o.z - z) < gap;
      if (x < b.min_x + 4 || x > b.max_x - 4 || z < b.min_z + 4 || z > b.max_z - 4) continue;
      if (Math.sqrt(1 - up * up) / up > k.max_slope || surfaces.roadGap(x, z) < k.road_gap_m) continue;
      if (course.pads.some(p => Math.abs(x - p.x) < p.width / 2 + k.road_gap_m && Math.abs(z - p.z) < p.depth / 2 + k.road_gap_m)) continue;
      if ((course.blocks ?? []).some(o => Math.abs(x - o.x) < o.width / 2 + 4 && Math.abs(z - o.z) < o.depth / 2 + 4) || (k.tall && (course.buildings ?? []).some(o => near(o, Math.max(o.width, o.depth) / 2 + data.landmark_clearing_m))) || rails.some(r => near(r, 4)) || gates.some(g => near(g, data.gate_clearing_m)) || surfaces.signs.some(g => near(g, data.gate_clearing_m)) || surfaces.nearWall(x, z, 0.5)) continue;
      if (k.tall && tight.some(c => near(c, c.radius))) continue; // the driver looks across the inside of a hairpin
      if (k.tall && hidesLandmark(course, x, z)) continue;
      const solid = k.trunk_radius * size;
      if (solid > 0 && out.some(o => o.solid > 0 && near(o, 2.6 + solid))) continue; // a car always fits between two trunks
      out.push({ kind, x, y: surfaces.height(x, z), z, yaw, size, solid });
    }
  }
  return out;
}

/** True where a tree would stand between a landmark and a place it should be seen from. */
export function hidesLandmark(course: CourseDefinition, x: number, z: number): boolean {
  return (course.buildings ?? []).some(b => (b.seen_from ?? []).some(([fx, fz]) => {
    const dx = b.x - fx, dz = b.z - fz, t = Math.min(1, Math.max(0, ((x - fx) * dx + (z - fz) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - fx - dx * t, z - fz - dz * t) < data.sight_line_m;
  }));
}

/** Tufts of grass beside every road: x, y, z, turn, size and how the ground climbs along x and z, seven numbers for each. */
export function roadsideGrass(course: CourseDefinition, surfaces: SurfaceQuery): Float32Array {
  const g = data.grass, out: number[] = [], random = randomFrom(83), { bounds: b } = course, cell = 0.5, wide = Math.ceil((b.max_x - b.min_x) / cell);
  // Which half-meter squares are paved. Asking every road about every tuft would take seconds.
  const paved = new Uint8Array(wide * Math.ceil((b.max_z - b.min_z) / cell));
  for (const r of surfaces.roads) for (const [x, z] of r.line) {
    const reach = r.halfWidth + g.nearest_m;
    for (let j = Math.floor((z - reach - b.min_z) / cell); j <= (z + reach - b.min_z) / cell; j++) for (let i = Math.floor((x - reach - b.min_x) / cell); i <= (x + reach - b.min_x) / cell; i++)
      if (Math.hypot(b.min_x + (i + 0.5) * cell - x, b.min_z + (j + 0.5) * cell - z) < reach) paved[j * wide + i] = 1;
  }
  for (const r of surfaces.roads) for (let i = 1; i < r.line.length; i++) {
    const a = r.line[i - 1], p = r.line[i], dx = p[0] - a[0], dz = p[1] - a[1], len = Math.hypot(dx, dz);
    for (const s of [-1, 1]) for (let left = len * g.per_m; left > random(); left--) {
      const t = random(), off = s * (r.halfWidth + g.nearest_m + (g.farthest_m - g.nearest_m) * random() ** 1.5), x = a[0] + dx * t - dz / len * off, z = a[1] + dz * t + dx / len * off;
      const share = random(), turn = random() * 2 * Math.PI;
      if (paved[Math.floor((z - b.min_z) / cell) * wide + Math.floor((x - b.min_x) / cell)] !== 0 || course.pads.some(q => Math.abs(x - q.x) < q.width / 2 + 0.4 && Math.abs(z - q.z) < q.depth / 2 + 0.4)) continue;
      const [nx, ny, nz] = surfaces.normal(x, z);
      if (Math.hypot(nx, nz) / ny > g.max_slope || surfaces.nearWall(x, z, 0)) continue;
      out.push(x, surfaces.height(x, z), z, turn, g.size[0] + (g.size[1] - g.size[0]) * share * share, -nx / ny, -nz / ny);
    }
  }
  return new Float32Array(out);
}

/** Marker posts along both edges of every road, facing along it. */
export function roadPosts(course: CourseDefinition, surfaces: SurfaceQuery): { x: number; y: number; z: number; yaw: number }[] {
  const out: { x: number; y: number; z: number; yaw: number }[] = [], rails = surfaces.barrierPieces(), gates = surfaces.gatePosts();
  for (const r of surfaces.roads) {
    let left = data.post_spacing_m / 2;
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1], p = r.line[i], len = Math.hypot(p[0] - a[0], p[1] - a[1]);
      if ((left -= len) > 0) continue;
      left += data.post_spacing_m;
      const nx = -(p[1] - a[1]) / len, nz = (p[0] - a[0]) / len, off = r.halfWidth + data.post_gap_m;
      for (const s of [-1, 1]) {
        const x = p[0] + nx * off * s, z = p[1] + nz * off * s;
        if (surfaces.roadGap(x, z) < data.post_gap_m * 0.8 || course.pads.some(q => Math.abs(x - q.x) < q.width / 2 + 1 && Math.abs(z - q.z) < q.depth / 2 + 1) || rails.some(q => Math.hypot(q.x - x, q.z - z) < 3) || [...gates, ...surfaces.signs].some(q => Math.hypot(q.x - x, q.z - z) < 3)) continue;
        out.push({ x, y: surfaces.height(x, z), z, yaw: Math.atan2(nz, -nx) });
      }
    }
  }
  return out;
}

/** The turning circle at every tight point of the roads. */
export function tightCorners(surfaces: SurfaceQuery): { x: number; z: number; radius: number }[] {
  return surfaces.roads.flatMap(({ line: l, closed }) => l.flatMap((p, i) => {
    const step = 12, n = l.length;
    if (i % 4 || (!closed && (i < step || i >= n - step))) return [];
    const a = l[(i + n - step) % n], b = l[(i + step) % n], d = 2 * (a[0] * (p[1] - b[1]) + p[0] * (b[1] - a[1]) + b[0] * (a[1] - p[1]));
    const sq = (q: number[]): number => q[0] * q[0] + q[1] * q[1];
    const x = (sq(a) * (p[1] - b[1]) + sq(p) * (b[1] - a[1]) + sq(b) * (a[1] - p[1])) / d, z = (sq(a) * (b[0] - p[0]) + sq(p) * (a[0] - b[0]) + sq(b) * (p[0] - a[0])) / d;
    const radius = Math.hypot(x - p[0], z - p[1]);
    return radius < data.tight_corner_radius_m ? [{ x, z, radius }] : [];
  }));
}
