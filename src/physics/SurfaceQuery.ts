import surfaceData from '../data/surface_types.json';
import { DEG } from '../utils/math';
import { retainingWalls, roadSigns, type RoadSign, type WallSlice } from './Roadside';
import { Terrain, nearest } from './Terrain';

/** One ground type (GDD 6.11). `slip_scale` widens the slip at peak grip on loose ground. */
export interface Surface {
  friction: number;
  slip_scale: number;
  rolling_resistance: number;
  score_factor: number;
  color: string; /** Drawing only: how rough it looks, how deep its bumps are and how broad. */ roughness: number; bump: number; bump_blur: number;
}
export type SurfaceId = keyof typeof surfaceData;
export const SURFACES: Record<SurfaceId, Surface> = surfaceData;

export interface CourseDefinition {
  base_surface: string;
  spawn: { x: number; z: number; heading_deg: number };
  bounds: { min_x: number; max_x: number; min_z: number; max_z: number };
  pads: { x: number; z: number; width: number; depth: number; surface: string; /** Of the ground there; 0 if not given. */ height?: number }[];
  /** Round areas to scatter plants in, and how many of each kind to try. */
  groves?: { x: number; z: number; radius: number; cedar?: number; broadleaf?: number; bush?: number; rock?: number }[];
  /** Hills, on a grid of `cell_m`. Without it the ground is flat at 0. */
  terrain?: { cell_m: number; hills: { x: number; z: number; radius: number; height: number }[] };
  /** Points are x, z and, on a course with terrain, height. An open road (`closed` false) ends inside a pad or another road. */
  roads: { name: string; surface: string; width: number; closed: boolean; center_line: boolean; points: number[][] }[];
  barriers: { x: number; z: number; length: number; heading_deg: number }[];
  cones: number[][];
  /** Solid boxes, not drawn: what stops a car at a building. `bottom` lifts one off the ground. */
  blocks?: { name: string; x: number; z: number; width: number; depth: number; height: number; bottom?: number }[];
  /** Drawn buildings; `kind` is one of BUILDINGS in src/rendering/buildingShapes.ts. */
  buildings?: { kind: string; x: number; z: number; width: number; depth: number; /** Its front looks toward +z instead of -z. */ turned?: boolean; /** Places on the roads it must not be hidden from by trees. */ seen_from?: number[][] }[];
  /**
   * Challenges (GDD 7.6, 7.7). Most run along a stretch of a road, in the order of its points; `hold` is a round area.
   * `tiers` are what each medal needs. `clips` are meters from the start and the side of the road, 1 right or -1 left.
   */
  challenges?: { name: string; kind: string; road?: string; from?: number[]; to?: number[]; run_up_m: number; x?: number; z?: number; radius?: number; clips?: number[][]; tiers: { bronze: number; silver: number; gold: number; elite: number } }[];
  /** Places to discover; those with `start` can be started from once found (GDD 12.2). */
  landmarks?: { id: string; name: string; x: number; z: number; radius: number; start?: { x: number; z: number; heading_deg: number } }[];
  /**
   * Route signs: the road one stands on, the junction ahead, and whether its readers drive along the road's points (1) or back (-1).
   * `to` pairs a landmark's id with the road to take there, with "-" before it to go back along that road's points.
   */
  signs?: { road: string; at: number[]; dir: number; to: string[][] }[];
  /** Painted circles: x, z, radius. */
  rings?: number[][];
  /** Places besides the spawn and the roads where the car may be put back. */
  respawns?: { x: number; z: number; heading_deg: number }[];
}

/** Samples a Catmull-Rom curve (x, z, height) through `points`, joined end to start when `closed`. */
export function sampleRoad(points: number[][], closed: boolean, perSegment = 36): RoadPoint[] {
  const out: RoadPoint[] = [], n = points.length;
  const cr = (a: number, b: number, c: number, d: number, t: number): number =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const at = (i: number): number[] => points[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let k = 0; k < perSegment; k++) {
      const t = k / perSegment;
      out.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t), cr(p0[2] ?? 0, p1[2] ?? 0, p2[2] ?? 0, p3[2] ?? 0, t)]);
    }
  }
  if (!closed) out.push([points[n - 1][0], points[n - 1][1], points[n - 1][2] ?? 0]);
  return out;
}

/** x, z, height. */
export type RoadPoint = [number, number, number];

/** A road ready to be asked about and drawn. */
export interface Road { surface: SurfaceId; halfWidth: number; closed: boolean; centerLine: boolean; line: RoadPoint[] }

