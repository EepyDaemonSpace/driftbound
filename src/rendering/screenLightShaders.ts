// Both passes walk rays through the drawn picture: a point on a ray that lies just behind what the camera sees there has hit it.
// UP is which way the picture's second coordinate runs, which differs between the two backends.
const stepsGLSL = /* glsl */`
#include "screenDepthPS"
precision highp float;
varying vec2 uv0;
uniform sampler2D uLit; uniform vec2 uHalfView; uniform vec2 uTexel;
vec3 viewAt(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * uHalfView * d, -d); }
vec2 screenAt(vec3 p) { return p.xy / (-p.z * uHalfView) * 0.5 + 0.5; }
vec3 nearer(vec3 p, vec2 uv, vec2 by) {
  vec3 a = viewAt(uv + by, getLinearScreenDepth(uv + by)) - p, b = p - viewAt(uv - by, getLinearScreenDepth(uv - by));
  return abs(a.z) < abs(b.z) ? a : b;
}
vec3 normalAt(vec3 p, vec2 uv) {
  vec3 n = normalize(cross(nearer(p, uv, vec2(uTexel.x, 0.0)), nearer(p, uv, vec2(0.0, uTexel.y))));
  return dot(n, p) > 0.0 ? -n : n;
}
bool outside(vec2 uv) { return any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))); }
`;
const stepsWGSL = /* wgsl */`
#include "screenDepthPS"
varying uv0: vec2f;
var uLit: texture_2d<f32>;
var uLitSampler: sampler;
uniform uHalfView: vec2f;
uniform uTexel: vec2f;
const UP = vec2f(1.0, -1.0);
fn viewAt(uv: vec2f, d: f32) -> vec3f { return vec3f((uv * 2.0 - 1.0) * UP * uniform.uHalfView * d, -d); }
fn screenAt(p: vec3f) -> vec2f { return p.xy * UP / (-p.z * uniform.uHalfView) * 0.5 + 0.5; }
fn nearer(p: vec3f, uv: vec2f, by: vec2f) -> vec3f {
  let a = viewAt(uv + by, getLinearScreenDepth(uv + by)) - p;
  let b = p - viewAt(uv - by, getLinearScreenDepth(uv - by));
  return select(b, a, abs(a.z) < abs(b.z));
}
fn normalAt(p: vec3f, uv: vec2f) -> vec3f {
  let n = normalize(cross(nearer(p, uv, vec2f(uniform.uTexel.x, 0.0)), nearer(p, uv, vec2f(0.0, uniform.uTexel.y))));
  return select(n, -n, dot(n, p) > 0.0);
}
fn outside(uv: vec2f) -> bool { return any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)); }
`;

