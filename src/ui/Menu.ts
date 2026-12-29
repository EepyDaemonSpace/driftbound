import { SETUP_LIMITS, type SaveData } from '../core/SaveManager';
import { SECTIONS, SETTINGS, readSettings, type Setting } from '../core/Settings';
import data from '../data/tuning.json';
import text from '../data/ui_strings.json';
import { TIERS, type Challenge } from '../gameplay/Challenge';
import { progressOf, resultText, unlocked, type Needs, type Progress } from '../gameplay/progress';
import { ACTIONS, type InputManager } from '../input/InputManager';
import type { CourseDefinition } from '../physics/SurfaceQuery';
import { KNOBS, readSetup, type Setup } from '../vehicle/setup';
import { el } from './dom';

const t = text.menu;
export type Screen = 'main' | 'pause' | 'places' | 'challenges' | 'garage' | 'settings' | 'controls' | 'credits';
interface Item { id: string; name: string; color: string | null; needs?: Needs }

/** What the menu asks of the game. It changes `save` itself and then says what changed. */
export interface MenuHost {
  readonly save: SaveData;
  readonly input: InputManager;
  readonly challenges: Challenge[];
  readonly landmarks: NonNullable<CourseDefinition['landmarks']>;
  /** Drives off from a landmark. */
  drive(from: string): void;
  resume(): void;
  start(challenge: Challenge): void;
  /** Puts the car on show in the garage. */
  show(): void;
  settingsChanged(): void;
  setupChanged(): void;
  looksChanged(): void;
  /** The graphics chip in use. */
  readonly chip: string;
  /** True when a changed setting waits for loading the game again. */
  readonly stale: boolean;
  reload(): void;
  sound(kind: 'move' | 'press'): void;
}

/** A number as its setting shows it. */
export const shown = (v: number, unit = '', step = 1): string => (unit === '%' ? `${Math.round(v * 100)}%` : `${v.toFixed(Number.isInteger(step) ? 0 : 2)}${unit}`);

/** True for a slow graphics chip built into the processor. shortcut: knows Intel's only, add AMD's when a player reports one. */
export const builtIn = (chip: string): boolean => /intel/i.test(chip) && !/arc|hpg/i.test(chip);

/** Every menu (GDD 11.1, 11.3, 11.4): plain page elements, for mouse, keyboard and gamepad. */
export class Menu {
  /** The open screen, or null while driving. */
  screen: Screen | null = null;
  /** Where Back leads in the end: the main menu, or the pause menu of a drive under way. */
  private home: 'main' | 'pause' = 'main';
  private section: keyof typeof t.sections = 'graphics';
  private looks = false;

