import {
  BUFFER_STATIC, BoundingBox, CULLFACE_NONE, Color, Entity, Mat4, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, Quat, SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR14, SEMANTIC_ATTR15, SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL, StandardMaterial, Texture, Vec3, VertexBuffer, VertexFormat, type AppBase,
} from 'playcanvas';
import { roadPosts, roadsideGrass, type Plant, type PlantKind } from '../physics/Scenery';
import type { CourseDefinition, SurfaceQuery } from '../physics/SurfaceQuery';
import settings from '../data/app_settings.json';
import { DEG, randomFrom } from '../utils/math';
import type { Horizon, Spot } from './Horizon';
import { bakeCards, cardGLSL, cardWGSL, type Cards } from './impostors';
import { gapTo, type Streamer } from './Streamer';
import { CELL, bush, broadleaf, cedar, grass, post, rail, rock, type Shape } from './plantShapes';

const CHUNK_M = 90, GRASS_CHUNK_M = 20, GROUND_Y = -0.09, PICTURE = 512;
/** How much scenery a quality level affords: the share of bushes, and how far away plants keep their full shape. */
export interface SceneryQuality { bushes: number; detail_m: number; /** From here on they are flat pictures. Must be farther than shadows reach, because pictures cast none. */ card_m: number; /** How far grass is drawn; it thins out on the way. */ grass_m: number }
interface Square { spot: Spot; cards: number[]; /** Null while this part of the map is not loaded; so too below. */ card: MeshInstance | null }
interface Chunk { box: BoundingBox; near: MeshInstance | null; far: MeshInstance | null; square: Square; plant: boolean }
interface Tufts { box: BoundingBox; instance: MeshInstance | null; count: number }
// Cards of leaves and needles (the upper half of the picture) crumble away as they turn edge-on, where they would show as streaks.
const edgeGLSL = `
uniform float alpha_ref;
#ifdef PREPASS_PASS
uniform vec3 view_position;
#endif
void alphaTest(float a) {
#if defined(FORWARD_PASS) || defined(PREPASS_PASS)
  float facing = abs(dot(normalize(cross(dFdx(vPositionW), dFdy(vPositionW))), normalize(view_position - vPositionW)));
  float chip = fract(sin(dot(floor(vUv0 * 128.0), vec2(12.9898, 78.233))) * 43758.5453);
  if (vUv0.y < 0.5 && chip > smoothstep(0.08, 0.32, facing)) discard;
#endif
  if (a < alpha_ref) discard;
}
`;
const edgeWGSL = `
uniform alpha_ref: f32;
#ifdef PREPASS_PASS
uniform view_position: vec3f;
#endif
fn alphaTest(a: f32) {
#if defined(FORWARD_PASS) || defined(PREPASS_PASS)
  let facing = abs(dot(normalize(cross(dpdx(vPositionW), dpdy(vPositionW))), normalize(uniform.view_position - vPositionW)));
  let chip = fract(sin(dot(floor(vUv0 * 128.0), vec2f(12.9898, 78.233))) * 43758.5453);
  if (vUv0.y < 0.5 && chip > smoothstep(0.08, 0.32, facing)) { discard; }
#endif
  if (a < uniform.alpha_ref) { discard; }
}
`;
const SHAPES: Record<PlantKind, (seed: number, detail: boolean) => Shape> = { cedar, broadleaf, bush, rock };

/** Plants, marker posts and guardrails, drawn many at a time: one draw call for each shape in each square of land. */
export class SceneryView {
  private readonly chunks: Chunk[] = [];
  private readonly tufts: Tufts[] = [];
  private readonly squares = new Map<string, Square>();
  private readonly root = new Entity('scenery');

