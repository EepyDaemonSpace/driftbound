import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { SURFACES, type SurfaceId, type SurfaceQuery } from '../physics/SurfaceQuery';
import { DEG, clamp, dot, projectOnPlane, rotate, set, vec3, standQuat, type Quat, type Vec3 } from '../utils/math';
import { Drivetrain } from './Drivetrain';
import { Steering } from './Steering';
import { suspensionLoad } from './Suspension';
import { TireModel, type TireResult } from './TireModel';
import { Transmission, type DriverInput } from './Transmission';
import type { VehicleDefinition } from './VehicleConfig';

/** Brake assist lets go past this share of the slip at peak grip. */
const ABS_SLIP = 1.5;

/** One wheel's state. Forward and left are the wheel's own axes on the ground. */
export interface Wheel {
  readonly front: boolean;
  /** Hardpoint in the chassis, +X right and +Z rearward. */
  readonly mount: Vec3;
  /** Lever arms from the center of mass: forward and left. */
  readonly armX: number;
  readonly armY: number;
  grounded: boolean;
  surface: SurfaceId;
  compression: number;
  load: number;
  /** rad/s, positive rolling forward. */
  spin: number;
  spinAngle: number;
  steer: number;
  slip: number;
  slipRatio: number;
  slipAngle: number;
  /** Mean tire forces over the last step, N, in the wheel's axes. */
  forceLong: number;
  forceLat: number;
  readonly contact: Vec3;
  readonly normal: Vec3;
  readonly forward: Vec3;
  readonly left: Vec3;
}

/**
 * The raycast-wheel car (GDD 6). Rapier owns the chassis; this class turns wheel contacts and driver
 * input into impulses once per fixed step. Tires and drivetrain are too stiff for 60 Hz, so they run in
 * substeps against a predicted planar motion of the chassis, and Rapier gets the average force.
 */
export class Vehicle {
  readonly body: RAPIER.RigidBody;
  readonly wheels: Wheel[];
  /** The car's data with the setup on it; tune() replaces it and the four parts below. */
  def!: VehicleDefinition;
  steering!: Steering;
  transmission!: Transmission;
  drivetrain!: Drivetrain;
  /** Brake assist: eases the brake of a wheel that is about to lock. */
  abs = false;
  readonly position = vec3();
  readonly rotation: Quat = { x: 0, y: 0, z: 0, w: 1 };
  readonly velocity = vec3();
  readonly forward = vec3(0, 0, -1);
  readonly up = vec3(0, 1, 0);
  /** Ground speed, m/s. */
  speed = 0;
  forwardSpeed = 0;
  yawRate = 0;
  /** Angle from travel direction to the nose, radians, positive when the nose points left (GDD 7.2). */
  driftAngle = 0;
  /** Suspension length with no load, from the static ride height. */
  freeLength = { front: 0, rear: 0 };

  private tire!: TireModel;
  private readonly right = vec3();
  private readonly down = vec3();
  private readonly tmp = vec3();
  private readonly angular = vec3();
  private readonly result: TireResult = { longStiffness: 0, lateral: 0, slip: 0, limit: 0 };

  constructor(
    def: VehicleDefinition, private readonly world: PhysicsWorld,
    private readonly surfaces: SurfaceQuery, private readonly gravity: number, private readonly substeps: number,
  ) {
    const d = def, he = d.chassis_half_extents_m;
    this.body = world.createChassis(d.mass_kg,
      { x: d.inertia_kgm2.pitch, y: d.inertia_kgm2.yaw, z: d.inertia_kgm2.roll }, he, he.y - 0.22);
    this.tune(def);
    const toFront = (1 - d.front_weight_fraction) * d.wheelbase_m, toRear = d.front_weight_fraction * d.wheelbase_m;
    const wheel = (front: boolean, side: 1 | -1): Wheel => {
      const armX = front ? toFront : -toRear, armY = side * (front ? d.track_width_front_m : d.track_width_rear_m) / 2;
      return {
        front, armX, armY, mount: vec3(-armY, d.suspension.hardpoint_height_m, -armX),
        grounded: false, surface: 'asphalt', compression: 0, load: 0, spin: 0, spinAngle: 0, steer: 0,
        slip: 0, slipRatio: 0, slipAngle: 0, forceLong: 0, forceLat: 0,
        contact: vec3(), normal: vec3(0, 1, 0), forward: vec3(), left: vec3(),
      };
    };
    this.wheels = [wheel(true, 1), wheel(true, -1), wheel(false, 1), wheel(false, -1)]; // FL FR RL RR
  }

  /** Puts new springs, tires, gears and so on in the car. The mass and the body stay. Call reset() next, as its height may change. */
  tune(d: VehicleDefinition): void {
    const automatic = this.transmission?.automatic ?? true, assist = this.steering?.assist ?? false;
    this.def = d;
    this.steering = new Steering(d.steering);
    this.steering.assist = assist;
    this.transmission = new Transmission(d);
    this.transmission.automatic = automatic;
    this.drivetrain = new Drivetrain(d);
    this.tire = new TireModel(d.tires, d.mass_kg * this.gravity / 4);
    const rideLength = d.suspension.hardpoint_height_m + d.com_height_m - d.wheel_radius_m;
    const settled = (share: number, k: number): number => rideLength + d.mass_kg * this.gravity * share / 2 / k;
    this.freeLength = {
      front: settled(d.front_weight_fraction, d.suspension.front.spring_rate_npm),
      rear: settled(1 - d.front_weight_fraction, d.suspension.rear.spring_rate_npm),
    };
  }