/** Light bounced off nearby surfaces: its color, and in alpha how much of the sky those surfaces hide. 16 patterns, evened out by `blur`. */
export const bounce = {
  glsl: stepsGLSL + /* glsl */`
uniform vec2 uReach; // how far light bounces and how far from the camera it is worked out, m
void main(void) {
  gl_FragColor = vec4(0.0);
  float d = getLinearScreenDepth(uv0);
  if (d > uReach.y) return;
  vec3 p = viewAt(uv0, d), n = normalAt(p, uv0), light = vec3(0.0);
  ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
  float turn = float(((cell.x * 4 + cell.y) * 7) & 15) / 16.0, j = (float(((cell.x + cell.y * 4) * 11) & 15) + 0.5) / 16.0, hidden = 0.0;
  p += n * (0.01 + 0.004 * d);
  for (int r = 0; r < RAYS; r++) {
    float a = (float(r) + turn) * 2.39996 + turn * 6.28318, z = 1.0 - 2.0 * (float(r) + j) / float(RAYS), f = sqrt(1.0 - z * z);
    vec3 dir = normalize(n + 0.99 * vec3(cos(a) * f, sin(a) * f, z));
    for (int s = 0; s < 5; s++) {
      float t = (float(s) + j) / 5.0; t *= t;
      vec3 q = p + dir * t * uReach.x;
      if (q.z > -0.3) break;
      vec2 at = screenAt(q);
      if (outside(at)) break;
      float behind = -q.z - getLinearScreenDepth(at);
      if (behind > 0.004 * d && behind < 0.3 + t * uReach.x * 0.5) { float w = 1.0 - t; light += min(textureLod(uLit, at, 0.0).rgb, vec3(3.0)) * w; hidden += w; break; }
    }
  }
  gl_FragColor = vec4(light, hidden) / float(RAYS) * smoothstep(uReach.y, uReach.y * 0.6, d);
}`,
  wgsl: stepsWGSL + /* wgsl */`
uniform uReach: vec2f;
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  output.color = vec4f(0.0);
  let d = getLinearScreenDepth(input.uv0);
  if (d > uniform.uReach.y) { return output; }
  var p = viewAt(input.uv0, d);
  let n = normalAt(p, input.uv0);
  var light = vec4f(0.0);
  let cell = vec2i(pcPosition.xy) & vec2i(3);
  let turn = f32(((cell.x * 4 + cell.y) * 7) & 15) / 16.0;
  let j = (f32(((cell.x + cell.y * 4) * 11) & 15) + 0.5) / 16.0;
  p += n * (0.01 + 0.004 * d);
  for (var r = 0; r < {RAYS}; r++) {
    let a = (f32(r) + turn) * 2.39996 + turn * 6.28318;
    let z = 1.0 - 2.0 * (f32(r) + j) / f32({RAYS});
    let f = sqrt(1.0 - z * z);
    let dir = normalize(n + 0.99 * vec3f(cos(a) * f, sin(a) * f, z));
    for (var s = 0; s < 5; s++) {
      let k = (f32(s) + j) / 5.0;
      let t = k * k;
      let q = p + dir * t * uniform.uReach.x;
      if (q.z > -0.3) { break; }
      let at = screenAt(q);
      if (outside(at)) { break; }
      let behind = -q.z - getLinearScreenDepth(at);
      if (behind > 0.004 * d && behind < 0.3 + t * uniform.uReach.x * 0.5) { light += vec4f(min(textureSampleLevel(uLit, uLitSampler, at, 0.0).rgb, vec3f(3.0)), 1.0) * (1.0 - t); break; }
    }
  }
  output.color = light / f32({RAYS}) * smoothstep(uniform.uReach.y, uniform.uReach.y * 0.6, d);
  return output;
}`,
};

/** Averages the 4x4 patterns of `bounce` and the scattered hits of `mirror`, without mixing near and far surfaces. */
export const blur = {
  glsl: stepsGLSL + /* glsl */`
void main(void) {
  float d = getLinearScreenDepth(uv0), all = 0.0001;
  vec4 sum = vec4(0.0);
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 at = uv0 + vec2(float(x), float(y)) * uTexel;
    float w = max(0.0, 1.0 - abs(getLinearScreenDepth(at) - d) / (0.05 + 0.04 * d));
    sum += textureLod(uLit, at, 0.0) * w; all += w;
  }
  gl_FragColor = sum / all;
}`,
  wgsl: stepsWGSL + /* wgsl */`
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  let d = getLinearScreenDepth(input.uv0);
  var all = 0.0001;
  var sum = vec4f(0.0);
  for (var y = -2; y < 2; y++) { for (var x = -2; x < 2; x++) {
    let at = input.uv0 + vec2f(f32(x), f32(y)) * uniform.uTexel;
    let w = max(0.0, 1.0 - abs(getLinearScreenDepth(at) - d) / (0.05 + 0.04 * d));
    sum += textureSampleLevel(uLit, uLitSampler, at, 0.0) * w;
    all += w;
  } }
  output.color = sum / all;
  return output;
}`,
};

