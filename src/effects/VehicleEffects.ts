import {
  BLEND_NORMAL, BUFFER_DYNAMIC, BoundingBox, CULLFACE_NONE, Color, Entity, INDEXFORMAT_UINT16, IndexBuffer, Mesh, MeshInstance, PRIMITIVE_TRIANGLES,
  SEMANTIC_COLOR, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, SEMANTIC_TEXCOORD1, StandardMaterial, TYPE_FLOAT32, TYPE_UINT8, VertexBuffer, VertexFormat, type AppBase, type Material, type Vec3,
} from 'playcanvas';
import tuning from '../data/effects.json';
import { randomFrom } from '../utils/math';
import type { Vehicle, Wheel } from '../vehicle/Vehicle';
import { clamp } from '../utils/math';
import { ParticlePool, opacity, type Particle } from './ParticlePool';
import { slideStrength } from './slide';
import { smokeMaterial } from './smokeMaterial';

const MARKS_PER_MESH = 250; // only the mesh being written is sent to the graphics card
const MARK_HEIGHT = 0.012;
const FULL_POOL = 400, USUAL_PUFFS = 140;
const CLEAR_M = 2.5;

/** Separate quads whose vertices (position, color, and more for smoke) are written straight into the buffer: Mesh.setPositions is far slower. */
interface Quads { buffer: VertexBuffer; floats: Float32Array; bytes: Uint8Array; dirty: boolean; instance: MeshInstance }
const MARK_FLOATS = 4, SMOKE_FLOATS = 11; // per vertex; the color is the fourth, as bytes
interface MarkEnd { left: [number, number, number]; right: [number, number, number]; alpha: number }

const quads = (count: number): Uint16Array => {
  const out = new Uint16Array(count * 6);
  for (let i = 0; i < count; i++) out.set([0, 1, 2, 0, 2, 3].map(k => i * 4 + k), i * 6);
  return out;
};

/** Tire smoke, dust, spray and skid marks (GDD 10.3). Both use fixed buffers that recycle their oldest entries. */
export class VehicleEffects {
  private readonly pool: ParticlePool;
  private readonly random = randomFrom(11);
  private readonly due = [0, 0, 0, 0];
  private readonly smoke: Quads;
  private readonly marks: Quads[];
  private readonly ends: (MarkEnd | null)[] = [null, null, null, null];
  /** Fewer puffs are thicker, so every quality level shows about as much smoke. */
  private readonly density: number;
  private nextMark = 0;

  constructor(private readonly app: AppBase, private readonly camera: Entity, private readonly toSun: Vec3, { particles, steps }: { particles: number; steps: number }) {
    this.pool = new ParticlePool(particles);
    this.density = (USUAL_PUFFS / particles) ** 0.8;
    const root = new Entity('effects'), marks = this.markMaterial(), device = app.graphicsDevice;
    marks.depthBias = -1; // over the painted lines
    marks.update();
    const place = { semantic: SEMANTIC_POSITION, components: 3, type: TYPE_FLOAT32 }, color = { semantic: SEMANTIC_COLOR, components: 4, type: TYPE_UINT8, normalize: true };
    const markFormat = new VertexFormat(device, [place, color]), smokeFormat = new VertexFormat(device, [place, color,
      { semantic: SEMANTIC_TEXCOORD0, components: 4, type: TYPE_FLOAT32 }, { semantic: SEMANTIC_TEXCOORD1, components: 3, type: TYPE_FLOAT32 }]);
    const add = (count: number, format: VertexFormat, material: Material): Quads => {
      const buffer = new VertexBuffer(device, format, count * 4, { usage: BUFFER_DYNAMIC }), data = buffer.lock() as ArrayBuffer;
      buffer.unlock(); // WebGPU has no buffer to draw from until the first upload
      const mesh = new Mesh(device);
      mesh.vertexBuffer = buffer;
      mesh.indexBuffer[0] = new IndexBuffer(device, INDEXFORMAT_UINT16, count * 6, undefined, quads(count).buffer as ArrayBuffer);
      mesh.primitive[0] = { type: PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: count * 6, indexed: true };
      mesh.aabb = new BoundingBox();
      const instance = new MeshInstance(mesh, material), e = new Entity();
      instance.cull = false; // it can be anywhere
      e.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
      root.addChild(e);
      return { buffer, floats: new Float32Array(data), bytes: new Uint8Array(data), dirty: false, instance };
    };
    this.marks = Array.from({ length: Math.ceil(tuning.marks.segments / MARKS_PER_MESH) }, () => add(MARKS_PER_MESH, markFormat, marks));
    for (const m of this.marks) m.instance.visible = false; // until something is written to it
    this.smoke = add(particles, smokeFormat, smokeMaterial(device, steps, toSun, this.random));
    app.root.addChild(root);
  }

  /** Particles alive and mark segments drawn so far, for checks. */
  get counts(): { particles: number; marks: number } {
    return { particles: this.pool.particles.filter(p => p.age < p.life).length, marks: this.nextMark };
  }

  /** Call once per physics step. */
  step(v: Vehicle, dt: number): void {
    v.wheels.forEach((w, i) => {
      const strength = slideStrength(v, w);
      this.emit(v, w, i, strength, dt);
      this.mark(w, i, strength);
    });
    this.pool.step(dt);
  }

  /** After the car is put back at the start: no mark is drawn across the jump. */
  reset(): void { this.ends.fill(null); this.pool.clear(); }

