import { Vec3 as PcVec3, type Entity, type Quat } from 'playcanvas';
import type { Settings } from '../core/Settings';
import settings from '../data/app_settings.json';
import { DEG, clamp, lerp, ramp, type Vec3 } from '../utils/math';

const c = settings.camera;
/** What the camera asks of the world: the ground's height, and how far one sees from a point toward another, 0 to 1. */
export interface Sight { height(x: number, z: number): number; clearView(from: Vec3, to: Vec3): number }

/** The driving views (GDD 8.4): two that lean toward the direction of travel, so a drift shows the car's side, and two fixed to the car. */
export class ChaseCamera {
  private yaw = 0;
  private slope = 0;
  private jolt = 0;
  private near = 1;
  private clock = 0;
  private readonly at = new PcVec3();
  private readonly to = new PcVec3();

  constructor(private readonly entity: Entity, private readonly sight: Sight, private readonly own: Settings) {}

  /** Jumps behind the car, after a reset. */
  snap(heading: number, car: Vec3): void { this.yaw = heading; this.slope = this.rise(car, c.distance_m); this.near = 1; this.jolt = 0; this.entity.camera!.fov = this.own.fov; }

  /** Shakes the view after a knock of `force` newtons. */
  knock(force: number): void { this.jolt = Math.max(this.jolt, clamp(force / c.shake_full_n, 0, 1)); }

  /** How steeply the ground climbs along the view. */
  private rise(car: Vec3, distance: number): number {
    const dx = -Math.sin(this.yaw) * distance, dz = -Math.cos(this.yaw) * distance;
    return (this.sight.height(car.x + dx, car.z + dz) - this.sight.height(car.x - dx, car.z - dz)) / (2 * distance);
  }

  update(dt: number, car: Vec3, rotation: Quat, heading: number, driftAngle: number, speed: number): void {
    const { own, at, to } = this, fixed = own.camera === 'hood' ? c.hood : own.camera === 'bumper' ? c.bumper : null;
    this.clock += dt;
    this.jolt *= Math.exp(-c.shake_fade * dt);
    if (fixed) {
      rotation.transformVector(at.set(0, fixed.up_m, -fixed.ahead_m), at).add(car as PcVec3);
      this.entity.setPosition(at);
      this.entity.setRotation(rotation);
    } else {
      const close = own.camera === 'close' ? c.close : { distance: 1, height: 1 }, distance = c.distance_m * close.distance * own.camera_distance, height = c.height_m * close.height * own.camera_height, response = c.yaw_response * own.camera_speed;
      // Beyond a right angle the car is spinning or reversing; following its travel would swing the view around.
      const follow = c.velocity_blend * ramp(speed, 1, c.blend_speed_mps) * (1 - ramp(Math.abs(driftAngle) / DEG, 80, 120));
      const turn = heading - driftAngle * follow - this.yaw;
      this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-response * dt));
      const dx = -Math.sin(this.yaw), dz = -Math.cos(this.yaw);
      this.slope += (this.rise(car, distance) - this.slope) * (1 - Math.exp(-response * dt));
      const x = car.x - dx * distance, z = car.z - dz * distance;
      at.set(x, Math.max(car.y + height - this.slope * distance, this.sight.height(x, z) + c.min_clearance_m), z);
      to.set(car.x, car.y + c.look_height_m, car.z);
      const free = this.sight.clearView(to, at), room = free < 1 ? free * c.wall_gap : 1;
      this.near = room < this.near ? room : lerp(this.near, room, 1 - Math.exp(-4 * dt)); // in at once, out gently
      at.lerp(to, at, this.near);
      this.entity.setPosition(at);
      this.entity.lookAt(car.x + dx * c.look_ahead_m, car.y + c.look_height_m + this.slope * c.look_ahead_m, car.z + dz * c.look_ahead_m);
    }
    const shake = this.jolt * own.shake * c.shake_m;
    if (shake > 0.001) this.entity.translateLocal(Math.sin(this.clock * 61) * shake, Math.sin(this.clock * 47 + 1) * shake, 0);
    const fov = own.fov + Math.min(c.fov_gain_max_deg, speed * c.fov_speed_gain);
    this.entity.camera!.fov = lerp(this.entity.camera!.fov, fov, 1 - Math.exp(-3 * dt));
  }

  /** Swings slowly about the front of a car on show, which stands to the right of the menu. */
  showcase(dt: number, car: Vec3, heading: number): void {
    const s = c.showcase;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.clock += dt;
    const a = heading + Math.PI + (s.swing_deg * Math.sin(this.clock / s.period_s * 2 * Math.PI + 0.7)) * DEG, bx = Math.sin(a), bz = Math.cos(a);
    this.entity.setPosition(car.x + bx * s.distance_m, car.y + s.height_m - 0.46, car.z + bz * s.distance_m);
    this.entity.lookAt(car.x - bz * s.aside_m, car.y + 0.1, car.z + bx * s.aside_m);
    this.entity.camera!.fov = 50;
  }
}
