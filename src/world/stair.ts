import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { Builder, Surf } from './build';
import type { Island } from './island';

/** Metres up where the first flags lie, and where the way is laid from side to side */
const FIRST = 50, LAID = 66;
/** Nothing is drawn farther off than this */
const REACH = { low: 55, medium: 85, high: 115 } as const;

/**
 * The pitched way to the last light: rough flags bedded in the slope by whoever carried the oil up. Each lies
 * nearer level than the ground under it, so its lower lip stands proud and its upper edge gathers the grit. They
 * are seen and not felt: the ground she walks on is the same, and no flag strays more than a few centimetres from it.
 */
export class Stair {
  readonly object = new THREE.Group();
  private parts: { mesh: THREE.Mesh; x: number; z: number }[] = [];
  private reach: number;

  constructor(ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[]) {
    const r = ctx.rng('world/stair'), h = island.heightAt, low = ctx.quality === 'low';
    this.reach = REACH[ctx.quality];
    this.object.name = 'stair';
    const pts = island.sites.paths.find((p) => p.to === 'summit')!.points;
    const run = [0];
    for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const total = run[run.length - 1];
    let seg = 1;
    /** Middle of the way after s metres, and the way it runs: smoothed, or each bend would show as a kink in the rows */
    const at = (s: number) => {
      while (seg < pts.length - 1 && run[seg] < s) seg++;
      while (seg > 1 && run[seg - 1] > s) seg--;
      const a = pts[seg - 1], b = pts[seg], t = (s - run[seg - 1]) / (run[seg] - run[seg - 1] || 1);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    };
    const free = (x: number, z: number, q: number) => !colliders.some((c) => Math.hypot(c.x - x, c.z - z) < (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r) + q);

    const fresh = () => { const q = new Builder(r, low); q.trodden = true; return q; };
    let b = fresh(), cx = 0, cz = 0, n = 0;
    const close = () => {
      if (!n) return;
      const mesh = b.mesh(built, true);
      this.object.add(mesh); this.parts.push({ mesh, x: cx / n, z: cz / n });
      b = fresh(); cx = cz = n = 0;
    };

    /** One flag: x, z its middle, (dx, dz) uphill, w and d half its width and depth */
    const flag = (x: number, z: number, dx: number, dz: number, w: number, d: number) => {
      const y = h(x, z), sx = dz, sz = -dx; // sx, sz: to its side
      const up = (h(x + dx * 0.35, z + dz * 0.35) - h(x - dx * 0.35, z - dz * 0.35)) / 0.7, over = (h(x + sx * 0.35, z + sz * 0.35) - h(x - sx * 0.35, z - sz * 0.35)) / 0.7;
      const ku = up * (0.58 + r() * 0.18) + (r() - 0.5) * 0.06, ko = over * 0.85 + (r() - 0.5) * 0.08, K = low ? 6 : 9, ph = r() * 6.28;
      const wear = low ? 0 : 0.018 + r() * 0.012, tone = 0.72 + r() * 0.42;
      const P = (u: number, v: number, y1: number) => [x + sx * u + dx * v, y1, z + sz * u + dz * v];
      // seated on the highest thing under it, so that no bump of the ground comes through
      let lift = 0.026 + r() * 0.014, poke = 0;
      for (let i = 0; i < 8; i++) { const u = Math.cos(i * 0.785) * w * 0.92, v = Math.sin(i * 0.785) * d * 0.92; poke = Math.max(poke, h(x + sx * u + dx * v, z + sz * u + dz * v) - y - u * ko - v * ku); }
      if (poke > 0.10) return; // too rough a place to bed one
      lift = Math.max(lift, poke + 0.012);
      const rim: number[][] = [], shoulder: number[][] = [], foot: number[][] = [], out: number[][] = [];
      for (let i = 0; i < K; i++) {
        const a = ph + ((i + (r() - 0.5) * 0.55) / K) * 6.2832, c = Math.cos(a), s = Math.sin(a), sq = 1 / Math.pow(c ** 4 + s ** 4, 0.25), k = sq * (0.82 + r() * 0.24);
        const u = c * k * w, v = s * k * d, top = y + lift + u * ko + v * ku, cut = 1 - 0.055 / Math.max(0.2, Math.hypot(u, v));
        rim.push(P(u, v, top - (low ? 0 : 0.022)));
        shoulder.push(P(u * cut, v * cut, top + (r() - 0.5) * 0.006));
        foot.push(P(u * 1.04, v * 1.04, Math.min(top - 0.05, y + u * over + v * up - 0.10)));
        const l = Math.hypot(c / w, s / d); out.push([(sx * c) / w / l + (dx * s) / d / l, 0, (sz * c) / w / l + (dz * s) / d / l]);
      }
      const nl = Math.hypot(ku, ko, 1), N = [(-dx * ku - sx * ko) / nl, 1 / nl, (-dz * ku - sz * ko) / nl], mid = P(0, 0, y + lift - wear);
      const lean = (i: number, k: number) => { const q = [N[0] + out[i][0] * k, N[1], N[2] + out[i][2] * k], l = Math.hypot(q[0], q[1], q[2]); return q.map((m) => m / l); };
      for (let i = 0; i < K; i++) {
        const j = (i + 1) % K;
        const T = low ? rim : shoulder;
        b.tri(mid, T[j], T[i], tone, N, lean(j, low ? 0.12 : -0.10), lean(i, low ? 0.12 : -0.10)); // hollowed by feet
        if (!low) {
          b.tri(shoulder[i], shoulder[j], rim[j], tone * 0.97, lean(i, 0.35), lean(j, 0.35), lean(j, 1.1));
          b.tri(shoulder[i], rim[j], rim[i], tone * 0.97, lean(i, 0.35), lean(j, 1.1), lean(i, 1.1));
        }
        b.tri(rim[i], rim[j], foot[j], tone * 0.80, lean(i, 2.2), lean(j, 2.2), out[j]);
        b.tri(rim[i], foot[j], foot[i], tone * 0.80, lean(i, 2.2), out[j], out[i]);
      }
      cx += x; cz += z; n++;
    };

    let from = total;
    for (let i = 1; i < pts.length; i++) if (pts[i].y > FIRST) { from = run[i]; break; }
    let last = from, sway = r() * 6;
    for (let s = from; s < total - 1.2;) {
      const p = at(s), q0 = at(Math.max(0, s - 1.4)), q1 = at(Math.min(total, s + 1.4)), l = Math.hypot(q1.x - q0.x, q1.z - q0.z) || 1;
      const dx = (q1.x - q0.x) / l, dz = (q1.z - q0.z) / l, sx = dz, sz = -dx, y = h(p.x, p.z), up = Math.abs(h(q1.x, q1.z) - h(q0.x, q0.z)) / l;
      const deep = Math.min(0.80, Math.max(0.50, 0.17 / Math.max(up, 0.05))) * (low ? 1.25 : 1) * (0.92 + r() * 0.16);
      // on the flat only a stone here and there; where it is steep they lie close
      const laid = Math.min(1, Math.max(0, (y - FIRST) / (LAID - FIRST))) * Math.min(1, 0.25 + up * 4.5);
      sway += 0.16; const mid = Math.sin(sway) * 0.16 + Math.sin(sway * 0.37) * 0.16, wide = 2.35 + 0.35 * Math.sin(sway * 0.61 + 1);
      let u = mid - wide / 2 + (r() - 0.5) * 0.25;
      while (u < mid + wide / 2 - 0.25) {
        const w = Math.min(0.44 + r() * r() * 1.05 + r() * 0.25, mid + wide / 2 + 0.22 - u), c = u + w / 2, v = (r() - 0.5) * 0.34;
        u += w + 0.03;
        if (w < 0.34 || r() > 0.12 + 0.82 * laid) continue;
        const x = p.x + sx * c + dx * v, z = p.z + sz * c + dz * v;
        if (island.pathAt(x, z) < 0.42 || !free(x, z, 0.25)) continue;
        const t = (r() - 0.5) * 0.42, ct = Math.cos(t), st = Math.sin(t);
        b.set(Surf.Stone, [0x85847f, 0x908c82, 0x787b7e, 0x8f867a][Math.floor(r() * 4)]);
        flag(x, z, dx * ct + sx * st, dz * ct + sz * st, w * 0.5, deep * (0.41 + r() * 0.17));
      }
      // stones that worked loose and were kicked to the side
      for (const e of [-1, 1]) if (r() < (low ? 0.16 : 0.42) * Math.min(1, (y - FIRST) / 12)) {
        const c = e * (1.45 + r() * 0.65) + mid * 0.4, w = 0.11 + r() * r() * 0.30, x = p.x + sx * c, z = p.z + sz * c;
        if (!free(x, z, 0.2)) continue;
        b.set(Surf.Stone, 0x7c7b76); b.rock(x, h(x, z) - w * 0.16, z, w, w * 0.50, w * (0.7 + r() * 0.4), 1.05 + r() * 0.5); cx += x; cz += z; n++;
      }
      s += deep;
      if (s - last > 22) { close(); last = s; }
    }
    close();
  }

  update(x: number, z: number) {
    for (const p of this.parts) { const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz; p.mesh.visible = d < this.reach * this.reach; p.mesh.castShadow = d < 45 * 45; }
  }
  dispose() { for (const p of this.parts) p.mesh.geometry.dispose(); }
}
