import RAPIER from '@dimforge/rapier3d-compat';
import { GATE_POST, type CourseDefinition, type SurfaceQuery } from './SurfaceQuery';
import { SIGN_POST_M, WALL_SINK_M, type WallSlice } from './Roadside';
import type { Plant } from './Scenery';
import { yawQuat, type Quat, type Vec3 } from '../utils/math';

// Membership in the high 16 bits, filter in the low 16.
const STATIC = 1, CAR = 2, PROP = 4, WALL = 8;
const groups = (member: number, filter: number): number => (member << 16) | filter;
const WHEEL_RAY = groups(CAR, STATIC), VIEW_RAY = groups(CAR, WALL);

export interface GroundHit { distance: number; normal: Vec3 }

interface Post { x: number; y: number; z: number; yaw: number; solid: number; tall: number }
/** All trunks and sign posts (six-sided) and rocks (low drums) as one shape: Rapier's step slows with every collider, even idle ones. */
function posts(all: Post[]): RAPIER.ColliderDesc {
  const sides = 6, points: number[] = [], indices: number[] = [];
  for (const p of all) {
    const first = points.length / 3, top = p.y + p.tall;
    for (let i = 0; i < sides; i++) {
      const a = p.yaw + i / sides * 2 * Math.PI, x = p.x + Math.cos(a) * p.solid, z = p.z + Math.sin(a) * p.solid;
      points.push(x, p.y - 0.5, z, x, top, z);
      const q = first + i * 2, n = first + (i + 1) % sides * 2;
      indices.push(q, q + 1, n, n, q + 1, n + 1);
      if (i > 1) indices.push(first + 1, q + 1, q - 1);
    }
  }
  return RAPIER.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(indices));
}

/** The posts of the route signs, as drawn by signFrames(). */
const signPosts = (surfaces: SurfaceQuery): Post[] => surfaces.signs.flatMap(s => [-1, 1].map(k => ({ x: s.x + Math.cos(s.heading) * k * SIGN_POST_M, y: s.y, z: s.z - Math.sin(s.heading) * k * SIGN_POST_M, yaw: 0, solid: 0.09, tall: 3 })));

/** Every retaining wall as one shape, its faces outward. */
function wallShape(walls: WallSlice[][]): RAPIER.ColliderDesc {
  const points: number[] = [], indices: number[] = [];
  for (const w of walls) {
    const first = points.length / 3, last = first + (w.length - 1) * 4;
    for (const p of w) points.push(p.x, p.foot, p.z, p.x, p.top, p.z, p.backX, p.top - WALL_SINK_M, p.backZ, p.backX, p.foot, p.backZ);
    for (let a = first; a < last; a += 4) for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; indices.push(a + 4 + k, a + k, a + n, a + 4 + k, a + n, a + 4 + n); }
    indices.push(first, first + 3, first + 2, first, first + 2, first + 1, last, last + 1, last + 2, last, last + 2, last + 3);
  }
  return RAPIER.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(indices), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES);
}

/** Owns the one Rapier world (GDD 6.2): ground, barriers, walls, cones and the car's chassis. */
export class PhysicsWorld {
  readonly world: RAPIER.World;
  readonly cones: RAPIER.RigidBody[] = [];
  /** Strongest contact force on the chassis in the last step, in newtons. */
  impactForce = 0;
  private readonly events = new RAPIER.EventQueue(true);
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly hit: GroundHit = { distance: 0, normal: { x: 0, y: 1, z: 0 } };

  /** Load the WASM module; call once before the constructor. */
  static init(): Promise<void> { return RAPIER.init(); }

