import { describe, expect, it, vi } from 'vitest';
import { SaveManager, readSave, type SaveData, type SaveSlot } from '../../../src/core/SaveManager';

const KEY = 'save';
/** Storage in memory. */
const memory = (start: Record<string, unknown> = {}): { all: Map<string, unknown>; open: () => Promise<SaveManager> } => {
  const all = new Map(Object.entries(start)), slot: SaveSlot = { change: async (k, next) => { const v = next(all.get(k)); if (v !== undefined) all.set(k, v); } };
  return { all, open: () => SaveManager.open(async () => slot) };
};
const fresh = readSave(undefined).data;
const mine = (combo = 500, zone = 900, time = 60): SaveData => ({
  settings: { ...fresh.settings, volume: 0.3, muted: true, automatic: false, assist: true, help: false, quality: 'low', camera: 'hood', fov: 70 }, scores: { combo, zones: { 'Pagoda Sweep': zone }, times: { 'Valley Lap': time } },
  keys: { camera: ['KeyX'] }, pad: { camera: 3 }, found: ['garage', 'barn'], setup: { ...fresh.setup, rear_grip: 0.9 }, setups: [{ name: 'Mine', setup: { ...fresh.setup, front_camber: -5 } }],
  look: { paint: 'red', rims: 'black' }, spawn: 'yard', lessons: 3,
});

describe('SaveManager', () => {
  it('gives back everything it was given', async () => {
    const m = memory();
    await (await m.open()).write(mine());
    expect((await m.open()).data).toEqual(mine());
  });

  it('starts from the defaults when nothing is saved, and writes nothing twice', async () => {
    const m = memory(), save = await m.open();
    expect(save.data).toEqual(fresh);
    await save.write(mine());
    m.all.clear();
    await save.write(mine());
    expect(m.all.size).toBe(0);
  });

  it('replaces only the bad values', () => {
    const { data, state } = readSave({ version: 1, settings: { volume: 9, muted: 'yes', assist: false, quality: 'toString' }, scores: { combo: -4, zones: { a: 'x', b: 12, c: NaN } } });
    expect(state).toBe('ok');
    expect(data).toEqual({ ...fresh, settings: { ...fresh.settings, assist: false }, scores: { combo: 0, zones: { b: 12 }, times: {} } });
    const odd = readSave({ version: 2, keys: { camera: 'KeyX', zone: ['KeyB'] }, pad: { reset: 99, zone: 4 }, found: ['yard', 'yard', 5], setup: { rear_grip: 40, front_grip: 1.1 }, setups: ['x', { name: '' }, { name: 'ok' }], look: 7, spawn: 1, lessons: -1 }).data;
    expect(odd).toEqual({ ...fresh, keys: { zone: ['KeyB'] }, pad: { zone: 4 }, found: ['yard'], setup: { ...fresh.setup, front_grip: 1.1 }, setups: [{ name: 'ok', setup: fresh.setup }] });
  });

  it('opens a save from version 1 with its scores and settings, and saves it as version 2', async () => {
    const old = { version: 1, settings: { volume: 0.2, muted: false, automatic: false, assist: true, help: true, quality: 'high' }, scores: { combo: 700, zones: { 'Pagoda Sweep': 1200 } } }, m = memory({ [KEY]: old }), save = await m.open();
    expect(save.data).toEqual({ ...fresh, settings: { ...fresh.settings, ...old.settings }, scores: { ...old.scores, times: {} } });
    await save.write({ ...save.data, spawn: 'yard' });
    expect(m.all.get(KEY)).toMatchObject({ version: 2, spawn: 'yard', scores: old.scores });
  });

  it.each([['', 'text'], [null, 'nothing'], [[], 'a list'], [{}, 'no version']])('survives a damaged save %j (%s), keeps a copy and saves again', async saved => {
    const m = memory({ [KEY]: saved }), save = await m.open();
    expect(save.data).toEqual(fresh);
    await save.write(mine());
    expect(m.all.get(`${KEY}.damaged`)).toEqual(saved);
    expect((await m.open()).data).toEqual(mine());
  });

  it('leaves a save from a newer version alone', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined), newer = { version: 3, more: 1 }, m = memory({ [KEY]: newer });
    await (await m.open()).write(mine());
    expect(m.all.get(KEY)).toEqual(newer);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('never worsens a score another tab has improved', async () => {
    const m = memory(), a = await m.open(), b = await m.open();
    await a.write(mine(800, 100, 50));
    await b.write({ ...mine(200, 700, 55), found: ['yard'] });
    expect((await m.open()).data.scores).toEqual({ combo: 800, zones: { 'Pagoda Sweep': 700 }, times: { 'Valley Lap': 50 } });
    expect((await m.open()).data.found.sort()).toEqual(['barn', 'garage', 'yard']);
  });

  it.each([
    ['blocked', () => Promise.reject(new Error('no storage'))],
    ['full', () => Promise.resolve<SaveSlot>({ change: async (_, next) => { if (next(undefined) !== undefined) throw new Error('full'); } })],
  ])('plays on when storage is %s, and says so once', async (_, slot) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined), save = await SaveManager.open(slot);
    await save.write(mine());
    await save.write(mine(600));
    expect(save.data).toEqual(fresh);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
