import * as THREE from 'three';
import type { Collider, Ctx, GameState, World } from '../../core/types';
import { seaAt } from '../../core/swell';
import { Builder, Surf } from '../build';
import { currach, halfDecker } from '../week';
import type { MainlandMap } from './map';

/** The slip: a ramp of old paving from the end of the road into the sea. x and z of its head, the way it runs, how long, half its width, and its height at either end */
export const SLIP = { x: 379.5, z: -571, yaw: Math.atan2(-15, -36), long: 36, half: 2.3, y0: 4.16, y1: -0.9 } as const;
const S = Math.sin(SLIP.yaw), C = Math.cos(SLIP.yaw);
/** Its own places: `a` across, `s` down it */
export const slipWorld = (a: number, s: number) => ({ x: SLIP.x + a * C + s * S, z: SLIP.z - a * S + s * C });
export const slipLevel = (s: number) => SLIP.y0 + (SLIP.y1 - SLIP.y0) * Math.min(1, Math.max(0, s / SLIP.long));
/** How high the paving is at x, z, or null off it */
export function slipAt(x: number, z: number): number | null {
  const dx = x - SLIP.x, dz = z - SLIP.z, a = dx * C - dz * S, s = dx * S + dz * C;
  return Math.abs(a) > SLIP.half + 0.32 || s < 0 || s > SLIP.long ? null : slipLevel(s);
}

/** Which side of the slip the water is deeper, where the boat lies */
const SIDE = 1;

