// The browser car's behavior, written to tests/reference/ for the Godot port to match (docs/godot-migration.md).
// A failure here means the handling changed: if that was meant, run `npx vitest run reference -u`.
import { describe, expect, it } from 'vitest';
import settings from '../../../src/data/app_settings.json';
import coupe from '../../../src/data/vehicle_coupe.json';
import world from '../../../src/data/world_sandbox.json';
import { SurfaceQuery } from '../../../src/physics/SurfaceQuery';
import { Drivetrain } from '../../../src/vehicle/Drivetrain';
import { Steering } from '../../../src/vehicle/Steering';
import { TireModel } from '../../../src/vehicle/TireModel';
import { noInput, type DriverInput } from '../../../src/vehicle/Transmission';
import { validateVehicle } from '../../../src/vehicle/VehicleConfig';
import { makeSim } from '../../support/sim';

const def = validateVehicle(coupe);
const round = (v: number): number => Math.round(v * 1e4) / 1e4 + 0; // + 0 turns -0 into 0
/** JSON with one row of numbers to a line, so a change shows as a readable diff. */
const table = (columns: string[], rows: number[][]): string => `{"columns":${JSON.stringify(columns)},"rows":[\n${rows.map(r => JSON.stringify(r.map(round))).join(',\n')}\n]}`;
const save = (name: string, text: string): Promise<void> => expect(text + '\n').toMatchFileSnapshot(`../../reference/${name}.json`);

/** One part of a drive: how long it lasts, and what the driver holds. */
interface Phase { seconds: number; input: Partial<DriverInput> }
interface Drive { assist: boolean; phases: Phase[] }
const go = (seconds: number, input: Partial<DriverInput> = {}): Phase => ({ seconds, input });
// Fixed inputs, never reacting to the car, so the port can replay them exactly.
const DRIVES: Record<string, Drive> = {
  rest: { assist: false, phases: [go(2)] },
  launch: { assist: false, phases: [go(10, { throttle: 1 })] },
  brake: { assist: false, phases: [go(6, { throttle: 1 }), go(4, { brake: 1 })] },
  reverse: { assist: false, phases: [go(4, { brake: 1 })] },
  corner: { assist: false, phases: [go(3, { throttle: 1 }), go(4, { steer: 0.4, throttle: 0.3 })] },
  power_slide: { assist: false, phases: [go(3, { throttle: 1 }), go(1, { steer: 0.55, throttle: 0.3 }), go(2, { steer: 0.55, throttle: 1 })] },
  handbrake_slide: { assist: false, phases: [go(3, { throttle: 1 }), go(0.5, { steer: 1, handbrake: 1 }), go(2.5, { throttle: 0.5 })] },
  handbrake_slide_assist: { assist: true, phases: [go(3, { throttle: 1 }), go(0.5, { steer: 1, handbrake: 1 }), go(2.5, { throttle: 0.5 })] },
  lift_off_assist: { assist: true, phases: [go(5, { throttle: 1 }), go(1, { steer: 1, throttle: 1 }), go(2, { steer: 1 })] },
  clutch_kick: { assist: false, phases: [go(3, { throttle: 1 }), go(1, { steer: 0.55, throttle: 0.3 }), go(0.25, { steer: 0.55, throttle: 1, clutch: 1 }), go(2, { steer: 0.55, throttle: 0.6 })] },
};
const COLUMNS = ['time', 'x', 'y', 'z', 'speed', 'drift_angle', 'yaw_rate', 'steer_angle', 'rpm', 'gear', 'load_fl', 'load_fr', 'load_rl', 'load_rr', 'slip_rl', 'slip_rr'];

