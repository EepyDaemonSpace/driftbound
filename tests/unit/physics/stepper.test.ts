// GDD 6.3 and the 29.1 gate: the render rate must not change the driving.
import { describe, expect, it } from 'vitest';
import courseData from '../../../src/data/world_test_course.json';
import { PhysicsStepper } from '../../../src/physics/PhysicsStepper';
import { SurfaceQuery } from '../../../src/physics/SurfaceQuery';
import { noInput } from '../../../src/vehicle/Transmission';
import { makeSim } from '../../support/sim';

describe('PhysicsStepper', () => {
  it('drops the time of a long stall instead of replaying it', () => {
    const s = new PhysicsStepper(1 / 60, 5);
    let n = 0;
    s.advance(30, () => n++);
    expect(n).toBe(5);
    s.advance(1 / 60, () => n++);
    expect(n).toBe(6);
    expect(s.alpha).toBeLessThan(0.01);
  });

  it('drives the same path at 30, 60, 144 and uneven frame rates', async () => {
    const drive = async (frame: (i: number) => number): Promise<number[]> => {
      const sim = await makeSim(), stepper = new PhysicsStepper(sim.stepS, 5);
      let steps = 0;
      for (let i = 0; steps < 480; i++) stepper.advance(frame(i), () => {
        if (steps >= 480) return;
        const t = steps++ / 60;
        sim.step({ ...noInput(), throttle: 1, steer: t > 4 ? 0.7 : 0, handbrake: t > 5 && t < 5.4 ? 1 : 0 });
      });
      const p = sim.vehicle.position;
      return [p.x, p.y, p.z, sim.vehicle.driftAngle, sim.scoring.pending, sim.scoring.banked];
    };
    const at60 = await drive(() => 1 / 60);
    expect(Math.abs(at60[0])).toBeGreaterThan(1);
    expect(await drive(() => 1 / 30)).toEqual(at60);
    expect(await drive(() => 1 / 144)).toEqual(at60);
    expect(await drive(i => (i % 7 === 0 ? 0.05 : 0.009))).toEqual(at60);
  });
});

describe('physics cost', () => {
  it('spends under 2 ms on a mean step while drifting', async () => {
    const sim = await makeSim(courseData), input = { ...noInput(), throttle: 0.8, steer: 0.5 };
    for (let i = 0; i < 300; i++) sim.step(input);
    const start = performance.now();
    for (let i = 0; i < 1200; i++) sim.step(input);
    const mean = (performance.now() - start) / 1200;
    console.log(`mean physics step: ${mean.toFixed(3)} ms`);
    expect(mean).toBeLessThan(2);
  });
});

describe('SurfaceQuery', () => {
  const at = new SurfaceQuery(courseData);
  it('finds pads, patches on top of them, roads and the grass around', () => {
    expect(at.at(0, 0)).toBe('asphalt');
    expect(at.at(-42, -42)).toBe('wet_asphalt');
    expect(at.at(-110, 0)).toBe('gravel');
    expect(at.at(20, -100)).toBe('asphalt');
    expect(at.at(-60, -200)).toBe('grass');
  });
  it('rejects a course with an unknown surface', () => {
    expect(() => new SurfaceQuery({ ...courseData, base_surface: 'lava' })).toThrow(/lava/);
  });
});
