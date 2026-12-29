import { DEG, lerp, ramp } from '../utils/math';
import type { DriftSample, DriftState } from './DriftDetector';

export interface ScoringConfig {
  base_rate: number; speed_low_mps: number; speed_high_mps: number; speed_floor: number;
  angle_low_deg: number; angle_ideal_low_deg: number; angle_ideal_high_deg: number; angle_high_deg: number; angle_floor: number;
  smooth_rate_degps: number; smooth_floor: number; grace_s: number; link_bonus: number; max_multiplier: number;
}

/**
 * Score and combo (GDD 7.4, 7.5): ScoreRate = Base * Speed * Angle * Smoothness * Surface * Zone, added up over
 * simulation time. A combo stays open for a grace period, then banks. A spin or a hard hit loses it.
 */
export class DriftScoring {
  /** Points already safe. */
  banked = 0;
  /** Points in the open combo, before the multiplier. */
  pending = 0;
  multiplier = 1;
  /** Seconds left to link the next drift, 0 to grace_s. */
  grace = 0;
  best = 0;
  /** How the last combo ended. */
  lastResult: 'none' | 'banked' | 'lost' = 'none';
  /** Drifts linked in the open combo, the first included. */
  links = 0;
  /** Seconds the drift under way has lasted. */
  held = 0;
  drifting = false;
  private side = 0;
  private lastAngle = 0;
  private linked = false;

  constructor(private readonly c: ScoringConfig) {}

  reset(): void {
    this.banked = this.best = 0;
    this.lastResult = 'none';
    this.close();
  }

  /** Points a second for a state of motion. `angleRate` is in radians a second. */
  rate(speed: number, angle: number, angleRate: number, factor: number): number {
    const c = this.c, deg = Math.abs(angle) / DEG;
    const speedFactor = lerp(c.speed_floor, 1, ramp(speed, c.speed_low_mps, c.speed_high_mps));
    const angleFactor = lerp(c.angle_floor, 1,
      Math.min(ramp(deg, c.angle_low_deg, c.angle_ideal_low_deg), 1 - ramp(deg, c.angle_ideal_high_deg, c.angle_high_deg)));
    const smoothness = lerp(1, c.smooth_floor, ramp(Math.abs(angleRate) / DEG, 0, c.smooth_rate_degps));
    return c.base_rate * speedFactor * angleFactor * smoothness * factor;
  }

  update(dt: number, state: DriftState, s: DriftSample, factor: number): void {
    const angleRate = (s.angle - this.lastAngle) / dt;
    this.lastAngle = s.angle;
    this.drifting = state === 'drift';
    this.held = this.drifting ? this.held + dt : 0;
    if (state === 'spin' || state === 'impact') {
      if (this.pending > 0) this.lastResult = 'lost';
      this.close();
      return;
    }
    if (state === 'drift') {
      const side = Math.sign(s.angle);
      // A link is a change of side or a fresh drift inside the grace period.
      if (this.pending > 0 && (this.linked || side !== this.side)) {
        this.links++;
        this.multiplier = Math.min(this.c.max_multiplier, this.multiplier + this.c.link_bonus);
      }
      if (this.links === 0) this.links = 1;
      this.side = side;
      this.linked = false;
      this.grace = this.c.grace_s;
      this.pending += this.rate(s.speed, s.angle, angleRate, factor) * dt;
      return;
    }
    if (this.pending === 0) return;
    this.linked = true;
    this.grace -= dt;
    if (this.grace <= 0) this.settle();
  }

  /** Banks the open combo now, as at the end of a drift zone. */
  settle(): void {
    if (this.pending === 0) return;
    const total = this.pending * this.multiplier;
    this.banked += total;
    this.best = Math.max(this.best, total);
    this.lastResult = 'banked';
    this.close();
  }

  private close(): void { this.pending = 0; this.multiplier = 1; this.grace = 0; this.side = 0; this.links = 0; this.linked = false; }
}