describe('reference for the Godot port', () => {
  it('drives', async () => {
    const parts: string[] = [];
    for (const [name, { assist, phases }] of Object.entries(DRIVES)) {
      const sim = await makeSim(), v = sim.vehicle, rows: number[][] = [];
      v.steering.assist = assist;
      let step = 0;
      const note = (): void => { rows.push([step * sim.stepS, v.position.x, v.position.y, v.position.z, v.speed, v.driftAngle, v.yawRate, v.steering.angle, v.drivetrain.rpm, v.transmission.gear, ...v.wheels.map(w => w.load), v.wheels[2].slip, v.wheels[3].slip]); };
      note();
      for (const { seconds, input } of phases) for (let i = Math.round(seconds / sim.stepS); i > 0; i--) {
        sim.step({ ...noInput(), ...input });
        if (++step % 6 === 0) note();
      }
      sim.dispose();
      parts.push(`${JSON.stringify(name)}:{"assist":${assist},"phases":${JSON.stringify(phases)},"trace":${table(COLUMNS, rows)}}`);
    }
    await save('drives', `{"step_s":${settings.physics.step_s},"tire_substeps":${settings.physics.tire_substeps},"gravity":${settings.physics.gravity},"settle_s":0.5,"drives":{\n${parts.join(',\n')}\n}}`);
  });

  it('tires', async () => {
    const tire = new TireModel(def.tires, def.mass_kg * settings.physics.gravity / 4), out = { longStiffness: 0, lateral: 0, slip: 0, limit: 0 }, rows: number[][] = [];
    for (const load of [500, 3000, 9000]) for (const vx of [-4, 0, 6, 25]) for (const vy of [-8, 0, 0.5, 12]) for (const roll of [0, 6, 40]) {
      const mu = tire.friction(load, def.tires.rear_grip_scale, 1);
      tire.evaluate(out, vx, vy, roll, load, mu, 1);
      rows.push([load, vx, vy, roll, mu, out.slip, out.limit, out.longStiffness, out.lateral]);
    }
    await save('tires', table(['load', 'vx', 'vy', 'roll_speed', 'friction', 'slip', 'limit', 'long_stiffness', 'lateral'], rows));
  });

  it('drivetrain', async () => {
    const h = settings.physics.step_s / settings.physics.tire_substeps, rows: number[][] = [];
    for (const throttle of [0, 0.05, 0.5, 1]) for (const ratio of [0, 13.6, 5.9, -13.9]) for (const clutch of [0, 0.5, 1]) {
      const d = new Drivetrain(def), turn = Math.sign(ratio) || 1;
      d.engineSpeed = 420; d.left = 30 * turn; d.right = 38 * turn;
      for (let i = 0; i < 8; i++) d.step(h, throttle, ratio, clutch);
      rows.push([throttle, ratio, clutch, d.engineSpeed, d.left, d.right, d.clutchTorque]);
    }
    await save('drivetrain', table(['throttle', 'ratio', 'clutch', 'engine_speed', 'left', 'right', 'clutch_torque'], rows));
  });

  it('steering', async () => {
    const rows: number[][] = [];
    for (const assist of [0, 1]) for (const input of [-1, 0, 0.5, 1]) for (const speed of [0, 9, 30]) for (const slide of [-0.5, 0, 0.3]) {
      const s = new Steering(def.steering);
      s.assist = assist === 1;
      for (let i = 0; i < 30; i++) s.update(settings.physics.step_s, input, speed, slide);
      rows.push([assist, input, speed, slide, s.angle]);
    }
    await save('steering', table(['assist', 'input', 'speed', 'front_slide', 'angle'], rows));
  });

  it('ground', async () => {
    const surfaces = new SurfaceQuery(world), { min_x, max_x, min_z, max_z } = world.bounds, names: string[] = [], rows: number[][] = [];
    for (let i = 0; i <= 24; i++) for (let k = 0; k <= 24; k++) {
      const x = min_x + (max_x - min_x) * i / 24, z = min_z + (max_z - min_z) * k / 24, id = surfaces.at(x, z);
      if (!names.includes(id)) names.push(id);
      rows.push([x, z, surfaces.height(x, z), ...surfaces.normal(x, z), names.indexOf(id)]);
    }
    for (const r of world.roads) for (const [x, z] of r.points) { // a grid mostly misses the roads
      const id = surfaces.at(x, z);
      if (!names.includes(id)) names.push(id);
      rows.push([x, z, surfaces.height(x, z), ...surfaces.normal(x, z), names.indexOf(id)]);
    }
    await save('ground', `{"surfaces":${JSON.stringify(names)},"samples":${table(['x', 'z', 'height', 'normal_x', 'normal_y', 'normal_z', 'surface'], rows)}}`);
  });
});
