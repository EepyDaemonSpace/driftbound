import { Simulation } from '../../src/app/Simulation';
import { PhysicsWorld, } from '../../src/physics/PhysicsWorld';
import type { CourseDefinition } from '../../src/physics/SurfaceQuery';
import coupe from '../../src/data/vehicle_coupe.json';
import { DEG, clamp } from '../../src/utils/math';
import { noInput, type DriverInput } from '../../src/vehicle/Transmission';
import type { VehicleDefinition } from '../../src/vehicle/VehicleConfig';

/** An endless flat pad of one surface: the skidpad of GDD 17.2. */
export const flat = (surface = 'asphalt'): CourseDefinition => ({
  base_surface: surface, spawn: { x: 0, z: 0, heading_deg: 0 },
  bounds: { min_x: -950, max_x: 950, min_z: -950, max_z: 950 }, pads: [], roads: [], barriers: [], cones: [],
});

export async function makeSim(course = flat(), edit?: (d: VehicleDefinition) => void): Promise<Simulation> {
  await PhysicsWorld.init();
  const def: VehicleDefinition = structuredClone(coupe);
  edit?.(def);
  const sim = new Simulation(course, def);
  run(sim, 0.5); // settle on the springs
  return sim;
}

export type Driver = (sim: Simulation, t: number) => Partial<DriverInput>;

/** Runs `seconds`, asking the driver each step; `watch` sees the state after each step. */
export function run(sim: Simulation, seconds: number, driver: Driver = () => ({}), watch?: (sim: Simulation, t: number) => void): void {
  const n = Math.round(seconds / sim.stepS);
  for (let i = 0; i < n; i++) {
    const t = i * sim.stepS;
    sim.step({ ...noInput(), ...driver(sim, t) });
    watch?.(sim, t);
  }
}

/** Accelerates in a straight line to a speed, m/s. */
export function launchTo(sim: Simulation, speed: number): void {
  for (let i = 0; i < 3000 && sim.vehicle.forwardSpeed < speed; i++) sim.step({ ...noInput(), throttle: 1 });
}

/**
 * A plain feedback driver holding a drift angle (degrees, positive nose left): it steers toward the travel
 * direction and trims with angle error and yaw rate, using only the player's inputs.
 */
export function holdDrift(angleDeg: number, throttle: number): Driver {
  return sim => {
    const v = sim.vehicle, error = v.driftAngle - angleDeg * DEG;
    const wheel = -v.driftAngle - 1.2 * error - 0.35 * (v.yawRate - Math.sign(angleDeg) * 0.6); // positive left
    return { steer: steerFor(sim, wheel), throttle: clamp(throttle + 0.8 * Math.sign(angleDeg) * -error, 0, 1) };
  };
}

/** The steer input that asks for a front wheel angle (radians, positive left). */
export function steerFor(sim: Simulation, angle: number): number {
  const v = sim.vehicle, max = v.def.steering.max_angle_deg * DEG, limit = v.steering.limit(v.speed);
  const side = -(v.velocity.x * Math.cos(headingOf(sim)) - v.velocity.z * Math.sin(headingOf(sim)));
  const slide = v.forwardSpeed > 1 ? Math.atan2(side + v.yawRate * v.wheels[0].armX, v.forwardSpeed) : 0;
  const range = angle > 0 ? Math.min(max, limit + Math.max(0, slide)) : Math.min(max, limit + Math.max(0, -slide));
  return clamp(-angle / range, -1, 1);
}

export const headingOf = (sim: Simulation): number => Math.atan2(-sim.vehicle.forward.x, -sim.vehicle.forward.z);
export const deg = (rad: number): number => rad / DEG;