/** A place on a road and the way the road runs there, in radians. */
export interface Gate { x: number; z: number; heading: number }
/** A challenge's stretch of road: its middle line, the meters covered at each point, both gates and where a new try begins. */
export interface ZoneRoute { line: RoadPoint[]; at: number[]; length: number; halfWidth: number; start: Gate; finish: Gate; runUp: Gate; /** Middles of the clipping points. */ clips: { x: number; z: number }[] }
/** How far a clipping point lies inside the road's edge, m. */
const CLIP_INSET = 1.5;
/** From the road's edge to the middle of a gate post, and half the post's thickness, m. */
export const GATE_POST = { gap: 1.4, half: 0.2 };

const inPad = (p: CourseDefinition['pads'][number], x: number, z: number): boolean => Math.abs(x - p.x) <= p.width / 2 && Math.abs(z - p.z) <= p.depth / 2;

function onRoad(r: Road, x: number, z: number): boolean {
  const limit = r.halfWidth * r.halfWidth, n = r.line.length;
  for (let i = 0; i < (r.closed ? n : n - 1); i++) {
    const a = r.line[i], b = r.line[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const ex = x - a[0] - dx * t, ez = z - a[1] - dz * t;
    if (ex * ex + ez * ez <= limit) return true;
  }
  return false;
}

/** Answers "what ground is at x, z" from the course data. Later pads lie on top of earlier ones. */
export class SurfaceQuery {
  readonly roads: Road[];
  /** The hills, or null on a flat course. */
  readonly terrain: Terrain | null;
  /** Where each of the course's challenges runs, in the same order. */
  readonly routes: ZoneRoute[];
  readonly signs: RoadSign[];
  /** Retaining walls along steep banks. */
  readonly walls: WallSlice[][];

  constructor(private readonly course: CourseDefinition) {
    const used = [course.base_surface, ...course.pads.map(p => p.surface), ...course.roads.map(r => r.surface)];
    for (const id of used) if (!(id in SURFACES)) throw new Error(`Unknown surface "${id}" in the course data`);
    this.roads = course.roads.map(r => ({
      surface: r.surface as SurfaceId, halfWidth: r.width / 2, closed: r.closed, centerLine: r.center_line, line: sampleRoad(r.points, r.closed),
    }));
    this.terrain = course.terrain ? new Terrain(course, this.roads) : null;
    this.routes = (course.challenges ?? []).map(c => this.route(c));
    this.signs = roadSigns(course, this);
    this.walls = retainingWalls(course, this);
  }

  private route(d: NonNullable<CourseDefinition['challenges']>[number]): ZoneRoute {
    if (d.x !== undefined && d.z !== undefined) {
      const here = { x: d.x, z: d.z, heading: 0 };
      return { line: [], at: [0], length: 0, halfWidth: d.radius ?? 0, start: here, finish: here, runUp: { ...here, z: d.z + (d.radius ?? 0) / 2 }, clips: [] };
    }
    const road = this.roads[this.course.roads.findIndex(r => r.name === d.road)];
    if (!road) throw new Error(`Drift zone "${d.name}" is on an unknown road "${d.road}"`);
    const all = road.line, n = all.length, near = ([x, z]: number[]): number => all.reduce((m, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(all[m][0] - x, all[m][1] - z) ? i : m), 0);
    const step = (i: number, by: number): number => (road.closed ? (i + by + n) % n : Math.min(n - 1, Math.max(0, i + by)));
    const gate = (i: number): Gate => { const a = all[step(i, -1)], b = all[step(i, 1)]; return { x: all[i][0], z: all[i][1], heading: Math.atan2(a[0] - b[0], a[1] - b[1]) }; };
    const from = near(d.from!), to = near(d.to!), line = [all[from]], at = [0];
    for (let i = from; i !== to;) {
      const next = step(i, 1);
      if (next === i) throw new Error(`Drift zone "${d.name}" ends before it starts`);
      line.push(all[next]);
      at.push(at[at.length - 1] + Math.hypot(all[next][0] - all[i][0], all[next][1] - all[i][1]));
      i = next;
    }
    let back = from;
    for (let left = d.run_up_m; left > 0 && step(back, -1) !== back;) { const p = step(back, -1); left -= Math.hypot(all[p][0] - all[back][0], all[p][1] - all[back][1]); back = p; }
    const clips = (d.clips ?? []).map(([meters, side]) => {
      const i = Math.min(at.length - 2, at.findIndex(a => a >= meters)), p = line[i], q = line[i + 1], len = Math.hypot(q[0] - p[0], q[1] - p[1]), off = side * (road.halfWidth - CLIP_INSET);
      return { x: p[0] - (q[1] - p[1]) / len * off, z: p[1] + (q[0] - p[0]) / len * off };
    });
    return { line, at, clips, length: at[at.length - 1], halfWidth: road.halfWidth, start: gate(from), finish: gate(to), runUp: { x: all[back][0], z: all[back][1], heading: Math.atan2(all[back][0] - all[from][0], all[back][1] - all[from][1]) } }; // facing the gate
  }

  /** The posts that carry the gates, four for each challenge on a road. */
  gatePosts(): Gate[] {
    return this.routes.filter(z => z.length > 0).flatMap(z => [z.start, z.finish].flatMap(g => [-1, 1].map(s => ({ x: g.x + Math.cos(g.heading) * s * (z.halfWidth + GATE_POST.gap), z: g.z - Math.sin(g.heading) * s * (z.halfWidth + GATE_POST.gap), heading: g.heading }))));
  }

  /** Height of the ground, m. */
  height(x: number, z: number): number { return this.terrain?.at(x, z) ?? 0; }

  /** The way the ground faces. */
  normal(x: number, z: number): [number, number, number] { return this.terrain?.normal(x, z) ?? [0, 1, 0]; }

  /** The course's barriers in short pieces that follow the ground. Angles in radians. */
  barrierPieces(): { x: number; y: number; z: number; length: number; yaw: number; pitch: number }[] {
    return this.course.barriers.flatMap(b => {
      const n = this.terrain ? Math.ceil(b.length / 4) : 1, length = b.length / n, yaw = b.heading_deg * DEG, sx = Math.sin(yaw) * length, sz = Math.cos(yaw) * length;
      return Array.from({ length: n }, (_, i) => {
        const k = i - (n - 1) / 2, x = b.x + sx * k, z = b.z + sz * k, from = this.height(x - sx / 2, z - sz / 2), to = this.height(x + sx / 2, z + sz / 2);
        return { x, y: (from + to) / 2, z, length: Math.hypot(length, to - from), yaw, pitch: -Math.atan2(to - from, length) };
      });
    });
  }

  /** The lowest and highest ground under a building. It stands on the highest; its footing reaches the lowest. */
  footing(b: { x: number; z: number; width: number; depth: number }): { low: number; high: number } {
    const at = [-1, 0, 1].flatMap(i => [-1, 0, 1].map(k => this.height(b.x + i * b.width / 2, b.z + k * b.depth / 2)));
    return { low: Math.min(...at), high: Math.max(...at) };
  }

  at(x: number, z: number): SurfaceId {
    for (let i = this.course.pads.length - 1; i >= 0; i--) {
      const p = this.course.pads[i];
      if (inPad(p, x, z)) return p.surface as SurfaceId;
    }
    return this.roads.find(r => onRoad(r, x, z))?.surface ?? this.course.base_surface as SurfaceId;
  }

  /** True where a road other than `except` runs. */
  onAnyRoad(x: number, z: number, except?: Road): boolean { return this.roads.some(r => r !== except && onRoad(r, x, z)); }

  /** Meters from the nearest road's edge; negative on a road. */
  roadGap(x: number, z: number): number { return Math.min(Infinity, ...this.roads.map(r => nearest(r, x, z).away - r.halfWidth)); }

  /** True within `gap` meters of a retaining wall. */
  nearWall(x: number, z: number, gap: number): boolean {
    this.wallSpots ??= this.walls.map(w => { // the box first: this is asked for every tuft of grass
      const spots = w.map(p => ({ x: (p.x + p.backX) / 2, z: (p.z + p.backZ) / 2, r: Math.hypot(p.backX - p.x, p.backZ - p.z) / 2 })), most = (f: (p: typeof spots[0]) => number): number => Math.max(...spots.map(f));
      return { spots, x0: -most(p => p.r - p.x), x1: most(p => p.x + p.r), z0: -most(p => p.r - p.z), z1: most(p => p.z + p.r) };
    });
    return this.wallSpots.some(w => x > w.x0 - gap && x < w.x1 + gap && z > w.z0 - gap && z < w.z1 + gap && w.spots.some(p => Math.hypot(p.x - x, p.z - z) < p.r + gap));
  }
  private wallSpots?: { spots: { x: number; z: number; r: number }[]; x0: number; x1: number; z0: number; z1: number }[];

  onAnyPad(x: number, z: number): boolean { return this.course.pads.some(p => inPad(p, x, z)); }

  /**
   * The nearest place to put the car back: the middle of a road, or one of the course's own places. `heading` is in radians;
   * on a road it follows the direction nearest to `facing`.
   */
  nearestRespawn(x: number, z: number, facing: number): { x: number; z: number; heading: number } {
    const { spawn, respawns = [] } = this.course, away = (p: { x: number; z: number }): number => Math.hypot(p.x - x, p.z - z);
    const places = [spawn, ...respawns].map(p => ({ x: p.x, z: p.z, heading: p.heading_deg * DEG }));
    for (const r of this.roads) r.line.forEach(([px, pz], i) => {
      const next = r.line[r.closed ? (i + 1) % r.line.length : i + 1];
      if (!next) return;
      const along = Math.atan2(px - next[0], pz - next[1]);
      places.push({ x: px, z: pz, heading: Math.cos(along - facing) >= 0 ? along : along + Math.PI });
    });
    return places.reduce((best, p) => (away(p) < away(best) ? p : best));
  }
}
