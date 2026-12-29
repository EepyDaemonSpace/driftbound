import { RPM_TO_RADS, clamp, ramp } from '../utils/math';
import type { VehicleDefinition } from './VehicleConfig';

/** Engine torque at full throttle, linear between the curve's points. */
export function torqueAt(curve: { rpm: number; torque_nm: number }[], rpm: number): number {
  if (rpm <= curve[0].rpm) return curve[0].torque_nm;
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1], b = curve[i];
    if (rpm <= b.rpm) return a.torque_nm + (b.torque_nm - a.torque_nm) * (rpm - a.rpm) / (b.rpm - a.rpm);
  }
  return curve[curve.length - 1].torque_nm;
}

/**
 * Engine, clutch and limited-slip differential for the rear axle (GDD 6.6, 6.7). The clutch and the
 * differential are friction couplings: each finds the torque that would match its two sides'
 * speeds this substep, then limits it to what its plates can hold. That stays stable at any gear.
 */
export class Drivetrain {
  engineSpeed: number;
  clutchTorque = 0;
  clutchLocked = false;
  /** Left and right rear wheel speeds, rad/s; the vehicle writes and reads these each substep. */
  left = 0;
  right = 0;

  constructor(private readonly d: VehicleDefinition) { this.engineSpeed = d.engine.idle_rpm * RPM_TO_RADS; }

  get rpm(): number { return this.engineSpeed / RPM_TO_RADS; }

  reset(): void {
    this.engineSpeed = this.d.engine.idle_rpm * RPM_TO_RADS;
    this.left = this.right = this.clutchTorque = 0;
    this.clutchLocked = false;
  }

  /** Engine inertia felt at each rear wheel while the clutch holds. */
  reflectedInertia(ratio: number): number {
    return this.clutchLocked ? this.d.engine.inertia_kgm2 * ratio * ratio / 2 : 0;
  }

  /** Brings the engine to the speed the next gear needs, so an automatic shift does not jolt the rear axle. */
  matchRevs(dt: number, ratio: number, leftSpin: number, rightSpin: number): void {
    const e = this.d.engine;
    const target = clamp(ratio * (leftSpin + rightSpin) / 2, e.idle_rpm * RPM_TO_RADS, e.redline_rpm * RPM_TO_RADS);
    this.engineSpeed += (target - this.engineSpeed) * Math.min(1, 25 * dt);
  }

  /** One substep. `ratio` is gear times final drive (negative in reverse, 0 in neutral); `clutch` 1 is closed. */
  step(dt: number, throttle: number, ratio: number, clutch: number): void {
    const e = this.d.engine, idle = e.idle_rpm * RPM_TO_RADS, wheelInertia = this.d.wheel_inertia_kgm2;
    const power = this.rpm < e.redline_rpm ? throttle * torqueAt(e.torque_curve, this.rpm) : 0;
    const drag = e.friction_nm + e.friction_nm_per_rads * this.engineSpeed;
    const shut = e.closed_throttle_nm_per_rads * this.engineSpeed * Math.max(0, 1 - throttle / e.closed_throttle);
    this.engineSpeed += (power - drag * (1 - throttle) - shut) * dt / e.inertia_kgm2;
    if (this.engineSpeed < idle) this.engineSpeed += (idle - this.engineSpeed) * Math.min(1, 12 * dt);

    this.clutchTorque = 0;
    this.clutchLocked = false;
    if (ratio !== 0) {
      const bite = ramp(this.rpm, this.d.clutch.bite_start_rpm, this.d.clutch.bite_full_rpm);
      const capacity = this.d.clutch.max_torque_nm * clutch * bite;
      const slip = this.engineSpeed - ratio * (this.left + this.right) / 2;
      const match = slip / (dt * (1 / e.inertia_kgm2 + ratio * ratio / (2 * wheelInertia)));
      this.clutchTorque = clamp(match, -capacity, capacity);
      this.clutchLocked = capacity > 0 && Math.abs(match) <= capacity;
      this.engineSpeed -= this.clutchTorque * dt / e.inertia_kgm2;
      const each = this.clutchTorque * ratio / 2 * dt / wheelInertia;
      this.left += each;
      this.right += each;
    }

    const diff = this.d.differential;
    if (diff.type !== 'open') {
      const axle = this.clutchTorque * ratio, lock = this.clutchTorque >= 0 ? diff.accel_lock : diff.decel_lock;
      const capacity = diff.type === 'locked' ? Infinity : diff.preload_nm + lock * Math.abs(axle);
      const match = (this.left - this.right) * wheelInertia / (2 * dt);
      const moved = clamp(match, -capacity, capacity) * dt / wheelInertia;
      this.left -= moved;
      this.right += moved;
    }
    this.engineSpeed = Math.max(0, this.engineSpeed);
  }
}