  constructor(private readonly app: AppBase, course: CourseDefinition, surfaces: SurfaceQuery, plants: Plant[], private readonly quality: SceneryQuality, private readonly horizon: Horizon, private readonly streamer: Streamer) {
    const picture = paint(), material = this.material(this.picture(PICTURE, PICTURE, picture)), up = new Quat(), at = new Vec3(), size = new Vec3();
    const place = (x: number, y: number, z: number, yaw: number, pitch: number, sx: number, sy: number, sz: number): Mat4 =>
      new Mat4().setTRS(at.set(x, y, z), up.setFromEulerAngles(pitch / DEG, yaw / DEG, 0), size.set(sx, sy, sz));
    for (const [language, code] of [[SHADERLANGUAGE_GLSL, edgeGLSL], [SHADERLANGUAGE_WGSL, edgeWGSL]] as const) material.getShaderChunks(language).set('alphaTestPS', code);
    material.update();
    const share = randomFrom(5), kinds = Object.keys(SHAPES) as PlantKind[], seeds = [3, 8], shapes = kinds.flatMap(kind => seeds.map(seed => SHAPES[kind](seed, true))), cards = bakeCards(shapes, picture);
    kinds.forEach((kind, k) => {
      const mine = plants.filter(p => p.kind === kind && (kind !== 'bush' || share() < quality.bushes));
      seeds.forEach((seed, s) => {
        const matrices = mine.filter((_, i) => (i % 2 === 0) === (seed === 3)).map(p => place(p.x, p.y, p.z, p.yaw, 0, p.size, p.size, p.size));
        this.add(matrices, this.mesh(shapes[k * 2 + s]), this.mesh(SHAPES[kind](seed, false)), material, true);
        for (const { data: m } of matrices) {
          const c = cards.cards[k * 2 + s], size = m[5];
          this.square(m).cards.push(c.half * size, c.height * size, c.u, c.v, c.du, c.dv, 0, 0, 0, 0, 0, 0, m[12], m[13] + c.base * size, m[14], 1);
        }
      });
    });
    this.standCards(cards);
    const posts = this.mesh(post()), rails = this.mesh(rail());
    this.add(roadPosts(course, surfaces).map(p => place(p.x, p.y, p.z, p.yaw, 0, 1, 1, 1)), posts, posts, material, false);
    this.add(surfaces.barrierPieces().map(b => place(b.x, b.y, b.z, b.yaw, b.pitch, 1, 1, b.length)), rails, rails, material, false);
    this.grow(roadsideGrass(course, surfaces), material);
    app.root.addChild(this.root);
  }

  /** Swaps far squares to lighter shapes, then to pictures, and leaves out those behind hills. */
  update(eye: Vec3): void {
    const gap = (box: BoundingBox): number => gapTo(eye.x, eye.z, box);
    for (const t of this.tufts) if (t.instance) { // tufts are in random order, so drawing fewer thins them evenly
      const share = Math.min(1, 1.25 * (1 - gap(t.box) / this.quality.grass_m));
      t.instance.visible = share > 0;
      if (share > 0) t.instance.instancingCount = Math.ceil(t.count * share);
    }
    for (const c of this.chunks) {
      const shown = !c.square.spot.hidden && !(c.plant && gap(c.square.spot.box) > this.quality.card_m);
      const close = c.near !== null && gap(c.box) < this.quality.detail_m;
      if (c.near) c.near.visible = shown && close;
      if (c.far) c.far.visible = shown && !close;
    }
    for (const { card, spot } of this.squares.values()) if (card) card.visible = !spot.hidden && gap(spot.box) > this.quality.card_m;
  }

  /** Groups of plants, posts and rails the camera can see, by the engine's own test, for checks. */
  inView(camera: Entity): number { return [...this.chunks.flatMap(c => [c.near, c.far]), ...[...this.squares.values()].flatMap(s => s.card ?? [])].filter(m => m?.visible && camera.camera!.frustum.containsAabb(m.aabb)).length; }

  /** Grass, in smaller squares than the rest because it is only drawn close by. */
  private grow(g: Float32Array, material: StandardMaterial): void {
    const squares = new Map<string, number[]>(), meshes = [this.mesh(grass(3)), this.mesh(grass(8))];
    for (let i = 0; i < g.length; i += 7) {
      const key = `${Math.floor(g[i] / GRASS_CHUNK_M)},${Math.floor(g[i + 2] / GRASS_CHUNK_M)},${i % 2}`, list = squares.get(key);
      if (list) list.push(i); else squares.set(key, [i]);
    }
    const random = randomFrom(13);
    for (const [key, list] of squares) {
      for (let i = list.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [list[i], list[k]] = [list[k], list[i]]; }
      const low = new Vec3(Infinity, Infinity, Infinity), high = new Vec3(-Infinity, -Infinity, -Infinity), p = new Vec3();
      for (const from of list) { p.set(g[from], g[from + 1], g[from + 2]); low.min(p); high.max(p); }
      const box = new BoundingBox(), one = new Vec3(1, 1, 1);
      box.setMinMax(low.sub(one), high.add(one));
      const tufts: Tufts = { box, instance: null, count: list.length }, mesh = meshes[key.endsWith('1') ? 1 : 0];
      this.tufts.push(tufts);
      this.stream(box, this.quality.grass_m, on => {
        if (!on) { tufts.instance = this.free(tufts.instance); return; }
        const data = new Float32Array(list.length * 16);
        list.forEach((from, k) => {
          const [x, y, z, turn, size, sx, sz] = g.subarray(from, from + 7), c = Math.cos(turn) * size, s = Math.sin(turn) * size;
          data.set([c, c * sx - s * sz, -s, 0, 0, size, 0, 0, s, s * sx + c * sz, c, 0, x, y + GROUND_Y, z, 1], k * 16); // slanted to lie along the slope, blades still upright
        });
        tufts.instance = this.instances(mesh, material, data, box, false);
      });
    }
  }

