import type { Collider } from '../core/types';
import { ColliderIndex } from '../core/colliders';
import type { Island } from './island';

/** A piece of ground: its middle, and the way its front faces. */
export interface Plot { x: number; z: number; yaw: number }
/** What the week needs of the island: Manus's field, the place where the boat came in, the watch-house by the pier, and the goalkeeper's house by the pitch. */
export interface Plots { far?: Plot & { walk: number }; keel?: Plot; lockup?: Plot & { floor: number }; goal?: Plot }

/** Half the far field, across and up it, to the middle of its walls */
export const FAR = { x: 11, z: 8.5 } as const;
/** Half the watch-house, outside; how thick its walls are; and where along its front the door is */
export const HOLD = { x: 4.5, z: 2.7, wall: 0.55, door: -2.3 } as const;

/** Half the goalkeeper's house, and where its door is */
export const EIGHTH = { x: 3.8, z: 2.5, door: 0.5 } as const;

/** How far it is on foot from a place to anywhere within `reach` of it, on a 2.5 m grid and by ground that is easily walked. */
function footing(island: Island, solid: ColliderIndex, from: { x: number; z: number }, reach: number) {
  const G = 2.5, R = Math.ceil(reach / G), W = R * 2 + 1, D = new Float32Array(W * W).fill(Infinity), H = new Float32Array(W * W).fill(NaN), p = { x: 0, y: 0, z: 0 };
  const high = (k: number) => {
    if (!Number.isNaN(H[k])) return H[k];
    const x = from.x + ((k % W) - R) * G, z = from.z + (Math.floor(k / W) - R) * G, y = island.heightAt(x, z); p.x = x; p.y = y; p.z = z;
    return (H[k] = y < 1.0 || island.loughAt(x, z) < 0 || solid.resolve(p, 0.4, 1.7, 0.45) ? -1e3 : y);
  };
  // distances only ever grow by a few whole steps, so buckets serve for a queue
  const B: number[][] = [], put = (k: number, d: number) => { D[k] = d; (B[Math.floor(d)] ??= []).push(k); };
  // it may start inside a house: begin from any free ground near it
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const k = (j + R) * W + i + R; if (high(k) > -100) put(k, Math.hypot(i, j) * G); }
  for (let b = 0; b < B.length; b++) for (const k of B[b] ?? []) {
    if (Math.floor(D[k]) !== b || D[k] > reach * 1.6) continue;
    const i = k % W, j = Math.floor(k / W);
    for (let q = 0; q < 8; q++) {
      const di = [1, -1, 0, 0, 1, 1, -1, -1][q], dj = [0, 0, 1, -1, 1, -1, 1, -1][q], I = i + di, J = j + dj; if (I < 0 || J < 0 || I >= W || J >= W) continue;
      const n = J * W + I, l = Math.hypot(di, dj) * G, d = D[k] + l; if (d >= D[n]) continue;
      if (high(n) < -100 || Math.abs(H[n] - H[k]) > l * 0.62) continue;
      put(n, d);
    }
  }
  return (x: number, z: number) => { const i = Math.round((x - from.x) / G) + R, j = Math.round((z - from.z) / G) + R; return i < 0 || j < 0 || i >= W || j >= W ? Infinity : D[j * W + i]; };
}

