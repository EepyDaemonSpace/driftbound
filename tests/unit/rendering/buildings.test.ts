import { describe, expect, it } from 'vitest';
import sandbox from '../../../src/data/world_sandbox.json';
import { BUILDINGS, type BuildingKind } from '../../../src/rendering/buildingShapes';
import { SHEET, STRIPS, paintSheet } from '../../../src/rendering/trimSheet';

describe('buildings', () => {
  it('paint every pixel of the trim sheet, with bumps that face outward', () => {
    const { color, normal } = paintSheet();
    for (let i = 0; i < color.length; i += 4) if (color[i] < 100 || normal[i + 2] < 128 || normal[i + 3] !== 255) throw new Error(`pixel ${i / 4}`);
  });

  it.each(Object.keys(BUILDINGS) as BuildingKind[])('%s is a sound shape', kind => {
    let triangles = 0;
    for (const p of [BUILDINGS[kind]().mesh]) {
      const n = p.positions.length / 3;
      expect([...p.positions, ...p.normals, ...p.uvs, ...p.colors].every(Number.isFinite)).toBe(true);
      expect([p.normals.length / 3, p.uvs.length / 2, p.colors.length / 4]).toEqual([n, n, n]);
      expect(p.indices.every(i => i < n)).toBe(true);
      for (let i = 1; i < p.uvs.length; i += 2) expect(Object.values(STRIPS).some(s => p.uvs[i] * SHEET.height >= s.from + 7 && p.uvs[i] * SHEET.height <= s.from + s.rows - 7)).toBe(true); // inside one strip of the trim sheet
      let reversed = 0;
      for (let i = 0; i < p.indices.length; i += 3) { // lighting trusts each triangle's winding to agree with its normals
        const at = (list: number[], k: number): number[] => list.slice(p.indices[i + k] * 3, p.indices[i + k] * 3 + 3), [a, b, c] = [0, 1, 2].map(k => at(p.positions, k)), m = at(p.normals, 0);
        const u = b.map((q, k) => q - a[k]), v = c.map((q, k) => q - a[k]);
        if ((u[1] * v[2] - u[2] * v[1]) * m[0] + (u[2] * v[0] - u[0] * v[2]) * m[1] + (u[0] * v[1] - u[1] * v[0]) * m[2] < -1e-6) reversed++;
      }
      expect(reversed).toBe(0);
      triangles += p.indices.length / 3;
    }
    expect(triangles).toBeLessThan(8000);
  });

  it('is solid wherever a wall is drawn within a car\'s height', () => {
    expect([...new Set(sandbox.buildings.map(b => b.kind))].sort()).toEqual(Object.keys(BUILDINGS).sort());
    for (const b of sandbox.buildings) for (const p of [BUILDINGS[b.kind as BuildingKind]().mesh]) for (let i = 0; i < p.positions.length; i += 3) {
      const way = (b as { turned?: boolean }).turned ? -1 : 1, [x, y, z] = [way * p.positions[i] + b.x, p.positions[i + 1], way * p.positions[i + 2] + b.z];
      if (y < 0.3 || y > 1.4) continue;
      const near = sandbox.blocks.some(q => q.bottom === undefined && Math.abs(x - q.x) <= q.width / 2 + 0.5 && Math.abs(z - q.z) <= q.depth / 2 + 0.5);
      expect(near, `${b.kind} at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
    }
  });
});
