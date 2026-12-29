import type { ZoneRoute } from '../physics/SurfaceQuery';
import type { DriftScoring } from './DriftScoring';

export const TIERS = ['bronze', 'silver', 'gold', 'elite'] as const;
export type Tier = typeof TIERS[number];
/** What a challenge measures (GDD 7.7): points, linked drifts in one combo, the longest drift in seconds, clipping points hit, or seconds taken. */
export type ChallengeKind = 'drift' | 'chain' | 'hold' | 'precision' | 'time';
export interface ChallengeConfig { corridor_m: number; stall_s: number; clip_radius_m: number; hold_window_s: number }
/** How a run ended, what it scored and the medal it earned. */
export interface ChallengeResult { how: 'finished' | 'left' | 'stalled'; score: number; tier: Tier | null; record: boolean }

/**
 * One challenge along a stretch of road, or for `hold` in a round area (GDD 7.6, 7.7). A run starts by crossing the start line
 * forward and ends past the finish, too far from the road, or after no new ground for a while. A drift score counts only on
 * new ground, so circling on the spot earns nothing. A hold run starts with begin() and lasts a fixed time.
 */
export class Challenge {
  running = false;
  /** Meters covered in this run. */
  progress = 0;
  /** Seconds since the run began. */
  time = 0;
  /** The last finished or broken run, until the next one starts. */
  result: ChallengeResult | null = null;
  /** Best finished run, those of earlier visits included; 0 for none. */
  best = 0;
  /** Which clipping points this run has hit. */
  readonly clipped: boolean[];
  private bankedBefore = 0;
  private most = 0;
  private idle = 0;
  /** Progress when `idle` last began: a car pushing at a post creeps, so only a whole meter counts as moving on. */
  private mark = 0;
  /** Meters past the start line one step ago, or null just after the car was moved. */
  private past: number | null = null;

  constructor(
    readonly name: string, readonly kind: ChallengeKind, readonly route: ZoneRoute, readonly tiers: Record<Tier, number>, private readonly c: ChallengeConfig,
  ) { this.clipped = route.clips.map(() => false); }

  /** True when a lower result is the better one. */
  get lowWins(): boolean { return this.kind === 'time'; }
  /** True when a result reaches a medal's mark. */
  reaches(score: number, mark: number): boolean { return this.lowWins ? score <= mark : score >= mark; }
  /** The best medal a result earns. */
  tierFor(score: number): Tier | null { return TIERS.filter(t => this.reaches(score, this.tiers[t])).pop() ?? null; }
  /** How far the run has come, 0 to 1. */
  get share(): number { return this.kind === 'hold' ? this.time / this.c.hold_window_s : this.progress / this.route.length; }
  /** Seconds a hold run lasts. */
  get windowS(): number { return this.c.hold_window_s; }
  /** The medal held, or null. */
  get medal(): Tier | null { return this.best > 0 ? this.tierFor(this.best) : null; }

  /** This run's result so far; for a drift score the open combo is included. */
  score(s: DriftScoring): number {
    switch (this.kind) {
      case 'drift': return s.banked - this.bankedBefore + s.pending * s.multiplier;
      case 'chain': case 'hold': return this.most;
      case 'precision': return this.clipped.filter(Boolean).length;
      case 'time': return this.time;
    }
  }

  /** The car was put somewhere else. `restart` also drops the run. */
  moved(restart: boolean): void {
    this.past = null;
    if (restart) { this.running = false; this.result = null; this.progress = 0; }
  }

  /** Starts a run now. */
  begin(scoring: DriftScoring): void {
    scoring.settle(); // points from before the line stay out of the run
    this.running = true;
    this.result = null;
    this.progress = this.idle = this.mark = this.most = this.time = 0;
    this.clipped.fill(false);
    this.bankedBefore = scoring.banked;
  }

  /** Follows the car for one step. Returns the challenge's share in the score rate, 0 or 1. */
  update(dt: number, x: number, z: number, scoring: DriftScoring): number {
    if (!this.running) {
      if (this.kind === 'hold' || !this.starts(x, z)) return 1;
      this.begin(scoring);
    }
    this.time += dt;
    if (this.kind === 'chain') this.most = Math.max(this.most, scoring.links);
    if (this.kind === 'hold') {
      this.most = Math.max(this.most, scoring.held);
      if (Math.hypot(x - this.route.start.x, z - this.route.start.z) > this.route.halfWidth) return this.end('left', scoring);
      return this.time >= this.c.hold_window_s ? this.end('finished', scoring) : 1;
    }
    if (scoring.drifting) this.route.clips.forEach((p, i) => { if (Math.hypot(x - p.x, z - p.z) < this.c.clip_radius_m) this.clipped[i] = true; });
    const { away, along } = this.nearest(x, z);
    if (away > this.c.corridor_m) return this.end('left', scoring);
    // The line only counts from the last tenth of the way, or a round trip would end where it starts.
    if (along >= this.route.length && this.progress > this.route.length * 0.9) { this.progress = this.route.length; return this.end('finished', scoring); }
    const fresh = along > this.progress;
    if (fresh) this.progress = along;
    if (this.progress >= this.mark + 1) { this.mark = this.progress; this.idle = 0; }
    this.idle += dt;
    return this.idle > this.c.stall_s ? this.end('stalled', scoring) : fresh || this.kind !== 'drift' ? 1 : 0;
  }

  private starts(x: number, z: number): boolean {
    const g = this.route.start, dx = x - g.x, dz = z - g.z, fx = -Math.sin(g.heading), fz = -Math.cos(g.heading);
    const past = dx * fx + dz * fz, before = this.past;
    this.past = past;
    return before !== null && before < 0 && past >= 0 && Math.abs(dx * fz - dz * fx) <= this.route.halfWidth + 1;
  }

  private end(how: ChallengeResult['how'], scoring: DriftScoring): number {
    if (this.kind === 'drift') scoring.settle();
    const score = this.score(scoring), finished = how === 'finished', record = finished && score > 0 && (this.best === 0 || (this.lowWins ? score < this.best : score > this.best));
    if (record) this.best = score;
    this.result = { how, score, tier: finished ? this.tierFor(score) : null, record };
    this.running = false;
    this.past = null;
    return 1;
  }

  /** The nearest point of the route within reach of what is already covered: how far off it the car is, and how far along. */
  private nearest(x: number, z: number): { away: number; along: number } {
    const { line, at } = this.route;
    let least = Infinity, along = 0;
    for (let i = 0; i < line.length - 1; i++) {
      if (at[i] > this.progress + 60) break; // a round trip starts and ends in the same place, and hairpins lie side by side
      const a = line[i], dx = line[i + 1][0] - a[0], dz = line[i + 1][1] - a[1];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
      if (d < least) { least = d; along = at[i] + (at[i + 1] - at[i]) * t; }
    }
    return { away: least, along };
  }
}
