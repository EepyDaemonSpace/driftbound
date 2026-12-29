import {
  ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, CULLFACE_NONE, Color, Entity, Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, StandardMaterial, Texture, type AppBase,
} from 'playcanvas';
import settings from '../data/app_settings.json';
import text from '../data/ui_strings.json';
import type { CourseDefinition, SurfaceQuery } from '../physics/SurfaceQuery';
import { DEG } from '../utils/math';
import type { RoadSign } from '../physics/Roadside';
import { BUILDINGS, SIGN_BOARD, gate, retainingWall, signFrames, type Building, type BuildingKind } from './buildingShapes';
import { SHEET, paintSheet } from './trimSheet';

/** The garage, the landmarks, the drift zone's gates, the route signs and the retaining walls. A building's solid shape is `blocks` in the course data. */
export class BuildingView {
  constructor(private readonly app: AppBase, course: CourseDefinition, surfaces: SurfaceQuery, private readonly sky: Texture) {
    const material = this.material();
    const draw = (name: string, { mesh: p }: Building, x: number, y: number, z: number): Entity => {
      const e = new Entity(name), mesh = new Mesh(app.graphicsDevice);
      mesh.setPositions(p.positions);
      mesh.setNormals(p.normals);
      mesh.setUvs(0, p.uvs);
      mesh.setColors32(p.colors);
      mesh.setIndices(p.indices);
      mesh.update(PRIMITIVE_TRIANGLES);
      e.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)] });
      e.setLocalPosition(x, y, z);
      app.root.addChild(e);
      return e;
    };
    for (const b of course.buildings ?? []) {
      const e = draw(b.kind, BUILDINGS[b.kind as BuildingKind](), b.x, surfaces.footing(b).high, b.z);
      if (b.turned) e.setLocalEulerAngles(0, 180, 0);
      if (b.kind === 'gas_station') e.addChild(this.sign(text.station_sign, -4.62, 5, 4.15, 4.95));
      if (b.kind === 'garage') {
        const lamp = new Entity('garage light'), l = settings.garage_light;
        lamp.addComponent('light', { type: 'omni', color: new Color(1, 0.93, 0.8), intensity: l.intensity, range: l.range_m, castShadows: false });
        lamp.setLocalPosition(0, l.height_m, -2);
        e.addChild(lamp);
        e.addChild(this.sign(text.garage_sign, -8.64, 6.1, 5.09, 6.61));
      }
    }
    for (const [i, zone] of surfaces.routes.entries()) if (zone.length > 0) for (const [g, word] of [[zone.start, text.zone.start], [zone.finish, text.zone.finish]] as const) {
      const e = draw('gate', gate(zone.halfWidth), g.x, surfaces.height(g.x, g.z), g.z);
      e.setLocalEulerAngles(0, g.heading / DEG + 180, 0); // the board faces the cars that come
      e.addChild(this.sign(`${course.challenges![i].name.toUpperCase()}  ·  ${word}`, -0.13, 6, 5.25, 6.75));
    }
    if (surfaces.signs.length > 0) draw('route sign frames', signFrames(surfaces.signs), 0, 0, 0).addChild(this.boards(surfaces.signs));
    for (const w of surfaces.walls) draw('retaining wall', retainingWall(w), 0, 0, 0);
  }

  /** The faces of all route signs, as one mesh with one picture. */
  private boards(signs: readonly RoadSign[]): Entity {
    const wide = 384, tall = 192, columns = 4, lines = Math.ceil(signs.length / columns), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, { half, low, high } = SIGN_BOARD;
    canvas.width = wide * columns;
    canvas.height = tall * lines;
    ctx.textBaseline = 'middle';
    ctx.lineCap = ctx.lineJoin = 'round';
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
    signs.forEach((s, i) => {
      const x = i % columns * wide, y = Math.floor(i / columns) * tall, row = (tall - 24) / s.rows.length;
      ctx.fillStyle = '#1b4a8f';
      ctx.fillRect(x, y, wide, tall);
      ctx.strokeStyle = ctx.fillStyle = '#f6f6f2';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 7, y + 7, wide - 14, tall - 14);
      ctx.font = '700 38px "Segoe UI", system-ui, sans-serif';
      s.rows.forEach(({ name, arrow }, k) => {
        const mid = y + 12 + row * (k + 0.5), right = arrow === 'right';
        ctx.textAlign = right ? 'right' : 'left';
        ctx.fillText(name, right ? x + wide - 86 : x + 86, mid, wide - 108);
        ctx.save();
        ctx.translate(right ? x + wide - 48 : x + 48, mid);
        ctx.rotate(arrow === 'ahead' ? 0 : right ? Math.PI / 2 : -Math.PI / 2);
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(0, 22); ctx.lineTo(0, -20); ctx.moveTo(-15, -5); ctx.lineTo(0, -21); ctx.lineTo(15, -5);
        ctx.stroke();
        ctx.restore();
      });
      const c = Math.cos(s.heading), d = Math.sin(s.heading), first = i * 4, u0 = x / canvas.width, u1 = (x + wide) / canvas.width, v0 = y / canvas.height, v1 = (y + tall) / canvas.height;
      for (const [across, up, u, v] of [[-half, low, u0, v1], [half, low, u1, v1], [half, high, u1, v0], [-half, high, u0, v0]]) {
        positions.push(s.x + c * across + d * 0.03, s.y + up, s.z - d * across + c * 0.03);
        normals.push(d, 0, c);
        uvs.push(u, v);
      }
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    });
    const e = new Entity('route signs'), m = new StandardMaterial(), t = new Texture(this.app.graphicsDevice, { width: canvas.width, height: canvas.height, mipmaps: true }), mesh = new Mesh(this.app.graphicsDevice);
    t.setSource(canvas);
    t.anisotropy = 8;
    m.diffuseMap = t;
    m.emissiveMap = t;
    m.emissive = new Color(0.45, 0.45, 0.45); // still readable in the shade
    m.update();
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setIndices(indices);
    mesh.update(PRIMITIVE_TRIANGLES);
    e.addComponent('render', { meshInstances: [new MeshInstance(mesh, m)], castShadows: false });
    return e;
  }

  /** The one material of every building, from the trim sheet. */
  private material(): StandardMaterial {
    const m = new StandardMaterial(), { color, normal, surface } = paintSheet(), data = this.texture(surface);
    m.useMetalness = true;
    m.envAtlas = this.sky;
    m.diffuseVertexColor = true;
    m.cull = CULLFACE_NONE;
    m.twoSidedLighting = true;
    m.diffuseMap = this.texture(color);
    m.normalMap = this.texture(normal);
    m.glossMap = data;
    m.glossMapChannel = 'g';
    m.gloss = 1;
    m.metalnessMap = data;
    m.metalnessMapChannel = 'b';
    m.metalness = 1;
    m.emissiveMap = data;
    m.emissiveMapChannel = 'rrr';
    m.emissive = Color.WHITE;
    m.emissiveVertexColor = true;
    m.update();
    return m;
  }

  private texture(pixels: Uint8Array): Texture {
    const t = new Texture(this.app.graphicsDevice, { ...SHEET, format: PIXELFORMAT_RGBA8, mipmaps: true, addressU: ADDRESS_REPEAT, addressV: ADDRESS_CLAMP_TO_EDGE, levels: [pixels] });
    t.anisotropy = 8;
    return t;
  }

  /** A lit name board facing -z, `x` meters to each side. */
  private sign(name: string, z: number, x: number, y0: number, y1: number): Entity {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, e = new Entity('sign'), m = new StandardMaterial(), t = new Texture(this.app.graphicsDevice, { width: 1024, height: 128, mipmaps: true });
    canvas.width = 1024;
    canvas.height = 128;
    ctx.fillStyle = '#1f2830';
    ctx.fillRect(0, 0, 1024, 128);
    ctx.fillStyle = '#d9542f';
    ctx.fillRect(0, 112, 1024, 16);
    ctx.fillStyle = '#f4f0e4';
    ctx.font = 'italic 800 84px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 512, 58, 980);
    t.setSource(canvas);
    t.anisotropy = 8;
    m.diffuseMap = t;
    m.emissiveMap = t;
    m.emissive = new Color(0.35, 0.35, 0.35);
    m.update();
    const mesh = new Mesh(this.app.graphicsDevice);
    mesh.setPositions([x, y0, z, -x, y0, z, -x, y1, z, x, y1, z]);
    mesh.setNormals([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1]);
    mesh.setUvs(0, [0, 1, 1, 1, 1, 0, 0, 0]);
    mesh.setIndices([0, 1, 2, 0, 2, 3]);
    mesh.update(PRIMITIVE_TRIANGLES);
    e.addComponent('render', { meshInstances: [new MeshInstance(mesh, m)], castShadows: false });
    return e;
  }
}
