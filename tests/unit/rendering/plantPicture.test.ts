import { describe, expect, it } from 'vitest';
import { CUT, shrink } from '../../../src/rendering/plantPicture';

describe('shrinking the plant picture', () => {
  it('keeps as much of it solid at every size, so far trees do not turn bare', () => {
    const size = 64, picture = new Uint8Array(size * size * 4).fill(200);
    for (let i = 0; i < size * size; i++) picture[i * 4 + 3] = i % 5 === 0 ? 255 : 0; // thin needles: a fifth is solid
    const levels = shrink(picture, size, size), solid = (p: Uint8Array): number => p.filter((a, i) => i % 4 === 3 && a >= CUT * 255).length / (p.length / 4);
    expect(levels.map(l => l.length / 4)).toEqual([4096, 1024, 256, 64, 16, 4, 1]);
    for (const l of levels.slice(1, 4)) expect(solid(l)).toBeGreaterThanOrEqual(solid(picture) - 0.01);
    expect(levels.every(l => l[0] === 200)).toBe(true); // the color is untouched
  });

  it('shrinks a picture that is wider than tall down to one pixel', () => {
    expect(shrink(new Uint8Array(8 * 2 * 4).fill(255), 8, 2).map(l => l.length / 4)).toEqual([16, 4, 2, 1]);
  });
});
