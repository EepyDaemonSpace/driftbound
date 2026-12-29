/** Small vector helpers that write into `out`, so physics code allocates nothing per step. */
export interface Vec3 { x: number; y: number; z: number }
export interface Quat extends Vec3 { w: number }

export const DEG = Math.PI / 180;
export const RPM_TO_RADS = Math.PI / 30;

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** Moves `v` toward `target` by at most `maxDelta`. */
export const approach = (v: number, target: number, maxDelta: number): number =>
  v + clamp(target - v, -maxDelta, maxDelta);

/** 0 at `lo`, 1 at `hi`, clamped. */
export const ramp = (v: number, lo: number, hi: number): number => clamp((v - lo) / (hi - lo), 0, 1);

export function set(out: Vec3, x: number, y: number, z: number): Vec3 {
  out.x = x; out.y = y; out.z = z;
  return out;
}

export function rotate(out: Vec3, q: Quat, x: number, y: number, z: number): Vec3 {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return set(out,
    x + q.w * tx + q.y * tz - q.z * ty,
    y + q.w * ty + q.z * tx - q.x * tz,
    z + q.w * tz + q.x * ty - q.y * tx);
}

/** Removes the part of `v` along unit `n`, then normalizes. */
export function projectOnPlane(out: Vec3, v: Vec3, n: Vec3): Vec3 {
  const d = dot(v, n);
  const x = v.x - n.x * d, y = v.y - n.y * d, z = v.z - n.z * d;
  const len = Math.hypot(x, y, z) || 1;
  return set(out, x / len, y / len, z / len);
}

/** Rotation about +Y; heading 0 faces -Z and positive turns left. */
export const yawQuat = (rad: number): Quat => ({ x: 0, y: Math.sin(rad / 2), z: 0, w: Math.cos(rad / 2) });

/** The rotation of something facing `yaw` that stands on ground with this unit normal. */
export function standQuat(yaw: number, nx: number, ny: number, nz: number): Quat {
  const size = Math.hypot(nz, 1 + ny, nx), x = nz / size, z = -nx / size, w = (1 + ny) / size, s = Math.sin(yaw / 2), c = Math.cos(yaw / 2);
  return { x: x * c - z * s, y: w * s, z: z * c + x * s, w: w * c };
}

/** Repeatable random numbers from 0 to 1, so the track looks the same every time. */
export function randomFrom(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
