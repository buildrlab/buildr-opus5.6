/*
 * What people left on the hills. Old field banks run straight up the slope from the good land, others cross between them, and
 * each stops where the hill gets too steep or too wet to be worth a wall. And where the hill's own rock comes through the turf it
 * stands proud of it, with the broken pieces lying below.
 * Nothing here moves the ground. The banks are low enough to be stepped on to and over.
 */
import * as THREE from 'three';
import type { Collider } from '../core/types';
import { Builder, Surf } from './build';
import { ATM, LAND } from './glsl';
import { GRAIN } from './grain';
import { LANDTEX, TURF, type LandTextures } from './land';
import { Noise, mulberry, type Rand } from './noise';
import { parcel } from './thrift';

type XZ = { x: number; z: number };
export interface Hill {
  heightAt(x: number, z: number): number;
  /** 0 on the level, 0.1 at 26 degrees, 1 for a sheer face */
  slopeAt(x: number, z: number): number;
  /** Ground nothing else has a use for */
  free(x: number, z: number, r: number): boolean;
  /** Where to look: west, east, north, south, and the heights the fields lie between */
  box: [number, number, number, number]; from: number; to: number;
  /** Metres of bank to stop at, and how many places where rock comes through */
  metres: number; rocks: number;
  /** No bank goes up anything steeper, by slopeAt */
  steep: number;
}

const APART = 34, STRIDE = 3;

/** Which way is up from here, going by the lie of the hill and not by every hump on it; and how steep that is */
function lie(h: Hill, x: number, z: number, r = 16) {
  const gx = (h.heightAt(x + r, z) - h.heightAt(x - r, z)) / (2 * r), gz = (h.heightAt(x, z + r) - h.heightAt(x, z - r)) / (2 * r), l = Math.hypot(gx, gz);
  return { x: gx / (l || 1), z: gz / (l || 1), s: l };
}

export function plan(h: Hill, r: Rand): XZ[][] {
  const up: XZ[][] = [], all: XZ[][] = [], cells = new Map<string, XZ[]>(), key = (x: number, z: number) => `${Math.floor(x / APART)},${Math.floor(z / APART)}`;
  const put = (p: XZ) => { const k = key(p.x, p.z), c = cells.get(k); if (c) c.push(p); else cells.set(k, [p]); };
  const near = (x: number, z: number) => { let d = 1e9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const p of cells.get(key(x + a * APART, z + b * APART)) ?? []) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; };
  const good = (x: number, z: number, y = h.heightAt(x, z)) => x > h.box[0] && x < h.box[1] && z > h.box[2] && z < h.box[3] && y > h.from && y < h.to && h.slopeAt(x, z) < h.steep && h.free(x, z, 1.6);
  /** Follows the hill from a place, `turn` off the way that is up, until something stops it */
  const walk = (at: XZ, turn: number, most: number, stop: (x: number, z: number) => boolean) => {
    const line: XZ[] = []; let { x, z } = at, dx = 0, dz = 0;
    for (let d = 0; d < most; d += STRIDE) {
      const g = lie(h, x, z); if (g.s < 0.03 || g.s > 0.9) break;
      const wx = g.x * Math.cos(turn) - g.z * Math.sin(turn), wz = g.x * Math.sin(turn) + g.z * Math.cos(turn);
      if (!d) { dx = wx; dz = wz; } else { dx += (wx - dx) * 0.055; dz += (wz - dz) * 0.055; const l = Math.hypot(dx, dz); if (l < 0.5) break; dx /= l; dz /= l; } // whoever built it kept to a line
      x += dx * STRIDE; z += dz * STRIDE;
      if (!good(x, z)) break;
      line.push({ x, z }); if (stop(x, z)) break;
    }
    return line;
  };
  let total = 0;
  for (let k = 0; k < 9000 && total < h.metres * 0.6; k++) {
    const p = { x: h.box[0] + r() * (h.box[1] - h.box[0]), z: h.box[2] + r() * (h.box[3] - h.box[2]) }; if (!good(p.x, p.z) || near(p.x, p.z) < APART) continue;
    const g = lie(h, p.x, p.z); if (g.s < 0.06 || g.s > 0.55) continue;
    const tight = (x: number, z: number) => near(x, z) < APART * 0.62, line = [...walk(p, Math.PI, 120, tight).reverse(), p, ...walk(p, 0, 150, tight)];
    if (line.length * STRIDE < 36) continue;
    up.push(line); all.push(line); line.forEach(put); total += line.length * STRIDE;
  }
  // across, from one to the next: a bank that gets nowhere was never built
  for (const line of up) for (let k = 5 + Math.floor(r() * 5); k < line.length - 1 && total < h.metres; k += 11 + Math.floor(r() * 10)) for (const side of [1, -1]) {
    const own = new Set(line); let met: XZ | null = null;
    const way = walk(line[k], side * Math.PI / 2, 130, (x, z) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const p of cells.get(key(x + a * APART, z + b * APART)) ?? []) if (!own.has(p) && Math.hypot(p.x - x, p.z - z) < STRIDE) { met = p; return true; } return false; });
    if (!met || way.length < 6) continue;
    const whole = [line[k], ...way, met]; all.push(whole); whole.forEach(put); total += whole.length * STRIDE;
  }
  return all;
}

