import {
  ADDRESS_REPEAT, BoundingBox, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, StandardMaterial, Texture, Vec2, type AppBase,
} from 'playcanvas';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { SURFACES, type CourseDefinition, type SurfaceId, type SurfaceQuery } from '../physics/SurfaceQuery';
import { randomFrom } from '../utils/math';
import settings from '../data/app_settings.json';
import type { Horizon, Spot } from './Horizon';
import type { Streamer } from './Streamer';
import { grainOf, wear, type Grain } from './groundTextures';
import { bumps, enlarge, normalPixels } from './surfaceMaps';

// Flat layers sit just below y = 0, where the physics ground is, a little apart so they never flicker.
const LAYER = { base: -0.09, road: -0.06, pad: -0.03, paint: 0 };
const TILE = 8;
const MAP_SIZE = 256;
/** Stretch of ground that the picture of the wear covers and that of the grain, and their pixels. */
const WEAR_M = 24, WEAR_SIZE = 1024, GRAIN_M = 1.6, GRAIN_SIZE = 512;
/** The ground is drawn in squares this wide, so those out of view or behind a hill cost nothing. */
const SQUARE_M = 100;

const WHITE = [255, 255, 255, 255];

/** Broad patches of drier and lusher grass, so the ground does not look like one repeated tile. */
export function landTint(x: number, z: number): number[] {
  const wave = Math.sin(x * 0.031 + 2 * Math.sin(z * 0.023)) + Math.sin(z * 0.043 + 2.3 * Math.sin(x * 0.019)) + 0.6 * Math.sin(x * 0.11 + z * 0.07) + 0.4 * Math.sin(z * 0.17 - x * 0.13), dry = 0.5 + wave / 8;
  return [205 + 50 * dry, 225 + 22 * dry, 215 - 40 * dry, 255].map(Math.round);
}

interface Ground { positions: number[]; normals: number[]; uvs: number[]; colors: number[]; indices: number[]; /** Number of each source corner here. */ corners: Map<number, number>; from: number[] | null }

/** Draws the course from the same data the physics reads. */
export class CourseView {
  private readonly cones: Entity[] = [];
  private readonly materials = new Map<SurfaceId, StandardMaterial>();
  private readonly grains = new Map<SurfaceId, Grain>();
  /** Everything flat, by material and then by square of land: one draw call each. */
  private readonly ground = new Map<StandardMaterial, Map<number, Ground>>();
  private readonly squares: { spot: Spot; instance: MeshInstance | null }[] = [];

