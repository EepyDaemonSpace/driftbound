// Most players start on a keyboard, so slides must be catchable with on/off keys at ordinary reaction times.
import { describe, expect, it } from 'vitest';
import type { Simulation } from '../../../src/app/Simulation';
import { readSettings } from '../../../src/core/Settings';
import { deg, keyboard, launchTo, makeSim, type Keys } from '../../support/keys';

interface Player { reaction: number; anticipation: number; handbrakeSteps: number; liftAngle: number }

/** Drives 8 s at a 28 degree left drift, seeing the car `reaction` steps late. */
function drive(sim: Simulation, p: Player): { drifting: number; spun: boolean } {
  const keys = keyboard(), seen: number[] = [];
  let drifting = 0, spun = false;
  for (let i = 0; i < 480; i++) {
    seen.push(deg(sim.vehicle.driftAngle));
    const at = (back: number): number => seen[Math.max(0, seen.length - 1 - back)];
    const angle = at(p.reaction), rate = (angle - at(p.reaction + 3)) * 20, want = 28 - angle - p.anticipation * rate;
    if (i < p.handbrakeSteps) keys.step(sim, { left: true, hand: true });
    else keys.step(sim, { left: want > 8, right: want < -8, gas: angle < p.liftAngle });
    if (i > 60 && sim.detector.state === 'drift') drifting++;
    spun ||= sim.detector.state === 'spin';
  }
  return { drifting: drifting / 419, spun };
}

/** Three speeds, a short and a long handbrake pull, an early and a late lift: 12 drives. */
async function drives(reaction: number, anticipation: number, assist = false): Promise<{ spins: number; drifting: number }> {
  let spins = 0, drifting = 0;
  for (const speed of [14, 18, 23]) for (const handbrakeSteps of [10, 18]) for (const liftAngle of [45, 65]) {
    const sim = await makeSim();
    sim.vehicle.steering.assist = assist;
    launchTo(sim, speed);
    const result = drive(sim, { reaction, anticipation, handbrakeSteps, liftAngle });
    if (result.spun) spins++;
    drifting += result.drifting / 12;
    sim.dispose();
  }
  return { spins, drifting };
}

describe('keyboard drifting without the assist', () => {
  // The first car, "too hard to control", spun in all 12 drives at 0.2 s and at 0.25 s.
  it.each([[0.15, 9, 0.4], [0.2, 12, 0.3], [0.25, 15, 0.3]])('never spins and mostly drifts with a %f s reaction', async (_, reaction, anticipation) => {
    const { spins, drifting } = await drives(reaction, anticipation);
    expect(spins).toBe(0);
    expect(drifting).toBeGreaterThan(0.6);
  });
});

/** Largest angle, degrees, over 5 s of gas and full left, then `after` from when the player, 0.25 s late, sees a slide. */
async function ordinary(speed: number, after: (angle: number) => Keys): Promise<number> {
  const sim = await makeSim(), keys = keyboard(), seen: number[] = [];
  sim.vehicle.steering.assist = readSettings().assist;
  launchTo(sim, speed);
  let slid = false, most = 0;
  for (let i = 0; i < 300; i++) {
    seen.push(deg(sim.vehicle.driftAngle));
    const angle = seen[Math.max(0, i - 15)];
    slid ||= angle > 15;
    keys.step(sim, slid ? after(angle) : { left: true, gas: true });
    most = Math.max(most, Math.abs(deg(sim.vehicle.driftAngle)));
  }
  sim.dispose();
  return most;
}

describe('an ordinary keyboard player, with the settings the game starts with', () => {
  const speeds = [10, 12, 14, 16, 18, 20, 23, 28];

  it.each(speeds)('does not spin at %i m/s after letting go of the keys', async speed => {
    expect(await ordinary(speed, () => ({}))).toBeLessThan(85);
  });

  it.each(speeds)('does not spin at %i m/s, either way, after lifting and holding the opposite key', async speed => {
    expect(await ordinary(speed, angle => ({ right: angle > 5 }))).toBeLessThan(85);
  });

  it('still drifts for long when steering with care: the assist does not end slides', async () => {
    const { spins, drifting } = await drives(12, 0.3, readSettings().assist);
    expect(spins).toBe(0);
    expect(drifting).toBeGreaterThan(0.6);
  });

  it.each(speeds)('can still start a slide at %i m/s with gas alone', async speed => {
    expect(await ordinary(speed, () => ({ left: true, gas: true }))).toBeGreaterThan(25);
  });
});

/** Drives `script`, then `after` from when the player, 0.25 s late, sees a drift. Angles in degrees, `last` at the end. */
async function start(speed: number, script: (t: number) => Keys, after?: (angle: number) => Keys): Promise<{ drifted: boolean; most: number; last: number }> {
  const sim = await makeSim(), keys = keyboard(), seen: { angle: number; drift: boolean }[] = [];
  sim.vehicle.steering.assist = readSettings().assist;
  launchTo(sim, speed);
  let caught = false;
  for (let i = 0; i < 330; i++) {
    const angle = deg(sim.vehicle.driftAngle), was = seen[Math.max(0, i - 15)];
    seen.push({ angle, drift: sim.detector.state === 'drift' });
    caught ||= !!was?.drift;
    keys.step(sim, caught && after ? after(was.angle) : script(i / 60));
  }
  sim.dispose();
  return { drifted: seen.some(s => s.drift), most: Math.max(...seen.map(s => Math.abs(s.angle))), last: Math.abs(seen[seen.length - 1].angle) };
}

const tapped = (t: number): boolean => t % 0.4 < 0.25;
/** A left corner held on part throttle, with the gas released for good after a second. */
const liftOff = (t: number): Keys => ({ left: true, gas: t < 1 && tapped(t) });
/** A flick to the right on the gas, then the left corner on part throttle. */
const feint = (t: number): Keys => t < 0.7 ? { right: true, gas: true } : { left: true, gas: tapped(t) };

describe('starting a drift from weight transfer (GDD 6.9)', () => {
  it.each([20, 22, 24])('slides at %i m/s when the gas is released in a corner, not when it is kept', async speed => {
    expect((await start(speed, liftOff)).drifted).toBe(true);
    expect((await start(speed, t => ({ left: true, gas: tapped(t) }))).drifted).toBe(false);
  });

  it.each([22, 26, 30])('slides at %i m/s after a flick the other way, not without it', async speed => {
    expect((await start(speed, feint)).drifted).toBe(true);
    expect((await start(speed, t => ({ left: true, gas: tapped(t) }))).drifted).toBe(false);
  });

  it.each([16, 18, 20, 22, 24, 26, 28, 30])('straightens up from either at %i m/s after letting go or steering against it', async speed => {
    for (const script of [liftOff, feint]) for (const after of [(): Keys => ({}), (angle: number): Keys => ({ right: angle > 5 })]) {
      expect((await start(speed, script, after)).most).toBeLessThan(85);
    }
  });
});
