import { randomFrom } from '../utils/math';
import { CELL } from './plantShapes';

/** Pixels across the square picture that all plants, posts and rails share. */
export const PICTURE = 1024;
/** Where the scenery material cuts its holes, as alpha from 0 to 1. */
export const CUT = 0.4;
type Draw = (x: CanvasRenderingContext2D) => void;

/** The shared picture's pixels. Color runs on under the holes, so their edges never turn dark in the distance. */
export function paintPlants(): Uint8Array {
  const half = PICTURE / 2, r = randomFrom(17), layers = ['#8f9a78', '#000'].map(fill => {
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!;
    c.width = c.height = PICTURE;
    x.fillStyle = fill;
    x.fillRect(0, 0, PICTURE, PICTURE);
    x.lineCap = 'round';
    return x;
  });
  const both = (draw: Draw, shade: string): void => layers.forEach((x, i) => { x.fillStyle = x.strokeStyle = i ? '#fff' : shade; draw(x); });
  const line = (x0: number, y0: number, x1: number, y1: number, width: number, shade: string): void => both(x => { x.lineWidth = width; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); }, shade);
  const rgb = (red: number, green: number, blue: number, k: number): string => `rgb(${[red, green, blue].map(c => Math.round(Math.min(255, c * k))).join()})`;

  // A spray of fir: crooked twigs off a stem that starts at the first row, some with twigs of their own, in three layers from
  // dark to light. Needles stand apart, so the sky and the shade behind show between them. The tips are this year's, and lighter.
  const mid = half / 2;
  const twig = (x: number, y: number, turn: number, long: number, layer: number, fork: number): void => {
    for (let q = 0; q < long; q += 4.4) {
      const far = q / long, size = (13 + r() * 9) * (1 - far * 0.4), k = [0.4, 0.66, 0.92][layer] * (0.72 + 0.34 * far + r() * 0.3), nx = x + Math.cos(turn) * 4.4, ny = y + Math.sin(turn) * 4.4;
      line(x, y, nx, ny, 2.4 - far, '#75634c');
      for (const side of [-1, 1]) if (r() < 0.9) { const a = turn + side * (0.55 + r() * 0.55); line(x, y, x + Math.cos(a) * size, y + Math.sin(a) * size, 1.9, rgb(196 + 34 * far, 226, 194 - 24 * far, k)); }
      if (fork > 0 && q > 18 && r() < 0.2) twig(x, y, turn + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.35), (long - q) * (0.4 + r() * 0.3), layer, fork - 1);
      turn += (r() - 0.5) * 0.12;
      x = nx; y = ny;
    }
  };
  for (let layer = 0; layer < 3; layer++) {
    for (let k = 0; k < 13; k++) for (const side of [-1, 1]) {
      const f = (k + r()) / 13, a = Math.PI / 2 - side * (1.15 - 0.45 * f + (r() - 0.5) * 0.35);
      twig(mid, 6 + f * (half - 120), a, (mid - 46) * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.26 + f * 0.75))) * (0.6 + r() * 0.42), layer, 1);
    }
    twig(mid, 2, Math.PI / 2, half - 50, layer, 0);
  }

  // Leafy twigs with pointed leaves along them, dark ones first and sunlit ones on top.
  const leaf = (x: number, y: number, turn: number, long: number, k: number): void => {
    const wide = long * (0.24 + r() * 0.08), old = r(), [red, green, blue] = old > 0.95 ? [255, 214, 120] : [214 + r() * 34, 236, 158 + r() * 34];
    const blade = (side: number): Draw => c => { c.save(); c.translate(x, y); c.rotate(turn); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(long * 0.38, side * wide * 1.9, long, 0); c.closePath(); c.fill(); c.restore(); };
    both(blade(1), rgb(red, green, blue, k));
    both(blade(-1), rgb(red, green, blue, k * 0.8)); // the half beyond the fold catches less light
    layers[0].strokeStyle = rgb(236, 240, 190, k * 1.08);
    layers[0].lineWidth = 1.3;
    layers[0].beginPath(); layers[0].moveTo(x, y); layers[0].lineTo(x + Math.cos(turn) * long * 0.9, y + Math.sin(turn) * long * 0.9); layers[0].stroke();
  };
  for (let layer = 0; layer < 3; layer++) for (let k = 0; k < 30; k++) { // short twigs all over a ragged round patch, mostly growing outward
    const place = r() * 6.3, d = Math.sqrt(r()) * (mid - 105), k0 = [0.46, 0.72, 0.98][layer] * (0.85 + r() * 0.22);
    let x = half * 1.5 + Math.cos(place) * d, y = mid + Math.sin(place) * d, a = place + (r() - 0.5) * 2.6;
    for (let q = 0; q < 4 + r() * 2; q++) {
      const nx = x + Math.cos(a) * 14, ny = y + Math.sin(a) * 14;
      line(x, y, nx, ny, 2.2, '#6f6a48');
      [x, y] = [nx, ny];
      a += (r() - 0.5) * 0.5;
      for (const side of [-1, 1]) if (r() < 0.85) leaf(x, y, a + side * (0.5 + r() * 0.8), 26 + r() * 15, k0 * (0.9 + r() * 0.2));
    }
    leaf(x, y, a, 34, k0);
  }

  const solid = (cell: readonly number[], fill: string, draw: (x: CanvasRenderingContext2D) => void): void => {
    const x0 = cell[0] * PICTURE, y0 = cell[1] * PICTURE, [c, m] = layers;
    m.fillStyle = '#fff';
    m.fillRect(x0, y0, half, half);
    c.save();
    c.beginPath(); c.rect(x0, y0, half, half); c.clip();
    c.translate(x0, y0);
    c.fillStyle = fill;
    c.fillRect(0, 0, half, half);
    draw(c);
    c.restore();
  };
  // Bark: long plates with a lit edge, parted by dark cracks that wander and join, then lichen. It wraps round sideways.
  solid(CELL.bark, '#6b655d', c => {
    for (let k = 0; k < 420; k++) {
      const wide = 10 + r() * 20, tall = 50 + r() * 110, x = r() * half, y = r() * (half + 60) - 60, g = 150 + r() * 95;
      for (const wrap of [0, -half]) {
        const plate = (dx: number, w: number, shade: string): void => { c.fillStyle = shade; c.beginPath(); c.moveTo(x + wrap + dx + w / 2, y); c.quadraticCurveTo(x + wrap + dx + w * 1.15, y + tall / 2, x + wrap + dx + w / 2, y + tall); c.quadraticCurveTo(x + wrap + dx - w * 0.15, y + tall / 2, x + wrap + dx + w / 2, y); c.fill(); };
        plate(-2, wide + 5, '#4a443d');
        plate(0, wide, rgb(1, 0.97, 0.93, g));
        plate(1, wide * 0.4, rgb(1, 0.98, 0.95, Math.min(255, g * 1.14)));
      }
    }
    for (let k = 0; k < 2600; k++) { c.fillStyle = `rgba(${r() < 0.6 ? '40,34,28' : '255,250,240'},${0.1 + r() * 0.16})`; c.fillRect(r() * half, r() * half, 1 + r() * 2, 5 + r() * 22); }
    for (let k = 0; k < 90; k++) { c.fillStyle = `rgba(176,196,150,${0.12 + r() * 0.2})`; c.beginPath(); c.arc(r() * half, r() * half, 2 + r() * 9, 0, 6.3); c.fill(); }
  });
  // Stone: broad stains, then speckle, hairline cracks and moss. Posts and rails use it too, so it stays pale.
  solid(CELL.stone, '#d6d4d0', c => {
    for (let k = 0; k < 150; k++) { const g = r() < 0.5 ? 120 : 250; c.fillStyle = `rgba(${g},${g},${g},0.07)`; c.beginPath(); c.arc(r() * half, r() * half, 14 + r() * 60, 0, 6.3); c.fill(); }
    for (let k = 0; k < 9000; k++) { const g = 90 + r() * 165; c.fillStyle = `rgba(${g},${g},${g},0.32)`; c.fillRect(r() * half, r() * half, 1 + r() * 3, 1 + r() * 3); }
    for (let k = 0; k < 9; k++) { let x = r() * half, y = r() * half, a = r() * 6.3; c.strokeStyle = 'rgba(80,76,70,0.4)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, y); for (let q = 0; q < 14; q++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 14; y += Math.sin(a) * 14; c.lineTo(x, y); } c.stroke(); }
  });
  const [color, mask] = layers.map(x => x.getImageData(0, 0, PICTURE, PICTURE).data), out = new Uint8Array(color);
  for (let i = 3; i < out.length; i += 4) out[i] = mask[i - 1];
  return out;
}