/** What a shiny surface mirrors, where the picture shows it; alpha is how sure that is. Elsewhere the painted sky reflection stays. */
export const mirror = {
  glsl: stepsGLSL + /* glsl */`
void main(void) {
  gl_FragColor = vec4(0.0);
  if (textureLod(uLit, uv0, 0.0).a > -0.02) return;
  float d = getLinearScreenDepth(uv0);
  vec3 p = viewAt(uv0, d), n = normalAt(p, uv0), dir = reflect(normalize(p), n);
  float j = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))), t = 0.08 + 0.01 * d, last = 0.0;
  p += n * 0.004 * d;
  t *= 1.0 + 0.35 * j;
  for (int s = 0; s < STEPS; s++) {
    vec3 q = p + dir * t;
    if (q.z > -0.3) return;
    vec2 at = screenAt(q);
    if (outside(at)) return;
    float behind = -q.z - getLinearScreenDepth(at);
    if (behind > 0.0 && behind < 0.25 + (t - last) * 1.2) {
      float lo = last, hi = t;
      for (int k = 0; k < 4; k++) { float m = (lo + hi) * 0.5; vec3 c = p + dir * m; if (-c.z > getLinearScreenDepth(screenAt(c))) hi = m; else lo = m; }
      at = screenAt(p + dir * hi);
      vec2 rim = smoothstep(vec2(0.0), vec2(0.08), at) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - at);
      gl_FragColor = vec4(min(textureLod(uLit, at, 0.0).rgb, vec3(4.0)), 1.0) * rim.x * rim.y * (1.0 - float(s) / float(STEPS));
      return;
    }
    last = t; t *= 1.35;
  }
}`,
  wgsl: stepsWGSL + /* wgsl */`
@fragment fn fragmentMain(input: FragmentInput) -> FragmentOutput {
  var output: FragmentOutput;
  output.color = vec4f(0.0);
  if (textureSampleLevel(uLit, uLitSampler, input.uv0, 0.0).a > -0.02) { return output; }
  let d = getLinearScreenDepth(input.uv0);
  var p = viewAt(input.uv0, d);
  let n = normalAt(p, input.uv0);
  let dir = reflect(normalize(p), n);
  let j = fract(52.9829189 * fract(dot(floor(pcPosition.xy), vec2f(0.06711056, 0.00583715))));
  var t = (0.08 + 0.01 * d) * (1.0 + 0.35 * j);
  var last = 0.0;
  p += n * 0.004 * d;
  for (var s = 0; s < {STEPS}; s++) {
    let q = p + dir * t;
    if (q.z > -0.3) { return output; }
    var at = screenAt(q);
    if (outside(at)) { return output; }
    let behind = -q.z - getLinearScreenDepth(at);
    if (behind > 0.0 && behind < 0.25 + (t - last) * 1.2) {
      var lo = last;
      var hi = t;
      for (var k = 0; k < 4; k++) { let m = (lo + hi) * 0.5; let c = p + dir * m; if (-c.z > getLinearScreenDepth(screenAt(c))) { hi = m; } else { lo = m; } }
      at = screenAt(p + dir * hi);
      let rim = smoothstep(vec2f(0.0), vec2f(0.08), at) * smoothstep(vec2f(0.0), vec2f(0.08), 1.0 - at);
      output.color = vec4f(min(textureSampleLevel(uLit, uLitSampler, at, 0.0).rgb, vec3f(4.0)), 1.0) * rim.x * rim.y * (1.0 - f32(s) / f32({STEPS}));
      return output;
    }
    last = t;
    t *= 1.35;
  }
  return output;
}`,
};

