import { describe, expect, it } from 'vitest';
import { engineLoop, layerGains, scrubLoop } from '../../../src/audio/synth';
import { randomFrom } from '../../../src/utils/math';

const RATE = 8000;

describe('made sounds', () => {
  it('stay in range, carry no offset and join end to start without a click', () => {
    for (const loop of [engineLoop(RATE, 2300, 1, 8, randomFrom(1)), engineLoop(RATE, 850, 0, 8, randomFrom(1)), scrubLoop(RATE, randomFrom(1))]) {
      let peak = 0, sum = 0, step = 0;
      loop.forEach((v, i) => { peak = Math.max(peak, Math.abs(v)); sum += v; if (i) step = Math.max(step, Math.abs(v - loop[i - 1])); });
      expect(peak).toBeGreaterThan(0.5);
      expect(peak).toBeLessThanOrEqual(1);
      expect(Math.abs(sum / loop.length)).toBeLessThan(0.05);
      expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThanOrEqual(step);
    }
  });
});

describe('the 2JZ', () => {
  it('sounds strongest at its firing rate, three times a turn, not at a four-cylinder rate', () => {
    const cycles = 16;
    for (const rpm of [1500, 4800]) {
      const loop = engineLoop(RATE, rpm, 1, cycles, randomFrom(1));
      const level = (order: number): number => { // order: times per crank turn; two turns per cycle
        let re = 0, im = 0;
        loop.forEach((v, n) => { const a = 2 * Math.PI * order * 2 * cycles * n / loop.length; re += v * Math.cos(a); im += v * Math.sin(a); });
        return Math.hypot(re, im) / loop.length;
      };
      for (const other of [0.5, 1, 1.5, 2, 2.5, 4]) expect(level(3)).toBeGreaterThan(2 * level(other));
    }
  });
});

describe('layerGains', () => {
  const layers = [1000, 2000, 4000];
  it('plays one layer alone at its own speed and outside the range', () => {
    expect(layerGains(500, layers)).toEqual([1, 0, 0]);
    expect(layerGains(2000, layers)).toEqual([0, 1, 0]);
    expect(layerGains(9000, layers)).toEqual([0, 0, 1]);
  });
  it('keeps the same level between layers', () => {
    for (let rpm = 1000; rpm <= 4000; rpm += 130) expect(layerGains(rpm, layers).reduce((s, g) => s + g, 0)).toBeCloseTo(1, 6);
  });
});