/** Places on a steep bit of hill where rock shows, away from anywhere a ball or a boot is meant to come down */
export function crags(h: Hill, r: Rand): { x: number; z: number; size: number }[] {
  const out: { x: number; z: number; size: number }[] = [];
  for (let k = 0; k < 9000 && out.length < h.rocks; k++) {
    const x = h.box[0] + r() * (h.box[1] - h.box[0]), z = h.box[2] + r() * (h.box[3] - h.box[2]), s = h.slopeAt(x, z); if (s < 0.065 || s > 0.19) continue;
    const y = h.heightAt(x, z); if (y < h.from || y > h.to + 40 || !h.free(x, z, 5)) continue;
    const g = lie(h, x, z, 6); if (y - (h.heightAt(x + g.x * 7, z + g.z * 7) + h.heightAt(x - g.x * 7, z - g.z * 7)) / 2 < 0.25 - r() * 0.5) continue; // it comes through on the brow, not in the hollow
    if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 24)) continue;
    out.push({ x, z, size: 0.65 + r() * r() * 0.95 });
  }
  return out;
}

export class Mearing {
  readonly object = new THREE.Group();
  readonly lines: XZ[][]; readonly crags: { x: number; z: number; size: number }[];
  private mat: THREE.Material;

  constructor(h: Hill, rng: (name: string) => Rand, tex: LandTextures, built: THREE.Material, colliders: Collider[], quality: string) {
    const low = quality === 'low', nA = new Noise(mulberry(5519));
    this.lines = plan(h, rng('banks')); this.crags = crags(h, rng('crags')); this.object.name = 'mearing';
    this.mat = bankMaterial(tex, low);
    // ---- the banks
    const pos: number[] = [], nor: number[] = [], tall: number[] = [], idx: number[] = [], every = low ? 2 : 1, across = low ? [-0.86, -0.28, 0.28, 0.86] : [-0.95, -0.52, -0.19, 0.19, 0.52, 0.95], rise = low ? [-0.16, 0.92, 0.92, -0.16] : [-0.16, 0.62, 1, 1, 0.62, -0.16], n = across.length;
    for (const line of this.lines) {
      const first = pos.length / 3, count = Math.floor(((line.length - 1) * STRIDE) / every);
      for (let k = 0; k <= count; k++) {
        const t = Math.min(line.length - 1.001, (k * every) / STRIDE), i = Math.floor(t), a = line[i], b = line[i + 1], f = t - i, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, x = a.x + dx * f, z = a.z + dz * f;
        const end = Math.min(1, k / 3, (count - k) / 3), fell = Math.min(1, Math.max(0, (nA.at(x * 0.09 + 7, z * 0.09) + 0.42) * 5)), high = (0.50 + 0.15 * nA.at(x * 0.21, z * 0.21 + 30)) * end * (0.18 + 0.82 * fell), sway = 0.30 * nA.at(x * 0.17 + 50, z * 0.17);
        for (let j = 0; j < n; j++) {
          const o = across[j] * (1 + 0.22 * nA.at(x * 0.6 + j * 9, z * 0.6)) + sway, px = x - (dz / l) * o, pz = z + (dx / l) * o, ry = rise[j] * (rise[j] > 0 ? high * (1 + 0.30 * nA.at(px * 1.1, pz * 1.1 + 12)) : 1);
          pos.push(px, h.heightAt(px, pz) + ry, pz); tall.push(Math.max(0, rise[j]) * Math.min(1, high / 0.45), k * every, o + Math.sign(across[j]) * (1 - rise[j]) * high * 0.8);
          // it leans out at the sides and lies as the hill does on top
          const g = 1.5, nx = h.heightAt(px - g, pz) - h.heightAt(px + g, pz), nz = h.heightAt(px, pz - g) - h.heightAt(px, pz + g), out = (across[j] < 0 ? -1 : 1) * Math.min(1, Math.abs(across[j]) * 1.5) * Math.min(1, high * 3) * 1.15 * g, q = [nx - (dz / l) * out, 2 * g, nz + (dx / l) * out], m = 1 / Math.hypot(q[0], q[1], q[2]);
          nor.push(q[0] * m, q[1] * m, q[2] * m);
          if (k && j) { const v = first + k * n + j; idx.push(v - n - 1, v - n, v - 1, v - n, v, v - 1); }
        }
      }
      // something to stand on along the top, in lengths
      for (let k = 0, n = 2; k < line.length - 1; k += n) {
        n = Math.abs(h.heightAt(line[k].x, line[k].z) - h.heightAt(line[Math.min(line.length - 1, k + 2)].x, line[Math.min(line.length - 1, k + 2)].z)) > 0.35 ? 1 : 2;
        const a = line[k], b = line[Math.min(line.length - 1, k + n)], l = Math.hypot(b.x - a.x, b.z - a.z), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2; if (l < 1) continue;
        // measured from the lowest ground beside it, so that it is never higher than a step from any side
        const ox = -((b.z - a.z) / l) * 0.85, oz = ((b.x - a.x) / l) * 0.85; let e = 1e9; for (const [px, pz] of [[a.x, a.z], [b.x, b.z], [x, z]]) for (const o of [-1, 0, 1]) e = Math.min(e, h.heightAt(px + ox * o, pz + oz * o));
        colliders.push({ kind: 'box', x, z, hx: 0.42, hz: l / 2, yaw: Math.atan2(b.x - a.x, b.z - a.z), y0: e - 1, y1: e + 0.48 } as Collider);
      }
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aTall', new THREE.Float32BufferAttribute(tall, 3)); g.setIndex(idx);
      const m = new THREE.Mesh(g, this.mat); m.name = 'banks'; m.castShadow = !low; m.receiveShadow = true; m.matrixAutoUpdate = false; this.object.add(parcel(m, low ? 256 : 128, 700));
    }
    // ---- the rock
    const r = rng('crags/shape'), b = new Builder(r, low);
    for (const c of this.crags) {
      const g = lie(h, c.x, c.z, 4), yaw = Math.atan2(g.x, g.z), many = 2 + Math.floor(r() * 3);
      const lay = (x: number, z: number, w: number, tallness: number, deep: number, solid: boolean) => {
        const y = h.heightAt(x, z); b.at(x, y, z, yaw + (r() - 0.5) * 0.7); b.set(Surf.Stone, [0x85827c, 0x77756f, 0x8f8b82][Math.floor(r() * 3)]);
        b.rock(0, -0.18 * w * tallness - 0.10 * w, 0, w, w * tallness, w * deep);
        if (solid) colliders.push({ kind: 'cylinder', x, z, r: w * Math.min(1, deep) * 0.44, y0: y - 1, y1: y + w * tallness * 0.52 });
      };
      for (let k = 0; k < many; k++) { const o = (k - (many - 1) / 2) * 1.7 * c.size + (r() - 0.5), d = (r() - 0.5) * 1.6; lay(c.x + g.z * o + g.x * d, c.z - g.x * o + g.z * d, (1.7 + r() * 1.5) * c.size, 0.34 + r() * 0.20, 0.55 + r() * 0.35, true); }
      for (let k = 0; k < (low ? 4 : 9); k++) { const o = (r() - 0.5) * 6 * c.size, d = 2.2 * c.size + r() * r() * 6; lay(c.x + g.z * o - g.x * d, c.z - g.x * o - g.z * d, 0.18 + r() * r() * 0.55, 0.7, 0.8, false); }
    }
    if (b.triangles) this.object.add(parcel(b.mesh(built, !low), low ? 512 : 256));
  }

