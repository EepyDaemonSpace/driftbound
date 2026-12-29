import { describe, expect, it } from 'vitest';
import sandbox from '../../../src/data/world_sandbox.json';
import testCourse from '../../../src/data/world_test_course.json';
import { SurfaceQuery, type CourseDefinition } from '../../../src/physics/SurfaceQuery';
import { DEG, clamp } from '../../../src/utils/math';
import { headingOf, makeSim, run } from '../../support/sim';

const COURSES: [string, CourseDefinition][] = [['test course', testCourse], ['sandbox', sandbox]];

/** A careful driver's run along a road, once round if it is a loop. Returns the lap time, seconds spent wholly off the road, and the hardest knock. */
async function lap(course: CourseDefinition, limit: number, road = 0): Promise<{ done: boolean; time: number; off: number; worst: number }> {
  const sim = await makeSim(course), v = sim.vehicle, line = sim.surfaces.roads[road].line, begin = sim.time;
  v.reset(line[0][0], line[0][1], Math.atan2(line[0][0] - line[1][0], line[0][1] - line[1][1]));
  let next = 0, off = 0, worst = 0, time = 0;
  run(sim, limit, () => {
    if (next >= line.length) return { brake: v.forwardSpeed > 1 ? 1 : 0 };
    while (next < line.length && Math.hypot(line[next][0] - v.position.x, line[next][1] - v.position.z) < 9) next++;
    const [x, z] = line[next % line.length];
    const turn = Math.atan2(-(x - v.position.x), -(z - v.position.z)) - headingOf(sim), error = Math.atan2(Math.sin(turn), Math.cos(turn));
    const goal = clamp(14 - Math.abs(error) * 18, 6, 14);
    time = sim.time - begin;
    return { steer: clamp(-error * 2.2, -1, 1), throttle: v.forwardSpeed < goal ? 0.35 : 0, brake: v.forwardSpeed > goal + 2 ? 0.4 : 0 };
  }, s => { worst = Math.max(worst, s.physics.impactForce); if (s.vehicle.wheels.every(w => w.surface === 'grass')) off += s.stepS; });
  return { done: next >= line.length, time, off, worst };
}

describe.each(COURSES)('%s', (name, course) => {
  const surfaces = new SurfaceQuery(course);

  it('keeps every barrier and building off the roads', () => {
    for (const b of course.barriers) for (let s = -0.5; s <= 0.5; s += 0.05) {
      const x = b.x + Math.sin(b.heading_deg * DEG) * b.length * s, z = b.z + Math.cos(b.heading_deg * DEG) * b.length * s;
      expect(surfaces.at(x, z), `barrier at ${b.x}, ${b.z}`).toBe('grass');
    }
    for (const b of course.blocks ?? []) for (let u = -0.5; u <= 0.5; u += 0.1) for (let w = -0.5; w <= 0.5; w += 0.1) {
      expect(surfaces.onAnyRoad(b.x + u * b.width, b.z + w * b.depth), b.name).toBe(false);
    }
  });

  it('can be lapped on the road without hitting anything', async () => {
    const { done, off, worst, time } = await lap(course, 200);
    expect(done).toBe(true);
    expect(off).toBe(0);
    expect(worst).toBeLessThan(25000);
    if (name === 'sandbox') { // GDD 4.4: the Valley Loop is two to three minutes of relaxed driving
      expect(time).toBeGreaterThan(120);
      expect(time).toBeLessThan(180);
    }
  });
});

