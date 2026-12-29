import data from '../data/scenery.json';
import { nearest } from './Terrain';
import type { CourseDefinition, Road, SurfaceQuery } from './SurfaceQuery';

/** From the middle of a sign to each of its posts, m. */
export const SIGN_POST_M = 1.2;
/** How far the earth behind a wall sinks toward its back edge, into the hill, m. */
export const WALL_SINK_M = 0.4;
export type Arrow = 'ahead' | 'left' | 'right';
/** A route sign (GDD 4.3) before a junction. `heading` is the way its readers drive, radians. */
export interface RoadSign { x: number; y: number; z: number; heading: number; rows: { name: string; arrow: Arrow }[] }
/** One upright slice through a wall: its face, its back in the hill, and how low and high it reaches. */
export interface WallSlice { x: number; z: number; backX: number; backZ: number; foot: number; top: number }

/** `meters` along a road's line from point `i`, the way `dir` runs; where the line ends, if that comes first. */
function walk({ line: l, closed }: Road, i: number, dir: number, meters: number): { x: number; z: number; far: number } {
  let far = 0;
  while (far < meters) {
    const next = closed ? (i + dir + l.length) % l.length : i + dir;
    if (!l[next]) break;
    far += Math.hypot(l[next][0] - l[i][0], l[next][1] - l[i][1]);
    i = next;
  }
  return { x: l[i][0], z: l[i][1], far };
}

/** Places the course's route signs and works out their arrows from the roads themselves. */
export function roadSigns(course: CourseDefinition, surfaces: SurfaceQuery): RoadSign[] {
  const s = data.signs, rails = surfaces.barrierPieces(), gates = surfaces.gatePosts();
  const road = (name: string): Road => {
    const found = surfaces.roads[course.roads.findIndex(r => r.name === name)];
    if (!found) throw new Error(`A route sign names an unknown road "${name}"`);
    return found;
  };
  return (course.signs ?? []).map(({ road: name, at, dir, to }) => {
    const own = road(name), index = ({ line }: Road): number => line.reduce((m, p, i) => (Math.hypot(p[0] - at[0], p[1] - at[1]) < Math.hypot(line[m][0] - at[0], line[m][1] - at[1]) ? i : m), 0);
    const here = index(own), [jx, jz] = own.line[here], before = walk(own, here, -dir, s.look_m), inX = jx - before.x, inZ = jz - before.z;
    const rows = to.map(([place, way]) => {
      const reverse = way.startsWith('-'), r = road(way.replace('-', '')), by = reverse ? -1 : 1, mark = course.landmarks?.find(l => l.id === place), out = walk(r, index(r), by, s.look_m);
      if (!mark) throw new Error(`A route sign names an unknown landmark "${place}"`);
      if (out.far < s.look_m / 2) throw new Error(`A route sign on "${name}" points along "${way}", which ends there`);
      const ox = out.x - jx, oz = out.z - jz, turn = Math.atan2(oz * inX - ox * inZ, ox * inX + oz * inZ); // above 0 is right
      const arrow: Arrow = (r === own && by === dir) || Math.abs(turn) < 0.6 ? 'ahead' : turn > 0 ? 'right' : 'left';
      return { name: mark.name, arrow };
    });
    for (const back of s.back_m) for (const side of [-1, 1]) { // on the left if it can be, where these roads are driven
      const p = walk(own, here, -dir, back), q = walk(own, here, -dir, back - 4), len = Math.hypot(q.x - p.x, q.z - p.z) || 1, dx = (q.x - p.x) / len, dz = (q.z - p.z) / len;
      const x = p.x - dz * side * (own.halfWidth + s.gap_m), z = p.z + dx * side * (own.halfWidth + s.gap_m), near = (o: { x: number; z: number }, gap: number): boolean => Math.hypot(o.x - x, o.z - z) < gap;
      if (p.far < back || surfaces.roadGap(x, z) < s.gap_m - 0.2 || rails.some(o => near(o, 4)) || gates.some(o => near(o, 4))) continue;
      if (course.pads.some(o => Math.abs(x - o.x) < o.width / 2 + 2 && Math.abs(z - o.z) < o.depth / 2 + 2)) continue;
      return { x, y: surfaces.height(x, z), z, heading: Math.atan2(-dx, -dz), rows };
    }
    throw new Error(`No room for the route sign on "${name}" at ${at.join(', ')}`);
  });
}

/** Walls where a bank climbs steeply beside a road. Seen from the road, each runs from right to left. */
export function retainingWalls(course: CourseDefinition, surfaces: SurfaceQuery): WallSlice[][] {
  const w = data.walls, out: WallSlice[][] = [], keepOff = [...surfaces.barrierPieces(), ...surfaces.gatePosts(), ...surfaces.signs];
  if (!surfaces.terrain) return out;
  for (const road of surfaces.roads) for (const side of [-1, 1]) {
    let run: WallSlice[] = [], left = 0;
    const finish = (): void => {
      if (run.length * w.step_m >= w.shortest_m) {
        const tops = run.map(p => p.top);
        run.forEach((p, i) => { // even out the top, and step down to the ground at both ends
          const some = tops.slice(Math.max(0, i - 5), i + 6), end = Math.min(i, run.length - 1 - i);
          p.top = Math.min(some.reduce((a, b) => a + b) / some.length, surfaces.height(p.backX, p.backZ) + 0.3, surfaces.height(p.x, p.z) + w.end_m + end * 0.5);
        });
        out.push(side > 0 ? run : run.reverse());
      }
      run = [];
    };
    road.line.forEach((p, i) => {
      const a = road.line[i - 1];
      if (!a) return;
      const len = Math.hypot(p[0] - a[0], p[1] - a[1]), nx = -(p[1] - a[1]) / len * side, nz = (p[0] - a[0]) / len * side, front = road.halfWidth + w.gap_m, back = front + w.depth_m;
      if ((left -= len) > 0) return;
      left += w.step_m;
      const x = p[0] + nx * front, z = p[1] + nz * front, backX = p[0] + nx * back, backZ = p[1] + nz * back, ground = surfaces.height(x, z), behind = surfaces.height(backX, backZ);
      const clear = (qx: number, qz: number, gap: number): boolean => surfaces.roads.every(r => nearest(r, qx, qz).away - r.halfWidth > gap - 0.15) && !course.pads.some(o => Math.abs(qx - o.x) < o.width / 2 + 1 && Math.abs(qz - o.z) < o.depth / 2 + 1);
      if (behind - ground < w.least_rise_m || !clear(x, z, w.gap_m) || !clear(backX, backZ, w.gap_m) || keepOff.some(o => Math.hypot(o.x - x, o.z - z) < 2.5)) { finish(); return; }
      run.push({ x, z, backX, backZ, foot: ground - 0.6, top: Math.min(behind, ground + w.tallest_m) });
    });
    finish();
  }
  return out;
}
