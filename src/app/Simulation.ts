import settings from '../data/app_settings.json';
import courseData from '../data/world_sandbox.json';
import driftData from '../data/gameplay_drift.json';
import coupe from '../data/vehicle_coupe.json';
import { DriftDetector, type DriftSample } from '../gameplay/DriftDetector';
import { DriftScoring } from '../gameplay/DriftScoring';
import { Challenge, type ChallengeKind } from '../gameplay/Challenge';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { plantGroves, type Plant } from '../physics/Scenery';
import { SURFACES, SurfaceQuery, type CourseDefinition } from '../physics/SurfaceQuery';
import { DEG } from '../utils/math';
import { tuned, type Setup } from '../vehicle/setup';
import { noInput, type DriverInput } from '../vehicle/Transmission';
import { Vehicle } from '../vehicle/Vehicle';
import { validateVehicle, type VehicleDefinition } from '../vehicle/VehicleConfig';

/** Everything that advances in fixed steps, with no rendering, so tests run the same car as the game. */
export class Simulation {
  readonly physics: PhysicsWorld;
  readonly surfaces: SurfaceQuery;
  readonly plants: Plant[];
  readonly vehicle: Vehicle;
  readonly detector = new DriftDetector(driftData.detection);
  readonly scoring = new DriftScoring(driftData.scoring);
  readonly challenges: Challenge[];
  /** The challenge last begun or asked for, or null. */
  chosen: Challenge | null = null;
  readonly stepS = settings.physics.step_s;
  time = 0;
  private readonly sample: DriftSample = { speed: 0, angle: 0, rearSlip: 0, impact: 0 };

  /** Call PhysicsWorld.init() first. */
  constructor(readonly course: CourseDefinition = courseData, private readonly base: VehicleDefinition = coupe) {
    this.surfaces = new SurfaceQuery(course);
    this.challenges = (course.challenges ?? []).map((c, i) => new Challenge(c.name, c.kind as ChallengeKind, this.surfaces.routes[i], c.tiers, driftData.zone));
    this.plants = plantGroves(course, this.surfaces);
    this.physics = new PhysicsWorld(this.stepS, settings.physics.gravity, course, this.surfaces, this.plants);
    this.vehicle = new Vehicle(validateVehicle(base), this.physics, this.surfaces, settings.physics.gravity, settings.physics.tire_substeps);
    this.reset();
  }

  /** Car to the spawn point. */
  reset(): void { const s = this.course.spawn; this.place(s.x, s.z, s.heading_deg * DEG, true); }

  /** Car to one of the course's own places, at rest. Angles in degrees, as in the course data. */
  startAt(p: { x: number; z: number; heading_deg: number }): void { this.place(p.x, p.z, p.heading_deg * DEG, true); }

  /** The challenge to show: the one being run, else the one with a fresh result, else the one that starts nearest. */
  get zone(): Challenge | null {
    const p = this.vehicle.position, away = ({ route: { start: s } }: Challenge): number => Math.hypot(p.x - s.x, p.z - s.z);
    if (this.chosen?.running || this.chosen?.result) return this.chosen;
    return this.challenges.reduce<Challenge | null>((best, c) => (!best || away(c) < away(best) ? c : best), null);
  }

  /** Car to the run-up of a challenge, for a new try; without one, of the last or nearest. */
  startZone(c = this.zone): void {
    if (!c) return;
    const g = c.route.runUp;
    this.place(g.x, g.z, g.heading, true);
    this.chosen = c;
    if (c.kind === 'hold') c.begin(this.scoring);
  }

  /** Puts a setup on the car, then lets it settle on its springs where it stands. */
  tune(setup: Setup): void {
    const { position: p, forward: f } = this.vehicle;
    this.vehicle.tune(tuned(this.base, setup));
    this.place(p.x, p.z, Math.atan2(-f.x, -f.z));
    this.settle();
  }

  /** Runs a second with the brake on, so that a car on show rests as it would on the road. */
  settle(): void { for (let i = 0; i < 60; i++) this.step({ ...noInput(), brake: 1, clutch: 1 }); }

  /** Car back on the nearest road, or in the nearest open place. */
  recover(): void {
    const { position: p, forward: f } = this.vehicle, to = this.surfaces.nearestRespawn(p.x, p.z, Math.atan2(-f.x, -f.z));
    this.place(to.x, to.z, to.heading);
  }

  /** An open combo is dropped, banked points stay. */
  private place(x: number, z: number, heading: number, dropRun = false): void {
    for (const c of this.challenges) c.moved(dropRun);
    const banked = this.scoring.banked, best = this.scoring.best;
    this.vehicle.reset(x, z, heading);
    this.physics.resetCones();
    this.detector.reset();
    this.scoring.reset();
    this.scoring.banked = banked;
    this.scoring.best = best;
  }

  step(input: DriverInput): void {
    const v = this.vehicle, dt = this.stepS;
    v.applyForces(input, dt);
    this.physics.step();
    v.readBody();
    this.time += dt;
    const rl = v.wheels[2], rr = v.wheels[3], s = this.sample;
    s.speed = v.speed;
    s.angle = v.driftAngle;
    s.rearSlip = Math.max(rl.grounded ? rl.slip : 0, rr.grounded ? rr.slip : 0);
    s.impact = this.physics.impactForce;
    const surface = (SURFACES[rl.surface].score_factor + SURFACES[rr.surface].score_factor) / 2;
    let zone = 1;
    for (const c of this.chosen?.running ? [this.chosen] : this.challenges) {
      zone = c.update(dt, v.position.x, v.position.z, this.scoring);
      if (c.running) { this.chosen = c; break; }
    }
    this.scoring.update(dt, this.detector.update(dt, s), s, surface * zone);
  }

  dispose(): void { this.physics.dispose(); }
}