describe('sandbox', () => {
  const surfaces = new SurfaceQuery(sandbox);

  it('joins garage, yard and loop: both ends of every open road lie on a pad or another road', () => {
    for (const r of surfaces.roads.filter(road => !road.closed)) for (const [x, z] of [r.line[0], r.line[r.line.length - 1]]) {
      expect(surfaces.onAnyPad(x, z) || surfaces.onAnyRoad(x, z, r), `road end at ${x}, ${z}`).toBe(true);
    }
  });

  it('keeps the loop on one surface all the way across', () => {
    const { line } = surfaces.roads[0];
    for (const [x, z] of line) expect(surfaces.at(x, z)).toBe('asphalt');
  });

  it('puts a lost car on the nearest road, facing the way it was going, and one in the yard back in the yard', async () => {
    const sim = await makeSim(sandbox), v = sim.vehicle;
    for (const heading of [Math.PI / 2, -Math.PI / 2]) {
      v.reset(60, -20, heading);
      sim.recover();
      expect(surfaces.onAnyRoad(v.position.x, v.position.z)).toBe(true);
      expect(Math.cos(headingOf(sim) - heading)).toBeGreaterThan(0.9);
    }
    v.reset(-130, 100, 0);
    sim.recover();
    expect([v.position.x, v.position.z]).toEqual([-130, 95]);
    sim.reset();
    expect([v.position.x, v.position.z]).toEqual([0, 42]);
  });

  it.each(['touge', 'forest_sweep', 'service_road', 'ridge_run', 'ridge_descent'])('%s can be driven end to end without leaving it, and is narrower than the loop', async name => {
    const i = sandbox.roads.findIndex(r => r.name === name), { done, off, worst } = await lap(sandbox, 160, i);
    expect(done).toBe(true);
    expect(off).toBe(0);
    expect(worst).toBeLessThan(25000);
    expect(sandbox.roads[i].width).toBeLessThan(sandbox.roads[0].width);
  });

  it('drives on the same hills it draws', async () => {
    const sim = await makeSim(sandbox), t = surfaces.terrain!, down = { x: 0, y: -1, z: 0 };
    let high = 0;
    // Off the grid lines: Rapier lets a ray that runs exactly down one slip through.
    for (let x = -850.01; x < 420; x += 17.3) for (let z = -500.013; z < 190; z += 13.7) {
      const h = t.at(x, z), hit = sim.physics.castGround({ x, y: 100, z }, down, 200)!;
      if (sim.plants.some(p => Math.hypot(p.x - x, p.z - z) < p.solid + 0.1) || surfaces.nearWall(x, z, 0.5)) continue;
      if (sandbox.blocks.some(b => Math.abs(x - b.x) <= b.width / 2 + 1 && Math.abs(z - b.z) <= b.depth / 2 + 1)) continue;
      high = Math.max(high, h);
      if (100 - hit.distance - h < 0.8 || 100 - hit.distance - h > 1) expect(100 - hit.distance, `${x}, ${z}`).toBeCloseTo(h, 2); // else a barrier's top
    }
    expect(high).toBeGreaterThan(20);
  });

  it('keeps roads level across, gentle along, and flat pads flat', () => {
    for (const r of surfaces.roads) for (let i = 1; i < r.line.length - 1; i++) {
      const [x, z] = r.line[i], a = r.line[i - 1], b = r.line[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len, w = r.halfWidth * 0.95;
      expect(Math.abs(surfaces.height(x + nx * w, z + nz * w) - surfaces.height(x - nx * w, z - nz * w)) / (2 * w), `tilt at ${x}, ${z}`).toBeLessThan(0.08);
      expect(Math.abs(surfaces.height(b[0], b[1]) - surfaces.height(a[0], a[1])) / len, `climb at ${x}, ${z}`).toBeLessThan(0.2);
    }
    for (const p of sandbox.pads) for (const i of [-0.5, 0, 0.5]) for (const k of [-0.5, 0, 0.5]) expect(surfaces.height(p.x + i * p.width, p.z + k * p.depth)).toBeCloseTo((p as { height?: number }).height ?? 0, 4);
    for (const [x, z] of sandbox.cones) expect(surfaces.onAnyPad(x, z)).toBe(true); // cones are placed at height 0
  });

  it('lays paint on the ground, neither above nor below it', () => {
    const flat = [80, 0.03, -200, 140, 0.03, -210, 100, 0.03, -140], { positions: p, indices } = surfaces.terrain!.drape(flat, [0, 1, 2]);
    let area = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => p.slice(indices[i + k] * 3, indices[i + k] * 3 + 3)), mid = [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3);
      expect(mid[1] - surfaces.height(mid[0], mid[2])).toBeCloseTo(0.03, 4);
      area += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2;
    }
    expect(area).toBeCloseTo(Math.abs(60 * 60 - 20 * -10) / 2, 1);
  });

  it('keeps a car driven flat out across country on the ground and on the map', async () => {
    const sim = await makeSim(sandbox), v = sim.vehicle, b = sandbox.bounds;
    for (let k = 0; k < 8; k++) {
      v.reset(-20, -100, k * Math.PI / 4);
      run(sim, 25, () => ({ throttle: 1 }), () => {
        const p = v.position;
        expect(p.x > b.min_x && p.x < b.max_x && p.z > b.min_z && p.z < b.max_z, `left the map at ${p.x}, ${p.z}`).toBe(true);
        expect(p.y - surfaces.height(p.x, p.z), `under the ground at ${p.x}, ${p.z}`).toBeGreaterThan(0);
      });
    }
  });

  it('puts the car back level with the slope it stands on', async () => {
    const sim = await makeSim(sandbox), v = sim.vehicle;
    v.reset(170, -115, 0);
    sim.recover();
    const y = v.position.y;
    run(sim, 0.5, () => ({ brake: 1 }));
    expect(surfaces.onAnyRoad(v.position.x, v.position.z)).toBe(true);
    expect(Math.abs(v.position.y - y)).toBeLessThan(0.15);
    expect(v.wheels.every(w => w.grounded)).toBe(true);
  });

  it('lets a car drive into the garage and stop at the bench', async () => {
    const sim = await makeSim(sandbox), v = sim.vehicle;
    let worst = 0;
    v.reset(0, 40, Math.PI);
    run(sim, 12, () => ({ throttle: v.position.z < 60 && v.forwardSpeed < 4 ? 0.3 : 0, brake: v.position.z > 60 ? 1 : 0, clutch: v.position.z > 60 ? 1 : 0 }), s => { worst = Math.max(worst, s.physics.impactForce); });
    expect(v.position.z).toBeGreaterThan(60);
    expect(v.position.z).toBeLessThan(70);
    expect(worst).toBeLessThan(2000);
  });
});
