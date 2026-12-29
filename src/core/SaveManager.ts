import settings from '../data/app_settings.json';
import { readSetup, type Setup } from '../vehicle/setup';
import type { Quality } from '../rendering/Renderer';
import { readSettings, type Settings } from './Settings';

const DB = 'driftbound', TABLE = 'saves', KEY = 'save', VERSION = 2, OPEN_MS = 3000, NAME_MAX = 24, SETUPS_MAX = 20;
const NEWER = 'they were saved by a newer version of the game';

/** What is kept between visits (GDD 12.4). Version 1 had only settings, `combo` and `zones`; what is new starts at its default. */
export interface SaveData {
  settings: Settings;
  /** The player's own keys and gamepad buttons, by action; an action not named here has its usual ones. */
  keys: Record<string, string[]>;
  pad: Record<string, number>;
  /** Best combo, and the best finished run of each challenge by name: points, or seconds in `times`. */
  scores: { combo: number; zones: Record<string, number>; times: Record<string, number> };
  /** Landmarks found, by id. */
  found: string[];
  /** The car's setup now, and the saved ones. */
  setup: Setup;
  setups: { name: string; setup: Setup }[];
  look: { paint: string; rims: string };
  /** The landmark a drive starts from. */
  spawn: string;
  /** Driving lessons finished. */
  lessons: number;
}

const fields = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? v as Record<string, unknown> : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isScore = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 64;
const pick = <T>(v: unknown, good: (x: unknown) => x is T): Record<string, T> => Object.fromEntries(Object.entries(fields(v)).filter((e): e is [string, T] => good(e[1])));

/**
 * Reads a save. A bad value falls back to its default and leaves the rest alone. `state` is `damaged` for something that is
 * not a save at all, and `newer` for one written by a later version of the game.
 */
export function readSave(saved: unknown): { data: SaveData; state: 'ok' | 'damaged' | 'newer' } {
  const raw = fields(saved), state = saved === undefined ? 'ok' : typeof raw.version !== 'number' ? 'damaged' : raw.version > VERSION ? 'newer' : 'ok', r = state === 'ok' ? raw : {};
  const scores = fields(r.scores), look = fields(r.look);
  return {
    state,
    data: {
      settings: readSettings(fields(r.settings)),
      keys: pick(r.keys, (v): v is string[] => Array.isArray(v) && v.length < 5 && v.every(isText)),
      pad: pick(r.pad, (v): v is number => Number.isInteger(v) && (v as number) >= -1 && (v as number) < 32),
      scores: { combo: isScore(scores.combo) ? scores.combo : 0, zones: pick(scores.zones, isScore), times: pick(scores.times, isScore) },
      found: [...new Set(list(r.found).filter(isText))],
      setup: readSetup(fields(r.setup)),
      setups: list(r.setups).map(fields).filter(s => isText(s.name)).slice(0, SETUPS_MAX).map(s => ({ name: (s.name as string).slice(0, NAME_MAX), setup: readSetup(fields(s.setup)) })),
      look: { paint: isText(look.paint) ? look.paint : 'original', rims: isText(look.rims) ? look.rims : 'original' },
      spawn: isText(r.spawn) ? r.spawn : 'garage',
      lessons: isScore(r.lessons) ? r.lessons : 0,
    },
  };
}
/** Limits on the player's own setups. */
export const SETUP_LIMITS = { name: NAME_MAX, count: SETUPS_MAX };

/** True for the name of a quality level. */
export const isQuality = (v: unknown): v is Quality => typeof v === 'string' && Object.hasOwn(settings.quality, v);

/** A place for values by key. `change` gets the value there and gives the one to put, or undefined to leave it; nothing can write in between. */
export interface SaveSlot { change(key: string, next: (old: unknown) => unknown): Promise<void> }

/** The browser's IndexedDB (GDD 25A.2). */
export async function browserSlot(): Promise<SaveSlot> {
  const db = await new Promise<IDBDatabase>((done, fail) => {
    const ask = indexedDB.open(DB, 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore(TABLE);
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => fail(ask.error);
    setTimeout(() => fail(new Error('the browser did not open its storage')), OPEN_MS); // some browsers never answer
  });
  return {
    change: (key, next) => new Promise((done, fail) => {
      const work = db.transaction(TABLE, 'readwrite'), table = work.objectStore(TABLE), old = table.get(key);
      old.onsuccess = () => { const value = next(old.result); if (value !== undefined) table.put(value, key); };
      work.oncomplete = () => done();
      work.onerror = work.onabort = () => fail(work.error);
    }),
  };
}

/** Keeps scores and settings between visits. Without storage the game plays on and keeps nothing. */
export class SaveManager {
  /** What was saved when the game was opened. */
  data: SaveData = readSave(undefined).data;
  private slot: SaveSlot | null = null;
  private last = '';
  /** Done when the last write is. */
  settled: Promise<void> = Promise.resolve();

  /** Reads the save; never fails. */
  static async open(slot: () => Promise<SaveSlot> = browserSlot): Promise<SaveManager> {
    const m = new SaveManager();
    try {
      const s = m.slot = await slot();
      let saved: unknown;
      await s.change(KEY, old => { saved = old; return undefined; });
      const { data, state } = readSave(saved);
      m.data = data;
      if (state === 'newer') m.stop(NEWER);
      if (state === 'damaged') await s.change(`${KEY}.damaged`, () => saved);
    } catch (error) { m.stop(error); }
    return m;
  }

  /** Writes what changed since the last call. Scores never go down, even with the game open in two tabs. */
  write(now: SaveData): Promise<void> {
    const text = JSON.stringify(now);
    if (text !== this.last) this.settled = this.put(now);
    this.last = text;
    return this.settled;
  }

  private async put(now: SaveData): Promise<void> {
    if (!this.slot) return;
    try {
      await this.slot.change(KEY, saved => {
        const { data: old, state } = readSave(saved);
        if (state === 'newer') { this.stop(NEWER); return undefined; }
        const best = (a: Record<string, number>, b: Record<string, number>, better: (x: number, y: number) => number): Record<string, number> => {
          const out = { ...a };
          for (const [name, value] of Object.entries(b)) out[name] = name in out ? better(out[name], value) : value;
          return out;
        };
        const scores = { combo: Math.max(now.scores.combo, old.scores.combo), zones: best(old.scores.zones, now.scores.zones, Math.max), times: best(old.scores.times, now.scores.times, Math.min) };
        return { ...now, version: VERSION, scores, found: [...new Set([...old.found, ...now.found])] };
      });
    } catch (error) { this.stop(error); }
  }

  private stop(why: unknown): void {
    console.warn('Scores and settings are not being saved:', why);
    this.slot = null;
  }
}
