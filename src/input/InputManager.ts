import bindings from '../data/input_bindings.json';
import settings from '../data/app_settings.json';
import type { SaveData } from '../core/SaveManager';
import { approach, clamp } from '../utils/math';
import { noInput, type DriverInput } from '../vehicle/Transmission';

export type Action = keyof typeof bindings.keys;
const cfg = settings.input;
const usualPad: Partial<Record<Action, number>> = bindings.pad_buttons;
export const ACTIONS = Object.keys(bindings.keys) as Action[];
/** Escape always pauses, so nobody can lock themselves out of the menu. */
const FIXED = 'Escape';
const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick', 'Right stick', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];

/** Stick value after the dead zone, rescaled so it still starts at 0 and reaches 1. */
export function shapeStick(raw: number, deadZone: number, curve: number): number {
  const size = Math.abs(raw);
  return size <= deadZone ? 0 : Math.sign(raw) * Math.min(1, (size - deadZone) / (1 - deadZone)) ** curve;
}

/** A key's name as printed on it, for a KeyboardEvent.code. */
export function keyName(code: string): string {
  const arrows: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Minus: '-', Equal: '=', Escape: 'Esc' };
  return arrows[code] ?? code.replace(/^(Key|Digit)/, '').replace(/(Left|Right)$/, '').replace(/^Numpad/, 'Num ').replace(/^Num Subtract/, 'Num -').replace(/^Num Add/, 'Num +');
}

type Own = Pick<SaveData, 'keys' | 'pad' | 'settings'>;

/** Keyboard and gamepad joined into one driver input, read once per rendered frame (GDD 8, 13.5). */
export class InputManager {
  readonly driver: DriverInput = noInput();
  /** While a menu is open, keys belong to it; only the pause key still counts. */
  inMenu = false;
  private readonly down = new Set<string>();
  private readonly hits = new Set<Action>();
  private codes = new Map<string, Action>();
  private padWas: boolean[] = [];
  private catching: ((got: { key?: string; button?: number }) => void) | null = null;
  /** Buttons that went down since the last sample, for menus. */
  readonly pressed: number[] = [];

