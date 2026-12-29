import tuning from '../data/audio.json';
import { randomFrom } from '../utils/math';
import { slideSpeed, slideStrength } from '../effects/slide';
import { clamp } from '../utils/math';
import type { Vehicle } from '../vehicle/Vehicle';
import { echo, engineLoop, layerGains, noiseLoop, scrubLoop } from './synth';

/** What the car sounds like right now. */
export interface SoundState {
  rpm: number; throttle: number; gear: number; speed: number;
  /** Sliding on tarmac, on wet tarmac, and rolling or sliding on loose ground, 0 to 1. */
  squeal: number; wet: number; loose: number;
  /** The front and the rear pair on tarmac: how hard they slide, 0 to 1, and how fast, m/s. */
  axles: { strength: number; slide: number }[];
}

/** Reads the car. */
export function soundState(v: Vehicle): SoundState {
  const s: SoundState = {
    rpm: v.drivetrain.rpm, throttle: v.transmission.shifting ? 0 : clamp(v.transmission.throttle, 0, 1), gear: v.transmission.gear, speed: v.speed,
    squeal: 0, wet: 0, loose: 0, axles: [{ strength: 0, slide: 0 }, { strength: 0, slide: 0 }],
  };
  for (const w of v.wheels) {
    if (!w.grounded) continue;
    const strength = slideStrength(v, w), rolling = Math.min(1, v.speed / 25);
    if (w.surface === 'asphalt') {
      const axle = s.axles[w.front ? 0 : 1];
      s.squeal = Math.max(s.squeal, strength);
      axle.strength = Math.max(axle.strength, strength);
      axle.slide = Math.max(axle.slide, slideSpeed(v, w));
    }
    else if (w.surface === 'wet_asphalt') s.wet = Math.max(s.wet, strength, rolling * 0.6);
    else s.loose = Math.max(s.loose, strength, rolling * 0.7);
  }
  return s;
}

/** Samples a second of the made loops: plenty for these sounds, and quick to make. */
export const RATE = 24000;
const IDLE_RPM = 800;

/** Every loop the car needs; `squeal` is the recorded one. Make it while the game loads: it takes too long for the middle of a drive. */
export function makeLoops(squeal: Float32Array): { engine: { load: Float32Array; coast: Float32Array }[]; squeal: Float32Array; scrub: Float32Array; noise: Float32Array } {
  const random = randomFrom(23), { layer_rpm, loop_cycles } = tuning.engine;
  // The same seed for every loop: the uneven firing then matches when one fades into another.
  const at = (rpm: number, load: number): Float32Array => engineLoop(RATE, rpm, load, loop_cycles, randomFrom(7));
  return { engine: layer_rpm.map(rpm => ({ load: at(rpm, 1), coast: at(rpm, 0) })), squeal, scrub: scrubLoop(RATE, random), noise: noiseLoop(RATE * 2, random) };
}

/** Engine, turbo, tires, wind and knocks, all made in code (GDD 9.2). Fixed voices play all the time; only their levels move. */
export class VehicleAudio {
  private readonly random = randomFrom(23);
  private readonly layers: { rpm: number; load: GainNode; coast: GainNode; sources: AudioBufferSourceNode[] }[];
  private readonly engine: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly whistle: { osc: OscillatorNode; gain: GainNode; rush: GainNode; band: BiquadFilterNode };
  private wander = 0;
  private readonly tires: { howl: AudioBufferSourceNode; howlGain: GainNode; scrub: AudioBufferSourceNode; scrubGain: GainNode; wander: number }[];
  private readonly loose: GainNode;
  private readonly wet: GainNode;
  private readonly wind: { gain: GainNode; filter: BiquadFilterNode };
  private readonly noise: AudioBuffer;
  private spool = 0;
  private lastThrottle = 0;
  private lastGear = 1;
  private overrun = 0;
  private lastImpact = -1;

