import { expect, it } from 'vitest';
import { bakeCards } from '../../../src/rendering/impostors';
import { broadleaf, bush, cedar, rock } from '../../../src/rendering/plantShapes';

it('draws every plant on its own part of the picture, filling a fair share of its card', () => {
  const shapes = [cedar, broadleaf, bush, rock].flatMap(make => [make(3, true), make(8, true)]), solid = new Uint8Array(64 * 64 * 4).fill(255), { width, height, pixels, cards } = bakeCards(shapes, solid);
  expect(pixels.length).toBe(width * height * 4);
  cards.forEach((c, n) => {
    let filled = 0, count = 0;
    for (let y = Math.ceil(c.v * height); y < (c.v + c.dv) * height; y++) for (let x = Math.ceil(c.u * width); x < (c.u + c.du) * width; x++) { count++; if (pixels[(y * width + x) * 4 + 3]) filled++; }
    expect(filled / count, `shape ${n}`).toBeGreaterThan(0.25);
    expect(c.height).toBeGreaterThan(0.5);
    for (const d of cards.slice(0, n)) expect(Math.abs(c.u - d.u) >= d.du || Math.abs(c.v - d.v) >= d.dv).toBe(true);
  });
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] !== 0 && pixels[i] !== 255) throw new Error('half-clear pixel');
});
