// Most players start on a keyboard, so slides must be catchable with on/off keys at ordinary reaction times.
import { describe, expect, it } from 'vitest';
import type { Simulation } from '../../../src/app/Simulation';
import { deg, keyboard, launchTo, makeSim } from '../../support/keys';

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
