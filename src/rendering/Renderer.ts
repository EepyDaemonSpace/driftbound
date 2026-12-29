import {
  AppBase, AppOptions, CameraComponentSystem, Color, ContainerHandler, Entity, FILLMODE_FILL_WINDOW, FOG_LINEAR, LightComponentSystem,
  MaterialHandler, RESOLUTION_AUTO, RenderComponentSystem, type RenderComponent, RenderHandler, SHADOW_PCF5_32F, TONEMAP_NEUTRAL, TextureHandler, createGraphicsDevice, type Texture, type Vec3, Vec4,
} from 'playcanvas';
import type { Settings } from '../core/Settings';
import settings from '../data/app_settings.json';
import { addPostEffects } from './postEffects';
import { createReflections } from './reflections';
import { HAZE } from './skyColors';

export type Quality = keyof typeof settings.quality;
export type Backend = 'webgpu' | 'webgl2';
const SKY = new Color(...HAZE);

/** The PlayCanvas app with one sun, one camera and a sky for materials to reflect (GDD 10.4). */
export class Renderer {
  private constructor(readonly app: AppBase, readonly camera: Entity, private readonly sun: Entity, readonly sky: Texture) {}

  /** Puffs of smoke, and steps through each, that this quality level can afford. */
  smoke = { particles: 0, steps: 0 };

  /** How much scenery this quality level can afford. */
  scenery = settings.quality.medium.scenery;

  /** How large the pictures of the ground are, as a share of the full size. */
  groundDetail = 1;

  /** Whether the game must draw the painted sky; otherwise the effects draw one with volumetric clouds. */
  paintsSky = true;

  /** How far from the camera shadows are drawn, m. */
  get shadowDistance(): number { return this.sun.light!.shadowDistance; }

  /** Points at the sun. */
  get toSun(): Vec3 { return this.sun.up.clone(); }

  /** The backend in use; `backends` are tried in order. */
  get backend(): string { return this.app.graphicsDevice.deviceType; }

  /** The graphics chip the browser gave the game, as far as it says. */
  get chip(): string {
    const { gpuAdapter, unmaskedRenderer } = this.app.graphicsDevice as unknown as { gpuAdapter?: { info: { vendor: string; architecture: string; description: string } }; unmaskedRenderer?: string }, info = gpuAdapter?.info;
    return info ? info.description || `${info.vendor} ${info.architecture}` : unmaskedRenderer ?? '';
  }

  /**
   * Draws one small piece of every kind there is, in sight or not. The graphics driver builds its programs the first time
   * something is drawn, which would otherwise stop the game for up to two seconds in the middle of a drive.
   */
  warmUp(): void {
    const kinds = new Set<string>(), all = (this.app.root.findComponents('render') as RenderComponent[]).flatMap(r => r.meshInstances.map(m => {
      const kind = [m.material!.id, m.mesh!.vertexBuffer.format.renderingHash, m.instancingCount > 0, r.castShadows, r.receiveShadows].join(), first = !kinds.has(kind), { visible, cull, instancingCount } = m;
      kinds.add(kind);
      m.visible = first;
      m.cull = !first;
      if (instancingCount > 0) m.instancingCount = 1;
      return (): void => { m.visible = visible; m.cull = cull; if (instancingCount > 0) m.instancingCount = instancingCount; };
    }));
    const view = this.camera.camera!, whole = view.rect.clone();
    if (this.paintsSky) view.rect = new Vec4(0, 0, 0.1, 0.1); // small is enough, and quick; the effects would build all their pictures anew
    this.app.render();
    view.rect = whole;
    for (const restore of all) restore();
  }

  static async create(canvas: HTMLCanvasElement, backends: Backend[], own: Settings): Promise<Renderer> {
    const device = await createGraphicsDevice(canvas, { deviceTypes: backends, antialias: own.anti_alias, powerPreference: 'high-performance' });
    if (!(backends as string[]).includes(device.deviceType)) throw new Error(`No supported graphics backend (tried ${backends.join(', ')})`);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem, CameraComponentSystem, LightComponentSystem];
    options.resourceHandlers = [ContainerHandler, RenderHandler, MaterialHandler, TextureHandler]; // what a GLB needs
    const app = new AppBase(canvas);
    app.init(options);
    app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(RESOLUTION_AUTO);
    addEventListener('resize', () => app.resizeCanvas());
    app.scene.ambientLight = new Color(0.58, 0.63, 0.66); // for plants, which take no light from the sky picture

    const camera = new Entity('camera');
    camera.addComponent('camera', { clearColor: SKY, nearClip: 0.3, farClip: 700, toneMapping: TONEMAP_NEUTRAL });
    app.scene.fog.type = FOG_LINEAR;
    app.scene.fog.color.copy(SKY);
    app.scene.fog.start = 120;
    app.scene.fog.end = 650;
    app.root.addChild(camera);

    const sun = new Entity('sun');
    sun.addComponent('light', {
      type: 'directional', castShadows: true, color: new Color(1, 0.95, 0.86), intensity: 2.3,
      shadowType: SHADOW_PCF5_32F, shadowBias: 0.2, normalOffsetBias: 0.05,
    });
    sun.setEulerAngles(42, 62, 0); // from the side, so the chase camera sees the car's shadow
    app.root.addChild(sun);

    const renderer = new Renderer(app, camera, sun, createReflections(app, sun.up));
    renderer.setQuality(own.quality);
    renderer.apply(own);
    const effects = own.effects ? settings.quality[own.quality].effects : null;
    if (effects) addPostEffects(app, camera, sun.up, effects, own.anti_alias ? 4 : 1);
    renderer.paintsSky = !effects;
    return renderer;
  }

  /** Puts the graphics settings in force that need no new start. */
  apply(own: Settings): void {
    this.app.graphicsDevice.maxPixelRatio = Math.min(devicePixelRatio, settings.quality[own.quality].pixel_ratio) * own.resolution;
    this.sun.light!.castShadows = own.shadows;
    for (const t of this.app.graphicsDevice.textures) if (t.mipmaps && t.width > 64) t.anisotropy = Number(own.textures);
    this.app.resizeCanvas();
  }

  private setQuality(quality: Quality): void {
    const q = settings.quality[quality], light = this.sun.light!;
    this.smoke = { particles: q.particles, steps: q.smoke_steps };
    this.scenery = q.scenery;
    this.groundDetail = q.ground_detail;
    light.shadowDistance = q.shadow_distance;
    light.numCascades = q.shadow_cascades; // the nearest part of the map covers only the car, so its shadow stays sharp
    light.cascadeDistribution = 0.7;
    light.shadowResolution = q.shadow_resolution;
  }
}
