// GDD 17.1 vehicle tests and the 29.1 gate's stability and steering items, on the real physics.
import { describe, expect, it } from 'vitest';
import { deg, flat, launchTo, makeSim, run } from '../../support/sim';
import type { CourseDefinition } from '../../../src/physics/SurfaceQuery';

describe('Vehicle', () => {
  it('rests still and level on its springs', async () => {
    const sim = await makeSim(), v = sim.vehicle;
    const start = { ...v.position };
    run(sim, 5);
    expect(Math.hypot(v.position.x - start.x, v.position.z - start.z)).toBeLessThan(0.01);
    expect(v.position.y).toBeCloseTo(v.def.com_height_m, 1);
    expect(v.up.y).toBeGreaterThan(0.999);
    expect(v.wheels.reduce((sum, w) => sum + w.load, 0)).toBeCloseTo(v.def.mass_kg * 9.81, -2);
  });

  it('reaches 100 km/h from rest in a sports car time', async () => {
    const sim = await makeSim();
    let at = 0;
    run(sim, 12, () => ({ throttle: 1 }), (s, t) => { if (!at && s.vehicle.speed > 27.8) at = t; });
    expect(at).toBeGreaterThan(4);
    expect(at).toBeLessThan(8);
    expect(Math.abs(sim.vehicle.position.x)).toBeLessThan(0.5); // tracks straight
  });

  it('stops from 100 km/h in a believable distance', async () => {
    const sim = await makeSim();
    launchTo(sim, 27.8);
    const from = sim.vehicle.position.z;
    for (let i = 0; i < 600 && sim.vehicle.forwardSpeed > 0.5; i++) run(sim, sim.stepS, () => ({ brake: 1 }));
    const distance = from - sim.vehicle.position.z;
    expect(distance).toBeGreaterThan(32);
    expect(distance).toBeLessThan(55);
  });

  it('reverses when the brake is held from rest', async () => {
    const sim = await makeSim();
    run(sim, 3, () => ({ brake: 1 }));
    expect(sim.vehicle.transmission.gear).toBe(-1);
    expect(sim.vehicle.forwardSpeed).toBeLessThan(-3);
  });

  it.each([5, 12, 22, 32])('turns more with more steering at %i m/s', async speed => {
    const yaw = async (steer: number): Promise<number> => {
      const sim = await makeSim();
      launchTo(sim, speed);
      run(sim, 1.2, () => ({ steer, throttle: 0.15 }));
      return Math.abs(deg(sim.vehicle.yawRate));
    };
    const [none, some, more] = [await yaw(0), await yaw(0.2), await yaw(0.4)];
    expect(none).toBeLessThan(0.5);
    expect(some).toBeGreaterThan(3);
    expect(more).toBeGreaterThan(some);
  });

  it('corners the same to the left and the right', async () => {
    const path = async (side: number): Promise<number[]> => {
      const sim = await makeSim();
      launchTo(sim, 15);
      run(sim, 2, () => ({ steer: side * 0.6, throttle: 0.6 }));
      return [sim.vehicle.position.x * side, sim.vehicle.position.z, sim.vehicle.driftAngle * side];
    };
    const left = await path(-1), right = await path(1);
    left.forEach((value, i) => expect(value).toBeCloseTo(right[i], 1));
  });

  it('lands from a drop and settles without sinking into the ground', async () => {
    const sim = await makeSim(), v = sim.vehicle;
    v.body.setTranslation({ x: 0, y: 2.5, z: 0 }, true);
    let lowest = 9;
    run(sim, 4, () => ({}), s => { lowest = Math.min(lowest, s.vehicle.position.y); });
    expect(lowest).toBeGreaterThan(0.1);
    expect(v.position.y).toBeCloseTo(v.def.com_height_m, 1);
    expect(v.up.y).toBeGreaterThan(0.99);
  });

  it('is stopped by a barrier at speed', async () => {
    const course: CourseDefinition = { ...flat(), barriers: [{ x: 0, z: -150, length: 40, heading_deg: 90 }] };
    const sim = await makeSim(course);
    let farthest = 0, impact = 0;
    run(sim, 10, () => ({ throttle: 1 }), s => {
      farthest = Math.min(farthest, s.vehicle.position.z);
      impact = Math.max(impact, s.physics.impactForce);
    });
    expect(impact).toBeGreaterThan(25000);
    expect(farthest).toBeGreaterThan(-150);
  });

  it('comes back upright and driveable after a rollover reset', async () => {
    const sim = await makeSim(), v = sim.vehicle;
    v.body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
    v.body.setTranslation({ x: 5, y: 1.5, z: 5 }, true);
    run(sim, 3);
    expect(v.stuck).toBe(true);
    sim.reset();
    run(sim, 2, () => ({ throttle: 1 }));
    expect(v.up.y).toBeGreaterThan(0.99);
    expect(v.forwardSpeed).toBeGreaterThan(3);
  });

  it('needs more distance to stop on each looser surface', async () => {
    const stop = async (surface: string): Promise<number> => {
      const sim = await makeSim(flat(surface));
      launchTo(sim, 15);
      const from = sim.vehicle.position.z;
      for (let i = 0; i < 900 && sim.vehicle.forwardSpeed > 0.5; i++) run(sim, sim.stepS, () => ({ brake: 1 }));
      return from - sim.vehicle.position.z;
    };
    const [dry, wet, gravel, grass] = [await stop('asphalt'), await stop('wet_asphalt'), await stop('gravel'), await stop('grass')];
    expect(wet).toBeGreaterThan(dry * 1.1);
    expect(gravel).toBeGreaterThan(dry * 1.1);
    expect(grass).toBeGreaterThan(gravel);
  });
});
