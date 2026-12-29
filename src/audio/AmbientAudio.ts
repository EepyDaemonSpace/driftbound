import tuning from '../data/audio.json';
import { randomFrom } from '../utils/math';

const a = tuning.ambience;
/** What is around the listener, each 0 to 1. */
export interface Around { forest: number; settlement: number }

/** Leaves, birds and the settlement's hum, made in code (GDD 9.3). */
export class AmbientAudio {
  private readonly random = randomFrom(41);
  private readonly leaves: GainNode;
  private readonly hum: GainNode;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, noise: Float32Array, rate: number) {
    const buffer = ctx.createBuffer(1, noise.length, rate), source = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), sway = ctx.createOscillator(), swing = ctx.createGain(), low = ctx.createBiquadFilter();
    buffer.getChannelData(0).set(noise);
    source.buffer = buffer;
    source.loop = true;
    this.leaves = ctx.createGain();
    this.leaves.gain.value = 0;
    tone.type = 'bandpass'; tone.frequency.value = 1400; tone.Q.value = 0.4;
    sway.frequency.value = 0.11; swing.gain.value = 600; // gusts
    sway.connect(swing).connect(tone.frequency);
    source.connect(tone).connect(this.leaves).connect(out);
    this.hum = ctx.createGain();
    this.hum.gain.value = 0;
    low.type = 'lowpass'; low.frequency.value = 420;
    for (const [hz, level] of [[100, 1], [200.4, 0.5], [299, 0.25], [50, 0.6]]) { // a transformer and a fridge or two
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = hz; g.gain.value = level;
      o.connect(g).connect(low);
      o.start();
    }
    low.connect(this.hum).connect(out);
    source.start();
    sway.start();
  }

  /** Call once a frame. */
  update({ forest, settlement }: Around, dt: number): void {
    const now = this.ctx.currentTime;
    this.leaves.gain.setTargetAtTime(a.leaves_gain * (0.25 + 0.75 * forest), now, 0.8);
    this.hum.gain.setTargetAtTime(a.hum_gain * settlement, now, 0.8);
    if (this.random() < a.birds_per_s * (0.25 + 0.75 * forest) * dt) this.bird(a.bird_gain * (0.4 + 0.6 * this.random()));
    if (settlement > 0.2 && this.random() < a.taps_per_s * dt) this.tap(a.tap_gain * settlement);
  }

  /** A short phrase of sliding whistles, somewhere to one side. */
  private bird(level: number): void {
    const pan = this.ctx.createStereoPanner(), base = 2400 + this.random() * 2400, step = 0.09 + this.random() * 0.1, notes = 2 + Math.floor(this.random() * 5), rise = this.random() * 0.5 - 0.2;
    pan.pan.value = this.random() * 1.8 - 0.9;
    pan.connect(this.out);
    for (let i = 0; i < notes; i++) this.note(base * (1 + (i % 2) * 0.18), base * (1 + rise), level, this.ctx.currentTime + 0.01 + i * step, step * 0.75, pan, i === notes - 1);
  }

  /** Somebody at work with a hammer. */
  private tap(level: number): void {
    const pan = this.ctx.createStereoPanner(), at = this.ctx.currentTime + 0.01, n = 1 + Math.floor(this.random() * 3);
    pan.pan.value = this.random() * 1.2 - 0.6;
    pan.connect(this.out);
    for (let i = 0; i < n; i++) this.note(1850, 1700, level, at + i * 0.32, 0.16, pan, i === n - 1);
  }

  private note(from: number, to: number, level: number, at: number, seconds: number, out: AudioNode, last: boolean): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + seconds);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + seconds + 0.02);
    o.onended = () => { g.disconnect(); if (last) out.disconnect(); };
  }
}
