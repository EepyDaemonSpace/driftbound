/** Fixed-step accumulator (GDD 6.3): simulation time never depends on the render rate. */
export class PhysicsStepper {
  private accumulator = 0;

  constructor(readonly stepS: number, readonly maxSteps: number) {}

  /** How far rendering sits between the previous and the current physics state, 0 to 1. */
  get alpha(): number { return Math.min(1, this.accumulator / this.stepS); }

  /** Runs the steps due after `frameS` seconds. A long stall is dropped, never replayed. */
  advance(frameS: number, step: () => void): number {
    this.accumulator += Math.max(0, frameS);
    let n = 0;
    // The epsilon stops rounding from delaying a step that is exactly due.
    while (this.accumulator >= this.stepS - 1e-9 && n < this.maxSteps) {
      step();
      this.accumulator -= this.stepS;
      n++;
    }
    if (this.accumulator >= this.stepS) this.accumulator = 0;
    if (this.accumulator < 0) this.accumulator = 0;
    return n;
  }

  reset(): void { this.accumulator = 0; }
}
