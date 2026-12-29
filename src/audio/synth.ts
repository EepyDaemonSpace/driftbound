const TAU = Math.PI * 2;

/** The 2JZ straight-six fires 1-5-3-6-2-4, evenly, every 120 degrees of crank. */
const FIRING_ORDER = [1, 5, 3, 6, 2, 4];
/** No two cylinders fill or burn quite alike. */
const CYLINDER_LEVEL = [1, 0.94, 1.05, 0.97, 1.03, 0.92];
/** Header pipe lengths, m: the front and rear three cylinders each share a side of the turbo. */
const HEADER_M = [0.62, 0.55, 0.5, 0.52, 0.58, 0.66];
const EXHAUST_M = 3.1;

/** Exhaust flow of one cylinder `t` seconds after its valve opens: a sharp blowdown, then the piston pushing out the rest. */
function exhaustPulse(t: number, rpm: number, load: number): number {
  const degrees = t * rpm * 6, rise = 0.00022 + 1.1 / rpm;
  if (degrees < 0 || degrees > 240) return 0;
  const blowdown = (t / rise) * Math.exp(1 - t / rise), push = Math.sin(degrees / 240 * Math.PI) ** 2;
  return blowdown * (0.16 + 0.84 * load) + push * (0.28 - 0.4 * (1 - load));
}

/**
 * A seamless loop of `cycles` engine cycles of a 2JZ at `rpm`. Each cylinder's exhaust pulse travels its header pipe into one of
 * two collectors, then through a long exhaust whose open end reflects part of it back; the gas rushing past adds the roar.
 * `load` is 1 at full throttle and 0 on the overrun. Loops with equal `cycles` stay in step at any speed.
 */
export function engineLoop(sampleRate: number, rpm: number, load: number, cycles: number, random: () => number): Float32Array {
  const length = Math.round(cycles * 120 / rpm * sampleRate), cycle = length / cycles, out = new Float32Array(length);
  const sides = [new Float32Array(length), new Float32Array(length)], sound = 480; // m/s in hot gas
  const uneven = 0.05 + 0.1 * Math.max(0, 1 - rpm / 2500) + 0.06 * (1 - load);
  for (let c = 0; c < cycles; c++) FIRING_ORDER.forEach((cylinder, k) => {
    const level = CYLINDER_LEVEL[cylinder - 1] * (1 + (random() - 0.5) * 2 * uneven), side = sides[cylinder > 3 ? 1 : 0];
    const start = (c + k / 6 + (random() - 0.5) * 0.003) * cycle + HEADER_M[cylinder - 1] / sound * sampleRate;
    for (let n = Math.ceil(start), end = start + cycle / 3; n < end; n++) side[(n + length) % length] += level * exhaustPulse((n - start) / sampleRate, rpm, load);
  });
  const hiss = noiseLoop(length, random), warm = Math.min(length, Math.round(sampleRate * 0.35));
  const delay = (metres: number): number => Math.max(1, Math.round(2 * metres / sound * sampleRate));
  const collectors = [0.42, 0.47].map(m => ({ line: new Float32Array(delay(m)), low: 0 })), pipe = new Float32Array(delay(EXHAUST_M)), box = new Float32Array(delay(0.34));
  let pipeLow = 0, muffled = 0, rumble = 0, air = 0, airLow = 0;
  const follow = (hz: number): number => 1 - Math.exp(-TAU * hz / sampleRate);
  const kCollector = follow(3600), kPipe = follow(2200), kMuffler = follow(1500 + 2300 * load), kRumble = follow(32), kAir = follow(3200), kAirLow = follow(260);
  // The run-in fills the pipes with the end of the loop, so the loop starts as it ends.
  for (let i = -warm; i < length; i++) {
    const at = (i + length) % length, step = i + warm;
    let gas = 0, flow = 0;
    collectors.forEach((c, side) => {
      const slot = step % c.line.length, input = sides[side][at];
      c.low += kCollector * (c.line[slot] - c.low);
      const wave = input - 0.42 * c.low;
      c.line[slot] = wave;
      gas += wave * (side ? 0.92 : 1); // unequal sides give the six its growl at half the firing rate
      flow += Math.abs(input);
    });
    air += kAir * (hiss[at] - air);
    airLow += kAirLow * (air - airLow);
    gas = Math.tanh(gas * (0.8 + 1.3 * load)) + (air - airLow) * flow * (0.06 + 0.1 * load);
    const slot = step % pipe.length;
    pipeLow += kPipe * (pipe[slot] - pipeLow);
    const wave = gas - 0.5 * pipeLow;
    pipe[slot] = wave;
    const boxSlot = step % box.length, chamber = wave + 0.35 * box[boxSlot];
    box[boxSlot] = chamber;
    muffled += kMuffler * (chamber - muffled);
    rumble += kRumble * (muffled - rumble);
    if (i >= 0) out[at] = muffled - rumble + 0.16 * (chamber - muffled);
  }
  return normalize(out, 1.15);
}

