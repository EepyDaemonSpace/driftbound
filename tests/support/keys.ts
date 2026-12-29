import settings from '../../src/data/app_settings.json';
import type { Simulation } from '../../src/app/Simulation';
import { approach } from '../../src/utils/math';
import { noInput } from '../../src/vehicle/Transmission';
export { deg, launchTo, makeSim } from './sim';

export interface Keys { left?: boolean; right?: boolean; gas?: boolean; brake?: boolean; hand?: boolean }

/** Feeds on/off keys through the same ramps as InputManager, so tests drive as a keyboard player does. */
export function keyboard(): { step(sim: Simulation, keys: Keys): void } {
  const d = noInput(), c = settings.input;
  return {
    step(sim, k) {
      const dt = sim.stepS;
      d.steer = approach(d.steer, (k.right ? 1 : 0) - (k.left ? 1 : 0), c.key_steer_rate * dt);
      d.throttle = approach(d.throttle, k.gas ? 1 : 0, c.key_throttle_rate * dt);
      d.brake = approach(d.brake, k.brake ? 1 : 0, c.key_brake_rate * dt);
      d.handbrake = k.hand ? 1 : 0;
      sim.step(d);
    },
  };
}
