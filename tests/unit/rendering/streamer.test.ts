import { describe, expect, it } from 'vitest';
import { Streamer } from '../../../src/rendering/Streamer';

/** Pieces 20 m wide in a row along x, each needed within 100 m. */
const row = (budgetMs = 0): { s: Streamer; on: () => number[]; log: number[] } => {
  let time = 0;
  const s = new Streamer(() => (time += budgetMs)), loaded = new Set<number>(), log: number[] = [];
  for (let x = -1000; x <= 1000; x += 20) s.add({ box: { center: { x, z: 0 }, halfExtents: { x: 10, z: 10 } }, reach: 100, load: () => { expect(loaded.has(x)).toBe(false); loaded.add(x); log.push(x); }, drop: () => { expect(loaded.delete(x)).toBe(true); } });
  return { s, on: () => [...loaded].sort((a, b) => a - b), log };
};

describe('Streamer', () => {
  it('loads everything within reach at once, and frees what is left behind', () => {
    const { s, on } = row(100);
    s.update(0, 0, 1, 0);
    expect(on().filter(x => Math.abs(x) - 10 <= 100)).toEqual([-100, -80, -60, -40, -20, 0, 20, 40, 60, 80, 100]);
    s.update(900, 0, 1, 0); // a jump
    expect(on().includes(820)).toBe(true);
    expect(on().some(x => x < 600)).toBe(false);
  });

  it('gets what lies ahead ready before what lies behind', () => {
    const { s, log } = row(100);
    s.update(0, 0, 1, 0);
    const already = log.length;
    s.update(5, 0, 1, 0); s.update(5, 0, 1, 0);
    const extra = log.slice(already);
    if (extra.length > 0) expect(extra[0]).toBeGreaterThan(0);
    expect(log.at(-1)).toBeGreaterThan(0);
  });

  it('never leaves a gap in reach while driving, nor reloads when going to and fro', () => {
    const { s, on, log } = row();
    for (let x = 0; x < 500; x += 0.7) { s.update(x, 0, 1, 0); expect(on().filter(p => Math.abs(p - x) - 10 <= 100).length).toBeGreaterThanOrEqual(10); }
    const { length } = log;
    for (let k = 0; k < 6; k++) for (let i = 0; i < 40; i++) s.update(500 + (k % 2 ? 40 - i : i), 0, k % 2 ? -1 : 1, 0);
    expect(log.length - length).toBeLessThan(8);
  });

  it('loads the whole map when asked, and goes back to what is near on the next frame', () => {
    const { s, on } = row(100);
    s.update(0, 0, 1, 0);
    s.loadAll();
    expect(on()).toHaveLength(101);
    s.update(0, 0, 1, 0);
    expect(on().every(x => Math.abs(x) <= 180)).toBe(true);
  });
});
