import { describe, expect, it } from 'vitest';
import sandbox from '../../../src/data/world_sandbox.json';
import testCourse from '../../../src/data/world_test_course.json';
import { plantGroves, roadPosts } from '../../../src/physics/Scenery';
import { SurfaceQuery, type CourseDefinition } from '../../../src/physics/SurfaceQuery';
import { retainingWall, signFrames } from '../../../src/rendering/buildingShapes';
import { headingOf, makeSim, run } from '../../support/sim';

const surfaces = new SurfaceQuery(sandbox), plants = plantGroves(sandbox, surfaces);
const sane = (m: { positions: number[]; normals: number[]; indices: number[] }): void => {
  expect([...m.positions, ...m.normals].every(Number.isFinite)).toBe(true);
  expect(Math.max(...m.indices)).toBeLessThan(m.positions.length / 3);
};

describe('route signs', () => {
  const signs = surfaces.signs, names = new Set(sandbox.landmarks.map(l => l.name));
  const sign = (road: string, x: number, z: number, dir: number): Record<string, string> =>
    Object.fromEntries(signs[sandbox.signs.findIndex(s => s.road === road && s.at[0] === x && s.at[1] === z && s.dir === dir)].rows.map(r => [r.name, r.arrow]));

  it('point the way the roads really go', () => {
    expect(sign('garage_connector', 0, -45, 1)).toEqual({ 'Technical Hill': 'right', 'Practice Yard': 'left' }); // north out of the garage, east to the hill
    expect(sign('valley_loop', 112, -50, 1)).toEqual({ 'Radio Tower': 'ahead', 'Technical Hill': 'left' });
    expect(sign('valley_loop', 112, -50, -1)).toEqual({ 'Driftbound Garage': 'ahead', 'Technical Hill': 'right' });
  });

  it('name real places, two or more to a sign, each its own way', () => {
    expect(signs.length).toBe(sandbox.signs.length);
    for (const s of signs) {
      expect(s.rows.length).toBeGreaterThan(1);
      expect(new Set(s.rows.map(r => r.arrow)).size, JSON.stringify(s.rows)).toBe(s.rows.length);
      for (const r of s.rows) expect(names.has(r.name)).toBe(true);
    }
  });

  it('lead to every landmark that a road sign can help find', () => {
    const named = new Set(signs.flatMap(s => s.rows.map(r => r.name)));
    expect([...names].filter(n => !named.has(n))).toEqual([]);
  });

  it('stand beside the road, clear of plants, posts and walls', () => {
    const posts = roadPosts(sandbox, surfaces);
    for (const s of signs) {
      expect(surfaces.roadGap(s.x, s.z)).toBeGreaterThan(1.5);
      expect(surfaces.roadGap(s.x, s.z)).toBeLessThan(3);
      expect(surfaces.onAnyPad(s.x, s.z)).toBe(false);
      for (const p of [...plants, ...posts]) expect(Math.hypot(p.x - s.x, p.z - s.z)).toBeGreaterThan(1.5);
    }
  });

  it('turn down a sign whose road goes nowhere', () => {
    const wrong = { ...sandbox, signs: [{ road: 'garage_connector', at: [0, -45], dir: 1, to: [['yard', 'no_such_road']] }] } as CourseDefinition;
    expect(() => new SurfaceQuery(wrong)).toThrow(/no_such_road/);
  });

  it('are sound shapes', () => { sane(signFrames(signs).mesh); });
});

describe('retaining walls', () => {
  const { walls } = surfaces;

  it('hold back steep banks, and only those', () => {
    const meters = walls.reduce((sum, w) => sum + w.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - w[i].x, p.z - w[i].z), 0), 0);
    expect(meters).toBeGreaterThan(150);
    expect(meters).toBeLessThan(500);
    for (const w of walls) expect(Math.max(...w.map(p => p.top - surfaces.height(p.x, p.z)))).toBeGreaterThan(0.8);
    expect(new SurfaceQuery(testCourse).walls).toEqual([]);
  });

  it('leave room beside every road, and keep off pads, barriers, gates and signs', () => {
    const others = [...surfaces.barrierPieces(), ...surfaces.gatePosts(), ...surfaces.signs];
    for (const p of walls.flat()) {
      expect(surfaces.roadGap(p.x, p.z), `${p.x}, ${p.z}`).toBeGreaterThan(3);
      expect(surfaces.roadGap(p.backX, p.backZ)).toBeGreaterThan(3);
      expect(surfaces.onAnyPad(p.x, p.z)).toBe(false);
      for (const o of others) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThan(1);
    }
  });

  it('meet the hill at the back, so there is no gap to look into', () => {
    for (const p of walls.flat()) expect(p.top - surfaces.height(p.backX, p.backZ)).toBeLessThan(0.35);
  });

  it('have no plant growing through them', () => {
    for (const p of walls.flat()) for (const o of plants) expect(Math.hypot(o.x - (p.x + p.backX) / 2, o.z - (p.z + p.backZ) / 2)).toBeGreaterThan(1.9);
  });

  it('are sound shapes', () => { for (const w of walls) sane(retainingWall(w).mesh); });

  it('stop a car that slides into them', async () => {
    const sim = await makeSim(sandbox), v = sim.vehicle, w = [...walls].sort((a, b) => b.length - a.length)[0], p = w[w.length >> 1], dx = p.backX - p.x, dz = p.backZ - p.z, d = Math.hypot(dx, dz);
    const past = (x: number, z: number): number => ((x - p.x) * dx + (z - p.z) * dz) / d;
    v.reset(p.x - dx / d * 7, p.z - dz / d * 7, Math.atan2(-dx, -dz));
    expect(Math.cos(headingOf(sim) - Math.atan2(-dx, -dz))).toBeGreaterThan(0.99);
    let worst = 0, furthest = -Infinity;
    run(sim, 4, () => ({ throttle: 1 }), s => { worst = Math.max(worst, s.physics.impactForce); furthest = Math.max(furthest, past(v.position.x, v.position.z)); });
    expect(worst).toBeGreaterThan(5000);
    expect(furthest).toBeLessThan(0);
  });
});
