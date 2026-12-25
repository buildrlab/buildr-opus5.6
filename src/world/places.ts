import * as THREE from 'three';
import { shared } from './atmosphere';
import { ATM } from './glsl';
import { LIGHT_NAMES } from '../core/names';
import type { Collider, Ctx } from '../core/types';
import type { Island, PLight, Ruin } from './island';
import { Linen } from './linen';
import { wreath } from './yule';
import { Builder, Surf, makeBuiltMaterial } from './build';
import { lerp } from './noise';

const STONE = 0xa8a49a, STONE2 = 0x8e8b85, PALE = 0xaea99d, WHITE = 0xece6d6, RED = 0xb23322, BLUE = 0x2c5a86, WOOD = 0x7a6247, GREY_WOOD = 0x8b8172, IRON = 0x23282d;

export interface Spots { benches: Stand[]; /** where to stand to read the ogham stone */ ogham?: Stand; /** where to stand beside a currach on the pier */ currach?: Stand; /** at the foot of the round tower */ tower?: Stand; cross?: Stand; /** in the village once it is lived in: outside each door, facing out */ steps: Stand[]; /** where hands would be at the washing line, and at the vegetables, and at the pump */ chores: Stand[]; /** seats by the doors: also only once it is lived in */ seats: Stand[] }
type Stand = { x: number; y: number; z: number; yaw: number };

export interface Places {
  spots: Spots;
  object: THREE.Group;
  colliders: Collider[];
  /** Per tower: 0 dark .. 1 lit windows */
  glow: { value: number[] };
  /** Warmth in each keeper's cottage, 0 to 1 */
  home: { value: number[] };
  /** Whether the empty village is lived in again */
  mend(on: boolean, washing?: boolean, festive?: boolean): void;
  /** Lays a dry-stone wall between points in a builder's own frame, and makes it solid */
  pierLamp: THREE.Object3D;
  dryWall(b: Builder, y: number, pts: [number, number][], height: number, o?: { thick?: number; top?: (t: number) => number; cope?: boolean; size?: number }): void;
  /** Holly on the doors */
  yule(on: boolean): void;
  /** The painted material everything built by hand shares */
  material: THREE.Material;
  dispose(): void;
}