/** The slip, what lies about on it, the currach that waits at the foot of it and a half-decker on her mooring. */
export class Quay {
  readonly object = new THREE.Group();
  /** The currach afloat. Hide it when the story puts its own there. */
  readonly boat = new THREE.Group();
  private decker = new THREE.Group();
  constructor(ctx: Ctx, m: MainlandMap, solid: Collider[], mat: THREE.Material, private world: World) {
    const low = ctx.quality === 'low', r = ctx.rng('mainland/quay'), b = new Builder(ctx.rng('mainland/slip'), low), size = low ? 1.7 : 1, L = slipLevel, H = SLIP.half;
    b.at(SLIP.x, 0, SLIP.z, SLIP.yaw);
    const tilt = -Math.atan2(SLIP.y1 - SLIP.y0, SLIP.long), stone = () => b.set(Surf.Stone, [0x8d8a83, 0x7b7974, 0x99958b, 0x85817c][Math.floor(r() * 4)]);
    // kerbs of long stones, and the wall under them wherever the ground falls away
    for (const side of [-1, 1]) for (let row = 0; row < 5; row++) for (let s = -0.4 - r() * 0.6; s < SLIP.long;) {
      const len = (0.8 + r() * 0.9) * size, q = s + len / 2, top = L(q) + 0.03 - (row ? 0.42 + (row - 1) * 0.5 : 0), p = slipWorld(side * (H + 1.3), q); s += len;
      if (row && top < m.heightAt(p.x, p.z) - 0.1) continue;
      stone(); b.box(side * (H + 0.06 + row * 0.07 + (r() - 0.5) * 0.06), top - 0.5, q, 0.62, 0.5, len * 1.01, { jit: row ? 0.07 : 0.03, tilt, round: true, worn: row > 0 && r() < 0.35, shade: 0.72 + r() * 0.38 });
    }
    // setts laid across it, worn smooth down the middle where keels have been dragged
    for (let s = 0; s < SLIP.long;) {
      const dep = (0.42 + r() * 0.24) * size; for (let a = -H + 0.24; a < H - 0.26;) { let w = (0.5 + r() * 0.55) * size; if (H - 0.24 - a - w < 0.3) w = H - 0.24 - a; stone(); b.box(a + w / 2, L(s + dep / 2) - 0.32 - r() * 0.016, s + dep / 2, w * 1.0, 0.32, dep, { jit: 0.018, tilt, round: true, shade: (Math.abs(a + w / 2) < 0.7 ? 0.95 : 0.78) + r() * 0.25 }); a += w; } s += dep;
    }
    // rings let into the kerb, a rope from one of them to the boat, and two bollards at the head
    const ring = (a: number, s: number) => { b.set(Surf.Metal, 0x4a3a30); const y = L(s) - 0.16; for (let k = 0; k < 8; k++) { const p = (q: number) => [a, y + Math.cos(q * 0.785) * 0.11, s + Math.sin(q * 0.785) * 0.11]; b.bar(p(k), p(k + 1), 0.016, 4); } };
    for (const side of [-1, 1]) for (const s of [15, 22.5]) ring(side * (H + 0.42), s);
    for (const side of [-1, 1]) { const y = L(0.8); b.set(Surf.Stone, 0x8b8880); b.lathe(side * (H - 0.1), 0.8, [[0.21, y - 0.1], [0.19, y + 0.55], [0.23, y + 0.62], [0.21, y + 0.78], [0, y + 0.84]], low ? 8 : 14); const p = slipWorld(side * (H - 0.1), 0.8); solid.push({ kind: 'cylinder', x: p.x, z: p.z, r: 0.24, y0: y - 1, y1: y + 0.84 }); }
    // on the level beside the head of it: a currach keel up on her trestles, pots, and a heap of net
    const g = (a: number, s: number) => { const p = slipWorld(a, s); return m.heightAt(p.x, p.z); };
    { const a = -6.2, s = -6, y = Math.max(g(a, s), g(a, s - 2), g(a, s + 2)); currach(b, a, y + 0.62, s, 0.12); b.set(Surf.Wood, 0x9b7a4d); for (const e of [-1.35, 1.35]) { b.bar([a - 0.5, y - 0.15, s + e], [a - 0.42, y + 0.6, s + e], 0.035, 5); b.bar([a + 0.5, y - 0.15, s + e], [a + 0.42, y + 0.6, s + e], 0.035, 5); b.bar([a - 0.5, y + 0.58, s + e], [a + 0.5, y + 0.58, s + e], 0.035, 5); }
      const p = slipWorld(a, s); solid.push({ kind: 'box', x: p.x, z: p.z, hx: 0.62, hz: 2.6, yaw: SLIP.yaw + 0.12, y0: y - 1, y1: y + 1.2 }); }
    { const a = -5.4, s = -1.2; b.set(Surf.Lime, 0x2f5a4a); for (let k = 0; k < (low ? 8 : 22); k++) { const t = r() * 6.28, d = Math.sqrt(r()) * 0.62; b.rock(a + Math.sin(t) * d, g(a, s) - 0.04 + (0.62 - d) * 0.34 * r(), s + Math.cos(t) * d, 0.42, 0.22, 0.40, 0.7 + r() * 0.6); }
      b.set(Surf.Paint, 0xe07b28); for (let k = 0; k < 8; k++) { const t = r() * 6.28; b.rock(a + Math.sin(t) * 0.45, g(a, s) + 0.10 + r() * 0.08, s + Math.cos(t) * 0.45, 0.11, 0.09, 0.11); } }
    for (let k = 0; k < 5; k++) { // pots of hoops and net on a slatted floor
      const a = -4.0, s = -5.6 + (k % 3) * 0.8, y = g(a, s) + (k > 2 ? 0.44 : 0.02), P = (q: number, e: number): [number, number, number] => [a + Math.cos(q) * 0.21, y + Math.sin(q) * 0.38, s + e * 0.33];
      b.set(Surf.Wood, 0x8a7350); b.box(a, y, s, 0.46, 0.03, 0.7); for (const e of [-1, 0, 1]) for (let q = 0; q < 6; q++) b.bar(P((q / 6) * Math.PI, e), P(((q + 1) / 6) * Math.PI, e), 0.014, 4);
      b.set(Surf.Wood, 0x3d5c50); for (const q of [0.5, 1.05, 1.57, 2.1, 2.64]) b.bar(P(q, -1), P(q, 1), 0.007, 3); for (let e = -4; e <= 4; e++) for (let q = 0; q < 6; q++) if (!low) b.bar(P((q / 6) * Math.PI, e / 4), P(((q + 1) / 6) * Math.PI, e / 4), 0.005, 3);
    }
    this.object.add(b.mesh(mat, !low));
    // the currach that is going over, right way up, and one of the island's bigger boats lying off
    { const e = new Builder(ctx.rng('mainland/boat'), low); e.at(0, 0, 0, 0); const lid = afloat(e, low); this.boat.add(e.mesh(mat, !low));
      // nothing to see, but the sea is not drawn where it lies, and so never inside the boat
      const dry = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(lid), new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide })); dry.renderOrder = 9; dry.name = 'dry'; this.boat.add(dry); const p = slipWorld(SIDE * (H + 1.35), 32.6); this.boat.position.set(p.x, 0, p.z); this.boat.rotation.set(0, SLIP.yaw, 0, 'YXZ'); }
    { const e = new Builder(ctx.rng('mainland/decker'), low); e.at(0, 0, 0, 0); halfDecker(e); this.decker.add(e.mesh(mat, false)); this.decker.position.set(402, 0, -652); this.decker.rotation.set(0, 2.5, 0, 'YXZ'); }
    this.boat.name = 'mainland-currach'; this.object.add(this.boat, this.decker); this.object.name = 'quay';
  }
  update(state: GameState) {
    const t = state.time;
    for (const [o, l, w, k] of [[this.boat, 2.0, 0.5, 1.5], [this.decker, 3.0, 1.2, 1.0]] as const) {
      const { x, z } = o.position, s = Math.sin(o.rotation.y), c = Math.cos(o.rotation.y), at = (a: number, f: number) => seaAt(this.world, x + a * c + f * s, z - a * s + f * c, state), n = at(0, l), e = at(0, -l), a = at(-w, 0), d = at(w, 0);
      o.position.y = Math.max((n + e + a + d) / 4, this.world.heightAt(x, z) + 0.2) - (o === this.boat ? 0.06 : 0) + 0.015 * Math.sin(t * 1.1 * k); o.rotation.x = -Math.atan2(n - e, 2 * l) * 0.8 + 0.012 * Math.sin(t * 0.9 * k + 1); o.rotation.z = Math.atan2(d - a, 2 * w) * 0.4 + 0.022 * Math.sin(t * 1.25 * k);
    }
  }
  dispose() { this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}

