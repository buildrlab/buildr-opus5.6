import * as THREE from 'three';
import type { Collider, Ctx } from '../../core/types';
import { Surf } from '../build';
import { ATM } from '../glsl';
import { clamp } from '../noise';
import type { Tools } from '../wilds';
import type { MainlandMap } from './map';

/** Metres along the climb, and at each point which way is up it and how steeply it goes. Right is (-dz, dx). */
interface Step { x: number; z: number; dx: number; dz: number; rise: number; s: number }
export function paces(m: MainlandMap, every = 0.8): Step[] {
  const c = m.climb, out: Step[] = [], h = m.heightAt; let s = 0, due = 0;
  for (let k = 0; k < c.length - 1; k++) {
    const a = c[k], b = c[k + 1], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 1e-3) continue;
    const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
    for (; due < s + l; due += every) { const x = a.x + dx * (due - s), z = a.z + dz * (due - s); out.push({ x, z, dx, dz, rise: (h(x + dx * 1.2, z + dz * 1.2) - h(x - dx * 1.2, z - dz * 1.2)) / 2.4, s: due }); }
    s += l;
  }
  return out;
}
/** Which side of the path the sea is on: 1 right, -1 left */
const seaward = (m: MainlandMap, p: Step) => m.inland(p.x - p.dz * 12, p.z + p.dx * 12) < m.inland(p.x + p.dz * 12, p.z - p.dx * 12) ? 1 : -1;

