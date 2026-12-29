/** A car's data (GDD 5.3). Units are in each key's suffix; the file format is snake_case. */
export interface AxleSuspension { spring_rate_npm: number; damping_nspm: number; anti_roll_npm: number }

export interface VehicleDefinition {
  id: string;
  display_name: string;
  drivetrain: string;
  mass_kg: number;
  inertia_kgm2: { pitch: number; yaw: number; roll: number };
  com_height_m: number;
  front_weight_fraction: number;
  wheelbase_m: number;
  track_width_front_m: number;
  track_width_rear_m: number;
  wheel_radius_m: number;
  wheel_inertia_kgm2: number;
  chassis_half_extents_m: { x: number; y: number; z: number };
  suspension: {
    hardpoint_height_m: number; travel_m: number; bump_stop_rate_npm: number; max_load_n: number;
    front: AxleSuspension; rear: AxleSuspension;
  };
  /** `curve_shape` is the magic-formula C: 1 never falls off after the peak, higher falls off more. */
  tires: {
    friction: number; peak_slip_ratio: number; peak_slip_angle_deg: number; curve_shape: number;
    load_sensitivity: number; min_slip_speed_mps: number; front_grip_scale: number; rear_grip_scale: number;
    /** Shares of the grip across and along the wheel; the camber moves them. */
    front_side_scale: number; rear_side_scale: number; front_drive_scale: number; rear_drive_scale: number;
  };
  engine: {
    idle_rpm: number; redline_rpm: number; inertia_kgm2: number;
    friction_nm: number; friction_nm_per_rads: number;
    /** Extra braking with the throttle shut, gone once it is open by the share `closed_throttle`. It makes lifting off in a corner loosen the rear. */
    closed_throttle_nm_per_rads: number; closed_throttle: number;
    torque_curve: { rpm: number; torque_nm: number }[];
  };
  clutch: { max_torque_nm: number; bite_start_rpm: number; bite_full_rpm: number };
  transmission: {
    gear_ratios: number[]; final_drive: number; reverse_ratio: number; shift_time_s: number;
    /** Shift points at full demand, and driven gently. */
    auto_upshift_rpm: number; auto_downshift_rpm: number; auto_gentle_upshift_rpm: number; auto_gentle_downshift_rpm: number;
    /** Floored, it drops a gear if the engine then stays under this. Demand follows the pedals this quickly, up and down. */
    auto_kickdown_rpm: number; auto_demand_rise_s: number; auto_demand_fall_s: number;
    /** Steering past this share counts as cornering: it holds the gear and kicks down at once. */
    auto_corner_steer: number;
    auto_downshift_sliding_rpm: number; auto_hold_drift_angle_deg: number;
  };
  /** Locks are the share of axle torque the plates can move between the rear wheels. */
  differential: { type: string; accel_lock: number; decel_lock: number; preload_nm: number };
  /** Torques are totals: `max_torque_nm` over four wheels, `handbrake_torque_nm` over the rear two. */
  brakes: { max_torque_nm: number; front_bias: number; handbrake_torque_nm: number };
  steering: {
    max_angle_deg: number; high_speed_angle_deg: number; half_speed_mps: number; rate_degps: number;
    assist_strength: number; assist_min_speed_mps: number;
  };
  aero: { drag: number; downforce: number };
}

/** Checks a definition when it loads, so bad data fails with its name and not as a NaN on the road. */
export function validateVehicle(d: VehicleDefinition): VehicleDefinition {
  const fail = (why: string): never => { throw new Error(`Vehicle "${d.id}": ${why}`); };
  const walk = (o: object, path: string): void => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'number' && !(Number.isFinite(v) && v >= 0)) fail(`${path}${k} must be a number of 0 or more`);
      if (v && typeof v === 'object') walk(v, `${path}${k}.`);
    }
  };
  walk(d, '');
  const positive = {
    mass_kg: d.mass_kg, wheelbase_m: d.wheelbase_m, wheel_radius_m: d.wheel_radius_m, com_height_m: d.com_height_m,
    wheel_inertia_kgm2: d.wheel_inertia_kgm2, 'engine.inertia_kgm2': d.engine.inertia_kgm2,
    'inertia_kgm2.yaw': d.inertia_kgm2.yaw, 'tires.peak_slip_ratio': d.tires.peak_slip_ratio,
    'tires.peak_slip_angle_deg': d.tires.peak_slip_angle_deg, 'tires.min_slip_speed_mps': d.tires.min_slip_speed_mps,
    'suspension.front.spring_rate_npm': d.suspension.front.spring_rate_npm,
    'suspension.rear.spring_rate_npm': d.suspension.rear.spring_rate_npm,
  };
  for (const [k, v] of Object.entries(positive)) if (!(v > 0)) fail(`${k} must be above 0`);
  if (d.drivetrain !== 'RWD') fail('only RWD is supported');
  if (!['open', 'clutchLSD', 'locked'].includes(d.differential.type)) fail(`unknown differential "${d.differential.type}"`);
  if (!(d.tires.curve_shape > 1 && d.tires.curve_shape < 2)) fail('tires.curve_shape must be between 1 and 2');
  if (!(d.front_weight_fraction > 0 && d.front_weight_fraction < 1)) fail('front_weight_fraction must be between 0 and 1');
  const c = d.engine.torque_curve;
  if (c.length < 2 || c.some((p, i) => i > 0 && p.rpm <= c[i - 1].rpm)) fail('engine.torque_curve needs 2 or more points in rising rpm');
  if (d.transmission.gear_ratios.length === 0) fail('transmission.gear_ratios is empty');
  return d;
}
