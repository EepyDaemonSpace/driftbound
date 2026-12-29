import type { Settings } from '../core/Settings';
import tuning from '../data/audio.json';
import { audioContext } from '../hook';
import { clamp } from '../utils/math';
import type { Vehicle } from '../vehicle/Vehicle';
import { AmbientAudio, type Around } from './AmbientAudio';
import { RATE, VehicleAudio, makeLoops, soundState } from './VehicleAudio';

type Group = 'vehicle' | 'environment' | 'ui';
/** Short tones for menus and messages: Hz one after another, and how long each lasts, s. */
const TONES = { move: [520], press: [660, 880], good: [660, 880, 1320], end: [440, 330] };

/** Volumes and the browser's rule that sound starts only after a key press or click (GDD 9.4). */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private groups: Record<Group, GainNode> | null = null;
  private car: VehicleAudio | null = null;
  private ambient: AmbientAudio | null = null;
  private readonly loops: ReturnType<typeof makeLoops>;

  /** Follows the volumes in `own`, which the menu changes. */
  constructor(target: Window, squeal: Float32Array, private readonly own: Settings) {
    this.loops = makeLoops(squeal);
    const start = (): void => {
      if (!this.ctx) this.build();
      void this.ctx?.resume();
    };
    for (const type of ['keydown', 'pointerdown'] as const) target.addEventListener(type, start);
  }

  /** Follows the car and what is around it. While paused only menu sounds are heard; muted or in a hidden tab, nothing. */
  update(v: Vehicle, impact: number, around: Around, paused: boolean, dt: number): void {
    if (!this.ctx || !this.master || !this.groups || !this.car) return;
    const { own, groups } = this, set = (g: GainNode, level: number): void => { g.gain.setTargetAtTime(level, this.ctx!.currentTime, 0.04); };
    set(this.master, own.muted || document.hidden ? 0 : own.volume);
    set(groups.vehicle, paused ? 0 : tuning.volume.vehicle * own.vehicle_volume);
    set(groups.environment, paused ? 0 : tuning.volume.environment * own.environment_volume);
    set(groups.ui, own.ui_volume);
    if (paused) return;
    this.car.update(soundState(v), dt);
    this.car.impact(impact);
    this.ambient!.update(around, dt);
  }

  changeVolume(steps: number): void {
    this.own.volume = clamp(Math.round((this.own.volume + steps * tuning.volume.step) * 100) / 100, 0, 1);
    this.own.muted = false;
  }

  /** A menu or message sound. */
  tone(kind: keyof typeof TONES): void {
    const { ctx, groups } = this;
    if (!ctx || !groups) return;
    TONES[kind].forEach((hz, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + 0.005 + i * 0.07;
      o.type = 'triangle';
      o.frequency.value = hz;
      g.gain.setValueAtTime(tuning.ui_gain, at);
      g.gain.exponentialRampToValueAtTime(0.0005, at + 0.09);
      o.connect(g).connect(groups.ui);
      o.start(at);
      o.stop(at + 0.1);
      o.onended = () => g.disconnect();
    });
  }

  private build(): void {
    try {
      const ctx = this.ctx = audioContext(), limiter = ctx.createDynamicsCompressor();
      const group = (to: AudioNode): GainNode => {
        const g = ctx.createGain();
        g.gain.value = 0;
        g.connect(to);
        return g;
      };
      limiter.connect(ctx.destination);
      const master = this.master = group(limiter), g = this.groups = { vehicle: group(master), environment: group(master), ui: group(master) };
      this.car = new VehicleAudio(ctx, g.vehicle, g.environment, this.loops);
      this.ambient = new AmbientAudio(ctx, g.environment, this.loops.noise, RATE);
      // A hidden tab stops drawing, so update() cannot fade the sound out there.
      document.addEventListener('visibilitychange', () => { if (document.hidden) void ctx.suspend(); else void ctx.resume(); });
    } catch (error) {
      console.warn('Sound is not available', error); // the game plays on without it
    }
  }
}
