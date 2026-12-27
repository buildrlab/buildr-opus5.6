import * as THREE from 'three';
import type { Collider, Ctx, GameState, Sites, Spot } from '../core/types';
import { shared } from './atmosphere';
import { Builder, Surf } from './build';
import { spun } from './friel';
import type { Island } from './island';
import { HOLD, type Plots } from './plots';
import type { Week } from './week';

type V3 = [number, number, number];
/** Its rooms, in its own frame: the front, with the door, is +z. The outer room is to the left of the partition, the cell to the right. */
export const HOLDS = {
  x: HOLD.x - HOLD.wall, z: HOLD.z - HOLD.wall, eave: 2.45, ridge: 3.55,
  /** The partition: its middle and half its thickness; the cell door in it, along z; and how high that is */
  wall: 0.70, half: 0.15, door: [0.36, 1.34] as const, lintel: 1.92,
  /** The hole in the cell door */
  peep: [0.76, 0.96, 1.36, 1.54] as const,
  /** The cell's window in the back wall */
  window: { x: 2.45, w: 0.34, y0: 1.08, y1: 1.70 },
  table: { x: -1.75, z: -0.45, w: 0.62, d: 0.42, h: 0.74 }, lamp: [-1.75, 1.72, -0.45] as const,
} as const;
const FIGURES = 4;
/** Capitals as a nail makes them: straight strokes, in a box 1 wide and 1 high */
const LETTERS: Record<string, [number, number][][]> = (() => {
  const L = (s: string): [number, number][][] => s.split(' ').map((run) => run.split('-').map((p) => [Number(p[0]) / 4, Number(p[1]) / 4]));
  return { A: L('00-24-40 11-31'), B: L('00-04-34-33-22-02 22-41-30-00'), C: L('43-24-02-20-41'), D: L('00-04-24-42-20-00'), E: L('44-04-00-40 02-32'), F: L('00-04-44 02-32'), G: L('43-24-02-20-41-42-22'), H: L('00-04 40-44 02-42'), I: L('10-14'), J: L('34-31-20-01'), K: L('00-04 44-02-40'), L: L('04-00-40'), M: L('00-04-22-44-40'), N: L('00-04-40-44'), O: L('24-02-20-42-24'), P: L('00-04-34-43-32-02'), R: L('00-04-34-43-32-02 22-40'), S: L('43-24-03-41-20-01'), T: L('04-44 24-20'), U: L('04-01-20-41-44'), W: L('04-10-22-30-44'), Y: L('04-22-44 22-20'),
    0: L('24-02-20-42-24'), 1: L('03-14-10'), 2: L('03-24-43-00-40'), 3: L('04-44-22-41-20-01'), 4: L('30-34-01-41'), 6: L('34-01-20-41-22-01'), 7: L('04-44-10'), 8: L('22-03-24-43-22-01-20-41-22'), 9: L('10-43-24-03-22-43'), '.': L('00-10'), ',': L('10-01') };
})();

/** The coastguard's old watch-house by the pier, that does for a lock-up when there is need of one. */
export class Hold {
  readonly site: Sites['lockup'];
  /** Whoever else is in the room and should throw a shadow in the lamplight: where, and how tall. She is there already. */
  readonly figures: { x: number; z: number; tall: number }[] = [];
  private inside = false; private shut = true; private c = 1; private s = 0; private floor = 0; private x = 0; private z = 0;
  private roof: THREE.Object3D | null = null; private room: THREE.Object3D[] = [];