export function buildPlaces(ctx: Ctx, island: Island): Places {
  const r = ctx.rng('world/places'), object = new THREE.Group(), colliders: Collider[] = [];
  const glow = { value: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1] }, home = { value: [0, 0, 0, 0, 0] }, mat = makeBuiltMaterial(glow, home), shadows = ctx.quality !== 'low';
  const extra: { dispose(): void }[] = [];
  const size = ctx.quality === 'low' ? 1.55 : ctx.quality === 'medium' ? 1.2 : 1;
  object.name = 'places';
  const h = island.heightAt;
  const done = (b: Builder) => { if (b.triangles) object.add(b.mesh(mat, shadows)); };

  /** Small things share one mesh per patch of island, which keeps the draw calls down */
  const patch = ctx.quality === 'low' ? 512 : 256, cells = new Map<string, Builder>();
  const near = (x: number, z: number) => {
    const key = `${Math.floor((x + 768) / patch)},${Math.floor((z + 768) / patch)}`;
    let b = cells.get(key);
    if (!b) cells.set(key, (b = new Builder(r, ctx.quality === 'low')));
    return b;
  };

  /** Straight collider along a wall between two local points */
  const wallBox = (b: Builder, x0: number, z0: number, x1: number, z1: number, height: number, thick: number) => {
    const [ax, az] = b.world(x0, z0), [bx, bz] = b.world(x1, z1), x = (ax + bx) / 2, z = (az + bz) / 2, y = h(x, z);
    colliders.push({ kind: 'box', x, z, hx: Math.hypot(bx - ax, bz - az) / 2, hz: thick / 2, yaw: Math.atan2(-(bz - az), bx - ax), y0: y - 1.5, y1: y + height });
  };
  const groundFor = (b: Builder, y: number) => (x: number, z: number) => { const [wx, wz] = b.world(x, z); return h(wx, wz) - y; };

  /** Dry stone wall from local points, with colliders. Skips the part a hole opens. */
  const dryWall = (b: Builder, y: number, pts: [number, number][], height: number, o: { thick?: number; top?: (t: number) => number; cope?: boolean; size?: number } = {}) => {
    const thick = o.thick ?? 0.5;
    b.wall(pts, height, thick, { size: (o.size ?? 0.38) * size, ground: groundFor(b, y), top: o.top, cope: o.cope });
    let total = 0;
    const L = pts.map((p, i) => (total += i ? Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0));
    for (let i = 1; i < pts.length; i++) {
      const tm = (L[i] + L[i - 1]) / 2 / total, hh = height * (o.top ? Math.min(1, o.top(tm)) : 1);
      if (hh > 0.55) wallBox(b, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], hh, thick + 0.1);
    }
  };
  const arc = (rad: number, a0: number, a1: number, n: number, cx = 0, cz = 0): [number, number][] =>
    Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.sin(a) * rad, cz + Math.cos(a) * rad]; });

  // ------------------------------------------------------------------ lighthouses
  const railing = (b: Builder, y: number, rad: number, n: number) => {
    b.set(Surf.Metal, IRON);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, a2 = ((k + 1) / n) * Math.PI * 2;
      const p = [Math.sin(a) * rad, y, Math.cos(a) * rad], q = [Math.sin(a2) * rad, y, Math.cos(a2) * rad];
      b.bar(p, [p[0], y + 1.05, p[2]], 0.032, 4);
      for (const e of [0.55, 1.05]) b.bar([p[0], y + e, p[2]], [q[0], y + e, q[2]], 0.024, 4);
    }
  };
  /** Lamp room: sill, glazing bars, roof, finial. The lens itself is drawn by Lamps. */
  const lantern = (b: Builder, gy: number, rad: number, tall: number, frame: number, roof: number, panes: number, dome: number) => {
    b.set(Surf.Paint, frame);
    b.lathe(0, 0, [[rad + 0.12, gy], [rad + 0.12, gy + 0.62], [rad, gy + 0.66]], panes * 2);
    const y0 = gy + 0.66, y1 = gy + 0.66 + tall;
    for (let k = 0; k < panes; k++) {
      const a = (k / panes) * Math.PI * 2, a2 = ((k + 1) / panes) * Math.PI * 2;
      const p = [Math.sin(a) * rad, y0, Math.cos(a) * rad], q = [Math.sin(a2) * rad, y0, Math.cos(a2) * rad];
      b.bar(p, [p[0], y1, p[2]], 0.045, 4);
      b.bar([p[0], y0 + tall * 0.5, p[2]], [q[0], y0 + tall * 0.5, q[2]], 0.022, 3);
      b.bar([p[0], y1, p[2]], [q[0], y1, q[2]], 0.06, 4);
    }
    b.set(Surf.Paint, roof);
    const R = rad + 0.28;
    b.lathe(0, 0, [[R, y1 - 0.02], [R, y1 + 0.12], [R * 0.86, y1 + 0.12 + dome * 0.42], [R * 0.52, y1 + 0.12 + dome * 0.82], [0.16, y1 + 0.12 + dome], [0.16, y1 + 0.3 + dome], [0.24, y1 + 0.42 + dome], [0.0, y1 + 0.62 + dome]], panes * 2);
    b.lathe(0, 0, [[0.0, y1 - 0.01], [R, y1 - 0.02]], panes * 2);
    b.set(Surf.Metal, IRON);
    b.bar([0, y1 + 0.6 + dome, 0], [0, y1 + 1.7 + dome, 0], 0.03, 4);
  };
  const window = (b: Builder, id: number, rad: number, y: number, a: number, w = 0.5, t = 0.85) => {
    const c = Math.cos(a), s = Math.sin(a), P = (u: number, v: number, d: number) => [s * (rad + d) + c * u, y + v, c * (rad + d) - s * u];
    b.glow = id;
    b.set(Surf.Glow, 0x12181c);
    b.quad(P(-w / 2, 0, 0.05), P(w / 2, 0, 0.05), P(w / 2, t, 0.05), P(-w / 2, t, 0.05));
    b.set(Surf.Paint, 0xd9d2c0);
    b.quad(P(-w / 2 - 0.1, -0.12, 0.11), P(w / 2 + 0.1, -0.12, 0.11), P(w / 2 + 0.1, 0.0, 0.11), P(-w / 2 - 0.1, 0.0, 0.11));
    b.set(Surf.Paint, IRON);
    b.quad(P(-0.025, 0, 0.08), P(0.025, 0, 0.08), P(0.025, t, 0.08), P(-0.025, t, 0.08));
    b.quad(P(-w / 2, t * 0.5 - 0.025, 0.08), P(w / 2, t * 0.5 - 0.025, 0.08), P(w / 2, t * 0.5 + 0.025, 0.08), P(-w / 2, t * 0.5 + 0.025, 0.08));
  };
  /** The foot of a tower, stopping either side of its doorstep. */
  const plinth = (b: Builder, prof: [number, number][], seg: number) => {
    const gap = Math.asin(1.02 / prof[0][0]);
    b.lathe(0, 0, prof, seg, { from: gap, to: Math.PI * 2 - gap });
  };
  const door = (b: Builder, id: number, rad: number, color: number, surround: number) => {
    const z = rad + 0.02;
    b.set(Surf.Paint, surround);
    b.box(0, 2.34, z - 0.12, 1.96, 0.32, 0.6);
    b.set(Surf.Wood, color);
    for (let k = 0; k < 5; k++) b.box(-0.46 + k * 0.23, 0, z + 0.02, 0.215, 2.02, 0.08, { shade: 0.9 + r() * 0.2 });
    b.set(Surf.Stone, PALE);
    b.box(0, -0.35, z + 0.55, 2.0, 0.42, 1.2, { jit: 0.04 });
    front(id, z, color, surround);
  };
  /** What makes a doorway somebody's: cut stones round it, a fanlight, ironwork, a lamp, a name. It has its own dice, so nothing else on the island moves. */
  const front = (id: number, z: number, color: number, surround: number) => {
    const q = ctx.rng(`world/door${id}`), b = new Builder(q), l = island.sites.lighthouses[id], yaw = Math.atan2(l.position.x - l.base.x, l.position.z - l.base.z);
    b.at(l.base.x, l.base.y, l.base.z, yaw);
    // long and short stones, turn about
    b.set(Surf.Stone, surround);
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
      const w = (k % 2 ? 0.27 : 0.42) + q() * 0.03;
      b.box(s * (0.59 + w / 2), -0.18 + k * 0.42, z - 0.1, w, 0.41, 0.5, { round: true, jit: 0.03, shade: 0.88 + q() * 0.2 });
    }
    for (const s of [-1, 1]) b.box(s * 1.24, -0.45, z + 0.12, 0.42, 1.0, 0.86, { round: true, jit: 0.03, worn: true, shade: 0.9 });
    // a fanlight over the door, lit from inside once the lamp is
    b.glow = id;
    b.set(Surf.Glow, 0x12181c);
    b.quad([-0.57, 2.06, z + 0.03], [0.57, 2.06, z + 0.03], [0.57, 2.34, z + 0.03], [-0.57, 2.34, z + 0.03]);
    b.set(Surf.Paint, 0xe6dfcd);
    b.box(0, 2.02, z + 0.04, 1.16, 0.06, 0.1);
    for (const x of [-0.2, 0.2]) b.box(x, 2.06, z + 0.04, 0.035, 0.28, 0.05);
    // straps, a ring to pull, a plate behind it
    b.set(Surf.Metal, IRON);
    for (const y of [0.34, 1.6]) { b.box(-0.16, y, z + 0.07, 0.78, 0.07, 0.03); b.box(0.24, y - 0.025, z + 0.07, 0.1, 0.12, 0.03, { turn: 0 }); }
    b.set(Surf.Paint, 0xb98a3a);
    b.box(0.41, 0.92, z + 0.065, 0.1, 0.26, 0.02);
    const ring = (x: number, y: number, zz: number, turn: number, rad: number, tube: number, n: number, sides: number, hue?: (k: number) => number) => {
      const c = Math.cos(turn), s = Math.sin(turn), P = (k: number) => { const a = (k / n) * 6.28319, u = Math.cos(a) * rad; return [x + u * c, y + Math.sin(a) * rad, zz - u * s]; };
      for (let k = 0; k < n; k++) { if (hue) b.set(Surf.Paint, hue(k)); b.bar(P(k), P(k + 1), tube, sides); }
    };
    ring(0.41, 0.98, z + 0.1, 0, 0.065, 0.013, 10, 4);
    const wall = (a: number, y: number, out: number) => { const k = z - 0.05 + out; return [Math.sin(a) * k, y, Math.cos(a) * k]; };
    // a ship's lamp on a bracket
    { const a = 1.32 / z, p = wall(a, 2.28, 0), e = wall(a, 2.28, 0.34);
      b.set(Surf.Metal, IRON); b.bar(p, e, 0.022, 5); b.bar(wall(a, 1.98, 0), e, 0.016, 4); b.bar(e, [e[0], 2.2, e[2]], 0.012, 4);
      b.set(Surf.Paint, 0x9a7434); b.lathe(e[0], e[2], [[0, 2.24], [0.06, 2.2], [0.12, 2.12], [0.12, 2.09]], 10); b.lathe(e[0], e[2], [[0.11, 1.82], [0.12, 1.86], [0.12, 1.89]], 10);
      b.set(Surf.Glow, 0x2a2a24); b.lathe(e[0], e[2], [[0.075, 1.88], [0.095, 1.94], [0.095, 2.04], [0.075, 2.1]], 10);
      b.set(Surf.Metal, IRON); for (let k = 0; k < 4; k++) { const t = k * 1.5708 + 0.4, x = e[0] + Math.sin(t) * 0.112, zz = e[2] + Math.cos(t) * 0.112; b.bar([x, 1.88, zz], [x, 2.1, zz], 0.007, 3); } }
    // a lifebelt on its peg, over a barrel that takes the rain
    { const a = -1.55 / z, p = wall(a, 1.72, 0.1);
      ring(p[0], p[1], p[2], a, 0.31, 0.07, 24, 7, (k) => (Math.floor(((k + 1.5) % 24) / 3) % 2 ? 0xc9402e : 0xf1ece0));
      b.set(Surf.Metal, IRON); b.bar(wall(a, 2.0, -0.05), wall(a, 2.0, 0.17), 0.018, 4);
      const [x, , zz] = wall(a, 0, 0.68), g = groundFor(b, l.base.y)(x, zz) - 0.06;
      b.set(Surf.Wood, 0x6e5236); b.lathe(x, zz, [[0.27, g], [0.33, g + 0.24], [0.345, g + 0.42], [0.33, g + 0.6], [0.28, g + 0.84], [0.25, g + 0.84], [0.26, g + 0.72]], 14);
      b.set(Surf.Metal, IRON); for (const [h0, w] of [[0.14, 0.312], [0.34, 0.35], [0.52, 0.35], [0.72, 0.316]]) b.lathe(x, zz, [[w, g + h0 - 0.022], [w + 0.006, g + h0], [w, g + h0 + 0.022]], 14);
      b.set(Surf.Paint, 0x16262b); b.lathe(x, zz, [[0.265, g + 0.75], [0, g + 0.75]], 14); }
    done(b);
    plate(LIGHT_NAMES[l.id], color, [Math.sin(yaw) * (z + 0.24) + l.base.x, l.base.y + 2.9, Math.cos(yaw) * (z + 0.24) + l.base.z], yaw);
  };
  /** The light's own name over its door, in the old letters. */
  const plate = (name: string, color: number, p: [number, number, number], yaw: number) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, w = 2.05, hh = 0.4;
    c.width = 512; c.height = 100;
    const tx = new THREE.CanvasTexture(c), css = `#${new THREE.Color(color).multiplyScalar(0.62).getHexString()}`;
    const draw = () => {
      g.fillStyle = css; g.fillRect(0, 0, 512, 100);
      g.strokeStyle = '#d9b978'; g.lineWidth = 3; g.strokeRect(9, 9, 494, 82);
      g.fillStyle = '#f0e2bd'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '46px Uncial, Georgia, serif';
      g.fillText(name, 256, 53, 460);
      tx.needsUpdate = true;
    };
    draw();
    void document.fonts?.load('46px Uncial', name).then(draw, () => {});
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const m = new THREE.MeshLambertMaterial({ map: tx }), geo = new THREE.BoxGeometry(w, hh, 0.05), q = new THREE.Mesh(geo, m);
    q.position.set(...p); q.rotation.y = yaw; q.castShadow = q.receiveShadow = shadows;
    object.add(q); extra.push(tx, m, geo);
  };
  const smokes: number[][] = [], pierLamp = new THREE.Group(); object.add(pierLamp);
  /** The empty village, and the same houses lived in: only one of the two stands at a time */
  let homeHolly: THREE.Object3D | undefined;
  let village: { ruin: THREE.Object3D; homes: THREE.Object3D; walls: [Collider, number, number][]; mended: boolean; washing: THREE.Object3D; festive: THREE.Object3D } | undefined;
  /** Places to sit, stand and look, for the game to use */
  /** Holly on the doors, out for Christmas only */
  const holly = new THREE.Group(); holly.name = 'holly'; holly.visible = false; object.add(holly);
  const hang = (b0: Builder, x: number, up: number, z: number, rad: number, to: THREE.Object3D = holly) => {
    const b = new Builder(ctx.rng('world/holly'), ctx.quality === 'low'), [wx, wz] = b0.world(x, z), [fx, fz] = b0.world(x, z + 1);
    b.at(0, 0, 0, 0); wreath(b, ctx.rng('world/holly/leaves'), [wx, up, wz], [fx - wx, 0, fz - wz], rad); to.add(b.mesh(mat, false));
  };
  const spots: Spots = { benches: [], steps: [], chores: [], seats: [] };
  /** Keeper's cottage on the far side of the tower from the door */
  const cottage = (b: Builder, id: number, y: number, x: number, z: number, w: number, d: number, wash: number, roof: number, trim: number) => {
    const g = Math.min(...[[0, 0], [w / 2, d / 2], [-w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]].map(([a, c]) => groundFor(b, y)(x + a, z + c)));
    const y0 = g - 0.3, y1 = g + 2.5, yr = y1 + d * 0.42, e = 0.25;
    b.set(Surf.Wash, wash);
    b.box(x, y0, z, w, y1 - y0, d);
    for (const s of [-1, 1]) {
      const X = x + (s * w) / 2;
      b.tri([X, y1, z - d / 2], [X, y1, z + d / 2], [X, yr, z]);
      const mouth = b.chimney(X - s * 0.4, y1 + 0.2, yr + 0.95, z, 0.7, 0.75, Surf.Wash, wash, s > 0 ? 2 : 1); if (s > 0) { const [sx, sz] = b.world(X - 0.4 - 0.154, z); smokes.push([sx, y + mouth, sz, id]); }
      b.set(Surf.Wash, wash);
    }
    b.set(Surf.Slate, roof);
    for (const s of [-1, 1]) {
      const p = [x - w / 2 - 0.12, y1 - 0.12, z + s * (d / 2 + e)], q = [x + w / 2 + 0.12, y1 - 0.12, z + s * (d / 2 + e)];
      const u = [x + w / 2 + 0.12, yr + 0.06, z], v = [x - w / 2 - 0.12, yr + 0.06, z];
      if (s > 0) b.quad(p, q, u, v); else b.quad(q, p, v, u);
    }
    b.set(Surf.Paint, 0x6d625a); // clay ridge tiles along the top
    for (let i = 0, n = Math.round(w / 0.55), l = (w + 0.2) / n; i < n; i++) b.box(x - w / 2 - 0.1 + l * (i + 0.5), yr - 0.03, z, l - 0.03, 0.13 + (i % 2) * 0.012, 0.24);
    const keep = { x, z };
    for (const s of [-1, 1]) for (const k of [-0.28, 0.28]) {
      const wx = keep.x + k * w, wz = keep.z + (s * d) / 2 + s * 0.03, W = 0.42;
      const f = (a: number, q: number, dz: number) => [wx + a * s, g + q, wz + dz * s];
      b.pane(f(-W, 0.95, 0), f(W, 0.95, 0), f(W, 1.95, 0), f(-W, 1.95, 0), id);
      b.set(Surf.Paint, trim);
      b.quad(f(-W - 0.1, 0.83, 0.05), f(W + 0.1, 0.83, 0.05), f(W + 0.1, 0.95, 0.05), f(-W - 0.1, 0.95, 0.05));
      const bar = (x0: number, x1: number, q0: number, q1: number) => b.quad(f(x0, q0, 0.035), f(x1, q0, 0.035), f(x1, q1, 0.035), f(x0, q1, 0.035));
      bar(-0.02, 0.02, 0.95, 1.95); bar(-W, W, 1.42, 1.46);
      bar(-W - 0.06, -W + 0.02, 0.95, 1.95); bar(W - 0.02, W + 0.06, 0.95, 1.95); bar(-W - 0.06, W + 0.06, 1.92, 2.0);
    }
    const [cx, cz] = b.world(x, z);
    colliders.push({ kind: 'box', x: cx, z: cz, hx: w / 2, hz: d / 2, yaw: 0, y0: y + y0 - 1, y1: y + yr - 0.3 });
    return colliders.length - 1;
  };

  island.sites.lighthouses.forEach((l: PLight, id) => {
    const b = new Builder(r), y = l.base.y, H = l.tower, R = l.radius, out = Math.atan2(l.position.x - l.base.x, l.position.z - l.base.z);
    b.at(l.base.x, y, l.base.z, out);
    const seg = ctx.quality === 'low' ? 20 : 36;
    const stain = (yy: number) => (yy > H * 0.86 ? 0.93 : 1);
    const fixYaw = (i: number) => { const c = colliders[i]; if (c.kind === 'box') c.yaw = out + l.annex; b.at(l.base.x, y, l.base.z, out); };
    if (l.id === 'strand') {
      // the postcard lighthouse: white, one broad red band, red door
      b.set(Surf.Wash, WHITE);
      const n = 12, p: [number, number][] = Array.from({ length: n + 1 }, (_, k) => [lerp(R, R * 0.70, Math.pow(k / n, 0.85)), -1 + (k / n) * (H + 0.4)]);
      b.lathe(0, 0, p, seg, { shade: stain, color: (k) => (k === 6 || k === 7 || k === 8 ? RED : WHITE) });
      b.set(Surf.Wash, 0xd8d2c4); plinth(b, [[R + 0.35, -1], [R + 0.35, 0.35], [R, 0.6]], seg);
      door(b, id, R - 0.03, RED, WHITE);
      [[4.4, 2.3], [7.6, -0.9], [10.8, 2.2]].forEach(([wy, a]) => window(b, id, lerp(R, R * 0.7, wy / H) - 0.03, wy, a));
      b.at(l.base.x, y, l.base.z, out + l.annex);
      fixYaw(cottage(b, id, y, 0, -R - 3.6, 7.2, 4.6, WHITE, 0x4e5358, RED));
      lantern(b, H, 1.45, 2.25, 0xe9e3d3, RED, 10, 1.25);
    } else if (l.id === 'moor') {
      // Peg's: squat, thick, bare granite, a rope to follow by hand
      b.set(Surf.Wash, 0x9d978b);
      b.lathe(0, 0, [[R, -1], [R, 0.7], [R * 0.93, H * 0.45], [R * 0.86, H - 0.7], [R * 0.95, H - 0.4]], seg, { shade: stain });
      plinth(b, [[R + 0.25, -1], [R + 0.2, 0.5], [R, 0.7]], seg);
      b.set(Surf.Wash, WHITE); b.lathe(0, 0, [[R * 0.862, H - 3.4], [R * 0.858, H - 1.4]].map(([a, q]) => [a + 0.04, q]) as [number, number][], seg);
      door(b, id, R, BLUE, 0xc9c1ae);
      window(b, id, R * 0.95, 5.2, 1.9, 0.42, 0.7); window(b, id, R * 0.9, 9, -1.4, 0.42, 0.7);
      b.at(l.base.x, y, l.base.z, out + l.annex);
      fixYaw(cottage(b, id, y, -1.2, -R - 3.3, 6.4, 4.4, 0xcfc7b4, 0x5b5a52, BLUE));
      lantern(b, H, 1.5, 2.0, 0xd8d0bd, 0x3d5c55, 8, 0.95);
      const line: [number, number][] = [[1.7, R + 1], [2.2, R + 3.4], [2.9, R + 6], [3.4, R + 8.8]];
      const gd = groundFor(b, y);
      line.forEach(([x, z], k) => {
        b.set(Surf.Wood, GREY_WOOD); b.bar([x, gd(x, z) - 0.3, z], [x, gd(x, z) + 1.05, z], 0.06, 6, 0.05);
        if (k) { const [px, pz] = line[k - 1]; b.set(Surf.Wood, 0xb39a68);
          const m = [(x + px) / 2, (gd(x, z) + gd(px, pz)) / 2 + 0.78, (z + pz) / 2];
          b.bar([px, gd(px, pz) + 0.98, pz], m, 0.028, 4); b.bar(m, [x, gd(x, z) + 0.98, z], 0.028, 4); }
      });
    } else if (l.id === 'cliff') {
      // the Norwegian's: tall riveted iron, deep red, two white belts
      const n = 14, prof: [number, number][] = [[R, -1], [R, 0.4]];
      for (let k = 0; k <= n; k++) prof.push([lerp(R, R * 0.56, Math.pow(k / n, 0.9)), 0.5 + (k / n) * (H - 0.9)]);
      b.set(Surf.Paint, 0xa62d1f);
      b.lathe(0, 0, prof, seg, { color: (k) => (k === 6 || k === 7 || k === 11 || k === 12 ? WHITE : 0xa62d1f) });
      b.set(Surf.Paint, 0x6d6a66); plinth(b, [[R + 0.5, -1], [R + 0.5, 0.5], [R, 0.5]], seg);
      for (let k = 1; k < n; k++) { const q = prof[k + 2]; b.set(Surf.Paint, 0x7e241a); b.lathe(0, 0, [[q[0] + 0.07, q[1] - 0.07], [q[0] + 0.07, q[1] + 0.07]], seg); }
      door(b, id, R - 0.02, 0x3a4a3f, WHITE);
      [[5, 2.0], [11, -1.2], [17, 1.2], [23, -2.3]].forEach(([wy, a]) => window(b, id, lerp(R, R * 0.56, Math.pow(wy / H, 0.9)), wy, a, 0.42, 0.75));
      lantern(b, H, 1.4, 2.3, WHITE, 0x7e241a, 10, 1.5);
    } else if (l.id === 'tide') {
      // Fintan's: a rock tower swept up out of the sea like a tree trunk, more glass than sense
      const n = 14, prof: [number, number][] = [];
      for (let k = 0; k <= n; k++) { const t = k / n; prof.push([R * 0.58 + (R * 0.5) * Math.pow(1 - t, 2.6) + 0.12 * t * t, -1 + t * (H + 0.5)]); }
      b.set(Surf.Wash, 0xb7b3a6);
      b.lathe(0, 0, prof, seg, { color: (k) => (k < 3 ? 0x837f77 : 0xb7b3a6) });
      door(b, id, R * 1.0, 0x2f6b5a, 0xcfc9ba);
      [[7, 2.4], [12, -1.9], [17, 0.9], [22, -2.8]].forEach(([wy, a]) => window(b, id, R * 0.58 + R * 0.5 * Math.pow(1 - wy / H, 2.6) + 0.02, wy, a, 0.5, 0.8));
      lantern(b, H, 1.62, 3.0, 0x2f6b5a, 0x2f6b5a, 14, 1.3);
      // twelve lamp glasses on the sill by the door, one with a ribbon
      b.set(Surf.Wood, WOOD); b.box(1.95, 0.85, R * 0.86, 1.9, 0.07, 0.34, { turn: 0.45 });
      for (let k = 0; k < 12; k++) { const u = -0.82 + k * 0.149; b.set(Surf.Paint, k === 11 ? 0xd2503c : 0xbfe0da); b.lathe(1.95 + u * 0.9, R * 0.86 - u * 0.435, [[0.05, 0.92], [0.052, 0.98 + (12 - k) * 0.012], [0.03, 1.1 + (12 - k) * 0.02]], 7); }
    } else {
      // Brid's: eight-sided, white, a green copper dome, built round the great lens
      // A flat side, not a corner, faces the door and each window.
      const sides = { flat: true, from: Math.PI / 8, to: Math.PI * 2.125 };
      const n = 8, prof: [number, number][] = Array.from({ length: n + 1 }, (_, k) => [lerp(R, R * 0.76, k / n), -1.2 + (k / n) * (H + 0.8)]);
      b.set(Surf.Wash, 0xf0eadb);
      b.lathe(0, 0, prof, 8, { ...sides, shade: (yy, a) => stain(yy) * (0.96 + 0.05 * Math.sin(a * 3)) });
      b.set(Surf.Wash, 0xbdb5a2); b.lathe(0, 0, [[R + 0.45, -1.4], [R + 0.45, 0.2], [R + 0.05, 0.5]], 7, { flat: true, from: Math.PI / 8, to: Math.PI * 1.875 });
      for (const yy of [H * 0.36, H * 0.7]) { const q = lerp(R, R * 0.76, yy / H); b.lathe(0, 0, [[q, yy - 0.2], [q + 0.16, yy - 0.05], [q + 0.16, yy + 0.12], [q, yy + 0.2]], 8, sides); }
      door(b, id, R * 0.94, 0x37695c, WHITE);
      [[5, 2.36], [9.4, -0.79], [12, 3.14], [15.4, 1.57]].forEach(([wy, a]) => window(b, id, lerp(R, R * 0.76, wy / H) * 0.93, wy, a, 0.55, 1.0));
      lantern(b, H, 1.75, 2.9, 0xe9e3d3, 0x5fa08c, 12, 1.7);
    }
    // gallery: corbels, deck, railing
    const top = l.id === 'moor' ? R * 0.95 : l.id === 'cliff' ? R * 0.56 : l.id === 'tide' ? R * 0.6 : l.id === 'summit' ? R * 0.76 : R * 0.7, G = 3.05;
    b.set(Surf.Paint, l.id === 'cliff' ? 0x7e241a : l.id === 'tide' ? 0x8f8b80 : 0x4a4e50);
    { const e = l.id === 'summit' ? { flat: true, from: Math.PI / 8, to: Math.PI * 2.125 } : {}, n = l.id === 'summit' ? 8 : seg, g8 = l.id === 'summit' ? G * 1.07 : G;
      b.lathe(0, 0, [[top, H - 0.9], [g8 - 0.25, H - 0.22], [g8, H - 0.2], [g8, H], [0, H]], n, e); }
    railing(b, H, G - 0.08, 18);
    colliders.push({ kind: 'cylinder', x: l.base.x, z: l.base.z, r: R, y0: y - 1.5, y1: y + H });
    colliders.push({ kind: 'cylinder', x: l.base.x, z: l.base.z, r: 1.75, y0: y + H, y1: l.lamp.y + 2.4 });
    done(b);
  });

  // ------------------------------------------------------------------ fires and their shelters
  island.sites.braziers.forEach((z) => {
    const b = near(z.bowl.x, z.bowl.z), gy = h(z.bowl.x, z.bowl.z);
    b.at(z.bowl.x, gy, z.bowl.z, z.yaw);
    const by = z.bowl.y - gy;
    if (z.plain) {
      // driftwood fire in a ring of beach cobbles, sooty on the side it licks
      b.hearth = true;
      const hues = [0x8d8a84, 0x74777b, 0x9a8c7e, 0x6b6660, 0x84807a];
      for (let k = 0; k < 13; k++) {
        const a = (k / 13) * 6.283 + (r() - 0.5) * 0.22, q = 0.76 + r() * 0.12, w = 0.24 + r() * 0.17;
        b.set(Surf.Stone, hues[Math.floor(r() * 5)]); b.rock(Math.sin(a) * q, -0.07 - w * 0.12, Math.cos(a) * q, w, w * (0.55 + r() * 0.25), w * (0.75 + r() * 0.3), 0.5 + r() * 0.35);
        if (k % 3 === 0) { b.set(Surf.Stone, hues[(k + 2) % 5]); b.rock(Math.sin(a + 0.2) * (q + 0.25), -0.05, Math.cos(a + 0.2) * (q + 0.25), 0.13 + r() * 0.07, 0.09, 0.12, 0.8); }
      }
      // a bed of coals, and brands that have burnt through and fallen in
      b.set(Surf.Wood, 0x201c1a);
      b.lathe(0, 0, [[0, 0.10], [0.22, 0.085], [0.44, 0.04], [0.68, -0.06]], 14);
      for (let k = 0; k < 22; k++) { const a = r() * 6.283, q = Math.sqrt(r()) * 0.46, w = 0.07 + r() * 0.10; b.rock(Math.sin(a) * q, 0.05 - q * 0.10, Math.cos(a) * q, w, w * 0.8, w * (0.7 + r() * 0.5), 0.9); }
      // charred where they meet, and still the colour of driftwood at the other end
      for (let k = 0; k < 11; k++) {
        const a = (k / 11) * 6.283 + r() * 0.5, far = 0.52 + r() * 0.42, thick = 0.030 + r() * 0.042, top = 0.30 + r() * 0.34, over = 0.06 + r() * 0.16, skew = (r() - 0.5) * 0.5;
        const end: [number, number, number] = [Math.sin(a) * far, 0.03, Math.cos(a) * far], tip: [number, number, number] = [Math.sin(a + skew) * -over, top, Math.cos(a + skew) * -over];
        const bow = (r() - 0.5) * 0.16, burnt = 0.22 + r() * 0.22, across = [Math.cos(a) * bow, (r() - 0.5) * 0.06, -Math.sin(a) * bow];
        b.set(Surf.Wood, [0x7d7262, 0x8a7f70, 0x6d6150][k % 3]);
        b.limb(Array.from({ length: 9 }, (_, i) => end.map((v, m) => lerp(v, tip[m], i / 8) + across[m] * Math.sin((i / 8) * Math.PI))), (t) => thick * (1.08 - 0.62 * t + 0.14 * Math.sin(t * 13 + k)), 8, (t) => lerp(1, 0.10, Math.min(1, Math.max(0, (t - burnt) / 0.2 + 0.5))));
      }
      b.hearth = false;
      // a drift log to sit on, silvered by the salt and settled into the sand, with the stub of a branch
      const gl = groundFor(b, gy), from = [-2.45, 1.35], to = [-1.5, -1.45];
      const lie = Array.from({ length: 12 }, (_, k) => { const t = k / 11, x = lerp(from[0], to[0], t) - 0.16 * Math.sin(t * Math.PI), z = lerp(from[1], to[1], t); return [x, gl(x, z) + 0.12 + 0.05 * Math.sin(t * 2.6 + 0.4), z]; });
      b.set(Surf.Wood, 0xb3a996);
      b.limb(lie, (t) => 0.235 - 0.075 * t + 0.05 * Math.exp(-((t - 0.62) ** 2) * 260) + 0.07 * Math.exp(-t * 14), 13, () => 1);
      b.limb([[0, 0, 0], [-0.1, 0.12, 0.02], [-0.17, 0.26, 0.06], [-0.19, 0.36, 0.12]].map((p) => p.map((v, m) => v + lie[7][m])), (t) => 0.075 - 0.035 * t, 7);
    } else {
      b.set(Surf.Stone, STONE);
      b.lathe(0, 0, [[0.62, -0.3], [0.5, 0.15], [0.3, by * 0.5], [0.34, by * 0.72], [0.62, by - 0.05], [0.66, by + 0.12], [0.54, by + 0.12], [0.4, by - 0.06], [0, by - 0.08]], 10, { flat: true, shade: () => 0.85 + r() * 0.25 });
      b.set(Surf.Paint, 0x2a211b);
      b.lathe(0, 0, [[0, by + 0.02], [0.5, by - 0.02]], 10);
      // a curved wall at its back keeps the wind off
      b.set(Surf.Stone, STONE);
      dryWall(b, gy, arc(2.15, -1.25, 1.25, 7), 1.5, { cope: true, thick: 0.55, top: (t) => 0.62 + 0.5 * Math.sin(t * Math.PI) });
    }
  });

  // ------------------------------------------------------------------ singing stones
  island.sites.chimes.forEach((c, i) => {
    const b = near(c.top.x, c.top.z), gy = h(c.top.x, c.top.z), H = c.top.y - gy;
    b.at(c.top.x, gy, c.top.z, c.yaw);
    b.set(Surf.Stone, [0x7d8288, 0x86807c, 0x797f80, 0x8a8783][i]);
    b.box(0, -0.6, 0, 0.98, H + 0.72, 0.6, { round: true, worn: true, jit: 0.09, taper: 0.72, tilt: 0.05, roll: (i - 1.5) * 0.045 });
    for (let k = 0; k < 5; k++) { const a = r() * 6.283; b.rock(Math.sin(a) * 0.72, -0.12, Math.cos(a) * 0.62, 0.35 + r() * 0.3, 0.3, 0.34); }
    // the carved mark, on both broad faces: spiral, waves, sun, branching tree
    b.set(Surf.Glow, 0x39464a); b.glow = 5 + i;
    const marks: [number, number][][] = i === 0 ? [Array.from({ length: 27 }, (_, k) => { const a = k * 0.52, q = 0.02 + k * 0.0105; return [Math.sin(a) * q, Math.cos(a) * q]; })]
      : i === 1 ? [-0.16, 0, 0.16].map((o) => Array.from({ length: 13 }, (_, k) => [(k / 12 - 0.5) * 0.54, o + 0.05 * Math.sin(k * 1.05)]))
        : i === 2 ? [Array.from({ length: 15 }, (_, k) => [Math.sin(k * 0.4488) * 0.12, Math.cos(k * 0.4488) * 0.12]), ...Array.from({ length: 8 }, (_, k): [number, number][] => [[Math.sin(k * 0.785) * 0.18, Math.cos(k * 0.785) * 0.18], [Math.sin(k * 0.785) * 0.28, Math.cos(k * 0.785) * 0.28]])]
          : [[[0, -0.32], [0, 0.3]], [[0, -0.12], [0.2, 0.06], [0.2, 0.2]], [[0, -0.12], [-0.2, 0.06], [-0.2, 0.2]], [[0, 0.04], [0.1, 0.14], [0.1, 0.28]], [[0, 0.04], [-0.1, 0.14], [-0.1, 0.28]]];
    const my = Math.min(H * 0.62, 1.75);
    for (const s of [-1, 1]) for (const line of marks) for (let k = 1; k < line.length; k++) {
      const P = ([u, v]: [number, number]) => { const y = my + v * 1.25, tp = 1 - 0.28 * ((y + 0.6) / (H + 0.72)); return [u * 1.1 * s - (i - 1.5) * 0.045 * (y + 0.6), y, s * 0.3 * tp + (y + 0.6) * 0.05]; };
      b.bar(P(line[k - 1]), P(line[k]), 0.026, 4);
    }
    colliders.push({ kind: 'cylinder', x: c.top.x, z: c.top.z, r: 0.55, y0: gy - 1, y1: c.top.y + 0.1 });
  });

  // ------------------------------------------------------------------ ruins
  /** Roofless cottage: four walls with door and window gaps and one gable still up */
  const shell = (b: Builder, y: number, cx: number, cz: number, w: number, d: number, wallH: number, gable: boolean, face: 1 | -1) => {
    const hx = w / 2, hz = d / 2, t = 0.62, sz = 0.42 * size, g = groundFor(b, y);
    const ragged = (seed: number) => (u: number) => 0.80 + 0.24 * Math.sin(u * 9 + seed) * Math.sin(u * 23 + seed * 2);
    const doorHole = (tt: number, yy: number) => Math.abs(tt - 0.5) * w < 0.62 && yy < 2.05;
    const winHole = (tt: number, yy: number) => Math.abs(Math.abs(tt - 0.5) * w - w * 0.3) < 0.38 && yy > 0.95 && yy < 1.85;
    const front = cz + hz * face, back = cz - hz * face;
    b.wall([[cx - hx, front], [cx + hx, front]], wallH, t, { size: sz, ground: g, top: ragged(1), hole: (tt, yy) => doorHole(tt, yy) || winHole(tt, yy) });
    b.wall([[cx - hx, back], [cx + hx, back]], wallH, t, { size: sz, ground: g, top: ragged(4), hole: winHole });
    b.wall([[cx - hx, cz - hz], [cx - hx, cz + hz]], wallH + (gable ? d * 0.4 : 0), t, { size: sz, ground: g, top: (u) => (gable ? (wallH + d * 0.4 * (1 - Math.abs(u - 0.5) * 2)) / (wallH + d * 0.4) : ragged(7)(u)) });
    b.wall([[cx + hx, cz - hz], [cx + hx, cz + hz]], wallH, t, { size: sz, ground: g, top: (u) => ragged(2)(u) * (0.72 + 0.4 * u) });
    wallBox(b, cx - hx, front, cx - 0.7, front, wallH * 0.85, t); wallBox(b, cx + 0.7, front, cx + hx, front, wallH * 0.85, t);
    wallBox(b, cx - hx, back, cx + hx, back, wallH * 0.85, t); wallBox(b, cx - hx, cz - hz, cx - hx, cz + hz, wallH, t); wallBox(b, cx + hx, cz - hz, cx + hx, cz + hz, wallH * 0.8, t);
    b.set(Surf.Stone, STONE);
    b.box(cx, g(cx, front) + 2.05, front, 1.7, 0.26, t * 1.05, { jit: 0.05 });
  };
  const board = (b: Builder, text: string[], w: number, hh: number, bg: string, fg: string, x: number, y: number, z: number, turn: number, tilt: number, font: string) => {
    const c = document.createElement('canvas'), k = 512;
    c.width = k; c.height = Math.round((k * hh) / w);
    const g = c.getContext('2d')!;
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '20,15,10'},${r() * 0.07})`; g.fillRect(r() * k, r() * c.height, 20 + r() * 160, 1 + r() * 2); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    text.forEach((s, i) => { g.font = font.replace('$', String(Math.round((c.height / text.length) * (i ? 0.3 : 0.62)))); g.fillText(s, k / 2, c.height * (text.length > 1 ? (i ? 0.78 : 0.38) : 0.53), k * 0.92); });
    for (let i = 0; i < 90; i++) { g.fillStyle = bg; g.globalAlpha = 0.5; g.fillRect(r() * k, r() * c.height, 2 + r() * 9, 1 + r() * 3); }
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const m = new THREE.MeshLambertMaterial({ map: tx }), geo = new THREE.BoxGeometry(w, hh, 0.05), q = new THREE.Mesh(geo, m);
    const [wx, wz] = b.world(x, z);
    q.position.set(wx, y, wz);
    q.rotation.set(tilt, turn, 0, 'YXZ');
    q.castShadow = q.receiveShadow = shadows;
    object.add(q);
    extra.push(tx, m, geo);
  };
  const boat = (b: Builder, x: number, y: number, z: number, L: number, W: number, D: number, turn: number, roll: number, hull: number, up: boolean) => {
    // clinker hull: rows of planks between stem and stern
    const c = Math.cos(turn), s = Math.sin(turn), cr = Math.cos(roll), sr = Math.sin(roll), n = 12, m = 6;
    const P = (i: number, j: number) => {
      const t = i / n, a = (j / m) * Math.PI, shape = Math.pow(Math.sin(Math.min(1, t * 1.12 + 0.06) * Math.PI), 0.55);
      let px = -Math.cos(a) * W * 0.5 * shape, py = -Math.sin(a) * D * (0.5 + 0.5 * shape) + Math.pow(Math.abs(t - 0.5) * 2, 3) * D * 0.35;
      if (up) py = -py;
      [px, py] = [px * cr - py * sr, px * sr + py * cr];
      const pz = (t - 0.5) * L;
      return [x + px * c + pz * s, y + py, z - px * s + pz * c];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      b.set(Surf.Wood, j === 0 || j === m - 1 ? 0xd8cfba : hull);
      b.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), 0.85 + r() * 0.25);
    }
  };

  /** A tyre round a dished disc. `ax` is the axle's direction, level */
  const wheel = (b: Builder, c: number[], ax: number[], R: number, tyre: number, rubber: number, disc: number) => {
    const n = 14, P = (k: number, rad: number, o = 0) => { const a = (k / n) * 6.2832, s = Math.sin(a) * rad, t = Math.cos(a) * rad; return [c[0] - ax[2] * t + ax[0] * o, c[1] + s, c[2] + ax[0] * t + ax[2] * o]; };
    b.set(Surf.Paint, rubber); for (let k = 0; k < n; k++) b.bar(P(k, R), P(k + 1, R), tyre, 7);
    b.set(Surf.Metal, disc); for (let k = 0; k < n; k++) for (const s of [-1, 1]) { const m = P(0, 0, s * 0.05); if (s > 0) b.tri(m, P(k, R * 0.86), P(k + 1, R * 0.86), k & 1 ? 0.8 : 1); else b.tri(m, P(k + 1, R * 0.86), P(k, R * 0.86), k & 1 ? 0.8 : 1); }
    b.bar([c[0] - ax[0] * 0.08, c[1], c[2] - ax[2] * 0.08], [c[0] + ax[0] * 0.08, c[1], c[2] + ax[2] * 0.08], R * 0.17, 8);
  };
  const make = {} as Record<Ruin['kind'], (b: Builder, q: Ruin, y: number) => void>;
  Object.assign(make, {
    slip(b: Builder, q: Ruin, y: number) {
      b.set(Surf.Wood, GREY_WOOD);
      const g = groundFor(b, y);
      for (const s of [-0.95, 0.95]) b.box(s, g(s, 0) - 0.5, 0, 0.13, 2.7, 0.13, { jit: 0.05 });
      board(b, ['INISHFAN', 'inis: an island.  fan: wait, stay.'], 2.3, 0.86, '#d9d2bd', '#1f3a4c', 0, y + 1.62, 0.09, q.yaw, 0, '700 $px Georgia, serif');
      // a stone slip running down into the water beside it
      const [lx, lz] = [island.sites.landing.position.x - q.position.x, island.sites.landing.position.z - q.position.z];
      void lx; void lz;
      const a = Math.atan2(q.position.x, q.position.z) - q.yaw; // out to sea, in the board's frame
      b.set(Surf.Stone, PALE);
      for (let k = 0; k < 11; k++) for (let e = -1; e <= 1; e++) {
        const d = 2.5 + k * 1.5, x = Math.sin(a) * d + Math.cos(a) * e * 1.02 - 2.6, z = Math.cos(a) * d - Math.sin(a) * e * 1.02;
        b.box(x, Math.max(g(x, z) - 0.25, -y - 1.6), z, 1.0, 0.5, 1.5, { jit: 0.06, turn: a, shade: 0.75 + r() * 0.35 });
      }
      colliders.push({ kind: 'box', x: q.position.x, z: q.position.z, hx: 1.1, hz: 0.12, yaw: q.yaw, y0: y - 1, y1: y + 2.1 });
    },
    lightyard(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y);
      b.set(Surf.Stone, STONE);
      dryWall(b, y, [[-3.2, -1.2], [0, -1.5], [3.2, -1.2]], 1.15, { cope: true });
      // washing line and a kettle on a stone
      b.set(Surf.Wood, GREY_WOOD);
      for (const x of [-2.6, 2.6]) b.bar([x, g(x, 0.6) - 0.3, 0.6], [x, g(x, 0.6) + 1.9, 0.6], 0.05, 5);
      b.set(Surf.Paint, 0xcfc8b6);
      b.bar([-2.6, g(-2.6, 0.6) + 1.8, 0.6], [0, g(0, 0.6) + 1.62, 0.6], 0.012, 3); b.bar([0, g(0, 0.6) + 1.62, 0.6], [2.6, g(2.6, 0.6) + 1.8, 0.6], 0.012, 3);
      b.set(Surf.Stone, STONE2); b.rock(0, -0.1, -0.7, 0.9, 0.62, 0.7);
      b.set(Surf.Metal, 0x3a3f42); b.lathe(0.1, -0.7, [[0.12, 0.5], [0.16, 0.6], [0.13, 0.74], [0.0, 0.8]], 9);
    },
    sheepfold(b: Builder, _q: Ruin, y: number) {
      b.set(Surf.Stone, STONE);
      dryWall(b, y, arc(9.6, 0.16, 6.12, 22), 1.25, { cope: true, top: (t) => 1 - 0.55 * Math.exp(-(((t - 0.36) * 14) ** 2)) });
      dryWall(b, y, arc(4.2, 2.6, 5.4, 7, 2.5, -2.5), 1.15, { cope: true });
      b.set(Surf.Stone, STONE2); b.rock(0, -0.1, -1.2, 1.1, 0.6, 0.8);
      b.set(Surf.Wood, GREY_WOOD);
      const g = groundFor(b, y);
      for (const e of [0.45, 0.8, 1.1]) b.bar([-1.65, g(-1.65, 9.5) + e, 9.5], [0.35, g(0.35, 10.9) + e * 0.96, 10.9], 0.045, 4);
      for (const u of [0.06, 0.94]) { const x = -1.65 + 2 * u, z = 9.5 + 1.4 * u; b.bar([x, g(x, z) - 0.3, z], [x, g(x, z) + 1.3, z], 0.06, 5); }
    },
    chapel(b: Builder, _q: Ruin, y: number) {
      b.set(Surf.Stone, PALE);
      const w = 6.4, d = 11, g = groundFor(b, y), sz = 0.46 * size;
      for (const s of [-1, 1]) {
        b.wall([[(s * w) / 2, -d / 2], [(s * w) / 2, d / 2]], 3.0, 0.75, { size: sz, ground: g, top: (t) => (s < 0 ? 0.92 - 0.5 * t : 0.5 + 0.42 * Math.sin(t * 7)), hole: (_t, yy, m) => yy > 1 && yy < 2.3 && (Math.abs(m - 3) < 0.28 || Math.abs(m - 7.6) < 0.28) });
        wallBox(b, (s * w) / 2, -d / 2, (s * w) / 2, d / 2, s < 0 ? 1.9 : 1.8, 0.8);
      }
      // east gable stands whole, with its lancet
      b.wall([[-w / 2, -d / 2], [w / 2, -d / 2]], 6.2, 0.8, { size: sz, ground: g, top: (t) => (3 + 3.2 * (1 - Math.abs(t - 0.5) * 2)) / 6.2, hole: (t, yy) => Math.abs(t - 0.5) * w < 0.36 * (yy > 3.1 ? Math.max(0, (3.9 - yy) / 0.8) : 1) && yy > 1.3 && yy < 3.9 });
      b.wall([[-w / 2, d / 2], [w / 2, d / 2]], 3.2, 0.8, { size: sz, ground: g, top: (t) => 0.9 - 0.4 * t, hole: (t, yy) => Math.abs(t - 0.5) * w < 0.7 && yy < 2.2 });
      wallBox(b, -w / 2, -d / 2, w / 2, -d / 2, 4.5, 0.85); wallBox(b, -w / 2, d / 2, -0.8, d / 2, 2.4, 0.85); wallBox(b, 0.8, d / 2, w / 2, d / 2, 1.8, 0.85);
      b.set(Surf.Stone, STONE); b.box(0, g(0, -4) - 0.1, -4, 1.7, 0.95, 0.8, { jit: 0.04 });
      for (let k = 0; k < 9; k++) b.rock((r() - 0.5) * 9, -0.12, (r() - 0.5) * 13, 0.5 + r() * 0.6, 0.4, 0.5);
    },
    bench(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y);
      b.set(Surf.Stone, STONE);
      for (const s of [-1.05, 1.05]) b.box(s, g(s, 0) - 0.3, 0, 0.42, 0.72, 0.5, { jit: 0.1, round: true, worn: true });
      b.set(Surf.Wood, 0x9b8a6d);
      b.box(0, g(0, 0) + 0.42, 0, 3.0, 0.1, 0.46, { jit: 0.02 });
      b.set(Surf.Stone, STONE2); b.rock(-2.3, -0.1, -0.3, 0.9, 0.7, 0.8);
    },
    hermitage(b: Builder, _q: Ruin, y: number) {
      const hut = (cx: number, cz: number, R: number, H: number, face: number) => {
        const g = groundFor(b, y), rows = Math.round(11 / size);
        for (let k = 0; k < rows; k++) {
          const t = k / rows, rad = R * Math.sqrt(1 - Math.pow(t, 2.1)), n = Math.max(5, Math.round((rad * 6.283) / (0.44 * size)));
          for (let i = 0; i < n; i++) {
            const a = ((i + (k % 2) * 0.5) / n) * 6.283, da = Math.atan2(Math.sin(a - face), Math.cos(a - face));
            if (t < 0.45 && Math.abs(da) * rad < 0.48) continue;
            b.set(Surf.Stone, STONE);
            const x = cx + Math.sin(a) * rad, z = cz + Math.cos(a) * rad;
            b.box(x, g(cx, cz) - 0.2 + t * H + (r() - 0.5) * 0.03, z, (0.42 + r() * 0.16) * size, (H / rows) * 1.12, 0.58 + r() * 0.1, { jit: 0.19, turn: a + (r() - 0.5) * 0.16, tilt: 0.06, shade: 0.62 + r() * 0.56, round: true, worn: true });
          }
        }
        // the lintel over the low door, and one stone on the crown
        b.set(Surf.Stone, STONE2); b.box(cx + Math.sin(face) * R * 0.93, g(cx, cz) - 0.2 + 0.45 * H, cz + Math.cos(face) * R * 0.93, 1.45, 0.24, 0.6, { jit: 0.08, turn: face, round: true, worn: true });
        b.rock(cx, g(cx, cz) + H * 0.93, cz, 0.6, 0.28, 0.55);
        b.set(Surf.Paint, 0x0b0c0d);
        b.lathe(cx, cz, [[R * 0.8, g(cx, cz) - 0.2], [R * 0.72, H * 0.5], [R * 0.3, H * 0.86], [0, H * 0.9]].map(([a, q]) => [a, q + 0]) as [number, number][], 10);
        const [wx, wz] = b.world(cx, cz);
        colliders.push({ kind: 'cylinder', x: wx, z: wz, r: R + 0.15, y0: y - 1, y1: y + H * 0.86 });
      };
      hut(-3.4, -1.2, 2.5, 3.3, 0.5); hut(3.2, -2.6, 2.05, 2.8, -0.4);
      b.set(Surf.Stone, PALE);
      b.box(0, -0.4, 2.6, 0.6, 2.1, 0.2, { jit: 0.05, roll: 0.06, round: true, worn: true }); b.box(0.02, 1.02, 2.6, 0.98, 0.24, 0.21, { jit: 0.05, roll: 0.06, round: true, worn: true });
    },
    stern(b: Builder, q: Ruin, y: number) {
      const g = groundFor(b, y);
      b.set(Surf.Wood, 0x4e4335);
      for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
        const z = -1.2 - k * 0.85, w = 1.15 - k * 0.06;
        b.bar([s * w, g(s * w, z) - 0.3, z], [s * (w + 0.28), g(s * w, z) + 0.75 + r() * 0.6 - k * 0.07, z + 0.05], 0.075, 5, 0.045);
      }
      b.bar([0, g(0, -0.8) + 0.02, -0.8], [0.1, g(0, -5.6) + 0.02, -5.8], 0.11, 6);
      b.set(Surf.Wood, 0x35507a);
      b.box(0, g(0, 0) - 0.35, -0.35, 2.5, 1.3, 0.09, { tilt: -0.28, jit: 0.03 });
      board(b, ['MARGARET ANN'], 2.3, 0.46, '#1f4f8a', '#f7f2e4', 0, y + g(0, 0) + 0.56, -0.14, q.yaw, -0.28, '700 $px Georgia, serif');
    },
    village(_b: Builder, q: Ruin, y: number) { raise(q, y); },
    doorframe(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y);
      b.set(Surf.Stone, STONE);
      const top = (t: number) => 0.32 + 0.5 * Math.pow(Math.abs(t - 0.5) * 2, 3) + 0.14 * Math.sin(t * 17);
      dryWall(b, y, [[-3.8, 0], [-0.75, 0]], 1.5, { top: (t) => 0.3 + 0.25 * t }); dryWall(b, y, [[0.75, 0], [3.8, 0]], 1.5, { top: (t) => 0.55 - 0.2 * t });
      dryWall(b, y, [[-3.8, -5], [3.8, -5]], 1.6, { top }); dryWall(b, y, [[-3.8, -5], [-3.8, 0]], 1.6, { top }); dryWall(b, y, [[3.8, -5], [3.8, 0]], 1.6, { top });
      // the only thing still upright
      b.set(Surf.Wood, 0xa89878);
      for (const s of [-0.62, 0.62]) b.box(s, g(s, 0) - 0.2, 0, 0.17, 2.45, 0.2, { jit: 0.03 });
      b.box(0, g(0, 0) + 2.2, 0, 1.62, 0.2, 0.24, { jit: 0.04 });
      b.set(Surf.Paint, 0x3b3a38);
      for (let k = 0; k < 9; k++) { b.box(0.62, g(0.62, 0) + 0.62 + k * 0.085, 0.105, 0.11, 0.012, 0.012); b.box(0.62, g(0.62, 0) + 0.42, 0.105, 0.07, 0.012, 0.012); }
      const [cx, cz] = b.world(0, 0);
      void cx; void cz;
    },
    cairn(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y);
      b.set(Surf.Stone, STONE);
      for (let k = 0; k < 60 / size; k++) {
        const t = k / (60 / size), a = k * 2.4, rad = 1.35 * (1 - t * 0.92);
        b.rock(Math.sin(a) * rad, g(0, 0) - 0.15 + t * 2.1, Math.cos(a) * rad, 0.75 - 0.25 * t, 0.5, 0.65 - 0.2 * t, 0.7 + r() * 0.5);
      }
      const [wx, wz] = b.world(0, 0);
      colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 1.4, y0: y - 1, y1: y + 1.5 });
    },
    boathouse(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y);
      b.set(Surf.Stone, STONE); dryWall(b, y, [[-3.4, 3], [-3.4, -3], [3.4, -3], [3.4, 1]], 1.3, { top: (t) => 0.8 + 0.25 * Math.sin(t * 13) });
      boat(b, -0.9, g(-0.9, 0) + 0.15, 0, 5.4, 1.5, 0.75, 0.14, 0, 0x2a2d2f, true);
      boat(b, 1.9, g(1.9, 0.4) + 0.62, 0.6, 4.6, 1.5, 0.7, -0.35, 0.42, 0x3a6f87, false);
      b.set(Surf.Wood, GREY_WOOD); b.bar([-3.1, g(-3.1, 2) + 0.05, 2.2], [-3.0, g(-3, -2) + 1.7, -2.6], 0.045, 5);
      const [wx, wz] = b.world(-0.9, 0);
      colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 1.1, y0: y - 1, y1: y + 0.8 });
    },
    well(b: Builder, _q: Ruin, y: number) {
      b.set(Surf.Stone, STONE); dryWall(b, y, arc(1.15, 0, 6.283, 12), 0.85, { thick: 0.36, cope: false, size: 0.3 });
      b.set(Surf.Paint, 0x0d2026); b.lathe(0, 0, [[1.0, 0.42], [0, 0.42]], 12);
      b.set(Surf.Wood, GREY_WOOD);
      for (const s of [-1.15, 1.15]) b.bar([s, -0.2, 0], [s, 2.0, 0], 0.07, 6);
      b.bar([-1.3, 1.92, 0], [1.3, 1.92, 0], 0.08, 7);
      b.set(Surf.Wood, 0xb39a68); b.bar([0.2, 1.9, 0], [0.2, 1.05, 0.05], 0.02, 4);
      // a holy well: a niche with its cross slab, white quartz, cups, and rags tied for favours asked
      const g = groundFor(b, y);
      b.set(Surf.Stone, STONE2); for (const s of [-0.75, 0.75]) b.box(s, g(s, -1.75) - 0.3, -1.75, 0.45, 1.75, 0.6, { jit: 0.09, round: true });
      b.box(0, g(0, -1.75) + 1.35, -1.75, 2.3, 0.34, 0.75, { jit: 0.08, round: true }); b.box(0, g(0, -1.9) - 0.2, -1.95, 1.2, 1.6, 0.18, { jit: 0.03, round: true });
      b.set(Surf.Paint, 0x4a4642); b.box(0, g(0, -1.9) + 0.35, -1.85, 0.07, 0.78, 0.02); b.box(0, g(0, -1.9) + 0.82, -1.85, 0.46, 0.07, 0.02);
      b.set(Surf.Paint, 0xf3f0e8); for (let k = 0; k < 22; k++) { const a = 0.5 + (k / 22) * 5.3, R = 1.75 + r() * 0.25, x = Math.sin(a) * R, z = Math.cos(a) * R; if (z < -1.2 && Math.abs(x) < 1.2) continue; b.rock(x, g(x, z) - 0.06, z, 0.15 + r() * 0.11, 0.12, 0.15); }
      for (let k = 0; k < 16; k++) { const x = -1.2 + (k / 15) * 2.4, l = 0.22 + r() * 0.3, e = (r() - 0.5) * 0.16; if (Math.abs(x - 0.2) < 0.12) continue; b.set(Surf.Paint, [0xc8322b, 0xf0ead8, 0x2f6fb0, 0xe2a530, 0x3f8f52, 0xd77a9c][k % 6]); b.quad([x - 0.035, 1.9, 0.09], [x + 0.035, 1.9, 0.09], [x + 0.045 + e, 1.9 - l, 0.12], [x - 0.03 + e, 1.9 - l, 0.12]); }
      b.set(Surf.Metal, 0x4a5258); b.lathe(0.2, 0.05, [[0.12, 0.78], [0.17, 1.06], [0.15, 1.06], [0.1, 0.8]], 8);
    },
    stones(b: Builder, _q: Ruin, y: number) {
      const n = 9, g = groundFor(b, y);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 6.283 + (r() - 0.5) * 0.12, R = 8.6 + (r() - 0.5) * 0.8, x = Math.sin(a) * R, z = Math.cos(a) * R, H = k === 0 ? 3.9 : 1.5 + r() * 1.7;
        b.set(Surf.Stone, k % 3 ? STONE2 : STONE);
        if (k === 5) { b.box(x, g(x, z) - 0.2, z, 0.9, 0.55, 2.7, { jit: 0.14, turn: a + 0.6 }); continue; }
        b.box(x, g(x, z) - 0.7, z, 0.95 + r() * 0.4, H + 0.7, 0.45 + r() * 0.2, { round: true, worn: true, jit: 0.13, turn: a, taper: 0.66, tilt: (r() - 0.5) * 0.2, roll: (r() - 0.5) * 0.16 });
        const [wx, wz] = b.world(x, z);
        colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.55, y0: y - 2, y1: y + g(x, z) + H * 0.95 });
      }
    },
    towerhouse(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y), S = 4.1, H = 12.5, sz = 0.62 * size;
      b.set(Surf.Stone, PALE);
      const side = (a: [number, number], c: [number, number], top: (t: number) => number, dr: boolean) => {
        b.wall([a, c], H, 1.15, { size: sz, ground: g, top, hole: (t, yy) => (dr && Math.abs(t - 0.5) * S * 2 < 0.75 && yy < 2.3) || (Math.abs(t - 0.38) * S * 2 < 0.2 && ((yy > 4 && yy < 5.3) || (yy > 8 && yy < 9.2))) });
      };
      side([-S, S], [S, S], (t) => 0.98 - 0.36 * t - 0.05 * Math.sin(t * 30), true);
      side([-S, -S], [S, -S], (t) => 0.99 - 0.12 * Math.sin(t * 5) - 0.06 * Math.sin(t * 31), false);
      side([-S, -S], [-S, S], (t) => 0.97 + 0.04 * Math.sign(Math.sin(t * 28)), false);
      side([S, -S], [S, S], (t) => 0.86 - 0.5 * Math.pow(t, 0.7) - 0.05 * Math.sin(t * 27), false);
      wallBox(b, -S, S, -0.8, S, H * 0.8, 1.2); wallBox(b, 0.8, S, S, S, H * 0.6, 1.2);
      wallBox(b, -S, -S, S, -S, H * 0.85, 1.2); wallBox(b, -S, -S, -S, S, H * 0.95, 1.2); wallBox(b, S, -S, S, S, H * 0.4, 1.2);
      b.set(Surf.Stone, STONE);
      for (let k = 0; k < 16; k++) { const a = r() * 6.283, d = 5.5 + r() * 3; b.rock(Math.sin(a) * d, g(Math.sin(a) * d, Math.cos(a) * d) - 0.15, Math.cos(a) * d, 0.6 + r() * 0.9, 0.6, 0.7); }
    },
    graveyard(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y);
      b.set(Surf.Stone, STONE); dryWall(b, y, arc(10.2, 0.14, 6.14, 20), 0.95, { cope: true, top: (t) => 0.92 + 0.12 * Math.sin(t * 40) });
      for (let k = 0; k < 13; k++) {
        const x = -5.4 + (k % 5) * 2.7 + (r() - 0.5) * 0.5, z = -4.6 + Math.floor(k / 5) * 3.1 + (r() - 0.5) * 0.4;
        if ((Math.abs(x) < 1.2 && z > 0) || Math.hypot(x - 5.4, z + 4.6) < 3.9) continue;
        b.set(Surf.Stone, k % 2 ? PALE : STONE2);
        b.box(x, g(x, z) - 0.35, z, 0.62, 1.1 + r() * 0.45, 0.17, { round: true, worn: true, jit: 0.07, taper: 0.88, tilt: (r() - 0.5) * 0.25, roll: (r() - 0.5) * 0.2, turn: (r() - 0.5) * 0.2 });
      }
      highCross(b, 0, g(0, 3.4), 3.4);
      const [wx, wz] = b.world(0, 3.4);
      colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.6, y0: y - 1, y1: y + 3.4 });
      roundTower(b, y, 5.4, -4.6);
      const stand = (x: number, z: number, tx: number, tz: number): Stand => { const [px, pz] = b.world(x, z), [qx, qz] = b.world(tx, tz); return { x: px, y: h(px, pz), z: pz, yaw: Math.atan2(qx - px, qz - pz) }; };
      spots.cross = stand(0, 5.8, 0, 3.4); spots.tower = stand(1.4, -1.2, 5.4, -4.6);
    },
  });
  /** The monks' tower: bell-house, treasury and seamark, its door well out of reach. */
  const roundTower = (b: Builder, y: number, x: number, z: number) => {
    const g = groundFor(b, y)(x, z), H = 25, R0 = 2.45, R1 = 1.86, rad = (t: number) => lerp(R0, R1, t), low = ctx.quality === 'low', seg = low ? 18 : 32;
    b.set(Surf.Stone, STONE2); b.lathe(x, z, [[R0 + 0.42, g - 1.2], [R0 + 0.42, g + 0.18], [R0 + 0.22, g + 0.2], [R0 + 0.22, g + 0.5], [R0, g + 0.52]], seg);
    b.set(Surf.Wash, 0xa9a397);
    b.lathe(x, z, Array.from({ length: 9 }, (_, k) => [rad(k / 8), g + 0.5 + (H * k) / 8] as [number, number]), seg, { shade: (h, a) => 0.94 + 0.07 * Math.sin(h * 0.9 + a * 2) });
    // cornice and a cap of cut stone
    b.set(Surf.Stone, PALE); b.lathe(x, z, [[R1, g + H + 0.42], [R1 + 0.2, g + H + 0.5], [R1 + 0.2, g + H + 0.72], [R1 + 0.08, g + H + 0.74]], seg);
    b.set(Surf.Wash, 0x9c968a); b.lathe(x, z, [[R1 + 0.08, g + H + 0.74], [R1 * 0.66, g + H + 2.2], [R1 * 0.3, g + H + 3.6], [0.05, g + H + 4.6]], seg);
    b.set(Surf.Stone, PALE); b.lathe(x, z, [[0.16, g + H + 4.35], [0.2, g + H + 4.55], [0, g + H + 4.8]], 8);
    /** An opening with dressed stones round it: `a` round the tower, pointed or flat on top */
    const slit = (a: number, at: number, w: number, h: number, peak: boolean) => {
      const k = rad((at - 0.5) / H) + 0.015, s = Math.sin(a), c = Math.cos(a), P = (u: number, v: number, d: number) => [x + s * (k + d) + c * u, g + at + v, z + c * (k + d) - s * u];
      b.set(Surf.Lime, 0x0c0c0d); b.quad(P(-w / 2, 0, 0.03), P(w / 2, 0, 0.03), P(w / 2, h, 0.03), P(-w / 2, h, 0.03)); if (peak) b.tri(P(-w / 2, h, 0.03), P(w / 2, h, 0.03), P(0, h + w * 0.8, 0.03));
      b.set(Surf.Stone, PALE);
      for (const e of [-1, 1]) for (let q = 0; q < Math.max(2, Math.round(h / 0.42)); q++) { const n = Math.max(2, Math.round(h / 0.42)), p = P(e * (w / 2 + (q % 2 ? 0.1 : 0.15)), (h * q) / n, -0.06); b.box(p[0], p[1], p[2], q % 2 ? 0.2 : 0.3, (h / n) * 0.97, 0.26, { round: true, jit: 0.04, turn: a, shade: 0.9 + r() * 0.2 }); }
      const l = P(0, h + (peak ? w * 0.55 : 0), -0.06), i = P(0, -0.16, -0.05); b.box(l[0], l[1], l[2], w + (peak ? 0.2 : 0.5), 0.26, 0.28, { round: true, jit: 0.04, turn: a }); b.box(i[0], i[1], i[2], w + 0.4, 0.17, 0.32, { round: true, jit: 0.03, turn: a });
    };
    // the door looks toward the cross
    const da = Math.atan2(-x, 3.4 - z);
    slit(da, 3.1, 0.72, 1.75, false);
    slit(da + 1.9, 8.6, 0.34, 0.8, true); slit(da - 1.6, 13.2, 0.34, 0.8, false); slit(da + 0.4, 17.6, 0.34, 0.8, true);
    for (let q = 0; q < 4; q++) slit(da + 0.78 + q * 1.5708, 22.6, 0.52, 1.25, true);
    // a ladder, for whoever is trusted with it
    { const s = Math.sin(da), c = Math.cos(da), L = (u: number, t: number) => [x + s * lerp(R0 + 1.25, R0 + 0.08, t) + c * u, g + lerp(-0.15, 3.55, t), z + c * lerp(R0 + 1.25, R0 + 0.08, t) - s * u];
      b.set(Surf.Wood, GREY_WOOD); for (const u of [-0.24, 0.24]) b.bar(L(u, 0), L(u, 1), 0.04, 5); for (let q = 1; q < 11; q++) b.bar(L(-0.24, q / 11), L(0.24, q / 11), 0.025, 4); }
    const [wx, wz] = b.world(x, z);
    colliders.push({ kind: 'cylinder', x: wx, z: wz, r: R0 + 0.3, y0: y - 2, y1: y + g + H + 2 });
  };
  /** A high cross: a ringed head on a tall shaft, every face of it carved in panels. Its faces look along z. */
  const highCross = (b: Builder, x: number, g: number, z: number) => {
    const S = (w: number, h: number, d: number, cx: number, cy: number, cz: number, o = {}) => b.box(x + cx, g + cy, z + cz, w, h, d, { jit: 0.012, ...o });
    b.set(Surf.Stone, 0x9b978d); S(1.55, 0.95, 1.3, 0, -0.3, 0, { round: true, worn: true, taper: 0.74, jit: 0.04 });
    b.set(Surf.Stone, 0xb5b0a3);
    S(0.58, 2.75, 0.36, 0, 0.6, 0, { round: true, taper: 0.84 }); S(0.44, 1.35, 0.32, 0, 3.2, 0, { round: true }); S(1.72, 0.44, 0.32, 0, 3.52, 0, { round: true });
    for (const e of [-1, 1]) S(0.2, 0.56, 0.36, e * 0.84, 3.46, 0, { round: true });
    // the ring, square in section, set back a little
    const n = 28, P = (k: number, R: number, d: number) => { const a = (k / n) * Math.PI * 2; return [x + Math.sin(a) * R, g + 3.74 + Math.cos(a) * R, z + d]; };
    for (let k = 0; k < n; k++) for (const [R0, d0, R1, d1] of [[0.56, 0.1, 0.74, 0.1], [0.74, 0.1, 0.74, -0.1], [0.74, -0.1, 0.56, -0.1], [0.56, -0.1, 0.56, 0.1]]) b.quad(P(k, R0, d0), P(k, R1, d1), P(k + 1, R1, d1), P(k + 1, R0, d0), 0.92);
    // the little house on top
    b.set(Surf.Stone, 0xa39e92); S(0.52, 0.26, 0.4, 0, 4.5, 0, { round: true }); for (const e of [-1, 1]) b.quad([x - 0.3, g + 4.76, z + e * 0.24], [x + 0.3, g + 4.76, z + e * 0.24], [x + 0.22, g + 5.02, z], [x - 0.22, g + 5.02, z]);
    for (const e of [-1, 1]) b.tri([x + e * 0.27, g + 4.76, z - 0.22], [x + e * 0.27, g + 4.76, z + 0.22], [x + e * 0.22, g + 5.02, z]);
    // panels: a raised border round a row of little figures, on both faces
    for (const f of [-1, 1]) {
      const strip = (cx: number, cy: number, w: number, h: number, d: number) => S(w, h, 0.05, cx, cy, f * d, {});
      const people = (cy: number, d: number, k: number, h: number, w: number) => { for (let i = 0; i < k; i++) { const cx = (i - (k - 1) / 2) * w; S(w * 0.62, h * 0.62, 0.05, cx, cy, f * d, { taper: 0.72, round: true }); S(w * 0.4, h * 0.27, 0.055, cx, cy + h * 0.64, f * d, { round: true, worn: true }); } };
      b.set(Surf.Stone, 0xbeb9ac);
      [0.72, 1.34, 1.94, 2.52].forEach((cy, i) => { const w = 0.5 - i * 0.022, d = 0.185 - i * 0.008; strip(0, cy, w, 0.045, d); people(cy + 0.09, d - 0.008, 3 - (i % 2), 0.42, 0.145); });
      strip(0, 3.1, 0.44, 0.05, 0.165);
      for (const e of [-1, 1]) { strip(e * 0.24, 0.66, 0.035, 2.45, 0.172); people(3.56, 0.155, 1, 0.36, 0.2); }
      // arms out in the middle of the head, bosses round it
      S(0.62, 0.075, 0.055, 0, 3.78, f * 0.16); 
      for (const [px, py] of [[-0.62, 3.74], [0.62, 3.74], [0, 4.32], [0, 3.22], [-0.46, 4.2], [0.46, 4.2], [-0.46, 3.28], [0.46, 3.28]]) S(0.13, 0.13, 0.06, px, py - 0.065, f * (Math.abs(px) === 0.46 ? 0.1 : 0.16), { round: true, worn: true });
    }
  };
  /** A thatched house, whitewashed, with a half-door. Front is +z. */
  const thatched = (b: Builder, y: number, w: number, d: number, id: number, trim: number, doors: number[], wash = 0xf2eee2) => {
    const g = groundFor(b, y), y0 = Math.min(g(-w / 2, d / 2), g(w / 2, d / 2), g(-w / 2, -d / 2), g(w / 2, -d / 2)) - 0.4, G = g(0, d / 2), y1 = G + 2.25, yr = y1 + d * 0.48;
    b.set(Surf.Lime, wash);
    b.box(0, y0, 0, w, y1 - y0, d);
    for (const s of [-1, 1]) b.tri([(s * w) / 2, y1, -d / 2], [(s * w) / 2, y1, d / 2], [(s * w) / 2, yr - 0.1, 0]);
    // a band of tar and grit where the rain splashes
    b.set(Surf.Lime, 0x4b4a48); b.box(0, y0 - 0.02, 0, w + 0.05, G + 0.28 - y0, d + 0.05);
    // roof: a thick rounded coat, roped down
    const rib = (e: number, lift: number): [number, number][] => Array.from({ length: 13 }, (_, i) => { const u = (i / 12) * 2 - 1, z = u * (d / 2 + e); return [z, lift + y1 - 0.18 + (yr - y1 + 0.42) * (1 - Math.pow(Math.abs(u), 1.35))]; });
    b.set(Surf.Thatch, 0xd9b766); b.thatch(rib(0.42, 0), -w / 2 - 0.16, w / 2 + 0.16);
    b.set(Surf.Thatch, 0x8d7038);
    const R = rib(0.42, 0), under = rib(0.2, -0.32);
    for (const e of [0, 12]) b.quad([-w / 2 - 0.16, R[e][1] - 0.1, R[e][0]], [w / 2 + 0.16, R[e][1] - 0.1, R[e][0]], [w / 2 + 0.16, under[e][1], under[e][0]], [-w / 2 - 0.16, under[e][1], under[e][0]], 0.6);
    // the coat ends in a fat soft roll all the way round, with loose straw hanging from it
    const nx = 10, sagAt = (X: number) => -0.05 * Math.sin(((X + w / 2) / w) * Math.PI);
    b.set(Surf.Thatch, 0xc7a253);
    for (const s of [-1, 1]) {
      const Zr = s * (d / 2 + 0.34), Yr = R[0][1] - 0.02;
      b.roll(Array.from({ length: nx + 1 }, (_, k) => { const X = -w / 2 - 0.2 + (k / nx) * (w + 0.4); return [X, Yr + sagAt(X) + (r() - 0.5) * 0.03, Zr]; }), 0.17);
      b.roll(R.map(([z, yy], k) => [s * (w / 2 + 0.10), yy - 0.10 + (r() - 0.5) * 0.02, k === 0 ? z + 0.1 : k === 12 ? z - 0.1 : z]), 0.17);
      const hang = (x: number, yy: number, z: number, ax: number, az: number) => { const L = 0.05 + r() * r() * 0.17, q = 0.010 + r() * 0.012, sk = (r() - 0.5) * 0.08; b.tri([x - ax * q, yy, z - az * q], [x + ax * q, yy, z + az * q], [x + ax * sk + az * 0.03 * s, yy - L, z + az * sk + ax * 0.05 * s], 0.72 + r() * 0.45); };
      if (size < 1.5) {
        for (let X = -w / 2 - 0.2; X < w / 2 + 0.2; X += 0.045) hang(X, Yr + sagAt(X) - 0.10, Zr + s * (0.02 + r() * 0.10), 1, 0);
        for (let k = 0; k < 12; k++) for (let u = 0; u < 1; u += 0.2) hang(s * (w / 2 + 0.14 + r() * 0.08), R[k][1] + (R[k + 1][1] - R[k][1]) * u - 0.2, R[k][0] + (R[k + 1][0] - R[k][0]) * u, 0, 1);
      }
    }
    b.set(Surf.Paint, 0xd8bf86);
    if (size < 1.5) {
      // straw ropes, sunk into the coat, pegged under the eaves
      const m = Math.round(w / 1.25);
      for (let k = 0; k <= m; k++) { const X = -w / 2 + 0.25 + (k / m) * (w - 0.5); for (let i = 0; i < 12; i++) b.bar([X, R[i][1] + sagAt(X) - 0.002, R[i][0]], [X, R[i + 1][1] + sagAt(X) - 0.002, R[i + 1][0]], 0.011, 3); }
    }
    b.set(Surf.Thatch, 0xb8924a); b.thatch(Array.from({ length: 7 }, (_, i) => { const u = i / 3 - 1; return [u * 0.55, yr + 0.30 - 0.30 * u * u] as [number, number]; }), -w / 2 - 0.2, w / 2 + 0.2, 0.05);
    if (size < 1.5) {
      // the ridge is cut in scallops and pinned with crossed hazel rods
      const rh = (z: number) => y1 - 0.18 + (yr - y1 + 0.42) * (1 - Math.pow(Math.abs(z) / (d / 2 + 0.42), 1.35)), n = Math.round((w + 0.3) / 0.52), sw = (w + 0.3) / n;
      for (const s of [-1, 1]) {
        for (let k = 0; k < n; k++) {
          const X = -w / 2 - 0.15 + (k + 0.5) * sw, lift = sagAt(X) + 0.055, P = [[X, rh(0.4) + lift + 0.05, s * 0.4]];
          for (let q = 0; q <= 6; q++) { const a = (q / 6) * Math.PI * s, z = 0.52 + 0.24 * Math.abs(Math.sin(a)); P.push([X - Math.cos(a) * s * sw * 0.5, rh(z) + lift, s * z]); }
          b.set(Surf.Thatch, 0xc29b4e); b.straw(P, [0, 0.78, s * 0.62], 0.92 + r() * 0.14);
        }
        b.set(Surf.Wood, 0x7a5a34);
        const rod = (x0: number, z0: number, x1: number, z1: number) => b.bar([x0, rh(z0) + sagAt(x0) + 0.10, s * z0], [x1, rh(z1) + sagAt(x1) + 0.10, s * z1], 0.012, 3);
        for (let k = 0; k < n; k++) { const x = -w / 2 - 0.15 + k * sw; rod(x, 0.26, x + sw, 0.50); rod(x, 0.50, x + sw, 0.26); }
      }
    }
    for (const s of [-1, 1]) {
      const X = s * (w / 2 - 0.5), two = s < 0 && size < 1.5, mouth = b.chimney(X, yr - 0.5, yr + 1.0, 0, two ? 0.92 : 0.8, 0.75, Surf.Lime, 0xeae5d8, two ? 2 : 1);
      if (s < 0) { const [sx, sz] = b.world(X - (two ? 0.202 : 0), 0); smokes.push([sx, y + mouth, sz, id]); }
    }
    const Z = d / 2;
    for (const X of doors) {
      const gd = g(X, Z);
      b.set(Surf.Paint, 0x0d0a08); b.quad([X - 0.48, gd, Z + 0.03], [X + 0.48, gd, Z + 0.03], [X + 0.48, gd + 1.95, Z + 0.03], [X - 0.48, gd + 1.95, Z + 0.03]);
      b.pane([X - 0.40, gd + 1.08, Z + 0.04], [X + 0.40, gd + 1.08, Z + 0.04], [X + 0.40, gd + 1.84, Z + 0.04], [X - 0.40, gd + 1.84, Z + 0.04], id, true);
      b.set(Surf.Wood, trim);
      for (let k = 0; k < 5; k++) b.box(X - 0.38 + k * 0.19, gd + 0.04, Z + 0.07, 0.18, 1.0, 0.07, { shade: 0.88 + r() * 0.24 });
      b.box(X, gd + 1.02, Z + 0.09, 1.0, 0.09, 0.13);
      // the upper half stands open against the wall
      for (let k = 0; k < 4; k++) b.box(X + 0.70 + k * 0.2, gd + 1.12, Z + 0.10 + k * 0.035, 0.19, 0.80, 0.06, { shade: 0.88 + r() * 0.24, turn: -0.17 });
      b.set(Surf.Lime, 0xf4f0e4); for (const s of [-1, 1]) b.box(X + s * 0.54, gd, Z + 0.04, 0.12, 2.05, 0.12); b.box(X, gd + 1.95, Z + 0.04, 1.2, 0.13, 0.12);
      b.set(Surf.Stone, PALE); b.box(X, gd - 0.3, Z + 0.45, 1.5, 0.4, 0.8, { jit: 0.05, round: true });
    }
    const wins: [number, number][] = [];
    for (let X = -w / 2 + 1.35; X <= w / 2 - 1.2; X += 1.0) if (doors.every((q) => (X < q ? q - X > 1.15 : X - q > 2.0)) && wins.every((q) => Math.abs(q[0] - X) > 1.9)) wins.push([X, 1]);
    for (const X of [-w * 0.28, w * 0.28]) wins.push([X, -1]);
    for (const [X, s] of wins) {
      const gw = Math.min(G + 0.12, Math.max(G - 0.2, g(X, s * Z))), W = 0.42, f = (a: number, q: number, e: number) => [X + a * s, gw + q, s * (Z + e)];
      b.pane(f(-W, 0.92, 0.03), f(W, 0.92, 0.03), f(W, 1.80, 0.03), f(-W, 1.80, 0.03), id);
      b.set(Surf.Paint, trim);
      const bar = (a0: number, a1: number, q0: number, q1: number, e = 0.06) => b.quad(f(a0, q0, e), f(a1, q0, e), f(a1, q1, e), f(a0, q1, e));
      bar(-0.02, 0.02, 0.92, 1.80); bar(-W, W, 1.34, 1.38); bar(-W - 0.09, -W, 0.86, 1.88); bar(W, W + 0.09, 0.86, 1.88); bar(-W - 0.09, W + 0.09, 1.80, 1.89);
      b.box(X, gw + 0.80, s * (Z + 0.07), 1.15, 0.08, 0.2);
      if (s > 0) { b.set(Surf.Wood, 0x6a4b30); b.box(X, gw + 0.60, Z + 0.17, 0.95, 0.19, 0.22); for (let k = 0; k < 9; k++) { b.set(Surf.Paint, [0xd23b2c, 0xe58a9a, 0xf2ead2][k % 3]); b.rock(X - 0.40 + k * 0.10, gw + 0.80 + (k % 2) * 0.04, Z + 0.18 + (r() - 0.5) * 0.10, 0.12, 0.12, 0.12); } }
    }
    const [cx, cz] = b.world(0, 0);
    colliders.push({ kind: 'box', x: cx, z: cz, hx: w / 2 + 0.05, hz: d / 2 + 0.05, yaw: Math.atan2(b.world(0, 1)[0] - cx, b.world(0, 1)[1] - cz), y0: y + y0 - 1, y1: y + yr });
  };
  /** Footed turf, built up like a loaf with a rounded top */
  const turfStack = (b: Builder, y: number, x: number, z: number, L: number, W: number, H: number, turn: number) => {
    const g = groundFor(b, y), c = Math.cos(turn), s = Math.sin(turn), rows = Math.round(H / (0.17 * size)), step = 0.34 * size;
    for (let q = 0; q < rows; q++) {
      const t = q / rows, half = (W / 2) * Math.sqrt(1 - t * t * 0.86), end = L / 2 - t * 0.35;
      for (const sd of [-1, 1]) for (let u = -end + (q % 2) * step * 0.5; u <= end; u += step) {
        const a = u, e = sd * (half - 0.16), px = x + a * c + e * s, pz = z - a * s + e * c;
        b.set(Surf.Wood, [0x6a4a33, 0x573d2b, 0x7b583c][Math.floor(r() * 3)]);
        b.box(px, g(x, z) + t * H - 0.06, pz, step * 0.94, 0.17 * size, 0.36, { jit: 0.16, turn: turn + (r() - 0.5) * 0.12, shade: 0.75 + r() * 0.5 });
      }
      for (const sd of [-1, 1]) { b.set(Surf.Wood, 0x5a402d); b.box(x + sd * end * c, g(x, z) + t * H - 0.06, z - sd * end * s, 0.3, 0.17 * size, half * 1.8, { jit: 0.08, turn, shade: 0.7 + r() * 0.4 }); }
    }
    b.set(Surf.Wood, 0x4c3726); b.box(x, g(x, z) + H - 0.1, z, L * 0.86, 0.14, W * 0.42, { jit: 0.1, turn });
    const [wx, wz] = b.world(x, z), [vx, vz] = b.world(x + c, z - s);
    colliders.push({ kind: 'box', x: wx, z: wz, hx: L / 2, hz: W / 2, yaw: Math.atan2(-(vz - wz), vx - wx), y0: y - 1, y1: y + g(x, z) + H });
  };
  /** The village as she finds it, and as it is when the last lamp is lit and people have come home. */
  const raise = (q: Ruin, y: number) => {
    const low = ctx.quality === 'low', v = ctx.rng('world/village'), o = new Builder(v, low).at(q.position.x, y, q.position.z, q.yaw);
    o.set(Surf.Stone, STONE);
    shell(o, y, 0, 1.4 - 5.6 + 3.0, 8.4, 5.2, 2.5, true, 1);
    o.set(Surf.Stone, STONE); shell(o, y, -12, -4, 7.2, 4.8, 2.3, false, 1);
    o.set(Surf.Stone, PALE); shell(o, y, 11.5, 2.5, 7.4, 4.8, 2.4, true, -1);
    o.set(Surf.Stone, STONE);
    dryWall(o, y, [[-16, 5], [-10, 7.5], [-4, 8.4]], 1.05, { top: (t) => 0.7 + 0.4 * Math.sin(t * 11), cope: true });
    dryWall(o, y, [[6, -8], [12, -7], [17, -3]], 1.05, { top: (t) => 0.75 + 0.35 * Math.sin(t * 9 + 2), cope: true });
    const first = colliders.length, b = new Builder(ctx.rng('world/homes'), low), g = groundFor(o, y), linen = new Linen(), strings = new Linen(), cords = new Builder(ctx.rng('world/cords'), low);
    const W = (x: number, up: number, z: number): [number, number, number] => { const [wx, wz] = o.world(x, z); return [wx, y + g(x, z) + up, wz]; };
    const stand = (x: number, z: number, turn: number): Stand => { const [wx, wz] = o.world(x, z); return { x: wx, y: h(wx, wz), z: wz, yaw: q.yaw + turn }; };
    const HOMES: [number, number, number, number, number, number, number, number][] = [
      // x, z, width, depth, turned, door along the front, colour of its door, colour of its walls
      [0, -1.2, 9.0, 5.8, 0, 0, 0xc98d12, 0xf2eee2], [-12, -4, 7.8, 5.4, 0, 0.6, 0x1f6a9c, 0xf0dcc0], [11.5, 2.5, 8.0, 5.4, Math.PI, 0.4, 0xa3271f, 0xdfe9ea],
    ];
    const wreaths: [number[], number[], number][] = [];
    for (const [x, z, w, d, turn, at, trim, wash] of HOMES) {
      const [wx, wz] = o.world(x, z);
      b.at(wx, y, wz, q.yaw + turn);
      thatched(b, y, w, d, x < -11 ? 3 : 4, trim, [at], wash); // the blue house has its own fire: in 1980 it stands empty
      wreaths.push([b.world(at, d / 2 + 0.12), b.world(at, d / 2 + 1.12), y + groundFor(b, y)(at, d / 2) + 0.60]);
      const f = turn ? -1 : 1, front = z + (f * d) / 2;
      spots.steps.push(stand(x + f * at, front + f * 1.5, turn));
      // a bench under the window
      const bx = x - f * (w * 0.5 - 1.5), bz = front + f * 0.5, hb = groundFor(o, y)(bx, bz);
      b.at(q.position.x, y, q.position.z, q.yaw);
      b.set(Surf.Wood, 0x9b7a4d); b.box(bx, hb + 0.42, bz, 1.7, 0.08, 0.36, { jit: 0.02 }); for (const e of [-0.65, 0.65]) b.box(bx + e, hb - 0.1, bz, 0.1, 0.54, 0.3);
      const s = stand(bx, bz, turn); s.y = y + hb + 0.5; spots.seats.push(s);
    }
    b.at(q.position.x, y, q.position.z, q.yaw);
    b.set(Surf.Stone, STONE);
    dryWall(b, y, [[-16, 5], [-10, 7.5], [-4, 8.4]], 1.0, { cope: true }); dryWall(b, y, [[6, -8], [12, -7], [17, -3]], 1.0, { cope: true });
    turfStack(b, y, 6.1, -2.6, 2.8, 1.25, 1.3, 1.57);
    turfStack(b, y, -17.2, -4.4, 2.6, 1.2, 1.15, 1.5);
    // ridges of potatoes and cabbages in front of the blue door
    for (let k = 0; k < 5; k++) {
      const x = -14.6 + k * 1.25, z0 = 1.0, z1 = 4.4 + k * 0.45, n = 5;
      for (let i = 0; i < n; i++) { const z = lerp(z0, z1, (i + 0.5) / n), L = (z1 - z0) / n; b.set(Surf.Lime, i % 2 ? 0x4a3524 : 0x55402c); b.box(x, g(x, z) - 0.25, z, 0.86, 0.47, L * 1.06, { taper: 0.72, jit: 0.05 }); }
      for (let i = 0; i < 9; i++) {
        const z = lerp(z0 + 0.2, z1 - 0.2, i / 8), t = g(x, z) + 0.2;
        if (k % 2) { b.set(Surf.Lime, 0x6f9a62); for (let e = 0; e < 6; e++) { const a = e * 1.047 + i, X = x + Math.sin(a) * 0.05, Z = z + Math.cos(a) * 0.05; b.tri([X, t, Z], [X + Math.sin(a + 0.55) * 0.24, t + 0.15, Z + Math.cos(a + 0.55) * 0.24], [X + Math.sin(a - 0.55) * 0.24, t + 0.15, Z + Math.cos(a - 0.55) * 0.24], 0.8 + 0.3 * (e % 2)); } b.set(Surf.Lime, 0x9dbd7c); b.rock(x, t + 0.05, z, 0.24, 0.2, 0.24); }
        else for (let e = 0; e < 7; e++) { const a = e * 0.9 + i * 2, l = 0.16 + v() * 0.12; b.set(Surf.Lime, e === 6 ? 0xe9e4f2 : 0x3f6d2c); b.tri([x, t - 0.02, z], [x + Math.sin(a) * l, t + 0.16 + v() * 0.14, z + Math.cos(a) * l], [x + Math.sin(a + 0.7) * l * 0.8, t + 0.12, z + Math.cos(a + 0.7) * l * 0.8], 0.8 + v() * 0.4); }
      }
    }
    b.set(Surf.Wood, 0x7a5a34); { const z = 2.4, x = -14.6 + 3.1; b.bar([x, g(x, z) - 0.2, z], [x + 0.1, g(x, z) + 1.15, z + 0.12], 0.02, 5); b.set(Surf.Metal, 0x8b8f94); b.box(x, g(x, z) - 0.05, z, 0.2, 0.3, 0.03); } // the spade
    spots.chores.push(stand(-10.7, 2.6, -Math.PI / 2));
    // washing between two poles
    {
      const A = [4.4, 9.2], B = [10.8, 7.4], at = (t: number) => W(lerp(A[0], B[0], t), 1.92 - 0.24 * 4 * t * (1 - t) * 0.5, lerp(A[1], B[1], t));
      b.set(Surf.Wood, 0x8a6d47); for (const [x, z] of [A, B]) { b.bar([x, g(x, z) - 0.3, z], [x, g(x, z) + 2.05, z], 0.05, 6); b.bar([x - 0.3, g(x, z) + 1.95, z], [x + 0.3, g(x, z) + 1.95, z], 0.03, 5); }
      for (const [x, z] of [A, B]) { const [wx, wz] = o.world(x, z); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.12, y0: y - 1, y1: y + g(x, z) + 2 }); }
      b.at(0, 0, 0, 0); b.set(Surf.Metal, 0xb8b4a8); for (let k = 0; k < 10; k++) b.bar(at(k / 10), at((k + 1) / 10), 0.009, 3);
      const on = (t: number, e: number, fn: (a: [number, number, number], b: [number, number, number]) => void) => fn(at(t), at(e));
      on(0.05, 0.27, (a, c) => linen.sheet(a, c, 1.25, () => 0xf0ece2));
      on(0.31, 0.42, (a, c) => linen.shirt(a, c, 0.78, (t) => (Math.floor(t * 6) % 2 ? 0xf2efe6 : 0x1d6b3f))); // somebody plays for the island
      on(0.45, 0.53, (a, c) => linen.trousers(a, c, 0.98, 0x39475c));
      on(0.57, 0.68, (a, c) => linen.shirt(a, c, 0.72, () => 0xc4553f));
      on(0.71, 0.74, (a, c) => linen.sheet(a, c, 0.36, () => 0xd9b35a, undefined, 1, 3)); on(0.755, 0.785, (a, c) => linen.sheet(a, c, 0.36, () => 0xd9b35a, undefined, 1, 3));
      on(0.81, 0.96, (a, c) => linen.sheet(a, c, 1.05, (t, u) => ((Math.floor(t * 6) + Math.floor(u * 4)) % 2 ? 0x7fa6c4 : 0xe9e4d6)));
      spots.chores.push(stand(7.0, 9.6, Math.PI));
      b.at(q.position.x, y, q.position.z, q.yaw);
      const x = 6.2, z = 9.7, t = g(x, z); b.set(Surf.Wood, 0xa98350); b.lathe(x, z, [[0.2, t], [0.29, t + 0.26], [0.3, t + 0.28], [0.25, t + 0.26], [0.2, t + 0.1]], 12); b.set(Surf.Lime, 0xeae6da); b.rock(x, t + 0.14, z, 0.42, 0.22, 0.42);
    }
    // the pump
    {
      const x = -4.4, z = 7.0, t = g(x, z); b.set(Surf.Stone, PALE); b.box(x, t - 0.3, z + 0.25, 1.1, 0.42, 1.3, { round: true, jit: 0.04 });
      b.set(Surf.Paint, 0x1d5138); b.lathe(x, z, [[0.16, t + 0.1], [0.13, t + 0.2], [0.1, t + 0.25], [0.1, t + 0.98], [0.14, t + 1.0], [0.14, t + 1.18], [0.09, t + 1.28], [0.02, t + 1.42]], 12);
      b.bar([x, t + 0.82, z], [x, t + 0.8, z + 0.3], 0.04, 7); b.bar([x, t + 0.8, z + 0.3], [x, t + 0.68, z + 0.33], 0.035, 7); b.bar([x, t + 1.1, z - 0.05], [x, t + 1.16, z - 0.3], 0.025, 5); b.bar([x, t + 1.16, z - 0.3], [x, t + 0.5, z - 0.46], 0.022, 5);
      b.set(Surf.Metal, 0x9aa0a4); b.lathe(x, z + 0.36, [[0.11, t + 0.12], [0.15, t + 0.4], [0.14, t + 0.4], [0.1, t + 0.18]], 12);
      const [wx, wz] = o.world(x, z); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.3, y0: y - 1, y1: y + t + 1.3 }); spots.chores.push(stand(x + 0.15, z + 1.15, Math.PI));
    }
    // flags across the yard, from thatch to thatch
    cords.at(0, 0, 0, 0); cords.set(Surf.Metal, 0x8a8678);
    const FLAGS = [0x1f8a4c, 0xf3efe2, 0xe07b28, 0xf0c33c, 0x3f7fb5, 0xd9485a];
    for (const [a, c] of [[W(4.3, 2.5, 1.7), W(8.3, 2.6, 5.3)], [W(-4.3, 2.5, 1.7), W(-8.4, 2.4, -1.3)], [W(4.3, 2.45, 1.75), W(4.4, 2.0, 9.2)]]) { const c9 = strings.bunting(a, c, 0.32, FLAGS); for (let k = 0; k < 12; k++) cords.bar(c9[k], c9[k + 1], 0.008, 3); }
    b.at(q.position.x, y, q.position.z, q.yaw);
    const homes = new THREE.Group(), cloth = linen.mesh(shadows), gay = strings.mesh(shadows), festive = new THREE.Group(), ruin = o.mesh(mat, shadows);
    homes.name = 'homes'; festive.add(gay.mesh, cords.mesh(mat, shadows)); homes.add(b.mesh(mat, shadows), cloth.mesh, festive); homes.visible = false;
    object.add(ruin, homes); extra.push(cloth, gay);
    { const e = new Builder(ctx.rng('world/holly'), low); e.at(0, 0, 0, 0); for (const [p, o, u] of wreaths) wreath(e, ctx.rng('world/holly/leaves'), [p[0], u, p[1]], [o[0] - p[0], 0, o[1] - p[1]], 0.19); homeHolly = e.mesh(mat, false); homeHolly.visible = false; homes.add(homeHolly); }
    // the new walls wait underground until the houses stand
    const walls = colliders.slice(first).map((w): [Collider, number, number] => [w, w.y0, w.y1]);
    for (const [w] of walls) w.y0 = w.y1 = y - 500;
    village = { ruin, homes, walls, mended: false, washing: cloth.mesh, festive };
  };
  const barrel = (b: Builder, y: number, x: number, z: number) => {
    const g = groundFor(b, y)(x, z);
    b.set(Surf.Wood, 0x8a6238); b.lathe(x, z, [[0.27, g - 0.05], [0.35, g + 0.42], [0.28, g + 0.88], [0.0, g + 0.86]], 12);
    b.set(Surf.Metal, 0x3a3d3f); for (const q of [0.16, 0.66]) b.lathe(x, z, [[0.335, g + q], [0.345, g + q + 0.07]], 12);
  };
  Object.assign(make, {
    pub(b: Builder, q: Ruin, y: number) {
      const g = groundFor(b, y);
      for (const X of [2.7, -4.0]) { const [bx, bz] = b.world(X, 3.25); spots.benches.push({ x: bx, y: y + g(X, 3.25) + 0.50, z: bz, yaw: q.yaw }); }
      thatched(b, y, 12.4, 5.2, 0, 0x1f5b3d, [-0.6]);
      hang(b, -0.6, y + g(-0.6, 2.6) + 0.60, 2.72, 0.21);
      // the sign swings from its own post, where the trail can see it
      const px = 6.7, pz = 5.7, pg = g(px, pz);
      { const [wx, wz] = b.world(px - 1.0, pz); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.12, y0: y - 1, y1: y + pg + 2.9 }); }
      b.set(Surf.Wood, 0x3c3026); b.box(px - 1.0, pg - 0.4, pz, 0.15, 3.35, 0.15, { jit: 0.02 }); b.box(px - 0.02, pg + 2.78, pz, 2.1, 0.11, 0.11); b.bar([px - 0.95, pg + 2.2, pz], [px - 0.4, pg + 2.8, pz], 0.04, 5);
      b.set(Surf.Metal, IRON); for (const e of [-0.55, 0.75]) b.bar([px + e, pg + 2.8, pz], [px + e, pg + 2.62, pz], 0.015, 4);
      board(b, ['Ó MÁILLE', 'ceol · craic · pórtar'], 1.7, 0.86, '#173f2c', '#f0d9a0', px + 0.1, y + pg + 2.2, pz, q.yaw, 0.0, '700 $px Georgia, serif');
      // benches, barrels for tables, a bicycle's worth of clutter
      for (const x of [2.7, -4.0]) {
        b.set(Surf.Wood, 0x9b7a4d); b.box(x, g(x, 3.25) + 0.42, 3.25, 2.1, 0.08, 0.38, { jit: 0.02 });
        for (const e of [-0.8, 0.8]) b.box(x + e, g(x, 3.25) - 0.1, 3.25, 0.1, 0.54, 0.32);
      }
      barrel(b, y, 4.5, 4.3); barrel(b, y, -5.6, 3.5); barrel(b, y, -5.0, 3.9);
      for (const [x, z] of [[4.45, 4.25], [4.62, 4.38]]) { const t = g(4.5, 4.3) + 0.87; b.set(Surf.Paint, 0x15100d); b.lathe(x, z, [[0.035, t], [0.045, t + 0.13]], 8); b.set(Surf.Paint, 0xf1e6cc); b.lathe(x, z, [[0.045, t + 0.13], [0.046, t + 0.165], [0, t + 0.165]], 8); }
      for (const [x, z] of [[4.5, 4.3], [-5.6, 3.5], [-5.0, 3.9]]) { const [wx, wz] = b.world(x, z); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.36, y0: y - 1, y1: y + g(x, z) + 0.88 }); }
      turfStack(b, y, 7.9, -0.6, 3.4, 1.4, 1.35, 1.57);
      b.set(Surf.Stone, STONE);
      dryWall(b, y, [[-9.4, -4.4], [-9.4, 0.5], [-8.6, 4.6]], 1.0, { cope: true });
    },
    croft(b: Builder, _q: Ruin, y: number) {
      const g = groundFor(b, y);
      thatched(b, y, 9.6, 4.8, 1, 0xa3271f, [0.8]);
      turfStack(b, y, -6.8, 0.4, 3.0, 1.3, 1.3, 1.45);
      b.set(Surf.Stone, STONE);
      dryWall(b, y, [[8.4, -4.2], [8.6, 1.0], [7.4, 5.2], [4.4, 6.6]], 0.95, { cope: true });
      // a donkey cart, tipped forward on its shafts
      const cz = 4.9, cx = -4.6, G = g(cx, cz);
      b.set(Surf.Wood, 0x2f6b8c); b.box(cx, G + 0.72, cz, 1.25, 0.1, 1.9, { tilt: 0.22 }); for (const s of [-1, 1]) b.box(cx + s * 0.62, G + 0.76, cz, 0.06, 0.34, 1.9, { tilt: 0.22 });
      for (const s of [-1, 1]) {
        b.set(Surf.Wood, 0xb4442c);
        b.bar([cx + s * 0.42, G + 0.62, cz + 0.8], [cx + s * 0.32, G + 0.06, cz + 2.5], 0.045, 5);
        const X = cx + s * 0.80, Rr = 0.62;
        for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283, e = ((k + 1) / 14) * 6.283; b.bar([X, G + Rr + Math.sin(a) * Rr, cz + Math.cos(a) * Rr], [X, G + Rr + Math.sin(e) * Rr, cz + Math.cos(e) * Rr], 0.05, 5); if (k % 2) b.bar([X, G + Rr, cz], [X, G + Rr + Math.sin(a) * Rr, cz + Math.cos(a) * Rr], 0.026, 4); }
      }
      const [wx, wz] = b.world(cx, cz); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 1.0, y0: y - 1, y1: y + G + 1.1 });
    },
    dolmen(b: Builder, _q: Ruin, y: number) {
      // a portal tomb: two tall stones, a back stone, and a roof somebody lifted five thousand years ago
      const g = groundFor(b, y), post = (x: number, z: number, w: number, H: number, d: number, turn: number, roll: number) => {
        b.box(x, g(x, z) - 0.6, z, w, H + 0.6, d, { round: true, worn: true, jit: 0.13, turn, taper: 0.8, roll });
        const [wx, wz] = b.world(x, z); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: Math.max(w, d) * 0.5, y0: y - 2, y1: y + g(x, z) + H });
      };
      b.set(Surf.Stone, STONE2); post(-0.95, 0.85, 0.62, 2.15, 0.85, 0.16, 0.05); post(0.98, 0.8, 0.58, 2.2, 0.8, -0.12, -0.06);
      b.set(Surf.Stone, STONE); post(0.05, -1.35, 1.25, 1.45, 0.5, 0.05, 0);
      b.set(Surf.Stone, PALE); b.slab(0, g(0, 0) + 1.78, -0.2, 1.75, 0.66, 2.35, 0.17);
      for (let k = 0; k < 26; k++) { const a = r() * 6.283, R = 2.5 + r() * 1.9, x = Math.sin(a) * R, z = Math.cos(a) * R; if (z > 1 && Math.abs(x) < 1.3) continue; const s = 0.22 + r() * 0.45; b.set(Surf.Stone, k % 3 ? STONE2 : STONE); b.rock(x, g(x, z) - s * 0.25, z, s * 1.3, s * 0.8, s); }
    },
    bog(b: Builder, _q: Ruin, y: number) {
      // a turf cutting: the face with its spade marks, sods footed to dry, the big rick, a sleán and a barrow
      const g = groundFor(b, y), PEAT = [0x3d3128, 0x483a2f, 0x342a21, 0x51443a], WET = [0x251d17, 0x2a211a, 0x30261d], FZ = -2.1;
      const sod = (x: number, yy: number, z: number, turn: number, tilt = 0, roll = 0) => { b.set(Surf.Lime, PEAT[Math.floor(r() * 4)]); b.box(x, yy, z, 0.12, 0.12, 0.38, { jit: 0.03, turn, tilt, roll }); };
      for (let k = 0; k < 24; k++) {
        const x = -5.5 + k * 0.48, top = g(x, FZ - 0.9) + 0.02, bot = Math.min(g(x, FZ + 1), top - 0.3) - 0.2;
        // spits a spade deep, stepped back a little at the top, black and wet at the foot and drying brown toward the sod
        const n = Math.max(3, Math.round((top - bot) / 0.19)), out = [r() * 0.05, r() * 0.05];
        for (let j = 0; j < n; j++) {
          const u = j / (n - 1), odd = ((k * 7 + j * 13) % 11) / 11; b.set(Surf.Lime, u < 0.55 ? WET[(k + j * 2) % 3] : PEAT[(k * 3 + j) % 4]);
          b.box(x + (j & 1 ? 0.03 : -0.02), bot + ((top - bot) * j) / n, FZ - 0.35 + (u < 0.5 ? 0.24 : 0) + out[u < 0.5 ? 0 : 1] + odd * 0.025, 0.50, (top - bot) / n + 0.015, 0.95, { jit: 0.025, turn: (odd - 0.5) * 0.03 });
        }
      }
      // footings: four sods leaned together and one across the top
      for (let k = 0; k < 34; k++) {
        const x = -5 + (k % 9) * 1.2 + (r() - 0.5) * 0.4, z = k < 18 ? -0.4 + Math.floor(k / 9) * 1.25 : -4.3 - Math.floor((k - 18) / 9) * 1.2, a = r() * 6.28, y0 = g(x, z);
        if (Math.abs(x) < 0.8 && z > -1) continue;
        for (let i = 0; i < 4; i++) { const c = a + i * 1.571, dx = Math.sin(c), dz = Math.cos(c); b.set(Surf.Lime, PEAT[Math.floor(r() * 4)]); b.bar([x + dx * 0.2, y0 - 0.02, z + dz * 0.2], [x + dx * 0.03, y0 + 0.36, z + dz * 0.03], 0.068, 4); }
        sod(x, y0 + 0.33, z, a + 0.4);
      }
      // the rick
      for (let l = 0; l < 9; l++) {
        const L = 1.35 - l * 0.06, w = 0.62 - l * 0.055, yy = g(4.2, 3.0) + l * 0.13 - 0.06, n = 11;
        b.set(Surf.Lime, PEAT[2]); b.box(4.2, yy, 3.0, L * 1.9, 0.135, w * 1.5, {});
        for (let i = 0; i < n; i++) for (const s of [-1, 1]) sod(4.2 + ((i + (l & 1) * 0.5) / n - 0.5) * 2 * L, yy, 3.0 + s * w * 0.72, (r() - 0.5) * 0.12);
        for (let i = 0; i < 5; i++) for (const s of [-1, 1]) sod(4.2 + s * L * 0.93, yy, 3.0 + (i / 4 - 0.5) * w * 1.5, 1.571 + (r() - 0.5) * 0.12);
      }
      { const [wx, wz] = b.world(4.2, 3.0); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 1.2, y0: y - 2, y1: y + g(4.2, 3.0) + 0.9 }); }
      // the sleán, stood in the bank where the last sod came out
      { const x = 0.5, z = FZ + 0.35, y0 = g(x, z); b.set(Surf.Wood, 0xb48a55); b.bar([x, y0 + 0.2, z], [x + 0.1, y0 + 1.45, z - 0.28], 0.021, 6); b.bar([x - 0.02, y0 + 1.45, z - 0.28], [x + 0.22, y0 + 1.45, z - 0.28], 0.018, 5); b.set(Surf.Metal, 0x6a7076); b.box(x, y0 - 0.05, z + 0.03, 0.14, 0.34, 0.03, { tilt: -0.2 }); b.box(x + 0.08, y0 - 0.02, z + 0.1, 0.02, 0.28, 0.13, { tilt: -0.2 }); }
      // the barrow
      { const x = -1.6, z = 2.6, y0 = g(x, z); b.set(Surf.Wood, 0x7d6748); b.box(x, y0 + 0.36, z, 0.62, 0.05, 0.95, { turn: 0.5, jit: 0.02 }); const c = Math.cos(0.5), s = Math.sin(0.5), p = (u: number, w: number, v: number) => [x + u * c + v * s, y0 + w, z - u * s + v * c]; for (const e of [-0.27, 0.27]) { b.bar(p(e * 0.6, 0.2, 0.85), p(e, 0.48, -1.1), 0.028, 5); b.bar(p(e, 0.4, -0.35), p(e, 0, -0.4), 0.025, 5); } wheel(b, p(0, 0.2, 0.85), [Math.cos(0.5), 0, -Math.sin(0.5)], 0.2, 0.03, 0x5a4a34, 0x7d6748); for (let i = 0; i < 9; i++) sod(x + (r() - 0.5) * 0.4, y0 + 0.4 + Math.floor(i / 4) * 0.12, z + (r() - 0.5) * 0.6, 0.5 + (r() - 0.5) * 0.7); }
    },
    causeway() {}, // drawn by causeway.ts
    tomb() {}, // drawn by tomb.ts
    lough() {}, // drawn by lough.ts
    tractor(b: Builder, _q: Ruin, y: number) {
      // the little grey tractor every farm had, left where it stopped
      const g = groundFor(b, y), y0 = Math.min(g(-0.7, -0.6), g(0.7, -0.6), g(0, 1.2)) - 0.07, GREY = 0x8d9698, RUST = 0x8a4a2a, DARK = 0x2a2b2c;
      const X = [1, 0, 0];
      for (const s of [-1, 1]) {
        wheel(b, [s * 0.68, y0 + 0.62, -0.6], X, 0.52, 0.125, DARK, RUST); wheel(b, [s * 0.58, y0 + 0.31, 1.32], X, 0.25, 0.07, DARK, RUST);
        // mudguards
        b.set(Surf.Paint, GREY); for (let k = 0; k < 6; k++) { const a = 0.15 + k * 0.42, e = a + 0.42, R = 0.74, u = s * 0.52, v = s * 0.8, P = (x: number, t: number) => [x, y0 + 0.62 + Math.sin(t) * R, -0.6 + Math.cos(t) * R]; for (const f of [0, 1]) f ? b.quad(P(u, a), P(v, a), P(v, e), P(u, e), 1) : b.quad(P(u, e), P(v, e), P(v, a), P(u, a), 0.7); }
      }
      b.set(Surf.Metal, 0x4a4540); b.box(0, y0 + 0.42, -0.35, 0.42, 0.4, 1.3, { jit: 0.01 }); b.bar([-0.6, y0 + 0.62, -0.6], [0.6, y0 + 0.62, -0.6], 0.1, 7); b.bar([-0.56, y0 + 0.32, 1.32], [0.56, y0 + 0.32, 1.32], 0.04, 5);
      b.set(Surf.Metal, 0x55504a); b.box(0, y0 + 0.4, 0.75, 0.34, 0.42, 1.0, { jit: 0.01 });
      b.set(Surf.Paint, GREY); b.box(0, y0 + 0.8, 0.8, 0.5, 0.34, 1.25, { taper: 0.82, round: true, jit: 0.01 }); b.box(0, y0 + 0.44, 1.42, 0.48, 0.62, 0.09, { jit: 0.01, round: true });
      b.set(Surf.Paint, DARK); for (let k = 0; k < 6; k++) b.box(-0.17 + k * 0.068, y0 + 0.5, 1.475, 0.022, 0.46, 0.02);
      b.set(Surf.Metal, 0xc9c4b2); for (const s of [-1, 1]) b.bar([s * 0.3, y0 + 0.86, 1.32], [s * 0.3, y0 + 0.86, 1.42], 0.075, 9);
      b.set(Surf.Metal, RUST); b.bar([0.19, y0 + 0.8, 0.95], [0.19, y0 + 1.75, 0.95], 0.028, 6); b.bar([0, y0 + 1.0, 0.18], [0, y0 + 1.3, -0.12], 0.02, 5);
      { const c = [0, y0 + 1.31, -0.13]; b.set(Surf.Metal, DARK); for (let k = 0; k < 12; k++) { const p = (t: number) => { const a = (t / 12) * 6.283; return [c[0] + Math.cos(a) * 0.2, c[1] + Math.sin(a) * 0.14, c[2] + Math.sin(a) * 0.14]; }; b.bar(p(k), p(k + 1), 0.014, 4); } b.bar([-0.2, c[1], c[2]], [0.2, c[1], c[2]], 0.011, 4); }
      b.set(Surf.Metal, RUST); b.bar([0, y0 + 0.8, -0.65], [0, y0 + 0.98, -0.78], 0.03, 5); b.box(0, y0 + 0.96, -0.8, 0.46, 0.05, 0.4, { round: true, jit: 0.02 }); b.box(0, y0 + 0.98, -0.98, 0.42, 0.18, 0.05, { round: true, tilt: 0.15 });
      const [wx, wz] = b.world(0, 0.25); colliders.push({ kind: 'box', x: wx, z: wz, hx: 0.85, hz: 1.45, yaw: _q.yaw, y0: y - 2, y1: y + y0 + 1.1 });
      // a milk churn and a gate off its hinge for company
      b.set(Surf.Metal, 0xa7adb0); for (const [x, z] of [[1.9, -0.7], [2.25, -0.2]]) b.lathe(x, z, [[0.17, g(x, z) - 0.03], [0.18, g(x, z) + 0.45], [0.10, g(x, z) + 0.58], [0.10, g(x, z) + 0.66], [0.13, g(x, z) + 0.69], [0, g(x, z) + 0.74]], 10);
    },
    ringfort(b: Builder, q0: Ruin, y: number) {
      const g = groundFor(b, y);
      { const [ox, oz] = b.world(0, 1.3); spots.ogham = { x: ox, y: h(ox, oz), z: oz, yaw: q0.yaw + Math.PI }; }
      // an ogham stone: strokes cut across its edge, read from the ground up
      // turned so that one edge faces you: the edge is the line the letters hang on
      const turn = -Math.atan2(0.31, 0.21), ct = Math.cos(turn), st = Math.sin(turn), O = g(0, 0);
      const P = (x: number, yy: number, z: number): [number, number, number] => [x * ct + z * st, yy, -x * st + z * ct];
      b.set(Surf.Stone, STONE2); b.box(0, O - 0.6, 0, 0.62, 3.3, 0.42, { taper: 0.80, jit: 0.012, turn, round: true, worn: true });
      b.set(Surf.Paint, 0xb9b4a4);
      // COLMAN MAQI BROCC, "Colmán, son of Brocc". l: left of the edge, r: right, x: slanted across, n: notch on it
      let q = O + 0.42;
      for (const [n, how] of [[4, 'l'], [2, 'n'], [2, 'r'], [1, 'x'], [1, 'n'], [5, 'r'], [0, ' '], [1, 'x'], [1, 'n'], [5, 'l'], [5, 'n'], [0, ' '], [1, 'r'], [5, 'x'], [2, 'n'], [4, 'l'], [4, 'l']] as [number, string][]) {
        for (let k = 0; k < n; k++, q += 0.034) {
          const f = 1 - 0.20 * ((q - O + 0.6) / 3.3), E = 0.31 * f + 0.004, D = 0.21 * f + 0.004;
          if (how === 'l' || how === 'x') b.bar(P(E - 0.17, q - (how === 'x' ? 0.035 : 0), D), P(E, q, D), 0.008, 4);
          if (how === 'r' || how === 'x') b.bar(P(E, q, D), P(E, q + (how === 'x' ? 0.035 : 0), D - 0.17), 0.008, 4);
          if (how === 'n') { b.bar(P(E - 0.035, q, D), P(E, q, D), 0.010, 4); b.bar(P(E, q, D), P(E, q, D - 0.035), 0.010, 4); }
        }
        q += n ? 0.034 : 0.030;
      }
      const [wx, wz] = b.world(0, 0); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.42, y0: y - 1, y1: y + 2.4 });
      b.set(Surf.Stone, STONE);
      // stones left from the lining of the bank, and the mouth of the souterrain
      for (let k = 0; k < 14; k++) { const a = 0.8 + (k / 14) * 4.7, R = 9.6 + r() * 0.6, x = Math.sin(a) * R, z = Math.cos(a) * R; b.box(x, g(x, z) - 0.35, z, 0.65 + r() * 0.5, 0.75 + r() * 0.6, 0.38 + r() * 0.2, { jit: 0.20, turn: a + (r() - 0.5) * 0.3, tilt: (r() - 0.3) * 0.38, roll: (r() - 0.5) * 0.34, taper: 0.78, round: true, worn: true, shade: 0.9 + r() * 0.3 }); if (k % 2) b.rock(x + (r() - 0.5) * 1.1, g(x, z) - 0.12, z + (r() - 0.5) * 0.9, 0.34 + r() * 0.3, 0.3, 0.36); }
      const sx = -4.6, sz = -4.4, G = g(sx, sz);
      for (const s of [-0.62, 0.62]) b.box(sx + s, G - 0.3, sz, 0.36, 0.95, 1.1, { jit: 0.1, round: true }); b.box(sx, G + 0.58, sz, 1.9, 0.3, 1.25, { jit: 0.09, round: true });
      b.set(Surf.Paint, 0x070706); b.quad([sx - 0.48, G - 0.1, sz + 0.2], [sx + 0.48, G - 0.1, sz + 0.2], [sx + 0.48, G + 0.62, sz + 0.2], [sx - 0.48, G + 0.62, sz + 0.2]);
    },
    pier(b: Builder, q0: Ruin, y: number) {
      const g = groundFor(b, y), T = 1.62 - y;
      { const [cx, cz] = b.world(0.5, 11.5); spots.currach = { x: cx, y: h(cx, cz), z: cz, yaw: q0.yaw - Math.PI / 2 }; }
      b.set(Surf.Stone, STONE);
      // two walls of old masonry, no two stones alike, with the deck paved level between them
      const tone = () => b.set(Surf.Stone, [0x8d8a83, 0x7b7974, 0x99958b, 0x85817c][Math.floor(r() * 4)]);
      for (const s of [-1, 1]) for (let row = 0; row < 4; row++) {
        const hh = row ? 0.72 : 0.5, top = row ? T - 0.5 - (row - 1) * 0.71 : T + 0.015;
        for (let z = -0.6 - r() * 0.8; z < 30.2;) {
          const len = (0.65 + r() * r() * 1.5) * size, m = z + len / 2;
          z += len;
          if (top < g(s * 4.8, m) - 0.15) continue;
          tone();
          b.box(s * (3.0 + row * 0.10 + (r() - 0.5) * 0.10), top - hh, m, len * 1.01, hh * 1.03, 1.0, { jit: row ? 0.10 : 0.035, turn: 1.571 + (r() - 0.5) * 0.04, round: true, worn: row > 0 && size < 1.5 && r() < 0.35, shade: 0.70 + r() * 0.42 });
        }
      }
      for (let row = 0; row < 4; row++) for (let x = -3.4; x < 3.3;) {
        const len = 0.7 + r() * 0.8, hh = row ? 0.72 : 0.5, top = row ? T - 0.5 - (row - 1) * 0.71 : T + 0.015;
        tone(); b.box(Math.min(x + len / 2, 3.1), top - hh, 30.4 + row * 0.10 + (r() - 0.5) * 0.08, len * 1.01, hh * 1.03, 1.0, { jit: row ? 0.10 : 0.035, round: true, shade: 0.70 + r() * 0.42 });
        x += len;
      }
      for (let z = 0.1; z < 29.9;) {
        const dep = Math.min((0.75 + r() * 0.5) * size, 30.0 - z);
        for (let x = -2.52; x < 2.5;) {
          let len = (0.7 + r() * 0.8) * size; if (2.52 - x - len < 0.4) len = 2.52 - x;
          tone(); b.box(x + len / 2, T - 0.40 - r() * 0.012, z + dep / 2, len * 1.005, 0.40, dep * 1.005, { jit: 0.02, round: true, shade: 0.80 + r() * 0.36 });
          x += len;
        }
        z += dep;
      }
      // steps down to where the boat lies, on whichever side is deeper
      const sd = g(5.2, 25) < g(-5.2, 25) ? 1 : -1;
      for (let k = 0; k < 7; k++) { tone(); const top = T - 0.22 - k * 0.24; b.box(sd * 3.92, top - 1.6, 16.8 + k * 0.62, 1.0, 1.6, 0.66, { jit: 0.015, round: true, shade: 0.8 + r() * 0.3 }); }
      // mooring rings
      b.set(Surf.Metal, 0x4a3a30);
      for (const s of [-1, 1]) for (const z of [12, 20.5, 27]) for (let k = 0; k < 8; k++) { const p = (q: number) => [s * 3.56, T - 0.42 + Math.cos(q * 0.785) * 0.13, z + Math.sin(q * 0.785) * 0.13]; b.bar(p(k), p(k + 1), 0.018, 4); }
      for (const z of [8, 16, 24, 28.6]) for (const s of [-1, 1]) {
        b.set(Surf.Metal, 0x2a2d2f); b.lathe(s * 2.55, z, [[0.24, T - 0.05], [0.24, T + 0.045], [0.215, T + 0.065], [0.135, T + 0.085], [0.108, T + 0.16], [0.100, T + 0.27], [0.112, T + 0.35], [0.165, T + 0.395], [0.178, T + 0.43], [0.165, T + 0.475], [0.10, T + 0.51], [0, T + 0.52]], ctx.quality === 'low' ? 10 : 18);
        for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.785; b.lathe(s * 2.55 + Math.sin(a) * 0.185, z + Math.cos(a) * 0.185, [[0.022, T + 0.05], [0.022, T + 0.085], [0, T + 0.09]], 6); }
      }
      // currachs carried up and turned over on the stone, coils of rope, fish boxes
      boat(b, -1.0, T + 0.28, 11.5, 5.0, 1.25, 0.62, 0.05, 0, 0x24272a, true);
      boat(b, 1.1, T + 0.28, 19.5, 5.0, 1.25, 0.62, -0.06, 0, 0x2a2826, true);
      for (const [x, z] of [[-1.0, 11.5], [1.1, 19.5]]) { const [wx, wz] = b.world(x, z), [vx, vz] = b.world(x, z + 1); colliders.push({ kind: 'box', x: wx, z: wz, hx: 0.6, hz: 2.4, yaw: Math.atan2(vx - wx, vz - wz), y0: 0, y1: 2.5 }); }
      // rope laid down in a coil, one turn inside the next and a second layer on the first, with its end run out over the stone
      for (const [x, z, way] of [[1.9, 9.2, 0.6], [-1.8, 24.4, 2.4]]) {
        const fine = ctx.quality === 'low' ? 0.62 : 0.31, seg = ctx.quality === 'low' ? 4 : 6, rad = 0.021, turns = 6, P: number[][] = [];
        for (let a = 0; a < turns * 2 * 6.283; a += fine) {
          const t = a / 6.283, low = t < turns, q = low ? 0.40 - 0.040 * t : 0.17 + 0.037 * (t - turns);
          P.push([x + Math.sin(a + way) * (q + 0.006 * Math.sin(a * 1.7)), T + (low ? 0.045 : 0.085) + 0.005 * Math.sin(a * 2.3), z + Math.cos(a + way) * (q + 0.006 * Math.cos(a * 1.3))]);
        }
        const end = P[0], o = [Math.cos(way), -Math.sin(way)];
        for (let k = 1; k < 12; k++) P.unshift([end[0] - o[0] * k * 0.10 + Math.sin(k * 0.8) * 0.05, T + 0.045, end[2] - o[1] * k * 0.10 + Math.cos(k * 0.7) * 0.05 - 0.05]);
        for (let k = 0; k + 1 < P.length; k++) { b.set(Surf.Wood, k % 2 ? 0xa08a60 : 0x8d7850); b.bar(P[k], P[k + 1], rad, seg); }
      }
      // fish boxes: slatted, open, the paint long gone from most of them
      const quay = ctx.rng('world/quay');
      const crate = (x: number, y: number, z: number, turn: number, hex: number) => {
        const L = 0.62, W = 0.42, H = 0.25, th = 0.018, c = Math.cos(turn), s = Math.sin(turn);
        const slat = (u: number, v: number, w: number, dx: number, dy: number, dz: number) => { b.set(Surf.Wood, quay() < 0.3 ? 0x8a7d68 : hex); b.box(x + u * c + w * s, y + v, z - u * s + w * c, dx, dy, dz, { jit: 0.004, turn, shade: 0.82 + quay() * 0.3 }); };
        for (let k = 0; k < 4; k++) slat(0, 0.012, (k - 1.5) * 0.102, L, th, 0.088);
        for (const e of [-1, 1]) {
          for (let k = 0; k < 2; k++) { slat(0, 0.035 + k * 0.115, e * (W / 2), L, 0.098, th); slat(e * (L / 2), 0.035 + k * 0.115, 0, th, 0.098, W); }
          for (const f of [-1, 1]) slat(e * (L / 2 - 0.03), 0, f * (W / 2 - 0.03), 0.036, H, 0.036);
        }
      };
      crate(-1.9, T + 0.03, 27, 1.55, 0x4f7484); crate(-1.8, T + 0.03, 26.2, 1.68, 0x8f7a58); crate(-1.86, T + 0.29, 26.95, 1.42, 0x86513f); crate(-1.1, T + 0.03, 27.3, 0.5, 0x7a6a4c);
      // a lamp at the end for the boats
      b = new Builder(ctx.rng('world/pierlamp'), ctx.quality === 'low').at(q0.position.x, y, q0.position.z, q0.yaw);
      b.set(Surf.Metal, IRON); b.bar([2.3, T, 29.4], [2.3, T + 2.7, 29.4], 0.05, 6); b.bar([2.3, T + 2.6, 29.4], [2.3, T + 2.6, 28.9], 0.035, 5);
      b.glow = 9; b.set(Surf.Glow, 0x241508); b.box(2.3, T + 2.14, 28.9, 0.24, 0.34, 0.24); b.glow = 0; pierLamp.add(b.mesh(mat, shadows)); // on its own: in 1980 the harbour has another
    },
  });
  for (const q of island.ruins) {
    const b = near(q.position.x, q.position.z), y = h(q.position.x, q.position.z);
    b.at(q.position.x, y, q.position.z, q.yaw);
    make[q.kind](b, q, y);
  }

  // ------------------------------------------------------------------ boulders strewn over the hills
  // as many at every quality, from a stream of their own: woods, and the courses laid round them, are placed by what stands here
  const want = 420, strew = ctx.rng('world/strewn');
  const bed = island.sites.paths.find((p) => p.to === 'tide')!.points;
  const taken = (x: number, z: number) => {
    const s = island.sites, d = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z);
    return s.braziers.some((p) => d(p.position) < 5) || s.shards.some((p) => d(p.position) < 5) || s.pages.some((p) => d(p.position) < 5)
      || s.lighthouses.some((p) => d(p.base) < 15) || s.chimes.some((p) => d(p.top) < 5) || d(s.launch.position) < 14 || d(s.landing.position) < 12
      || island.ruins.some((q) => d(q.position) < q.radius + 1.5) || bed.some((p) => d(p) < 6);
  };
  for (let k = 0, tries = 0; k < want && tries < want * 14; tries++) {
    const x = (strew() - 0.5) * 1150, z = (strew() - 0.5) * 1150, y = h(x, z);
    if (y < 0.3 || island.pathAt(x, z) > 0.02 || island.pitchAt(x, z) < 9 || island.fieldAt(x, z) < 2) continue;
    const sl = island.slopeAt(x, z);
    // more of them on broken ground and along the tide line
    if (strew() > 0.12 + sl * 3.2 + (y < 3.5 ? 0.5 : 0) + (y > 80 ? 0.35 : 0) || sl > 0.42 || taken(x, z)) continue;
    const w = Math.min(0.5 + Math.pow(strew(), 3.2) * 3.6, island.strandAt(x, z) ? 1.05 : 9), b = near(x, z);
    b.at(x, y, z, 0);
    b.set(Surf.Stone, y < 3 ? 0x6c6a68 : k % 3 ? 0x83807b : 0x97938a);
    b.rock(0, -0.22 * w, 0, w, w * (0.6 + strew() * 0.35), w * (0.7 + strew() * 0.4));
    if (w > 1.1) colliders.push({ kind: 'cylinder', x, z, r: w * 0.44, y0: y - 1, y1: y + w * 0.45 });
    k++;
  }
  cells.forEach(done);

  // ------------------------------------------------------------------ smoke from the chimneys of lit cottages
  {
    const N = ctx.quality === 'low' ? 9 : 18, q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', q.getAttribute('position')); g.setIndex(q.getIndex());
    const at: number[] = [], sd: number[] = [];
    for (const s of smokes) for (let k = 0; k < N; k++) { at.push(...s); sd.push(k / N, r()); }
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(sd), 2));
    g.instanceCount = sd.length / 2;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...shared, uHome: home, tNoise: shared.tNoise },
      vertexShader: /* glsl */ `${ATM}\nattribute vec4 aAt; attribute vec2 aSeed; uniform float uHome[5]; varying vec2 vQ; varying float vA, vR; varying vec3 vP;
        void main() {
          float on = 0.0; for (int i = 0; i < 5; i++) if (abs(aAt.w - float(i)) < 0.5) on = uHome[i];
          float t = fract(aTime / 11.0 + aSeed.x), s = t * 11.0; s -= 0.95 * (1.0 - exp(-s)); // it wells up out of the pot before the air takes it
          vec3 p = aAt.xyz + vec3(0.0, s * 0.95 * (1.0 - 0.45 * min(aWindPow, 1.0)), 0.0);
          p.xz += aWindDir * s * (0.12 + 0.95 * aWindPow) * smoothstep(-0.02, 0.22, t) + vec2(sin(s * 0.8 + aSeed.y * 6.0), cos(s * 0.7 + aSeed.y * 9.0)) * 0.28 * t;
          float a = aSeed.y * 6.28 + s * 0.15, size = 0.15 + 0.55 * smoothstep(0.0, 0.16, t) + 1.45 * t; // no wider than the pot as it leaves it
          vQ = position.xy; vR = aSeed.y; vA = on * smoothstep(0.0, 0.035, t) * (1.0 + 1.1 * smoothstep(0.16, 0.0, t)) * (1.0 - t) * sqrt(1.0 - t) * 0.40;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size * step(0.004, on);
          vP = p; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; varying vec2 vQ; varying float vA, vR; varying vec3 vP;
        void main() {
          float n = texture2D(tNoise, vQ * 0.09 + vR * 7.0).r, e = smoothstep(1.0, 0.15, length(vQ) + (n - 0.5) * 0.9) * smoothstep(1.0, 0.2, length(vQ));
          vec4 hz = skHaze(cameraPosition, vP);
          vec3 c = vec3(0.72, 0.74, 0.78) * (aAmbSky * 1.5 + aSunCol * 0.34);
          gl_FragColor = vec4(mix(c, hz.rgb, hz.w), e * vA);
        }`,
    });
    extra.push(m);
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = 21;
    object.add(mesh);
  }
  const yule = (on: boolean) => { holly.visible = on; if (homeHolly) homeHolly.visible = on; };
  /** Thatch on, doors painted, fires lit: once the last lamp is */
  const mend = (on: boolean, washing = true, festive = true) => {
    if (village) { village.washing.visible = washing; village.festive.visible = festive; }
    if (!village || village.mended === on) return;
    village.mended = on; village.ruin.visible = !on; village.homes.visible = on;
    for (const [w, y0, y1] of village.walls) { w.y0 = on ? y0 : -500; w.y1 = on ? y1 : -500; }
  };
  return { mend, dryWall, pierLamp, yule, object, spots, colliders, glow, home, material: mat, dispose() { extra.forEach((e) => e.dispose()); mat.dispose(); object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); } };
}