/** What marks the way up Slieve League: steps of rock where it is steep, flags trodden into the peat, boulders, and what is left of a fence on the side of the drop. */
export function trail(ctx: Ctx, m: MainlandMap, colliders: Collider[], t: Tools) {
  const h = m.heightAt, low = ctx.quality === 'low', way = paces(m), end = way[way.length - 1].s, own = (n: string) => ctx.rng(`mainland/trail/${n}`);
  const GREY = [0x7c776d, 0x898073, 0x6d6a64, 0x8d8371], q = own('stones');
  let last = -9;
  const treads = own('treads'), lying = own('lying'), spend = (w: { r: () => number }) => { for (let k = low ? 24 : 32; k--; ) w.r(); }; // (as much of the builder's own chance as a cut stone takes, so that what comes after stays as it was)
  /** How far the ground falls below its middle under the corners of a stone */
  const under = (x: number, z: number, wide: number, deep: number, turn: number) => {
    const c = Math.cos(turn), s = Math.sin(turn), y = h(x, z); let low1 = y;
    for (const [i, j] of [[-1, -1], [0, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]]) { const a = i * (wide / 2 + 0.05), b = j * (deep / 2 + 0.05); low1 = Math.min(low1, h(x + a * c + b * s, z - a * s + b * c)); }
    return y - low1;
  };
  for (const p of way) {
    const near = p.s > end - 420, a = q(), b = q(), c = q(), e = q();
    if (!near && a > 0.4) continue;
    const yaw = Math.atan2(p.dx, p.dz), w = t.near(p.x, p.z);
    w.at(0, 0, 0, 0); w.set(Surf.Stone, GREY[(b * 4) | 0]); w.trodden = true;
    if (p.rise > 0.20 && p.s - last > (0.40 + 0.30 * b) / Math.max(p.rise, 0.3)) {
      last = p.s; if (a > 0.80) continue; // one has gone down the hill

      // a tread, sunk to its lip in the slope above it and standing proud of the slope below
      const steep = clamp((p.rise - 0.2) * 1.6, 0, 1), off = m.wander(p.s) + (c - 0.5) * 0.44, x = p.x - p.dz * off, z = p.z + p.dx * off, wide = 0.50 + 0.80 * e * (0.4 + 0.6 * c), deep = (0.42 + 0.24 * a) * (1 - 0.3 * steep);
      const turn = yaw - Math.atan(m.wander(p.s + 0.5) - m.wander(p.s - 0.5)) * 0.7 + (b - 0.5) * 0.7, drop = under(x, z, wide, deep, turn), show = low ? 0.10 : 0.05 + 0.05 * b;
      if (drop > 0.5) continue; // too far out on the side of the bank to be a step
      if (low) { spend(w); w.loose(x, h(x, z) - drop - 0.16, z, wide * 1.12, drop + 0.16 + show, deep * 1.2, { turn, tilt: -Math.min(0.20, p.rise * 0.3), roll: (a - 0.4) * 0.14, small: true, r: treads }); } // here a cut stone is six bare faces, and a flight of them a row of crates
      else w.box(x, h(x, z) - drop - 0.14, z, wide, drop + 0.14 + show, deep, { turn, tilt: -Math.min(0.20, p.rise * 0.3), roll: (a - 0.4) * 0.14, jit: 0.20 / (1 + drop * 1.4), taper: 1, worn: true });
      if (e < 0.45 && !low) { const s = c < 0.5 ? -1 : 1, ox = x - p.dz * s * (wide * 0.5 + 0.14) - p.dx * 0.1, oz = z + p.dx * s * (wide * 0.5 + 0.14) - p.dz * 0.1, t2 = yaw + a * 3, d2 = under(ox, oz, 0.32, 0.28, t2); spend(w); w.loose(ox, h(ox, oz) - d2 - 0.12, oz, 0.34, d2 + 0.20, 0.30, { turn: t2, small: true, r: lying }); }
    } else if (p.rise <= 0.20 && a < 0.34) {
      const off = m.wander(p.s) + (c - 0.5) * 0.7, x = p.x - p.dz * off, z = p.z + p.dx * off, r = 0.4 + 0.45 * e, turn = yaw + b * 3, c1 = Math.cos(turn), s1 = Math.sin(turn);
      const gx = (h(x + 0.4, z) - h(x - 0.4, z)) / 0.8, gz = (h(x, z + 0.4) - h(x, z - 0.4)) / 0.8; // laid to the fall of the ground, not to the level
      spend(w); w.loose(x, h(x, z) - 0.19, z, r * 1.32, 0.235, r * 1.06, { turn, tilt: -Math.atan(gx * s1 + gz * c1), roll: Math.atan(gx * c1 - gz * s1), small: true, r: lying });
    }
    w.trodden = false;
  }
  // the fence: driven in by somebody who has long since given up on it
  const f = own('fence'), slack = own('wire'); let prev: number[][] | null = null;
  for (let k = 4; k < way.length - 14; k += 7) {
    const p = way[k], a = f(), b = f(), c = f(), e = f(), side = seaward(m, p), off = side * (2.7 + 0.5 * a), x = p.x - p.dz * off, z = p.z + p.dx * off;
    const gap = Math.sin(p.s * 0.031 + 1.3) < -0.62, y = h(x, z);
    if (p.s < end - 430 || gap || b < 0.16 || Math.abs(y - h(p.x, p.z)) > 2.4) { prev = null; continue; }
    const w = t.near(x, z), tall = b < 0.27 ? 0.45 : 1.02 + 0.16 * c, lean = (e - 0.5) * 0.34, over = side * 0.10 + (c - 0.5) * 0.24;
    w.at(0, 0, 0, 0); w.set(Surf.Wood, [0x8b857a, 0x7a746a, 0x958e80][(c * 3) | 0]);
    const at = (up: number) => [x + p.dx * lean * up - p.dz * over * up, y + up, z + p.dz * lean * up + p.dx * over * up];
    w.bar(at(-0.25), at(tall), 0.055, 6, 0.047);
    colliders.push({ kind: 'cylinder', x, z, r: 0.10, y0: y - 0.5, y1: y + tall });
    const pins = tall > 0.9 ? [at(tall - 0.10), at(tall - 0.48)] : null;
    if (pins && prev && Math.hypot(prev[0][0] - x, prev[0][2] - z) < 8) {
      w.set(Surf.Metal, 0x5a463a);
      for (let j = 0; j < (low ? 1 : 2); j++) { // slack, and the lower one long down in places
        const A = prev[j], B = pins[j], sag = 0.10 + 0.30 * slack() * (j + 1), n = low ? 2 : 4; let u = A;
        for (let i = 1; i <= n; i++) { const g = i / n, v = [A[0] + (B[0] - A[0]) * g, A[1] + (B[1] - A[1]) * g - sag * 4 * g * (1 - g), A[2] + (B[2] - A[2]) * g]; v[1] = Math.max(v[1], h(v[0], v[2]) + 0.02); w.bar(u, v, low ? 0.010 : 0.006, 3); u = v; }
      }
    }
    prev = pins;
  }
  // boulders on the upper side and beyond the fence, and the long grass that grows up round them
  const g = own('rocks');
  for (let got = 0, tries = 0; got < 46 && tries < 900; tries++) {
    const p = way[Math.floor(Math.pow(g(), 0.7) * way.length)], a = g(), b = g(), size = 0.45 + 1.3 * g() * g(), side = seaward(m, p) * (a < 0.36 ? 1 : -1), off = side * ((a < 0.36 ? 4.2 : 2.6) + size * 0.7 + 7 * b * b), x = p.x - p.dz * off, z = p.z + p.dx * off;
    if (way.some((v) => Math.hypot(v.x - x, v.z - z) < 2.0 + size * 0.7) || m.slopeAt(x, z) > 0.30 || !t.free(x, z, size * 0.7)) continue;
    t.boulder(x, z, size); got++;
    for (let i = 0; i < 4; i++) { const w = g() * 6.283, r = size * (0.62 + 0.3 * g()), tall = 0.42 + 0.2 * g(); if (!low) t.marram(x + Math.cos(w) * r, z + Math.sin(w) * r, tall); }
  }
  if (!low) for (let got = 0, tries = 0; got < t.n(230) && tries < 3000; tries++) { // rank tussocks where the sheep's teeth stop
    const p = way[Math.floor(g() * way.length)], a = g(), off = (g() < 0.5 ? 1 : -1) * (2.0 + 9 * a * a), x = p.x - p.dz * off, z = p.z + p.dx * off;
    if (p.s < end - 420 || m.slopeAt(x, z) > 0.32 || m.pathAt(x, z) > 0.35 || Math.sin(x * 0.23) * Math.sin(z * 0.19 + 1) + g() * 0.8 < 0.4) continue;
    t.marram(x, z, 0.36 + 0.3 * g()); got++;
  }
}

