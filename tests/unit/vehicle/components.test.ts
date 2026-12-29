import { describe, expect, it } from 'vitest';
import coupe from '../../../src/data/vehicle_coupe.json';
import { DEG } from '../../../src/utils/math';
import { Drivetrain, torqueAt } from '../../../src/vehicle/Drivetrain';
import { Steering } from '../../../src/vehicle/Steering';
import { suspensionLoad } from '../../../src/vehicle/Suspension';
import { TireModel, type TireResult } from '../../../src/vehicle/TireModel';
import { Transmission, noInput } from '../../../src/vehicle/Transmission';
import { validateVehicle, type VehicleDefinition } from '../../../src/vehicle/VehicleConfig';

const car = (edit: (d: VehicleDefinition) => void = () => {}): VehicleDefinition => { const d = structuredClone(coupe); edit(d); return d; };
const LOAD = 3000, MU = 1;

describe('TireModel', () => {
  const tire = new TireModel(coupe.tires, LOAD), out: TireResult = { longStiffness: 0, lateral: 0, slip: 0, limit: 0 };
  const forces = (vx: number, vy: number, roll: number): { fx: number; fy: number } => {
    tire.evaluate(out, vx, vy, roll, LOAD, MU, 1);
    return { fx: out.longStiffness * (roll - vx), fy: out.lateral };
  };

  it('peaks at slip 1 and keeps most of its grip when sliding', () => {
    expect(tire.curve(1)).toBeCloseTo(1, 6);
    expect(tire.curve(0.5)).toBeLessThan(1);
    expect(tire.curve(5)).toBeLessThan(1);
    expect(tire.curve(50)).toBeGreaterThan(0.85);
  });

  it('never exceeds one combined grip limit', () => {
    for (const vy of [-8, -1, 0, 2, 15]) for (const roll of [0, 10, 14, 20, 60]) {
      const { fx, fy } = forces(14, vy, roll);
      expect(Math.hypot(fx, fy)).toBeLessThanOrEqual(LOAD * MU * 1.0001);
    }
  });

  it('gives up cornering force when the wheel spins', () => {
    expect(Math.abs(forces(14, 2, 28).fy)).toBeLessThan(Math.abs(forces(14, 2, 14).fy) * 0.5);
  });

  it('pushes against the slide, and makes no force when rolling freely', () => {
    expect(forces(14, 1, 14).fy).toBeLessThan(0);
    expect(forces(14, 0, 14).fx).toBeCloseTo(0, 6);
    expect(forces(0, 0, 0).fy).toBeCloseTo(0, 6);
  });

  it('grips a little less per newton as load rises', () => {
    expect(tire.friction(LOAD * 1.5, 1, 1)).toBeLessThan(tire.friction(LOAD, 1, 1));
  });
});

describe('suspensionLoad', () => {
  it('never pulls the wheel down and stops at the load limit', () => {
    expect(suspensionLoad(coupe.suspension.front, 0.01, -5, 0.16, 2e5, 25000)).toBe(0);
    expect(suspensionLoad(coupe.suspension.front, 1, 5, 0.16, 2e5, 25000)).toBe(25000);
  });
});

describe('Drivetrain', () => {
  it('reads torque between and beyond the curve points', () => {
    const curve = [{ rpm: 1000, torque_nm: 100 }, { rpm: 3000, torque_nm: 300 }];
    expect([torqueAt(curve, 0), torqueAt(curve, 2000), torqueAt(curve, 9000)]).toEqual([100, 200, 300]);
  });

  it('idles in neutral and holds the redline at full throttle', () => {
    const d = new Drivetrain(car());
    for (let i = 0; i < 2000; i++) d.step(1 / 480, 0, 0, 1);
    expect(d.rpm).toBeGreaterThan(600);
    for (let i = 0; i < 3000; i++) d.step(1 / 480, 1, 0, 1);
    expect(d.rpm).toBeGreaterThan(7000);
    expect(d.rpm).toBeLessThan(7600);
  });

  it.each([['open', 1], ['clutchLSD', 0.7], ['locked', 0.01]])('a %s differential leaves the expected speed difference', (type, most) => {
    const d = new Drivetrain(car(c => { c.differential.type = type; }));
    d.left = 40; d.right = 50;
    d.step(1 / 480, 0, 0, 1);
    for (let i = 0; i < 20; i++) d.step(1 / 480, 0, 0, 1);
    const left = (d.right - d.left) / 10;
    expect(left).toBeLessThanOrEqual(most);
    if (type === 'open') expect(left).toBe(1);
  });
});

describe('Steering', () => {
  const settle = (s: Steering, input: number, speed: number, slide: number): number => {
    for (let i = 0; i < 120; i++) s.update(1 / 60, input, speed, slide);
    return s.angle / DEG;
  };

  it('allows less angle at speed', () => {
    const s = new Steering(coupe.steering);
    expect(settle(s, -1, 0, 0)).toBeCloseTo(42, 1);
    expect(settle(s, -1, 40, 0)).toBeLessThan(12);
  });

  it('opens the countersteer side in a slide, and never steers without input', () => {
    const s = new Steering(coupe.steering);
    expect(settle(s, -1, 25, 30 * DEG)).toBeGreaterThan(35);
    expect(settle(s, 0, 25, 30 * DEG)).toBe(0);
  });

  it('adds countersteer only when the assist is switched on', () => {
    const s = new Steering(coupe.steering);
    s.assist = true;
    expect(settle(s, 0, 25, 30 * DEG)).toBeCloseTo(car().steering.assist_strength * 30, 1);
  });
});

describe('Transmission', () => {
  const press = (t: Transmission, key: 'shiftUp' | 'shiftDown', speed = 0): void => t.update(1 / 60, { ...noInput(), [key]: true }, speed, 3000, 0);

  it('shifts by hand from reverse to top and no further', () => {
    const t = new Transmission(car());
    t.automatic = false;
    press(t, 'shiftDown'); press(t, 'shiftDown'); press(t, 'shiftDown');
    expect(t.gear).toBe(-1);
    for (let i = 0; i < 12; i++) press(t, 'shiftUp');
    expect(t.gear).toBe(5);
  });

  it('refuses reverse at speed', () => {
    const t = new Transmission(car());
    t.automatic = false;
    press(t, 'shiftDown', 20); press(t, 'shiftDown', 20);
    expect(t.gear).toBe(0);
  });

  it('holds second through a drift although the wheels spin at the redline', () => {
    const t = new Transmission(car());
    t.gear = 2;
    for (let i = 0; i < 60; i++) t.update(1 / 60, { ...noInput(), throttle: 1 }, 17, 7400, 30 * DEG);
    expect(t.gear).toBe(2);
    for (let i = 0; i < 60; i++) t.update(1 / 60, { ...noInput(), throttle: 1 }, 24, 7400, 0);
    expect(t.gear).toBe(3);
  });
});

describe('validateVehicle', () => {
  it('accepts the shipped car', () => { expect(validateVehicle(car()).id).toBe('silvia_s15_drift'); });

  it.each<[string, (d: VehicleDefinition) => void, RegExp]>([
    ['no mass', d => { d.mass_kg = 0; }, /mass_kg/],
    ['a NaN', d => { d.tires.friction = NaN; }, /tires\.friction/],
    ['a torque curve out of order', d => { d.engine.torque_curve.reverse(); }, /torque_curve/],
    ['an unknown differential', d => { d.differential.type = 'magic'; }, /magic/],
  ])('rejects %s', (_, edit, message) => { expect(() => validateVehicle(car(edit))).toThrow(message); });
});
