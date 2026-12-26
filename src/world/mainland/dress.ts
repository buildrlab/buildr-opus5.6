import { yardAt } from './homes';
import type { Collider, Ctx } from '../../core/types';
import { Surf, type Builder } from '../build';
import { clamp, smooth } from '../noise';
import type { Tools } from '../wilds';
import type { MainlandMap } from './map';
import type { P } from './road';

type XZ = [number, number];

/** What stands and grows on the mainland. Solid things are in the same places whatever the quality. */
export function dress(ctx: Ctx, m: MainlandMap, colliders: Collider[], t: Tools) {
  const { r } = t, h = m.heightAt, low = ctx.quality === 'low', hi = ctx.quality === 'high';
  const own = (n: string) => ctx.rng(`mainland/${n}`);
  /** A dry-stone wall over the ground, tumbled here and there. Gaps are where `open` says so. */
  const wall = (line: XZ[], H: number, seed: number, open: (x: number, z: number) => boolean = () => false, bridge = false) => {
    const runs: XZ[][] = [[]];
    for (const p of line) if (open(p[0], p[1]) || (!bridge && m.burnAt(p[0], p[1]) < 1.7) || yardAt(m.homes, p[0], p[1]) < 0.4 || h(p[0], p[1]) < 1.6) { if (runs[runs.length - 1].length) runs.push([]); } else runs[runs.length - 1].push(p);
    for (const pts of runs) for (let k = 0; k < pts.length - 1; k += 14) { // no longer than one patch of country can hold
      const part = pts.slice(k, k + 15); if (part.length < 3) continue;
      const b = t.near(part[7 % part.length][0], part[7 % part.length][1]), top = (u: number) => { const e = (k + u * (part.length - 1)) * 1.7 + seed; return clamp(0.90 + 0.16 * Math.sin(e * 0.33) * Math.sin(e * 0.81 + seed) - (Math.sin(e * 0.21 + seed * 3) > 0.90 ? 0.55 : 0), 0.15, 1.1); };
      b.at(0, 0, 0, 0); b.set(Surf.Stone, 0x9f9a8e);
      b.wall(part, H, 0.5, { size: low ? 0.9 : hi ? 0.56 : 0.68, ground: h, top, cope: !low });
      for (let i = 1; i < part.length; i++) {
        const [ax, az] = part[i - 1], [bx, bz] = part[i], mx = (ax + bx) / 2, mz = (az + bz) / 2, tall = H * top((i - 0.5) / (part.length - 1));
        if (tall > 0.45) colliders.push({ kind: 'box', x: mx, z: mz, hx: Math.hypot(bx - ax, bz - az) / 2, hz: 0.31, yaw: Math.atan2(-(bz - az), bx - ax), y0: h(mx, mz) - 1.5, y1: h(mx, mz) + tall });
      }
    }
  };
  /** A line beside another, `off` metres to its right, evened out */
  const beside = (line: P[], from: number, to: number, off: number): XZ[] => {
    const out: XZ[] = [];
    for (let k = Math.max(1, from); k < Math.min(line.length - 1, to); k++) { const a = line[k - 1], b = line[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, p: XZ = [line[k].x - (b.z - a.z) / l * off, line[k].z + (b.x - a.x) / l * off], q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.6) out.push(p); }
    return out;
  };
  const road = (x: number, z: number) => { let d = 1e9; if (yardAt(m.homes, x, z) < 1) return 0; for (const L of [m.bog, m.glen, m.low, m.climb]) for (const p of L) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; };
  const straight = (a: XZ, b: XZ, bow = 0): XZ[] => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.8), l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; return Array.from({ length: n + 1 }, (_, k) => { const u = k / n, w = bow * Math.sin(u * Math.PI) + 0.5 * Math.sin(u * 17 + a[0]); return [a[0] + (b[0] - a[0]) * u + nx * w, a[1] + (b[1] - a[1]) * u + nz * w] as XZ; }); };

  // ---- the floor of the glen: walled fields either side of the road ---------------------------------
  const G = m.glen, floor = G.findIndex((p, k) => k > 200 && p.z < -8), n = G.length;
  wall(beside(G, floor + 6, n - 8, 6.2), 1.05, 3.1, (x, z) => Math.abs(z + 122) < 3 || Math.abs(z + 262) < 3);
  wall(beside(G, floor + 2, n - 30, -6.2), 1.0, 7.7, (x, z) => Math.abs(z + 60) < 3 || Math.abs(z + 205) < 3);
  const across = (z: number, side: number, reach: number, slant: number, seed: number) => {
    let best = G[floor]; for (const p of G) if (p.z < 0 && Math.abs(p.z - z) < Math.abs(best.z - z)) best = p;
    // out from the road until the hill gets too steep to be worth walling
    const a: XZ = [best.x + side * 6.4, z]; let d = 8; while (d < reach && m.slopeAt(a[0] + side * d, z + slant * d) < 0.16) d += 2;
    wall(straight(a, [a[0] + side * d, z + slant * d], 2), 1.0, seed); return [a[0] + side * d, z + slant * d] as XZ;
  };
  const ends = [[-34, 1], [-88, 1], [-150, 1], [-212, 1], [-282, 1], [-28, -1], [-96, -1], [-168, -1], [-236, -1], [-300, -1]].map(([z, s], k) => ({ s, p: across(z, s, 74, 0.12 * Math.sin(k * 2.3), k * 1.7) }));
  for (const s of [1, -1]) { const e = ends.filter((q) => q.s === s); for (let k = 1; k < e.length; k++) if (k !== 2) wall(straight(e[k - 1].p, e[k].p, 3 * s), 0.95, 11 + k); }
  // where the burn goes under the road: a parapet either side, and the dark mouth of the pipe under each
  const crossing = (A: P[], B: P[]) => { let best = 1e9, at = [0, 0]; for (let i = 1; i < A.length - 1; i++) for (let j = 1; j < B.length - 1; j++) { const d = Math.hypot(A[i].x - B[j].x, A[i].z - B[j].z); if (d < best) { best = d; at = [i, j]; } } return at; };
  {
    const [i, j] = crossing(G, m.burn), a = G[i - 1], b = G[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, o = m.burn[j], w = t.near(o.x, o.z);
    for (const s of [1, -1]) {
      const off = 4.75, mouth = m.burn.reduce((best, p) => { const e = Math.abs((p.x - G[i].x) * -dz * s + (p.z - G[i].z) * dx * s - off); return Math.hypot(p.x - G[i].x, p.z - G[i].z) < 16 && e < best.e ? { e, p } : best; }, { e: 1e9, p: o }).p;
      wall(Array.from({ length: 7 }, (_, k): XZ => [mouth.x + dx * (k - 3) * 0.95, mouth.z + dz * (k - 3) * 0.95]), 0.82, 5.5, () => false, true);
      const x = mouth.x - dz * s * 0.30, z = mouth.z + dx * s * 0.30, y = Math.min(h(x - dz * s * 0.8, z + dx * s * 0.8), h(x, z)), turn = Math.atan2(-dz * s, dx * s);
      w.at(0, 0, 0, 0); w.set(Surf.Lime, 0x08090a); w.box(x, y - 0.2, z, 1.25, 0.72, 0.12, { turn }); w.set(Surf.Stone, 0x8e897d); w.box(x - dz * s * 0.02, y + 0.50, z + dx * s * 0.02, 1.85, 0.24, 0.30, { turn, jit: 0.08, worn: true });
      for (const e of [-1, 1]) w.box(x + dx * e * 0.8, y - 0.25, z + dz * e * 0.8, 0.38, 0.80, 0.34, { turn, jit: 0.16, worn: true });
    }
  }
  { // sheep wire down the outside of the bends, and whitewashed stones to show a driver where they turn
    const f = own('wire'), slack = own('slack'), side = (k: number) => { const a = G[k - 1], b = G[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l; return { nx, nz, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l }; };
    let prev: number[][] | null = null, gone = 9, was = 0;
    for (let k = 3; k < floor; k++) {
      gone += Math.hypot(G[k].x - G[k - 1].x, G[k].z - G[k - 1].z);
      const { nx, nz, dx, dz } = side(k), p = G[k], back = G[Math.max(0, k - 4)], on = G[Math.min(n - 1, k + 4)], turning = Math.abs((p.x - back.x) * (on.z - p.z) - (p.z - back.z) * (on.x - p.x)) / (Math.hypot(p.x - back.x, p.z - back.z) * Math.hypot(on.x - p.x, on.z - p.z) || 1), bend = Math.sign((p.x - back.x) * (on.z - p.z) - (p.z - back.z) * (on.x - p.x));
      const a = f(), b = f(), c = f(), e = f();
      if (turning > 0.34 && k % 2 === 0) { // outside of a bend
        const off = -bend * (4.35 + 0.15 * a), x = p.x + nx * off, z = p.z + nz * off, w = t.near(x, z), size = 0.42 + 0.22 * b;
        if (m.burnAt(x, z) > 1.6) { w.at(0, 0, 0, 0); w.set(Surf.Lime, [0xd9d6cc, 0xcfcabc, 0xc2bdae][(c * 3) | 0]); w.box(x, h(x, z) - 0.2, z, size * 1.2, size * 0.8 + 0.12, size, { turn: e * 3, jit: 0.26, taper: 0.8, round: true, worn: true }); }
      }
      if (gone < 4.2) continue; gone = 0;
      const down = h(p.x + nx * 13, p.z + nz * 13) < h(p.x - nx * 13, p.z - nz * 13) ? 1 : -1, off = down * 5.05, x = p.x + nx * off, z = p.z + nz * off; if (down !== was) prev = null; was = down;
      const clear = G.every((q, i) => Math.abs(i - k) < 6 || Math.hypot(q.x - x, q.z - z) > 4.9) && m.burnAt(x, z) > 2 && yardAt(m.homes, x, z) > 1;
      if (!clear || b < 0.07 || Math.sin(k * 0.05 + 2) < -0.86) { prev = null; continue; }
      const w = t.near(x, z), y = h(x, z), tall = 0.98 + 0.12 * c, lx = (e - 0.5) * 0.16, up = (v: number) => [x + dx * lx * v + nx * down * 0.05 * v, y + v, z + dz * lx * v + nz * down * 0.05 * v];
      w.at(0, 0, 0, 0); w.set(Surf.Wood, [0x8b857a, 0x7a746a, 0x958e80][(c * 3) | 0]); w.bar(up(-0.25), up(tall), 0.055, low ? 4 : 6, 0.05); colliders.push({ kind: 'cylinder', x, z, r: 0.10, y0: y - 0.5, y1: y + tall });
      const pins = [0.96, 0.66, 0.34].map((v) => up(v * tall));
      if (prev && Math.hypot(prev[0][0] - x, prev[0][2] - z) < 7.5) { w.set(Surf.Metal, 0x6d6a66); for (let j = 0; j < (low ? 2 : 3); j++) { const A = prev[j], B = pins[j], mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 0.02 - 0.09 * slack(), (A[2] + B[2]) / 2], th = low ? 0.009 : 0.006; w.bar(A, mid, th, 3); w.bar(mid, B, th, 3); } }
      prev = pins;
    }
  }

  // ---- what grows in the glen and over the bog
  const q = own('plants'), pick = (x0: number, x1: number, z0: number, z1: number): XZ => [x0 + q() * (x1 - x0), z0 + q() * (z1 - z0)];
  for (let k = 0, got = 0; k < 900 && got < 26; k++) { // thorns and gorse along the field walls and the foot of the slopes
    const [x, z] = pick(60, 290, -350, 190); if (h(x, z) > 100 || m.slopeAt(x, z) > 0.2 || road(x, z) < 11 || inPins(m, x, z) || m.burnAt(x, z) < 5 || m.slopeAt(x + (x > 170 ? 14 : -14), z) < 0.05) continue;
    t.scene(q() < 0.45 ? 1 : 2, x, z); got++;
  }
  const s = own('stones');
  for (let k = 0, got = 0; k < 6000 && got < 150; k++) { // what has come down off the crags lies along the foot of them
    const x = -40 + s() * 400, z = -400 + s() * 640, sl = m.slopeAt(x, z); if (sl < 0.05 || sl > 0.3 || road(x, z) < 8 || inPins(m, x, z)) continue;
    let above = 0; for (let a = 0; a < 6; a++) above = Math.max(above, m.slopeAt(x + Math.cos(a * 1.047) * 24, z + Math.sin(a * 1.047) * 24)); if (above < 0.42) continue;
    t.boulder(x, z, 0.5 + s() * s() * 2.6); got++;
  }
  for (let k = 0, got = 0; k < 2000 && got < 90; k++) { // erratics on the bog and along the cliff path
    const x = -480 + s() * 700, z = 60 + s() * 620; if (m.inland(x, z) < 14 || m.slopeAt(x, z) > 0.3) continue; const d = road(x, z); if (d < 4.6 || d > 60) continue;
    t.boulder(x, z, 0.4 + s() * s() * 1.7); got++;
  }
  for (let k = 0, got = 0; k < 2600 && got < t.n(420); k++) { // bracken in drifts on the lower slopes, gorse among it
    const [x, z] = pick(20, 340, -380, 200), sl = m.slopeAt(x, z); if (sl < 0.06 || sl > 0.34 || h(x, z) > 120 || road(x, z) < 7 || inPins(m, x, z)) continue;
    const drift = Math.sin(x * 0.07 + 1) * Math.sin(z * 0.05) + 0.4 * Math.sin(x * 0.19 + z * 0.13); if (drift < 0.15) continue;
    if (t.free(x, z, 0.4)) { t.add(q() < 0.16 ? 'gorse' : 'bracken', x, z, 0.7 + q() * 0.6); got++; }
  }
  // (what depends on the quality comes last, so that nothing solid does)
  // rushes in the wet along the burn and here and there on the verge
  const u = own('rushes');
  for (let k = 0, got = 0; k < 9000 && got < (low ? 260 : hi ? 1100 : 650); k++) {
    const wet = u() < 0.55, line = wet ? m.burn : G, p = line[1 + Math.floor(u() * (line.length - 2))], a = u() * 6.283, d = wet ? 1.9 + 2.8 * u() * u() : 4.1 + 6 * u() * u(), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, away = m.burnAt(x, z);
    if (away < 1.9 || h(x, z) < 2.4 || m.slopeAt(x, z) > 0.3 || yardAt(m.homes, x, z) < 1 || road(x, z) < 4.0 || (!wet && Math.sin(p.x * 0.11) * Math.sin(p.z * 0.13 + 1) + u() * 0.7 < 0.42)) continue;
    t.marram(x, z, 0.42 + u() * 0.34); got++;
  }
  // marram on the dunes behind the strand
  const g = own('dunes');
  for (let k = 0, got = 0; k < 40000 && got < (low ? 500 : hi ? 2600 : 1600); k++) {
    const x = -230 + g() * 590, z = -550 + g() * 90, e = m.sandAt(x, z); if (e < 0.02 || e > 0.85 || x < -218 || m.slopeAt(x, z) > 0.25 || h(x, z) < 1.9 || m.pathAt(x, z) > 0.1) continue;
    if (Math.sin(x * 0.31) * Math.sin(z * 0.37 + x * 0.05) + g() * 0.9 < 0.35) continue;
    t.marram(x, z, 0.8 + g() * 0.5); got++;
  }
  // rushes and moor grass in tufts along the edges of the hags
  const e2 = own('hags');
  for (let k = 0, got = 0; k < 60000 && got < (low ? 420 : hi ? 2600 : 1500); k++) {
    const x = -400 + e2() * 780, z = -620 + e2() * 1300, p = m.sandAt(x, z); if (p < 0.03 || p > 0.55 || h(x, z) < 36 || m.slopeAt(x, z) > 0.3) continue;
    t.marram(x, z, 0.32 + e2() * 0.34); got++;
  }
  // nobody walks off the edge of the map
  colliders.push({ kind: 'box', x: 700, z: 60, hx: 0.6, hz: 760, yaw: 0, y0: -40, y1: 400 });
  void smooth; void r;
}
/** Among the hairpins, where nothing tall may stand: riders look across from one leg to the next. */
export function inPins(m: MainlandMap, x: number, z: number) {
  if (z < 8 || z > 230) return false; let a = 1e9, b = -1e9;
  for (const p of m.glen) if (Math.abs(p.z - z) < 14) { a = Math.min(a, p.x); b = Math.max(b, p.x); }
  return x > a - 9 && x < b + 9;
}
export type { Builder };