  /** The square of land that something at `m` stands on. */
  private square(m: Float32Array): Square {
    const key = `${Math.floor(m[12] / CHUNK_M)},${Math.floor(m[14] / CHUNK_M)}`, made = this.squares.get(key) ?? { spot: this.horizon.watch(new BoundingBox()), cards: [], card: null };
    this.squares.set(key, made);
    return made;
  }

  /** One draw call for all the plants in a square: cards that turn to face the camera. */
  private standCards({ width, height, pixels }: Cards): void {
    const material = this.material(this.picture(width, height, pixels)), mesh = new Mesh(this.app.graphicsDevice);
    material.diffuseVertexColor = false;
    material.diffuse = new Color(0.84, 0.87, 0.91);
    for (const [language, chunks] of [[SHADERLANGUAGE_GLSL, cardGLSL], [SHADERLANGUAGE_WGSL, cardWGSL]] as const) for (const [name, code] of Object.entries(chunks)) material.getShaderChunks(language).set(name, code);
    [SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR14, SEMANTIC_ATTR15].forEach((slot, i) => material.setAttribute(`instance_line${i + 1}`, slot)); // the engine only declares them for its own code
    material.update();
    mesh.setPositions([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]);
    mesh.setNormals([-0.5, 0.3, 0.45, 0.5, 0.3, 0.45, 0.5, 0.3, 0.45, -0.5, 0.3, 0.45]); // this and the tint below match the shapes' brightness from every side
    mesh.setUvs(0, [0, 0, 1, 0, 1, 1, 0, 1]);
    mesh.setIndices([0, 1, 2, 0, 2, 3]);
    mesh.update(PRIMITIVE_TRIANGLES);
    mesh.incRefCount();
    for (const s of this.squares.values()) if (s.cards.length > 0) {
      const data = new Float32Array(s.cards);
      s.cards = [];
      this.stream(s.spot.box, settings.stream.ground_m, on => { s.card = on ? this.instances(mesh, material, data, s.spot.box, false) : this.free(s.card); });
    }
  }

  /** Has a piece loaded and freed as the camera comes and goes. */
  private stream(box: BoundingBox, reach: number, change: (on: boolean) => void): void {
    this.streamer.add({ box, reach, load: () => change(true), drop: () => change(false) });
  }

  private free(instance: MeshInstance | null): null {
    const buffer = instance?.instancingData?.vertexBuffer;
    (instance?.node as Entity | undefined)?.destroy();
    buffer?.destroy(); // the engine leaves it to its maker
    return null;
  }

  private instances(mesh: Mesh, material: StandardMaterial, data: Float32Array, box: BoundingBox, castShadows: boolean): MeshInstance {
    const instance = new MeshInstance(mesh, material), e = new Entity(), device = this.app.graphicsDevice;
    instance.setInstancing(new VertexBuffer(device, VertexFormat.getDefaultInstancingFormat(device), data.length / 16, { usage: BUFFER_STATIC, data: data.buffer as ArrayBuffer }), true);
    e.addComponent('render', { meshInstances: [instance], castShadows });
    e.render!.customAabb = box; // culled by the whole square, not the one shape; ignored if given while the component is made
    this.root.addChild(e);
    return instance;
  }

  private add(matrices: Mat4[], near: Mesh, far: Mesh, material: StandardMaterial, plant: boolean): void {
    const squares = new Map<string, Mat4[]>();
    for (const m of matrices) {
      const key = `${Math.floor(m.data[12] / CHUNK_M)},${Math.floor(m.data[14] / CHUNK_M)}`;
      squares.set(key, [...squares.get(key) ?? [], m]);
    }
    for (const list of squares.values()) {
      const data = new Float32Array(list.length * 16), box = new BoundingBox(), one = new BoundingBox();
      list.forEach((m, i) => {
        data.set(m.data, i * 16);
        one.setFromTransformedAabb(near.aabb, m);
        if (i === 0) box.copy(one); else box.add(one);
      });
      const square = this.square(list[0].data), whole = square.spot.box;
      if (this.chunks.some(c => c.square === square)) whole.add(box); else whole.copy(box);
      const chunk: Chunk = { box, near: null, far: null, square, plant };
      this.chunks.push(chunk);
      this.stream(box, this.quality.detail_m, on => { chunk.near = on ? this.instances(near, material, data, box, true) : this.free(chunk.near); });
      this.stream(whole, plant ? this.quality.card_m : settings.stream.ground_m, on => { chunk.far = on ? this.instances(far, material, data, box, true) : this.free(chunk.far); });
    }
  }

