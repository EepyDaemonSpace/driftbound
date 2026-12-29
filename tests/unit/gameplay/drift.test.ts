import { describe, expect, it } from 'vitest';
import data from '../../../src/data/gameplay_drift.json';
import { DriftDetector, type DriftSample } from '../../../src/gameplay/DriftDetector';
import { DriftScoring } from '../../../src/gameplay/DriftScoring';
import { DEG } from '../../../src/utils/math';

const DT = 1 / 60;
const sample = (angleDeg: number, over: Partial<DriftSample> = {}): DriftSample => ({ speed: 15, angle: angleDeg * DEG, rearSlip: 3, impact: 0, ...over });

describe('DriftDetector', () => {
  const feed = (d: DriftDetector, s: DriftSample, seconds = 0.5): string => { for (let t = 0; t < seconds; t += DT) d.update(DT, s); return d.state; };

  it('needs angle, speed and rear slip together', () => {
    expect(feed(new DriftDetector(data.detection), sample(30))).toBe('drift');
    expect(feed(new DriftDetector(data.detection), sample(5))).toBe('grip');
    expect(feed(new DriftDetector(data.detection), sample(30, { speed: 3 }))).toBe('grip');
    expect(feed(new DriftDetector(data.detection), sample(30, { rearSlip: 0.4 }))).toBe('grip');
  });

  it('does not flicker between the exit and enter angles', () => {
    const d = new DriftDetector(data.detection);
    feed(d, sample(30));
    for (let i = 0; i < 120; i++) expect(d.update(DT, sample(i % 2 ? 9 : 13))).toBe('drift');
    expect(feed(d, sample(3))).toBe('grip');
  });

  it('reports a spin, and never scores reversing as a drift', () => {
    const d = new DriftDetector(data.detection);
    feed(d, sample(30));
    expect(feed(d, sample(150))).toBe('spin');
    expect(feed(d, sample(60))).toBe('spin');
    expect(feed(d, sample(2))).toBe('grip');
  });

  it('locks out after a hard hit, then recovers', () => {
    const d = new DriftDetector(data.detection);
    expect(d.update(DT, sample(30, { impact: 40000 }))).toBe('impact');
    expect(feed(d, sample(0), 0.3)).toBe('impact');
    expect(feed(d, sample(0), 0.4)).toBe('grip');
  });
});

describe('DriftScoring', () => {
  const feed = (s: DriftScoring, state: 'drift' | 'grip' | 'spin' | 'impact', angle: number, seconds: number, dt = DT): void => {
    for (let i = 0; i < Math.round(seconds / dt); i++) s.update(dt, state, sample(angle), 1);
  };

  it('prefers a controlled angle and speed over extremes', () => {
    const s = new DriftScoring(data.scoring), rate = (deg: number, speed = 15, turn = 0): number => s.rate(speed, deg * DEG, turn * DEG, 1);
    expect(rate(40)).toBeGreaterThan(rate(15));
    expect(rate(40)).toBeGreaterThan(rate(90));
    expect(rate(40, 22)).toBeGreaterThan(rate(40, 8));
    expect(rate(40, 15, 0)).toBeGreaterThan(rate(40, 15, 150));
    expect(s.rate(15, 40 * DEG, 0, 0)).toBe(0);
  });

  it('banks a combo only after the grace period', () => {
    const s = new DriftScoring(data.scoring);
    feed(s, 'drift', 40, 2);
    const pending = s.pending;
    expect(pending).toBeGreaterThan(50);
    feed(s, 'grip', 0, 1);
    expect(s.banked).toBe(0);
    feed(s, 'grip', 0, 0.5);
    expect(s.banked).toBeCloseTo(pending, 6);
    expect(s.pending).toBe(0);
  });

  it('raises the multiplier for a linked drift, up to its cap', () => {
    const s = new DriftScoring(data.scoring);
    feed(s, 'drift', 40, 1);
    expect(s.multiplier).toBe(1);
    feed(s, 'drift', -40, 1);
    expect(s.multiplier).toBe(1.5);
    feed(s, 'grip', 0, 0.4); feed(s, 'drift', -40, 1);
    expect(s.multiplier).toBe(2);
    for (let i = 0; i < 20; i++) feed(s, 'drift', i % 2 ? -40 : 40, 0.2);
    expect(s.multiplier).toBe(data.scoring.max_multiplier);
  });

  it.each(['spin', 'impact'] as const)('loses the open combo on %s and keeps what was banked', state => {
    const s = new DriftScoring(data.scoring);
    feed(s, 'drift', 40, 1); feed(s, 'grip', 0, 2);
    const banked = s.banked;
    feed(s, 'drift', 40, 1); feed(s, state, 40, DT);
    expect([s.pending, s.banked, s.lastResult]).toEqual([0, banked, 'lost']);
  });

  it('gives the same score for the same time at a finer step', () => {
    const coarse = new DriftScoring(data.scoring), fine = new DriftScoring(data.scoring);
    feed(coarse, 'drift', 40, 4); feed(fine, 'drift', 40, 4, DT / 4);
    expect(Math.abs(coarse.pending - fine.pending) / fine.pending).toBeLessThan(0.02);
  });
});
