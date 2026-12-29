import type { Simulation } from '../app/Simulation';

/** The first drive's lessons, in order (GDD phase 6): each is over once the player has done it. Their words are `lessons` in ui_strings.json. */
const DONE: ((s: Simulation) => boolean)[] = [
  s => s.vehicle.speed > 11,
  s => s.detector.state === 'drift',
  s => s.scoring.held > 1.5,
  s => s.scoring.lastResult === 'banked' && s.scoring.banked > 0,
  s => s.challenges.some(c => c.running),
];
export const LESSONS = DONE.length;

/** The number of lessons finished after this step, given the number before it. */
export const nextLesson = (done: number, sim: Simulation): number => (DONE[done]?.(sim) ? done + 1 : done);
