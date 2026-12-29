import { EnvLighting, PIXELFORMAT_RGBA8, Texture, type AppBase, type Vec3 } from 'playcanvas';
import { skyPainter } from './skyColors';

const SIZE = 64;
/** Dark tarmac around the car (sRGB bytes). */
const GROUND = [52, 51, 50];
/** The six sides of the cube: the direction through u, v on each. */
const FACES: ((u: number, v: number) => [number, number, number])[] = [
  (u, v) => [1, -v, -u], (u, v) => [-1, -v, u], (u, v) => [u, 1, v], (u, v) => [u, -1, -v], (u, v) => [u, -v, 1], (u, v) => [-u, -v, -1],
];

/** The painted sky over dark ground, for materials to reflect. The sun is left out: its own light makes that highlight. */
export function createReflections(app: AppBase, toSun: Vec3): Texture {
  const paint = skyPainter([toSun.x, toSun.y, toSun.z]), out = [0, 0, 0];
  const levels = [FACES.map(face => {
    const pixels = new Uint8Array(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const [x, y, z] = face((i % SIZE + 0.5) / SIZE * 2 - 1, (Math.floor(i / SIZE) + 0.5) / SIZE * 2 - 1), size = Math.hypot(x, y, z);
      paint(x / size, y / size, z / size, out, false);
      for (let c = 0; c < 3; c++) pixels[i * 4 + c] = y < 0 ? GROUND[c] : Math.min(255, out[c] * 255);
      pixels[i * 4 + 3] = 255;
    }
    return pixels;
  })];
  const sky = new Texture(app.graphicsDevice, {
    name: 'sky-reflection', cubemap: true, width: SIZE, height: SIZE, format: PIXELFORMAT_RGBA8, mipmaps: false,
    levels,
  });
  const lighting = EnvLighting.generateLightingSource(sky);
  const atlas = EnvLighting.generateAtlas(lighting);
  sky.destroy();
  lighting.destroy();
  return atlas;
}