  private mesh(s: Shape): Mesh {
    const mesh = new Mesh(this.app.graphicsDevice);
    mesh.setPositions(s.positions);
    mesh.setNormals(s.normals);
    mesh.setUvs(0, s.uvs);
    mesh.setColors32(s.colors);
    mesh.setIndices(s.indices);
    mesh.update(PRIMITIVE_TRIANGLES);
    mesh.incRefCount(); // or it would go with the last piece that uses it
    return mesh;
  }

  private picture(width: number, height: number, pixels: Uint8Array): Texture {
    const t = new Texture(this.app.graphicsDevice, { width, height, format: PIXELFORMAT_RGBA8, mipmaps: true, levels: [pixels] });
    t.anisotropy = 4;
    return t;
  }

  /** One material for every shape, so squares differ only in shape. */
  private material(picture: Texture): StandardMaterial {
    const m = new StandardMaterial();
    m.useSkybox = false; // leaves cover many pixels several times over, and a matte finish is far cheaper
    m.specular = Color.BLACK;
    m.diffuseMap = picture;
    m.diffuseVertexColor = true;
    m.opacityMap = picture;
    m.opacityMapChannel = 'a';
    m.alphaTest = 0.4;
    m.cull = CULLFACE_NONE;
    m.update();
    return m;
  }
}

/** The shared picture's pixels. Color runs on under the holes, so their edges never turn dark in the distance. */
function paint(): Uint8Array {
  const half = PICTURE / 2, r = randomFrom(17), layers = ['#a8a8a8', '#000'].map(fill => {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!;
    c.width = c.height = PICTURE;
    x.fillStyle = fill;
    x.fillRect(0, 0, PICTURE, PICTURE);
    return x;
  });
  const gray = (): number => Math.round(120 + r() * 135);
  const both = (draw: (x: CanvasRenderingContext2D) => void, shade: string): void => layers.forEach((x, i) => { x.fillStyle = x.strokeStyle = i ? '#fff' : shade; draw(x); });
  const stroke = (x0: number, y0: number, x1: number, y1: number, width: number): void => {
    const g = gray();
    both(x => { x.lineWidth = width; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); }, `rgb(${g},${g},${g})`);
  };
  // Needles: twigs either side of a stem that starts at the first row, each lined with short strokes.
  for (let k = 0; k < 30; k++) for (const side of [-1, 1]) {
    const y = 6 + k / 30 * (half - 40), long = (half / 2 - 14) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.25 + k / 34))) * (0.75 + r() * 0.25);
    for (let q = 0; q < long; q += 5) { const x = half / 2 + side * q, up = y + q * 0.4; stroke(x, up, x + side * (7 + r() * 6), up + 9 + r() * 7, 2.6); stroke(x, up, x + side * (5 + r() * 5), up - 5 - r() * 5, 2.4); }
  }
  // Leaves: a loose round cluster.
  for (let k = 0; k < 420; k++) {
    const a = r() * 6.3, d = Math.sqrt(r()) * (half / 2 - 20), g = gray(), tilt = r() * 3.2, long = 6 + r() * 5;
    both(x => { x.beginPath(); x.ellipse(half * 1.5 + Math.cos(a) * d, half / 2 + Math.sin(a) * d, long, long * 0.5, tilt, 0, 6.3); x.fill(); }, `rgb(${g},${g},${Math.round(g * 0.85)})`);
  }
  const solid = (cell: readonly number[], w: () => number, h: () => number, n: number): void => {
    const x0 = cell[0] * PICTURE, y0 = cell[1] * PICTURE;
    layers[1].fillStyle = '#fff';
    layers[1].fillRect(x0, y0, half, half);
    layers[0].fillStyle = '#dcdcdc';
    layers[0].fillRect(x0, y0, half, half);
    for (let i = 0; i < n; i++) {
      const g = gray(), wide = w(), high = h();
      layers[0].fillStyle = `rgba(${g},${g},${g},0.3)`;
      layers[0].fillRect(x0 + r() * (half - wide), y0 + r() * (half - high), wide, high);
    }
  };
  solid(CELL.bark, () => 3 + r() * 5, () => 30 + r() * 90, 500);
  solid(CELL.stone, () => 3 + r() * 16, () => 3 + r() * 16, 900);
  const [color, mask] = layers.map(x => x.getImageData(0, 0, PICTURE, PICTURE).data), out = new Uint8Array(color);
  for (let i = 3; i < out.length; i += 4) out[i] = mask[i - 1];
  return out;
}
