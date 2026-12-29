import { ADDRESS_REPEAT, BLEND_NORMAL, CULLFACE_NONE, PIXELFORMAT_R8, SEMANTIC_COLOR, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, SEMANTIC_TEXCOORD1, ShaderMaterial, Texture, type GraphicsDevice, type Vec3 } from 'playcanvas';
import { bumps, enlarge } from '../rendering/surfaceMaps';

// Every puff is a ball of smoke, not a picture. For each pixel the shader walks the view ray through the ball, down to the
// ground at most, and adds up how much smoke it meets and how much sun reaches that smoke. Older puffs are eaten into wisps.
// aCorner: quad corner, ground height, sunlight left after the other puffs. aPuff: radius, seed, age 0 to 1.
const vertexGLSL = /* glsl */`
attribute vec3 aCenter; attribute vec4 aColor; attribute vec4 aCorner; attribute vec3 aPuff;
uniform mat4 matrix_view; uniform mat4 matrix_viewProjection;
varying vec3 vWorld; varying vec3 vCenter; varying vec4 vColor; varying vec4 vPuff; varying float vGround;
void main(void) {
  vec3 right = vec3(matrix_view[0][0], matrix_view[1][0], matrix_view[2][0]), up = vec3(matrix_view[0][1], matrix_view[1][1], matrix_view[2][1]);
  vWorld = aCenter + (right * aCorner.x + up * aCorner.y) * aPuff.x * 1.2;
  vCenter = aCenter; vColor = vec4(pow(aColor.rgb, vec3(2.2)), aColor.a); vPuff = vec4(aPuff, aCorner.w); vGround = aCorner.z;
  gl_Position = matrix_viewProjection * vec4(vWorld, 1.0);
}`;
const fragmentGLSL = /* glsl */`
#include "gammaPS"
#include "tonemappingPS"
#include "fogPS"
varying vec3 vWorld; varying vec3 vCenter; varying vec4 vColor; varying vec4 vPuff; varying float vGround;
uniform vec3 view_position; uniform vec3 uToSun; uniform sampler2D uNoise;
void main(void) {
  float radius = vPuff.x, sigma = vColor.a * 5.0;
  vec3 ray = normalize(vWorld - view_position), from = (view_position - vCenter) / radius;
  float b = dot(from, ray), inside = b * b - dot(from, from) + 1.0;
  if (inside <= 0.0) discard;
  float near = max(-b - sqrt(inside), 0.3 / radius), far = -b + sqrt(inside);
  if (ray.y < 0.0) far = min(far, (vGround - view_position.y) / ray.y / radius);
  if (far <= near) discard;
  float stride = (far - near) / float(STEPS), clear = 1.0, phase = 0.85 + 0.6 * pow(max(dot(ray, uToSun), 0.0), 4.0);
  vec3 light = vec3(0.0);
  for (int i = 0; i < STEPS; i++) {
    vec3 q = from + ray * (near + (float(i) + 0.5) * stride);
    float edge = 1.0 - dot(q, q);
    float lump = textureLod(uNoise, q.xy * 0.21 + q.z * vec2(0.13, 0.17) + vPuff.y * vec2(1.0, 7.3) + vPuff.z * 0.12, 0.0).r;
    float smoke = clamp(edge * 1.7 - (1.0 - lump) * (0.9 + 1.1 * vPuff.z), 0.0, 1.0);
    float toSun = dot(q, uToSun), depth = -toSun + sqrt(max(toSun * toSun + edge, 0.0));
    float sun = exp(-depth * sigma * 0.7) * vPuff.w * phase, through = exp(-smoke * sigma * stride);
    light += clear * (1.0 - through) * (vec3(1.4, 1.32, 1.2) * sun + vec3(0.24, 0.27, 0.32) * (0.75 + 0.35 * q.y));
    clear *= through;
  }
  if (clear > 0.996) discard;
  gl_FragColor = vec4(gammaCorrectOutput(toneMap(addFog(vColor.rgb * light / (1.0 - clear)))), 1.0 - clear);
}`;
// PlayCanvas finds these declarations by line, so each needs its own.
const vertexWGSL = /* wgsl */`
attribute aCenter: vec3f;
attribute aColor: vec4f;
attribute aCorner: vec4f;
attribute aPuff: vec3f;
uniform matrix_view: mat4x4f;
uniform matrix_viewProjection: mat4x4f;
varying vWorld: vec3f;
varying vCenter: vec3f;
varying vColor: vec4f;
varying vPuff: vec4f;
varying vGround: f32;
@vertex fn vertexMain(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  let m = uniform.matrix_view;
  let right = vec3f(m[0][0], m[1][0], m[2][0]); let up = vec3f(m[0][1], m[1][1], m[2][1]);
  let world = input.aCenter + (right * input.aCorner.x + up * input.aCorner.y) * input.aPuff.x * 1.2;
  output.vWorld = world; output.vCenter = input.aCenter;
  output.vColor = vec4f(pow(input.aColor.rgb, vec3f(2.2)), input.aColor.a);
  output.vPuff = vec4f(input.aPuff, input.aCorner.w); output.vGround = input.aCorner.z;
  output.position = uniform.matrix_viewProjection * vec4f(world, 1.0);
  return output;
}`;
const fragmentWGSL = /* wgsl */`
#include "gammaPS"
#include "tonemappingPS"
#include "fogPS"
varying vWorld: vec3f;
varying vCenter: vec3f;
varying vColor: vec4f;
varying vPuff: vec4f;
varying vGround: f32;
uniform view_position: vec3f;
uniform uToSun: vec3f;
var uNoise: texture_2d<f32>;
var uNoiseSampler: sampler;
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  let puff = input.vPuff; let radius = puff.x; let sigma = input.vColor.a * 5.0;
  let ray = normalize(input.vWorld - uniform.view_position); let start = (uniform.view_position - input.vCenter) / radius;
  let b = dot(start, ray); let inside = b * b - dot(start, start) + 1.0;
  if (inside <= 0.0) { discard; return output; }
  let near = max(-b - sqrt(inside), 0.3 / radius); var far = -b + sqrt(inside);
  if (ray.y < 0.0) { far = min(far, (input.vGround - uniform.view_position.y) / ray.y / radius); }
  if (far <= near) { discard; return output; }
  let stride = (far - near) / f32({STEPS}); let phase = 0.85 + 0.6 * pow(max(dot(ray, uniform.uToSun), 0.0), 4.0);
  var clear = 1.0; var light = vec3f(0.0);
  for (var i = 0; i < {STEPS}; i++) {
    let q = start + ray * (near + (f32(i) + 0.5) * stride);
    let edge = 1.0 - dot(q, q);
    let lump = textureSampleLevel(uNoise, uNoiseSampler, q.xy * 0.21 + q.z * vec2f(0.13, 0.17) + puff.y * vec2f(1.0, 7.3) + puff.z * 0.12, 0.0).r;
    let smoke = clamp(edge * 1.7 - (1.0 - lump) * (0.9 + 1.1 * puff.z), 0.0, 1.0);
    let toSun = dot(q, uniform.uToSun); let depth = -toSun + sqrt(max(toSun * toSun + edge, 0.0));
    let sun = exp(-depth * sigma * 0.7) * puff.w * phase; let through = exp(-smoke * sigma * stride);
    light += clear * (1.0 - through) * (vec3f(1.4, 1.32, 1.2) * sun + vec3f(0.24, 0.27, 0.32) * (0.75 + 0.35 * q.y));
    clear *= through;
  }
  if (clear > 0.996) { discard; return output; }
  output.color = vec4f(gammaCorrectOutput(toneMap(addFog(input.vColor.rgb * light / (1.0 - clear)))), 1.0 - clear);
  return output;
}`;

