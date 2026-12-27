import * as THREE from 'three';
import type { Collider, Ctx, GameState, World } from '../core/types';
import { seaAt } from '../core/swell';
import { Builder, Surf } from './build';
import type { Island } from './island';
import { Linen } from './linen';
import { lantern } from './yule';
import { shared } from './atmosphere';

/** What the days of the week leave behind them on the island. */
export type Left = 'boards' | 'smoke' | 'flock' | 'boats' | 'colours' | 'fire' | 'light' | 'music';
export const LEFT: readonly Left[] = ['boards', 'smoke', 'flock', 'boats', 'colours', 'fire', 'light', 'music'];
type V3 = [number, number, number];
type Wall = (b: Builder, y: number, pts: [number, number][], height: number, o?: { thick?: number; top?: (t: number) => number; cope?: boolean; size?: number }) => void;

/** The parish's colours: the county's green and gold */
const GREEN = 0x14713c, GOLD = 0xf0b41c;
const IRON = 0x23282d, WOOD = 0x9b7a4d;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The island in 1980: half empty, and a little more alive after each day of the story. Everything is built at the start and only
 * shown, hidden and made solid here, so a day can change while she is asleep without a hitch.
 */
export class Week {
  readonly object = new THREE.Group();
  /** True once the story has asked for any of it. Before that the island keeps the old story of the lamps. */
  on = false;
  readonly left: Record<Left, boolean> = { boards: false, smoke: false, flock: false, boats: false, colours: false, fire: false, light: false, music: false };
  /** The mended field, for the sheep: its middle, how far they can stand from it, and the gate. */
  readonly fold: { x: number; y: number; z: number; r: number; gate: V3; yaw: number } | null = null;
  /** The fire bowl at the tomb: where its flame stands. */
  readonly bowl: { x: number; y: number; z: number } | null = null;
  private groups = new Map<string, { o: THREE.Object3D; when: () => boolean; walls: [Collider, number, number][] }>();
  private boat: THREE.Object3D | null = null;
  private slope = new THREE.Vector3();
  private sea: World; private solid: Collider[];
  private extra: { dispose(): void }[] = [];

  constructor(private ctx: Ctx, private island: Island, private built: THREE.Material, private colliders: Collider[], private kit: { dryWall: Wall }, groves: readonly { x: number; z: number; r?: number }[]) {
    this.sea = { heightAt: island.heightAt } as World;
    // only what stands there at every quality may decide where things go, since rides are laid round them
    this.solid = [...colliders.filter((c) => c.kind === 'box' || c.r >= 1.4), ...groves.map((g): Collider => ({ kind: 'cylinder', x: g.x, z: g.z, r: Math.min(g.r ?? 5, 7), y0: 0, y1: 1 }))];
    this.object.name = 'week';
    this.object.visible = false;
    this.village(); this.pub(); this.field(); this.quay(); this.tomb(); this.tau(); this.turf();
    this.show();
  }

  /** Builds one thing in a place's own frame, to be seen (and to stop her) only while `when` says so. */
  part(name: string, at: { x: number; z: number; yaw: number }, when: () => boolean, make: (b: Builder, y: number, g: (x: number, z: number) => number, cloth: Linen) => void) {
    const low = this.ctx.quality === 'low', shadows = !low, h = this.island.heightAt, b = new Builder(this.ctx.rng(`world/week/${name}`), low), y = h(at.x, at.z), first = this.colliders.length;
    b.at(at.x, y, at.z, at.yaw);
    const cloth = new Linen(), g = (x: number, z: number) => { const [wx, wz] = b.world(x, z); return h(wx, wz) - y; };
    make(b, y, g, cloth);
    const o = new THREE.Group(); if (b.triangles) o.add(b.mesh(this.built, shadows));
    if (cloth.some) { const m = cloth.mesh(shadows); o.add(m.mesh); this.extra.push(m); }
    o.name = name; this.object.add(o);
    this.groups.set(name, { o, when, walls: this.colliders.slice(first).map((w) => [w, w.y0, w.y1]) });
    return o;
  }
  post(b: Builder, x: number, z: number, r: number, h: number) {
    const [wx, wz] = b.world(x, z), g = this.island.heightAt(wx, wz);
    this.colliders.push({ kind: 'cylinder', x: wx, z: wz, r, y0: g - 1, y1: g + h });
  }
  ground(x: number, z: number) { return this.island.heightAt(x, z); }
  /** Something made elsewhere, to be shown and hidden, and made solid, along with the rest */
  also(name: string, o: THREE.Object3D, when: () => boolean, walls: Collider[]) { this.groups.set(name, { o, when, walls: walls.map((w) => [w, w.y0, w.y1]) }); }
  /** A pole with a flag at the head of it, half green and half gold */
  private flag(b: Builder, cloth: Linen, x: number, y: number, z: number, tall: number, yaw: number, long = 1.5) {
    b.set(Surf.Wood, 0xa98d63); b.bar([x, y - 0.3, z], [x, y + tall, z], 0.032, 6, 0.022); b.set(Surf.Paint, 0xd9a520); b.rock(x, y + tall - 0.03, z, 0.09, 0.09, 0.09);
    const [wx, wz] = b.world(x, z), by = b.height, s = Math.sin(yaw), c = Math.cos(yaw);
    cloth.sheet([wx, by + y + tall - 0.08, wz], [wx + s * long, by + y + tall - 0.12, wz + c * long], long * 0.62, (_v, u) => (u < 0.5 ? GREEN : GOLD), undefined, 6, 4);
  }