/** Finds all three. `colliders` is everything solid that is there already, `keep` whatever else wants its own ground. */
export function findPlots(island: Island, colliders: Collider[], keep: readonly { x: number; z: number; r: number }[]): Plots {
  const h = island.heightAt, S = island.sites, solid = new ColliderIndex(colliders), out: Plots = {};
  const wide = (c: Collider) => (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r);
  const spots = [S.landing, S.launch, S.cottage, S.causeway, S.tomb, S.lough?.shore, ...S.pages, ...S.shards, ...S.braziers, ...S.chimes].flatMap((s) => (s ? [s.position] : [])), roads = S.paths.flatMap((q) => q.points);
  /** Room for a round of `r`, off every path and clear of every place that has a name */
  const clear = (x: number, z: number, r: number, road: number) =>
    island.pitchAt(x, z) > r + 6 && island.fieldAt(x, z) > r + 4 && island.loughAt(x, z) > r + 6 && island.caveAt(x, z) > r + 6 && !island.pierAt(x, z)
    && !island.ruins.some((q) => Math.hypot(q.position.x - x, q.position.z - z) < q.radius + r + 2) && !S.lighthouses.some((l) => Math.hypot(l.base.x - x, l.base.z - z) < r + 17)
    && !spots.some((s) => Math.hypot(s.x - x, s.z - z) < r + 5) && !keep.some((s) => Math.hypot(s.x - x, s.z - z) < r + s.r)
    && !(island.lough && [...island.lough.fall, ...island.lough.stream].some((s) => Math.hypot(s.x - x, s.z - z) < r + 3)) && !roads.some((s) => Math.hypot(s.x - x, s.z - z) < road);
  /** Whatever solid stands in a turned box */
  const bare = (p: Plot, hx: number, hz: number) => { const s = Math.sin(p.yaw), c = Math.cos(p.yaw); return !colliders.some((q) => { const dx = q.x - p.x, dz = q.z - p.z, r = wide(q); return q.y1 > -400 && Math.abs(dx * c - dz * s) < hx + r && Math.abs(dx * s + dz * c) < hz + r; }); };
  const at = (p: Plot, u: number, v: number) => ({ x: p.x + u * Math.cos(p.yaw) + v * Math.sin(p.yaw), z: p.z - u * Math.sin(p.yaw) + v * Math.cos(p.yaw) });

  // ---- the far field: the front, with the gap in it, looks back to the houses, and the sea lies beyond the wall at its head
  const village = island.ruins.find((q) => q.kind === 'village'), pier = island.ruins.find((q) => q.kind === 'pier');
  if (village) {
    const v = village.position, walk = footing(island, solid, v, 290); let best = -1e9;
    /** How much open sea shows from the gap over the head wall */
    const sea = (p: Plot) => { const e = at(p, 0, FAR.z), y = h(e.x, e.z) + 1.6; let n = 0; for (let k = -2; k <= 2; k++) { const a = p.yaw + Math.PI + k * 0.2, s = Math.sin(a), c = Math.cos(a); let top = -1.4 / (FAR.z * 2); for (let d = 22; d < 420; d += 8) { const g = h(e.x + s * d, e.z + c * d), u = (g - y) / d; if (g < 0) { if (-y / (d + 260) > top) { n++; break; } } else top = Math.max(top, u); } } return n / 5; };
    for (let gz = -118; gz <= 118; gz++) for (let gx = -118; gx <= 118; gx++) {
      const x = v.x + gx * 2.5, z = v.z + gz * 2.5, d0 = walk(x, z); if (d0 < 115 || d0 > 290 || h(x, z) < 6 || ((gx + gz) & 1)) continue;
      // cheap things first
      let lo = 1e9, hi = -1e9; for (let k = 0; k < 8; k++) { const y = h(x + Math.sin(k * 0.785) * 11, z + Math.cos(k * 0.785) * 11); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (hi - lo > 5.6 || lo < 5) continue;
      const rough = -(hi - lo) * 1.1 - Math.abs(d0 - 190) * 0.012 - (z / 60) - Math.max(0, z - v.z) * 0.03; if (rough + 9 < best || !clear(x, z, 13, 16)) continue;
      for (let e = 0; e < 16; e++) {
        const p: Plot = { x, z, yaw: (e / 16) * Math.PI * 2 }, gate = at(p, 0, FAR.z + 1.5), d = walk(gate.x, gate.z); if (d < 122 || d > 278) continue;
        const worth = rough + 9 * sea(p) - Math.abs(h(at(p, -6, -7).x, at(p, -6, -7).z) - h(at(p, 5, -7).x, at(p, 5, -7).z)) * 0.8; if (worth <= best || !bare(p, FAR.x + 1, FAR.z + 1.2)) continue;
        best = worth; out.far = { ...p, walk: d };
      }
    }
  }

  if (pier) {
    // ---- the watch-house: square to the compass, off every way that is walked, on ground that is nearly level
    const q = pier.position, walk = footing(island, solid, q, 110); let best = -1e9;
    for (let gz = -44; gz <= 44; gz++) for (let gx = -44; gx <= 44; gx++) {
      const x = q.x + gx * 2, z = q.z + gz * 2, d0 = Math.hypot(gx, gz) * 2; if (d0 < 16 || d0 > 88 || h(x, z) < 2.6 || h(x, z) > 22) continue;
      if (-d0 * 0.05 < best || island.strandAt(x, z) || (out.far && Math.hypot(out.far.x - x, out.far.z - z) < 30) || !clear(x, z, 6, 9.5)) continue;
      for (let e = 0; e < 4; e++) {
        const p: Plot = { x, z, yaw: e * Math.PI / 2 }; let lo = 1e9, hi = -1e9;
        for (const u of [-1, -0.5, 0, 0.5, 1]) for (const w of [-1, 0, 1]) { const g = at(p, u * (HOLD.x + 0.3), w * (HOLD.z + 0.3)), y = h(g.x, g.z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
        const door = at(p, HOLD.door, HOLD.z + 1.4), wd = walk(door.x, door.z), front = h(door.x, door.z); if (wd > 130 || hi - lo > 1.5 || hi - front > 0.42) continue;
        const back = at(p, 2.45, -HOLD.z - 0.6), drop = hi - h(back.x, back.z); if (drop > 0.95) continue; // somebody has to be able to talk through the window
        const worth = -d0 * 0.05 - (hi - lo) * 2.2 - Math.abs(hi - front) * 2 - Math.max(0, drop - 0.2) * 3; if (worth <= best || !bare(p, HOLD.x + 1.6, HOLD.z + 2)) continue;
        best = worth; out.lockup = { ...p, floor: hi + 0.06 };
      }
    }
    // ---- where the boat came in: open sand with the sea before it, out of sight of the pier if it can be
    best = -1e9;
    for (let k = 0; k < 9000; k++) {
      const a = k * 2.39996, d = Math.sqrt(k / 9000) * 330, x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d, y = h(x, z);
      if (d < 62 || y < 1.55 || y > 2.1 || island.sandAt(x, z) < 0.85 || island.pathAt(x, z) > 0.03) continue;
      const e = 3, gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e), g = Math.hypot(gx, gz); if (g < 0.03 || g > 0.2) continue;
      const ux = -gx / g, uz = -gz / g; let ok = true, low = 1e9; // straight down it to the water
      for (let m = -5; m <= 45 && ok; m += 2.5) { const Y = h(x + ux * m, z + uz * m); if (m < 14 && Y > low + 0.12) ok = false; low = Math.min(low, Y); } if (!ok || low > -0.6) continue;
      const p: Plot = { x, z, yaw: Math.atan2(ux, uz) }; if (!bare(p, 2.6, 7) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 14) || keep.some((s) => Math.hypot(s.x - x, s.z - z) < s.r + 4) || (S.cave && Math.hypot(S.cave.mouth.position.x - x, S.cave.mouth.position.z - z) < 25)) continue;
      const worth = -Math.abs(d - 150) * 0.01 - Math.abs(g - 0.09) * 12 - Math.abs(y - 1.8) * 2; if (worth > best) { best = worth; out.keel = p; }
    }
  }

  // ---- the goalkeeper's house: as near the pitch as there is level ground for it, looking down on it, with room at the gable for one to stand and shoot
  const P = S.pitch;
  if (P) {
    let best = -1e9; const c = P.position;
    for (let gz = -52; gz <= 52; gz++) for (let gx = -52; gx <= 52; gx++) {
      const x = c.x + gx * 2, z = c.z + gz * 2, off = island.pitchAt(x, z); if (off < 12 || off > 60 || h(x, z) < 4 || -off * 0.12 < best) continue;
      if (island.pathAt(x, z) > 0.02 || !clear(x, z, 5.5, 8.5) || [out.far, out.lockup, out.keel].some((q) => q && Math.hypot(q.x - x, q.z - z) < 28)) continue;
      const face = Math.atan2(c.x - x, c.z - z);
      for (let e = -2; e <= 2; e++) {
        const p: Plot = { x, z, yaw: face + e * 0.4 }; let lo = 1e9, hi = -1e9;
        for (const u of [-1, 0, 1]) for (const w of [-1, 0, 1]) { const g = at(p, u * (EIGHTH.x + 0.3), w * (EIGHTH.z + 0.3)), y = h(g.x, g.z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
        const door = at(p, EIGHTH.door, EIGHTH.z + 1.5), step = Math.abs(h(door.x, door.z) - h(at(p, EIGHTH.door, EIGHTH.z).x, at(p, EIGHTH.door, EIGHTH.z).z)); if (hi - lo > 1.5 || step > 0.45) continue;
        const worth = -off * 0.12 - (hi - lo) * 3 - Math.abs(e) * 0.3; if (worth <= best || !bare(p, EIGHTH.x + 3.6, EIGHTH.z + 2.4)) continue;
        best = worth; out.goal = p;
      }
    }
  }
  return out;
}
