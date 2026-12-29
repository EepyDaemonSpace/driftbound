import { clamp } from '../utils/math';
import type { AxleSuspension } from './VehicleConfig';

/** Spring, damper and bump stop (GDD 6.4). Never pulls the car down, never exceeds `maxLoad`. */
export function suspensionLoad(
  axle: AxleSuspension, compression: number, compressionSpeed: number,
  travel: number, bumpStopRate: number, maxLoad: number,
): number {
  const stop = Math.max(0, compression - travel) * bumpStopRate;
  return clamp(axle.spring_rate_npm * compression + axle.damping_nspm * compressionSpeed + stop, 0, maxLoad);
}
