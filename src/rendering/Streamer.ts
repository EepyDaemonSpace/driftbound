import settings from '../data/app_settings.json';

const c = settings.stream;
interface Box { center: { x: number; z: number }; halfExtents: { x: number; z: number } }
/** A piece of the world on the graphics card: needed within `reach` meters. `load` and `drop` make and free it. */
export interface Piece { box: Box; reach: number; load(): void; drop(): void }

/** Meters from a point to a box, seen from above. */
export const gapTo = (x: number, z: number, { center: m, halfExtents: h }: Box): number => Math.hypot(Math.max(0, Math.abs(x - m.x) - h.x), Math.max(0, Math.abs(z - m.z) - h.z));

/**
 * Loads the map in pieces (GDD 4.6). A piece inside its reach is loaded at once, so nothing in sight is ever missing. The ones
 * a margin further out are made ready a few each frame, those ahead of the car first, and freed again well outside, so
 * that driving to and fro over an edge does not load the same piece over and over.
 */
export class Streamer {
  private readonly pieces: { piece: Piece; loaded: boolean }[] = [];
  private queue: { piece: Piece; loaded: boolean }[] = [];
  private x = Infinity;
  private z = Infinity;

  /** `now` tells the time in milliseconds. */
  constructor(private readonly now: () => number = () => performance.now()) {}

  add(piece: Piece): void { this.pieces.push({ piece, loaded: false }); this.x = Infinity; }

  /** Pieces loaded, and all there are. */
  get counts(): { loaded: number; all: number } { return { loaded: this.pieces.filter(p => p.loaded).length, all: this.pieces.length }; }

  /** Loads everything at once; the next `update` frees what is too far away. */
  loadAll(): void { for (const p of this.pieces) this.load(p); this.x = Infinity; }

  /** Call once a frame. `dx`, `dz` is the unit direction of travel. */
  update(x: number, z: number, dx: number, dz: number): void {
    if (Math.hypot(x - this.x, z - this.z) >= c.move_m) {
      this.x = x; this.z = z;
      const next: { p: Streamer['pieces'][number]; order: number }[] = [];
      for (const p of this.pieces) {
        const { box, reach } = p.piece, gap = gapTo(x, z, box);
        if (p.loaded) { if (gap > reach + c.margin_m + c.drop_extra_m) { p.piece.drop(); p.loaded = false; } continue; }
        if (gap <= reach + c.move_m) this.load(p);
        else if (gap <= reach + c.margin_m) next.push({ p, order: (gap - reach) * ((box.center.x - x) * dx + (box.center.z - z) * dz > 0 ? c.ahead_share : 1) });
      }
      this.queue = next.sort((a, b) => b.order - a.order).map(n => n.p);
    }
    for (const end = this.now() + c.budget_ms; this.queue.length > 0 && this.now() < end;) this.load(this.queue.pop()!);
  }

  private load(p: Streamer['pieces'][number]): void { if (!p.loaded) { p.piece.load(); p.loaded = true; } }
}
