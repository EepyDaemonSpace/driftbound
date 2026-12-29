import menu from '../data/settings.json';
import type { Quality } from '../rendering/Renderer';

/** Everything the player can set; the menu, the checks and the defaults come from data/settings.json. */
export interface Settings {
  quality: Quality; resolution: number; shadows: boolean; effects: boolean; anti_alias: boolean; textures: string;
  volume: number; vehicle_volume: number; environment_volume: number; ui_volume: number; muted: boolean;
  automatic: boolean; assist: boolean; smooth_throttle: boolean; abs: boolean; drift_guide: boolean; tutorial: boolean; help: boolean;
  camera: 'chase' | 'close' | 'hood' | 'bumper'; fov: number; camera_distance: number; camera_height: number; camera_speed: number; shake: number;
  hud_scale: number; high_contrast: boolean;
  steer_sensitivity: number; dead_zone: number; invert_steer: boolean;
}
/** One line of the settings screen: a range, a choice of `options`, or an on/off switch. `reload` ones only count after loading the game again. */
export interface Setting {
  id: string; name: string; default: number | boolean | string; hint?: string; reload?: boolean;
  min?: number; max?: number; step?: number; unit?: string; options?: string[][];
}
export const SECTIONS = menu as Record<keyof typeof menu, Setting[]>;
export const SETTINGS: Setting[] = Object.values(SECTIONS).flat();

/** Reads saved settings; a bad or missing value becomes its default. */
export function readSettings(raw: Record<string, unknown> = {}): Settings {
  return Object.fromEntries(SETTINGS.map(s => {
    const v = raw[s.id];
    const good = s.options ? s.options.some(([o]) => o === v) : typeof s.default === 'number' ? typeof v === 'number' && v >= s.min! && v <= s.max! : typeof v === 'boolean';
    return [s.id, good ? v : s.default];
  })) as unknown as Settings;
}
