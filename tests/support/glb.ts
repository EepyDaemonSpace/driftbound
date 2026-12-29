import { readFileSync } from 'node:fs';

interface Accessor { count: number; componentType: number; normalized?: boolean; min?: number[]; max?: number[] }
export interface Gltf {
  nodes: { name: string; mesh?: number; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material?: number }[] }[];
  materials: { name: string; alphaMode?: string; normalTexture?: object }[];
  accessors: Accessor[];
}

/** Reads the JSON part of a GLB file. */
export function readGlb(path: string): Gltf {
  const data = readFileSync(path);
  if (data.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${path} is not a GLB`);
  return JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12))) as Gltf;
}

/** A node's box in meters, before it is moved, and its triangle count. */
export function measure(gltf: Gltf, name: string): { min: number[]; max: number[]; triangles: number } {
  const node = gltf.nodes.find(n => n.name === name);
  if (node?.mesh === undefined) throw new Error(`No mesh node ${name}`);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  for (const p of gltf.meshes[node.mesh].primitives) {
    const box = gltf.accessors[p.attributes.POSITION], unit = box.normalized ? 1 / 32767 : 1; // KHR_mesh_quantization
    for (let i = 0; i < 3; i++) { const size = unit * (node.scale?.[i] ?? 1); min[i] = Math.min(min[i], box.min![i] * size); max[i] = Math.max(max[i], box.max![i] * size); }
    triangles += gltf.accessors[p.indices].count / 3;
  }
  return { min, max, triangles };
}