  /** Puts the car down at rest, upright, facing `heading` radians (0 is -Z, positive left). */
  reset(x: number, z: number, heading: number): void {
    const [nx, ny, nz] = this.surfaces.normal(x, z), lift = this.def.com_height_m, y = this.surfaces.height(x, z);
    this.body.setTranslation({ x: x + nx * lift, y: y + ny * lift, z: z + nz * lift }, true);
    this.body.setRotation(standQuat(heading, nx, ny, nz), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steering.reset();
    this.transmission.reset();
    this.drivetrain.reset();
    for (const w of this.wheels) w.spin = w.spinAngle = w.slip = w.slipRatio = w.slipAngle = w.forceLong = w.forceLat = 0;
    this.readBody();
  }

  /** Refreshes the published motion state from the physics body. Call after the world steps. */
  readBody(): void {
    const p = this.body.translation(), q = this.body.rotation(), v = this.body.linvel(), w = this.body.angvel();
    set(this.position, p.x, p.y, p.z);
    this.rotation.x = q.x; this.rotation.y = q.y; this.rotation.z = q.z; this.rotation.w = q.w;
    set(this.velocity, v.x, v.y, v.z);
    set(this.angular, w.x, w.y, w.z);
    rotate(this.forward, q, 0, 0, -1);
    rotate(this.right, q, 1, 0, 0);
    rotate(this.up, q, 0, 1, 0);
    this.forwardSpeed = dot(this.velocity, this.forward);
    this.speed = Math.hypot(v.x, v.z);
    this.yawRate = dot(this.angular, this.up);
    const cross = this.forward.x * v.z - this.forward.z * v.x; // positive when the nose is left of travel
    this.driftAngle = this.speed > 1 ? Math.atan2(cross, this.forward.x * v.x + this.forward.z * v.z) : 0;
  }

  /** Applies one fixed step of forces to the body. The caller then steps the world. */
  applyForces(input: DriverInput, dt: number): void {
    const d = this.def, drive = this.drivetrain, gearbox = this.transmission;
    const sideSpeed = -dot(this.velocity, this.right); // to the left
    const frontSide = sideSpeed + this.yawRate * this.wheels[0].armX;
    const moving = this.forwardSpeed > 1;
    this.steering.update(dt, clamp(input.steer, -1, 1), this.speed, moving ? Math.atan2(frontSide, this.forwardSpeed) : 0);
    gearbox.update(dt, input, this.forwardSpeed, drive.rpm, moving ? this.driftAngle : 0);
    if (gearbox.matchRatio !== 0) drive.matchRevs(dt, gearbox.matchRatio, this.wheels[2].spin, this.wheels[3].spin);
    this.updateContacts(dt);

    // An open clutch under the handbrake lets the rear wheels lock without stalling the engine.
    const clutch = input.handbrake > 0.1 ? 0 : 1 - clamp(input.clutch, 0, 1);
    const throttle = gearbox.shifting ? 0 : clamp(gearbox.throttle, 0, 1), ratio = gearbox.ratio;
    const brake = clamp(gearbox.brake, 0, 1) * d.brakes.max_torque_nm / 2;
    const frontBrake = brake * d.brakes.front_bias;
    const footRear = brake * (1 - d.brakes.front_bias), rearBrake = footRear + clamp(input.handbrake, 0, 1) * d.brakes.handbrake_torque_nm / 2;

    const h = dt / this.substeps, radius = d.wheel_radius_m, inertia = d.wheel_inertia_kgm2;
    let vx = this.forwardSpeed, vy = sideSpeed, yaw = this.yawRate;
    for (const w of this.wheels) w.forceLong = w.forceLat = 0;
    for (let s = 0; s < this.substeps; s++) {
      let sumX = 0, sumY = 0, sumYaw = 0;
      for (const w of this.wheels) {
        const surface = SURFACES[w.surface], t = this.result;
        const px = vx - yaw * w.armY, py = vy + yaw * w.armX;
        const c = Math.cos(w.steer), n = Math.sin(w.steer);
        const wx = px * c + py * n, wy = py * c - px * n;
        const mu = this.tire.friction(w.load, w.front ? d.tires.front_grip_scale : d.tires.rear_grip_scale, surface.friction);
        this.tire.evaluate(t, wx, wy, w.spin * radius, w.load, mu, surface.slip_scale);
        t.lateral *= w.front ? d.tires.front_side_scale : d.tires.rear_side_scale;
        t.longStiffness *= w.front ? d.tires.front_drive_scale : d.tires.rear_drive_scale;

        // Solve the wheel's end-of-substep speed implicitly: at low speed the tire is far too stiff otherwise.
        const felt = inertia + (w.front ? 0 : drive.reflectedInertia(ratio));
        const mass = felt / h + t.longStiffness * radius * radius;
        const free = (felt / h * w.spin + t.longStiffness * radius * wx) / mass;
        const locking = this.abs && w.slipRatio < -ABS_SLIP * d.tires.peak_slip_ratio;
        const hold = (w.front ? frontBrake : rearBrake) - (locking ? 0.8 * (w.front ? frontBrake : footRear) : 0) + surface.rolling_resistance * w.load * radius;
        const next = free - clamp(free, -hold / mass, hold / mass);
        const fx = clamp(t.longStiffness * (next * radius - wx), -t.limit, t.limit);
        w.spin += ((next - free) * mass - fx * radius) * h / inertia;

        const bx = fx * c - t.lateral * n, by = t.lateral * c + fx * n;
        sumX += bx; sumY += by; sumYaw += by * w.armX - bx * w.armY;
        w.forceLong += fx / this.substeps;
        w.forceLat += t.lateral / this.substeps;
        w.slip = t.slip;
        const ref = Math.max(Math.abs(wx), d.tires.min_slip_speed_mps);
        w.slipRatio = (w.spin * radius - wx) / ref;
        w.slipAngle = Math.atan2(wy, ref);
      }
      drive.left = this.wheels[2].spin; drive.right = this.wheels[3].spin;
      drive.step(h, throttle, ratio, clutch);
      this.wheels[2].spin = drive.left; this.wheels[3].spin = drive.right;
      vx += sumX * h / d.mass_kg; vy += sumY * h / d.mass_kg; yaw += sumYaw * h / d.inertia_kgm2.yaw;
    }

    for (const w of this.wheels) {
      w.spinAngle = (w.spinAngle + w.spin * dt) % (2 * Math.PI);
      if (!w.grounded) continue;
      const f = this.tmp;
      set(f,
        (w.normal.x * w.load + w.forward.x * w.forceLong + w.left.x * w.forceLat) * dt,
        (w.normal.y * w.load + w.forward.y * w.forceLong + w.left.y * w.forceLat) * dt,
        (w.normal.z * w.load + w.forward.z * w.forceLong + w.left.z * w.forceLat) * dt);
      this.body.applyImpulseAtPoint(f, w.contact, true);
    }
    const v = this.velocity, drag = d.aero.drag * Math.hypot(v.x, v.y, v.z) * dt, press = d.aero.downforce * this.speed ** 2 * dt;
    this.body.applyImpulse({ x: -v.x * drag - this.up.x * press, y: -v.y * drag - this.up.y * press, z: -v.z * drag - this.up.z * press }, true);
  }

  /** Raycasts each wheel, then sets its load, axes and surface. */
  private updateContacts(dt: number): void {
    const d = this.def, s = d.suspension, radius = d.wheel_radius_m;
    set(this.down, -this.up.x, -this.up.y, -this.up.z);
    for (const w of this.wheels) {
      const m = rotate(this.tmp, this.rotation, w.mount.x, w.mount.y, w.mount.z);
      set(m, m.x + this.position.x, m.y + this.position.y, m.z + this.position.z);
      const reach = (w.front ? this.freeLength.front : this.freeLength.rear) + radius;
      const hit = this.world.castGround(m, this.down, reach);
      w.steer = w.front ? this.steering.angle : 0;
      w.grounded = !!hit && dot(hit.normal, this.up) > 0.3;
      if (!hit || !w.grounded) { w.load = 0; w.compression = 0; continue; }
      const previous = w.compression;
      w.compression = reach - hit.distance;
      const speed = previous > 0 ? (w.compression - previous) / dt : 0;
      w.load = suspensionLoad(w.front ? s.front : s.rear, w.compression, speed, s.travel_m, s.bump_stop_rate_npm, s.max_load_n);
      set(w.contact, m.x + this.down.x * hit.distance, m.y + this.down.y * hit.distance, m.z + this.down.z * hit.distance);
      set(w.normal, hit.normal.x, hit.normal.y, hit.normal.z);
      const c = Math.cos(w.steer), n = Math.sin(w.steer), f = this.forward, r = this.right;
      projectOnPlane(w.forward, set(w.forward, f.x * c - r.x * n, f.y * c - r.y * n, f.z * c - r.z * n), w.normal);
      projectOnPlane(w.left, set(w.left, -r.x * c - f.x * n, -r.y * c - f.y * n, -r.z * c - f.z * n), w.normal);
      w.surface = this.surfaces.at(w.contact.x, w.contact.z);
    }
    for (let i = 0; i < 4; i += 2) { // anti-roll bars move load across an axle
      const l = this.wheels[i], r = this.wheels[i + 1];
      if (!l.grounded || !r.grounded) continue;
      const want = (i === 0 ? s.front : s.rear).anti_roll_npm * (l.compression - r.compression);
      const moved = clamp(want, -l.load, r.load);
      l.load += moved;
      r.load -= moved;
    }
  }

  /** True when the car is on its side or roof and nearly stopped. */
  get stuck(): boolean { return this.up.y < Math.cos(60 * DEG) && this.speed < 2; }
}