  constructor(readonly stepS: number, gravity: number, private readonly course: CourseDefinition, surfaces: SurfaceQuery, plants: Plant[] = []) {
    this.world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
    this.world.timestep = stepS;
    const fixed = (x: number, y: number, z: number, hx: number, hy: number, hz: number, rotation: Quat = yawQuat(0), member = STATIC): void => {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z)
        .setRotation(rotation).setFriction(0.3).setCollisionGroups(groups(member, CAR | PROP)));
    };
    fixed(0, -1, 0, 1000, 1, 1000);
    const t = surfaces.terrain;
    if (t) { // stands on the slab, which it never dips under; Rapier wants the heights column by column
      const heights = new Float32Array(t.heights.length);
      for (let c = 0; c <= t.columns; c++) for (let r = 0; r <= t.rows; r++) heights[c * (t.rows + 1) + r] = t.heights[r * (t.columns + 1) + c];
      const width = t.columns * t.cell, depth = t.rows * t.cell;
      this.world.createCollider(RAPIER.ColliderDesc.heightfield(t.rows, t.columns, heights, { x: width, y: 1, z: depth }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES)
        .setTranslation(t.x0 + width / 2, 0, t.z0 + depth / 2).setFriction(0.3).setCollisionGroups(groups(STATIC, CAR | PROP)));
    }
    for (const b of surfaces.barrierPieces()) {
      const cy = Math.cos(b.yaw / 2), sy = Math.sin(b.yaw / 2), cp = Math.cos(b.pitch / 2), sp = Math.sin(b.pitch / 2);
      fixed(b.x, b.y + 0.45, b.z, 0.2, 0.45, b.length / 2, { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp });
    }
    for (const p of surfaces.gatePosts()) fixed(p.x, surfaces.height(p.x, p.z) + 2, p.z, GATE_POST.half, 3, GATE_POST.half, yawQuat(p.heading));
    const solid = [...plants.filter(p => p.solid > 0).map(p => ({ ...p, tall: p.kind === 'rock' ? p.size * 0.45 : 5 })), ...signPosts(surfaces)];
    if (solid.length > 0) this.world.createCollider(posts(solid).setFriction(0.3).setCollisionGroups(groups(STATIC, CAR | PROP)));
    if (surfaces.walls.length > 0) this.world.createCollider(wallShape(surfaces.walls).setFriction(0.3).setCollisionGroups(groups(STATIC | WALL, CAR | PROP)));
    for (const b of course.blocks ?? []) {
      const { low, high } = surfaces.footing(b), y0 = b.bottom === undefined ? low - 0.5 : high + b.bottom, y1 = high + (b.bottom ?? 0) + b.height;
      fixed(b.x, (y0 + y1) / 2, b.z, b.width / 2, (y1 - y0) / 2, b.depth / 2, undefined, STATIC | WALL);
    }
    const { min_x, max_x, min_z, max_z } = course.bounds;
    const cx = (min_x + max_x) / 2, cz = (min_z + max_z) / 2, w = (max_x - min_x) / 2, d = (max_z - min_z) / 2;
    const tall = 10; // far above the drawn fence, so no hill is a way over it
    fixed(min_x, tall, cz, 0.5, tall, d); fixed(max_x, tall, cz, 0.5, tall, d);
    fixed(cx, tall, min_z, w, tall, 0.5); fixed(cx, tall, max_z, w, tall, 0.5);
    for (const [x, z] of course.cones) {
      const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.3, z).setAngularDamping(1));
      this.world.createCollider(RAPIER.ColliderDesc.cylinder(0.3, 0.16).setMass(2).setFriction(0.8)
        .setCollisionGroups(groups(PROP, STATIC | CAR | PROP)), body);
      this.cones.push(body);
    }
  }

  /** The chassis: its origin is the center of mass, so forces and inertia need no offset. */
  createChassis(massKg: number, inertia: Vec3, halfExtents: Vec3, colliderY: number): RAPIER.RigidBody {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setAdditionalMassProperties(massKg, { x: 0, y: 0, z: 0 }, inertia, { x: 0, y: 0, z: 0, w: 1 })
      .setCanSleep(false).setCcdEnabled(true));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setTranslation(0, colliderY, 0).setDensity(0).setFriction(0.3).setRestitution(0.1)
      .setCollisionGroups(groups(CAR, STATIC | PROP))
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(1000), body);
    return body;
  }

  /** Nearest ground along a ray, or null. The returned object is reused by the next call. */
  castGround(origin: Vec3, dir: Vec3, maxDistance: number): GroundHit | null {
    this.ray.origin = origin;
    this.ray.dir = dir;
    const h = this.world.castRayAndGetNormal(this.ray, maxDistance, true, undefined, WHEEL_RAY);
    if (!h) return null;
    this.hit.distance = h.timeOfImpact;
    this.hit.normal.x = h.normal.x; this.hit.normal.y = h.normal.y; this.hit.normal.z = h.normal.z;
    return this.hit;
  }

  /** How far one can see from a point toward another before a building is in the way, as a share of the distance, 0 to 1. */
  clearView(from: Vec3, to: Vec3): number {
    this.ray.origin = from;
    this.ray.dir = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    return this.world.castRay(this.ray, 1, true, undefined, VIEW_RAY)?.timeOfImpact ?? 1;
  }

  step(): void {
    this.world.step(this.events);
    this.impactForce = 0;
    this.events.drainContactForceEvents(e => {
      this.impactForce = Math.max(this.impactForce, e.totalForceMagnitude());
    });
  }

  resetCones(): void {
    this.cones.forEach((c, i) => {
      const [x, z] = this.course.cones[i];
      c.setTranslation({ x, y: 0.3, z }, true);
      c.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      c.setLinvel({ x: 0, y: 0, z: 0 }, true);
      c.setAngvel({ x: 0, y: 0, z: 0 }, true);
    });
  }

  dispose(): void { this.events.free(); this.world.free(); }
}