  constructor(private ctx: Ctx, island: Island, private week: Week, private colliders: Collider[], plots: Plots) {
    const p = plots.lockup; if (!p) return;
    const H = HOLDS, y = p.floor, at = (x: number, z: number, up = 0) => { const [X, Z] = spun(p, x, z); return new THREE.Vector3(X, y + up, Z); }, spot = (x: number, z: number, yaw: number): Spot => ({ position: at(x, z), yaw: p.yaw + yaw });
    this.x = p.x; this.z = p.z; this.floor = y; this.s = Math.round(Math.sin(p.yaw)); this.c = Math.round(Math.cos(p.yaw));
    // its floor is laid level over the ground, with a step before the door
    const local = (X: number, Z: number): [number, number] => [(X - p.x) * this.c - (Z - p.z) * this.s, (X - p.x) * this.s + (Z - p.z) * this.c];
    island.floors.push((X, Z, ground) => {
      if (Math.abs(X - p.x) > 7 || Math.abs(Z - p.z) > 7) return undefined;
      const [u, w] = local(X, Z); if (Math.abs(u) < HOLD.x && Math.abs(w) < HOLD.z) return y;
      // and one under the window at the back, banked up, where the watch would stand to look in
      if (w < -HOLD.z && w > -HOLD.z - 2.2 && Math.abs(u - H.window.x) < 0.7) return Math.max(ground, y - 0.14 - Math.max(0, -w - HOLD.z - 0.85) * 0.75);
      return Math.abs(u - HOLD.door) < 0.75 && w >= HOLD.z && w < HOLD.z + 1.3 ? Math.max(ground, y - (w - HOLD.z) * 0.36) : undefined;
    });
    const [ux, uz] = spun(p, H.window.x, -HOLD.z - 0.5), under = new THREE.Vector3(ux, island.heightAt(ux, uz), uz), [dx, dz] = spun(p, HOLD.door, HOLD.z + 1.35);
    this.site = {
      position: new THREE.Vector3(dx, island.heightAt(dx, dz), dz), yaw: p.yaw + Math.PI, cell: spot(2.35, 0.15, Math.PI), door: at(1.35, (H.door[0] + H.door[1]) / 2), window: at(H.window.x, -H.z + 0.6),
      under: { position: under, yaw: p.yaw }, wall: at(2.45, H.z - 0.65), bunk: at(2.55, -0.5), table: spot(H.table.x, H.table.z, Math.PI),
    };
    this.build(p, y);
    // walls, in pieces round the doors
    const box = (x: number, z: number, hx: number, hz: number, y0: number, y1: number): Collider => { const [X, Z] = spun(p, x, z), turned = this.s !== 0; return { kind: 'box', x: X, z: Z, hx: turned ? hz : hx, hz: turned ? hx : hz, yaw: 0, y0: y + y0, y1: y + y1 }; };
    const W = HOLD.wall / 2, X = HOLD.x, Z = HOLD.z, D = HOLD.door, solid = [
      box(0, -Z + W, X, W, -3, 3), box(-X + W, 0, W, Z, -3, 3), box(X - W, 0, W, Z, -3, 3), box((-X + D - 0.53) / 2, Z - W, (X + D - 0.53) / 2, W, -3, 3), box((D + 0.53 + X) / 2, Z - W, (X - D - 0.53) / 2, W, -3, 3),
      box(H.wall, (-H.z + H.door[0]) / 2, H.half, (H.z + H.door[0]) / 2, -1, 2.6), box(H.wall, (H.z + H.door[1]) / 2, H.half, (H.z - H.door[1]) / 2, -1, 2.6),
      box(H.table.x, H.table.z, H.table.w, H.table.d, -1, H.table.h), box(H.x - 0.36, -0.55, 0.36, 0.98, -1, 0.5),
    ];
    const outer = box(D, Z - W, 0.53, 0.12, -1, 2.1), cell = box(H.wall, (H.door[0] + H.door[1]) / 2, 0.08, 0.49, -1, 2.0);
    this.colliders.push(...solid, outer, cell);
    week.also('hold-walls', new THREE.Group(), () => true, solid); week.also('hold-outer', new THREE.Group(), () => !this.inside || this.shut, [outer]); week.also('hold-cell', new THREE.Group(), () => this.shut && this.ajar < 0.5, [cell]);
  }

  /** How far the cell door stands open while it is being opened */
  private ajar = 0;
  /** The shut door, turned on its hinge by hand. Its boards are made where they stand in the world, so it is turned about the hinge and put back. */
  swing(open: number, up: number) {
    const o = this.room[0]; if (!o || !this.site) return; const was = this.ajar < 0.5; this.ajar = open; if (was !== open < 0.5) this.week.show();
    const u = HOLDS.wall - 0.03, w = HOLDS.door[1], hx = this.x + u * this.c + w * this.s, hz = this.z - u * this.s + w * this.c, a = 1.75 * open, c = Math.cos(a), s = Math.sin(a);
    o.rotation.y = a; o.position.set(hx - (hx * c + hz * s), up, hz - (-hx * s + hz * c));
  }

  set(inside: boolean, shut = true) { this.swing(0, 0); this.inside = inside; this.shut = shut; this.week.show(); if (this.roof) this.roof.visible = !inside; }