  constructor(private readonly root: HTMLElement, private readonly host: MenuHost) {
    root.addEventListener('keydown', e => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      this.move(by);
    });
    root.addEventListener('click', e => { if ((e.target as Element).closest('button')) host.sound('press'); }, true);
  }

  /** Opens a screen. */
  show(screen: Screen): void {
    if (screen === 'main' || screen === 'pause') this.home = screen;
    this.screen = screen;
    this.host.input.cancelCatch();
    if (screen === 'main' || screen === 'garage') this.host.show();
    this.draw(true);
  }

  close(): void { this.screen = null; this.host.input.cancelCatch(); this.root.hidden = true; this.root.textContent = ''; }

  /** One step back; from the pause menu, on with the drive. */
  back(): void { if (this.screen === 'pause') this.host.resume(); else if (this.screen !== 'main') this.show(this.home); }

  /** Follows gamepad buttons that just went down: D-pad, A and B. */
  pad(pressed: readonly number[]): void {
    for (const b of pressed) {
      const now = document.activeElement;
      if (b === 12 || b === 13) this.move(b === 13 ? 1 : -1);
      else if (b === 14 || b === 15) {
        if (now instanceof HTMLInputElement && now.type === 'range') { if (b === 15) now.stepUp(); else now.stepDown(); now.dispatchEvent(new Event('input', { bubbles: true })); } else this.move(b === 15 ? 1 : -1);
      } else if (b === 0 && now instanceof HTMLElement && this.root.contains(now)) now.click();
      else if (b === 1) this.back();
    }
  }

  private move(by: number): void {
    const all = [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled), input')], at = all.indexOf(document.activeElement as HTMLElement);
    all[at < 0 ? 0 : (at + by + all.length) % all.length]?.focus();
    this.host.sound('move');
  }

  /** Draws the open screen again, and keeps the focus and the scroll where they were unless it is a new one. */
  private draw(fresh = false): void {
    const { root, screen } = this;
    if (!screen) return;
    const old = document.activeElement?.getAttribute('data-id'), top = root.querySelector('.scroll')?.scrollTop ?? 0, titles: Record<Screen, string> = { ...t, main: t.title, pause: t.paused };
    const body = { main: () => this.main(), pause: () => this.pause(), places: () => this.places(), challenges: () => this.challenges(), garage: () => this.garage(), settings: () => this.settings(), controls: () => this.controls(), credits: () => this.credits() }[screen]();
    const panel = el('div', `panel ${screen}`, el('h1', '', titles[screen]), ...body);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', titles[screen]);
    if (screen !== 'main' && screen !== 'pause') panel.append(this.button(t.back, () => this.back(), 'back'));
    root.replaceChildren(panel);
    root.hidden = false;
    const scroll = root.querySelector('.scroll');
    if (scroll && !fresh) scroll.scrollTop = top;
    ((!fresh && old && root.querySelector<HTMLElement>(`[data-id="${CSS.escape(old)}"]`)) || root.querySelector<HTMLElement>('button:not(:disabled), input'))?.focus({ preventScroll: !fresh });
  }

  private button(label: string, does: () => void, className = '', id = label): HTMLButtonElement {
    const b = el('button', className, label);
    b.type = 'button';
    b.dataset.id = id;
    b.addEventListener('click', does);
    return b;
  }
  private link(to: 'places' | 'challenges' | 'garage' | 'settings' | 'controls' | 'credits'): HTMLElement { return this.button(t[to], () => this.show(to)); }
  private get progress(): Progress { return progressOf(this.host.challenges.map(c => c.medal), this.host.save.found.length); }
  private tally(): HTMLElement {
    const p = this.progress;
    return el('p', 'tally', `${t.medals} ${p.medals}/${this.host.challenges.length}  ·  ${t.landmarks} ${p.found}/${this.host.landmarks.length}`);
  }

  private main(): Node[] {
    return [this.button(t.drive, () => this.host.drive(this.host.save.spawn), 'first'), this.link('places'), this.link('challenges'), this.link('garage'), this.link('settings'), this.link('controls'), this.link('credits'), this.tally()];
  }
  private pause(): Node[] {
    return [this.button(t.resume, () => this.host.resume(), 'first'), this.link('places'), this.link('challenges'), this.link('garage'), this.link('settings'), this.link('controls'), this.link('credits'), this.button(t.quit, () => this.show('main')), this.tally()];
  }

  private places(): Node[] {
    const { landmarks, save } = this.host;
    return [el('p', 'hint', t.places_hint), el('div', 'scroll', ...landmarks.map(l => {
      const known = save.found.includes(l.id) || l.id === 'garage', b = this.button(known ? l.name : t.undiscovered, () => this.host.drive(l.id), 'row', l.id);
      b.disabled = !known || !l.start;
      return b;
    }))];
  }

  private challenges(): Node[] {
    return [el('div', 'scroll', ...this.host.challenges.map(c => {
      const say = (n: number): string => resultText(c.kind, n, text), medal = c.medal, b = this.button('', () => this.host.start(c), 'row card', c.name);
      b.dataset.tier = medal ?? '';
      b.append(el('strong', '', c.name), el('span', 'hint', t.kinds[c.kind]), el('span', 'hint', TIERS.map(k => `${text.zone[k]} ${resultText(c.kind, c.tiers[k], { links: '', points: '' }).trim()}`).join('  ·  ')),
        el('span', 'best', c.best > 0 ? `${text.zone.best} ${say(c.best)} · ${text.zone[medal ?? 'none']}` : text.zone.none));
      return b;
    }))];
  }

  private credits(): Node[] { return [el('div', 'scroll', ...text.credits.map(line => el('p', '', line)))]; }

  private settings(): Node[] {
    const tabs = el('div', 'tabs', ...(Object.keys(t.sections) as (keyof typeof t.sections)[]).map(s => this.choice(t.sections[s], this.section === s, () => { this.section = s; this.draw(); })));
    const chip = this.section === 'graphics' && this.host.chip ? [el('p', 'hint', `${t.chip} ${this.host.chip}. ${builtIn(this.host.chip) ? t.chip_slow : ''}`)] : [];
    const out: Node[] = [tabs, el('div', 'scroll', ...chip, ...SECTIONS[this.section].map(s => this.setting(s)), this.defaults(SECTIONS[this.section]))];
    if (this.host.stale) out.push(el('div', 'notice', el('span', '', t.reload), this.button(t.reload_do, () => this.host.reload())));
    return out;
  }
  private defaults(list: Setting[], more = (): void => undefined): HTMLElement {
    return this.button(t.defaults, () => { const usual = readSettings() as unknown as Record<string, unknown>; for (const s of list) this.write(s, usual[s.id]); more(); this.host.settingsChanged(); this.draw(); }, 'plain');
  }
  private write(s: Setting, value: unknown): void { (this.host.save.settings as unknown as Record<string, unknown>)[s.id] = value; }

  private setting(s: Setting): HTMLElement {
    const now = (this.host.save.settings as unknown as Record<string, unknown>)[s.id], set = (v: unknown, again = true): void => { this.write(s, v); this.host.settingsChanged(); if (again) this.draw(); };
    const what = s.options ? el('div', 'options', ...s.options.map(([v, name]) => this.choice(name, v === now, () => set(v), `${s.id}.${v}`)))
      : typeof s.default === 'boolean' ? this.toggle(s.name, now as boolean, () => set(!now), s.id)
      : this.range(s as Setting & { min: number; max: number; step: number }, now as number, v => set(v, false));
    return el('div', 'setting', el('span', 'name', s.name), what, ...(s.hint ? [el('span', 'hint', s.hint)] : []));
  }
  private choice(label: string, on: boolean, does: () => void, id = label): HTMLButtonElement {
    const b = this.button(label, does, 'choice', id);
    b.setAttribute('aria-pressed', String(on));
    return b;
  }
  private toggle(label: string, on: boolean, does: () => void, id: string): HTMLButtonElement {
    const b = this.button(on ? t.on : t.off, does, 'choice switch', id);
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(on));
    b.setAttribute('aria-label', label);
    return b;
  }
  private range(s: { id: string; name: string; min: number; max: number; step: number; unit?: string }, now: number, set: (v: number) => void): HTMLElement {
    const i = el('input'), o = el('output', '', shown(now, s.unit, s.step));
    Object.assign(i, { type: 'range', min: s.min, max: s.max, step: s.step });
    i.value = String(now);
    i.dataset.id = s.id;
    i.setAttribute('aria-label', s.name);
    const say = (): void => { o.textContent = shown(i.valueAsNumber, s.unit, s.step); i.setAttribute('aria-valuetext', o.textContent); };
    say();
    i.addEventListener('input', () => { set(Number(i.valueAsNumber.toFixed(4))); say(); });
    return el('div', 'range', i, o);
  }

  private controls(): Node[] {
    const { input, save } = this.host, found = navigator.getGamepads?.().some(p => p?.mapping === 'standard'), row = (a: typeof ACTIONS[number]): HTMLElement => {
      const key = (pad: boolean): HTMLButtonElement => {
        const b = this.button(input.name(a, pad), () => { b.textContent = t.waiting; input.catch(a, () => this.draw()); }, 'key', `${a}.${pad}`);
        b.setAttribute('aria-label', `${text.actions[a]}, ${pad ? t.gamepad : t.keyboard}: ${b.textContent}`);
        return b;
      };
      return el('div', 'binding', el('span', 'name', text.actions[a]), key(false), key(true));
    };
    return [el('p', 'hint', t.controls_hint), el('div', 'scroll',
      ...SECTIONS.controls.map(s => this.setting(s)), ...(found ? [] : [el('p', 'hint', t.no_pad)]),
      el('div', 'binding head', el('span', '', ''), el('span', '', t.keyboard), el('span', '', t.gamepad)), ...ACTIONS.map(row),
      this.defaults(SECTIONS.controls, () => { save.keys = {}; save.pad = {}; input.rebind(); }))];
  }

  private garage(): Node[] {
    const tabs = el('div', 'tabs', this.choice(t.tuning, !this.looks, () => { this.looks = false; this.draw(); }), this.choice(t.looks, this.looks, () => { this.looks = true; this.draw(); }));
    return [el('p', '', el('strong', '', t.car), el('br'), t.car_about), tabs, this.looks ? this.colors() : this.tuning()];
  }

  private tuning(): HTMLElement {
    const { save } = this.host, use = (s: Setup): void => { save.setup = { ...s }; this.host.setupChanged(); this.draw(); }, same = (s: Setup): boolean => KNOBS.every(k => s[k.id] === save.setup[k.id]);
    const name = el('input'), full = save.setups.length >= SETUP_LIMITS.count, form = el('form', 'save', name, this.button(t.save, () => undefined));
    name.type = 'text';
    name.maxLength = SETUP_LIMITS.name;
    name.placeholder = full ? t.full : t.save_as;
    name.setAttribute('aria-label', t.save_as);
    name.dataset.id = 'setup-name';
    (form.lastChild as HTMLButtonElement).type = 'submit';
    form.addEventListener('submit', e => {
      e.preventDefault();
      const is = name.value.trim(), old = save.setups.find(s => s.name === is);
      if (!is || (full && !old)) return;
      if (old) old.setup = { ...save.setup }; else save.setups.push({ name: is, setup: { ...save.setup } });
      this.draw();
    });
    return el('div', 'scroll',
      el('h2', '', t.ready), ...data.presets.map(p => { const s = readSetup(p.values as Setup), b = this.choice('', same(s), () => use(s), `preset.${p.name}`); b.classList.add('row'); b.append(el('strong', '', p.name), el('span', 'hint', p.about)); return b; }),
      el('h2', '', t.yours), ...save.setups.map((s, i) => el('div', 'own', this.choice(s.name, same(s.setup), () => use(s.setup), `own.${s.name}`), this.button(t.remove, () => { save.setups.splice(i, 1); this.draw(); }, 'plain', `remove.${s.name}`))), form,
      ...data.groups.flatMap((g, i) => [el('h2', '', g), ...KNOBS.filter(k => k.group === i).map(k => {
        const v = save.setup[k.id];
        return el('div', 'setting', el('span', 'name', k.name), this.range(k, v, x => { save.setup[k.id] = x; this.host.setupChanged(); }), el('span', 'hint', `${k.hint} Standard: ${shown(k.default, k.unit, k.step)}.`));
      })]),
      this.button(t.defaults, () => use(readSetup()), 'plain'));
  }

  private colors(): HTMLElement {
    const { look } = this.host.save, p = this.progress, swatches = (what: 'paint' | 'rims', items: Item[]): HTMLElement => el('div', 'swatches', ...items.map(i => {
      const open = unlocked(i.needs, p), b = this.choice('', look[what] === i.id, () => { look[what] = i.id; this.host.looksChanged(); this.draw(); }, `${what}.${i.id}`), dot = el('i');
      dot.style.background = i.color ?? (what === 'paint' ? '#1a3c99' : '#aeb3ba');
      b.append(dot, el('span', '', i.name), ...(open ? [] : [el('span', 'hint', `${t.need} ${Object.entries(i.needs!).map(([k, n]) => `${n} ${t.needs[k as keyof Progress]}`).join(', ')}`)]));
      b.disabled = !open;
      return b;
    }));
    return el('div', 'scroll', el('h2', '', t.paint), swatches('paint', data.paints), el('h2', '', t.rims), swatches('rims', data.rims));
  }
}

/** The color to give a part for a chosen item; null for the model's own, also when the item is unknown or still locked. */
export function colorOf(what: 'paints' | 'rims', id: string, p: Progress): string | null {
  const item = (data[what] as Item[]).find(i => i.id === id);
  return item && unlocked(item.needs, p) ? item.color : null;
}

/** Settings that only count after loading the game again. */
export const RELOADS = SETTINGS.filter(s => s.reload).map(s => s.id);
