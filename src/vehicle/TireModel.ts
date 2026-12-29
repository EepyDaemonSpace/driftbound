import { DEG } from '../utils/math';
import type { VehicleDefinition } from './VehicleConfig';

/** Result of one tire evaluation. Forces come from multiplying a stiffness by a slip velocity. */
export interface TireResult {
  /** Force per m/s of longitudinal slip velocity, N/(m/s). */
  longStiffness: number;
  /** Lateral force, N, positive to the wheel's left. */
  lateral: number;
  /** Combined slip; 1 is peak grip, above 1 is sliding. */
  slip: number;
  /** The most force this tire can make now, N. */
  limit: number;
}

/**
 * Combined-slip tire (GDD 6.5). Both slips are divided by their peak values and joined into one
 * number, and one curve gives the total force, so throttle and cornering share a single grip limit.
 */
export class TireModel {
  private readonly shape: number;
  private readonly stiffness: number;
  private readonly peakTan: number;

  constructor(private readonly t: VehicleDefinition['tires'], private readonly referenceLoad: number) {
    this.shape = t.curve_shape;
    this.stiffness = Math.tan(Math.PI / (2 * t.curve_shape)); // puts the curve's peak at slip 1
    this.peakTan = Math.tan(t.peak_slip_angle_deg * DEG);
  }

  /** Normalized force at a combined slip: 0 at rest, 1 at the peak, then a slow fall. */
  curve(slip: number): number { return Math.sin(this.shape * Math.atan(this.stiffness * slip)); }

  /** Friction coefficient at a load: a heavily loaded tire grips a little less per newton. */
  friction(load: number, gripScale: number, surfaceFriction: number): number {
    const excess = load / this.referenceLoad - 1;
    return this.t.friction * gripScale * surfaceFriction * Math.max(0.5, 1 - this.t.load_sensitivity * excess);
  }

  /** `vx`, `vy`: contact patch velocity in the wheel's own axes; `rollSpeed`: spin times radius. */
  evaluate(out: TireResult, vx: number, vy: number, rollSpeed: number, load: number, mu: number, slipScale: number): void {
    const ref = Math.max(Math.abs(vx), this.t.min_slip_speed_mps) * slipScale;
    const sx = (rollSpeed - vx) / (ref * this.t.peak_slip_ratio);
    const sy = vy / (ref * this.peakTan);
    const slip = Math.hypot(sx, sy);
    const limit = mu * load;
    const gain = slip > 1e-4 ? limit * this.curve(slip) / slip : limit * this.shape * this.stiffness;
    out.slip = slip;
    out.limit = limit;
    out.longStiffness = gain / (ref * this.t.peak_slip_ratio);
    out.lateral = -gain * sy;
  }
}