  /** The middle of the foot of Una's door, on the face of the wall. */
  door: { x: number; y: number; z: number } | null = null;
  /** Three houses standing in the village: Nóra's, one that is dark until the last night, and Una's, with boards across it until Monday. */
  private village() {
    const q = this.island.ruins.find((p) => p.kind === 'village'); if (!q) return;
    const at = { x: q.position.x, z: q.position.z, yaw: q.yaw }, L = this.left;
    // the blue door: Una's, shut up by the county until somebody comes home to it
    const z = -4 + 2.7, X = -12 + 0.6;
    const plankers = (b: Builder, r: () => number) => (x0: number, y0: number, x1: number, y1: number, w: number, zz: number) => {
      const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, P = (a: number, e: number, d: number): V3 => [x0 + ux * a * l - uy * e * w / 2, y0 + uy * a * l + ux * e * w / 2, zz + d];
      b.set(Surf.Wood, [0x8f8672, 0x7c7260, 0xa0947c][Math.floor(r() * 3)]); const sh = 0.8 + r() * 0.3;
      b.quad(P(0, -1, 0.03), P(1, -1, 0.03), P(1, 1, 0.03), P(0, 1, 0.03), sh); b.quad(P(0, 1, 0.03), P(1, 1, 0.03), P(1, 1, 0), P(0, 1, 0), sh * 1.1); b.quad(P(1, -1, 0.03), P(0, -1, 0.03), P(0, -1, 0), P(1, -1, 0), sh * 0.6);
      b.set(Surf.Metal, 0x3a2a20); for (const a of [0.06, 0.94]) { const p = P(a, 0.2, 0.034); b.box(p[0], p[1] - 0.012, p[2], 0.024, 0.024, 0.012); }
    };
    // nettles where the step was swept, and nobody but her to walk through them
    const nettles = (b: Builder, g: (x: number, z: number) => number, r: () => number, step: boolean) => {
      for (let k = 0; k < 90; k++) { const x = -15.6 + r() * 7.4, zz = z + 0.25 + r() * r() * 1.1, t = g(x, zz), H = 0.3 + r() * 0.55, a = r() * 6.28, c = Math.cos(a), s = Math.sin(a), shades = [0, 1, 2, 3].map(() => 0.7 + r() * 0.5);
        if ((Math.abs(x - X) < 0.95) !== step) continue;
        // leaves in pairs, each pair across the one below, hanging a little, with the flowers in strings under the upper ones
        const lx = c * H * 0.10, lz = s * H * 0.10, at = (q: number): V3 => [x + lx * q * q, t + H * q, zz + lz * q * q], green = [0x4c6e2e, 0x5a7f36, 0x426330][k % 3], tiers = b.coarse ? 4 : 6;
        b.set(Surf.Lime, 0x55662f); b.bar(at(0), at(0.6), 0.0055, 4); b.bar(at(0.6), at(1), 0.0045, 4, 0.002);
        b.borrow(r, () => {
          for (let e = 0; e < tiers; e++) {
            const q = 0.24 + (e / (tiers - 1)) * 0.75, l = (0.145 - 0.10 * q ** 3) * shades[e & 3] * (0.75 + H * 0.4), turn = a + (e & 1) * 1.57;
            b.set(Surf.Lime, green);
            for (const d of [0, 3.14]) b.leaf(at(q), turn + d + (r() - 0.5) * 0.4, l, l * 0.62, 0.55 - 0.25 * q, -0.75 + 0.7 * q, 0.35, 0.22, b.coarse ? 2 : 3);
            if (q > 0.5 && q < 0.95 && !b.coarse) { b.set(Surf.Lime, 0x8d9a58); for (const d of [0.8, 3.9]) { const o = at(q), dx = Math.sin(turn + d), dz = Math.cos(turn + d); b.bar(o, [o[0] + dx * 0.035, o[1] - 0.012, o[2] + dz * 0.035], 0.002, 3); b.bar([o[0] + dx * 0.035, o[1] - 0.012, o[2] + dz * 0.035], [o[0] + dx * 0.05, o[1] - 0.06, o[2] + dz * 0.05], 0.0045, 3, 0.002); } }
          }
        }); }
    };
    this.part('boarded', at, () => !L.smoke && !L.music, (b, _y, g) => {
      const r = this.ctx.rng('world/week/boards'), G = g(-12, z), F = z + 0.17, plank = plankers(b, r);
      // the windows, from outside to outside
      for (const w of this.glass) for (let k = 0; k < 4; k++) plank(w - 0.62, G + 0.96 + k * 0.25 + (r() - 0.5) * 0.05, w + 0.62, G + 0.96 + k * 0.25 + (r() - 0.5) * 0.07, 0.20, F);
      nettles(b, g, this.ctx.rng('world/week/nettles'), false);
    });
    // the door on its own: she takes these down herself (src/saga/boards.ts)
    this.part('boarded-door', at, () => !L.boards && !L.smoke && !L.music, (b, _y, g) => {
      const r = this.ctx.rng('world/week/door'), G = g(-12, z), F = z + 0.17, plank = plankers(b, r);
      const [wx, wz] = b.world(X, F); this.door = { x: wx, y: b.height + G, z: wz };
      // the open half of the door stands back against the wall, so the boards go over the dark
      for (let k = 0; k < 5; k++) plank(X - 0.66, G + 0.34 + k * 0.38 + (r() - 0.5) * 0.07, X + 0.66, G + 0.34 + k * 0.38 + (r() - 0.5) * 0.12, 0.19, F);
      plank(X - 0.60, G + 0.18, X + 0.58, G + 2.0, 0.15, F + 0.035);
      // the county's notice
      b.set(Surf.Lime, 0xe9e2cf); b.box(X + 0.02, G + 1.18, F + 0.075, 0.30, 0.40, 0.008, { roll: 0.05 }); b.set(Surf.Lime, 0x55524c); for (let k = 0; k < 6; k++) b.box(X + 0.02 - (k === 5 ? 0.04 : 0), G + 1.50 - k * 0.05, F + 0.081, k ? 0.22 - (k === 5 ? 0.08 : 0) : 0.14, k ? 0.012 : 0.03, 0.006, { roll: 0.05 });
      nettles(b, g, this.ctx.rng('world/week/nettles'), true);
    });
    // green and gold from thatch to thatch, and a flag at each gable
    this.part('village-colours', at, () => L.colours, (b, y, g, cloth) => {
      b.at(0, 0, 0, 0);
      const lines: [V3, V3][] = []; { const o = new Builder(() => 0, true).at(at.x, y, at.z, at.yaw), w = (x: number, up: number, z: number): V3 => { const [wx, wz] = o.world(x, z); return [wx, this.island.heightAt(wx, wz) + up, wz]; };
        lines.push([w(4.3, 2.7, 1.75), w(8.3, 2.7, 5.3)], [w(-4.3, 2.7, 1.75), w(-8.4, 2.6, -1.2)], [w(-4.3, 2.65, 1.8), w(-4.0, 3.0, 10.2)], [w(4.3, 2.65, 1.8), w(3.2, 3.0, 11.6)], [w(-4.0, 3.0, 10.2), w(3.2, 3.0, 11.6)]); }
      b.set(Surf.Metal, 0x8a8678); for (const [p, q2] of lines) { const c = cloth.bunting(p, q2, 0.42, [GREEN, GOLD]); for (let k = 0; k < 12; k++) b.bar(c[k], c[k + 1], 0.008, 3); }
      b.at(at.x, y, at.z, at.yaw);
      for (const [x, z] of [[-4.0, 10.2], [3.2, 11.6]] as const) { b.set(Surf.Wood, 0x8a6d47); b.bar([x, g(x, z) - 0.4, z], [x, g(x, z) + 3.1, z], 0.05, 6); this.post(b, x, z, 0.12, 3); }
      for (const [x, z, t] of [[4.9, 2.2, 4.8], [-7.6, -1.0, 4.4], [15.9, 5.4, 4.6]]) { this.flag(b, cloth, x, g(x, z), z, t, at.yaw + 0.7); this.post(b, x, z, 0.10, 3); }
    });
    this.pools.push({ at, lanterns: [[-2.7, 2.2, 3.4], [2.7, 2.2, 3.4], [-2.2, 2.3, 8.6], [1.9, 2.3, 8.9], [6.4, 2.0, 4.6], [-5.9, 2.0, 1.7]],
      panes: [[[-2.6, 1.3, 2.3], () => true], [[2.6, 1.3, 2.3], () => true], [[9.8, 1.3, -0.9], () => L.smoke], [[-14.5, 1.3, -0.6], () => L.smoke]] });
    // paper lanterns over the yard, and one by each door
    this.part('village-lanterns', at, () => L.music, (b, _y, g) => {
      const COL = [0xe8a23a, 0xd9543c, 0xf0d27a, 0xc8703a], runs: [V3, V3][] = [[[-4.4, 2.35, 1.9], [4.4, 2.35, 1.9]], [[4.4, 2.35, 1.9], [8.2, 2.4, 5.4]], [[-4.4, 2.35, 1.9], [-8.3, 2.3, -1.1]], [[-4.0, 2.75, 10.2], [3.2, 2.75, 11.6]], [[-4.4, 2.35, 1.9], [-4.0, 2.75, 10.2]], [[4.4, 2.35, 1.9], [3.2, 2.75, 11.6]]];
      let n = 0;
      for (const [p, e] of runs) {
        const m = Math.max(3, Math.round(Math.hypot(e[0] - p[0], e[2] - p[2]) / 1.5)), P = (t: number): V3 => { const x = lerp(p[0], e[0], t), z = lerp(p[2], e[2], t); return [x, lerp(p[1] + g(p[0], p[2]), e[1] + g(e[0], e[2]), t) - 0.34 * 4 * t * (1 - t), z]; };
        b.set(Surf.Metal, 0x2b2018); for (let k = 0; k < 10; k++) b.bar(P(k / 10), P((k + 1) / 10), 0.007, 3);
        for (let k = 0; k < m; k++) { const c = P((k + 0.5) / m); lantern(b, c[0], c[1], c[1] - 0.30, c[2], COL[n++ % 4], 9); }
      }
      for (const [x, z] of [[-4.0, 10.2], [3.2, 11.6]] as const) { b.set(Surf.Wood, 0x8a6d47); b.bar([x, g(x, z) - 0.4, z], [x, g(x, z) + 2.95, z], 0.045, 6); }
    });
  }
  /** Where the blue house has its front windows, along the village's own x: set by the house itself (places.ts) */
  private get glass() { return [-12 - 2.55]; }