/** Volumetric smoke. `steps` is how many places along each ray are looked at; `toSun` points at the sun. */
export function smokeMaterial(device: GraphicsDevice, steps: number, toSun: Vec3, random: () => number): ShaderMaterial {
  const size = 128, coarse = enlarge(bumps(16, 1, random), 16, 8), fine = enlarge(bumps(32, 1, random), 32, 4);
  const noise = new Texture(device, { name: 'smoke-noise', width: size, height: size, format: PIXELFORMAT_R8, mipmaps: false, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT });
  (noise.lock() as Uint8Array).set(Uint8Array.from(coarse, (v, i) => 255 * (0.6 * v + 0.4 * fine[i])));
  noise.unlock();
  const m = new ShaderMaterial({
    uniqueName: `smoke-${steps}`,
    attributes: { aCenter: SEMANTIC_POSITION, aColor: SEMANTIC_COLOR, aCorner: SEMANTIC_TEXCOORD0, aPuff: SEMANTIC_TEXCOORD1 },
    vertexGLSL, fragmentGLSL: `#define STEPS ${steps}\n${fragmentGLSL}`,
    vertexWGSL, fragmentWGSL: fragmentWGSL.replaceAll('{STEPS}', String(steps)),
  });
  m.setParameter('uNoise', noise);
  m.setParameter('uToSun', [toSun.x, toSun.y, toSun.z]);
  m.blendType = BLEND_NORMAL;
  m.depthWrite = false;
  m.cull = CULLFACE_NONE;
  m.update();
  return m;
}
