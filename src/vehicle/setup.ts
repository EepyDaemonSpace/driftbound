import data from '../data/tuning.json';
import { validateVehicle, type VehicleDefinition } from './VehicleConfig';

/** Values of the tuning knobs by id. */
export type Setup = Record<string, number>;
/** One tuning slider (GDD 6.12). `add` moves values of the car's data by so much a unit, `scale` by so large a share a unit. */
export interface Knob {
  id: string; group: number; name: string; unit: string; min: number; max: number; step: number; default: number; hint: string;
  add?: Record<string, number>; scale?: Record<string, number>;
}
export const KNOBS = data.knobs as unknown as Knob[];

/** Reads a setup; what is missing, or outside its safe range, becomes the default. */
export const readSetup = (raw: Record<string, unknown> = {}): Setup =>
  Object.fromEntries(KNOBS.map(({ id, min, max, default: usual }) => { const v = raw[id]; return [id, typeof v === 'number' && v >= min && v <= max ? v : usual]; }));

/** The car with a setup on it. The default setup gives back the same numbers. */
export function tuned(base: VehicleDefinition, setup: Setup): VehicleDefinition {
  const d = structuredClone(base);
  for (const k of KNOBS) {
    const by = setup[k.id] - k.default;
    if (by === 0) continue;
    const change = (path: string, next: (v: number) => number): void => {
      const keys = path.split('.'), last = keys.pop()!, at = keys.reduce<Record<string, unknown>>((o, key) => o[key] as Record<string, unknown>, d as unknown as Record<string, unknown>);
      at[last] = next(at[last] as number);
    };
    for (const [path, unit] of Object.entries(k.add ?? {})) change(path, v => v + by * unit);
    for (const [path, share] of Object.entries(k.scale ?? {})) change(path, v => v * (1 + by * share));
  }
  return validateVehicle(d);
}
