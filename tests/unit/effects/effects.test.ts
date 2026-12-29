import { describe, expect, it } from 'vitest';
import { soundState } from '../../../src/audio/VehicleAudio';
import { ParticlePool, opacity, type Particle } from '../../../src/effects/ParticlePool';
import { slideStrength } from '../../../src/effects/slide';
import { flat, launchTo, makeSim, run } from '../../support/sim';

const puff = (life = 1): Particle => ({ x: 0, y: 0, z: 0, vx: 1, vy: 1, vz: 0, size: 1, growth: 1, age: 0, life, alpha: 0.5, color: [1, 2, 3], ground: 0, sunlit: 1 });

describe('ParticlePool', () => {
  it('never grows: a full pool reuses its oldest particle', () => {
    const pool = new ParticlePool(3);
    for (let i = 1; i <= 4; i++) pool.add({ ...puff(), life: i });
    expect(pool.particles.map(p => p.life)).toEqual([4, 2, 3]);
  });
  it('starts empty, and a puff fades out and dies', () => {
    const pool = new ParticlePool(2);
    expect(pool.particles.every(p => opacity(p) === 0)).toBe(true);
    pool.add(puff());
    pool.step(0.2);
    const early = opacity(pool.particles[0]);
    pool.step(0.5);
    expect(early).toBeGreaterThan(opacity(pool.particles[0]));
    pool.step(0.5);
    expect(opacity(pool.particles[0])).toBe(0);
  });
});

describe('smoke shading', () => {
  it('darkens a puff behind another one, seen from the sun, and leaves the front one bright', () => {
    const pool = new ParticlePool(8);
    pool.add({ ...puff(), age: 0.2 });
    pool.add({ ...puff(), age: 0.2, y: 2 });
    for (let i = 0; i < 40; i++) pool.shade({ x: 0, y: 1, z: 0 });
    expect(pool.particles[0].sunlit).toBeLessThan(0.9);
    expect(pool.particles[1].sunlit).toBeCloseTo(1, 5);
  });
});

describe('sliding tires', () => {
  const most = async (surface: string, driver: { throttle?: number; steer?: number; handbrake?: number }) => {
    const sim = await makeSim(flat(surface));
    launchTo(sim, 14);
    run(sim, 0.6, () => ({ throttle: 0.2 }));
    let slide = 0, squeal = 0, wet = 0, loose = 0;
    run(sim, 0.8, () => driver, s => {
      const sound = soundState(s.vehicle);
      slide = Math.max(slide, ...s.vehicle.wheels.map(w => slideStrength(s.vehicle, w)));
      squeal = Math.max(squeal, sound.squeal); wet = Math.max(wet, sound.wet); loose = Math.max(loose, sound.loose);
    });
    return { slide, squeal, wet, loose };
  };
  it('are quiet and smokeless when rolling, loud and smoking when locked', async () => {
    expect((await most('asphalt', { throttle: 0.2 })).slide).toBe(0);
    const locked = await most('asphalt', { steer: 1, handbrake: 1 });
    expect(locked.slide).toBeGreaterThan(0.8);
    expect(locked.squeal).toBeGreaterThan(0.8);
  });
  it('make the sound of the ground they are on', async () => {
    const gravel = await most('gravel', { handbrake: 1 }), wet = await most('wet_asphalt', { handbrake: 1 });
    expect([gravel.squeal, gravel.wet, wet.squeal, wet.loose]).toEqual([0, 0, 0, 0]);
    expect(gravel.loose).toBeGreaterThan(0.5);
    expect(wet.wet).toBeGreaterThan(0.5);
  });
  it('are silent when the car stands still', async () => {
    const { squeal, wet, loose } = soundState((await makeSim()).vehicle);
    expect([squeal, wet, loose]).toEqual([0, 0, 0]);
  });
});