/** Slow random movement around 0 that meets itself at the loop's end; `fastest` is in turns per loop. */
function drifting(length: number, fastest: number, random: () => number): (n: number) => number {
  const parts = Array.from({ length: 14 }, () => ({ turns: 1 + Math.floor(random() * fastest), phase: random() * TAU }));
  return n => parts.reduce((sum, p) => sum + Math.sin(TAU * p.turns * n / length + p.phase), 0) / 2.6;
}

/** A seamless loop of tread scrubbing sideways: a coarse, tearing roar. */
export function scrubLoop(sampleRate: number, random: () => number): Float32Array {
  const length = sampleRate * 4, hiss = noiseLoop(length, random), tear = drifting(length, 420, random), out = new Float32Array(length);
  let low = 0, high = 0, gate = 0, grain = 0;
  for (let i = -2000; i < length; i++) {
    const n = (i + length) % length;
    low += 0.36 * (hiss[n] - low);
    high += 0.07 * (low - high);
    grain += 0.02 * (Math.abs(hiss[(n * 7) % length]) - grain);
    if (n % 24 === 0) gate = 0.75 + 0.3 * tear(n);
    if (i >= 0) out[n] = (low - high * 0.8) * Math.max(0.15, gate) * (0.5 + grain);
  }
  return normalize(out, 1.5);
}

/** White noise whose ends meet. */
export function noiseLoop(length: number, random: () => number): Float32Array {
  return Float32Array.from({ length }, () => random() * 2 - 1);
}

function normalize(x: Float32Array, drive: number): Float32Array {
  let mean = 0, peak = 0;
  for (const v of x) mean += v / x.length;
  for (const v of x) peak = Math.max(peak, Math.abs(v - mean));
  return x.map(v => Math.tanh((v - mean) / peak * drive) / Math.tanh(drive));
}

/** Levels of the engine layers at `rpm`: only the two nearest sound. They run in step, so their levels add up to 1. */
export function layerGains(rpm: number, layers: readonly number[]): number[] {
  const last = layers.length - 1;
  return layers.map((at, i) => {
    if ((i === 0 && rpm <= at) || (i === last && rpm >= at)) return 1;
    const other = rpm < at ? layers[i - 1] : layers[i + 1];
    if (other === undefined) return 1;
    return Math.max(0, 1 - (rpm - at) / (other - at));
  });
}

/** The echo of open ground and a distant wall: noise dying away and losing its treble. */
export function echo(sampleRate: number, random: () => number): Float32Array {
  let low = 0;
  return Float32Array.from({ length: Math.round(sampleRate * 0.5) }, (_, n) => {
    const t = n / sampleRate;
    low += (0.5 * Math.exp(-t * 7) + 0.03) * (random() * 2 - 1 - low);
    return t < 0.012 ? 0 : low * Math.exp(-t * 11);
  });
}
