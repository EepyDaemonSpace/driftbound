import tuning from '../data/effects.json';
import { clamp, dot } from '../utils/math';
import type { Vehicle, Wheel } from '../vehicle/Vehicle';

/** Speed of a tire's contact patch across the ground, m/s: 0 when it rolls freely. */
export function slideSpeed(v: Vehicle, w: Wheel): number {
  if (!w.grounded) return 0;
  const along = w.spin * v.def.wheel_radius_m - dot(v.velocity, w.forward);
  return Math.hypot(along, dot(v.velocity, w.left) + v.yawRate * w.armX);
}

/** How hard a tire slides, 0 to 1. Smoke, skid marks and squeal all follow this, so they start and stop together. */
export function slideStrength(v: Vehicle, w: Wheel): number {
  const t = tuning.slide;
  return clamp((w.slip - t.start_slip) / (t.full_slip - t.start_slip), 0, 1) * clamp(slideSpeed(v, w) / t.full_speed_mps, 0, 1);
}