  private build(p: { x: number; z: number; yaw: number }, y: number) {
    const { week } = this, low = this.ctx.quality === 'low', H = HOLDS, X = HOLD.x, Z = HOLD.z, T = HOLD.wall, D = HOLD.door, W = H.window, r = this.ctx.rng('world/hold'), size = low ? 0.62 : 0.40;
    const off = y - week.ground(p.x, p.z); // a part stands on the ground at its middle; this one stands on its own floor
    const always = () => true, up = (yy: number) => yy + off;
    const doorway = (x: number, half: number, top: number) => (m: number, yy: number) => Math.abs(m - x) < half && yy < top;
    week.part('hold', p, always, (b) => {
      const G = () => up(0), stone = () => b.set(Surf.Stone, 0x7f7d78);
      const run = (a: [number, number], c: [number, number], tall: number, hole?: (t: number, yy: number, s: number) => boolean, top?: (t: number) => number, thick: number = T) => { stone(); b.wall([a, c], tall, thick, { size, ground: G, hole, top, trim: true }); };
      const inner = X - T / 2, z = Z - T / 2, front = doorway(X + D - T / 2, 0.60, 2.02), win = doorway(X + W.x - T / 2, W.w + 0.10, W.y1 + 0.06);
      // the walls, with a dark heart to them so that no light comes through between the stones
      run([-inner, z], [inner, z], H.eave, (_t, yy, s) => front(s, yy)); run([-inner, -z], [inner, -z], H.eave, (_t, yy, s) => yy > W.y0 - 0.12 && win(s, yy));
      const gable = (t: number) => (H.eave + (H.ridge - H.eave) * (1 - Math.abs(t - 0.5) * 2)) / H.ridge;
      run([-inner, -z], [-inner, z], H.ridge, undefined, gable); run([inner, -z], [inner, z], H.ridge, undefined, gable);
      b.set(Surf.Lime, 0x2a2926); const core = (x0: number, x1: number, y0: number, y1: number, zz: number) => b.box((x0 + x1) / 2, up(y0), zz, x1 - x0, y1 - y0, 0.26);
      core(-X + 0.1, D - 0.57, 0, H.eave, z); core(D + 0.57, X - 0.1, 0, H.eave, z); core(D - 0.57, D + 0.57, 2.0, H.eave, z);
      core(-X + 0.1, W.x - W.w - 0.04, 0, H.eave, -z); core(W.x + W.w + 0.04, X - 0.1, 0, H.eave, -z); core(W.x - W.w - 0.04, W.x + W.w + 0.04, 0, W.y0 - 0.02, -z); core(W.x - W.w - 0.04, W.x + W.w + 0.04, W.y1 + 0.02, H.eave, -z);
      for (const s of [-1, 1]) b.box(s * inner, up(0), 0, 0.26, H.eave, Z * 2 - 0.2);
      // footing down to the ground, corner stones, lintels, sills
      stone(); for (const [x, zz, w, d] of [[0, z, X * 2 + 0.16, T + 0.16], [0, -z, X * 2 + 0.16, T + 0.16], [-inner, 0, T + 0.16, Z * 2 + 0.16], [inner, 0, T + 0.16, Z * 2 + 0.16]]) { b.set(Surf.Stone, 0x6f6d68); b.box(x, up(-1.9), zz, w, 1.92, d, { jit: 0.004 }); }
      b.set(Surf.Stone, 0x94918a); for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0, yy = 0.02; yy < H.eave - 0.1; k++) { const h = 0.27 + r() * 0.06; b.box(sx * (X - (k & 1 ? 0.21 : 0.30)), up(yy), sz * (Z - (k & 1 ? 0.30 : 0.21)), k & 1 ? 0.46 : 0.64, h * 1.01, k & 1 ? 0.64 : 0.46, { round: true, worn: !low, jit: 0.025, shade: 0.9 + r() * 0.2 }); yy += h; }
      for (const s of [-1, 1]) b.box(D + s * 0.66, up(0), z, 0.26, 2.0, T + 0.07, { round: true, worn: !low, jit: 0.02 }); b.box(D, up(1.98), z, 1.76, 0.28, T + 0.09, { round: true, worn: !low, jit: 0.02 });
      for (const s of [-1, 1]) b.box(W.x + s * (W.w + 0.10), up(W.y0), -z, 0.20, W.y1 - W.y0 + 0.02, T + 0.05, { round: true, jit: 0.02 }); b.box(W.x, up(W.y1), -z, 1.24, 0.22, T + 0.07, { round: true, worn: !low, jit: 0.02 }); b.box(W.x, up(W.y0 - 0.16), -z, 1.14, 0.16, T + 0.14, { round: true, worn: !low, jit: 0.02 });
      b.set(Surf.Metal, 0x3a2c24); for (let k = -2; k <= 2; k++) b.bar([W.x + k * 0.135, up(W.y0 - 0.02), -z - 0.05], [W.x + k * 0.135, up(W.y1 + 0.02), -z - 0.05], 0.014, 7); b.box(W.x, up((W.y0 + W.y1) / 2 - 0.02), -z - 0.05, W.w * 2, 0.035, 0.018);
      // a slit where the watchman looked out at the pier, and the step
      b.set(Surf.Stone, 0x94918a); b.box(1.6, up(1.05), Z + 0.005, 0.46, 0.78, 0.05, { round: true, jit: 0.02 }); b.set(Surf.Paint, 0x070707); b.box(1.6, up(1.16), Z + 0.018, 0.15, 0.56, 0.05);
      b.set(Surf.Stone, 0x85827b); b.box(D, up(-0.75), Z + 0.42, 1.35, 0.72, 0.86, { round: true, worn: !low, jit: 0.03 });
      b.set(Surf.Stone, 0x807d76); b.box(W.x, up(-1.6), -Z - 0.42, 1.4, 1.45, 0.88, { round: true, worn: !low, jit: 0.02 }); for (let k = 0; k < 3; k++) b.box(W.x + (k - 1) * 0.04, up(-1.72 - k * 0.24), -Z - 0.98 - k * 0.30, 1.32, 1.42, 0.34, { round: true, worn: !low, jit: 0.03 });
      // the plate over the door
      b.set(Surf.Lime, 0xb9b3a2); b.box(D, up(2.34), Z + 0.02, 0.72, 0.17, 0.03); b.set(Surf.Lime, 0x4a4740); b.box(D, up(2.40), Z + 0.036, 0.52, 0.02, 0.008); b.box(D, up(2.45), Z + 0.036, 0.40, 0.02, 0.008);
    });
    this.roof = week.part('hold-roof', p, always, (b) => {
      const e = Z + 0.18, x0 = -X - 0.10, x1 = X + 0.10, Y0 = H.eave - 0.02, rise = H.ridge - H.eave + 0.10, rows = low ? 7 : 13, cols = low ? 14 : 30;
      b.set(Surf.Paint, 0x15161a); for (const s of [-1, 1]) { const a: V3 = [x0 + 0.05, up(Y0 - 0.03), s * e], c: V3 = [x1 - 0.05, up(Y0 - 0.03), s * e], d: V3 = [x1 - 0.05, up(Y0 + rise - 0.03), 0], f: V3 = [x0 + 0.05, up(Y0 + rise - 0.03), 0]; if (s > 0) b.quad(a, c, d, f); else b.quad(c, a, f, d); }
      for (const s of [-1, 1]) for (let j = 0; j < rows; j++) for (let k = 0; k < cols; k++) {
        const w = (x1 - x0) / cols, x = x0 + (k + 0.5 + (j & 1 ? 0.5 : 0)) * w; if (x > x1 - 0.01 || r() < 0.018) continue;
        const u0 = j / rows, u1 = Math.min(1, (j + 1.28) / rows), slip = r() < 0.03 ? 0.05 : 0, P = (u: number, X2: number, lift: number): V3 => [X2, up(Y0 + rise * (u - slip) + lift), s * e * (1 - u + slip)], sh = 0.75 + r() * 0.45;
        b.set(Surf.Slate, [0x4d535b, 0x565b60, 0x474c55, 0x5d5f60][Math.floor(r() * 4)]); const a = P(u0, x - w * 0.49, 0.03), c = P(u0, x + w * 0.49, 0.03 + r() * 0.008), d = P(u1, x + w * 0.49, 0.006), f = P(u1, x - w * 0.49, 0.006); if (s > 0) b.quad(a, c, d, f, sh); else b.quad(c, a, f, d, sh);
        if (!low) { const q = (v: V3): V3 => [v[0], v[1] - 0.018, v[2]]; if (s > 0) b.quad(q(a), q(c), c, a, 0.35); else b.quad(q(c), q(a), a, c, 0.35); }
      }
      b.set(Surf.Stone, 0x6b6964); for (let k = 0; k < 12; k++) b.box(x0 + (k + 0.5) * (x1 - x0) / 12, up(Y0 + rise - 0.04), 0, (x1 - x0) / 12 * 0.98, 0.12, 0.30, { round: true, jit: 0.03 });
      for (const s of [-1, 1]) for (let k = 0; k < 8; k++) for (const t of [-1, 1]) { const u = (k + 0.5) / 8; b.box(s * (X + 0.02), up(Y0 + rise * u - 0.08), t * e * (1 - u), 0.34, 0.16, e / 8 * 1.15, { round: true, jit: 0.03, tilt: t * 0.42 }); }
      b.chimney(-X + 0.55, up(H.ridge - 0.7), up(H.ridge + 0.72), 0, 0.72, 0.62, Surf.Stone, 0x77746e);
    });
    // boards of the two doors, as they stand shut and open
    const planks = (b: Builder, at: (u: number, v: number, w: number) => V3, tall: number, wide: number, skin: number, peep: boolean) => {
      // u across the door from its hinge, v up it, w out from its face
      const slab = (u0: number, u1: number, v0: number, v1: number, w0: number, w1: number, sh = 1) => { const c = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const, F = c.map(([u, v]) => at(u, v, w1)), K = c.map(([u, v]) => at(u, v, w0)); b.quad(F[0], F[1], F[2], F[3], sh); b.quad(K[1], K[0], K[3], K[2], sh); for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; b.quad(K[k], K[n], F[n], F[k], sh * 0.7); } };
      const n = 5, hw: readonly [number, number] = [0.32, 0.56];
      for (let k = 0; k < n; k++) { b.set(Surf.Wood, skin); const u0 = (k / n) * wide + 0.004, u1 = ((k + 1) / n) * wide - 0.004, sh = 0.75 + r() * 0.35; if (peep && u1 > hw[0] && u0 < hw[1]) { slab(u0, u1, 0.02, H.peep[2], 0, 0.06, sh); slab(u0, u1, H.peep[3], tall, 0, 0.06, sh); if (u0 < hw[0]) slab(u0, hw[0], H.peep[2], H.peep[3], 0, 0.06, sh); if (u1 > hw[1]) slab(hw[1], u1, H.peep[2], H.peep[3], 0, 0.06, sh); } else slab(u0, u1, 0.02, tall, 0, 0.06, sh); }
      b.set(Surf.Metal, 0x39302a); for (const v of [0.28, tall - 0.32]) { slab(0.0, wide * 0.92, v, v + 0.075, 0.06, 0.072); slab(0.0, wide * 0.92, v, v + 0.075, -0.012, 0); for (let k = 0; k < 6; k++) for (const w of [0.074, -0.014]) { const c = at(0.08 + k * wide * 0.155, v + 0.037, w); b.rock(c[0], c[1] - 0.012, c[2], 0.026, 0.026, 0.026); } }
      if (peep) for (let k = 0; k < 3; k++) b.bar(at(0.38 + k * 0.06, H.peep[2] - 0.02, 0.03), at(0.38 + k * 0.06, H.peep[3] + 0.02, 0.03), 0.009, 6);
      // the ring, and the long iron latch that has to be lifted
      for (const w of [0.09, -0.03]) for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, e = ((k + 1) / 10) * 6.283, R = 0.05; b.bar(at(wide - 0.14 + Math.sin(a) * R, 0.98 + Math.cos(a) * R, w), at(wide - 0.14 + Math.sin(e) * R, 0.98 + Math.cos(e) * R, w), 0.008, 5); }
      slab(wide - 0.30, wide + 0.03, 1.10, 1.135, 0.06, 0.08);
    };
    const swing = (x: number, z: number, ang: number) => (u: number, v: number, w: number): V3 => [x + Math.cos(ang) * u + Math.sin(ang) * w, up(v), z - Math.sin(ang) * u + Math.cos(ang) * w];
    week.part('hold-door', p, () => !this.inside || this.shut, (b) => planks(b, swing(D - 0.53, Z - 0.22, 0), 1.98, 1.06, 0x4c5a4e, false));
    week.part('hold-door-open', p, () => this.inside && !this.shut, (b) => planks(b, swing(D - 0.53, Z - 0.22, -1.35), 1.98, 1.06, 0x4c5a4e, false));
    this.room.push(
      week.part('hold-cell-door', p, () => this.shut, (b) => planks(b, swing(H.wall - 0.03, H.door[1], Math.PI / 2), H.lintel, H.door[1] - H.door[0], 0x5a4633, true)),
      week.part('hold-cell-door-open', p, () => !this.shut, (b) => planks(b, swing(H.wall - 0.03, H.door[1], Math.PI / 2 + 1.75), H.lintel, H.door[1] - H.door[0], 0x5a4633, true)),
      week.part('hold-room', p, always, (b) => this.furnish(b, up, r, low)),
    );
  }

  /** Flags, the partition, a table and two chairs under a lamp; and beyond the door a bunk, a bucket, and what a century of guests have scratched on the wall */
  private furnish(b: Builder, up: (y: number) => number, r: () => number, low: boolean) {
    const H = HOLDS;
    for (let z = -H.z; z < H.z - 0.05;) { const d = Math.min(0.55 + r() * 0.3, H.z - z); for (let x = -H.x; x < H.x - 0.05;) { let w = 0.55 + r() * 0.6; if (H.x - x - w < 0.4) w = H.x - x; b.set(Surf.Stone, [0x5f5d5a, 0x676560, 0x565553, 0x6d6a64][Math.floor(r() * 4)]); b.box(x + w / 2, up(-0.12), z + d / 2, w * 0.985, 0.12 + r() * 0.006, d * 0.98, { jit: 0.012, round: true, shade: 0.82 + r() * 0.3 }); x += w; } z += d; }
    // the partition, limewashed once
    b.set(Surf.Stone, 0x8d8a82); const X = H.wall;
    b.set(Surf.Lime, 0x2a2926); b.box(X, up(0), (-H.z + H.door[0]) / 2, 0.2, 2.6, H.z + H.door[0] - 0.02); b.box(X, up(0), (H.z + H.door[1]) / 2, 0.2, 2.6, H.z - H.door[1] - 0.02); b.box(X, up(H.lintel + 0.12), (H.door[0] + H.door[1]) / 2, 0.2, 0.6, 1);
    b.set(Surf.Stone, 0x86837c); b.wall([[X, -H.z], [X, H.z]], H.ridge - 0.1, H.half * 2, { size: low ? 0.6 : 0.42, ground: () => up(0), hole: (_t, yy, s) => s > H.z + H.door[0] - 0.12 && s < H.z + H.door[1] + 0.12 && yy < H.lintel + 0.2, top: (t) => (H.eave + (H.ridge - H.eave - 0.1) * (1 - Math.abs(t - 0.5) * 2)) / (H.ridge - 0.1) });
    for (const [z0, z1] of [[H.door[0] - 0.20, H.door[0] - 0.01], [H.door[1] + 0.01, H.door[1] + 0.20]]) for (let k = 0; k < 7; k++) b.box(X, up(k * H.lintel / 7), (z0 + z1) / 2, H.half * 2 + 0.03, H.lintel / 7, z1 - z0 + (k & 1 ? 0.10 : 0), { round: true, worn: !low, jit: 0.02, shade: 0.85 + r() * 0.25 });
    b.set(Surf.Stone, 0x86837c); b.box(X, up(H.lintel), (H.door[0] + H.door[1]) / 2, H.half * 2 + 0.04, 0.24, 1.24, { round: true, jit: 0.02 });
    // rafters and boards: from under them only, so that nothing is in the way of whoever looks in from above
    b.set(Surf.Wood, 0x6d5b48); const E = H.eave, rise = H.ridge - H.eave - 0.12; for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { const P = (u: number, x: number): V3 => [x, up(E - 0.10 + (rise + 0.10) * u), s * (H.z + 0.22) * (1 - u)]; const a = P(k / 7, -H.x - 0.2), c = P(k / 7, H.x + 0.2), d = P((k + 1) / 7, H.x + 0.2), f = P((k + 1) / 7, -H.x - 0.2); if (s > 0) b.quad(a, f, d, c, 0.7 + r() * 0.3); else b.quad(a, c, d, f, 0.7 + r() * 0.3); }
    // five couples under the boards, again only from below
    b.set(Surf.Wood, 0x8a7356); for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const x = -H.x + 0.35 + (k * (H.x * 2 - 0.7)) / 4, P = (u: number, X: number): V3 => [X, up(E - 0.21 + (rise + 0.09) * u), s * (H.z + 0.05) * (1 - u)]; const a = P(0, x - 0.055), c = P(0, x + 0.055), d = P(1, x + 0.055), f = P(1, x - 0.055); if (s > 0) b.quad(a, f, d, c, 0.9); else b.quad(a, c, d, f, 0.9); }
    // the table, two chairs, the lamp on its chain
    const t = H.table, L = H.lamp; for (let k = 0; k < 4; k++) { b.set(Surf.Wood, 0x7a5c3c); b.box(t.x, up(t.h - 0.035), t.z - t.d + (k + 0.5) * t.d / 2, t.w * 2, 0.035, t.d / 2 * 0.985, { jit: 0.004, shade: 0.8 + r() * 0.35 }); }
    b.set(Surf.Wood, 0x5c442c); for (const a of [-1, 1]) for (const c of [-1, 1]) b.box(t.x + a * (t.w - 0.07), up(0), t.z + c * (t.d - 0.07), 0.065, t.h - 0.03, 0.065); for (const c of [-1, 1]) b.box(t.x, up(t.h - 0.13), t.z + c * (t.d - 0.07), t.w * 2 - 0.16, 0.09, 0.025); for (const a of [-1, 1]) b.box(t.x + a * (t.w - 0.07), up(t.h - 0.13), t.z, 0.025, 0.09, t.d * 2 - 0.16);
    for (const s of [-1, 1]) { const z = t.z + s * 0.78, B = s * 0.19; b.set(Surf.Wood, 0x66492e); b.box(t.x, up(0.43), z, 0.40, 0.035, 0.38, { round: true }); for (const a of [-1, 1]) { b.bar([t.x + a * 0.17, up(0), z - B * 0.9], [t.x + a * 0.16, up(0.44), z - B * 0.85], 0.017, 6); b.bar([t.x + a * 0.175, up(0), z + B * 1.1], [t.x + a * 0.165, up(0.98), z + B * 1.25], 0.017, 6); } for (const yy of [0.62, 0.78, 0.92]) b.box(t.x, up(yy), z + B * 1.17, 0.33, 0.055, 0.016, { jit: 0.01 }); b.bar([t.x - 0.17, up(0.2), z], [t.x + 0.17, up(0.2), z], 0.011, 5); }
    b.set(Surf.Metal, 0x2a2927); b.bar([L[0], up(L[1] + 0.20), L[2]], [L[0], up(3.3), L[2]], 0.007, 4); b.lathe(L[0], L[2], [[0.015, up(L[1] + 0.21)], [0.05, up(L[1] + 0.17)], [0.14, up(L[1] + 0.10)], [0.15, up(L[1] + 0.09)]], 14); b.lathe(L[0], L[2], [[0.15, up(L[1] + 0.088)], [0.05, up(L[1] + 0.16)], [0, up(L[1] + 0.165)]], 14);
    b.glow = 9; b.set(Surf.Glow, 0xffd9a0); b.lathe(L[0], L[2], Array.from({ length: 13 }, (_, k): [number, number] => { const a = (k / 12) * 2.5; return k > 10 ? [0.0135, up(L[1] + 0.036 + (k - 10) * 0.018)] : [0.0315 * Math.sin(a) + (k > 7 ? 0.003 : 0), up(L[1] - 0.022 - 0.034 * Math.cos(a))]; }), 18); b.glow = 0;
    // on the wall behind him: a shelf of ledgers, a rack of keys, a tide table, coats' pegs, a cold hearth
    b.set(Surf.Wood, 0x4f3a27); b.box(-2.9, up(1.42), -H.z + 0.13, 1.35, 0.03, 0.22); for (let k = 0; k < 11; k++) { b.set(Surf.Paper, [0x5a2d25, 0x2f3b33, 0x6b5a3a, 0x30343f][Math.floor(r() * 4)]); b.box(-3.48 + k * 0.075, up(1.45), -H.z + 0.12, 0.05 + r() * 0.02, 0.24 + r() * 0.06, 0.18, { roll: k === 10 ? -0.3 : 0 }); }
    b.set(Surf.Lime, 0xcfc7ae); b.box(0.25, up(1.25), -H.z + 0.015, 0.36, 0.52, 0.01, { roll: 0.02 }); b.set(Surf.Lime, 0x57534a); for (let k = 0; k < 14; k++) b.box(0.25, up(1.30 + k * 0.03), -H.z + 0.022, 0.28, 0.006, 0.004);
    b.set(Surf.Wood, 0x4f3a27); b.box(H.wall - H.half - 0.015, up(1.5), -1.2, 0.03, 0.10, 0.7); for (let k = 0; k < 5; k++) { b.set(Surf.Metal, 0x4a4640); b.bar([H.wall - H.half - 0.03, up(1.55), -1.46 + k * 0.13], [H.wall - H.half - 0.075, up(1.565), -1.46 + k * 0.13], 0.007, 5); if (k !== 2) { b.bar([H.wall - H.half - 0.06, up(1.555), -1.46 + k * 0.13], [H.wall - H.half - 0.06, up(1.41), -1.46 + k * 0.13], 0.008, 5); b.box(H.wall - H.half - 0.06, up(1.40), -1.445 + k * 0.13, 0.008, 0.035, 0.035); } }
    b.set(Surf.Stone, 0x5b5853); b.box(-H.x + 0.13, up(0), 0.2, 0.26, 1.05, 1.3, { round: true, jit: 0.02 }); b.set(Surf.Lime, 0x0a0908); b.box(-H.x + 0.285, up(0.05), 0.2, 0.012, 0.75, 0.72);
    // the bunk: boards on trestles, a straw tick, a grey blanket
    const bx = H.x - 0.36, bz = -0.55; b.set(Surf.Wood, 0x59442e); for (let k = 0; k < 4; k++) b.box(bx - 0.27 + k * 0.18, up(0.37), bz, 0.172, 0.035, 1.92, { jit: 0.004, shade: 0.8 + r() * 0.3 }); for (const s of [-0.75, 0.75]) { b.box(bx, up(0.30), bz + s, 0.68, 0.07, 0.07); for (const a of [-1, 1]) b.box(bx + a * 0.29, up(0), bz + s, 0.06, 0.31, 0.06); }
    b.set(Surf.Lime, 0x8d8468); b.box(bx, up(0.40), bz, 0.66, 0.085, 1.84, { round: true, jit: 0.02 }); b.set(Surf.Lime, 0x55585a); b.box(bx - 0.01, up(0.47), bz + 0.28, 0.72, 0.035, 1.18, { round: true, jit: 0.03 }); b.set(Surf.Lime, 0x7a7355); b.box(bx, up(0.475), bz - 0.74, 0.46, 0.09, 0.28, { round: true, jit: 0.06 });
    b.set(Surf.Metal, 0x6f7678); b.lathe(1.22, -1.72, [[0.11, up(0)], [0.15, up(0.27)], [0.16, up(0.28)], [0.14, up(0.26)], [0.10, up(0.04)], [0, up(0.04)]], low ? 9 : 14);
    // what Delia sent up to her: a mug of tea and a scone, on a board on the blanket
    { const x = 3.42, z = -0.2, Y = 0.505; b.set(Surf.Wood, 0x8a6a45); b.box(x, up(Y), z, 0.26, 0.014, 0.34, { round: true, turn: 0.12 });
      b.set(Surf.Lime, 0xd8d2c2); b.lathe(x + 0.02, z - 0.09, [[0, up(Y + 0.016)], [0.036, up(Y + 0.016)], [0.040, up(Y + 0.03)], [0.041, up(Y + 0.105)], [0.036, up(Y + 0.105)], [0.035, up(Y + 0.088)]], low ? 10 : 18);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI, e = ((k + 1) / 6) * Math.PI; b.bar([x + 0.02, up(Y + 0.062 + Math.cos(a) * 0.026), z - 0.13 - Math.sin(a) * 0.026], [x + 0.02, up(Y + 0.062 + Math.cos(e) * 0.026), z - 0.13 - Math.sin(e) * 0.026], 0.005, 6); }
      b.set(Surf.Lime, 0x4a2a16); b.lathe(x + 0.02, z - 0.09, [[0.0355, up(Y + 0.088)], [0, up(Y + 0.0885)]], low ? 10 : 18);
      b.set(Surf.Lime, 0xcfc6b0); b.lathe(x - 0.01, z + 0.08, [[0, up(Y + 0.015)], [0.05, up(Y + 0.016)], [0.075, up(Y + 0.024)], [0.05, up(Y + 0.0205)], [0, up(Y + 0.02)]], low ? 12 : 20);
      b.set(Surf.Lime, 0xc99a5b); b.lathe(x - 0.01, z + 0.08, [[0.034, up(Y + 0.021)], [0.038, up(Y + 0.045)], [0.036, up(Y + 0.056)]], low ? 9 : 15); b.set(Surf.Lime, 0x9c6430); b.lathe(x - 0.01, z + 0.08, [[0.036, up(Y + 0.056)], [0.026, up(Y + 0.066)], [0, up(Y + 0.068)]], low ? 9 : 15); }
    // plaster, where the moon falls, and what they left on it
    { const z = H.z - 0.045, n = 46, hash = (k: number) => { const f = Math.sin(k * 127.1) * 43758.5453; return f - Math.floor(f); };
      const e = Array.from({ length: n }, (_, k): [number, number] => { const a = -(k / n) * 6.2832, c = Math.cos(a), s = Math.sin(a), q = 1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7) + (r() - 0.5) * 0.07; return [2.5 + Math.sign(c) * Math.abs(c) ** 0.55 * 0.93 * q, 1.1 + Math.sign(s) * Math.abs(s) ** 0.6 * 0.60 * q]; });
      // it was put on in two coats, and has been falling off the stones from the edges in ever since
      const N = low ? n : n * 3, rim = (inset: number, rough: number, salt: number) => Array.from({ length: N }, (_, k): [number, number] => {
        const t = (k / N) * n, i = Math.floor(t), f = t - i, p = e[i], q = e[(i + 1) % n], d = inset + (hash(k + salt) - 0.5) * rough + (hash(Math.floor(k / 5) + salt * 3) > 0.80 ? rough * 0.9 : 0);
        return [2.5 + (p[0] + (q[0] - p[0]) * f - 2.5) * (1 - d / 0.93), 1.1 + (p[1] + (q[1] - p[1]) * f - 1.1) * (1 - d / 0.60)];
      });
      const out = rim(0, 0.055, 1), lip = rim(0.030, 0.030, 1), top = rim(0.095, 0.075, 7), mid: V3 = [2.5, up(1.1), z], P = (v: [number, number], zz: number): V3 => [v[0], up(v[1]), zz];
      for (let k = 0; k < N; k++) {
        const g = (k + 1) % N;
        b.set(Surf.Lime, 0x807c70); b.tri(mid, P(top[k], z), P(top[g], z), 0.98);
        b.set(Surf.Lime, 0x55524a); b.quad(P(top[g], z), P(top[k], z), P(top[k], z + 0.008), P(top[g], z + 0.008), 0.7);
        b.set(Surf.Lime, 0x67635a); b.quad(P(top[g], z + 0.007), P(top[k], z + 0.007), P(lip[k], z + 0.009), P(lip[g], z + 0.009), 0.88 + 0.16 * hash(k));
        b.set(Surf.Lime, 0x4a4740); b.quad(P(lip[g], z + 0.009), P(lip[k], z + 0.009), P(out[k], z + 0.034), P(out[g], z + 0.034), 0.75); b.quad(P(out[g], z + 0.034), P(out[k], z + 0.034), P(out[k], z + 0.07), P(out[g], z + 0.07), 0.4);
      }
      const line = (ax: number, ay: number, qx: number, qy: number, wa: number, wq: number, zz: number, dx = 0, dy = 0) => { const l = Math.hypot(qx - ax, qy - ay) || 1, u = -(qy - ay) / l, v = (qx - ax) / l; b.quad([ax - u * wa + dx, ay - v * wa + dy, zz], [ax + u * wa + dx, ay + v * wa + dy, zz], [qx + u * wq + dx, qy + v * wq + dy, zz], [qx - u * wq + dx, qy - v * wq + dy, zz]); };
      // cracks, running in from where it let go
      b.set(Surf.Lime, 0x39362f); for (let c = 0; c < 6; c++) { let [x, y] = top[Math.floor(hash(c + 40) * N)], a = Math.atan2(1.1 - y, 2.5 - x) + (hash(c + 50) - 0.5) * 1.3; for (let k = 0; k < 7; k++) { const l = 0.025 + 0.035 * hash(c * 9 + k), X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; line(x, up(y), X, up(Y), 0.0016 * (1 - k / 8), 0.0016 * (1 - (k + 1) / 8), z - 0.0025); x = X; y = Y; a += (hash(c * 11 + k + 3) - 0.5) * 1.5; } }
      // each stroke is a groove: the dark of it, and the clean plaster turned up along one side by the point of whatever it was
      const cut = (text: string, x: number, y: number, h: number, w = 0.0042) => { let X = x; for (const ch of text) { for (const run of LETTERS[ch] ?? []) for (let k = 1; k < run.length; k++) {
        const j = () => (r() - 0.5) * 0.05, a = [X - (run[k - 1][0] + j()) * h * 0.62, up(y + (run[k - 1][1] + j()) * h)], q = [X - (run[k][0] + j()) * h * 0.62, up(y + (run[k][1] + j()) * h)], M = low ? 1 : 3;
        let [px, py] = a; for (let m = 1; m <= M; m++) { const t = m / M, sway = m < M ? h * 0.022 : 0, nx = a[0] + (q[0] - a[0]) * t + (hash(px * 91 + m) - 0.5) * sway, ny = a[1] + (q[1] - a[1]) * t + (hash(py * 83 + m) - 0.5) * sway, wa = w * (0.95 - 0.35 * (m - 1) / M), wq = w * (0.95 - 0.35 * t) * (0.8 + 0.4 * hash(nx * 57));
          b.set(Surf.Lime, 0xa7a294); line(px, py, nx, ny, wa * 1.05, wq * 1.05, z - 0.003, w * 0.55, -w * 0.55); b.set(Surf.Lime, 0x2b2822); line(px, py, nx, ny, wa * 0.85, wq * 0.85, z - 0.0045); px = nx; py = ny; } } X -= h * (ch === ' ' ? 0.5 : ch === 'I' || ch === '1' || ch === '.' || ch === ',' ? 0.42 : 0.80); } };
      cut('M. FRIEL, 1931', 3.14, 1.05, 0.118, 0.0088); cut('FOR SINGING', 3.04, 0.89, 0.104, 0.0076);
      cut('J. BOYLE 1887', 3.22, 1.44, 0.058); cut('ONE SHEEP', 3.20, 1.36, 0.048); cut('H. WARD', 2.36, 1.55, 0.062); cut('NOT ME', 2.30, 1.46, 0.052); cut('D.G. 1904', 2.12, 1.28, 0.055); cut('B. GILDEA', 3.20, 0.70, 0.056); cut('POTEEN', 3.16, 0.62, 0.050); cut('GOD IS GOOD', 2.42, 0.68, 0.046); cut('1862', 1.98, 0.92, 0.050);
      // somebody counted the days
      b.set(Surf.Lime, 0x34322d); for (let k = 0; k < 23; k++) { const X = 2.80 - k * 0.026 - Math.floor(k / 5) * 0.018, Y = 1.24 + r() * 0.006; if (k % 5 === 4) b.bar([X + 0.118, up(Y + 0.008), z - 0.001], [X + 0.008, up(Y + 0.05), z - 0.001], 0.0022, 3); else b.bar([X, up(Y), z - 0.001], [X + 0.004, up(Y + 0.062), z - 0.001], 0.0022, 3); }
    }
    // an iron ring in the wall, and straw
    b.set(Surf.Metal, 0x3a2c24); b.bar([H.x - 0.02, up(1.0), 1.2], [H.x - 0.07, up(1.0), 1.2], 0.012, 6); for (let k = 0; k < 10; k++) { const a = k * 0.6283, e = a + 0.6283; b.bar([H.x - 0.07 - 0.0, up(0.93 + Math.cos(a) * 0.065), 1.2 + Math.sin(a) * 0.065], [H.x - 0.07, up(0.93 + Math.cos(e) * 0.065), 1.2 + Math.sin(e) * 0.065], 0.008, 5); }
    b.set(Surf.Thatch, 0xa08a55); for (let k = 0; k < (low ? 24 : 70); k++) { const x = 1.1 + r() * 2.0, z = -1.9 + r() * 3.6, a = r() * 6.28, l = 0.05 + r() * 0.1; b.bar([x, up(0.012), z], [x + Math.cos(a) * l, up(0.016), z + Math.sin(a) * l], 0.0028, 3); }
  }

  /** The lamp, the moon through the bars, and whose shadow falls where: read by skHold in glsl.ts */
  update(state: GameState, eye: THREE.Vector3) {
    if (!this.site) return;
    const near = this.week.on && Math.hypot(eye.x - this.x, eye.z - this.z) < 26, A = shared.uAtm.value, set = (k: number, a: number, b: number, c: number, d: number) => { A[k * 4] = a; A[k * 4 + 1] = b; A[k * 4 + 2] = c; A[k * 4 + 3] = d; }, t = state.time;
    // until somebody goes in there is nothing to see through the bars but the dark
    for (const o of this.room) if (!near) o.visible = false;
    if (near && !this.room[2].visible) this.week.show(); if (this.roof) this.roof.visible = this.week.on && !this.inside;
    set(50, this.x, this.floor, this.z, near ? 1 : 0);
    set(51, this.s, this.c, this.shut ? 1 - this.ajar : 0, this.inside ? 1 + 0.025 * Math.sin(t * 7.3) * Math.sin(t * 3.1) + 0.02 * Math.sin(t * 17) : 0);
    for (let k = 0; k < FIGURES; k++) { const f = k ? this.figures[k - 1] : state.player.position, tall = k ? this.figures[k - 1]?.tall ?? 0 : 1.52; if (f) set(52 + k, f.x, f.z, tall, 1); else set(52 + k, 0, 0, 0, 0); }
  }
}
