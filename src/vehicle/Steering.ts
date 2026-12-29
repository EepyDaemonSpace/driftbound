import { DEG, approach, clamp } from '../utils/math';
import type { VehicleDefinition } from './VehicleConfig';

/**
 * Speed-sensitive, rate-limited steering (GDD 6.8). In a slide the limit opens on the countersteer
 * side, so the driver can reach the angle needed; with no input the wheels still point straight.
 */
export class Steering {
  /** Front wheel angle, radians, positive left. */
  angle = 0;
  /** Optional stability assist, off until the player's settings are applied: adds most of the countersteer angle to the input. */
  assist = false;

  constructor(private readonly s: VehicleDefinition['steering']) {}

  /** Steering limit when the car is not sliding, radians. */
  limit(speed: number): number {
    const { max_angle_deg: max, high_speed_angle_deg: high, half_speed_mps: half } = this.s;
    return (high + (max - high) / (1 + (speed / half) ** 2)) * DEG;
  }

  /** `frontSlide`: angle of the front axle's travel from the car's nose, radians, positive left. */
  update(dt: number, input: number, speed: number, frontSlide: number): void {
    const max = this.s.max_angle_deg * DEG, limit = this.limit(speed);
    const toLeft = Math.min(max, limit + Math.max(0, frontSlide));
    const toRight = Math.min(max, limit + Math.max(0, -frontSlide));
    let target = input < 0 ? -input * toLeft : -input * toRight;
    if (this.assist && speed > this.s.assist_min_speed_mps) target += frontSlide * this.s.assist_strength;
    this.angle = approach(this.angle, clamp(target, -max, max), this.s.rate_degps * DEG * dt);
  }

  reset(): void { this.angle = 0; }
}
