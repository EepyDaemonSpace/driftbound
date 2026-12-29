import { describe, expect, it } from 'vitest';
import data from '../../../src/data/gameplay_drift.json';
import sandbox from '../../../src/data/world_sandbox.json';
import { DriftScoring } from '../../../src/gameplay/DriftScoring';
import { Challenge, type ChallengeKind } from '../../../src/gameplay/Challenge';
import { LESSONS, nextLesson } from '../../../src/gameplay/Lessons';
import { progressOf, resultText, unlocked } from '../../../src/gameplay/progress';
import tuning from '../../../src/data/tuning.json';
import words from '../../../src/data/ui_strings.json';
import { plantGroves, roadPosts } from '../../../src/physics/Scenery';
import { SurfaceQuery, type ZoneRoute } from '../../../src/physics/SurfaceQuery';
import { headingOf, makeSim, run } from '../../support/sim';

const DT = 1 / 60, TIERS = { bronze: 100, silver: 200, gold: 400, elite: 800 };
/** 100 m straight along -z from the origin. */
const straight: ZoneRoute = {
  line: [[0, 0, 0], [0, -50, 0], [0, -100, 0]], at: [0, 50, 100], length: 100, halfWidth: 5,
  clips: [{ x: 3, z: -20 }, { x: -3, z: -50 }, { x: 3, z: -80 }], start: { x: 0, z: 0, heading: 0 }, finish: { x: 0, z: -100, heading: 0 }, runUp: { x: 0, z: 30, heading: 0 },
};
const setup = (kind: ChallengeKind = 'drift', tiers = TIERS): { zone: Challenge; s: DriftScoring; go: (x: number, from: number, to: number) => void; stay: (x: number, z: number, seconds: number) => void } => {
  const zone = new Challenge('test', kind, straight, tiers, data.zone), s = new DriftScoring(data.scoring), sample = { speed: 15, angle: 0.7, rearSlip: 3, impact: 0 };
  const at = (x: number, z: number): void => { const factor = zone.update(DT, x, z, s); s.update(DT, 'drift', sample, factor); };
  return {
    zone, s,
    go: (x, from, to) => { const n = Math.round(Math.abs(to - from) / 0.25); for (let i = 0; i <= n; i++) at(x, from + (to - from) * i / n); },
    stay: (x, z, seconds) => { for (let t = 0; t < seconds; t += DT) at(x, z); },
  };
};

describe('Challenge', () => {
  it('scores only what is earned between the lines, open combo included, and keeps the best', () => {
    const { zone, s, go } = setup();
    go(0, 30, 0.3);
    const before = s.pending;
    expect(before).toBeGreaterThan(50);
    expect(zone.running).toBe(false);
    go(0, 0.2, -101);
    expect(zone.result).toMatchObject({ how: 'finished', record: true });
    const { score, tier } = zone.result!;
    expect(score).toBeGreaterThan(TIERS.silver);
    expect(tier).toBe(zone.tierFor(score));
    expect(s.banked).toBeCloseTo(before + score, -1);
    expect(zone.best).toBe(score);
  });

  it('starts only forward, and between the gate posts', () => {
    const a = setup(); a.go(0, -20, 20); expect(a.zone.running).toBe(false);
    const b = setup(); b.go(8, 20, -20); expect(b.zone.running).toBe(false);
    const c = setup(); c.go(3, 20, -20); expect(c.zone.running).toBe(true);
  });

  it('gives nothing for ground already covered, and ends a run that gets nowhere', () => {
    const { zone, s, go, stay } = setup();
    go(0, 5, -40);
    const earned = s.pending;
    go(0, -40, -10); go(0, -10, -39.5);
    expect(s.pending).toBeCloseTo(earned, 6);
    go(0, -39, -39.6); // creeping against something is not moving on
    for (let i = 0; i < 9; i++) stay(0, -40 - i * 0.05, data.zone.stall_s / 8);
    expect(zone.result).toMatchObject({ how: 'stalled', tier: null, record: false });
    expect(zone.best).toBe(0);
  });

  it('ends without a medal when the car leaves the road behind', () => {
    const { zone, go, s } = setup();
    go(0, 5, -60);
    const { banked } = s;
    go(data.zone.corridor_m + 1, -60, -61);
    expect(zone.result).toMatchObject({ how: 'left', tier: null });
    expect(s.banked).toBeGreaterThan(banked); // the points themselves stay
  });

  it('does not start a run when the car is put down past the line', () => {
    const { zone, go } = setup();
    go(0, 20, 10);
    zone.moved(false);
    go(0, -5, -10);
    expect(zone.running).toBe(false);
  });
});