  /** `own` holds the player's bindings and settings; call rebind() after changing its keys. */
  constructor(target: Window, private readonly own: Own) {
    this.rebind();
    target.addEventListener('keydown', e => {
      if (this.catching) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) this.caught({ key: e.code });
        return;
      }
      const action = this.codes.get(e.code);
      if (!action || e.ctrlKey || e.metaKey || e.altKey || (this.inMenu && action !== 'pause') || (e.target instanceof HTMLInputElement && e.target.type === 'text' && e.code !== FIXED)) return;
      e.preventDefault();
      if (!e.repeat) this.key(e.code, true);
    }, true); // before the menu, which must not see a key being bound
    target.addEventListener('keyup', e => this.key(e.code, false));
    target.addEventListener('blur', () => this.down.clear());
  }

  /** The keys of an action. */
  keys(action: Action): string[] { return this.own.keys[action] ?? bindings.keys[action]; }
  /** The gamepad button of an action, or -1. */
  button(action: Action): number { return this.own.pad[action] ?? usualPad[action] ?? -1; }
  /** An action's keys, or its button, in words. */
  name(action: Action, pad = false): string {
    if (pad) { const b = this.button(action); return b < 0 ? '–' : PAD_NAMES[b] ?? `Button ${b}`; }
    return [...new Set(this.keys(action).map(keyName))].join(' / ') || '–';
  }

  /** An action's first key, for tips. */
  short(action: Action): string { const [k] = this.keys(action); return k ? keyName(k) : this.name(action, true); }

  /** Waits for the next key or button and gives it to `action`; another action that had it loses it. Escape cancels. */
  catch(action: Action, done: () => void): void {
    this.catching = ({ key, button }) => {
      if (key !== undefined && key !== FIXED) {
        for (const a of ACTIONS) if (a !== action && this.keys(a).includes(key)) this.own.keys[a] = this.keys(a).filter(k => k !== key);
        this.own.keys[action] = action === 'pause' ? [FIXED, key] : [key];
      }
      if (button !== undefined) {
        for (const a of ACTIONS) if (a !== action && this.button(a) === button) this.own.pad[a] = -1;
        this.own.pad[action] = button;
      }
      this.rebind();
      done();
    };
  }
  /** Stops waiting for a key. */
  cancelCatch(): void { this.catching = null; }

  /** Reads the player's keys again. */
  rebind(): void {
    this.codes = new Map(ACTIONS.flatMap(a => this.keys(a).map(code => [code, a] as const)));
    this.codes.set(FIXED, 'pause');
    this.down.clear();
  }

  /** Puts a key down or up; the checks' hook uses it too. */
  key(code: string, on: boolean): void {
    if (!on) { this.down.delete(code); return; }
    this.down.add(code);
    const action = this.codes.get(code);
    if (action) this.hits.add(action);
  }

  /** True once after an action's key or button goes down. */
  take(action: Action): boolean { return this.hits.delete(action); }

  /** Lets go of everything, so no key held or pressed in a menu reaches the car. */
  clear(): void { this.down.clear(); this.hits.clear(); Object.assign(this.driver, noInput()); }

  /** Updates `driver`. Keys ramp in, because they have no travel; a gamepad passes straight through. */
  sample(dt: number): void {
    const d = this.driver, s = this.own.settings, held = (a: Action): number => (this.keys(a).some(c => this.down.has(c)) ? 1 : 0);
    const pad = navigator.getGamepads?.().find(p => p?.connected && p.mapping === 'standard') ?? null;
    const button = (a: Action): number => (this.inMenu ? 0 : pad?.buttons[this.button(a)]?.value ?? 0);
    this.pressed.length = 0;
    if (pad) {
      pad.buttons.forEach((b, i) => { if (b.pressed && !this.padWas[i]) this.pressed.push(i); });
      this.padWas = pad.buttons.map(b => b.pressed);
      if (this.catching && this.pressed.length > 0) { this.caught({ button: this.pressed[0] }); this.pressed.length = 0; }
      for (const a of ACTIONS) if (this.pressed.includes(this.button(a)) && (!this.inMenu || a === 'pause')) this.hits.add(a);
    }
    const flip = s.invert_steer ? -1 : 1, stick = flip * shapeStick(pad?.axes[0] ?? 0, s.dead_zone, cfg.gamepad_steer_curve / s.steer_sensitivity);
    const pedal = (now: number, a: Action, rate: number): number => (button(a) > 0.02 ? button(a) : approach(now, held(a), rate * dt));
    const throttle = pedal(d.throttle, 'throttle', cfg.key_throttle_rate);
    d.throttle = s.smooth_throttle ? Math.min(throttle, d.throttle + cfg.smooth_throttle_rate * dt) : throttle;
    d.brake = pedal(d.brake, 'brake', cfg.key_brake_rate);
    d.steer = stick !== 0 && !this.inMenu ? stick : approach(d.steer, flip * (held('steer_right') - held('steer_left')), cfg.key_steer_rate * s.steer_sensitivity * dt);
    d.handbrake = clamp(held('handbrake') + button('handbrake'), 0, 1);
    d.clutch = clamp(held('clutch') + button('clutch'), 0, 1);
    d.shiftUp = d.shiftUp || this.take('shift_up'); // kept until a physics step has seen it
    d.shiftDown = d.shiftDown || this.take('shift_down');
  }

  /** Call after each physics step, so one press shifts one gear. */
  consumeShifts(): void { this.driver.shiftUp = this.driver.shiftDown = false; }

  private caught(got: { key?: string; button?: number }): void {
    const give = this.catching;
    this.catching = null;
    give?.(got);
  }
}
