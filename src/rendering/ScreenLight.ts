import {
  ADDRESS_CLAMP_TO_EDGE, COMPOSESLOT_HDR, CameraFrameEffect, FILTER_LINEAR, FRAMERESOURCE_DEPTH, PIXELFORMAT_RGBA16F, RenderPassShaderQuad, RenderTarget,
  SEMANTIC_POSITION, SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL, ShaderChunks, ShaderUtils, Texture,
  type CameraFrameEffectContext, type CameraFrameEffectPasses, type CameraFrameEffectResources, type GraphicsDevice,
} from 'playcanvas';
import { add, blur, bounce, mirror, shine } from './screenLightShaders';

type Code = { glsl: string; wgsl: string };
const NEEDS = [FRAMERESOURCE_DEPTH];

/** What a quality level affords: directions looked in for bounced light, steps along each reflection, and the size of both pictures against the screen's. */
export interface ScreenLightLevel { rays: number; steps: number; scale: number }

/** Draws one full-screen shader into a smaller picture of its own. */
class Pass extends RenderPassShaderQuad {
  readonly picture: Texture;
  lit!: Texture;

  constructor(device: GraphicsDevice, name: string, code: Code, depth: NonNullable<CameraFrameEffectResources['depth']>, numbers: Record<string, number>, scale: number, private readonly prepare: () => void) {
    super(device);
    const chunk = `${name}PS`, defines = new Map(depth.defines);
    for (const [k, v] of Object.entries(numbers)) { defines.set(k, String(v)); defines.set(`{${k}}`, String(v)); }
    ShaderChunks.get(device, SHADERLANGUAGE_GLSL).set(chunk, code.glsl);
    ShaderChunks.get(device, SHADERLANGUAGE_WGSL).set(chunk, code.wgsl);
    this.shader = ShaderUtils.createShader(device, {
      uniqueName: `${name}-${Object.values(numbers).join('-')}${depth.key}`, attributes: { aPosition: SEMANTIC_POSITION }, vertexChunk: 'quadVS', fragmentChunk: chunk, fragmentDefines: defines,
    });
    this.picture = new Texture(device, {
      name, width: 4, height: 4, format: PIXELFORMAT_RGBA16F, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
    });
    this.init(new RenderTarget({ colorBuffer: this.picture, depth: false }), { resizeSource: depth.texture, scaleX: scale, scaleY: scale });
  }

  override execute(): void {
    this.prepare();
    const { scope } = this.device;
    scope.resolve('uLit').setValue(this.lit);
    scope.resolve('uTexel').setValue([1 / this.picture.width, 1 / this.picture.height]);
    super.execute();
  }

  override destroy(): void {
    this.renderTarget?.destroyTextureBuffers();
    this.renderTarget?.destroy();
    super.destroy();
  }
}

/** Global illumination and reflections worked out from the drawn picture: light bounced between nearby surfaces, and what shiny ones mirror. */
export class ScreenLight extends CameraFrameEffect {
  private passes: { bounce: Pass; blur: Pass; mirror: Pass; smooth: Pass } | null = null;

  /** `reach_m`: how far light bounces; `far_m`: how far from the camera it is worked out. */
  constructor(device: GraphicsDevice, private readonly look: ScreenLightLevel & { reach_m: number; far_m: number; strength: number }) {
    super(device, 'screenLight', { slot: COMPOSESLOT_HDR, glsl: add.glsl, wgsl: add.wgsl });
    ShaderChunks.get(device, SHADERLANGUAGE_GLSL).set('outputAlphaPS', shine.glsl);
    ShaderChunks.get(device, SHADERLANGUAGE_WGSL).set('outputAlphaPS', shine.wgsl);
    for (const language of [SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL]) ShaderChunks.get(device, language).set('composeMainEndPS', 'scene.a = 1.0;'); // or the page shows through the canvas
  }

  override get requires(): string[] { return NEEDS; }

  override createPasses(resources: CameraFrameEffectResources, passes: CameraFrameEffectPasses): void {
    const { rays, steps, scale, reach_m, far_m } = this.look, depth = resources.depth!, { scope } = this.device;
    const view = (): void => {
      const m = this.cameraFrame!.cameraComponent.projectionMatrix.data;
      scope.resolve('uHalfView').setValue([1 / m[0], 1 / m[5]]);
      scope.resolve('uReach').setValue([reach_m, far_m]);
    };
    const made = this.passes = {
      bounce: new Pass(this.device, 'screenBounce', bounce, depth, { RAYS: rays }, scale, view),
      blur: new Pass(this.device, 'screenBlur', blur, depth, {}, scale, view),
      mirror: new Pass(this.device, 'screenMirror', mirror, depth, { STEPS: steps }, scale, view),
      smooth: new Pass(this.device, 'screenSmooth', blur, depth, {}, scale, view),
    };
    made.blur.lit = made.bounce.picture;
    made.smooth.lit = made.mirror.picture;
    passes.postResolve.push(made.bounce, made.blur, made.mirror, made.smooth);
  }

  override destroyPasses(): void {
    if (this.passes) for (const p of Object.values(this.passes)) p.destroy();
    this.passes = null;
  }

  override update(): void {
    this.setUniform('uBounce', this.passes!.blur.picture);
    this.setUniform('uMirror', this.passes!.smooth.picture);
    this.setUniform('uBounceStrength', this.look.strength);
  }

  override frameUpdate(frame: CameraFrameEffectContext): void {
    this.passes!.bounce.lit = this.passes!.mirror.lit = frame.sceneTexture;
  }
}