/**
 * The picture at every smaller size, the full one first. Plain averaging washes thin leaves out, so far crowns would turn bare:
 * each size has its alpha raised until as much of it is solid as in the full picture.
 */
export function shrink(picture: Uint8Array, width: number, height: number): Uint8Array[] {
  const solid = (p: Uint8Array, k: number): number => { let n = 0; for (let i = 3; i < p.length; i += 4) if (p[i] * k >= CUT * 255) n++; return n / (p.length / 4); };
  const want = solid(picture, 1), levels = [picture];
  for (let from = picture, w = width, h = height; w > 1 || h > 1;) {
    const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), next = new Uint8Array(nw * nh * 4), sx = w / nw, sy = h / nh;
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) {
      let sum = 0;
      for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) sum += from[((y * sy + j) * w + x * sx + i) * 4 + c];
      next[(y * nw + x) * 4 + c] = Math.round(sum / sx / sy);
    }
    let low = 1, high = 8;
    for (let k = 0; k < 12; k++) { const mid = (low + high) / 2; if (solid(next, mid) < want) low = mid; else high = mid; }
    const shown = next.slice();
    for (let i = 3; i < shown.length; i += 4) shown[i] = Math.min(255, next[i] * high);
    levels.push(shown);
    from = next; w = nw; h = nh;
  }
  return levels;
}
