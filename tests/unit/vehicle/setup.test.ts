import { describe, expect, it } from 'vitest';
import coupe from '../../../src/data/vehicle_coupe.json';
import data from '../../../src/data/tuning.json';
import { KNOBS, readSetup, tuned } from '../../../src/vehicle/setup';
import { flat, launchTo, makeSim, run } from '../../support/sim';

describe('tuning', () => {
  it('leaves the standard car exactly as it is', () => { expect(tuned(coupe, readSetup())).toEqual(coupe); });

  it('starts at the car\'s own values, inside every safe range, and each knob changes something', () => {
    for (const k of KNOBS) {
      expect(k.default, k.id).toBeGreaterThanOrEqual(k.min);
      expect(k.default, k.id).toBeLessThanOrEqual(k.max);
      expect(tuned(coupe, { ...readSetup(), [k.id]: k.max }), k.id).not.toEqual(coupe);
    }
    const own = readSetup(), d = coupe.differential;
    expect([own.accel_lock, own.decel_lock, own.preload, own.final_drive, own.steer_limit, own.brake_bias]).toEqual([d.accel_lock, d.decel_lock, d.preload_nm, coupe.transmission.final_drive, coupe.steering.max_angle_deg, coupe.brakes.front_bias]);
    expect([1, 2, 3, 4, 5].map(i => own[`gear_${i}`])).toEqual(coupe.transmission.gear_ratios);
  });

  it('keeps gears in order at every setting', () => {
    for (let i = 1; i < 5; i++) expect(KNOBS.find(k => k.id === `gear_${i}`)!.min).toBeGreaterThan(KNOBS.find(k => k.id === `gear_${i + 1}`)!.max);
  });

  it.each([['lowest', 'min'], ['highest', 'max']] as const)('stays a drivable car with everything at its %s', async (_, end) => {
    const sim = await makeSim(flat()), v = sim.vehicle;
    sim.tune(Object.fromEntries(KNOBS.map(k => [k.id, k[end]])));
    expect(v.wheels.every(w => w.grounded)).toBe(true);
    launchTo(sim, 15);
    expect(v.forwardSpeed).toBeGreaterThanOrEqual(15);
    run(sim, 3, () => ({ steer: 0.6, throttle: 0.6 }));
    run(sim, 7, () => ({ handbrake: 1 }));
    expect(v.speed).toBeLessThan(1);
    expect(v.up.y).toBeGreaterThan(0.95);
  });

  it('ready-made setups name real knobs in range', () => {
    for (const p of data.presets) expect(readSetup(p.values)).toMatchObject(p.values);
  });

  it('keeps the gearbox and assist choices when a setup goes on', async () => {
    const sim = await makeSim(flat()), v = sim.vehicle;
    v.transmission.automatic = false; v.steering.assist = true;
    sim.tune({ ...readSetup(), rear_grip: 0.9 });
    expect([v.transmission.automatic, v.steering.assist]).toEqual([false, true]);
  });

  it('brake assist keeps the front wheels turning, and stops about as soon', async () => {
    const stop = async (abs: boolean): Promise<{ slip: number; way: number }> => {
      const sim = await makeSim(flat('wet_asphalt')), v = sim.vehicle;
      v.abs = abs;
      launchTo(sim, 20);
      const from = v.position.z;
      let slip = 0, n = 0;
      run(sim, 8, () => ({ brake: v.forwardSpeed > 0.3 ? 1 : 0, clutch: 1 }), () => { if (v.forwardSpeed > 5) { slip += -v.wheels[0].slipRatio; n++; } });
      return { slip: slip / n, way: from - v.position.z };
    };
    const [off, on] = [await stop(false), await stop(true)];
    expect(off.slip).toBeGreaterThan(0.6);
    expect(on.slip).toBeLessThan(0.3);
    expect(on.way).toBeLessThan(off.way * 1.05);
  });
});
