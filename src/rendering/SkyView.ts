import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, CULLFACE_NONE, Color, Entity, FILTER_LINEAR, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, StandardMaterial, Texture, type AppBase, type Vec3,
} from 'playcanvas';
import { SKY_FLOOR, skyPicture } from './skyColors';

const WIDTH = 1536, HEIGHT = 384, RADIUS = 660, AROUND = 64, RINGS = 24; // inside the camera's 700 m limit, past the last of the haze

/** The painted sky: a dome that stays around the camera. */
export class SkyView {
  private readonly dome = new Entity('sky');

  constructor(app: AppBase, toSun: Vec3) {
    const picture = new Texture(app.graphicsDevice, {
      width: WIDTH, height: HEIGHT, format: PIXELFORMAT_RGBA8, mipmaps: false, minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR,
      addressU: ADDRESS_REPEAT, addressV: ADDRESS_CLAMP_TO_EDGE, levels: [skyPicture(WIDTH, HEIGHT, [toSun.x, toSun.y, toSun.z])],
    });
    const m = new StandardMaterial();
    m.useLighting = m.useSkybox = m.useFog = m.useTonemap = false;
    m.diffuse = Color.BLACK;
    m.specular = Color.BLACK;
    m.emissive = Color.WHITE;
    m.emissiveMap = picture;
    m.cull = CULLFACE_NONE;
    m.depthWrite = false;
    m.update();
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    for (let k = 0; k <= RINGS; k++) for (let i = 0; i <= AROUND; i++) {
      const v = k / RINGS, y = SKY_FLOOR + (1 - SKY_FLOOR) * v, flat = Math.sqrt(Math.max(0, 1 - y * y)), a = i / AROUND * 2 * Math.PI;
      positions.push(Math.cos(a) * flat * RADIUS, y * RADIUS, Math.sin(a) * flat * RADIUS);
      normals.push(0, 1, 0);
      uvs.push(i / AROUND, (v * (HEIGHT - 1) + 0.5) / HEIGHT);
      if (k < RINGS && i < AROUND) { const p = k * (AROUND + 1) + i, q = p + AROUND + 1; indices.push(p, q, p + 1, p + 1, q, q + 1); }
    }
    const mesh = new Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setIndices(indices);
    mesh.update(PRIMITIVE_TRIANGLES);
    const instance = new MeshInstance(mesh, m);
    instance.cull = false;
    this.dome.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
    app.root.addChild(this.dome);
  }

  update(eye: Vec3): void { this.dome.setPosition(eye); }
}
