// The car model against the physics data and design/art/asset-standards.md. Game axes: Y up, facing -Z, +X right.
import { describe, expect, it } from 'vitest';
import car from '../../../src/data/vehicle_coupe.json';
import { measure, readGlb } from '../../support/glb';

describe(`car model ${car.id}`, () => {
  const id = car.id;
  const gltf = readGlb(`assets/staging/vehicles/vehicle_${id}.glb`);
  const ID = `VEH_${id}`;

  it.each([['FL', -1, -1], ['FR', 1, -1], ['RL', -1, 1], ['RR', 1, 1]])('has wheel %s at its physics position with a centered hub', (tag, x, z) => {
    const node = gltf.nodes.find(n => n.name === `${ID}_Wheel_${tag}`)!, box = measure(gltf, node.name);
    const want = [x * car.track_width_front_m / 2, car.wheel_radius_m, z * car.wheelbase_m / 2];
    node.translation!.forEach((v, i) => expect(v).toBeCloseTo(want[i], 3));
    for (const axis of [1, 2]) {
      expect(box.max[axis]).toBeCloseTo(car.wheel_radius_m, 2);
      expect(box.min[axis]).toBeCloseTo(-car.wheel_radius_m, 2);
    }
  });

  it('has a body on the ground plane, the size of the physics car, with no leftover transform but its quantized scale', () => {
    const node = gltf.nodes.find(n => n.name === `${ID}_Body`)!, { min, max } = measure(gltf, node.name);
    expect([node.rotation, node.translation]).toEqual([undefined, undefined]);
    expect(new Set(node.scale).size).toBe(1); // the same every way, or the light would be wrong
    expect(min[1]).toBeGreaterThan(0.08);
    expect(max[1]).toBeLessThan(1.4);
    expect(max[0]).toBeCloseTo(-min[0], 2);
    expect(max[0] * 2).toBeGreaterThan(1.45);
    expect(max[0] * 2).toBeLessThan(2);
    expect(max[2] - min[2]).toBeGreaterThan(3.9);
    expect(max[2] - min[2]).toBeLessThan(4.6);
  });

  it('stores positions and normals in 16 bits', () => {
    for (const m of gltf.meshes) for (const p of m.primitives) for (const name of ['POSITION', 'NORMAL']) expect(gltf.accessors[p.attributes[name]]).toMatchObject({ componentType: 5122, normalized: true });
  });

  it('lights its brake lamps through a material the game can find', () => {
    expect(gltf.materials.map(m => m.name)).toContain('brake_light');
  });

  it('stays inside the triangle and material budgets', () => {
    const triangles = gltf.nodes.reduce((sum, n) => sum + measure(gltf, n.name).triangles, 0);
    expect(triangles).toBeLessThanOrEqual(150000); // design/art/asset-standards.md
    expect(gltf.materials.length).toBeLessThanOrEqual(12);
  });

  it('has see-through glass and an interior behind it', () => {
    expect(gltf.materials.find(m => m.name === 'glass')?.alphaMode).toBe('BLEND');
    expect(gltf.materials.map(m => m.name)).toContain('interior');
  });

  it('has normal maps on the paint, tires, rims, lamps, discs, trim and interior', () => {
    const mapped = gltf.materials.filter(m => m.normalTexture).map(m => m.name);
    expect(mapped).toEqual(expect.arrayContaining(['paint', 'tire', 'rim', 'lamp', 'disc', 'trim', 'interior']));
  });
});