  dispose() { this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); this.mat.dispose(); }
}

/** Sods over stones: the same grass as the ground it stands on, with grey showing along the top and where the side has slipped */
function bankMaterial(tex: LandTextures, low: boolean): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial(); m.customProgramCacheKey = () => `bank${low}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, tex);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aTall; varying float vTall, vAlong, vAcross; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTall = aTall.x; vAlong = aTall.y; vAcross = aTall.z; vWP = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${low ? '#define LOW\n' : ''}varying float vTall, vAlong, vAcross; varying vec3 vWP; vec2 lean;\n${ATM}\n${LAND}\n${LANDTEX}\n${GRAIN}\n${TURF}`)
      .replace('#include <color_fragment>', /* glsl */ `
        float eye = distance(vWP, cameraPosition), na = texture2D(tNoise, vWP.xz * 0.11).r, nb = texture2D(tNoise, vWP.xz * 0.47 + 0.3).r, nc = texture2D(tNoise, vWP.xz * 1.9).a;
        vec3 c = skTurf(vWP.xz, texture2D(tSplat, skTexM(vWP.xz)).g * 0.5, vWP.y) * (0.74 + 0.5 * nc);
        c = mix(c, vec3(0.100, 0.122, 0.044) * (0.7 + 0.6 * nc), 0.45 * smoothstep(0.44, 0.60, na)); // rank grass and rushes along the foot of it
        float bare = smoothstep(0.47, 0.57, nb * 0.45 + na * 0.55 + 0.16 * vTall - 0.07) * smoothstep(0.15, 0.55, vTall);
        vec3 st = vec3(0.212, 0.208, 0.190) * (0.55 + 0.9 * nc);
        lean = vec2(0.0); float close = smoothstep(46.0, 24.0, eye); vec2 ax = dFdx(vec2(vAlong, vAcross)), ay = dFdy(vec2(vAlong, vAcross));
        Bit t = skGrain(vec2(vAlong, vAcross), ax, ay, 1.0, 1.9, 0.0); c *= mix(vec3(1.0), t.c / vec3(0.084, 0.096, 0.033), 0.75 * close) * mix(1.0, t.o, close); lean = t.s * 0.5 * close;
        if (close > 0.0) {
          // the stones themselves, no two of a size, sunk in the sods
          vec2 q = vec2(vAlong, vAcross) * 2.9 + (vec2(nb, texture2D(tNoise, vWP.xz * 0.9).r) - 0.5) * 0.9, c0 = floor(q); float d1 = 9.0, d2 = 9.0, own = 0.0; vec2 to = vec2(0.0);
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec2 c1 = c0 + vec2(float(i), float(j)), h1 = fract(sin(vec2(dot(mod(c1, 289.0), vec2(127.1, 311.7)), dot(mod(c1, 289.0), vec2(269.5, 183.3)))) * 4375.85), v = c1 + 0.15 + 0.7 * h1 - q; float d = length(v * vec2(0.82, 1.1)) * (0.82 + 0.45 * h1.y);
            if (d < d1) { d2 = d1; d1 = d; own = fract(h1.x * 7.3 + h1.y * 3.1); to = v; } else d2 = min(d2, d);
          }
          float body = smoothstep(0.04, 0.20, d2 - d1 + (nc - 0.5) * 0.10), sunk = step(0.40, own) * smoothstep(0.30, 0.44, nb * 0.5 + na * 0.3 + 0.3 * vTall);
          Bit g = skGrain(vec2(vAlong, vAcross) + own * 9.0, ax, ay, 2.0, 1.7, 0.0);
          vec3 s1 = vec3(0.255, 0.250, 0.234) * (0.66 + 0.62 * own) * mix(vec3(1.0), g.c / vec3(0.189, 0.186, 0.176), 0.8) * mix(0.55, 1.0, g.o);
          lean = mix(lean, -to * vec2(1.0, 1.2) * 0.8 - g.s * 0.5, body * sunk * close);
          st = mix(st, s1, close); bare = mix(bare, body * sunk * smoothstep(0.05, 0.40, vTall), close);
          c *= 1.0 - 0.38 * close * sunk * (1.0 - body) * smoothstep(0.1, 0.5, vTall); // dark where one meets the next
        }
        st = mix(st, vec3(0.090, 0.105, 0.040), 0.45 * smoothstep(0.46, 0.60, texture2D(tNoise, vWP.xz * 0.83).r));
        c = mix(c, st, bare * 0.85) * mix(0.80, 1.06, smoothstep(0.0, 0.7, vTall));
        if (aSnow > 0.01) { // frosted and drifted over as the field beside it is, and thickest along the top
          float hi = smoothstep(5.0, 62.0, vWP.y + (na - 0.5) * 26.0), above = smoothstep(5.0, 13.0, vWP.y), fine = nc * 0.6 + nb * 0.4;
          c = mix(c, vec3(0.90, 0.99, 1.02) * dot(c, vec3(0.30, 0.58, 0.12)) + vec3(0.030, 0.036, 0.044), min(0.72, aSnow * (0.52 + 0.5 * hi)) * above);
          float up = smoothstep(0.25, 0.95, vTall + (fine - 0.5) * 0.5), lie = smoothstep(0.62 - 0.30 * aSnow * (0.4 + 0.6 * hi), 0.86 - 0.24 * aSnow, na * 0.30 + fine * 0.44 + 0.24 * up + 0.06) * above;
          c = mix(c, vec3(0.76, 0.81, 0.88) * (0.90 + 0.20 * fine), 0.86 * max(lie, aDeep * smoothstep(0.10, 0.45, up)));
        }
        diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
        { vec3 e1 = dFdx(-vViewPosition), e2 = dFdy(-vViewPosition); vec2 a1 = vec2(dFdx(vAlong), dFdy(vAlong)), a2 = vec2(dFdx(vAcross), dFdy(vAcross)); float det = a1.x * a2.y - a1.y * a2.x;
          if (abs(det) > 1e-9) normal = normalize(normal + ((e1 * a2.y - e2 * a2.x) * lean.x + (e2 * a1.x - e1 * a1.y) * lean.y) / det); }`);
  };
  return m;
}