  /** Sends this frame's puffs and new marks to the graphics card. */
  draw(): void {
    const { floats, bytes, buffer, instance } = this.smoke, eye = this.camera.getPosition(), ahead = this.camera.forward;
    this.pool.shade(this.toSun);
    const far = (p: Particle): number => (p.x - eye.x) * ahead.x + (p.y - eye.y) * ahead.y + (p.z - eye.z) * ahead.z;
    // Smoke around the camera would hide the road, and covers the most pixels.
    const alive = this.pool.particles.filter(p => p.age < p.life && Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) > p.size / 2 + 0.4).sort((a, b) => far(b) - far(a)); // the farthest is drawn first
    alive.forEach((p, i) => {
      for (let k = 0; k < 4; k++) {
        const o = (i * 4 + k) * SMOKE_FLOATS, c = (o + 3) * 4;
        floats[o] = p.x; floats[o + 1] = p.y; floats[o + 2] = p.z;
        bytes[c] = p.color[0]; bytes[c + 1] = p.color[1]; bytes[c + 2] = p.color[2]; bytes[c + 3] = Math.min(1, opacity(p) * this.density * clamp((Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - p.size / 2 - 0.4) / CLEAR_M, 0, 1)) * 255;
        floats[o + 4] = k === 1 || k === 2 ? 1 : -1; floats[o + 5] = k > 1 ? 1 : -1; floats[o + 6] = p.ground; floats[o + 7] = p.sunlit;
        floats[o + 8] = p.size / 2; floats[o + 9] = p.life; floats[o + 10] = p.age / p.life; // its life span is as good a seed as any
      }
    });
    instance.mesh!.primitive[0].count = alive.length * 6;
    instance.visible = alive.length > 0;
    buffer.unlock();
    for (const m of this.marks) if (m.dirty) {
      m.buffer.unlock();
      m.dirty = false;
      m.instance.visible = true;
    }
  }

  private emit(v: Vehicle, w: Wheel, i: number, strength: number, dt: number): void {
    if (!w.grounded) return;
    const s = tuning.surfaces[w.surface], r = (): number => this.random() - 0.5;
    const amount = Math.max(strength, s.rolling * Math.min(1, v.speed / 20));
    this.due[i] += amount * s.per_s * dt * this.pool.particles.length / FULL_POOL;
    for (; this.due[i] >= 1; this.due[i]--) {
      const thrown = -w.spin * v.def.wheel_radius_m * 0.06, side = r() * tuning.marks.width_m;
      this.pool.add({
        x: w.contact.x + w.left.x * side, y: w.contact.y + s.size_m * 0.35, z: w.contact.z + w.left.z * side,
        vx: v.velocity.x * 0.3 + w.forward.x * thrown + r() * 0.9, vy: s.rise_mps * (0.6 + this.random() * 0.8),
        vz: v.velocity.z * 0.3 + w.forward.z * thrown + r() * 0.9,
        size: s.size_m * (0.8 + this.random() * 0.4), growth: s.growth_mps * (0.8 + this.random() * 0.4),
        age: 0, life: s.life_s * (0.7 + this.random() * 0.6), alpha: s.alpha * (0.4 + 0.6 * amount), color: s.color, ground: w.contact.y, sunlit: 0.8,
      });
    }
  }

  private mark(w: Wheel, i: number, strength: number): void {
    const t = tuning.marks, last = this.ends[i];
    if (!w.grounded || strength < t.min_strength) { this.ends[i] = null; return; }
    const c = w.contact, half = t.width_m / 2, s = tuning.surfaces[w.surface];
    if (last && Math.hypot(c.x - (last.left[0] + last.right[0]) / 2, c.z - (last.left[2] + last.right[2]) / 2) < t.spacing_m) return;
    const y = c.y + MARK_HEIGHT;
    // Across the direction of travel when it moved, so a sideways tire leaves a wide mark; the first end uses the axle.
    const end: MarkEnd = {
      left: [c.x + w.left.x * half, y + w.left.y * half, c.z + w.left.z * half], right: [c.x - w.left.x * half, y - w.left.y * half, c.z - w.left.z * half],
      alpha: Math.round(255 * s.mark_alpha * strength),
    };
    if (last) {
      const slot = this.nextMark++ % (this.marks.length * MARKS_PER_MESH), m = this.marks[Math.floor(slot / MARKS_PER_MESH)], at = slot % MARKS_PER_MESH;
      ([[last.left, last.alpha], [last.right, last.alpha], [end.right, end.alpha], [end.left, end.alpha]] as const).forEach(([place, alpha], k) => {
        const o = (at * 4 + k) * MARK_FLOATS;
        m.floats.set(place, o);
        m.bytes.set([...s.mark, alpha], (o + 3) * 4);
      });
      m.dirty = true;
    }
    this.ends[i] = end;
  }

  /** Unlit and see-through, colored by each corner. */
  private markMaterial(): StandardMaterial {
    const m = new StandardMaterial();
    m.useLighting = false;
    m.useSkybox = false;
    m.diffuse = Color.BLACK;
    m.specular = Color.BLACK;
    m.emissive = Color.WHITE;
    m.emissiveVertexColor = true;
    m.opacityVertexColor = true;
    m.opacityVertexColorChannel = 'a';
    m.blendType = BLEND_NORMAL;
    m.depthWrite = false;
    m.cull = CULLFACE_NONE;
    return m;
  }
}
