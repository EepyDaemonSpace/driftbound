import { describe, expect, it } from 'vitest';
import { billows } from '../../../src/effects/smokeMaterial';
import { SURFACES, type SurfaceId } from '../../../src/physics/SurfaceQuery';
import { grainOf, wear } from '../../../src/rendering/groundTextures';
import { randomFrom } from '../../../src/utils/math';

const SIZE = 128;
/** Mean step in brightness between two columns. */
const step = (at: (x: number, y: number) => number, a: number, b: number): number => { let sum = 0; for (let y = 0; y < SIZE; y++) sum += Math.abs(at(a, y) - at(b, y)); return sum / SIZE; };

describe('ground pictures', () => {
  it.each(Object.keys(SURFACES) as SurfaceId[])('%s stays in range and repeats without a seam', id => {
    const { height, tone } = grainOf(id, SIZE), color = [120, 110, 90], worn = wear(id, color, SIZE);
    for (const list of [height, tone]) expect(list.every(v => v >= 0 && v <= 1)).toBe(true);
    expect(tone.some(v => v > 0.6) && tone.some(v => v < 0.5)).toBe(true); // it has detail
    for (const at of [(x: number, y: number) => tone[y * SIZE + x] * 255, (x: number, y: number) => worn[(y * SIZE + x) * 4]]) {
      const inside = Math.max(...Array.from({ length: SIZE - 1 }, (_, x) => step(at, x, x + 1)));
      expect(step(at, SIZE - 1, 0)).toBeLessThanOrEqual(inside * 1.1);
    }
    const mean = [0, 1, 2].map(c => worn.filter((_, i) => i % 4 === c).reduce((sum, v) => sum + v, 0) / SIZE ** 2);
    mean.forEach((m, c) => expect(Math.abs(m / color[c] - 1)).toBeLessThan(0.15)); // about the color it was given
  });

  it('smoke lumps fill the range and repeat', () => {
    const a = billows(32, randomFrom(3));
    expect([a.length, Math.min(...a), Math.max(...a)]).toEqual([32 ** 3, 0, 255]);
    expect(a).toEqual(billows(32, randomFrom(3)));
  });
});
