import { describe, expect, it } from 'vitest';
import { bumps, normalPixels } from '../../../src/rendering/surfaceMaps';
import { randomFrom } from '../../../src/utils/math';

const pixel = (p: Uint8Array, i: number): number[] => [...p.slice(i * 4, i * 4 + 4)];

describe('surface maps', () => {
  it('flat height gives normals pointing straight out', () => {
    expect(pixel(normalPixels(new Float32Array(16).fill(0.5), 4, 3), 5)).toEqual([128, 128, 255, 255]);
  });

  it('a rising slope leans the normal back down the slope', () => {
    const height = Float32Array.from({ length: 64 }, (_, i) => (i % 8) / 8);
    const [r, g] = pixel(normalPixels(height, 8, 1), 8 * 3 + 3);
    expect(r).toBeLessThan(128);
    expect(g).toBe(128);
  });

  it('bumps fill the range from 0 to 1 and repeat for the same seed', () => {
    const a = bumps(16, 2, randomFrom(7)), b = bumps(16, 2, randomFrom(7));
    expect([Math.min(...a), Math.max(...a)]).toEqual([0, 1]);
    expect(a).toEqual(b);
  });
});
