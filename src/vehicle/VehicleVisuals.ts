import { Color, Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, Quat as PcQuat, StandardMaterial, Texture, Vec3 as PcVec3, type AppBase } from 'playcanvas';
import settings from '../data/app_settings.json';
import text from '../data/ui_strings.json';
import { DEG, lerp } from '../utils/math';
import type { Vehicle } from './Vehicle';
import type { VehicleModel } from './VehicleModel';

interface Pose { position: PcVec3; rotation: PcQuat; steer: number; wheels: { y: number; spin: number }[] }
const newPose = (): Pose => ({ position: new PcVec3(), rotation: new PcQuat(), steer: 0, wheels: [0, 1, 2, 3].map(() => ({ y: 0, spin: 0 })) });

/** The car on screen, drawn between physics steps: the loaded model's parts placed where the physics has them. */
export class VehicleVisuals {
  /** Interpolated position, for the camera. */
  readonly position = new PcVec3();
  private readonly root = new Entity('car');
  /** Interpolated rotation. */
  readonly rotation = new PcQuat();
  /** Tilt of the wheels against the model's own, degrees; the top leans in when negative. */
  camber = { front: 0, rear: 0 };
  private readonly wheels: { hub: Entity; spinner: Entity }[] = [];
  private readonly materials = new Map<string, StandardMaterial>();
  private readonly usual = new Map<string, Color>();
  private readonly beam = new Entity('headlights');
  private bulbs!: Entity;
  private from = newPose();
  private to = newPose();
  private braking = false;

  constructor(private readonly app: AppBase, private readonly vehicle: Vehicle, model: VehicleModel, sky: Texture) {
    for (const w of vehicle.wheels) {
      const hub = new Entity(), spinner = new Entity();
      this.root.addChild(hub);
      hub.addChild(spinner);
      hub.setLocalPosition(w.mount.x, 0, w.mount.z);
      this.wheels.push({ hub, spinner });
    }
    this.useModel(model, sky);
    this.addBeam();
    app.root.addChild(this.root);
    this.snap();
  }

  /** Call before each physics step. */
  beforeStep(): void { [this.from, this.to] = [this.to, this.from]; }

  /** Call after each physics step. */
  afterStep(): void { this.read(this.to); }

  /** Drops interpolation after a reset. */
  snap(): void { this.read(this.from); this.read(this.to); }

  update(alpha: number): void {
    const { from, to } = this;
    this.position.lerp(from.position, to.position, alpha);
    this.rotation.slerp(from.rotation, to.rotation, alpha);
    this.root.setLocalPosition(this.position);
    this.root.setLocalRotation(this.rotation);
    this.wheels.forEach(({ hub, spinner }, i) => {
      const a = from.wheels[i], b = to.wheels[i], mount = this.vehicle.wheels[i].mount;
      hub.setLocalPosition(mount.x, lerp(a.y, b.y, alpha), mount.z);
      const { front } = this.vehicle.wheels[i];
      hub.setLocalEulerAngles(0, front ? lerp(from.steer, to.steer, alpha) / DEG : 0, -Math.sign(mount.x) * (front ? this.camber.front : this.camber.rear));
      const turn = Math.atan2(Math.sin(b.spin - a.spin), Math.cos(b.spin - a.spin)); // across the 2 pi wrap
      spinner.setLocalEulerAngles(-(a.spin + turn * alpha) / DEG, 0, 0);
    });
    const braking = this.vehicle.transmission.brake > 0.05;
    if (braking !== this.braking) {
      this.braking = braking;
      this.glow('brake_light', braking ? new Color(1, 0.1, 0.06) : Color.BLACK);
    }
  }

  /** Switches the headlights. */
  set lights(on: boolean) {
    if (on === this.beam.enabled) return;
    this.beam.enabled = this.bulbs.enabled = on;
    this.glow('lamp', on ? new Color(0.45, 0.03, 0.02) : Color.BLACK); // the rear lamps
  }
  get lights(): boolean { return this.beam.enabled; }

  /** Colors the body and the wheels, as #rrggbb; null gives back the model's own. */
  colors(paint: string | null, rims: string | null): void {
    for (const [name, hex] of [['paint', paint], ['rim', rims]] as const) {
      const m = this.materials.get(name)!;
      if (hex) m.diffuse = new Color().fromString(hex); else m.diffuse = this.usual.get(name)!;
      m.update();
    }
  }

  private glow(name: string, color: Color): void {
    const m = this.materials.get(name)!;
    m.emissive = color;
    m.update();
  }