/** Tells how near a place is to anything that stands or runs there already. Loose boulders don't count: whoever built a bank built it up to them. */
export function spare(lines: readonly (readonly XZ[])[], away: number, colliders: readonly Collider[], keep: readonly { x: number; z: number; r: number }[]) {
  const S = 16, cells = new Map<number, { x: number; z: number; r: number }[]>(), key = (i: number, j: number) => (i + 512) * 1024 + j + 512;
  const put = (x: number, z: number, r: number) => {
    const q = { x, z, r }, m = r + 6;
    for (let i = Math.floor((x - m) / S); i <= Math.floor((x + m) / S); i++) for (let j = Math.floor((z - m) / S); j <= Math.floor((z + m) / S); j++) { const k = key(i, j), c = cells.get(k); if (c) c.push(q); else cells.set(k, [q]); }
  };
  for (const l of lines) for (let k = 0; k < l.length; k++) put(l[k].x, l[k].z, away);
  for (const c of colliders) {
    if (c.kind === 'cylinder') { if (c.r > 2.2) put(c.x, c.z, c.r); continue; }
    // a long wall is a row of rounds and not one great one
    const long = Math.max(c.hx, c.hz), thin = Math.min(c.hx, c.hz), [ux, uz] = c.hx > c.hz ? [Math.cos(c.yaw), -Math.sin(c.yaw)] : [Math.sin(c.yaw), Math.cos(c.yaw)], n = Math.ceil(long / Math.max(1, thin));
    for (let k = -n; k <= n; k++) put(c.x + (ux * long * k) / n, c.z + (uz * long * k) / n, Math.max(1, thin) * 1.2);
  }
  for (const q of keep) put(q.x, q.z, q.r);
  return (x: number, z: number, r: number) => { for (const q of cells.get(key(Math.floor(x / S), Math.floor(z / S))) ?? []) if (Math.hypot(q.x - x, q.z - z) < q.r + r) return false; return true; };
}
