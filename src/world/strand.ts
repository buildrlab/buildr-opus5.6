import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Island } from './island';
import { Builder, Surf } from './build';

/**
 * What the sea leaves on the sand: kelp and wrack along the tide lines, shells, driftwood, feathers,
 * a cork or a crab. All of it small, none of it solid, drawn only round about the camera.
 */
export class Strand {
  readonly object = new THREE.Group();
  private patches: { mesh: THREE.Mesh; x: number; z: number }[] = [];
  private reach: number;

  constructor(ctx: Ctx, island: Island, built: THREE.Material, solid: { x: number; z: number }[]) {
    this.object.name = 'strand';
    const r = ctx.rng('world/strand'), q = ctx.quality, h = island.heightAt, CELL = 40;
    this.reach = q === 'low' ? 45 : q === 'medium' ? 65 : 85;
    const want = q === 'low' ? 700 : q === 'medium' ? 1500 : 2400;
    const cells = new Map<string, { b: Builder; x: number; z: number }>();
    const at = (x: number, z: number) => {
      const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = `${i},${j}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { b: new Builder(r), x: (i + 0.5) * CELL, z: (j + 0.5) * CELL }));
      return c.b;
    };
    /** height above the local origin, for a point in the builder's frame */
    const lie = (b: Builder, y: number) => (x: number, z: number) => { const [wx, wz] = b.world(x, z); return h(wx, wz) - y; };
    let n = 0;
    for (let t = 0; t < want * 40 && n < want; t++) {
      const a = r() * 6.28319, R = 250 + r() * 380, x = Math.cos(a) * R, z = Math.sin(a) * R, y = h(x, z);
      if (y < 0.35 || y > 3.4 || island.sandAt(x, z) < 0.6 || island.pierAt(x, z) || island.slopeAt(x, z) > 0.2) continue;
      // thickest where the last two tides turned
      const line = Math.max(Math.exp(-(((y - 1.0) / 0.22) ** 2)), 0.8 * Math.exp(-(((y - 1.6) / 0.16) ** 2)));
      if (r() > 0.10 + line) continue;
      const b = at(x, z), k = r();
      b.at(x, y, z, r() * 6.28319);
      const g = lie(b, y);
      if (k < 0.50) this.weed(b, r, g, line);
      else if (k < 0.76) this.shells(b, r, g);
      else if (k < 0.85) this.feather(b, r, g);
      else if (k < 0.95) { if (y > 0.9 && !solid.some((s) => Math.hypot(s.x - x, s.z - z) < 4)) this.driftwood(b, r, g); }
      else this.oddment(b, r, g);
      n++;
    }
    cells.forEach((c) => {
      if (!c.b.triangles) return;
      const mesh = c.b.mesh(built, false);
      mesh.receiveShadow = q !== 'low';
      mesh.visible = false;
      this.object.add(mesh);
      this.patches.push({ mesh, x: c.x, z: c.z });
    });
  }

  /** One ribbon lying on the sand: it wanders, lifts a little where it crosses itself, and `wide` gives its half width along the way. */
  private ribbon(b: Builder, r: () => number, g: (x: number, z: number) => number, from: { x: number; z: number; a: number }, long: number, seg: number, wide: (t: number) => number, lift: number) {
    let { x, z, a } = from, turn = (r() - 0.5) * 0.5;
    const L = long / seg, wave = r() * 6.28;
    let p: number[] | null = null, m: number[] | null = null, q: number[] | null = null;
    for (let s = 0; s <= seg; s++) {
      const t = s / seg, W = wide(t), c = Math.cos(a), d = Math.sin(a), up = lift + 0.012 * (1 + Math.sin(s * 1.1 + wave)), ruff = Math.min(0.012, W * 0.35) * Math.sin(s * 2.3 + wave);
      const u = [x - d * W, g(x - d * W, z + c * W) + up + ruff, z + c * W], v = [x + d * W, g(x + d * W, z - c * W) + up - ruff, z - c * W], mid = [x, g(x, z) + up + W * 0.22, z];
      if (p && m && q) {
        const sh = 0.86 + 0.28 * r();
        b.quad(m, mid, u, p, sh * 1.08); b.quad(q, v, mid, m, sh * 0.92);
      }
      p = u; q = v; m = mid;
      if (s === seg) break;
      x += c * L; z += d * L;
      turn = turn * 0.7 + (r() - 0.5) * 0.42; a += turn;
    }
    return { x, z, a };
  }

  /** Oarweed torn off with its stalk and all its fingers, or a tangle of bladderwrack. */
  private weed(b: Builder, r: () => number, g: (x: number, z: number) => number, line: number) {
    const fine = this.reach > 45, kelp = r() < 0.45;
    const n = kelp ? 1 + Math.floor(r() * (1 + 1.6 * line)) : 3 + Math.floor(r() * (3 + 3 * line));
    for (let k = 0; k < n; k++) {
      b.set(Surf.Wood, kelp ? [0x6a5024, 0x7a5a2a, 0x5c5426][k % 3] : [0x565024, 0x655a2a, 0x74602c][k % 3]);
      const from = { x: (r() - 0.5) * 0.5, z: (r() - 0.5) * 0.5, a: r() * 6.28 };
      if (kelp) {
        const palm = 0.034 + r() * 0.02, lift = 0.006 + 0.014 * k;
        const end = this.ribbon(b, r, g, from, 0.3 + r() * 0.3, fine ? 6 : 3, (t) => 0.007 + palm * Math.max(0, t - 0.72) * 3.2, lift);
        const f = 4 + Math.floor(r() * 3);
        for (let i = 0; i < f; i++) {
          const o = i / (f - 1) - 0.5;
          this.ribbon(b, r, g, { x: end.x - Math.sin(end.a) * o * -palm * 1.4, z: end.z + Math.cos(end.a) * o * -palm * 1.4, a: end.a - o * 0.9 }, 0.32 + r() * 0.36, fine ? 8 : 4, (t) => 0.015 * (0.75 + 0.6 * Math.sin(t * 2.6)) * (1 - t ** 4 * 0.92), lift + 0.004 * i);
        }
      } else {
        const end = this.ribbon(b, r, g, from, 0.14 + r() * 0.12, fine ? 4 : 3, () => 0.008, 0.006 + 0.005 * k);
        for (const o of [-0.5, 0.45]) this.ribbon(b, r, g, { ...end, a: end.a + o }, 0.1 + r() * 0.12, fine ? 4 : 2, (t) => 0.009 * (1 - 0.6 * t), 0.008 + 0.005 * k);
      }
    }
  }

  private shells(b: Builder, r: () => number, g: (x: number, z: number) => number) {
    const n = 2 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      const x = (r() - 0.5) * 0.9, z = (r() - 0.5) * 0.9, y = g(x, z), s = 0.022 + r() * 0.03, a = r() * 6.28;
      b.set(Surf.Lime, [0xf1e4d0, 0xe7c3ac, 0xcfd3da, 0x5b5f78, 0xf6efe4][Math.floor(r() * 5)]);
      // a ribbed fan, humped along the middle
      const P = Array.from({ length: 5 }, (_, i) => { const q = a + (i / 4 - 0.5) * 2.5, e = s * (1 - 0.12 * Math.abs(i - 2)); return [x + Math.cos(q) * e * 1.5, y + 0.004, z + Math.sin(q) * e * 1.5]; });
      const top = [x + Math.cos(a) * s * 0.6, y + s * 0.62, z + Math.sin(a) * s * 0.6], back = [x - Math.cos(a) * s * 0.35, y + 0.004, z - Math.sin(a) * s * 0.35];
      for (let i = 0; i < 4; i++) b.tri(top, P[i + 1], P[i], i & 1 ? 0.86 : 1.05);
      b.tri(top, P[0], back, 0.95); b.tri(top, back, P[4], 0.95);
    }
  }

  private feather(b: Builder, r: () => number, g: (x: number, z: number) => number) {
    const L = 0.10 + r() * 0.10, w = L * 0.13, y = g(0, 0);
    b.set(Surf.Lime, r() < 0.6 ? 0xf4f3ef : 0x9aa0a6);
    for (const s of [-1, 1]) { b.quad([0, y + 0.012, 0], [0, y + 0.035, L * 0.6], [s * w, y + 0.03, L * 0.55], [s * w * 0.8, y + 0.012, L * 0.1]); b.tri([0, y + 0.035, L * 0.6], [0, y + 0.03, L], [s * w, y + 0.03, L * 0.55], s > 0 ? 0.55 : 0.75); }
  }

  /** A bough silvered by salt, half sunk */
  private driftwood(b: Builder, r: () => number, g: (x: number, z: number) => number) {
    b.set(Surf.Wood, [0xb3a996, 0x9c9180, 0xc2b8a4][Math.floor(r() * 3)]);
    const L = 0.7 + r() * r() * 2.4, R = 0.022 + L * 0.022, n = 7;
    let a = 0, x = -L / 2, z = 0;
    const line = [[x, g(x, z) + R * 0.4, z]];
    for (let k = 1; k <= n; k++) {
      a += (r() - 0.5) * 0.42; x += (Math.cos(a) * L) / n; z += (Math.sin(a) * L) / n;
      line.push([x, g(x, z) + R * 0.5 + (k === n ? 0.05 * L * r() : 0), z]);
      if (k > 1 && k < n && r() < 0.34) {
        const p = line[k - 1], s = r() < 0.5 ? -1 : 1, e = L * (0.10 + r() * 0.14), up = 0.2 + r() * 0.5;
        b.limb([0, 0.5, 1].map((t) => [p[0] + Math.cos(a + s * (0.9 - t * 0.3)) * e * t, p[1] + e * up * t, p[2] + Math.sin(a + s * (0.9 - t * 0.3)) * e * t]), (t) => R * (0.5 - 0.3 * t), 5);
      }
    }
    b.limb(line, (t) => R * (1 - 0.6 * t), 7);
  }

  /** Net corks, a lost float, a length of blue rope, a crab's back */
  private oddment(b: Builder, r: () => number, g: (x: number, z: number) => number) {
    const y = g(0, 0), k = Math.floor(r() * 4);
    if (k === 0) { b.set(Surf.Wood, 0xa8794a); for (let i = 0; i < 4; i++) { const x = i * 0.12 - 0.2, z = Math.sin(i * 1.9) * 0.06; b.lathe(x, z, [[0.045, g(x, z)], [0.052, g(x, z) + 0.035], [0, g(x, z) + 0.05]], 7); } }
    else if (k === 1) { b.set(Surf.Paint, r() < 0.5 ? 0xd9542b : 0xe0b43a); b.lathe(0, 0, [[0.06, y - 0.02], [0.11, y + 0.05], [0.10, y + 0.12], [0.045, y + 0.17], [0, y + 0.18]], 9); }
    else if (k === 2) { b.set(Surf.Lime, 0x3f86ad); let p = [0, y + 0.012, 0], a = r() * 6; for (let i = 0; i < 9; i++) { a += 0.6 + (r() - 0.5) * 1.2; const x = p[0] + Math.cos(a) * 0.11, z = p[2] + Math.sin(a) * 0.11, q = [x, g(x, z) + 0.012, z]; b.bar(p, q, 0.010, 4); p = q; } }
    else { b.set(Surf.Lime, 0xc0633a); b.lathe(0, 0, [[0.055, y], [0.05, y + 0.018], [0, y + 0.03]], 8); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.bar([s * 0.045, y + 0.012, (i - 1) * 0.025], [s * 0.10, y + 0.006, (i - 1) * 0.05], 0.004, 3); }
  }

  update(eye: THREE.Vector3) {
    for (const p of this.patches) p.mesh.visible = Math.abs(p.x - eye.x) < this.reach && Math.abs(p.z - eye.z) < this.reach && eye.y < 40;
  }
}