  private addBeam(): void {
    const h = settings.headlights;
    this.beam.addComponent('light', { type: 'spot', color: new Color(1, 0.94, 0.8), intensity: h.intensity, range: h.range_m, innerConeAngle: h.inner_deg, outerConeAngle: h.outer_deg, castShadows: false });
    this.beam.setLocalPosition(0, h.up_m, -h.ahead_m);
    this.beam.setLocalEulerAngles(90 - h.tilt_deg, 0, 0); // a light shines along its own -y
    this.root.addChild(this.beam);
    const lit = new StandardMaterial(), d = this.vehicle.def, back = new Entity();
    lit.emissive = new Color(1, 0.95, 0.85);
    lit.emissiveIntensity = 4;
    lit.update();
    for (const [x, y, z] of h.bulbs) for (const side of [-1, 1]) { // behind the headlight glass, in the model's own place
      const bulb = new Entity();
      bulb.addComponent('render', { type: 'sphere', material: lit, castShadows: false });
      bulb.setLocalScale(h.bulb_m, h.bulb_m, h.bulb_m);
      bulb.setLocalPosition(side * x, y - d.com_height_m, z + (d.front_weight_fraction - 0.5) * d.wheelbase_m);
      back.addChild(bulb);
    }
    this.root.addChild(back);
    this.bulbs = back;
    this.beam.enabled = back.enabled = false;
  }

  /** Lines at each contact patch: load up, tire force along the ground. */
  drawForces(): void {
    const start = new PcVec3(), end = new PcVec3(), scale = 1 / 3500;
    for (const w of this.vehicle.wheels) {
      if (!w.grounded) continue;
      start.set(w.contact.x, w.contact.y + 0.05, w.contact.z);
      end.set(start.x, start.y + w.load * scale, start.z);
      this.app.scene.drawLine(start, end, Color.CYAN, false);
      end.set(start.x + (w.forward.x * w.forceLong + w.left.x * w.forceLat) * scale, start.y,
        start.z + (w.forward.z * w.forceLong + w.left.z * w.forceLat) * scale);
      this.app.scene.drawLine(start, end, w.slip > 1 ? Color.RED : Color.GREEN, false);
    }
  }

  /** Puts the model's parts under the entities the physics moves, and keeps the materials that change. */
  private useModel(model: VehicleModel, sky: Texture): void {
    const d = this.vehicle.def;
    this.root.addChild(model.body);
    // The model's origin is on the ground midway between the axles; the physics body's is the center of mass.
    model.body.setLocalPosition(0, -d.com_height_m, (d.front_weight_fraction - 0.5) * d.wheelbase_m);
    this.addPlate(model.body);
    model.wheels.forEach((wheel, i) => {
      this.wheels[i].spinner.addChild(wheel);
      wheel.setLocalPosition(0, 0, 0);
    });
    for (const part of [model.body, ...model.wheels]) for (const { material } of part.render?.meshInstances ?? []) {
      const m = material as StandardMaterial;
      m.envAtlas = sky;
      if (m.name === 'paint') { m.metalness = 0.62; m.gloss = 0.16; m.clearCoat = 2.4; } // the gloss is roughness, as a GLB has it; the coat makes up for a sky picture that is dimmer than the sky
      m.update();
      this.materials.set(m.name, m);
      this.usual.set(m.name, m.diffuse.clone());
    }
    for (const name of ['brake_light', 'lamp', 'paint', 'rim']) if (!this.materials.has(name)) throw new Error(`The vehicle model has no ${name} material`);
  }

  /** The number on the plates, on the model's blank rear one. */
  private addPlate(body: Entity): void {
    const p = settings.plate, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, m = new StandardMaterial(), t = new Texture(this.app.graphicsDevice, { width: 512, height: 256, mipmaps: true }), mesh = new Mesh(this.app.graphicsDevice), e = new Entity('plate');
    canvas.width = 512;
    canvas.height = 256;
    ctx.fillStyle = '#eceae2';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = ctx.fillStyle = '#1c5a3a';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 492, 236);
    ctx.textAlign = 'center';
    ctx.font = '600 52px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(text.plate.top, 256, 74, 400);
    ctx.font = '700 142px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(text.plate.number, 256, 212, 460);
    for (const x of [70, 442]) { ctx.beginPath(); ctx.arc(x, 44, 11, 0, 2 * Math.PI); ctx.fillStyle = '#8b9299'; ctx.fill(); }
    t.setSource(canvas);
    t.anisotropy = 8;
    m.diffuseMap = t;
    m.gloss = 0.5;
    m.update();
    mesh.setPositions([-p.half_m, p.low_m, p.back_m, p.half_m, p.low_m, p.back_m, p.half_m, p.high_m, p.back_m, -p.half_m, p.high_m, p.back_m]);
    mesh.setNormals([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    mesh.setUvs(0, [0, 1, 1, 1, 1, 0, 0, 0]);
    mesh.setIndices([0, 1, 2, 0, 2, 3]);
    mesh.update(PRIMITIVE_TRIANGLES);
    e.addComponent('render', { meshInstances: [new MeshInstance(mesh, m)], castShadows: false });
    e.setLocalPosition(body.getLocalPosition());
    this.root.addChild(e);
  }

  private read(pose: Pose): void {
    const v = this.vehicle;
    pose.position.set(v.position.x, v.position.y, v.position.z);
    pose.rotation.set(v.rotation.x, v.rotation.y, v.rotation.z, v.rotation.w);
    pose.steer = v.steering.angle;
    v.wheels.forEach((w, i) => {
      pose.wheels[i].y = w.mount.y - (w.front ? v.freeLength.front : v.freeLength.rear) + w.compression;
      pose.wheels[i].spin = w.spinAngle;
    });
  }
}
