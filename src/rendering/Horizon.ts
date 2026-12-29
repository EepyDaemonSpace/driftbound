import { BoundingBox, type Vec3 } from 'playcanvas';

type Height = (x: number, z: number) => number;
interface Point { x: number; y: number; z: number }
/** Something as wide as `box`, and whether hills stand in front of all of it. */
export interface Spot { readonly box: BoundingBox; hidden: boolean }

/** Each spot is looked at again every this many frames; after a jump they all are at once. */
const TURNS = 8, JUMP_M = 8;
const STEP_M = 6, APART_M = 10;
/** Ground must rise this far above the line of sight, so what is wrongly taken as hidden is never more than a sliver. */
const MARGIN_M = 1.5;

/** Occlusion culling: finds what the hills hide from the camera. */
export class Horizon {
  private readonly spots: Spot[] = [];
  private turn = 0;
  private last: Point = { x: Infinity, y: 0, z: 0 };

  /** Nothing within `near_m` is ever hidden, because its shadow may still be seen. */
  constructor(private readonly height: Height | null, private readonly near_m: number) {}

  /** Keeps `hidden` up to date from now on. */
  watch(box: BoundingBox): Spot {
    const spot = { box, hidden: false };
    this.spots.push(spot);
    return spot;
  }

  /** Call once per frame, before anything reads `hidden`. What `inView` turns down counts as not hidden, and costs no work. */
  update(eye: Vec3, inView: (box: BoundingBox) => boolean = () => true): void {
    if (!this.height) return;
    const all = Math.hypot(eye.x - this.last.x, eye.y - this.last.y, eye.z - this.last.z) > JUMP_M;
    this.last = { x: eye.x, y: eye.y, z: eye.z };
    this.spots.forEach((s, i) => {
      if (!inView(s.box)) s.hidden = false;
      else if (all || i % TURNS === this.turn) s.hidden = hides(this.height!, eye, s.box, this.near_m);
    });
    this.turn = (this.turn + 1) % TURNS;
  }
}

/** True when the ground blocks every line from the eye to the box. */
export function hides(height: Height, eye: Point, { center: c, halfExtents: h }: { center: Point; halfExtents: Point }, near_m = 0): boolean {
  const gapX = Math.abs(eye.x - c.x) - h.x, gapZ = Math.abs(eye.z - c.z) - h.z, gap = Math.hypot(Math.max(0, gapX), Math.max(0, gapZ));
  if (gap <= Math.max(near_m, 1)) return false;
  const middle = Math.atan2(c.z - eye.z, c.x - eye.x), rise = c.y + h.y - eye.y;
  let from = 0, to = 0;
  for (const i of [-1, 1]) for (const k of [-1, 1]) {
    const a = Math.atan2(c.z + k * h.z - eye.z, c.x + i * h.x - eye.x) - middle, turn = Math.atan2(Math.sin(a), Math.cos(a));
    from = Math.min(from, turn); to = Math.max(to, turn);
  }
  const lines = Math.max(3, Math.ceil((to - from) * gap / APART_M) + 1);
  for (let n = 0; n < lines; n++) {
    const a = middle + from + (to - from) * n / (lines - 1), dx = Math.cos(a), dz = Math.sin(a);
    // Where this line enters and leaves the box, seen from above.
    const [x0, x1] = cross(c.x - eye.x, h.x, dx), [z0, z1] = cross(c.z - eye.z, h.z, dz);
    const enter = Math.max(gap, x0, z0), top = rise / (rise > 0 ? enter : Math.max(enter, Math.min(x1, z1)));
    let blocked = false;
    for (let d = STEP_M; d < enter && !blocked; d += STEP_M) blocked = (height(eye.x + dx * d, eye.z + dz * d) - MARGIN_M - eye.y) / d > top;
    if (!blocked) return false;
  }
  return true;
}

function cross(middle: number, half: number, along: number): [number, number] {
  if (Math.abs(along) < 1e-9) return [-Infinity, Infinity];
  const a = (middle - half) / along, b = (middle + half) / along;
  return a < b ? [a, b] : [b, a];
}
