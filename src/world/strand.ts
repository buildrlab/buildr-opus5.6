import * as THREE from 'three';
import type { Ctx } from '../core/types';
import type { Island } from './island';
import { Builder, Surf } from './build';
import { shared } from './atmosphere';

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
    // ---- the landing, where everyone comes ashore: the line itself, step by step, where the ground is painted with it
    const tex = shared.tNoise.value as THREE.DataTexture, px = tex.image.data as Uint8Array, S = tex.image.width;
    const noise = (u: number, v: number, ch: number) => {
      const X = u * S - 0.5, Y = v * S - 0.5, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, at0 = (a: number, b: number) => px[((((b % S) + S) % S) * S + (((a % S) + S) % S)) * 4 + ch] / 255;
      return (at0(i, j) * (1 - fx) + at0(i + 1, j) * fx) * (1 - fy) + (at0(i, j + 1) * (1 - fx) + at0(i + 1, j + 1) * fx) * fy;
    };
    const n1 = (x: number, z: number) => noise(x * 0.017, z * 0.017, 0), n2 = (x: number, z: number) => (noise(x * 0.061, z * 0.061, 0) * 0.55 + noise((x * 0.81 + z * 0.59) * 0.041, (z * 0.81 - x * 0.59) * 0.041, 0) * 0.45 - 0.5) * 1.35 + 0.5;
    const st = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const land = island.sites.landing.position, a0 = Math.atan2(land.z, land.x), R0 = Math.hypot(land.x, land.z), step = q === 'low' ? 1.3 : q === 'medium' ? 0.5 : 0.32;
    for (let s = -165; s < 165; s += step * (0.6 + 0.8 * r())) {
      const a = a0 + s / R0, c = Math.cos(a), d = Math.sin(a);
      let R = R0 + 90; // in from the sea, to where the last tide turned
      const over = (R: number) => h(c * R, d * R) - 1.0 - (n1(c * R, d * R) - 0.5) * 0.7 - (n2(c * R, d * R) - 0.5) * 0.28;
      while (R > R0 - 60 && over(R) < 0) R -= 0.5;
      if (R <= R0 - 60 || R >= R0 + 89) continue;
      const thick = st(0.20, 0.38, noise(c * R * 0.041, d * R * 0.037, 1));
      if (r() > 0.10 + 0.90 * thick) continue;
      R += (r() + r() - 1) * (thick > 0.3 && r() < 0.8 ? 0.38 : 1.1);
      const x = c * R, z = d * R, y = h(x, z), k = r();
      if (island.pierAt(x, z) || island.sandAt(x, z) < 0.4 || island.pathAt(x, z) > 0.4) continue;
      const b = at(x, z); b.at(x, y, z, r() * 6.28319);
      const g = lie(b, y);
      if (thick > 0.3) { // where it lies thick it is a rope of old weed, dark and matted, with the odd bright frond thrown on top
        b.at(x, y, z, Math.atan2(-Math.cos(a), -Math.sin(a)) + (r() - 0.5) * 0.5); this.mat(b, r, g, thick);
        if (k < 0.52) continue;
      }
      if (k < 0.70) this.weed(b, r, g, thick); else if (k < 0.88) this.shells(b, r, g); else if (k < 0.93) this.sticks(b, r, g); else if (k < 0.96) this.feather(b, r, g); else if (k < 0.985 || solid.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) this.sticks(b, r, g); else this.driftwood(b, r, g);
    }
    // round stones standing out of the sand about the edges of the shingle
    if (q !== 'low') for (let t = 0, m = 0; t < 26000 && m < (q === 'high' ? 620 : 300); t++) {
      const a = a0 + ((r() - 0.5) * 300) / R0, R = R0 + (r() - 0.7) * 130, x = Math.cos(a) * R, z = Math.sin(a) * R, y = h(x, z);
      if (y < 1.5 || y > 5 || island.sandAt(x, z) < 0.45 || island.pathAt(x, z) > 0.3 || island.slopeAt(x, z) > 0.09) continue;
      const wv = (n1(x, z) - 0.5) * 1.3 + (n2(x, z) - 0.5) * 0.5, drift = noise(x * 0.037 + 0.17, z * 0.037 + 0.17, 0) * 0.62 + noise(z * 0.19, x * 0.19, 0) * 0.38 - 0.5; // as land.ts has it
      const bank = st(0.44, 0.86, 0.80 * Math.max(st(0.75, 0.15, Math.abs(y - 3.25 - wv)), 0.86 * st(0.17, 0.03, Math.abs(y - 1.95 - wv * 0.5))) + drift * 1.35) * st(1.45, 1.75, y);
      if (bank < 0.03 || bank > 0.75 || r() > 0.35 + bank) continue;
      const b = at(x, z); b.at(x, y, z, r() * 6.28319);
      b.trodden = true; b.set(Surf.Stone, [0x6d727a, 0x7f8287, 0x9a9890, 0x8d7468, 0x5c6169, 0xaaa79d][Math.floor(r() * 6)]);
      const w = 0.035 + r() * r() * 0.10; this.pebble(b, 0, -w * (0.05 + 0.22 * r()), 0, w, w * (0.42 + r() * 0.24), w * (0.62 + r() * 0.3)); b.trodden = false; m++;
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

  /** A tangle of bladder wrack and thongweed drawn out along the line, dried nearly black on top */
  private mat(b: Builder, r: () => number, g: (x: number, z: number) => number, thick: number) {
    const n = Math.round((this.reach > 45 ? 12 : 6) * (0.4 + 0.7 * thick)), seg = 3;
    for (let k = 0; k < n; k++) {
      b.set(Surf.Wood, [0x2f2816, 0x3b3019, 0x4a3a1c, 0x54481f, 0x3a2414][Math.floor(r() * 5)]);
      const w = 0.008 + r() * r() * 0.020, u = r();
      this.ribbon(b, r, g, { x: (r() + r() - 1) * 0.62, z: (r() + r() - 1) * 0.24, a: (r() < 0.5 ? 0 : 3.14) + (r() - 0.5) * 1.9 }, 0.16 + r() * 0.36, seg, (t) => w * (1 - 0.6 * t * t), 0.006 + 0.022 * u * u * thick);
    }
  }

  private shells(b: Builder, r: () => number, g: (x: number, z: number) => number) {
    const n = 2 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      const x = (r() - 0.5) * 0.9, z = (r() - 0.5) * 0.9, y = g(x, z), s = 0.013 + r() * 0.02, a = r() * 6.28, kind = Math.floor(r() * 5);
      b.set(Surf.Lime, [0xc9bda9, 0xbd9c87, 0xa9adb2, 0x3a3e52, 0xcfc6b8][kind]);
      // A cockle, or a mussel if it is blue: ribs that fan out from the hinge over a dome, darker at every winter's ring.
      const ribs = b.coarse ? 5 : 9, rings = b.coarse ? [0.5, 1] : [0.36, 0.72, 1], narrow = kind === 3 ? 0.55 : 1, C = Math.cos(a), S = Math.sin(a);
      const P = (t: number, i: number) => {
        const q = (i / ribs - 0.5) * 3.0, e = 2.1 * s * Math.pow(Math.cos(q), 0.42) * t, u = Math.cos(q) * e - s, v = Math.sin(q) * e * narrow;
        return [x + C * u - S * v, y + 0.002 + s * 0.72 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 1.25 - 0.45) / 0.8, 2.2))) * (0.55 + 0.45 * Math.cos(q)), z + S * u + C * v];
      };
      const N = (p: number[]) => { const n = [p[0] - x, p[1] - y + s * 0.35, p[2] - z], l = Math.hypot(n[0], n[1], n[2]) || 1; return n.map((c) => c / l); };
      for (let i = 0; i < ribs; i++) {
        const sh = i & 1 ? 0.84 : 1.04;
        let from = 0;
        for (const to of rings) {
          const o = P(to, i), q = P(to, i + 1), tone = sh * (to === 1 ? 0.8 : 1);
          if (!from) { const u = P(0, i); b.tri(u, q, o, tone, N(u), N(q), N(o)); }
          else { const c = P(from, i), d = P(from, i + 1); b.tri(c, d, q, tone, N(c), N(d), N(q)); b.tri(c, q, o, tone, N(c), N(q), N(o)); }
          from = to;
        }
      }
    }
  }

  /** Bits of twig and reed, thrown down together */
  private sticks(b: Builder, r: () => number, g: (x: number, z: number) => number) {
    for (let k = 0, n = 2 + Math.floor(r() * 4); k < n; k++) {
      b.set(Surf.Wood, [0x7a6a52, 0x5d4c38, 0xa89878][Math.floor(r() * 3)]);
      const a = r() * 6.28, L = 0.08 + r() * r() * 0.34, x = (r() - 0.5) * 0.6, z = (r() - 0.5) * 0.6, X = x + Math.cos(a) * L, Z = z + Math.sin(a) * L, w = 0.004 + L * 0.018;
      b.bar([x, g(x, z) + w * 0.6, z], [X, g(X, Z) + w * (0.8 + 2 * r()), Z], w, 4, w * 0.6);
    }
  }

  /** A stone rolled round by the sea, showing its upper half */
  private pebble(b: Builder, x: number, y: number, z: number, w: number, t: number, d: number) {
    const N = 9, rings = [[1, 0], [0.88, 0.52], [0.52, 0.87]], at = (j: number, i: number) => { const a = (i / N) * 6.28319, [c, s] = rings[j], X = Math.cos(a) * c, Z = Math.sin(a) * c, l = Math.hypot(X / w, s / t, Z / d); return { p: [x + X * w, y + s * t, z + Z * d], n: [X / w / l, s / t / l, Z / d / l] }; };
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < 2; j++) { const A = at(j, i), B = at(j, i + 1), C = at(j + 1, i + 1), D = at(j + 1, i), sh = j ? 1 : 0.86; b.tri(A.p, C.p, B.p, sh, A.n, C.n, B.n); b.tri(A.p, D.p, C.p, sh, A.n, D.n, C.n); }
      const A = at(2, i), B = at(2, i + 1); b.tri(A.p, [x, y + t, z], B.p, 1.04, A.n, [0, 1, 0], B.n);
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
