import type { Shape } from './plantShapes';

const TILE = 256, EDGE = 3, ACROSS = 4;
/** Where a shape's picture is in the shared one, and the size of the card that shows it, for a shape 1 m tall. */
export interface Card { u: number; v: number; du: number; dv: number; half: number; base: number; height: number }
export interface Cards { width: number; height: number; pixels: Uint8Array; cards: Card[] }

const linear = (c: number): number => (c / 255) ** 2.2, coded = (c: number): number => Math.round(255 * Math.min(1, c) ** (1 / 2.2));

/** Draws each shape from the side into one RGBA picture, for billboards that stand in for it far away. `picture` is the square one the shapes use. */
export function bakeCards(shapes: readonly Shape[], picture: Uint8Array): Cards {
  const size = Math.sqrt(picture.length / 4), width = TILE * ACROSS, height = TILE * Math.ceil(shapes.length / ACROSS), pixels = new Uint8Array(width * height * 4);
  const cards = shapes.map((s, n): Card => {
    const left = (n % ACROSS) * TILE, low = Math.floor(n / ACROSS) * TILE, inner = TILE - 2 * EDGE;
    let half = 0, base = Infinity, top = -Infinity;
    for (let i = 0; i < s.positions.length; i += 3) { half = Math.max(half, Math.abs(s.positions[i])); base = Math.min(base, s.positions[i + 1]); top = Math.max(top, s.positions[i + 1]); }
    const depth = new Float32Array(TILE * TILE).fill(-Infinity), sum = [0, 0, 0, 0];
    const px = (i: number): number => EDGE + (s.positions[i * 3] / half + 1) / 2 * inner, py = (i: number): number => EDGE + (s.positions[i * 3 + 1] - base) / (top - base) * inner;
    for (let t = 0; t < s.indices.length; t += 3) {
      const [a, b, c] = s.indices.slice(t, t + 3), ax = px(a), ay = py(a), bx = px(b), by = py(b), cx = px(c), cy = py(c), area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-6) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(TILE - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(TILE - 1, Math.max(ax, bx, cx)); x++) {
        const qx = x + 0.5, qy = y + 0.5, wb = ((qx - ax) * (cy - ay) - (qy - ay) * (cx - ax)) / area, wc = ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax)) / area, wa = 1 - wb - wc;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const mix = (list: number[], step: number, k: number): number => list[a * step + k] * wa + list[b * step + k] * wb + list[c * step + k] * wc;
        const z = mix(s.positions, 3, 2), at = y * TILE + x;
        if (z <= depth[at]) continue;
        const from = (Math.min(size - 1, Math.floor(mix(s.uvs, 2, 1) * size)) * size + Math.min(size - 1, Math.floor(mix(s.uvs, 2, 0) * size))) * 4;
        if (picture[from + 3] < 102) continue; // the scenery material's own cut
        depth[at] = z;
        const to = ((low + y) * width + left + x) * 4;
        // Sun from above and to one side, so clumps of leaves still stand out on a flat card. Vertex colors are linear.
        const lit = 0.35 + 1.1 * Math.max(0, mix(s.normals, 3, 0) * 0.45 + mix(s.normals, 3, 1) * 0.65 + mix(s.normals, 3, 2) * 0.3);
        for (let k = 0; k < 3; k++) pixels[to + k] = coded(linear(picture[from + k]) * mix(s.colors, 4, k) / 255 * lit);
        pixels[to + 3] = 255;
      }
    }
    // The holes take the average color, so edges stay the right color when the picture shrinks.
    const each = (visit: (i: number) => void): void => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) visit(((low + y) * width + left + x) * 4); };
    each(i => { if (pixels[i + 3]) { for (let k = 0; k < 3; k++) sum[k] += pixels[i + k]; sum[3]++; } });
    each(i => { if (!pixels[i + 3]) for (let k = 0; k < 3; k++) pixels[i + k] = sum[k] / sum[3]; });
    return { u: (left + EDGE) / width, v: (low + EDGE) / height, du: inner / width, dv: inner / height, half, base, height: top - base };
  });
  return { width, height, pixels, cards };
}

// Each card turns about its upright line to face the camera. Instance lines: half width, height, u, v; width and height in the picture; unused; place.
export const cardGLSL = {
  transformInstancingVS: `
attribute vec4 instance_line1;
attribute vec4 instance_line2;
attribute vec4 instance_line3;
attribute vec4 instance_line4;
uniform vec3 view_position;
mat4 getModelMatrix() {
  vec2 d = view_position.xz - instance_line4.xz;
  d *= instance_line1.x / max(length(d), 0.001);
  return mat4(vec4(d.y, 0.0, -d.x, 0.0), vec4(0.0, instance_line1.y, 0.0, 0.0), vec4(d.x, 0.0, d.y, 0.0), vec4(instance_line4.xyz, 1.0));
}
`,
  uv0VS: `
vec2 getUv0() { return instance_line1.zw + vertex_texCoord0 * instance_line2.xy; }
`,
};
export const cardWGSL = {
  transformInstancingVS: `
attribute instance_line1: vec4f;
attribute instance_line2: vec4f;
attribute instance_line3: vec4f;
attribute instance_line4: vec4f;
uniform view_position: vec3f;
fn getModelMatrix() -> mat4x4f {
  var d = uniform.view_position.xz - instance_line4.xz;
  d = d * (instance_line1.x / max(length(d), 0.001));
  return mat4x4f(vec4f(d.y, 0.0, -d.x, 0.0), vec4f(0.0, instance_line1.y, 0.0, 0.0), vec4f(d.x, 0.0, d.y, 0.0), vec4f(instance_line4.xyz, 1.0));
}
`,
  uv0VS: `
fn getUv0() -> vec2f { return instance_line1.zw + vertex_texCoord0 * instance_line2.xy; }
`,
};