/** Adds both to the picture. The scene's alpha is minus how much a surface mirrors, and above 0 under smoke, which hides both. */
export const add = {
  glsl: /* glsl */`
uniform sampler2D uBounce; uniform sampler2D uMirror; uniform float uBounceStrength;
vec3 applyScreenLight(vec3 color, vec2 uv) {
  float a = textureLod(sceneTexture, uv, 0.0).a, bare = 1.0 - clamp(a, 0.0, 1.0);
  vec4 b = textureLod(uBounce, uv, 0.0) * uBounceStrength * bare, m = textureLod(uMirror, uv, 0.0);
  color = color * (1.0 - 0.6 * b.a) + color / (dot(color, vec3(0.2126, 0.7152, 0.0722)) + 0.35) * b.rgb * 0.5;
  m *= clamp(-a, 0.0, 1.0); // its color is already weighted by its alpha, so rays that miss do not darken
  return color * (1.0 - m.a) + m.rgb;
}`,
  wgsl: /* wgsl */`
var uBounce: texture_2d<f32>;
var uBounceSampler: sampler;
var uMirror: texture_2d<f32>;
var uMirrorSampler: sampler;
uniform uBounceStrength: f32;
fn applyScreenLight(color: vec3f, uv: vec2f) -> vec3f {
  let a = textureSampleLevel(sceneTexture, sceneTextureSampler, uv, 0.0).a;
  let b = textureSampleLevel(uBounce, uBounceSampler, uv, 0.0) * uniform.uBounceStrength * (1.0 - clamp(a, 0.0, 1.0));
  let m = textureSampleLevel(uMirror, uMirrorSampler, uv, 0.0) * clamp(-a, 0.0, 1.0);
  let lit = color * (1.0 - 0.6 * b.a) + color / (dot(color, vec3f(0.2126, 0.7152, 0.0722)) + 0.35) * b.rgb * 0.5;
  return lit * (1.0 - m.a) + m.rgb;
}`,
};

/** Makes every solid material write how much it mirrors into the picture's alpha, below zero. Only shiny surfaces count. */
export const shine = {
  glsl: /* glsl */`
#if LIT_BLEND_TYPE == NORMAL || LIT_BLEND_TYPE == ADDITIVEALPHA || defined(LIT_ALPHA_TO_COVERAGE)
  gl_FragColor.a = litArgs_opacity;
#elif LIT_BLEND_TYPE == PREMULTIPLIED
  gl_FragColor.rgb *= litArgs_opacity;
  gl_FragColor.a = litArgs_opacity;
#elif defined(LIT_LIGHTING) && defined(LIT_SPECULAR)
  float shineBase = max(max(litArgs_specularity.r, litArgs_specularity.g), litArgs_specularity.b);
  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(6.0)); // a glint of one pixel must not fill the sky with bloom
  gl_FragColor.a = -smoothstep(0.45, 0.9, litArgs_gloss) * (shineBase + (1.0 - shineBase) * pow(1.0 - clamp(dot(litArgs_worldNormal, dViewDirW), 0.0, 1.0), 5.0));
#else
  gl_FragColor.a = 0.0;
#endif
`,
  wgsl: /* wgsl */`
#if LIT_BLEND_TYPE == NORMAL || LIT_BLEND_TYPE == ADDITIVEALPHA || defined(LIT_ALPHA_TO_COVERAGE)
  output.color = vec4f(output.color.rgb, litArgs_opacity);
#elif LIT_BLEND_TYPE == PREMULTIPLIED
  output.color = vec4f(output.color.rgb * litArgs_opacity, litArgs_opacity);
#elif defined(LIT_LIGHTING) && defined(LIT_SPECULAR)
  let shineBase = max(max(litArgs_specularity.r, litArgs_specularity.g), litArgs_specularity.b);
  output.color = vec4f(min(output.color.rgb, vec3f(6.0)), -smoothstep(0.45, 0.9, litArgs_gloss) * (shineBase + (1.0 - shineBase) * pow(1.0 - clamp(dot(litArgs_worldNormal, dViewDirW), 0.0, 1.0), 5.0)));
#else
  output.color = vec4f(output.color.rgb, 0.0);
#endif
`,
};