/** Bog cotton in the wet places by the path: each a stem and a tuft of white that the wind pulls out to one side. */
export class Cotton {
  readonly mesh: THREE.InstancedMesh;
  private at = new THREE.Vector3();
  constructor(ctx: Ctx, m: MainlandMap) {
    const r = ctx.rng('mainland/cotton'), low = ctx.quality === 'low', way = paces(m, 1.6), end = way[way.length - 1].s, max = low ? 520 : ctx.quality === 'medium' ? 1300 : 2400;
    const pos: number[] = [], nor: number[] = [], tuft: number[] = [], put = (p: number[], n: number[], w: number) => { pos.push(...p); nor.push(...n); tuft.push(w); };
    for (const a of low ? [0.4] : [0.4, 1.97]) { const c = Math.cos(a) * 0.0035, s = Math.sin(a) * 0.0035; for (const p of [[-c, 0, -s], [c, 0, s], [0, 1, 0]]) put(p, [0, 1, 0], 0); }
    // a drop of down, fuller below, hanging from the top of the stem
    const N = low ? 4 : 6, ring = (y: number, w: number) => Array.from({ length: N }, (_, k) => { const a = (k / N) * 6.283; return [Math.cos(a) * w, y, Math.sin(a) * w]; }), R = [ring(1.03, 0.005), ring(0.965, 0.014), ring(0.88, 0.011)], tip = [0, 0.85, 0];
    const n = (p: number[]) => { const l = Math.hypot(p[0], 0.02, p[2]); return [p[0] / l, 0.6, p[2] / l]; };
    for (let j = 0; j < 2; j++) for (let k = 0; k < N; k++) { const a = R[j][k], b = R[j][(k + 1) % N], c = R[j + 1][(k + 1) % N], d = R[j + 1][k]; for (const p of [a, b, c, a, c, d]) put(p, n(p), 1); }
    for (let k = 0; k < N; k++) { put(R[2][k], n(R[2][k]), 1); put(R[2][(k + 1) % N], n(R[2][(k + 1) % N]), 1); put(tip, [0, 0, 1], 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aTuft', new THREE.Float32BufferAttribute(tuft, 1));
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.customProgramCacheKey = () => 'cotton';
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uAtm: s.uniforms.uAtm });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aTuft; varying float vTuft;\n${ATM}`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vTuft = aTuft; vec3 transformed = position; vec2 cAt = instanceMatrix[3].xz; float cTall = length(instanceMatrix[1].xyz);
          { float roll = sin(dot(cAt, aWindDir) * 0.16 - aGustOff * 0.9) * 0.5 + 0.5, q = 0.05 + min(aWindPow, 1.4) * (0.10 + 0.16 * roll) + 0.03 * sin(aTime * 5.0 + cAt.x * 3.0);
            float up = min(position.y, 1.0); vec2 to = (transpose(mat3(instanceMatrix)) * vec3(aWindDir.x, 0.0, aWindDir.y)).xz / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
            transformed.xz += to * q * up * up * cTall * 1.6 + to * aTuft * (1.02 - position.y) * 0.11 * min(aWindPow + 0.3, 1.4); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTuft;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(0.200, 0.215, 0.080), vec3(0.80, 0.79, 0.74), step(0.5, vTuft));');
    };
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(); let k = 0;
    for (let tries = 0; k < max && tries < 900; tries++) {
      // in flat wet hollows and along the foot of banks, twenty or thirty together
      const p = way[Math.floor(r() * way.length)], off = (r() < 0.5 ? 1 : -1) * (1.9 + 7 * r() * r()), x = p.x - p.dz * off, z = p.z + p.dx * off, many = 12 + r() * 40, wide = 0.6 + 1.5 * r();
      if (p.s < end - 400 || m.slopeAt(x, z) > 0.17) continue;
      for (let i = 0; i < many && k < max; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * wide, cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d, tall = 0.20 + 0.17 * r(), fat = low ? 1.5 : 1.1; if (m.pathAt(cx, cz) > 0.5) continue;
        this.mesh.setMatrixAt(k++, M.compose(P.set(cx, m.heightAt(cx, cz) - 0.02, cz), Q.setFromAxisAngle(Y, r() * 6.283), S.set(fat, tall, fat)));
      }
    }
    this.mesh.count = k; this.mesh.frustumCulled = false; this.mesh.receiveShadow = !low; this.mesh.name = 'bog cotton';
    const mid = way[Math.floor(way.length - 130)]; this.at.set(mid.x, m.heightAt(mid.x, mid.z), mid.z);
  }
  update(eye: THREE.Vector3) { this.mesh.visible = clamp(eye.distanceTo(this.at), 0, 1e4) < 330; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