/** Tarred canvas over laths, right way up with her oars in. Bow toward +z, waterline 0. */
function afloat(b: Builder, low: boolean): THREE.Vector3[] {
  const n = low ? 14 : 22, m = low ? 8 : 12, L = 5.6;
  const P = (t: number, v: number, inn = 0): [number, number, number] => { const a = v * Math.PI, fore = Math.max(0, (t - 0.5) * 2), aft = Math.max(0, (0.5 - t) * 2), w = 0.62 * (1 - 0.3 * aft * aft) * Math.sqrt(Math.max(0, 1 - fore ** 2.6)) + 0.02 - inn, rail = 0.43 + 0.42 * fore ** 2.2 + 0.05 * aft, keel = -0.13 + 0.62 * fore ** 3 + 0.08 * aft * aft + inn; return [Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.72 * Math.max(0.004, w), rail - (rail - keel) * Math.sin(a) ** 0.72, (t - 0.46) * L]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const at = (u: number, v: number, inn: number) => P(u / n, v / m, inn), sh = 0.9 + 0.12 * ((i * 7 + j * 3) % 5) / 5;
    b.set(Surf.Lime, 0x1d2022); b.quad(at(i, j, 0), at(i + 1, j, 0), at(i + 1, j + 1, 0), at(i, j + 1, 0), sh); b.set(Surf.Paint, 0x4a4740); b.quad(at(i, j, 0.03), at(i, j + 1, 0.03), at(i + 1, j + 1, 0.03), at(i + 1, j, 0.03), sh * 0.8); }
  b.set(Surf.Lime, 0x1d2022); for (let j = 1; j < m; j++) { b.tri(P(0, 0), P(0, j / m), P(0, (j + 1) / m), 0.8); b.tri(P(0.004, 0), P(0.004, (j + 1) / m), P(0.004, j / m), 0.6); }
  b.set(Surf.Wood, 0xa88a5c); for (const v of [0.12, 0.25, 0.38, 0.5, 0.62, 0.75, 0.88]) for (let i = 0; i < n - 1; i++) b.bar(P(i / n, v, 0.04), P((i + 1) / n, v, 0.04), 0.013, 4);
  for (let q = 1; q < 11; q++) for (let j = 0; j < m; j++) b.bar(P(q / 12, j / m, 0.055), P(q / 12, (j + 1) / m, 0.055), 0.015, 4);
  b.set(Surf.Wood, 0x8c6f48); for (const v of [0, 1]) for (let i = 0; i < n; i++) b.bar(P(i / n, v), P((i + 1) / n, v), 0.032, 6);
  b.bar(P(0, 0), P(0, 1), 0.032, 6); for (const z of [-1.25, 0.42, 1.75]) b.box(0, 0.255, z, 1.02 - (z > 1 ? 0.12 : 0), 0.035, 0.24, { jit: 0.004 });
  // two oars laid in along her, and a fish box
  b.set(Surf.Wood, 0xc9a878); for (const s of [-1, 1]) b.bar([s * 0.30, 0.34, -2.0], [s * 0.14, 0.40, 1.9], 0.026, 6, 0.018);
  b.set(Surf.Wood, 0x8a7d68); b.box(0, 0.0, -1.95, 0.5, 0.22, 0.36, { jit: 0.01 });
  const lid: THREE.Vector3[] = [], v = (t: number, s: number) => new THREE.Vector3(...P(t, s)).setY(P(t, s)[1] - 0.03); for (let i = 0; i < n; i++) lid.push(v(i / n, 0), v((i + 1) / n, 0), v(i / n, 1), v(i / n, 1), v((i + 1) / n, 0), v((i + 1) / n, 1));
  return lid;
}