  /** The pub: a sagging line of green and gold over the road, and lanterns on the big night. */
  private pub() {
    const q = this.island.ruins.find((p) => p.kind === 'pub'); if (!q) return;
    const at = { x: q.position.x, z: q.position.z, yaw: q.yaw }, L = this.left, X = [-6.0, 5.4];
    this.part('pub-colours', at, () => L.colours, (b, y, g, cloth) => {
      const w = (x: number, up: number, z: number): V3 => { const [wx, wz] = b.world(x, z); return [wx, y + g(x, z) + up, wz]; }, runs: [V3, V3][] = [[w(X[0], 2.32, 2.95), w(-0.3, 2.42, 2.95)], [w(-0.3, 2.42, 2.95), w(X[1], 2.32, 2.95)]];
      this.flag(b, cloth, -6.6, g(-6.6, 3.3), 3.3, 5.0, at.yaw + 0.8, 1.7); this.flag(b, cloth, 5.1, g(5.1, 3.4), 3.4, 5.0, at.yaw + 0.8, 1.7);
      this.post(b, -6.6, 3.3, 0.1, 3); this.post(b, 5.1, 3.4, 0.1, 3);
      b.at(0, 0, 0, 0); b.set(Surf.Metal, 0x8a8678); for (const [p, e] of runs) { const c = cloth.bunting(p, e, 0.22, [GREEN, GOLD]); for (let k = 0; k < 12; k++) b.bar(c[k], c[k + 1], 0.008, 3); }
    });
    this.pools.push({ at, lanterns: [[-4.9, 2.0, 4.1], [-2.0, 2.1, 4.6], [1.0, 2.1, 4.6], [3.9, 2.0, 4.1]], panes: [[[-3.0, 1.3, 3.2], () => true], [[1.8, 1.3, 3.2], () => true]] });
    this.part('pub-lanterns', at, () => L.music, (b, _y, g) => {
      const COL = [0xe8a23a, 0xd9543c, 0xf0d27a, 0xc8703a], P = (t: number): V3 => { const x = lerp(X[0], X[1], t); return [x, g(x, 3.3) + 2.42 - 0.10 * Math.sin(t * Math.PI * 4) ** 2, 3.12]; };
      b.set(Surf.Metal, 0x2b2018); for (let k = 0; k < 16; k++) b.bar(P(k / 16), P((k + 1) / 16), 0.007, 3);
      for (let k = 0; k < 9; k++) { const c = P((k + 0.5) / 9); lantern(b, c[0], c[1], c[1] - 0.30, c[2], COL[k % 4], 9); }
    });
    // both sides of the road past it, for the big night and for the match
    const pts = this.island.sites.paths.flatMap((p) => p.points.map((e, i) => ({ e, n: p.points[Math.min(i + 1, p.points.length - 1)], d: Math.hypot(e.x - q.position.x, e.z - q.position.z) }))).filter((e) => e.d > 13 && e.d < 34).sort((a, b) => a.d - b.d);
    const h = this.island.heightAt, free = (x: number, z: number) => this.solid.every((c) => Math.hypot(c.x - x, c.z - z) > (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r) + 0.5);
    const spots: { l: V3; r: V3 }[] = [];
    for (const { e, n } of pts) {
      if (spots.length > 2) break;
      const dx = n.x - e.x, dz = n.z - e.z, d = Math.hypot(dx, dz) || 1, sx = -dz / d, sz = dx / d, w = 4.1, l: V3 = [e.x + sx * w, 0, e.z + sz * w], r: V3 = [e.x - sx * w, 0, e.z - sz * w];
      if (d < 0.01 || !free(l[0], l[2]) || !free(r[0], r[2]) || this.island.pathAt(l[0], l[2]) > 0.2 || this.island.pathAt(r[0], r[2]) > 0.2 || spots.some((s) => Math.hypot(s.l[0] - l[0], s.l[2] - l[2]) < 7 || Math.hypot(s.r[0] - r[0], s.r[2] - r[2]) < 7)) continue;
      l[1] = h(l[0], l[2]); r[1] = h(r[0], r[2]); if (Math.abs(l[1] - r[1]) > 1.6) continue;
      spots.push({ l, r });
    }
    if (!spots.length) return;
    const base = { x: spots[0].l[0], z: spots[0].l[2], yaw: 0 };
    this.part('road-poles', base, () => L.colours || L.music, (b) => {
      b.at(0, 0, 0, 0); b.set(Surf.Wood, 0x7d6748);
      for (const s of spots) for (const p of [s.l, s.r]) { b.bar([p[0], p[1] - 0.4, p[2]], [p[0], p[1] + 4.1, p[2]], 0.06, 7, 0.045); this.colliders.push({ kind: 'cylinder', x: p[0], z: p[2], r: 0.13, y0: p[1] - 1, y1: p[1] + 3 }); }
    });
    const head = (p: V3): V3 => [p[0], p[1] + 4.0, p[2]];
    this.part('road-colours', base, () => L.colours, (b, _y, _g, cloth) => { b.at(0, 0, 0, 0); b.set(Surf.Metal, 0x8a8678); for (const s of spots) { const c = cloth.bunting(head(s.l), head(s.r), 0.45, [GREEN, GOLD]); for (let k = 0; k < 12; k++) b.bar(c[k], c[k + 1], 0.008, 3); } });
    this.part('road-lanterns', base, () => L.music, (b) => {
      b.at(0, 0, 0, 0); const COL = [0xe8a23a, 0xd9543c, 0xf0d27a, 0xc8703a];
      spots.forEach((s, j) => { const p = head(s.l), e = head(s.r), P = (t: number): V3 => [lerp(p[0], e[0], t), lerp(p[1], e[1], t) - 0.15 - 0.5 * 4 * t * (1 - t), lerp(p[2], e[2], t)];
        b.set(Surf.Metal, 0x2b2018); for (let k = 0; k < 10; k++) b.bar(P(k / 10), P((k + 1) / 10), 0.007, 3);
        for (let k = 0; k < 6; k++) { const c = P((k + 0.5) / 6); lantern(b, c[0], c[1], c[1] - 0.30, c[2], COL[(k + j) % 4], 9); } });
    });
  }