  constructor(private readonly app: AppBase, course: CourseDefinition, private readonly surfaces: SurfaceQuery, private readonly sky: Texture, horizon: Horizon, private readonly streamer: Streamer, private readonly detail = 1) {
    const paint = this.flatMaterial('#e8e6dc', 0.7);
    this.land(this.surface(course.base_surface as SurfaceId));
    for (const r of surfaces.roads) {
      this.ribbon(r.line, 0, r.halfWidth * 2, LAYER.road, this.surface(r.surface), r.closed);
      const free = (x: number, z: number): boolean => !surfaces.onAnyRoad(x, z, r) && !surfaces.onAnyPad(x, z); // no lines across a junction
      for (const side of [-1, 1]) this.ribbon(r.line, side * (r.halfWidth - 0.35), 0.16, LAYER.road + 0.02, paint, r.closed, free);
      if (r.centerLine) this.ribbon(r.line, 0, 0.14, LAYER.road + 0.02, paint, r.closed, (x, z, i) => i % 4 < 2 && free(x, z));
    }
    course.pads.forEach((p, i) => {
      const y = LAYER.pad + i * 0.008;
      this.quad(p.x, p.z, p.width, p.depth, y + (p.height ?? 0), this.surface(p.surface as SurfaceId));
      if (p.surface === 'gravel') return;
      const x0 = p.x - p.width / 2, x1 = p.x + p.width / 2, z0 = p.z - p.depth / 2, z1 = p.z + p.depth / 2;
      for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) {
        const steps = Math.ceil(Math.hypot(bx - ax, bz - az)), side = Array.from({ length: steps + 1 }, (_, k): [number, number] => [ax + (bx - ax) * k / steps, az + (bz - az) * k / steps]);
        this.ribbon(side, 0, 0.2, LAYER.paint, paint, false, (x, z) => !surfaces.onAnyRoad(x, z));
      }
    });
    for (const zone of surfaces.routes) for (const g of zone.length > 0 ? [zone.start, zone.finish] : []) { // a line right across, in steps so that it follows the ground
      const half = zone.halfWidth - 0.35;
      this.ribbon(Array.from({ length: 13 }, (_, i) => [g.x + Math.cos(g.heading) * half * (i / 6 - 1), g.z - Math.sin(g.heading) * half * (i / 6 - 1)]), 0, 0.7, LAYER.road + 0.025, paint, false);
    }
    for (const zone of surfaces.routes) for (const c of zone.clips) for (const r of [0.5, 1.2]) this.ring(c.x, c.z, r, this.flatMaterial('#ff7a1a', 0.6), 0.35);
    for (const [x, z, radius] of course.rings ?? []) this.ring(x, z, radius, paint);
    this.layGround(horizon);
    const rail = this.flatMaterial('#c8ccd0', 0.4, 0.8), cone = this.flatMaterial('#ef6a1f', 0.5);
    const { min_x, max_x, min_z, max_z } = course.bounds, cx = (min_x + max_x) / 2, cz = (min_z + max_z) / 2;
    for (const x of [min_x, max_x]) this.shape('box', x, 0.6, cz, 1, 1.2, max_z - min_z, rail);
    for (const z of [min_z, max_z]) this.shape('box', cx, 0.6, z, max_x - min_x, 1.2, 1, rail);
    for (const [x, z] of course.cones) this.cones.push(this.shape('cone', x, 0.3, z, 0.36, 0.6, 0.36, cone));
  }

  update(physics: PhysicsWorld): void {
    for (const s of this.squares) if (s.instance) s.instance.visible = !s.spot.hidden;
    physics.cones.forEach((body, i) => {
      if (body.isSleeping()) return;
      const p = body.translation(), q = body.rotation();
      this.cones[i].setLocalPosition(p.x, p.y, p.z);
      this.cones[i].setLocalRotation(q.x, q.y, q.z, q.w);
    });
  }

  /** A physically based material lit by the sun and the sky. */
  private pbr(roughness: number, metalness = 0): StandardMaterial {
    const m = new StandardMaterial();
    m.useMetalness = true;
    m.metalness = metalness;
    m.gloss = 1 - roughness;
    m.envAtlas = this.sky;
    return m;
  }

  private flatMaterial(hex: string, roughness: number, metalness = 0): StandardMaterial {
    const m = this.pbr(roughness, metalness);
    m.diffuse = new Color().fromString(hex);
    m.update();
    return m;
  }

  private pixels(pixels: Uint8Array, size = MAP_SIZE): Texture {
    const t = new Texture(this.app.graphicsDevice, {
      width: size, height: size, format: PIXELFORMAT_RGBA8, mipmaps: true, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT, levels: [pixels],
    });
    t.anisotropy = 8;
    return t;
  }

  /** Worn ground with stones or blades in it: without some texture the ground gives no sense of speed. */
  private surface(id: SurfaceId): StandardMaterial {
    const made = this.materials.get(id);
    if (made) return made;
    const size = MAP_SIZE, fine = GRAIN_SIZE * this.detail, wide = WEAR_SIZE * this.detail, look = SURFACES[id], kind = id === 'wet_asphalt' ? 'asphalt' : id, { height, tone } = this.grains.get(kind) ?? grainOf(kind, fine), m = this.pbr(look.roughness);
    this.grains.set(kind, { height, tone });
    const color = [1, 3, 5].map(i => parseInt(look.color.slice(i, i + 2), 16)), grain = new Uint8Array(tone.length * 4).fill(255), light = tone.reduce((sum, t) => sum + t ** 2.2, 0) / tone.length;
    tone.forEach((t, i) => grain.fill(t * 255, i * 4, i * 4 + 3));
    m.diffuse = new Color(1, 1, 1).mulScalar(light ** (-1 / 2.2)); // so the grain changes the detail and not how bright the ground is
    m.diffuseMap = this.pixels(wear(id, color, wide), wide);
    m.diffuseMapTiling = new Vec2(TILE / WEAR_M, TILE / WEAR_M);
    m.diffuseDetailMap = this.pixels(grain, fine);
    m.diffuseDetailMapTiling = new Vec2(TILE / GRAIN_M, TILE / GRAIN_M);
    m.diffuseVertexColor = true;
    m.normalMap = this.pixels(normalPixels(height, fine, look.bump), fine);
    m.normalMapTiling = m.diffuseDetailMapTiling;
    if (id === 'wet_asphalt') { // smooth puddles between damp patches
      const water = enlarge(bumps(16, 1, randomFrom(1)), 16, size / 16), pixels = new Uint8Array(size * size * 4).fill(255);
      water.forEach((h, i) => { pixels[i * 4] = 255 * Math.min(1, Math.max(0, (h - 0.45) * 6)); });
      m.gloss = 0.95;
      m.glossMap = this.pixels(pixels.map((v, i) => i % 4 ? v : 255 * (1 - look.roughness) + v * look.roughness));
      m.glossMapChannel = 'r';
    }
    m.update();
    this.materials.set(id, m);
    return m;
  }

  private shape(type: 'box' | 'cone', x: number, y: number, z: number, sx: number, sy: number, sz: number, material: StandardMaterial): Entity {
    const e = new Entity();
    e.addComponent('render', { type, material });
    e.setLocalScale(sx, sy, sz);
    e.setLocalPosition(x, y, z);
    this.app.root.addChild(e);
    return e;
  }

  /** Open ground: the hills, and flat land around them out to the haze. */
  private land(material: StandardMaterial): void {
    const t = this.surfaces.terrain, far = 1600;
    if (!t) { this.quad(0, 0, far, far, LAYER.base, material); return; }
    const x1 = t.x0 + t.columns * t.cell, z1 = t.z0 + t.rows * t.cell, cx = (t.x0 + x1) / 2, cz = (t.z0 + z1) / 2, wide = t.columns + 1;
    for (const s of [-1, 1]) {
      this.quad(s < 0 ? t.x0 - far / 2 : x1 + far / 2, cz, far, z1 - t.z0 + 2 * far, LAYER.base, material);
      this.quad(cx, s < 0 ? t.z0 - far / 2 : z1 + far / 2, x1 - t.x0, far, LAYER.base, material);
    }
    const positions: number[] = [], indices: number[] = [];
    for (let i = 0; i < t.heights.length; i++) {
      const c = i % wide, r = Math.floor(i / wide);
      positions.push(t.x0 + c * t.cell, t.heights[i] + LAYER.base, t.z0 + r * t.cell);
      if (c < t.columns && r < t.rows) indices.push(i, i + wide, i + 1, i + 1, i + wide, i + wide + 1); // the same triangles as Terrain.at
    }
    this.mesh(positions, indices, material, true);
  }

  private quad(x: number, z: number, width: number, depth: number, y: number, material: StandardMaterial): void {
    const x0 = x - width / 2, x1 = x + width / 2, z0 = z - depth / 2, z1 = z + depth / 2;
    this.mesh([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0], [0, 1, 2, 0, 2, 3], material);
  }

  /** A strip `width` wide, `offset` meters to the right of a line. Pieces where `keep` says no are left out. */
  private ribbon(
    line: number[][], offset: number, width: number, y: number, material: StandardMaterial, closed = true,
    keep: (x: number, z: number, i: number) => boolean = () => true,
  ): void {
    const positions: number[] = [], indices: number[] = [], n = line.length;
    for (let i = 0; i < n; i++) {
      const a = line[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
      for (const s of [offset - width / 2, offset + width / 2]) positions.push(line[i][0] + nx * s, y, line[i][1] + nz * s);
      if ((!closed && i === n - 1) || !keep(line[i][0] + nx * offset, line[i][1] + nz * offset, i)) continue;
      const p = i * 2, q = ((i + 1) % n) * 2;
      indices.push(p, p + 1, q, p + 1, q + 1, q);
    }
    if (indices.length === 0) return;
    const laid = this.surfaces.terrain?.drape(positions, indices) ?? { positions, indices };
    this.mesh(laid.positions, laid.indices, material);
  }

  private ring(x: number, z: number, radius: number, material: StandardMaterial, width = 0.2): void {
    const line: [number, number][] = [];
    for (let i = 0; i < 72; i++) line.push([x + Math.cos(i * Math.PI / 36) * radius, z + Math.sin(i * Math.PI / 36) * radius]);
    this.ribbon(line, 0, width, width === 0.2 ? LAYER.paint : LAYER.road + 0.03, material);
  }

  /** Adds flat triangles to the squares of land they lie on. */
  private mesh(positions: number[], indices: number[], material: StandardMaterial, tinted = false): void {
    const squares = this.ground.get(material) ?? new Map<number, Ground>();
    this.ground.set(material, squares);
    for (let i = 0; i < indices.length; i += 3) {
      let [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
      const at = (p: number, k: number): number => positions[p * 3 + k];
      // Every flat piece faces up, whichever way its line runs.
      if ((at(b, 2) - at(a, 2)) * (at(c, 0) - at(a, 0)) - (at(b, 0) - at(a, 0)) * (at(c, 2) - at(a, 2)) < 0) [b, c] = [c, b];
      const key = Math.floor((at(a, 0) + at(b, 0) + at(c, 0)) / 3 / SQUARE_M) * 1000 + Math.floor((at(a, 2) + at(b, 2) + at(c, 2)) / 3 / SQUARE_M);
      let g = squares.get(key);
      if (!g) squares.set(key, g = { positions: [], normals: [], uvs: [], colors: [], indices: [], corners: new Map(), from: null });
      if (g.from !== positions) { g.from = positions; g.corners.clear(); }
      for (const p of [a, b, c]) {
        let corner = g.corners.get(p);
        if (corner === undefined) {
          g.corners.set(p, corner = g.positions.length / 3);
          const x = at(p, 0), z = at(p, 2);
          g.positions.push(x, at(p, 1), z);
          g.normals.push(...this.surfaces.normal(x, z));
          g.uvs.push(x / TILE, z / TILE);
          g.colors.push(...(tinted ? landTint(x, z) : WHITE));
        }
        g.indices.push(corner);
      }
    }
  }

  private layGround(horizon: Horizon): void {
    for (const [material, squares] of this.ground) for (const g of squares.values()) {
      const box = new BoundingBox(), positions = new Float32Array(g.positions), normals = new Float32Array(g.normals), uvs = new Float32Array(g.uvs), colors = new Uint8Array(g.colors), indices = new Uint32Array(g.indices);
      box.compute(positions);
      const square: typeof this.squares[number] = { spot: horizon.watch(box), instance: null };
      this.squares.push(square);
      this.streamer.add({
        box, reach: settings.stream.ground_m,
        load: () => {
          const mesh = new Mesh(this.app.graphicsDevice), e = new Entity('ground');
          mesh.setPositions(positions);
          mesh.setNormals(normals);
          mesh.setUvs(0, uvs);
          mesh.setColors32(colors);
          mesh.setIndices(indices);
          mesh.update(PRIMITIVE_TRIANGLES);
          e.addComponent('render', { meshInstances: [square.instance = new MeshInstance(mesh, material)], castShadows: false });
          this.app.root.addChild(e);
        },
        drop: () => { (square.instance!.node as Entity).destroy(); square.instance = null; },
      });
    }
    this.ground.clear();
  }
}
