import type { Biome, LightId, World } from '../core/types';
import type { Rng } from '../core/rng';

/** What the traveller has added to the chart so far. */
export interface ChartNotes {
  seed: string;
  names: Record<LightId, string>;
  lit: Set<LightId>;
  /** Finds: taken ones, and ones a beam has shown. */
  finds: { x: number; z: number; found: boolean }[];
  fires: { x: number; z: number }[];
  /** Places walked into. */
  places: { irish: string; x: number; z: number }[];
  /** Lobster pots, once she has been out in the currach. */
  pots: { x: number; z: number; found: boolean }[];
  /** Islanders she has met, and where what they asked for is. */
  people: { name: string; x: number; z: number }[];
  errands: { x: number; z: number }[];
  /** Where Bosun dug something up. */
  dug: { x: number; z: number }[];
  boat: { x: number; z: number; yaw: number } | null;
  you: { x: number; z: number; yaw: number } | null;
}

const SIZE = 1500;
const MARGIN = 96;
const N = 328;
const HALF = 700;
const INK = '#33261a';
const WASH: Partial<Record<Biome, string>> = {
  beach: '214 184 126', meadow: '139 153 92', moor: '148 104 134', rock: '128 116 104', cliff: '124 110 100', summit: '120 112 110',
};
const FACE = "'Fell', Georgia, serif";

const at = (metres: number) => MARGIN + ((metres + HALF) / (HALF * 2)) * (SIZE - MARGIN * 2);
const metres = (cell: number) => -HALF + (cell / (N - 1)) * HALF * 2;

/** An ink chart of this island, surveyed from the same ground the player walks on. */
export class Chart {
  private base: HTMLCanvasElement | null = null;

  constructor(private world: World, private rng: Rng) {}

  /** The chart as it stands now. */
  draw(notes: ChartNotes): HTMLCanvasElement {
    this.base ??= this.survey(notes.seed);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const g = canvas.getContext('2d')!;
    g.drawImage(this.base, 0, 0);
    this.additions(g, notes);
    return canvas;
  }

  /* ---------------------------------------------------------------- the ground */

