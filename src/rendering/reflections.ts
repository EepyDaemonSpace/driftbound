import { EnvLighting, PIXELFORMAT_RGBA8, Texture, type AppBase, type Vec3 } from 'playcanvas';
import { randomFrom } from '../utils/math';
import { skyPainter } from './skyColors';
import { bumps } from './surfaceMaps';

const SIZE = 128;
/** Dark tarmac around the car (sRGB bytes). */
const GROUND = [66, 65, 63];
/** Far trees around the horizon, and how much of the sky's blue and darkness is left: real shade is lit by bright cloud too. */
const TREES = [62, 78, 66], TREES_UP = 0.05, BLUE = 0.6, DARK = 0.76;
/** The six sides of the cube: the direction through u, v on each. */
const FACES: ((u: number, v: number) => [number, number, number])[] = [
  (u, v) => [1, -v, -u], (u, v) => [-1, -v, u], (u, v) => [u, 1, v], (u, v) => [u, -1, -v], (u, v) => [u, -v, 1], (u, v) => [-u, -v, -1],
];

/** The painted sky over dark ground, for materials to reflect. The sun is left out: its own light makes that highlight. */
export function createReflections(app: AppBase, toSun: Vec3): Texture {
  const paint = skyPainter([toSun.x, toSun.y, toSun.z]), out = [0, 0, 0], crowns = bumps(SIZE, 2, randomFrom(3));
  const levels = [FACES.map(face => {
    const pixels = new Uint8Array(SIZE * SIZE * 4);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const [x, y, z] = face((i % SIZE + 0.5) / SIZE * 2 - 1, (Math.floor(i / SIZE) + 0.5) / SIZE * 2 - 1), size = Math.hypot(x, y, z);
      paint(x / size, y / size, z / size, out, false);
      const gray = (out[0] + out[1] + out[2]) / 3, trees = y / size < TREES_UP * (0.5 + crowns[Math.floor((Math.atan2(z, x) / Math.PI + 1) / 2 * (SIZE * SIZE - 1))]);
      for (let c = 0; c < 3; c++) pixels[i * 4 + c] = y < 0 ? GROUND[c] : trees ? TREES[c] : Math.min(255, (1 - (1 - gray - (out[c] - gray) * BLUE) * DARK) * 255);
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