  /** A field by the trail near the houses: its walls down and the gap stopped with a bedstead, and then built up again with a red gate. */
  private field() {
    const I = this.island, q = I.ruins.find((p) => p.kind === 'village'); if (!q) return;
    const h = I.heightAt, HX = 9.5, HZ = 7.5, near = (x: number, z: number) => { let b = 1e9; for (const p of I.sites.paths) for (const e of p.points) b = Math.min(b, (e.x - x) ** 2 + (e.z - z) ** 2); return Math.sqrt(b); };
    const keep = [...I.sites.pages, ...I.sites.shards, ...I.sites.braziers].map((s) => s.position);
    let best = -1e9, at: { x: number; z: number; yaw: number } | null = null;
    const solid = this.solid.filter((c) => Math.hypot(c.x - q.position.x, c.z - q.position.z) < 130);
    for (let k = 0; k < 900; k++) {
      const a = k * 2.39996, d = 24 + Math.sqrt(k / 900) * 70, x = q.position.x + Math.sin(a) * d, z = q.position.z + Math.cos(a) * d, road = near(x, z);
      if (road < 13.5 || road > 34 || I.pitchAt(x, z) < 16 || I.fieldAt(x, z) < 14 || I.loughAt(x, z) < 14) continue;
      if (I.ruins.some((r) => Math.hypot(r.position.x - x, r.position.z - z) < r.radius + 13) || keep.some((p) => Math.hypot(p.x - x, p.z - z) < 14) || I.sites.lighthouses.some((l) => Math.hypot(l.base.x - x, l.base.z - z) < 26)) continue;
      const hs = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([u, v]) => h(x + u * 8.5, z + v * 8.5)), lo = Math.min(...hs), hi = Math.max(...hs);
      if (lo < 3 || hi - lo > 6) continue;
      const hit = solid.reduce((n, c) => n + (Math.hypot(c.x - x, c.z - z) < 12 + (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r) ? 1 : 0), 0);
      const v = -(hi - lo) * 1.6 - road * 0.25 - d * 0.05 - hit * 3; if (hit > 1 || v < best) continue;
      let nx = 0, nz = 0, nd = 1e9; for (const p of I.sites.paths) for (const e of p.points) { const l = Math.hypot(e.x - x, e.z - z); if (l < nd) { nd = l; nx = e.x; nz = e.z; } }
      best = v; at = { x, z, yaw: Math.atan2(nx - x, nz - z) };
    }
    if (!at) return;
    const y = h(at.x, at.z), c = Math.cos(at.yaw), s = Math.sin(at.yaw), gx = 1.6, gate: V3 = [at.x + gx * c + HZ * s, 0, at.z - gx * s + HZ * c]; gate[1] = h(gate[0], gate[2]);
    (this as { fold: Week['fold'] }).fold = { x: at.x, y, z: at.z, r: 6.2, gate, yaw: at.yaw };
    // the front faces the trail, with the gateway in it; corners are rounded, as a wall that grew would have them
    const ring: [number, number][] = [[gx + 1.7, HZ], [HX - 2, HZ], [HX - 0.4, HZ - 1.2], [HX, HZ - 3], [HX + 0.3, 0], [HX, -HZ + 2.5], [HX - 1.6, -HZ + 0.4], [HX - 4, -HZ], [0, -HZ - 0.3], [-HX + 3, -HZ], [-HX + 0.7, -HZ + 1], [-HX, -HZ + 3], [-HX - 0.3, 0], [-HX, HZ - 2.6], [-HX + 1, HZ - 0.6], [-HX + 3, HZ], [gx - 1.7, HZ]];
    const L = this.left;
    this.part('field-down', at, () => !L.flock, (b, yy, g) => {
      const r = this.ctx.rng('world/week/fallen'), run = (from: number, to: number, seed: number) => { b.set(Surf.Stone, 0x96918a); this.kit.dryWall(b, yy, ring.slice(from, to), 1.1, { top: (t) => Math.max(0.16, 0.62 + 0.42 * Math.sin(t * 9 + seed) - 0.5 * Math.max(0, Math.sin(t * 5 + seed * 2.1))) }); };
      run(0, 5, 0.6); run(6, 10, 2.4); run(11, 14, 4.0); run(14, 17, 5.1);
      for (let k = 0; k < 70; k++) { const i = Math.floor(r() * (ring.length - 1)), t = r(), a = ring[i], e = ring[i + 1], o = (r() - 0.5) * 2.4, x = lerp(a[0], e[0], t) + o, z = lerp(a[1], e[1], t) + (r() - 0.5) * 2.4, w = 0.2 + r() * 0.3; b.set(Surf.Stone, [0x9a958b, 0x86827b, 0x8f8a80][k % 3]); const q = w * 0.5, low = Math.min(g(x, z), g(x + q, z), g(x - q, z), g(x, z + q), g(x, z - q)); b.loose(x, low - 0.04 - w * 0.26, z, w * 1.4, w * 0.85, w, { small: true, turn: r() * 6, tilt: (r() - 0.5) * 0.5, roll: (r() - 0.5) * 0.5 }); }
      // an iron bedstead for a gate, as half the country had
      const X = (u: number) => gx - 0.95 + u * 1.9, G = g(gx, HZ), z = HZ + 0.1; b.set(Surf.Metal, 0x6b3f28);
      const J = (u: number, v: number): V3 => [X(u), G + v * (1 - 0.06 * u) - 0.05, z + v * 0.18];
      for (const u of [0, 1]) b.bar(J(u, 0), J(u, 1.15), 0.024, 6); for (const v of [0.22, 1.0]) b.bar(J(0, v), J(1, v), 0.017, 5); for (let k = 1; k < 8; k++) b.bar(J(k / 8, 0.22), J(k / 8, 1.0), 0.008, 4);
      for (const u of [0, 1]) { const p = J(u, 1.17); b.rock(p[0], p[1], p[2], 0.06, 0.06, 0.06); }
    });
    this.part('field-mended', at, () => L.flock, (b, yy, g) => {
      b.set(Surf.Stone, 0xa39d93); this.kit.dryWall(b, yy, ring, 1.15, { cope: true, thick: 0.52 });
      // piers either side, whitewashed, and a new gate
      for (const e of [-1, 1]) { const x = gx + e * 1.72, G = g(x, HZ); b.set(Surf.Lime, 0xeeeade); b.box(x, G - 0.3, HZ, 0.5, 1.75, 0.5, { taper: 0.94, round: true }); b.box(x, G + 1.45, HZ, 0.6, 0.10, 0.6, { round: true }); const [wx, wz] = b.world(x, HZ); this.colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.36, y0: yy + G - 1, y1: yy + G + 1.6 }); }
      const G = Math.max(g(gx - 1.3, HZ), g(gx + 1.3, HZ)) + 0.08; b.set(Surf.Paint, 0xb23322);
      for (let k = 0; k < 5; k++) b.bar([gx - 1.42, G + 0.10 + k * 0.235, HZ], [gx + 1.42, G + 0.10 + k * 0.235, HZ], 0.022, 6);
      for (const x of [-1.42, 0, 1.42]) b.bar([gx + x, G + 0.06, HZ], [gx + x, G + 1.10, HZ], 0.026, 6); b.bar([gx - 1.42, G + 0.1, HZ + 0.01], [gx + 1.42, G + 1.04, HZ + 0.01], 0.018, 5);
      const [wx, wz] = b.world(gx, HZ), [ux, uz] = b.world(gx + 1, HZ); this.colliders.push({ kind: 'box', x: wx, z: wz, hx: 1.45, hz: 0.12, yaw: Math.atan2(-(uz - wz), ux - wx), y0: yy + G - 1, y1: yy + G + 1.15 });
      // a trough inside it
      const tx = -HX + 2.6, tz = 1.2, T = g(tx, tz); b.set(Surf.Metal, 0x9aa0a2); b.box(tx, T - 0.05, tz, 0.55, 0.42, 1.5); b.set(Surf.Paint, 0x2c3a40); b.box(tx, T + 0.30, tz, 0.44, 0.08, 1.38);
    });
  }

  /** The pier: a half-decker lying to it, currachs carried up, nets, and the lamp at the end. */
  private quay() {
    const I = this.island, q = I.ruins.find((p) => p.kind === 'pier'); if (!q) return;
    const at = { x: q.position.x, z: q.position.z, yaw: q.yaw }, L = this.left, y0 = I.heightAt(at.x, at.z), T = 1.62 - y0, low = this.ctx.quality === 'low';
    const world = (x: number, z: number) => ({ x: at.x + x * Math.cos(at.yaw) + z * Math.sin(at.yaw), z: at.z - x * Math.sin(at.yaw) + z * Math.cos(at.yaw) });
    const deep = (x: number) => { const p = world(x, 25); return I.heightAt(p.x, p.z); }, side = deep(5.2) < deep(-5.2) ? -1 : 1; // the currach she rows lies on the other side
    this.part('quay-boats', at, () => L.boats, (b, y, _g) => {
      const r = this.ctx.rng('world/week/nets');
      // two more currachs keel up on trestles, tarred and new
      for (const [x, z, t] of [[side * 1.35, 4.8, 0.05], [-side * 1.5, 25.0, -0.04]]) {
        currach(b, x, T + 0.62, z, t); for (const e of [-1.35, 1.35]) { b.set(Surf.Wood, WOOD); b.bar([x - 0.5, T, z + e], [x - 0.42, T + 0.60, z + e], 0.035, 5); b.bar([x + 0.5, T, z + e], [x + 0.42, T + 0.60, z + e], 0.035, 5); b.bar([x - 0.5, T + 0.58, z + e], [x + 0.5, T + 0.58, z + e], 0.035, 5); }
        const w = world(x, z), v = world(x, z + 1); this.colliders.push({ kind: 'box', x: w.x, z: w.z, hx: 0.62, hz: 2.6, yaw: Math.atan2(v.x - w.x, v.z - w.z), y0: 0, y1: y + T + 1.2 });
      }
      // a heap of net with its corks, and lobster pots
      const nx = side * 2.0, nz = 13.6; b.set(Surf.Lime, 0x2f5a4a); for (let k = 0; k < (low ? 8 : 22); k++) { const a = r() * 6.28, d = Math.sqrt(r()) * 0.62; b.rock(nx + Math.sin(a) * d * 0.7, T - 0.02 + (0.62 - d) * 0.34 * r(), nz + Math.cos(a) * d, 0.42, 0.22, 0.40, 0.7 + r() * 0.6); }
      b.set(Surf.Paint, 0xe07b28); for (let k = 0; k < 9; k++) { const a = r() * 6.28; b.rock(nx + Math.sin(a) * 0.42, T + 0.13 + r() * 0.08, nz + Math.cos(a) * 0.55, 0.11, 0.09, 0.11); }
      for (let k = 0; k < 5; k++) { const x = -side * 2.05, z = 14.4 + (k % 3) * 0.78, Y = T + (k > 2 ? 0.42 : 0.02), W = 0.21, D = 0.33; b.set(Surf.Wood, 0x8a7350); b.box(x, Y, z, W * 2.1, 0.03, D * 2.1); for (const e of [-1, 0, 1]) { const P = (a: number): V3 => [x + Math.cos(a) * W, Y + Math.sin(a) * 0.38, z + e * D]; for (let i = 0; i < 6; i++) b.bar(P((i / 6) * Math.PI), P(((i + 1) / 6) * Math.PI), 0.012, 4); } b.set(Surf.Lime, 0x3a5f6d); for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI; for (let e = 0; e < 2; e++) b.bar([x + Math.cos(a) * W, Y + Math.sin(a) * 0.38, z - D], [x + Math.cos(a + (e ? 0.4 : -0.4)) * W, Y + Math.sin(a + (e ? 0.4 : -0.4)) * 0.38, z + D], 0.005, 3); } }
    });
    // the half-decker floats, so she is a thing of her own
    { const b = new Builder(this.ctx.rng('world/week/halfdecker'), low); b.at(0, 0, 0, 0); halfDecker(b); const o = new THREE.Group(); o.add(b.mesh(this.built, !low)); const p = world(side * 5.45, 21.5); o.position.set(p.x, 0, p.z); o.rotation.order = 'YXZ'; o.rotation.y = at.yaw; this.object.add(o); this.boat = o; o.name = 'halfdecker';
      // nothing to see, but the sea is not drawn where it lies, and so never inside her
      const dry = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 4.9), new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide })); dry.rotation.x = -Math.PI / 2; dry.position.set(0, 0.74, -1.75); dry.renderOrder = 9; o.add(dry);
      // on the lid of the fish hold, looking aft and in at the pier
      const seat = new THREE.Object3D(); seat.name = 'hold'; seat.position.set(0, 0.64, -1.28); seat.rotation.y = Math.PI + side * 0.5; o.add(seat);
      const w: Collider = { kind: 'box', x: p.x, z: p.z, hx: 1.5, hz: 4.3, yaw: at.yaw, y0: -1, y1: 2.4 }; this.colliders.push(w); this.groups.set('halfdecker', { o, when: () => L.boats, walls: [[w, w.y0, w.y1]] }); }
    // the harbour lamp: an iron post with a red-roofed lantern, dark until the night of the gale
    const lamp = (lit: boolean) => (b: Builder) => {
      const x = -side * 2.2, z = 28.0; b.set(Surf.Stone, 0x9a958b); b.box(x, T - 0.02, z, 0.95, 0.30, 0.95, { round: true, jit: 0.02 });
      b.set(Surf.Lime, 0xe9e5da); b.lathe(x, z, [[0.24, T + 0.28], [0.20, T + 0.40], [0.11, T + 0.55], [0.085, T + 3.35], [0.16, T + 3.45], [0.34, T + 3.52], [0.36, T + 3.60], [0, T + 3.60]], 24);
      b.set(Surf.Paint, 0xa62a1e); b.lathe(x, z, [[0.42, T + 4.28], [0.40, T + 4.34], [0.16, T + 4.62], [0.07, T + 4.66], [0.07, T + 4.76], [0, T + 4.80]], 24);
      b.set(Surf.Metal, IRON); for (let k = 0; k < 6; k++) { const a = k * 1.0472, X = x + Math.sin(a) * 0.30, Z = z + Math.cos(a) * 0.30; b.bar([X, T + 3.58, Z], [X, T + 4.30, Z], 0.014, 4); }
      b.set(Surf.Metal, IRON); for (let k = 0; k < 6; k++) { const yy = T + 1.0 + k * 0.36; b.bar([x - 0.20, yy, z], [x + 0.20, yy, z], 0.012, 4); }
      // The lens: rings of thick glass one over the other, the middle one the biggest, in brass. Lit, each is a little dimmer than the one nearer the flame.
      const rings: [number, number, number][] = [[3.66, 0.055, 0.15], [3.73, 0.06, 0.18], [3.81, 0.07, 0.205], [3.94, 0.17, 0.225], [4.07, 0.07, 0.205], [4.15, 0.06, 0.18], [4.22, 0.055, 0.15]];
      rings.forEach(([y, tall, r], k) => {
        const far = Math.abs(k - 3);
        if (lit) { b.glow = [3.6, 2.6, 1.8, 1.2][far]; b.set(Surf.Glow, [0xffb75e, 0xffaa4c, 0xf59a40, 0xdd8030][far]); } else b.set(Surf.Metal, 0x5d7076);
        b.lathe(x, z, [[r - 0.03, T + y - tall / 2 + 0.006], [r, T + y - tall * 0.2], [r, T + y + tall * 0.2], [r - 0.03, T + y + tall / 2 - 0.006]], 18);
        b.glow = 0;
        b.set(Surf.Metal, 0x8a6a34); b.lathe(x, z, [[r - 0.03, T + y + tall / 2 - 0.006], [r - 0.022, T + y + tall / 2], [r - 0.03, T + y + tall / 2 + 0.006]], 18);
      });
    };
    this.part('lamp-dark', at, () => !L.light, lamp(false)); this.part('lamp-lit', at, () => L.light, lamp(true));
    { const p = world(-side * 2.2, 28.0); this.harbour = { x: p.x, y: 1.62 + 3.95, z: p.z }; this.colliders.push({ kind: 'cylinder', x: p.x, z: p.z, r: 0.42, y0: 0, y1: 4 }); const w = this.colliders[this.colliders.length - 1]; this.groups.set('lamp-post', { o: new THREE.Group(), when: () => true, walls: [[w, w.y0, w.y1]] }); }
  }
  /** Where the harbour lamp burns. */
  harbour: { x: number; y: number; z: number } | null = null;

  /** An iron bowl of fire before the tomb. */
  private tomb() {
    const t = this.island.sites.tomb; if (!t) return;
    const s = Math.sin(t.yaw), c = Math.cos(t.yaw), h = this.island.heightAt; let p = { x: t.position.x - s * 2.2 + c * 3.0, z: t.position.z - c * 2.2 - s * 3.0 };
    { const free = (x: number, z: number) => this.solid.every((q) => Math.hypot(q.x - x, q.z - z) > (q.kind === 'box' ? Math.min(q.hx, q.hz) : q.r) + 1.1) && this.island.slopeAt(x, z) < 0.35; for (const [a, d] of [[1, 3], [-1, 3], [1, 4.2], [-1, 4.2], [1, 5.4], [-1, 5.4]]) { const x = t.position.x - s * 2.2 + c * a * d, z = t.position.z - c * 2.2 - s * a * d; if (free(x, z)) { p = { x, z }; break; } } }
    this.part('tomb-fire', { ...p, yaw: t.yaw }, () => this.left.fire, (b, y) => {
      b.set(Surf.Stone, 0x8d8a83); for (let k = 0; k < 9; k++) { const a = k * 0.698; b.rock(Math.sin(a) * 0.55, -0.12, Math.cos(a) * 0.55, 0.36, 0.30, 0.32, 0.85 + (k % 3) * 0.12); }
      b.set(Surf.Metal, 0x2b2622); for (let k = 0; k < 3; k++) { const a = k * 2.0944 + 0.4; b.bar([Math.sin(a) * 0.42, -0.1, Math.cos(a) * 0.42], [Math.sin(a) * 0.30, 0.72, Math.cos(a) * 0.30], 0.028, 5); }
      b.lathe(0, 0, [[0.05, 0.50], [0.26, 0.56], [0.42, 0.70], [0.50, 0.90], [0.53, 0.90], [0.53, 0.94], [0.47, 0.94], [0.38, 0.76], [0, 0.66]], 18);
      b.set(Surf.Wood, 0x3c2a1e); for (let k = 0; k < 9; k++) { const a = k * 2.4; b.box(Math.sin(a) * 0.17, 0.72 + (k % 3) * 0.07, Math.cos(a) * 0.17, 0.26, 0.10, 0.12, { turn: a, tilt: 0.2, jit: 0.1 }); }
      this.colliders.push({ kind: 'cylinder', x: p.x, z: p.z, r: 0.6, y0: y - 1, y1: y + 1.0 });
    });
    (this as { bowl: Week['bowl'] }).bowl = { x: p.x, y: h(p.x, p.z) + 0.86, z: p.z };
  }

  /** The two below, for whoever wants to look for them */
  readonly marks: { name: string; x: number; y: number; z: number; yaw: number }[] = [];
  /** Open ground with nothing on it, `r` metres round: the best by `worth`, looking outward from a place. */
  private open(from: { x: number; z: number }, near: number, far: number, r: number, worth: (x: number, z: number, road: number) => number | null) {
    const I = this.island, h = I.heightAt, S = I.sites, road = S.paths.flatMap((q) => q.points), keep = [S.landing, S.launch, S.cottage, ...S.pages, ...S.shards, ...S.braziers].flatMap((k) => { const q = k as { position?: { x: number; z: number }; x?: number; z?: number } | undefined; return q ? [q.position ?? { x: q.x!, z: q.z! }] : []; }).filter((q) => Number.isFinite(q.x));
    if (this.fold) keep.push(this.fold, this.fold); let best = -1e9, at: { x: number; z: number; yaw: number } | null = null;
    for (let k = 0; k < 700; k++) {
      const a = k * 2.39996, d = near + Math.sqrt(k / 700) * (far - near), x = from.x + Math.sin(a) * d, z = from.z + Math.cos(a) * d;
      if (h(x, z) < 2.4 || I.strandAt(x, z) || I.pierAt(x, z) || I.pitchAt(x, z) < r + 6 || I.fieldAt(x, z) < r + 4 || I.loughAt(x, z) < r + 5 || I.caveAt(x, z) < r + 8) continue;
      let nd = 1e9, nx = 0, nz = 0; for (const p of road) { const l = Math.hypot(p.x - x, p.z - z); if (l < nd) { nd = l; nx = p.x; nz = p.z; } }
      if (nd < r + 3 || (I.lough && [...I.lough.fall, ...I.lough.stream].some((q) => Math.hypot(q.x - x, q.z - z) < r + 3))) continue; const w = worth(x, z, nd); if (w === null || w <= best) continue;
      if (I.ruins.some((q) => Math.hypot(q.position.x - x, q.position.z - z) < q.radius + r + 1.5) || keep.some((q) => Math.hypot(q.x - x, q.z - z) < r + ('r' in q ? 14 : 6)) || S.lighthouses.some((l) => Math.hypot(l.base.x - x, l.base.z - z) < r + 18)) continue;
      if (this.marks.some((q) => Math.hypot(q.x - x, q.z - z) < r + 14) || this.solid.some((c) => Math.hypot(c.x - x, c.z - z) < r + 0.8 + (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r))) continue;
      const hs = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => h(x + Math.sin(q * 0.785) * r, z + Math.cos(q * 0.785) * r)); if (Math.max(...hs) - Math.min(...hs) > r * 0.62) continue;
      best = w; at = { x, z, yaw: Math.atan2(nx - x, nz - z) };
    }
    return at;
  }
  /** A cross like a T, cut from one slab, after the one on Tory: it stands by the way up from the pier. */
  private tau() {
    const q = this.island.ruins.find((p) => p.kind === 'pier'); if (!q) return;
    const at = this.open(q.position, 7, 190, 1.2, (x, z, road) => (road > 16 ? null : -Math.hypot(x - q.position.x, z - q.position.z) - road * 2)); if (!at) return;
    this.part('tau', at, () => true, (b, y, g) => {
      // a round of old stones for it to stand in
      b.set(Surf.Stone, 0x8f8c84); for (let k = 0; k < 11; k++) { const a = k * 0.571, x = Math.sin(a) * 0.72, z = Math.cos(a) * 0.72; b.rock(x, g(x, z) - 0.12, z, 0.36, 0.30, 0.30, 0.86 + (k % 4) * 0.08); }
      b.box(0, g(0, 0) - 0.4, 0, 1.0, 0.62, 0.8, { round: true, worn: true, jit: 0.06 });
      b.set(Surf.Stone, 0x9a9c98); const Y = g(0, 0) + 0.15;
      b.box(0, Y, 0, 0.42, 1.52, 0.17, { round: true, worn: true, jit: 0.025, taper: 0.9, roll: 0.025 }); b.box(-0.04, Y + 1.46, 0, 1.12, 0.34, 0.17, { round: true, worn: true, jit: 0.03, roll: 0.025 });
      this.colliders.push({ kind: 'cylinder', x: at.x, z: at.z, r: 0.62, y0: y - 1, y1: y + 2.0 });
    });
    this.marks.push({ name: 'tau', x: at.x, y: this.island.heightAt(at.x, at.z), z: at.z, yaw: at.yaw });
  }
  /** Turf won from the bog, footed to dry beside the road, with the first of it built into a long rick. */
  private turf() {
    const v = this.island.ruins.find((p) => p.kind === 'village'); if (!v) return;
    for (let n = 0; n < 2; n++) {
      const at = this.open(v.position, 26, 190, 5.4, (x, z, road) => (road > 19 ? null : -Math.hypot(x - v.position.x, z - v.position.z) * 0.08 - road * 0.4 + 5 * this.island.heathAt(x, z) - 60 * this.island.slopeAt(x, z))); if (!at) return;
      this.part(`turf${n}`, at, () => true, (b, y, g) => {
        const r = this.ctx.rng(`world/week/turf${n}`), low = this.ctx.quality === 'low', PEAT = [0x6a5442, 0x77604c, 0x5a4636, 0x84705c], pick = () => b.set(Surf.Lime, PEAT[Math.floor(r() * 4)]);
        // footings: a handful of sods leaned together on end, one laid over them
        for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
          const x = -4.2 + i * 1.4 + (r() - 0.5) * 0.5, z = -0.4 + j * 1.25 + (r() - 0.5) * 0.45, t = g(x, z), a0 = r() * 6.28, m = low ? 4 : 5; if (r() < 0.12) continue;
          for (let k = 0; k < m; k++) { const a = a0 + k * 6.283 / m; pick(); const R = 0.19 + r() * 0.08, q = a + (r() - 0.5) * 0.7; b.bar([x + Math.sin(a) * R, t - 0.03, z + Math.cos(a) * R], [x + Math.sin(q) * 0.05, t + 0.27 + r() * 0.07, z + Math.cos(q) * 0.05], 0.072, 4); }
          pick(); b.box(x, t + 0.27, z, 0.15, 0.11, 0.33, { turn: a0, jit: 0.035, tilt: (r() - 0.5) * 0.5, roll: (r() - 0.5) * 0.4 });
        }
        // the rick: sods laid in courses, drawn in to a rounded back, roughly herring-boned along its face
        const L = 4.2, W = 1.5, H = 1.35, Z = -3.2, rows = low ? 6 : 10, cols = low ? 14 : 26;
        b.set(Surf.Lime, PEAT[2]); for (let k = 0; k < 4; k++) { const x = -L / 2 + (k + 0.5) * L / 4; b.box(x, g(x, Z) - 0.3, Z, L / 4 + 0.02, H * 0.86 + 0.3, W * 0.72, { taper: 0.6 }); }
        for (let q = 0; q < rows; q++) { const u = (q + 0.5) / rows, w = W / 2 * Math.sqrt(1 - u ** 2.4), l = L / 2 - 0.35 * u ** 2;
          for (let k = 0; k <= cols; k++) { const x = -l + (2 * l * (k + (q & 1) * 0.5)) / (cols + 0.5), yy = g(x, Z) + u * H; for (const e of [-1, 1]) { pick(); b.box(x, yy - H / rows * 0.5, Z + e * w * 0.94, 2 * l / cols * 1.02, H / rows * 1.08, 0.26, { jit: 0.035, tilt: -e * 0.35 * u, roll: (q & 1 ? 1 : -1) * 0.18, shade: 0.8 + r() * 0.4 }); } }
          for (const e of [-1, 1]) for (let k = -2; k <= 2; k++) { pick(); b.box(e * l, g(e * l, Z) + u * H - H / rows * 0.5, Z + k * w * 0.4, 0.28, H / rows * 1.06, w * 0.42 + 0.04, { jit: 0.035, shade: 0.8 + r() * 0.4 }); } }
        // the bank they were cut from: spits of black peat, wet at the foot, with the living sod still on top, and a sleán left standing in it
        const w2 = this.ctx.rng(`world/week/bank${n}`), WET = [0x3a2e25, 0x46382d, 0x524235], X0 = 4.75, B = 0.62, bits = low ? 10 : 20, D = 4.8 / bits; b.borrow(w2, () => {
          for (let k = 0; k < bits; k++) { const z = -2.34 + (k + 0.5) * D, t = g(X0, z); for (let j = 0; j < 3; j++) { b.set(Surf.Lime, WET[Math.min(2, Math.floor(j * 0.8 + w2() * 0.9))]); b.box(X0 + (j - 1) * 0.05 + (w2() - 0.5) * 0.06, t - (j ? 0 : 0.3) + (B * j) / 3, z, 1.0, B / 3 + (j ? 0.01 : 0.31), D + 0.02, { jit: 0.03, turn: (w2() - 0.5) * 0.05 }); }
            b.set(Surf.Turf, [0xcfa890, 0xbd9c7c, 0xd8b098][k % 3]); b.box(X0 + 0.08, t + B - 0.02, z, 0.99 + w2() * 0.08, 0.13, D + 0.05, { jit: 0.04 }); }
          for (let k = 0; k < 9; k++) { const x = X0 - 0.9 - w2() * 0.7, z = -2 + w2() * 4.4; b.set(Surf.Lime, WET[2]); b.box(x, g(x, z) - 0.02, z, 0.15, 0.13, 0.36, { jit: 0.03, turn: w2() * 3 }); }
          const z = 1.2, x = X0 - 0.62, t = g(x, z); b.set(Surf.Wood, 0xa98350); b.bar([x, t + 0.2, z], [x - 0.22, t + 1.42, z + 0.10], 0.021, 6); b.set(Surf.Metal, 0x6a7076); b.box(x, t - 0.04, z, 0.13, 0.30, 0.03);
        });
        this.colliders.push({ kind: 'box', x: at.x + X0 * Math.cos(at.yaw), z: at.z - X0 * Math.sin(at.yaw), hx: 0.52, hz: 2.4, yaw: at.yaw, y0: y - 2, y1: y + g(X0, 0) + B + 0.1 });
        const c = Math.cos(at.yaw), s = Math.sin(at.yaw); this.colliders.push({ kind: 'box', x: at.x + Z * s, z: at.z + Z * c, hx: L / 2 + 0.05, hz: W / 2, yaw: at.yaw, y0: y - 2, y1: y + g(0, Z) + H });
      });
      this.marks.push({ name: `turf${n}`, x: at.x, y: this.island.heightAt(at.x, at.z), z: at.z, yaw: at.yaw });
    }
  }

  /** Ground that is spoken for: the mended field, the cross, the turf, the fire, the road's poles, and the old potato beds. */
  others(beds: readonly { x: number; z: number }[]) {
    return [...(this.fold ? [{ x: this.fold.x, z: this.fold.z, r: 14 }] : []), ...(this.bowl ? [{ x: this.bowl.x, z: this.bowl.z, r: 4 }] : []), ...this.marks.map((q) => ({ x: q.x, z: q.z, r: 7 })), ...beds.map((q) => ({ x: q.x, z: q.z, r: 15 }))];
  }
  set(what: Left | 'week', on: boolean) {
    if (what === 'week') this.on = on; else { this.on = true; this.left[what] = on; }
    this.show();
  }
  show() {
    this.object.visible = this.on;
    for (const { o, when, walls } of this.groups.values()) { const v = this.on && when(); o.visible = v; for (const [w, a, b] of walls) { w.y0 = v ? a : -500; w.y1 = v ? b : -500; } }
  }
  /**
   * The light that lit windows and lanterns throw on the yard, the walls and whoever stands there, by night.
   * It goes in the six places the lamps of the last climb use (skBeams), which are never lit in the same place.
   */
  private pools: { at: { x: number; z: number; yaw: number }; lanterns: V3[]; panes: [V3, () => boolean][] }[] = [];
  spill() { // (after the climb has had its say)
    const A = shared.uAtm.value, S = 25 * 4; if (!this.on || A[S + 3] > 0.01) return;
    const c = this.ctx.camera.position, night = Math.max(0, (A[3] - 0.25) / 0.75), L = this.left;
    let best = null as null | (typeof this.pools)[number], d = 70;
    for (const p of this.pools) { const e = Math.hypot(p.at.x - c.x, p.at.z - c.z); if (e < d) { d = e; best = p; } }
    if (!best || night < 0.03) return;
    const near = Math.min(1, (70 - d) / 18), s = Math.sin(best.at.yaw), k0 = Math.cos(best.at.yaw), t = this.ctx.uniforms.uTime.value; let n = 0; const most = this.ctx.quality === 'low' ? 4 : 6; // (each is worked out for every point of the picture)
    const put = (v: V3, w: number) => {
      if (n >= most) return; const x = best!.at.x + v[0] * k0 + v[2] * s, z = best!.at.z - v[0] * s + v[2] * k0, o = S + n * 4;
      A[o] = x; A[o + 1] = this.island.heightAt(x, z) + v[1]; A[o + 2] = z; A[o + 3] = Math.max(0.011, w * near * night * (0.95 + 0.05 * Math.sin(t * 5.1 + n * 2.3) * Math.sin(t * 3.3 + n))); n++;
    };
    if (L.music) for (const v of best.lanterns) put(v, v[2] > 6 ? 1.9 : v[2] > 4.55 ? 1.1 : 0.85); // more from those that hang out over the yard, for the ground is dark and the walls are white
    else for (const [v, lit] of best.panes) if (lit()) put(v, 0.34);
  }
  /** The boat on the water. */
  update(state: GameState) {
    const o = this.boat; if (!o || !this.on || !this.left.boats) return;
    const { x, z } = o.position, world = this.sea, s = Math.sin(o.rotation.y), c = Math.cos(o.rotation.y), at = (a: number, f: number) => seaAt(world, x + a * c + f * s, z - a * s + f * c, state), t = state.time;
    const n = at(0, 3), e = at(0, -3), l = at(-1.2, 0), r = at(1.2, 0); this.slope.set(-Math.atan2(n - e, 6) * 0.7, 0, Math.atan2(r - l, 2.4) * 0.5);
    // she cannot sink into the sand at low water
    o.position.y = Math.max((n + e + l + r) / 4, this.island.heightAt(x, z) + 0.62) + 0.02 * Math.sin(t * 1.1);
    o.rotation.x = this.slope.x + 0.010 * Math.sin(t * 0.9 + 1); o.rotation.z = this.slope.z + 0.022 * Math.sin(t * 1.25);
  }
  dispose() { this.extra.forEach((e) => e.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}

/** Tarred canvas on laths, keel up. Bow toward +z. */
export function currach(b: Builder, x: number, y: number, z: number, turn: number) {
  const c = Math.cos(turn), s = Math.sin(turn), n = 14, m = 8, L = 5.4;
  const P = (i: number, j: number): V3 => { const t = i / n, a = (j / m) * Math.PI, fore = Math.max(0, (t - 0.5) * 2), aft = Math.max(0, (0.5 - t) * 2), w = 0.60 * (1 - 0.3 * aft * aft) * Math.sqrt(Math.max(0, 1 - fore ** 2.6)) + 0.015, X = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.72 * w, up = Math.sin(a) ** 0.72 * (0.54 - 0.16 * fore ** 3) - 0.36 * fore ** 2.4, Z = (t - 0.5) * L; return [x + X * c + Z * s, y + up, z - X * s + Z * c]; };
  b.set(Surf.Lime, 0x1d2022); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) b.quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), 0.9 + 0.2 * ((i * 7 + j * 3) % 5) / 5);
  { const k: V3[] = []; for (let j = 0; j <= m; j++) k.push(P(0, j)); for (let j = 1; j < m; j++) b.tri(k[0], k[j + 1], k[j], 0.8); }
  b.set(Surf.Wood, 0x8c6f48); for (const j of [0, m]) for (let i = 0; i < n; i++) b.bar(P(i, j), P(i + 1, j), 0.028, 5);
  b.set(Surf.Wood, 0x3a3128); for (let i = 1; i < n - 1; i++) b.bar(P(i, m / 2), P(i + 1, m / 2), 0.022, 4);
}