describe('the other kinds', () => {
  it('time: the lower wins, and only a finished run counts', () => {
    const tiers = { bronze: 9, silver: 7, gold: 5, elite: 3 }, { zone, go } = setup('time', tiers);
    go(0, 5, -101); // a quarter meter a step: 6.7 s
    expect(zone.result).toMatchObject({ how: 'finished', tier: 'silver', record: true });
    const { best } = zone;
    expect(best).toBeCloseTo(100 / 0.25 / 60, 0);
    zone.best = 4;
    zone.moved(true);
    go(0, 5, -101);
    expect(zone.result!.record).toBe(false);
    expect(zone.best).toBe(4);
    zone.moved(true);
    go(0, 5, -50); go(30, -50, -51);
    expect(zone.result).toMatchObject({ how: 'left', tier: null });
  });

  it('precision: counts each clipping point once, and only while drifting', () => {
    const { zone, go, s } = setup('precision', { bronze: 1, silver: 2, gold: 3, elite: 4 });
    go(2, 5, -60);
    expect(zone.score(s)).toBe(1); // the second is on the other side
    go(2, -60, -101);
    expect(zone.result).toMatchObject({ score: 2, tier: 'silver' });
    const straightOn = setup('precision');
    for (let z = 5; z > -101; z -= 0.25) { straightOn.s.update(DT, 'grip', { speed: 15, angle: 0, rearSlip: 0, impact: 0 }, 1); straightOn.zone.update(DT, 3, z, straightOn.s); }
    expect(straightOn.zone.result).toMatchObject({ how: 'finished', score: 0, tier: null, record: false });
  });

  it('chain: counts drifts linked in one combo', () => {
    const { zone, s } = setup('chain', { bronze: 2, silver: 3, gold: 4, elite: 5 });
    let z = 2;
    for (let k = 0; k < 3; k++) for (let i = 0; i < 40; i++, z -= 0.25) { zone.update(DT, 0, z, s); s.update(DT, 'drift', { speed: 15, angle: k % 2 ? 0.7 : -0.7, rearSlip: 3, impact: 0 }, 1); }
    expect(s.links).toBe(3);
    expect(zone.score(s)).toBe(3);
  });

  it('hold: starts when asked, keeps the longest drift, and ends on time', () => {
    const area = new Challenge('hold', 'hold', { ...straight, line: [], length: 0, halfWidth: 40, clips: [] }, { bronze: 1, silver: 3, gold: 9, elite: 20 }, data.zone), s = new DriftScoring(data.scoring);
    area.update(DT, 0, 0, s);
    expect(area.running).toBe(false);
    area.begin(s);
    for (let t = 0; t < data.zone.hold_window_s + 1; t += DT) { s.update(DT, t < 4 || (t > 5 && t < 7) ? 'drift' : 'grip', { speed: 15, angle: 0.7, rearSlip: 3, impact: 0 }, 1); area.update(DT, 0, 0, s); }
    expect(area.result).toMatchObject({ how: 'finished', tier: 'silver' });
    expect(area.result!.score).toBeCloseTo(4, 1);
  });

  it('rewards are looks only, a few open from the start, all of them within reach', () => {
    const none = progressOf([null, null], 0), all = progressOf(sandbox.challenges.map(() => 'elite' as const), sandbox.landmarks.length);
    for (const list of [tuning.paints, tuning.rims]) {
      expect(list.filter(i => unlocked((i as { needs?: object }).needs, none)).length).toBeGreaterThan(2);
      expect(list.every(i => unlocked((i as { needs?: object }).needs, all))).toBe(true);
    }
    expect(progressOf(['bronze', null, 'elite', 'gold'], 3)).toEqual({ medals: 3, golds: 2, found: 3 });
    expect(resultText('time', 65.04, words)).toBe('1:05.0');
  });
});

