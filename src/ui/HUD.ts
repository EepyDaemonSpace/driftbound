import text from '../data/ui_strings.json';
import type { Simulation } from '../app/Simulation';
import type { Settings } from '../core/Settings';
import drift from '../data/gameplay_drift.json';
import { TIERS } from '../gameplay/Challenge';
import { resultText } from '../gameplay/progress';
import type { Action, InputManager } from '../input/InputManager';
import { DEG, clamp } from '../utils/math';
import { fill } from './dom';

/** What the HUD shows that the simulation does not know. */
export interface FrameStats { fps: number; physicsMs: number; backend: string }

const element = (parent: HTMLElement, className: string, content = ''): HTMLElement => {
  const e = document.createElement('div');
  e.className = className;
  e.textContent = content;
  parent.append(e);
  return e;
};
/** The zone's card shows within this distance of its start, m, and keeps a result this long, s. */
const CARD_M = 60, RESULT_S = 12;
/** The angle guide runs this far to each side. */
const GUIDE_DEG = 90;
const gearName = (g: number): string => (g < 0 ? 'R' : g === 0 ? 'N' : String(g));

/** Driving display, help, tips and telemetry (GDD 11.2). It reads the simulation and never changes it. */
export class HUD {
  private readonly speed: HTMLElement;
  private readonly gear: HTMLElement;
  private readonly rpm: HTMLElement;
  private readonly mode: HTMLElement;
  private readonly bank: HTMLElement;
  private readonly combo: HTMLElement;
  private readonly note: HTMLElement;
  private readonly help: HTMLElement;
  private readonly guide: HTMLElement;
  private readonly needle: HTMLElement;
  private readonly lesson: HTMLElement;
  private readonly found: HTMLElement;
  private foundUntil = 0;
  private readonly telemetry: HTMLElement;
  private readonly volume: HTMLElement;
  private readonly zone: HTMLElement;
  private readonly zoneTitle: HTMLElement;
  private readonly zoneLine: HTMLElement;
  private readonly zoneFill: HTMLElement;
  private readonly zoneHint: HTMLElement;
  private zoneResult: object | null = null;
  private zoneUntil = 0;
  private volumeUntil = 0;
  private noteUntil = 0;
  private lastResult = 'none';

  constructor(private readonly root: HTMLElement, private readonly input: InputManager) {
    root.textContent = '';
    const dash = element(root, 'dash');
    this.gear = element(dash, 'gear');
    this.speed = element(dash, 'speed');
    element(dash, 'unit', text.speed_unit);
    this.rpm = element(element(dash, 'rpm'), 'fill');
    this.mode = element(dash, 'mode');
    this.bank = element(root, 'bank');
    this.combo = element(root, 'combo');
    this.note = element(root, 'note');
    this.note.setAttribute('role', 'status');
    this.zone = element(root, 'zone');
    this.zoneTitle = element(this.zone, 'zone-title');
    this.zoneTitle.setAttribute('role', 'status');
    this.zoneLine = element(this.zone, 'zone-line');
    this.zoneFill = element(element(this.zone, 'zone-bar'), 'fill');
    this.zoneHint = element(this.zone, 'zone-hint');
    this.volume = element(root, 'volume');
    this.volume.setAttribute('role', 'status');
    this.help = element(root, 'help');
    this.telemetry = element(root, 'telemetry');
    this.telemetry.hidden = true;
    this.guide = element(root, 'guide');
    for (const side of [-1, 1]) { // the best scoring range, either way
      const { angle_ideal_low_deg: low, angle_ideal_high_deg: high } = drift.scoring, band = element(this.guide, 'band');
      band.style.left = `${50 + (side < 0 ? -high : low) / GUIDE_DEG * 50}%`;
      band.style.width = `${(high - low) / GUIDE_DEG * 50}%`;
    }
    this.needle = element(this.guide, 'needle');
    this.lesson = element(root, 'lesson');
    this.lesson.setAttribute('role', 'status');
    this.found = element(root, 'found');
    this.found.setAttribute('role', 'status');
  }

