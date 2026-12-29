import { DEG } from '../utils/math';

/** Motion facts the detector reads; no input and no UI (GDD 7.1). */
export interface DriftSample {
  /** m/s */
  speed: number;
  /** Radians, see Vehicle.driftAngle. */
  angle: number;
  /** Highest combined slip of the two rear tires; 1 is peak grip. */
  rearSlip: number;
  /** Chassis contact force, N. */
  impact: number;
}

export interface DetectionConfig {
  enter_angle_deg: number; exit_angle_deg: number; min_speed_mps: number; exit_speed_mps: number;
  enter_rear_slip: number; enter_hold_s: number; exit_hold_s: number; spin_angle_deg: number;
  impact_force_n: number; impact_lockout_s: number;
}

export type DriftState = 'grip' | 'drift' | 'spin' | 'impact';

/**
 * Drift state from vehicle motion (GDD 7.1). Transitions:
 *   grip   -> drift   past the enter angle, speed and rear slip for enter_hold_s
 *   drift  -> grip    under the exit angle or exit speed for exit_hold_s
 *   any    -> spin    past the spin angle while moving; back to grip under the exit angle or exit speed
 *   any    -> impact  on a hard hit; back to grip after impact_lockout_s
 */
export class DriftDetector {
  state: DriftState = 'grip';
  private timer = 0;

  constructor(private readonly c: DetectionConfig) {}

  reset(): void { this.state = 'grip'; this.timer = 0; }

  update(dt: number, s: DriftSample): DriftState {
    const c = this.c, angle = Math.abs(s.angle) / DEG;
    if (s.impact > c.impact_force_n) return this.enter('impact');
    if (this.state === 'impact') return this.hold(dt, true, c.impact_lockout_s, 'grip');
    if (angle > c.spin_angle_deg && s.speed > c.exit_speed_mps) return this.enter('spin');
    const ended = angle < c.exit_angle_deg || s.speed < c.exit_speed_mps;
    if (this.state === 'spin') return ended ? this.enter('grip') : 'spin';
    if (this.state === 'drift') return this.hold(dt, ended, c.exit_hold_s, 'grip');
    const starts = angle > c.enter_angle_deg && s.speed > c.min_speed_mps && s.rearSlip > c.enter_rear_slip;
    return this.hold(dt, starts, c.enter_hold_s, 'drift');
  }

  private enter(state: DriftState): DriftState { this.state = state; this.timer = 0; return state; }

  private hold(dt: number, condition: boolean, seconds: number, next: DriftState): DriftState {
    this.timer = condition ? this.timer + dt : 0;
    return this.timer >= seconds - 1e-9 ? this.enter(next) : this.state;
  }
}
