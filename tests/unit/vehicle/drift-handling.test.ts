// The 29.1 gate's drift items: progressive slip, countersteer, several initiations, recovery.
import { describe, expect, it } from 'vitest';
import type { Simulation } from '../../../src/app/Simulation';
import type { VehicleDefinition } from '../../../src/vehicle/VehicleConfig';
import { deg, holdDrift, launchTo, makeSim, run, steerFor, type Driver } from '../../support/sim';

/** Largest drift angle, degrees, over 1.8 s of `driver` after a second of `before`. */
async function peak(speed: number, before: Driver, driver: Driver, edit?: (d: VehicleDefinition) => void): Promise<number> {
  const sim = await makeSim(undefined, edit);
  launchTo(sim, speed);
  run(sim, 1, before);
  let most = 0;
  run(sim, 1.8, driver, s => { most = Math.max(most, Math.abs(deg(s.vehicle.driftAngle))); });
  return most;
}

/** Slides the car to 25 degrees with the handbrake. */
async function slide(speed: number): Promise<Simulation> {
  const sim = await makeSim();
  launchTo(sim, speed);
  for (let i = 0; i < 120 && Math.abs(deg(sim.vehicle.driftAngle)) < 25; i++) run(sim, sim.stepS, () => ({ steer: 1, handbrake: 1 }));
  return sim;
}
const countersteer: Driver = s => ({ throttle: 0.15, steer: steerFor(s, -s.vehicle.driftAngle - 0.25 * s.vehicle.yawRate) });
const corner: Driver = () => ({ steer: 0.55, throttle: 0.3 });

describe('drift initiation', () => {
  it('keeps grip in a steady corner', async () => {
    expect(await peak(15, corner, corner)).toBeLessThan(8);
  });

  it('starts from power', async () => {
    expect(await peak(15, corner, () => ({ steer: 0.55, throttle: 1 }))).toBeGreaterThan(25);
  });

  it('starts from the handbrake', async () => {
    expect(await peak(15, corner, (_, t) => ({ steer: 0.55, handbrake: t < 0.5 ? 1 : 0 }))).toBeGreaterThan(25);
  });

  it('swings much further from a clutch kick than from the same throttle alone', async () => {
    const power = (kick: number): Driver => (_, t) => ({ steer: 0.55, throttle: t < 0.6 ? 1 : 0.5, clutch: t < kick ? 1 : 0 });
    expect(await peak(18, corner, power(0.25))).toBeGreaterThan(await peak(18, corner, power(0)) + 15);
  });

  it('rotates a little further into a corner under trail braking', async () => {
    const steady: Driver = () => ({ steer: 0.6, throttle: 0.35 });
    expect(await peak(28, steady, () => ({ steer: 0.6, brake: 0.4 }))).toBeGreaterThan(await peak(28, steady, () => ({ steer: 0.6 })) + 2);
  });

  it('loses rear grip progressively as throttle rises', async () => {
    const at = (throttle: number): Promise<number> => peak(15, corner, () => ({ steer: 0.55, throttle }));
    const angles = [await at(0.6), await at(0.7), await at(0.8), await at(0.9), await at(1)];
    for (let i = 1; i < angles.length; i++) expect(angles[i]).toBeGreaterThan(angles[i - 1]);
  });
});

describe('drift control', () => {
  it.each([12, 16, 22])('recovers from a slide at %i m/s with countersteer', async speed => {
    const sim = await slide(speed);
    let spun = false;
    run(sim, 4, countersteer, s => { spun ||= s.detector.state === 'spin'; });
    expect(spun).toBe(false);
    expect(Math.abs(deg(sim.vehicle.driftAngle))).toBeLessThan(5);
    expect(sim.vehicle.forwardSpeed).toBeGreaterThan(2);
  });

  it.each([20, 22])('goes right round from the same slide at %i m/s with the wheel straight: no hidden help', async speed => {
    const sim = await slide(speed);
    let most = 0;
    run(sim, 4, () => ({ throttle: 0.15 }), s => { most = Math.max(most, Math.abs(deg(s.vehicle.driftAngle))); });
    expect(most).toBeGreaterThan(120);
  });

  it.each([[-30, 0.6, 15], [30, 0.6, 20], [-45, 0.8, 18]])('holds a %i degree drift', async (angle, throttle, speed) => {
    const sim = await makeSim();
    launchTo(sim, speed);
    run(sim, 0.45, () => ({ steer: -Math.sign(angle), handbrake: 1 }));
    let drifting = 0, steps = 0;
    run(sim, 8, holdDrift(angle, throttle), (s, t) => {
      if (t < 3) return;
      steps++;
      if (s.detector.state === 'drift' && Math.abs(deg(s.vehicle.driftAngle) - angle) < 10) drifting++;
    });
    expect(drifting / steps).toBeGreaterThan(0.95);
    expect(sim.scoring.pending).toBeGreaterThan(200);
  });

  it('links a drift to the other side without spinning', async () => {
    const sim = await makeSim();
    launchTo(sim, 18);
    run(sim, 0.45, () => ({ steer: 1, handbrake: 1 }));
    run(sim, 3, holdDrift(-30, 0.6));
    let spun = false;
    run(sim, 4, holdDrift(30, 0.6), s => { spun ||= s.detector.state === 'spin'; });
    expect(spun).toBe(false);
    expect(deg(sim.vehicle.driftAngle)).toBeGreaterThan(15);
    expect(sim.scoring.multiplier).toBeGreaterThan(1);
  });

  it('behaves differently with a different differential and rear grip', async () => {
    const power: Driver = () => ({ steer: 0.55, throttle: 0.8 });
    const base = await peak(15, corner, power);
    const open = await peak(15, corner, power, d => { d.differential.type = 'open'; });
    const grippy = await peak(15, corner, power, d => { d.tires.rear_grip_scale = 1.15; });
    expect(Math.abs(base - open)).toBeGreaterThan(5);
    expect(grippy).toBeLessThan(base - 5);
  });
});
