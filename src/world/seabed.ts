import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { shared } from './atmosphere';
import { Builder, Surf } from './build';
import { ATM } from './glsl';
import type { Island, P3 } from './island';

/** Half the width kept clear along the walk */
const CLEAR = 3.3;

/**
 * What the sea leaves behind on the walk to the tide light: a wreck you pass through, a kelp forest,
 * starfish, anemones and shells. All of it is hidden while the tide is in.
 */
export class Seabed {
  readonly object = new THREE.Group();
  private mats: THREE.Material[] = [];

  constructor(ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[]) {
    const r = ctx.rng('world/seabed'), h = island.heightAt, low = ctx.quality === 'low', shadows = !low;
    const pts = island.sites.paths.find((p) => p.to === 'tide')!.points;
    const first = pts.findIndex((p) => p.y < -1.1), last = pts.length - 1 - [...pts].reverse().findIndex((p) => p.y < -1.1);
    /** A point of the walk with its side direction; t 0..1 over the wet part */
    const on = (t: number) => {
      const f = first + (last - first) * t, i = Math.min(pts.length - 2, Math.floor(f)), a = pts[i], c = pts[i + 1], u = f - i;
      const l = Math.hypot(c.x - a.x, c.z - a.z) || 1;
      return { x: a.x + (c.x - a.x) * u, z: a.z + (c.z - a.z) * u, sx: -(c.z - a.z) / l, sz: (c.x - a.x) / l, yaw: Math.atan2(c.x - a.x, c.z - a.z) };
    };
    const off = (x: number, z: number) => {
      let d = 1e9;
      for (let i = 1; i < pts.length; i++) d = Math.min(d, toSegment(x, z, pts[i - 1], pts[i]));
      return d;
    };
    const stern = island.ruins.find((q) => q.kind === 'stern')!.position;
    const free = (x: number, z: number, rad: number) => off(x, z) > CLEAR + rad && Math.hypot(x - stern.x, z - stern.z) > 6 + rad;

    const b = new Builder(r, ctx.quality === 'low');
    const glows: { x: number; y: number; z: number; size: number; c: [number, number, number] }[] = [];

    // ---- the wreck: ribs on both sides of the way, so you walk up the ship
    const span = Math.hypot(pts[last].x - pts[first].x, pts[last].z - pts[first].z), pairs = 11, step = 2.35 / span, t0 = 0.63;
    const tops: P3[][] = [[], []];
    for (let k = 0; k < pairs; k++) {
      const o = on(t0 + k * step), u = k / (pairs - 1), full = Math.sin((0.16 + u * 0.72) * Math.PI);
      for (const s of [-1, 1]) {
        const tall = (3.0 + 2.6 * full) * (r() < 0.22 ? 0.45 + r() * 0.25 : 0.88 + r() * 0.2), wide = 3.75 + 0.75 * full, g = h(o.x + o.sx * s * wide, o.z + o.sz * s * wide);
        b.at(o.x, g, o.z, 0);
        b.set(Surf.Wood, k % 3 ? 0x54483a : 0x453b31);
        let p: number[] | null = null;
        const n = 7, lean = (r() - 0.5) * 0.3;
        for (let i = 0; i <= n; i++) {
          const v = i / n, y = -0.7 + v * (tall + 0.7), e = wide + 0.62 * Math.sin(v * 2.3) - 1.5 * Math.pow(Math.max(0, (y - 2.6) / 3), 2);
          const q = [o.sx * s * e + o.sz * lean * v, y, o.sz * s * e - o.sx * lean * v];
          if (p) b.bar(p, q, 0.24 - 0.12 * (v - 1 / n), 5, 0.24 - 0.12 * v);
          p = q;
        }
        if (tall > 3.4) tops[s < 0 ? 0 : 1].push({ x: o.x + p![0], y: g + p![1], z: o.z + p![2] });
        colliders.push({ kind: 'cylinder', x: o.x + o.sx * s * (wide + 0.2), z: o.z + o.sz * s * (wide + 0.2), r: 0.34, y0: g - 1, y1: g + tall });
        // planks still nailed to the lower ribs
        if (k < pairs - 1) for (let j = 0; j < 4; j++) {
          if (r() < 0.3 + j * 0.14) continue;
          const m = on(t0 + (k + 1) * step), y = 0.2 + j * 0.42, w2 = wide + 0.34 + 0.1 * j, sag = (r() - 0.5) * 0.14;
          const A = [o.sx * s * w2, y, o.sz * s * w2], B = [m.x - o.x + m.sx * s * w2, y + sag, m.z - o.z + m.sz * s * w2];
          b.set(Surf.Wood, [0x5d5040, 0x4b4f4a, 0x6a5a46][j % 3]);
          b.quad([A[0], y - 0.17, A[2]], [B[0], B[1] - 0.17, B[2]], [B[0], B[1] + 0.17, B[2]], [A[0], y + 0.17, A[2]], 0.8 + r() * 0.3);
        }
      }
    }
    {
      // one deck beam still spans the ribs, and somebody has hung a lantern on it
      const o = on(t0 + 5 * step), g = h(o.x, o.z), y = 4.3, w = 4.4;
      b.at(o.x, g, o.z, 0);
      b.set(Surf.Wood, 0x5a4d3d);
      b.bar([o.sx * -w, y - 0.12, o.sz * -w], [o.sx * w, y + 0.16, o.sz * w], 0.15, 6);
      const lx = o.sx * 1.2, lz = o.sz * 1.2;
      b.set(Surf.Metal, 0x2b2622);
      b.bar([lx, y, lz], [lx, y - 0.7, lz], 0.014, 3);
      b.lathe(lx, lz, [[0.0, y - 0.62], [0.17, y - 0.76], [0.17, y - 0.8]], 8); b.lathe(lx, lz, [[0.0, y - 1.22], [0.16, y - 1.2], [0.16, y - 1.13], [0.0, y - 1.12]], 8);
      b.set(Surf.Glow, 0xffc070); b.glow = 9;
      b.lathe(lx, lz, [[0.10, y - 1.13], [0.125, y - 0.97], [0.10, y - 0.8]], 8);
      glows.push({ x: o.x + lx, y: g + y - 0.96, z: o.z + lz, size: 3.2, c: [1.0, 0.56, 0.2] });
      // the bow post, leaning
      const e = on(t0 + (pairs + 0.6) * step), ge = h(e.x + e.sx * 3.9, e.z + e.sz * 3.9);
      b.at(e.x + e.sx * 3.9, ge, e.z + e.sz * 3.9, 0);
      b.set(Surf.Wood, 0x4d4236);
      b.bar([0, -0.8, 0], [e.sx * -0.5, 4.6, e.sz * -0.5], 0.27, 6, 0.17);
      colliders.push({ kind: 'cylinder', x: e.x + e.sx * 3.8, z: e.z + e.sz * 3.8, r: 0.4, y0: ge - 1, y1: ge + 4 });
    }

    // ---- creatures and shells along both edges
    const beside = (t: number, d: number) => { const o = on(t), s = r() < 0.5 ? -1 : 1; return { x: o.x + o.sx * s * d, z: o.z + o.sz * s * d }; };
    const star = (x: number, z: number, R: number, hex: number) => {
      b.at(x, h(x, z) + 0.02, z, r() * 6.28); b.set(Surf.Paint, hex);
      const P = (a: number, q: number, y: number) => [Math.sin(a) * q, y, Math.cos(a) * q];
      for (let k = 0; k < 5; k++) {
        const a = k * 1.2566, c = [0, R * 0.26, 0], l = P(a - 0.628, R * 0.34, 0), m = P(a, R, 0), rr = P(a + 0.628, R * 0.34, 0), mid = P(a, R * 0.5, R * 0.17);
        b.tri(c, l, mid, 0.86); b.tri(l, m, mid, 0.86); b.tri(m, rr, mid, 1.06); b.tri(rr, c, mid, 1.06);
      }
    };
    const anemone = (x: number, z: number, R: number, k: number) => {
      const y = h(x, z);
      b.at(x, y, z, r() * 6.28);
      b.set(Surf.Paint, [0x7e2f4c, 0x2f6a62, 0x8a4a2a][k]);
      b.lathe(0, 0, [[R * 0.72, -0.1], [R * 0.5, R * 0.5], [R * 0.66, R * 0.95], [0, R * 0.8]], 9);
      b.set(Surf.Glow, [0xff9ac0, 0x8ff0dc, 0xffc890][k]); b.glow = 5 + [3, 1, 0][k];
      const n = low ? 9 : 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283, q = R * (0.45 + 0.2 * (i % 2)), u = [Math.sin(a), Math.cos(a)];
        const m = [u[0] * q * 1.6, R * (1.35 + r() * 0.2), u[1] * q * 1.6];
        b.bar([u[0] * q * 0.8, R * 0.88, u[1] * q * 0.8], m, R * 0.07, 3, R * 0.06); b.bar(m, [m[0] * 1.35, m[1] + R * (0.1 - r() * 0.25), m[2] * 1.35], R * 0.06, 3, R * 0.035);
      }
      glows.push({ x, y: y + R, z, size: R * 3.2, c: [[0.9, 0.3, 0.5], [0.25, 0.9, 0.75], [1.0, 0.55, 0.25]][k] as [number, number, number] });
    };
    /** Spiral whelk lying on its side */
    const whelk = (x: number, z: number, R: number, hex: number) => {
      b.at(x, h(x, z) + R * 0.4, z, r() * 6.28);
      const turns = 4.2, seg = low ? 22 : 40, ring = 6;
      const P = (i: number, j: number) => {
        const u = i / seg, a = u * turns * 6.283, k = Math.pow(1 - u, 1.35), c = R * 0.42 * k, tube = R * 0.44 * k + 0.004, q = (j / ring) * 6.283;
        const cx = c + tube * Math.cos(q), ax = -R * 0.55 + u * R * 1.9 + tube * Math.sin(q) * 0.9;
        return [ax, Math.sin(a) * cx, Math.cos(a) * cx];
      };
      for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) { b.set(Surf.Paint, i % 5 === 0 ? 0xb98a66 : hex); b.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), 0.9 + 0.12 * Math.cos(j)); }
    };
    /** Half a scallop, open like a dish */
    const scallop = (x: number, z: number, R: number, hex: number) => {
      b.at(x, h(x, z), z, r() * 6.28);
      const n = 14;
      const P = (i: number, k: number) => {
        const a = (i / n - 0.5) * 2.5, q = R * k * (1 + 0.035 * (i % 2)), rise = 0.12 + 0.55 * k * k + (i % 2 ? 0.05 : 0) * k;
        return [Math.sin(a) * q, R * rise, Math.cos(a) * q];
      };
      for (let i = 0; i < n; i++) for (const [k0, k1] of [[0.04, 0.45], [0.45, 0.8], [0.8, 1]]) { b.set(Surf.Paint, k1 === 1 ? 0xf3dccb : hex); b.quad(P(i, k0), P(i, k1), P(i + 1, k1), P(i + 1, k0), i % 2 ? 1.05 : 0.82); }
    };
    const scatter = (n: number, near: number, far: number, rad: number, f: (x: number, z: number) => void) => {
      for (let k = 0; k < n; k++) for (let q = 0; q < 6; q++) {
        const p = beside((k + r()) / n, near + (far - near) * Math.pow(r(), 1.6));
        if (!free(p.x, p.z, rad) || h(p.x, p.z) < -3.7) continue;
        f(p.x, p.z); break;
      }
    };
    const K = low ? 0.5 : 1;
    scatter(Math.round(60 * K), 3.6, 11, 0.1, (x, z) => star(x, z, 0.16 + r() * 0.26, [0xc9552b, 0xb8386a, 0xd9893a, 0x7a4a9c][Math.floor(r() * 4)]));
    scatter(Math.round(12 * K), 4.2, 8, 0.7, (x, z) => {
      const w = 1.1 + r() * 1.3;
      b.at(x, h(x, z), z, 0); b.set(Surf.Stone, 0x4a4c4c); b.rock(0, -0.3, 0, w, w * 0.75, w * 0.9);
      colliders.push({ kind: 'cylinder', x, z, r: w * 0.42, y0: h(x, z) - 1, y1: h(x, z) + w * 0.4 });
      for (let k = 0; k < 5; k++) { const a = r() * 6.28, q = w * (0.5 + r() * 0.25); if (free(x + Math.sin(a) * q, z + Math.cos(a) * q, 0.1)) anemone(x + Math.sin(a) * q, z + Math.cos(a) * q, 0.12 + r() * 0.13, k % 3); }
    });
    scatter(Math.round(10 * K), 3.9, 7, 0.6, (x, z) => whelk(x, z, 0.32 + r() * 0.42, [0xe6cfae, 0xd8b48e, 0xcfc4b4][Math.floor(r() * 3)]));
    scatter(Math.round(12 * K), 3.8, 8, 0.5, (x, z) => scallop(x, z, 0.3 + r() * 0.4, [0xd98a7a, 0xe0b487, 0xb98aa8][Math.floor(r() * 3)]));
    this.object.add(b.mesh(built, shadows));

    // ---- kelp: some of it still standing as if the water had not noticed it was gone
    const pos: number[] = [], nor: number[] = [], col: number[] = [], sway: number[] = [];
    const ribbon = (line: number[][], side: number[], w: (t: number) => number, c0: number[], c1: number[], s0: number, s1: number, ph: number) => {
      const n = line.length - 1;
      // one normal at each point of the line, so a strap bends smoothly; its edges roll away a little
      const N = line.map((_, i) => {
        const A = line[Math.max(0, i - 1)], B = line[Math.min(n, i + 1)], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const m = [side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]], l = Math.hypot(m[0], m[1], m[2]) || 1;
        return m.map((c) => c / l);
      });
      const flip = N.reduce((a, m) => a + m[1], 0) < 0 ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const t = i / n, v = (i + 1) / n, A = line[i], B = line[i + 1], wa = w(t), wb = w(v);
        const q = [[A, -wa, t, i], [A, wa, t, i], [B, wb, v, i + 1], [A, -wa, t, i], [B, wb, v, i + 1], [B, -wb, v, i + 1]] as [number[], number, number, number][];
        for (const [p, e, u, at] of q) {
          const roll = e < 0 ? -0.45 : 0.45, m = N[at];
          pos.push(p[0] + side[0] * e, p[1] + side[1] * e, p[2] + side[2] * e);
          nor.push(m[0] * flip + side[0] * roll, m[1] * flip + side[1] * roll, m[2] * flip + side[2] * roll);
          for (let k = 0; k < 3; k++) col.push(c0[k] + (c1[k] - c0[k]) * u);
          sway.push(s0 + (s1 - s0) * u, ph);
        }
      }
    };
    const DARK = [0.07, 0.062, 0.02], GOLD = [0.52, 0.34, 0.07], OLIVE = [0.21, 0.20, 0.05];
    // oarweed: a stout stalk and one broad hand at the top of it, split into long wet straps that hang to the sand
    const stand = (x: number, z: number, H: number) => {
      const g = h(x, z) - 0.1, a = r() * 6.28, bow = 0.16 + r() * 0.3, lx = Math.sin(a) * bow, lz = Math.cos(a) * bow, ph = x * 0.3 + z * 0.2, n = 7;
      const at = (t: number) => [x + lx * H * t * t, g + H * t * (1 - bow * 0.35 * t), z + lz * H * t * t];
      const line = Array.from({ length: n + 1 }, (_, i) => at(i / n)), stalk = (t: number) => 0.05 * (1.25 - t * 0.6);
      for (let k = 0; k < 3; k++) { const y = a + k * 1.047; ribbon(line, [Math.cos(y), 0, -Math.sin(y)], stalk, DARK, OLIVE, 0, 1, ph); }
      const top = at(1), straps = low ? 7 : 11, m = low ? 6 : 9;
      for (let k = 0; k < straps; k++) {
        const y = a + ((k + 0.5) / straps - 0.5) * 5.2 + (r() - 0.5) * 0.4, dx = Math.sin(y), dz = Math.cos(y), L = Math.min(H * (0.9 + r() * 0.35), H + 0.7), rise = 0.10 + r() * 0.16, reach = 0.26 + r() * 0.2, tw = (r() - 0.5) * 0.9;
        const leaf = Array.from({ length: m + 1 }, (_, i) => {
          const u = i / m, out = L * reach * (1 - Math.exp(-u * 3.4)), curl = 0.07 * Math.sin(u * 8 + k * 2.1) * u, px = top[0] + dx * out + dz * curl, pz = top[2] + dz * out - dx * curl;
          return [px, Math.max(h(px, pz) + 0.04, top[1] + L * (rise * Math.sin(Math.min(1, u * 3.2) * 1.9) - 0.95 * Math.max(0, u - 0.12))), pz];
        });
        const wide = 0.075 + r() * 0.05, tone = 1.0 + r() * 0.7;
        ribbon(leaf, [dz * Math.cos(tw), Math.sin(tw) * 0.5, -dx * Math.cos(tw)], (u) => wide * (0.35 + 0.75 * Math.sin(Math.min(1, u * 0.86 + 0.14) * Math.PI)) * (1 + 0.16 * Math.sin(u * 23 + k)), OLIVE.map((c) => c * tone), GOLD.map((c) => c * tone * 0.72), 1, 1.25, ph + k * 0.4);
      }
    };
    const lie = (x: number, z: number, L: number) => {
      const a0 = r() * 6.28, n = 9, line: number[][] = [];
      let a = a0, px = x, pz = z;
      for (let i = 0; i <= n; i++) { line.push([px, h(px, pz) + 0.05 + 0.05 * Math.sin(i * 2.1 + x), pz]); a += (r() - 0.5) * 0.9; px += (Math.sin(a) * L) / n; pz += (Math.cos(a) * L) / n; }
      if (line.some((p) => off(p[0], p[2]) < 1.6)) return;
      ribbon(line, [Math.cos(a0), 0, -Math.sin(a0)], (t) => 0.13 * Math.sin((t * 0.9 + 0.06) * Math.PI) + 0.02, DARK, r() < 0.4 ? GOLD : OLIVE, 0, 0, 0);
    };
    // two groves either side, thinning toward the light
    const groves = [{ t: 0.12, s: 1 }, { t: 0.22, s: -1 }, { t: 0.34, s: 1 }, { t: 0.40, s: -1 }, { t: 0.94, s: 1 }];
    for (const v of groves) {
      const o = on(v.t), n = low ? 9 : 24;
      for (let k = 0; k < n; k++) {
        const e = CLEAR + 0.9 + Math.pow(r(), 0.8) * 9, w = (r() - 0.5) * 17, x = o.x + o.sx * v.s * e + o.sz * w, z = o.z + o.sz * v.s * e - o.sx * w;
        if (free(x, z, 0.9) && h(x, z) < -0.9 && h(x, z) > -5) stand(x, z, 1.2 + r() * r() * 2.0);
      }
    }
    scatter(low ? 45 : 150, 2.6, 13, 0, (x, z) => lie(x, z, 1.6 + r() * 3));
    const kg = new THREE.BufferGeometry();
    kg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    kg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    kg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    kg.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 2));
    const km = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.46, envMapIntensity: 0.3 }); // wet
    km.customProgramCacheKey = () => 'kelp';
    km.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${ATM}\nattribute vec2 aSway;`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          float kt = aTime * 0.75 + aSway.y;
          transformed.xz += (vec2(sin(kt), cos(kt * 0.83)) * 0.34 + aWindDir * 0.25 * aWindPow) * aSway.x * 0.45;`);
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
          { vec3 tv = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
            outgoingLight += diffuseColor.rgb * vec3(1.5, 1.0, 0.35) * aSunCol * skSun * pow(max(dot(tv, aSunDir), 0.0), 3.0) * 1.3;
            outgoingLight *= vec3(1.12, 1.0, 0.66); } // brown all the way through: it holds little of the sky's blue
          #include <opaque_fragment>`);
    };
    this.mats.push(km);
    const kelp = new THREE.Mesh(kg, km);
    kelp.receiveShadow = shadows; kelp.castShadow = shadows; kelp.matrixAutoUpdate = false;
    this.object.add(kelp);

    // ---- soft lights: the lantern and the anemones
    const quad = new THREE.PlaneGeometry(2, 2), gg = new THREE.InstancedBufferGeometry();
    gg.setAttribute('position', quad.getAttribute('position')); gg.setIndex(quad.getIndex());
    gg.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap((q) => [q.x, q.y, q.z, q.size])), 4));
    gg.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap((q) => q.c)), 3));
    gg.instanceCount = glows.length;
    const gm = new THREE.ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `${ATM}\nattribute vec4 aPos; attribute vec3 aCol; varying vec2 vQ; varying vec3 vC;
        void main() {
          vQ = position.xy;
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          mv.xyz += normalize(-mv.xyz) * min(aPos.w * 0.4, length(mv.xyz) * 0.4);
          mv.xy += position.xy * aPos.w;
          vC = aCol * (0.25 + 0.6 * aNight) * (0.85 + 0.15 * sin(aTime * 1.7 + aPos.x * 3.0)) * (1.0 - skHaze(cameraPosition, aPos.xyz).w) * mix(0.18, 1.0, smoothstep(aPos.w * 0.8, aPos.w * 3.5, length(mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { float e = max(0.0, 1.0 - length(vQ)); gl_FragColor = vec4(vC * (0.16 * e * e + 0.7 * pow(e, 6.0)), 1.0); }',
    });
    this.mats.push(gm);
    const gl = new THREE.Mesh(gg, gm);
    gl.frustumCulled = false; gl.renderOrder = 31;
    this.object.add(gl);
    this.object.name = 'seabed';
    this.object.visible = false;
  }

  update(tide: number) { this.object.visible = tide < -0.4; }
  dispose() { this.mats.forEach((m) => m.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}

function toSegment(x: number, z: number, a: P3, b: P3) {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
}