  constructor(private readonly ctx: BaseAudioContext, private readonly vehicle: AudioNode, environment: AudioNode, loops: ReturnType<typeof makeLoops>) {
    const buffer = (data: Float32Array, rate = RATE): AudioBuffer => {
      const b = ctx.createBuffer(1, data.length, rate);
      b.getChannelData(0).set(data);
      return b;
    };
    const loop = (b: AudioBuffer, to: AudioNode, from = 0): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.connect(to);
      s.start(0, from);
      return s;
    };
    this.noise = buffer(loops.noise);
    this.engine = this.gain(vehicle);
    this.tone = this.filter('lowpass', 1500, 0.6, this.engine);
    const space = ctx.createConvolver(), far = this.gain(vehicle);
    space.buffer = buffer(echo(ctx.sampleRate, this.random), ctx.sampleRate); // a convolver takes only the context's own rate
    far.gain.value = tuning.engine.echo;
    this.engine.connect(space).connect(far);
    this.layers = loops.engine.map(data => {
      const rpm = tuning.engine.loop_cycles * 120 * RATE / data.load.length, load = this.gain(this.tone), coast = this.gain(this.tone);
      const sources = [loop(buffer(data.load), load), loop(buffer(data.coast), coast)];
      for (const s of sources) s.playbackRate.value = IDLE_RPM / rpm; // in step from the first moment
      return { rpm, load, coast, sources };
    });
    const osc = ctx.createOscillator(), whistle = this.gain(vehicle);
    osc.connect(whistle);
    osc.start();
    const rush = this.gain(vehicle), band = this.filter('bandpass', 2500, 2.2, rush);
    loop(this.noise, band);
    this.whistle = { osc, gain: whistle, rush, band };
    const howl = buffer(loops.squeal), scrub = buffer(loops.scrub);
    this.tires = [0, 0.7].map(from => { // the two axles play different parts of the same loops
      const howlGain = this.gain(vehicle), scrubGain = this.gain(vehicle);
      return { wander: 0, howlGain, scrubGain, howl: loop(howl, howlGain, from), scrub: loop(scrub, scrubGain, from) };
    });
    this.loose = this.gain(vehicle);
    loop(this.noise, this.filter('lowpass', 620, 0.7, this.loose));
    this.wet = this.gain(vehicle);
    loop(this.noise, this.filter('bandpass', 3800, 0.5, this.wet));
    const wind = this.gain(environment), filter = this.filter('lowpass', 300, 0.6, wind);
    loop(this.noise, filter);
    this.wind = { gain: wind, filter };
  }

  /** Follows the car; call once per frame. */
  update(s: SoundState, dt: number): void {
    const t = tuning, e = t.engine, set = (p: AudioParam, value: number, lag = 0.03): void => { p.setTargetAtTime(value, this.ctx.currentTime, lag); };
    const levels = layerGains(s.rpm, e.layer_rpm);
    this.wander += (this.random() - 0.5) * e.wander - this.wander * 0.08; // no engine holds its speed exactly
    const speed = Math.max(s.rpm, 300) * (1 + this.wander);
    this.layers.forEach((l, i) => {
      set(l.load.gain, levels[i] * s.throttle);
      set(l.coast.gain, levels[i] * (1 - s.throttle));
      for (const source of l.sources) set(source.playbackRate, speed / l.rpm, 0.015);
    });
    set(this.engine.gain, e.idle_gain + e.load_gain * s.throttle + e.rpm_gain * clamp(s.rpm / 7000, 0, 1));
    set(this.tone.frequency, e.closed_cutoff_hz + (e.open_cutoff_hz - e.closed_cutoff_hz) * s.throttle + s.rpm * e.cutoff_per_rpm);

    const boost = s.throttle * clamp((s.rpm - t.turbo.start_rpm) / (t.turbo.full_rpm - t.turbo.start_rpm), 0, 1);
    const lifted = this.lastThrottle > 0.5 && s.throttle < 0.25;
    // Boost with nowhere to go chops back through the compressor, slower and softer each time.
    if (lifted && this.spool > 0.4) for (let k = 0, at = 0; k < t.turbo.flutters; k++, at += 0.042 + k * 0.007) {
      this.burst(t.turbo.flutter_gain * this.spool * 0.8 ** k, 0.05, 'bandpass', 2300 - k * 130, 1100, at);
    }
    if (lifted) this.spool *= 0.35;
    this.spool += (boost - this.spool) * Math.min(1, dt / t.turbo.spool_s);
    set(this.whistle.gain.gain, t.turbo.whistle_gain * this.spool ** 2);
    const whine = t.turbo.low_hz + (t.turbo.high_hz - t.turbo.low_hz) * this.spool;
    set(this.whistle.osc.frequency, whine);
    set(this.whistle.rush.gain, t.turbo.rush_gain * this.spool ** 1.5);
    set(this.whistle.band.frequency, whine * 0.7);

    // Unburnt fuel popping in the exhaust for a moment after lifting off.
    if (lifted && s.rpm > t.overrun.min_rpm) this.overrun = 0.7;
    this.overrun = s.throttle > 0.3 ? 0 : Math.max(0, this.overrun - dt);
    if (this.overrun > 0 && this.random() < t.overrun.pops_per_s * dt) this.burst(t.overrun.gain * (0.4 + this.random() * 0.6), 0.05, 'lowpass', 900, 300);
    if (s.gear !== this.lastGear) this.burst(t.shift_gain, 0.07, 'lowpass', 420, 120);
    this.lastThrottle += (s.throttle - this.lastThrottle) * Math.min(1, dt * 12);
    if (lifted) this.lastThrottle = 0;
    this.lastGear = s.gear;

    // A tire on the edge howls; one spinning or sliding fast drowns its howl in a tearing roar.
    this.tires.forEach((tire, i) => {
      const { strength, slide } = s.axles[i], k = t.tires, fast = clamp(slide / k.full_slide_mps, 0, 1);
      const howls = clamp(slide / k.howl_slide_mps, 0, 1) * (1 - 0.45 * fast);
      tire.wander += (this.random() - 0.5) * k.wander - tire.wander * 0.02; // hides that the recording repeats
      const pitch = (1 + tire.wander) * (k.low_rate + (k.high_rate - k.low_rate) * fast) * (i === 0 ? k.front_pitch : 1);
      set(tire.howlGain.gain, k.squeal_gain * strength * howls, 0.07);
      set(tire.scrubGain.gain, k.scrub_gain * strength * (0.35 + 0.65 * fast), 0.05);
      set(tire.howl.playbackRate, pitch, 0.12);
      set(tire.scrub.playbackRate, 0.75 + 0.5 * fast, 0.12);
    });
    set(this.loose.gain, t.tires.loose_gain * s.loose, 0.05);
    set(this.wet.gain, t.tires.wet_gain * s.wet, 0.05);
    const air = clamp(s.speed / t.wind.full_speed_mps, 0, 1);
    set(this.wind.gain.gain, t.wind.gain * air ** 1.6, 0.1);
    set(this.wind.filter.frequency, 250 + 1300 * air, 0.1);
  }

  /** A knock, for a collision of `force` newtons. At most eight a second. */
  impact(force: number): void {
    const t = tuning.impact, now = this.ctx.currentTime;
    if (force < t.min_force_n || now - this.lastImpact < 0.12) return;
    this.lastImpact = now;
    const hard = clamp(force / t.full_force_n, 0.15, 1);
    this.burst(t.gain * hard, 0.28, 'lowpass', 900 * hard + 200, 90);
  }

  /** A short noise through a sweeping filter, `after` seconds from now. */
  private burst(level: number, seconds: number, type: BiquadFilterType, from: number, to: number, after = 0): void {
    const now = this.ctx.currentTime + after, source = this.ctx.createBufferSource(), gain = this.gain(this.vehicle), filter = this.filter(type, from, 1.2, gain);
    source.buffer = this.noise;
    source.connect(filter);
    filter.frequency.setValueAtTime(from, now);
    filter.frequency.exponentialRampToValueAtTime(to, now + seconds);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + seconds);
    source.onended = () => gain.disconnect();
    source.start(now, this.random() * 1.5, seconds);
  }

  private gain(to: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.connect(to);
    return g;
  }

  private filter(type: BiquadFilterType, frequency: number, q: number, to: AudioNode): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    f.connect(to);
    return f;
  }
}
