import { describe, expect, it } from 'vitest';
import sandbox from '../../../src/data/world_sandbox.json';
import kinds from '../../../src/data/scenery.json';
import { hidesLandmark, plantGroves, roadPosts, roadsideGrass, tightCorners } from '../../../src/physics/Scenery';
import { SurfaceQuery } from '../../../src/physics/SurfaceQuery';
import { bush, broadleaf, cedar, grass, post, rail, rock } from '../../../src/rendering/plantShapes';
import { makeSim, run } from '../../support/sim';

const surfaces = new SurfaceQuery(sandbox), plants = plantGroves(sandbox, surfaces);

describe('scenery', () => {
  it('grows plenty of every kind, the same each time', () => {
    for (const kind of ['cedar', 'broadleaf', 'bush', 'rock']) expect(plants.filter(p => p.kind === kind).length, kind).toBeGreaterThan(100);
    expect(plantGroves(sandbox, surfaces)).toEqual(plants);
  });

  it('keeps plants off roads, pads and the inside of tight corners', () => {
    const corners = tightCorners(surfaces);
    expect(corners.length).toBeGreaterThan(5);
    for (const p of plants) {
      expect(surfaces.roadGap(p.x, p.z)).toBeGreaterThanOrEqual(kinds.kinds[p.kind].road_gap_m);
      expect(surfaces.onAnyPad(p.x, p.z)).toBe(false);
      if (kinds.kinds[p.kind].tall) for (const c of corners) expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeGreaterThanOrEqual(c.radius);
    }
  });

  it('leaves the landmarks in view from the road', () => {
    const seen = sandbox.buildings.flatMap(b => 'seen_from' in b ? b.seen_from! : []);
    expect(seen.length).toBeGreaterThan(5);
    for (const [x, z] of seen) expect(surfaces.roadGap(x, z), `${x}, ${z}`).toBeLessThan(8);
    for (const p of plants) if (kinds.kinds[p.kind].tall) expect(hidesLandmark(sandbox, p.x, p.z)).toBe(false);
  });

  it('grows grass along the roads, none on them', () => {
    const g = roadsideGrass(sandbox, surfaces), tufts = g.length / 7;
    expect(tufts).toBeGreaterThan(20000);
    for (let i = 0; i < tufts; i += 23) {
      const [x, y, z] = g.subarray(i * 7, i * 7 + 3);
      expect(surfaces.roadGap(x, z), `${x}, ${z}`).toBeGreaterThan(-0.15); // measured in half-meter squares
      expect(surfaces.onAnyPad(x, z)).toBe(false);
      expect(y).toBeCloseTo(surfaces.height(x, z), 3);
    }
  });

  it('stands marker posts beside the roads, never on one', () => {
    const posts = roadPosts(sandbox, surfaces);
    expect(posts.length).toBeGreaterThan(150);
    for (const p of posts) expect(surfaces.roadGap(p.x, p.z)).toBeGreaterThan(0.5);
  });

  it('stops a car at a tree trunk', async () => {
    const sim = await makeSim(sandbox), v = sim.vehicle;
    const tree = plants.find(p => p.kind === 'cedar' && surfaces.normal(p.x, p.z)[1] > 0.995 && !plants.some(o => o !== p && o.solid > 0 && Math.abs(o.x - p.x) < 3 && o.z > p.z && o.z < p.z + 14))!;
    v.reset(tree.x, tree.z + 9, 0);
    let worst = 0;
    run(sim, 6, () => ({ throttle: 1 }), s => { worst = Math.max(worst, s.physics.impactForce); });
    expect(worst).toBeGreaterThan(5000);
  });

  it('draws sound shapes, with fewer triangles far away', () => {
    for (const make of [cedar, broadleaf, bush, rock]) {
      const [near, far] = [make(3, true), make(3, false)];
      expect(far.indices.length).toBeLessThan(near.indices.length * 0.6);
      expect(near.indices.length / 3).toBeLessThan(500);
      for (const s of [near, far, post(), rail(), grass(3)]) {
        const n = s.positions.length / 3;
        expect([...s.positions, ...s.normals, ...s.uvs, ...s.colors].every(Number.isFinite)).toBe(true);
        expect([s.normals.length / 3, s.uvs.length / 2, s.colors.length / 4]).toEqual([n, n, n]);
        expect(Math.max(...s.indices)).toBeLessThan(n);
      }
    }
  });
});
