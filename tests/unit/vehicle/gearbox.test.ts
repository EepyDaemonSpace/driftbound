// The automatic gearbox as a driver meets it: quiet when driven gently, low gears when pushed, no needless shifts.
import { describe, expect, it } from 'vitest';
import type { Simulation } from '../../../src/app/Simulation';
import { deg, keyboard, launchTo, makeSim, type Keys } from '../../support/keys';

/** Drives by keys for `seconds`; returns every gear change and when it came. */
function drive(sim: Simulation, seconds: number, keys: (t: number) => Keys, pad = keyboard()): { at: number; from: number; to: number }[] {
  const gears = sim.vehicle.transmission, out: { at: number; from: number; to: number }[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    const from = gears.gear;
    pad.step(sim, keys(i / 60));
    if (gears.gear !== from) out.push({ at: i / 60, from, to: gears.gear });
  }
  return out;
}

/** Holds a speed as people do on a key: 0.3 s taps, whenever the car is too slow. */
function tapping(sim: Simulation, kmh: number): (t: number) => Keys {
  let until = 0;
  return t => {
    if (t >= until && sim.vehicle.forwardSpeed * 3.6 < kmh) until = t + 0.3;
    return { gas: t < until };
  };
}

describe('the automatic gearbox', () => {
  it.each([[40, 2], [60, 3], [80, 3], [100, 4]])('cruises quietly at %i km/h, in gear %i or higher, without hunting', async (kmh, gear) => {
    const sim = await makeSim(), pad = keyboard();
    launchTo(sim, kmh / 3.6);
    drive(sim, 10, tapping(sim, kmh), pad);
    expect(sim.vehicle.transmission.gear).toBeGreaterThanOrEqual(gear);
    expect(sim.vehicle.drivetrain.rpm).toBeLessThan(4000);
    expect(drive(sim, 15, tapping(sim, kmh), pad).length).toBeLessThanOrEqual(2);
    sim.dispose();
  });

  it('uses the whole engine at full gas, and shifts up once for each gear', async () => {
    const sim = await makeSim(), shifts = drive(sim, 14, () => ({ gas: true }));
    expect(shifts.map(s => s.to)).toEqual([2, 3, 4, 5]);
    expect(sim.vehicle.forwardSpeed * 3.6).toBeGreaterThan(170);
    sim.dispose();
  });

  it.each([60, 80])('is in a pulling gear within a second when floored from a %i km/h cruise', async kmh => {
    const sim = await makeSim(), pad = keyboard();
    launchTo(sim, kmh / 3.6);
    drive(sim, 12, tapping(sim, kmh), pad);
    drive(sim, 1, () => ({ gas: true }), pad);
    expect(sim.vehicle.transmission.gear).toBeLessThanOrEqual(kmh < 70 ? 2 : 3);
    expect(sim.vehicle.drivetrain.rpm).toBeGreaterThan(3800);
    expect(drive(sim, 1, () => ({ gas: true }), pad).filter(s => s.to < s.from)).toEqual([]);
    sim.dispose();
  });

  it('does not shift up when the gas is let go, so the gear is there for the corner', async () => {
    const sim = await makeSim();
    launchTo(sim, 20);
    const gear = sim.vehicle.transmission.gear;
    expect(drive(sim, 3, t => ({ gas: t < 0.2 })).filter(s => s.to > s.from)).toEqual([]);
    expect(sim.vehicle.transmission.gear).toBe(gear);
    sim.dispose();
  });

  it.each([50, 65, 80])('has the power to start a drift straight from a gentle %i km/h cruise', async kmh => {
    const sim = await makeSim(), pad = keyboard();
    sim.vehicle.steering.assist = true;
    launchTo(sim, kmh / 3.6);
    drive(sim, 12, tapping(sim, kmh), pad);
    let most = 0;
    for (let i = 0; i < 180; i++) { pad.step(sim, { left: true, gas: true }); most = Math.max(most, deg(sim.vehicle.driftAngle)); }
    expect(most).toBeGreaterThan(25);
    sim.dispose();
  });

  it('is in second or lower when braking down to a slow corner', async () => {
    const sim = await makeSim(), pad = keyboard();
    launchTo(sim, 28);
    drive(sim, 8, tapping(sim, 100), pad);
    for (let i = 0; i < 300 && sim.vehicle.forwardSpeed > 12; i++) pad.step(sim, { brake: true });
    drive(sim, 0.3, () => ({}), pad);
    expect(sim.vehicle.transmission.gear).toBeLessThanOrEqual(2);
    sim.dispose();
  });
});
