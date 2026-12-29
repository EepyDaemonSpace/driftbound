import { BoundingBox, Vec3 } from 'playcanvas';
import { describe, expect, it } from 'vitest';
import { Horizon, hides } from '../../../src/rendering/Horizon';

const box = (x: number, y: number, z: number, half: number, tall: number): BoundingBox => new BoundingBox(new Vec3(x, y + tall / 2, z), new Vec3(half, tall / 2, half));
const eye = new Vec3(0, 2, 0), ridge = (h: number, wide = 1e9) => (x: number, z: number): number => (z < -90 && z > -110 && Math.abs(x) < wide ? h : 0);

describe('hills that hide what is behind them', () => {
  it('hides a wood behind a high ridge, but not one that sticks out over it', () => {
    expect(hides(ridge(30), eye, box(0, 0, -250, 45, 16))).toBe(true);
    expect(hides(ridge(30), eye, box(0, 60, -250, 45, 16))).toBe(false);
    expect(hides(ridge(5), eye, box(0, 0, -250, 45, 16))).toBe(false);
  });
  it('shows what can be seen past the end of the ridge, before it, or over flat ground', () => {
    expect(hides(ridge(30, 20), eye, box(0, 0, -250, 45, 16))).toBe(false);
    expect(hides(ridge(30), eye, box(0, 0, -50, 20, 16))).toBe(false);
    expect(hides(() => 0, eye, box(0, 0, -250, 45, 16))).toBe(false);
  });
  it('never hides what the camera is in, or what is near enough for its shadow to show', () => {
    expect(hides(ridge(30), new Vec3(0, 2, -240), box(0, 0, -250, 45, 16))).toBe(false);
    expect(hides(ridge(30), eye, box(0, 0, -250, 45, 16), 300)).toBe(false);
  });
  it('never hides a point the eye can really see, over rough hills', () => {
    const hills = (x: number, z: number): number => 14 * Math.max(0, Math.sin(x * 0.021 + 1) + Math.sin(z * 0.027 + x * 0.004));
    let hidden = 0;
    for (let n = 0; n < 60; n++) {
      const from = new Vec3((n * 37) % 300 - 150, 0, (n * 53) % 300 - 150);
      from.y = hills(from.x, from.z) + 2;
      for (let bx = -400; bx <= 400; bx += 100) for (let bz = -400; bz <= 400; bz += 100) {
        const ground = Math.max(...[-45, 0, 45].flatMap(i => [-45, 0, 45].map(k => hills(bx + i, bz + k)))), b = box(bx, 0, bz, 45, ground + 5);
        if (!hides(hills, from, b)) continue;
        hidden++;
        for (const i of [-45, -20, 0, 20, 45]) for (const k of [-45, -20, 0, 20, 45]) {
          const to = [bx + i, ground + 5, bz + k], far = Math.hypot(to[0] - from.x, to[2] - from.z);
          let seen = true;
          for (let d = 1; d < far && seen; d++) { const t = d / far; seen = hills(from.x + (to[0] - from.x) * t, from.z + (to[2] - from.z) * t) < from.y + (to[1] - from.y) * t; }
          expect(seen).toBe(false);
        }
      }
    }
    expect(hidden).toBeGreaterThan(100);
  });
  it('looks at everything again at once after a jump', () => {
    const horizon = new Horizon(ridge(30), 10), spots = Array.from({ length: 20 }, () => horizon.watch(box(0, 0, -250, 45, 16)));
    horizon.update(eye);
    expect(spots.every(s => s.hidden)).toBe(true);
    horizon.update(new Vec3(0, 2, -150));
    expect(spots.some(s => s.hidden)).toBe(false);
    horizon.update(eye);
    horizon.update(eye, () => false); // looking away and back must not show an old answer
    expect(spots.some(s => s.hidden)).toBe(false);
  });
});