/** An eight and a half metre wooden half-decker of the kind that fished salmon and lobster: wheelhouse forward, open aft. Bow +z, waterline 0. */
export function halfDecker(b: Builder) {
  const n = 18, m = 7, L = 8.6;
  const half = (t: number) => { const f = Math.max(0, (t - 0.45) / 0.55), a = Math.max(0, (0.45 - t) / 0.45); return 1.36 * Math.sqrt(Math.max(0, 1 - f ** 2.3)) * (1 - 0.20 * a * a) + 0.03; };
  const rail = (t: number) => 0.86 + 0.62 * Math.max(0, t - 0.35) ** 1.9 * 1.9 + 0.10 * (1 - t) ** 2, keel = (t: number) => -0.62 + 0.55 * Math.max(0, (t - 0.72) / 0.28) ** 2, Z = (t: number) => (t - 0.5) * L;
  const S = (i: number, j: number, side: number): V3 => { const t = i / n, v = j / m, w = half(t), k = keel(t); return [side * w * Math.min(1, 0.05 + 0.98 * v ** 0.46) * (1 + 0.07 * v * Math.max(0, t - 0.5)), k + (rail(t) - k) * v ** 1.25, Z(t) + 0.42 * v * Math.max(0, t - 0.8) * 4]; };
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    b.set(Surf.Paint, j < 3 ? 0x7c2c22 : j === m - 1 ? 0xe9e3d2 : 0x1f5f86);
    const p = [S(i, j, s), S(i + 1, j, s), S(i + 1, j + 1, s), S(i, j + 1, s)]; if (s > 0) b.quad(p[1], p[0], p[3], p[2], 0.92 + 0.1 * (j % 2)); else b.quad(p[0], p[1], p[2], p[3], 0.92 + 0.1 * (j % 2));
    // the inside of her, aft
    if (i < 12 && j > 3) { b.set(Surf.Paint, 0xb9b39f); const q = p.map((e): V3 => [e[0] - s * 0.06, e[1], e[2]]); if (s > 0) b.quad(q[0], q[1], q[2], q[3], 0.7); else b.quad(q[1], q[0], q[3], q[2], 0.7); }
  }
  b.set(Surf.Paint, 0x1f5f86); for (let j = 0; j < m; j++) b.quad(S(0, j, -1), S(0, j + 1, -1), S(0, j + 1, 1), S(0, j, 1), 0.9);
  b.set(Surf.Wood, 0xa07a48); for (const s of [-1, 1]) for (let i = 0; i < n; i++) { b.bar(S(i, m, s), S(i + 1, m, s), 0.05, 6); }
  b.bar(S(0, m, -1), S(0, m, 1), 0.05, 6); b.bar([0, keel(1), Z(1)], [0, rail(1) + 0.16, Z(1) + 0.4], 0.06, 6);
  // deck forward, floor aft
  b.set(Surf.Paint, 0x8f9a94); for (let i = 11; i < n; i++) { const a = S(i, m, -1), c = S(i, m, 1), d = S(i + 1, m, 1), e = S(i + 1, m, -1); for (const p of [a, c, d, e]) p[1] -= 0.12; b.quad(a, c, d, e); }
  b.set(Surf.Wood, 0x85704e); for (let i = 0; i < 11; i++) { const w0 = half(i / n) * 0.86, w1 = half((i + 1) / n) * 0.86; b.quad([-w0, 0.12, Z(i / n)], [w0, 0.12, Z(i / n)], [w1, 0.12, Z((i + 1) / n)], [-w1, 0.12, Z((i + 1) / n)], 0.8 + 0.2 * (i % 2)); }
  { const t = 11 / n, w = half(t), z = Z(t); b.set(Surf.Paint, 0xe4dfce); b.quad([w, 0.12, z], [-w, 0.12, z], [-w, rail(t) - 0.12, z], [w, rail(t) - 0.12, z], 0.8); }
  // wheelhouse: raked glass, a rounded roof, a dark doorway aft
  const z0 = 0.55, z1 = 2.05, W = 0.72, y0 = 0.72, y1 = 2.42; b.set(Surf.Paint, 0xf0ebdd);
  b.quad([W, y0, z0], [W, y0, z1], [W * 0.94, y1, z1 - 0.22], [W * 0.94, y1, z0]); b.quad([-W, y0, z1], [-W, y0, z0], [-W * 0.94, y1, z0], [-W * 0.94, y1, z1 - 0.22]); b.quad([-W, y0, z0], [W, y0, z0], [W * 0.94, y1, z0], [-W * 0.94, y1, z0].slice() as V3); b.quad([W, y0, z1], [-W, y0, z1], [-W * 0.94, y1, z1 - 0.22], [W * 0.94, y1, z1 - 0.22]);
  b.set(Surf.Paint, 0x1b2a30); b.quad([W * 0.80, 1.55, z1 - 0.10], [-W * 0.80, 1.55, z1 - 0.10], [-W * 0.78, 2.18, z1 - 0.175], [W * 0.78, 2.18, z1 - 0.175]); for (const s of [-1, 1]) { const P = [[s * W * 0.985, 1.55, z0 + 0.3], [s * W * 0.985, 1.55, z1 - 0.3], [s * W * 0.965, 2.18, z1 - 0.38], [s * W * 0.965, 2.18, z0 + 0.3]]; if (s > 0) b.quad(P[0], P[1], P[2], P[3]); else b.quad(P[1], P[0], P[3], P[2]); }
  b.quad([-0.30, y0 - 0.4, z0 - 0.012], [0.30, y0 - 0.4, z0 - 0.012], [0.30, 2.1, z0 - 0.012], [-0.30, 2.1, z0 - 0.012]);
  b.set(Surf.Paint, 0xe9e3d2); b.box(0, 1.55, z1 - 0.115, 0.05, 0.64, 0.03); b.set(Surf.Paint, 0xb23322); b.box(0, y1, (z0 + z1) / 2 - 0.1, W * 2.15, 0.08, z1 - z0 + 0.12, { round: true });
  // mast and derrick, a stay, a pot hauler, fenders of old tyre
  b.set(Surf.Wood, 0xb08b55); b.bar([0, 0.8, 2.35], [0, 4.6, 2.30], 0.05, 7, 0.03); b.bar([0, 1.5, 2.3], [0, 2.95, -1.5], 0.032, 5); b.set(Surf.Metal, 0x7d7a72); b.bar([0, 4.4, 2.3], [0, rail(1) + 0.1, Z(1) + 0.3], 0.008, 3); b.bar([0, 4.4, 2.3], [0, 2.95, -1.5], 0.008, 3); for (const s of [-1, 1]) b.bar([0, 4.4, 2.3], [s * 1.2, 0.95, 1.2], 0.008, 3);
  b.set(Surf.Paint, 0x4f6b52); b.box(0, 0.12, -1.0, 0.7, 0.55, 1.1, { round: true }); b.set(Surf.Metal, 0x7a7f80); b.lathe(1.0, -0.6, [[0.05, 0.9], [0.05, 1.12], [0.16, 1.15], [0.16, 1.22], [0, 1.24]], 10);
  b.set(Surf.Paint, 0x17181a); for (const s of [-1, 1]) for (const z of [-2.6, -0.4, 1.9]) { const w = half(z / L + 0.5) + 0.10; for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283, e = ((k + 1.05) / 12) * 6.283; b.bar([s * w, 0.45 + Math.cos(a) * 0.23, z + Math.sin(a) * 0.23], [s * w, 0.45 + Math.cos(e) * 0.23, z + Math.sin(e) * 0.23], 0.07, 6); } }
}
