import { describe, expect, it } from 'vitest';
import { HAZE, SKY_FLOOR, skyPicture } from '../../../src/rendering/skyColors';

describe('sky picture', () => {
  const w = 256, h = 64, sun = [0.6, 0.64, 0.48] as const, p = skyPicture(w, h, sun), at = (i: number, j: number): number[] => [...p.slice((j * w + i) * 4, (j * w + i) * 4 + 3)];

  it('meets the haze at the horizon all the way around', () => {
    const j = Math.floor(-SKY_FLOOR / (1 - SKY_FLOOR) * (h - 1));
    for (let i = 0; i < w; i += 8) at(i, j).forEach((v, c) => expect(Math.abs(v - HAZE[c] * 255)).toBeLessThan(6));
  });

  it('shines white at the sun and is blue somewhere overhead', () => {
    const i = Math.round(Math.atan2(sun[2], sun[0]) / 2 / Math.PI * w), j = Math.round((sun[1] - SKY_FLOOR) / (1 - SKY_FLOOR) * (h - 1));
    expect(Math.min(...at(i, j))).toBeGreaterThan(225);
    let blue = 0;
    for (let k = 0; k < w; k++) { const [r, , b] = at(k, Math.floor(h * 0.6)); if (b - r > 60) blue++; }
    expect(blue).toBeGreaterThan(w * 0.2);
    expect(blue).toBeLessThan(w * 0.95); // the rest is cloud
  });
});
