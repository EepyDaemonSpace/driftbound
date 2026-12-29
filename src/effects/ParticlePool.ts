/** One puff of smoke, dust or spray. */
export interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number; growth: number;
  age: number; life: number;
  alpha: number;
  color: readonly number[];
  /** Height of the ground below it. */
  ground: number;
  /** Sunlight that gets to it through the other puffs, 0 to 1. */
  sunlit: number;
}

/** A fixed number of particles; when all are in use, the oldest is reused. */
export class ParticlePool {
  readonly particles: Particle[];
  private next = 0;
  private turn = 0;

  constructor(size: number) {
    this.particles = Array.from({ length: size }, () => ({
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, growth: 0, age: 1, life: 0, alpha: 0, color: [0, 0, 0], ground: 0, sunlit: 1,
    }));
  }

  add(p: Particle): void {
    Object.assign(this.particles[this.next], p);
    this.next = (this.next + 1) % this.particles.length;
  }

  step(dt: number): void {
    const drag = Math.exp(-1.6 * dt);
    for (const p of this.particles) {
      if (p.age >= p.life) continue;
      p.age += dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= drag; p.vy *= drag; p.vz *= drag;
      p.size += p.growth * dt;
    }
  }

  /** Works out how much smoke stands between each puff and the sun. A quarter of the puffs per call keeps it cheap. */
  shade(sun: { x: number; y: number; z: number }): void {
    const all = this.particles, density = all.map(p => opacity(p));
    for (let i = this.turn; i < all.length; i += 4) {
      if (density[i] === 0) continue;
      const p = all[i];
      let smoke = 0;
      for (let j = 0; j < all.length; j++) {
        if (density[j] === 0 || j === i) continue;
        const o = all[j], x = o.x - p.x, y = o.y - p.y, z = o.z - p.z, along = x * sun.x + y * sun.y + z * sun.z;
        if (along <= 0) continue;
        const near = 1 - (x * x + y * y + z * z - along * along) / (o.size * o.size / 4);
        if (near > 0) smoke += near * density[j];
      }
      p.sunlit += (Math.exp(-0.55 * smoke) - p.sunlit) * 0.6;
    }
    this.turn = (this.turn + 1) % 4;
  }

  clear(): void { for (const p of this.particles) p.age = p.life; }
}

/** Opacity now: a quick fade in, then a slow fade out. 0 once the particle has died. */
export function opacity(p: Particle): number {
  if (p.age >= p.life) return 0;
  const t = p.age / p.life;
  return p.alpha * Math.min(1, t / 0.08) * (1 - t) ** 1.4;
}
