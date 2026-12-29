import { DEG, RPM_TO_RADS, lerp } from '../utils/math';
import type { VehicleDefinition } from './VehicleConfig';

/** What the driver asks for, before the car interprets it. `steer` +1 is full right. */
export interface DriverInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: number;
  clutch: number;
  shiftUp: boolean;
  shiftDown: boolean;
}
export const noInput = (): DriverInput =>
  ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 0, shiftUp: false, shiftDown: false });

/** Demand from which the automatic counts the pedal as floored. */
const FLOORED = 0.8;

/** Gearbox with manual and automatic shifting (GDD 6.6). Gear -1 is reverse, 0 neutral. */
export class Transmission {
  gear = 1;
  automatic = true;
  /** Pedals after the automatic's reverse logic. */
  throttle = 0;
  brake = 0;
  private shiftTimer = 0;
  /** How hard the driver has been pushing lately, 0 to 1. Smoothed, as keys give only all or nothing. */
  private demand = 1;

  constructor(private readonly d: VehicleDefinition) {}

  get shifting(): boolean { return this.shiftTimer > 0; }

  /** Overall ratio, engine turns per wheel turn; 0 while shifting or in neutral. */
  get ratio(): number { return this.shifting ? 0 : this.ratioOf(this.gear); }

  reset(): void { this.gear = 1; this.shiftTimer = 0; this.throttle = this.brake = 0; this.demand = 1; }

  update(dt: number, input: DriverInput, forwardSpeed: number, engineRpm: number, driftAngle: number): void {
    const t = this.d.transmission;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.throttle = input.throttle;
    this.brake = input.brake;
    if (!this.automatic) {
      if (input.shiftUp && this.gear < t.gear_ratios.length) this.shift(this.gear + 1);
      // Reverse only near a standstill, so a missed downshift cannot lock the axle.
      else if (input.shiftDown && (this.gear > 0 || (this.gear === 0 && forwardSpeed < 2))) this.shift(this.gear - 1);
      return;
    }
    if (this.gear === 0) this.gear = 1;
    if (this.gear > 0 && input.brake > 0.05 && input.throttle < 0.05 && forwardSpeed < 0.8) this.shift(-1);
    else if (this.gear < 0 && input.throttle > 0.05 && forwardSpeed > -0.8) this.shift(1);
    if (this.gear < 0) {
      this.throttle = input.brake;
      this.brake = input.throttle;
      return;
    }
    const push = Math.max(input.throttle, input.brake); // braking hard calls for low gears too, ready for the corner
    this.demand += (push - this.demand) * Math.min(1, dt / (push > this.demand ? t.auto_demand_rise_s : t.auto_demand_fall_s));
    if (this.shifting) return;
    const roadRpm = (g: number): number => Math.max(0, forwardSpeed) / this.d.wheel_radius_m * this.ratioOf(g) / RPM_TO_RADS;
    // Mid-drift the wheels spin faster than the road; hold the gear unless the road speed itself needs another.
    // First is too short to drift in, so a slide on its limiter takes second.
    const sliding = Math.abs(driftAngle) > t.auto_hold_drift_angle_deg * DEG;
    const cornering = Math.abs(input.steer) > t.auto_corner_steer;
    const eager = this.demand ** 2; // light taps at a cruise barely move the shift points, full gas moves them all the way
    const highest = sliding || cornering ? t.auto_upshift_rpm : lerp(t.auto_gentle_upshift_rpm, t.auto_upshift_rpm, eager);
    const ready = sliding ? this.gear === 1 || roadRpm(this.gear) > this.d.engine.redline_rpm : input.throttle > 0.05 && roadRpm(this.gear) > 0.8 * highest; // off the gas it keeps the gear for the corner
    const lowest = sliding ? t.auto_downshift_sliding_rpm : lerp(t.auto_gentle_downshift_rpm, t.auto_downshift_rpm, eager);
    const kickdown = !sliding && this.gear > 2 && input.throttle > FLOORED && (cornering || this.demand > FLOORED) && roadRpm(this.gear - 1) < t.auto_kickdown_rpm;
    if (this.gear < t.gear_ratios.length && engineRpm > highest && ready) this.shift(this.gear + 1);
    else if (this.gear > 1 && (roadRpm(this.gear) < lowest || kickdown)) this.shift(this.gear - 1);
  }

  /** Ratio the automatic is changing to, for matching revs during the shift; 0 when there is nothing to match. */
  get matchRatio(): number { return this.automatic && this.shifting && this.gear > 0 ? this.ratioOf(this.gear) : 0; }

  private ratioOf(gear: number): number {
    const t = this.d.transmission;
    if (gear === 0) return 0;
    return (gear < 0 ? -t.reverse_ratio : t.gear_ratios[gear - 1]) * t.final_drive;
  }

  private shift(gear: number): void { this.gear = gear; this.shiftTimer = this.d.transmission.shift_time_s; }
}