  /** Puts the display settings and the player's keys in force. */
  apply(own: Settings): void {
    this.root.style.setProperty('zoom', String(own.hud_scale));
    this.root.classList.toggle('contrast', own.high_contrast);
    this.guide.hidden = !own.drift_guide;
    this.help.hidden = !own.help;
    this.help.textContent = '';
    for (const [actions, does] of text.help as [Action[], string][]) { element(this.help, 'key', actions.map(a => this.input.short(a)).join('  ')); element(this.help, 'does', does); }
  }
  /** Hides everything while a menu is open. */
  set shown(on: boolean) { this.root.hidden = !on; }
  /** Shows a driving tip, or none. */
  showLesson(tip: string): void { const words = this.name(tip); if (words !== this.lesson.textContent) this.lesson.textContent = words; }
  /** Announces a landmark. */
  showFound(place: string): void { this.found.textContent = `${text.found}: ${place}`; this.foundUntil = performance.now() + 5000; }
  private name(words: string): string { return fill(words, a => this.input.short(a as Action)); }
  toggleTelemetry(): void { this.telemetry.hidden = !this.telemetry.hidden; }
  /** Shows the volume, 0 to 1, for a moment. */
  showVolume(level: number): void {
    this.volume.textContent = level > 0 ? `${text.volume} ${Math.round(level * 100)}%` : text.muted;
    this.volumeUntil = performance.now() + 1500;
  }

  /** `prompt` is a hint about what is beside the car, or empty. */
  update(sim: Simulation, stats: FrameStats, prompt = ''): void {
    const v = sim.vehicle, s = sim.scoring, redline = v.def.engine.redline_rpm;
    this.speed.textContent = (v.speed * 3.6).toFixed(0);
    this.gear.textContent = gearName(v.transmission.gear);
    this.rpm.style.transform = `scaleX(${Math.min(1, v.drivetrain.rpm / redline).toFixed(3)})`;
    this.rpm.classList.toggle('hot', v.drivetrain.rpm > redline * 0.92);
    this.mode.textContent = [v.transmission.automatic ? text.automatic : text.manual, v.steering.assist ? text.assist_on : ''].filter(Boolean).join(' · ');
    this.bank.textContent = `${text.banked} ${s.banked.toFixed(0)}  ·  ${text.best} ${s.best.toFixed(0)}`;
    this.combo.textContent = s.pending > 0
      ? `${text.combo} ${s.pending.toFixed(0)} × ${s.multiplier.toFixed(1)}   ${text.drift_angle} ${Math.abs(v.driftAngle / DEG).toFixed(0)}°` : '';
    this.combo.style.opacity = sim.detector.state === 'drift' ? '1' : '0.6';
    if (s.lastResult !== this.lastResult || s.pending > 0) {
      if (s.pending > 0) this.lastResult = 'open';
      else {
        this.lastResult = s.lastResult;
        this.note.textContent = s.lastResult === 'lost' ? text.lost : s.lastResult === 'banked' ? text.saved : '';
        this.noteUntil = sim.time + 1.6;
      }
    }
    if (v.stuck) this.note.textContent = this.name(text.stuck);
    else if (prompt) { this.note.textContent = this.name(prompt); this.noteUntil = 0; }
    else if (sim.time > this.noteUntil) this.note.textContent = '';
    this.showZone(sim);
    if (!this.guide.hidden) this.needle.style.left = `${50 - clamp(v.driftAngle / DEG / GUIDE_DEG, -1, 1) * 50}%`;
    if (performance.now() > this.foundUntil) this.found.textContent = '';
    if (performance.now() > this.volumeUntil) this.volume.textContent = '';
    if (!this.telemetry.hidden) this.telemetry.textContent = this.report(sim, stats);
  }