  private survey(seed: string): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const g = canvas.getContext('2d')!;
    const height = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) height[j * N + i] = this.world.heightAt(metres(i), metres(j));
    const shore = this.distanceToShore(height);

    this.paper(g);
    this.washes(g, height, shore);

    // Water lining: the coast repeated outwards, fainter each time.
    [5, 12, 21, 33, 48].forEach((d, i) => this.contour(g, shore, d, 1.5 - i * 0.18, 0.5 - i * 0.085));
    for (let level = 12; level < 220; level += 12) {
      this.contour(g, height, level, level % 48 === 0 ? 1.5 : 0.8, level % 48 === 0 ? 0.42 : 0.24);
    }
    this.contour(g, height, 0, 3.4, 0.95);
    this.crags(g, height);
    this.trails(g);
    this.pitch(g);
    this.frame(g);
    this.compass(g, SIZE - MARGIN - 128, SIZE - MARGIN - 150, 78);
    this.cartouche(g, seed);
    return canvas;
  }

  private paper(g: CanvasRenderingContext2D): void {
    g.fillStyle = '#ecdfc0';
    g.fillRect(0, 0, SIZE, SIZE);
    // Foxing and wear.
    for (let i = 0; i < 90; i++) {
      const x = this.rng() * SIZE;
      const y = this.rng() * SIZE;
      const r = 20 + this.rng() ** 3 * 260;
      const spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, `rgb(150 104 50 / ${0.03 + this.rng() * 0.05})`);
      spot.addColorStop(1, 'rgb(150 104 50 / 0)');
      g.fillStyle = spot;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const edge = g.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.42, SIZE / 2, SIZE / 2, SIZE * 0.74);
    edge.addColorStop(0, 'rgb(110 70 28 / 0)');
    edge.addColorStop(1, 'rgb(110 70 28 / 0.38)');
    g.fillStyle = edge;
    g.fillRect(0, 0, SIZE, SIZE);
    // It has been folded in four for a long time.
    for (const horizontal of [true, false]) {
      const fold = horizontal ? g.createLinearGradient(0, SIZE / 2 - 9, 0, SIZE / 2 + 9) : g.createLinearGradient(SIZE / 2 - 9, 0, SIZE / 2 + 9, 0);
      fold.addColorStop(0, 'rgb(90 60 25 / 0)');
      fold.addColorStop(0.48, 'rgb(90 60 25 / 0.17)');
      fold.addColorStop(0.52, 'rgb(255 250 230 / 0.35)');
      fold.addColorStop(1, 'rgb(255 250 230 / 0)');
      g.fillStyle = fold;
      if (horizontal) g.fillRect(0, SIZE / 2 - 9, SIZE, 18);
      else g.fillRect(SIZE / 2 - 9, 0, 18, SIZE);
    }
  }

  /** Thin colour, laid on with a wet brush, and shade on the slopes that face away from the north-west. */
  private washes(g: CanvasRenderingContext2D, height: Float32Array, shore: Float32Array): void {
    const small = document.createElement('canvas');
    small.width = small.height = N;
    const s = small.getContext('2d')!;
    const image = s.createImageData(N, N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        const o = k * 4;
        if (height[k] < 0) {
          image.data.set([92, 132, 138, Math.max(0, 1 - shore[k] / 70) * 74], o);
          continue;
        }
        const [r, gg, b] = (WASH[this.world.biomeAt(metres(i), metres(j))] ?? '150 140 110').split(' ').map(Number);
        const dx = height[j * N + Math.min(N - 1, i + 1)] - height[j * N + Math.max(0, i - 1)];
        const dz = height[Math.min(N - 1, j + 1) * N + i] - height[Math.max(0, j - 1) * N + i];
        const shade = Math.max(-0.35, Math.min(1, (-dx - dz) * 0.075));
        const dark = 1 - Math.max(0, shade) * 0.55;
        image.data.set([r * dark, gg * dark, b * dark, 78 + shade * 95], o);
      }
    }
    s.putImageData(image, 0, 0);
    g.save();
    g.imageSmoothingQuality = 'high';
    g.globalCompositeOperation = 'multiply';
    const from = at(-HALF);
    g.drawImage(small, from, from, SIZE - MARGIN * 2, SIZE - MARGIN * 2);
    g.restore();
  }

  /** Metres from every sea square to land, near enough. */
  private distanceToShore(height: Float32Array): Float32Array {
    const cell = (HALF * 2) / (N - 1);
    const d = Float32Array.from(height, (h) => (h >= 0 ? 0 : 1e6));
    const relax = (k: number, other: number, step: number) => {
      if (d[other] + step < d[k]) d[k] = d[other] + step;
    };
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const k = j * N + i;
        relax(k, k - 1, cell);
        relax(k, k - N, cell);
        relax(k, k - N - 1, cell * Math.SQRT2);
        relax(k, k - N + 1, cell * Math.SQRT2);
      }
    }
    for (let j = N - 2; j > 0; j--) {
      for (let i = N - 2; i > 0; i--) {
        const k = j * N + i;
        relax(k, k + 1, cell);
        relax(k, k + N, cell);
        relax(k, k + N + 1, cell * Math.SQRT2);
        relax(k, k + N - 1, cell * Math.SQRT2);
      }
    }
    return d;
  }

  /** Every line where `field` crosses `level`, square by square. */
  private contour(g: CanvasRenderingContext2D, field: Float32Array, level: number, width: number, alpha: number): void {
    const scale = (SIZE - MARGIN * 2) / (N - 1);
    g.beginPath();
    for (let j = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const k = j * N + i;
        const a = field[k] - level;
        const b = field[k + 1] - level;
        const c = field[k + N + 1] - level;
        const d = field[k + N] - level;
        const hits: number[] = [];
        if (a > 0 !== b > 0) hits.push(i + a / (a - b), j);
        if (b > 0 !== c > 0) hits.push(i + 1, j + b / (b - c));
        if (d > 0 !== c > 0) hits.push(i + d / (d - c), j + 1);
        if (a > 0 !== d > 0) hits.push(i, j + a / (a - d));
        for (let h = 0; h + 3 < hits.length; h += 4) {
          g.moveTo(MARGIN + hits[h] * scale, MARGIN + hits[h + 1] * scale);
          g.lineTo(MARGIN + hits[h + 2] * scale, MARGIN + hits[h + 3] * scale);
        }
      }
    }
    g.lineWidth = width;
    g.lineCap = 'round';
    g.strokeStyle = `rgb(51 38 26 / ${alpha})`;
    g.stroke();
  }

  /** Short strokes down the steepest ground, the way old charts drew cliffs. */
  private crags(g: CanvasRenderingContext2D, height: Float32Array): void {
    const cell = (HALF * 2) / (N - 1);
    g.beginPath();
    for (let j = 1; j < N - 1; j += 2) {
      for (let i = 1; i < N - 1; i += 2) {
        const k = j * N + i;
        if (height[k] < 1) continue;
        const dx = (height[k + 1] - height[k - 1]) / (2 * cell);
        const dz = (height[k + N] - height[k - N]) / (2 * cell);
        const slope = Math.hypot(dx, dz);
        if (slope < 0.85) continue;
        const x = at(metres(i + this.rng() - 0.5));
        const y = at(metres(j + this.rng() - 0.5));
        const long = Math.min(13, slope * 6);
        g.moveTo(x, y);
        g.lineTo(x - (dx / slope) * long, y - (dz / slope) * long);
      }
    }
    g.lineWidth = 1.1;
    g.strokeStyle = 'rgb(51 38 26 / 0.5)';
    g.stroke();
  }

  private trails(g: CanvasRenderingContext2D): void {
    g.save();
    g.lineWidth = 2.6;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = 'rgb(120 44 22 / 0.8)';
    g.setLineDash([1, 8]);
    for (const { points } of this.world.sites.paths) {
      g.beginPath();
      points.forEach((p, i) => (i ? g.lineTo(at(p.x), at(p.z)) : g.moveTo(at(p.x), at(p.z))));
      g.stroke();
    }
    g.restore();
  }

  /** Floats, struck through once lifted, and the currach where it lies. */
  private afloat(g: CanvasRenderingContext2D, notes: ChartNotes): void {
    g.save();
    g.lineWidth = 2.2;
    g.strokeStyle = INK;
    for (const p of notes.pots) {
      const x = at(p.x);
      const y = at(p.z);
      g.globalAlpha = p.found ? 0.45 : 1;
      g.fillStyle = p.found ? 'rgb(0 0 0 / 0)' : '#c4532a';
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.moveTo(x, y - 7);
      g.lineTo(x, y - 26);
      g.lineTo(x + 13, y - 21);
      g.lineTo(x, y - 16);
      g.fill();
      g.stroke();
    }
    g.globalAlpha = 1;
    if (notes.boat) {
      g.translate(at(notes.boat.x), at(notes.boat.z));
      g.rotate(-notes.boat.yaw);
      g.fillStyle = '#efe0bd';
      g.beginPath();
      g.moveTo(-6, -13);
      g.quadraticCurveTo(-9, 4, 0, 17);
      g.quadraticCurveTo(9, 4, 6, -13);
      g.closePath();
      g.moveTo(-7, 0);
      g.lineTo(7, 0);
      g.fill();
      g.stroke();
    }
    g.restore();
  }

  /** The playing field, to scale. */
  private pitch(g: CanvasRenderingContext2D): void {
    const field = this.world.sites.pitch;
    if (!field) return;
    const w = at(field.width) - at(0);
    const l = at(field.length) - at(0);
    g.save();
    g.translate(at(field.position.x), at(field.position.z));
    g.rotate(-field.yaw);
    g.fillStyle = 'rgb(108 138 62 / 0.4)';
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.fillRect(-w / 2, -l / 2, w, l);
    g.strokeRect(-w / 2, -l / 2, w, l);
    g.beginPath();
    g.moveTo(-w / 2, 0);
    g.lineTo(w / 2, 0);
    for (const end of [-l / 2, l / 2]) {
      g.moveTo(-6, end - 7);
      g.lineTo(-6, end + 7);
      g.moveTo(6, end - 7);
      g.lineTo(6, end + 7);
      g.moveTo(-6, end);
      g.lineTo(6, end);
    }
    g.stroke();
    g.restore();
  }

  /* ---------------------------------------------------------------- the furniture */

  private frame(g: CanvasRenderingContext2D): void {
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.strokeRect(44, 44, SIZE - 88, SIZE - 88);
    g.lineWidth = 1.5;
    g.strokeRect(56, 56, SIZE - 112, SIZE - 112);
    g.strokeRect(70, 70, SIZE - 140, SIZE - 140);
    // Degrees along the edge, black and white by turns.
    g.fillStyle = INK;
    const parts = 24;
    const step = (SIZE - 140) / parts;
    for (let i = 0; i < parts; i += 2) {
      const p = 70 + i * step;
      g.fillRect(p, 57, step, 12);
      g.fillRect(p + step, SIZE - 69, step, 12);
      g.fillRect(57, p, 12, step);
      g.fillRect(SIZE - 69, p + step, 12, step);
    }
  }

  private compass(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    g.save();
    g.translate(x, y);
    g.strokeStyle = g.fillStyle = INK;
    g.lineWidth = 1.4;
    for (const k of [0.62, 0.68]) {
      g.beginPath();
      g.arc(0, 0, r * k, 0, Math.PI * 2);
      g.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const long = i % 2 ? r * 0.58 : r;
      const a = (i / 8) * Math.PI * 2;
      for (const side of [-1, 1]) {
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(Math.sin(a) * long, -Math.cos(a) * long);
        g.lineTo(Math.sin(a + (side * Math.PI) / 8) * r * 0.24, -Math.cos(a + (side * Math.PI) / 8) * r * 0.24);
        g.closePath();
        g.fillStyle = side > 0 ? INK : '#ecdfc0';
        g.fill();
        g.stroke();
      }
    }
    g.fillStyle = INK;
    g.font = `36px ${FACE}`;
    g.textAlign = 'center';
    g.fillText('N', 0, -r - 10);
    g.restore();
  }

  private cartouche(g: CanvasRenderingContext2D, seed: string): void {
    g.save();
    g.fillStyle = INK;
    g.textBaseline = 'alphabetic';
    g.font = `84px ${FACE}`;
    g.fillText('Inishfan', 104, 168);
    g.font = `italic 31px ${FACE}`;
    g.fillText(`Chart ${seed}`, 108, 212);
    g.fillText('Surveyed on foot, with a dog', 108, 250);
    // Two hundred metres.
    const long = at(200) - at(0);
    const y = SIZE - 118;
    g.lineWidth = 2;
    g.strokeStyle = INK;
    g.strokeRect(110, y, long, 9);
    g.fillRect(110, y, long / 4, 9);
    g.fillRect(110 + long / 2, y, long / 4, 9);
    g.font = `italic 25px ${FACE}`;
    g.fillText('200 metres', 110, y - 12);
    g.restore();
  }

  /* ---------------------------------------------------------------- what the traveller adds */

  private additions(g: CanvasRenderingContext2D, notes: ChartNotes): void {
    g.save();
    g.textAlign = 'center';
    this.afloat(g, notes);
    for (const f of notes.fires) this.fire(g, at(f.x), at(f.z));
    for (const f of notes.finds) this.find(g, at(f.x), at(f.z), f.found);
    for (const { id, position } of this.world.sites.lighthouses) {
      this.tower(g, at(position.x), at(position.z), notes.lit.has(id), notes.names[id]);
    }
    for (const d of notes.dug) this.hole(g, at(d.x), at(d.z));
    for (const e of notes.errands) this.errand(g, at(e.x), at(e.z));
    for (const p of notes.people) this.figure(g, at(p.x), at(p.z));
    this.placeNames(g, notes);
    if (notes.you) this.you(g, at(notes.you.x), at(notes.you.z), notes.you.yaw);
    g.restore();
  }

  private tower(g: CanvasRenderingContext2D, x: number, y: number, lit: boolean, name: string): void {
    g.save();
    g.translate(x, y);
    if (lit) {
      const glow = g.createRadialGradient(0, -34, 0, 0, -34, 92);
      glow.addColorStop(0, 'rgb(255 196 84 / 0.95)');
      glow.addColorStop(0.35, 'rgb(250 176 66 / 0.42)');
      glow.addColorStop(1, 'rgb(250 176 66 / 0)');
      g.fillStyle = glow;
      g.fillRect(-92, -126, 184, 184);
      g.strokeStyle = '#9c4a12';
      g.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.beginPath();
        g.moveTo(Math.sin(a) * 17, -34 - Math.cos(a) * 17);
        g.lineTo(Math.sin(a) * (i % 2 ? 25 : 32), -34 - Math.cos(a) * (i % 2 ? 25 : 32));
        g.stroke();
      }
    }
    g.fillStyle = lit ? '#fff4d4' : '#e2d3ae';
    g.strokeStyle = INK;
    g.lineWidth = 2.6;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-11, 0);
    g.lineTo(-7, -27);
    g.lineTo(7, -27);
    g.lineTo(11, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = lit ? '#f7a928' : INK;
    g.fillRect(-6, -39, 12, 12);
    g.strokeRect(-6, -39, 12, 12);
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(-9, -39);
    g.lineTo(0, -49);
    g.lineTo(9, -39);
    g.fill();
    if (lit) {
      // Keep the name inside the frame.
      g.font = `italic 35px ${FACE}`;
      const half = g.measureText(name).width / 2;
      const shift = Math.max(MARGIN + half - x, Math.min(0, SIZE - MARGIN - half - x));
      g.lineWidth = 7;
      g.strokeStyle = 'rgb(236 223 192 / 0.85)';
      g.strokeText(name, shift, 36);
      g.fillText(name, shift, 36);
    }
    g.restore();
  }

  /** Each name goes beside its dot, where it covers nothing else. */
  private placeNames(g: CanvasRenderingContext2D, notes: ChartNotes): void {
    const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const take = (x0: number, y0: number, x1: number, y1: number) => taken.push({ x0, y0, x1, y1 });
    for (const { id, position } of this.world.sites.lighthouses) {
      const x = at(position.x);
      const y = at(position.z);
      take(x - 20, y - 56, x + 20, y + 6);
      if (!notes.lit.has(id)) continue;
      g.font = `italic 35px ${FACE}`;
      const half = g.measureText(notes.names[id]).width / 2;
      take(x - half - 4, y + 6, x + half + 4, y + 46);
    }
    if (notes.you) take(at(notes.you.x) - 20, at(notes.you.z) - 20, at(notes.you.x) + 20, at(notes.you.z) + 20);
    for (const p of notes.people) take(at(p.x) - 9, at(p.z) - 26, at(p.x) + 9, at(p.z) + 4);
    for (const p of notes.places) take(at(p.x) - 7, at(p.z) - 7, at(p.x) + 7, at(p.z) + 7);
    g.save();
    g.lineJoin = 'round';
    const labels = [
      ...notes.people.map((p) => ({ ...p, irish: p.name, ink: '#1d4a63', font: `italic 27px ${FACE}`, person: true })),
      ...notes.places.map((p) => ({ ...p, ink: '#5a2412', font: "23px 'Uncial', 'Fell', serif", person: false })),
    ];
    for (const p of labels) {
      g.font = p.font;
      const x = at(p.x);
      const y = at(p.z);
      const w = g.measureText(p.irish).width;
      let best = { x, y: y + 28, cost: Infinity };
      for (const out of [14, 40, 70, 100]) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const cx = Math.max(MARGIN + w / 2, Math.min(SIZE - MARGIN - w / 2, x + Math.sin(a) * (out + w / 2)));
          const cy = y + Math.cos(a) * (out + 12);
          let cost = out;
          for (const t of taken) {
            const over = Math.min(cx + w / 2 + 4, t.x1) - Math.max(cx - w / 2 - 4, t.x0);
            const down = Math.min(cy + 13, t.y1) - Math.max(cy - 13, t.y0);
            if (over > 0 && down > 0) cost += 60 + over * down * 0.1;
          }
          if (cost < best.cost) best = { x: cx, y: cy, cost };
        }
      }
      take(best.x - w / 2, best.y - 13, best.x + w / 2, best.y + 13);
      g.fillStyle = p.ink;
      if (Math.hypot(Math.max(0, Math.abs(best.x - x) - w / 2), best.y - y) > 34) {
        g.strokeStyle = p.ink;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(Math.max(best.x - w / 2, Math.min(best.x + w / 2, x)), best.y + (best.y > y ? -13 : 13));
        g.stroke();
      }
      g.lineWidth = 6;
      g.strokeStyle = 'rgb(236 223 192 / 0.8)';
      g.strokeText(p.irish, best.x, best.y + 8);
      g.fillText(p.irish, best.x, best.y + 8);
      if (p.person) continue;
      g.beginPath();
      g.arc(x, y, 4.5, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /** A small heap of earth. */
  private hole(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.fillStyle = '#6b4a2c';
    g.beginPath();
    g.moveTo(x - 10, y + 4);
    g.quadraticCurveTo(x - 3, y - 11, x + 2, y - 3);
    g.quadraticCurveTo(x + 7, y - 7, x + 10, y + 4);
    g.closePath();
    g.fill();
  }

  /** Somebody standing about. */
  private figure(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.fillStyle = '#1d4a63';
    g.beginPath();
    g.arc(x, y - 19, 5, 0, Math.PI * 2);
    g.moveTo(x - 7, y);
    g.quadraticCurveTo(x - 7, y - 13, x, y - 13);
    g.quadraticCurveTo(x + 7, y - 13, x + 7, y);
    g.closePath();
    g.fill();
  }

  /** A ring drawn round where somebody told her to look. */
  private errand(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.strokeStyle = '#1d4a63';
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (const [r, from] of [[25, 0.3], [28, 2.1]] as const) {
      g.beginPath();
      g.ellipse(x, y, r, r * 0.9, 0.2, from, from + 5.4);
      g.stroke();
    }
  }

  private fire(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.fillStyle = '#b3411a';
    g.beginPath();
    g.moveTo(x, y - 15);
    g.quadraticCurveTo(x + 11, y - 2, x + 5, y + 5);
    g.lineTo(x - 5, y + 5);
    g.quadraticCurveTo(x - 10, y - 3, x, y - 15);
    g.fill();
  }

  private find(g: CanvasRenderingContext2D, x: number, y: number, found: boolean): void {
    g.strokeStyle = '#8e2415';
    g.lineCap = 'round';
    g.lineWidth = 3.6;
    g.beginPath();
    if (found) {
      g.moveTo(x - 9, y);
      g.lineTo(x - 2, y + 8);
      g.lineTo(x + 11, y - 10);
    } else {
      g.moveTo(x - 9, y - 9);
      g.lineTo(x + 9, y + 9);
      g.moveTo(x + 9, y - 9);
      g.lineTo(x - 9, y + 9);
    }
    g.stroke();
  }

  private you(g: CanvasRenderingContext2D, x: number, y: number, yaw: number): void {
    g.save();
    g.translate(x, y);
    // On the chart up is -z, and a heading of zero looks towards +z.
    g.rotate(Math.PI - yaw);
    g.fillStyle = '#e0a40e';
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(0, -21);
    g.lineTo(13, 15);
    g.lineTo(0, 7);
    g.lineTo(-13, 15);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