describe('the sandbox challenges', () => {
  const surfaces = new SurfaceQuery(sandbox), zone = surfaces.routes[0];

  it('runs forward along its road, with rising medal scores and room for the gates', () => {
    expect(zone.length).toBeGreaterThan(400);
    expect(zone.length).toBeLessThan(800);
    for (const { kind, tiers: t } of sandbox.challenges) { const marks = [t.bronze, t.silver, t.gold, t.elite]; expect(marks).toEqual([...marks].sort((a, b) => (kind === 'time' ? b - a : a - b))); }
    expect(new Set(sandbox.challenges.map(c => c.name)).size).toBe(sandbox.challenges.length); // records are kept by name
    const plants = plantGroves(sandbox, surfaces).filter(k => k.solid > 0), posts = roadPosts(sandbox, surfaces);
    for (const p of surfaces.gatePosts()) {
      expect(surfaces.roadGap(p.x, p.z)).toBeGreaterThan(0.5);
      for (const q of [...plants, ...posts]) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(1);
    }
  });

  it('every clipping point lies on its road, and there are enough for the top medal', () => {
    sandbox.challenges.forEach((c, i) => { if (c.kind === 'precision') {
      const { clips } = surfaces.routes[i];
      expect(clips.length).toBeGreaterThanOrEqual(c.tiers.elite);
      for (const p of clips) expect(surfaces.onAnyRoad(p.x, p.z)).toBe(true);
    } });
  });

  it('goes through the lessons in order', async () => {
    const sim = await makeSim(sandbox);
    expect(words.lessons.length).toBe(LESSONS);
    expect(nextLesson(0, sim)).toBe(0);
    run(sim, 4, () => ({ throttle: 1 }));
    expect(nextLesson(0, sim)).toBe(1);
    expect(nextLesson(LESSONS, sim)).toBe(LESSONS);
  });

  it.each(sandbox.challenges.filter(c => c.kind !== 'hold').map(c => c.name))('%s can be started with one key and finished on grip alone, without hitting anything', async name => {
    const sim = await makeSim(sandbox), v = sim.vehicle, c = sim.challenges.find(q => q.name === name)!, zone = c.route;
    sim.startZone(c);
    expect(surfaces.at(v.position.x, v.position.z)).toBe('asphalt');
    let next = 0, worst = 0;
    run(sim, 230, () => {
      while (next < zone.line.length - 1 && Math.hypot(zone.line[next][0] - v.position.x, zone.line[next][1] - v.position.z) < 9) next++;
      const [x, z] = zone.line[next], turn = Math.atan2(v.position.x - x, v.position.z - z) - headingOf(sim), error = Math.atan2(Math.sin(turn), Math.cos(turn));
      return c.result ? { brake: v.forwardSpeed > 1 ? 1 : 0 } : { steer: Math.max(-1, Math.min(1, -error * 2.2)), throttle: v.forwardSpeed < Math.max(6, 12 - Math.abs(error) * 16) ? 0.4 : 0, brake: v.forwardSpeed > Math.max(6, 12 - Math.abs(error) * 16) + 2 ? 0.4 : 0 };
    }, s => { if (!c.result) worst = Math.max(worst, s.physics.impactForce); });
    expect(c.result).toMatchObject({ how: 'finished' });
    if (c.kind !== 'time') expect(c.result!.tier).toBeNull();
    expect(worst).toBeLessThan(25000);
    sim.startZone();
    expect([sim.zone!.running, sim.zone!.result, sim.zone!.progress]).toEqual([false, null, 0]);
  });
});