  /** The challenge's card: its medals near the start, progress and score during a run, then the result. */
  private showZone(sim: Simulation): void {
    const z = sim.zone, t = text.zone, p = sim.vehicle.position;
    if (!z) { this.zone.hidden = true; return; }
    if (z.result !== this.zoneResult) { this.zoneResult = z.result; this.zoneUntil = sim.time + RESULT_S; }
    const r = sim.time < this.zoneUntil ? z.result : null;
    this.zone.hidden = !z.running && !r && Math.hypot(p.x - z.route.start.x, p.z - z.route.start.z) > CARD_M;
    if (this.zone.hidden) return;
    const say = (n: number): string => resultText(z.kind, n, text), medal = (score: number): string => t[z.tierFor(score) ?? 'none'], best = z.best > 0 ? `${t.best} ${say(z.best)} (${medal(z.best)})` : '';
    const word = { drift: t.score, chain: t.linked, hold: t.held, precision: t.hit, time: t.time }[z.kind];
    let title = z.name, line = TIERS.map(k => `${t[k]} ${resultText(z.kind, z.tiers[k], { links: '', points: '' }).trim()}`).join('  ·  '), hint = [this.name(z.kind === 'hold' ? t.hint_hold : t.hint), best].filter(Boolean).join('  ·  '), tier = '';
    if (z.running) {
      const score = z.score(sim.scoring), next = z.lowWins ? [...TIERS].reverse().find(k => score <= z.tiers[k]) : TIERS.find(k => score < z.tiers[k]);
      tier = (z.lowWins ? next : z.tierFor(score)) ?? '';
      line = `${word} ${say(score)}${next ? `  ·  ${z.lowWins ? '' : `${t.next} `}${t[next]} ${say(z.tiers[next])}` : ''}`;
      hint = z.kind === 'hold' ? `${Math.ceil(z.windowS - z.time)} ${t.left_s}` : best;
    } else if (r) {
      tier = r.tier ?? '';
      title = r.how === 'finished' ? `${z.name}: ${medal(r.score)}` : t[r.how];
      line = `${word} ${say(r.score)}${r.record ? `  ·  ${t.record}` : best ? `  ·  ${best}` : ''}`;
      hint = this.name(t.retry);
    }
    this.zoneTitle.textContent = title;
    this.zoneLine.textContent = line;
    this.zoneHint.textContent = hint;
    this.zone.dataset.tier = tier;
    this.zoneFill.parentElement!.hidden = !z.running;
    this.zoneFill.style.transform = `scaleX(${z.share.toFixed(3)})`;
  }

  private report(sim: Simulation, stats: FrameStats): string {
    const v = sim.vehicle, f = (n: number, w = 6, d = 0): string => n.toFixed(d).padStart(w);
    const names = ['FL', 'FR', 'RL', 'RR'];
    return [
      `${stats.backend}  ${f(stats.fps, 3)} fps  physics ${stats.physicsMs.toFixed(2)} ms/frame`,
      `state ${sim.detector.state}  drift ${f(v.driftAngle / DEG, 4)}°  yaw ${f(v.yawRate / DEG, 4)}°/s  steer ${f(-v.steering.angle / DEG, 4)}°`,
      `rpm ${f(v.drivetrain.rpm, 5)}  clutch ${v.drivetrain.clutchLocked ? 'locked' : 'slip'} ${f(v.drivetrain.clutchTorque, 5)} Nm`,
      '     load N  long N   lat N  slip  ratio  angle  travel  ground',
      ...v.wheels.map((w, i) => `${names[i]} ${f(w.load, 8)}${f(w.forceLong, 8)}${f(w.forceLat, 8)}${f(w.slip, 6, 1)}${f(w.slipRatio, 7, 2)}`
        + `${f(w.slipAngle / DEG, 6)}°${f(w.compression * 1000, 5)} mm  ${w.grounded ? w.surface : 'air'}`),
    ].join('\n');
  }
}
