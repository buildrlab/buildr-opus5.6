import * as THREE from 'three';
import type { Collider, Ctx, GameState } from '../core/types';
import { shared, tomb as light } from './atmosphere';
import { Builder, Surf } from './build';
import { ATM, LAND } from './glsl';
import { TOMB, type Island } from './island';
import { clamp, lerp, smooth } from './noise';

/** The slot over the door that lets the sun in: half its width, its sill and its head, from the ground at the door */
export const SLOT = { half: 0.46, low: 2.3, high: 3.0 };
const CEILING = 3.12, SPIRAL = 1.62, TOP = 7.0;
const QUARTZ = 0xf6f5f2, GRANITE = 0x9d9a94, DARK = 0x6d6b67;

const edgeAt = (a: number) => TOMB.radius - 1.2 * (1 - smooth(0.1, 0.42, Math.abs(a)));
const rimAt = (a: number) => 1.35 + 2.15 * (1 - smooth(0.75, 1.4, Math.abs(a)));

/**
 * A passage tomb five thousand years old. For a few minutes after sunrise the light comes in through a slot over
 * the door, runs the length of the passage and finds three spirals cut in the stone at the far end.
 */
export class Tomb {
  readonly object = new THREE.Group();
  /** 0 to 1: how fully the sun lies on the spirals. The game reads this. */
  sunlit = 0;
  private carve = { value: 0 };
  private shaft?: THREE.Mesh;
  private trash: { dispose(): void }[] = [];

  constructor(ctx: Ctx, private island: Island, built: THREE.Material, colliders: Collider[]) {
    this.object.name = 'tomb';
    const t = island.tomb;
    light.at.set(0, 0, 0); light.here = false;
    if (!t) return;
    light.here = true; light.at.set(t.x, t.y, t.z); light.s = t.s; light.c = t.c;
    const r = ctx.rng('world/tomb'), low = ctx.quality === 'low', yaw = Math.atan2(t.s, t.c), b = new Builder(r, low).at(t.x, t.y, t.z, yaw), size = low ? 1.35 : 1;
    const ground = (x: number, z: number) => { const [wx, wz] = b.world(x, z); return island.heightAt(wx, wz) - t.y; };
    // round about the middle of the mound: angle 0 is the door, distance 0 to 1 is middle to rim
    const P = (a: number, e: number): [number, number] => [Math.sin(a) * edgeAt(a) * e, TOMB.mound - Math.cos(a) * edgeAt(a) * e];
    const dome = (a: number, e: number) => lerp(rimAt(a), TOP, 1 - e * e) + 0.07 * Math.sin(a * 5 + e * 9) * e * (1 - e) * 4;

    // ---- the grassy hill
    {
      const S = low ? 36 : 64, K = low ? 7 : 12;
      const V = (k: number, i: number) => { const a = (i / S) * Math.PI * 2 - Math.PI, e = 1 - k / K, [x, z] = P(a, e); return [x, dome(a, e), z]; };
      const N = (k: number, i: number) => {
        const p = V(Math.max(0, k - 1), i), q = V(Math.min(K, k + 1), i), u = V(k, i - 1), v = V(k, i + 1);
        if (k > K - 1) return [0, 1, 0];
        const A = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], B = [v[0] - u[0], v[1] - u[1], v[2] - u[2]];
        const n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]], l = (n[1] < 0 ? -1 : 1) / (Math.hypot(n[0], n[1], n[2]) || 1);
        return n.map((w) => w * l);
      };
      b.set(Surf.Turf, 0xffffff);
      for (let i = 0; i < S; i++) {
        for (let k = 0; k < K; k++) {
          const p = V(k, i), q = V(k, i + 1), u = V(k + 1, i + 1), v = V(k + 1, i), np = N(k, i), nq = N(k, i + 1), nu = N(k + 1, i + 1), nv = N(k + 1, i);
          b.tri(p, u, q, 1, np, nu, nq);
          if (k < K - 1) b.tri(p, v, u, 1, np, nv, nu);
        }
        // the cut edge behind the kerb
        if (Math.abs(((i + 0.5) / S) * Math.PI * 2 - Math.PI) < 0.2) continue;
        const p = V(0, i), q = V(0, i + 1), out = N(0, i);
        b.tri([p[0], -0.7, p[2]], [q[0], q[1], q[2]], [q[0], -0.7, q[2]], 0.7, out, out, out); b.tri([p[0], -0.7, p[2]], p, q, 0.7, out, out, out);
      }
    }
    // ---- a bright front of quartz, with rounded granite here and there in it
    for (const s of [-1, 1]) {
      const pts: [number, number][] = [], from = 0.1, to = 1.42, n = 16;
      for (let k = 0; k <= n; k++) pts.push(P(s * lerp(from, to, k / n), 1.004));
      b.set(Surf.Stone, QUARTZ); b.basalt = true;
      b.wall(pts, 3.62, 0.5, { size: 0.52 * size, ground: () => 0, top: (q) => (rimAt(lerp(from, to, q)) + 0.1) / 3.62 });
      b.set(Surf.Stone, 0x77756f);
      for (let k = 0; k < 16; k++) { const a = s * lerp(0.17, 1.2, r()), y = lerp(1.1, rimAt(a) - 0.35, r()), [x, z] = P(a, 1.018); b.rock(x, y, z, 0.42, 0.34, 0.3); }
      b.basalt = false;
    }
    // ---- the kerb, great stones laid end to end
    {
      const n = 42;
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * Math.PI * 2 - Math.PI;
        if (Math.abs(a) < 0.15) continue;
        const [x, z] = P(a, 1 + 0.42 / TOMB.radius), h = 0.95 + r() * 0.35;
        b.set(Surf.Stone, r() < 0.5 ? GRANITE : 0x8a8781);
        b.box(x, ground(x, z) - 0.4, z, 2.12, h + 0.4, 0.62, { round: true, worn: true, jit: 0.07, taper: 0.93, turn: -a, tilt: (r() - 0.5) * 0.1, shade: 0.85 + r() * 0.25 });
        const [wx, wz] = b.world(x, z);
        colliders.push({ kind: 'box', x: wx, z: wz, hx: 1.05, hz: 0.33, yaw: yaw - a, y0: t.y - 1.5, y1: t.y + ground(x, z) + h - 0.05 });
      }
    }
    // ---- the doorway and the slot above it
    b.set(Surf.Stone, GRANITE);
    for (const s of [-1, 1]) {
      b.box(s * 1.02, -0.4, -0.05, 0.5, 2.44, 0.8, { round: true, worn: true, jit: 0.05, shade: 0.95 });
      b.box(s * (SLOT.half + 0.36), SLOT.low - 0.02, 0.1, 0.68, SLOT.high - SLOT.low + 0.04, 0.7, { round: true, jit: 0.03, shade: 0.9 });
      b.box(s * 1.42, 0, 0.12, 0.6, 3.3, 0.6, { round: true, jit: 0.06, shade: 0.72 });
    }
    b.box(0, 1.98, -0.08, 2.7, 0.33, 0.95, { round: true, jit: 0.03 });
    b.box(0, SLOT.high, -0.02, 2.5, 0.32, 1.0, { round: true, worn: true, jit: 0.03, shade: 1.08 });
    b.set(Surf.Stone, QUARTZ); b.box(0, SLOT.high + 0.3, 0.3, 3.4, 0.42, 0.8, { round: true, worn: true, jit: 0.05 });
    // the door stone, rolled aside
    b.set(Surf.Stone, 0x908d86); b.box(-2.35, ground(-2.35, -0.95) - 0.3, -0.95, 1.5, 2.1, 0.42, { round: true, worn: true, jit: 0.06, turn: 0.3, tilt: 0.1 });
    { const [x, z] = b.world(-2.35, -0.95); colliders.push({ kind: 'box', x, z, hx: 0.75, hz: 0.25, yaw: yaw + 0.3, y0: t.y - 1, y1: t.y + 1.75 }); }

    // ---- the passage: uprights leaning a little together, roofed with slabs
    const floor = (u: number) => TOMB.rise * smooth(1, 11, u);
    const dark = (pts: number[][]) => { b.set(Surf.Stone, 0x3a3835); b.quad(pts[0], pts[1], pts[2], pts[3], 0.6); };
    for (const s of [-1, 1]) for (let u = 0.75; u < TOMB.chamber; u += 0.92) {
      const lean = (r() - 0.5) * 0.05;
      b.set(Surf.Stone, r() < 0.3 ? DARK : 0x85827b);
      b.box(s * (TOMB.half + 0.2 + r() * 0.05), floor(u) - 0.35, u, 0.4, CEILING - floor(u) + 0.36 - r() * 0.12, 0.96, { round: true, jit: 0.055, roll: s * 0.02 + lean, turn: (r() - 0.5) * 0.09, shade: 0.8 + r() * 0.35 });
    }
    for (const s of [-1, 1]) dark([[s * 1.12, -0.5, 0.3], [s * 1.12, -0.5, 11.2], [s * 1.12, CEILING + 0.3, 11.2], [s * 1.12, CEILING + 0.3, 0.3]]);
    for (let u = 0.95; u < TOMB.chamber + 0.2; u += 1.02) { b.set(Surf.Stone, 0x7e7b75); b.box(0, CEILING + r() * 0.05, u, 2.5, 0.34, 1.05, { round: true, jit: 0.035, roll: (r() - 0.5) * 0.02, shade: 0.8 + r() * 0.3 }); }

    // flags underfoot
    const f1 = TOMB.rise;
    {
      const flag = (x: number, z: number, w: number, d: number) => { b.set(Surf.Stone, r() < 0.3 ? 0x7b776f : 0x8b877e); b.box(x, floor(z) - 0.16, z, w, 0.2, d, { round: true, jit: 0.03, tilt: z < TOMB.chamber ? -0.11 * smooth(0.5, 3, z) * (1 - smooth(9, 11, z)) : 0, shade: 0.8 + r() * 0.3 }); };
      b.set(Surf.Lime, 0x2a2825); // packed earth in the joints
      for (let u = -0.6; u < 11.4; u += 1) b.quad([-1.1, floor(u) + 0.012, u], [-1.1, floor(u + 1) + 0.012, u + 1], [1.1, floor(u + 1) + 0.012, u + 1], [1.1, floor(u) + 0.012, u]);
      b.quad([-3, f1 + 0.012, 10.9], [-3, f1 + 0.012, 15.7], [3, f1 + 0.012, 15.7], [3, f1 + 0.012, 10.9]);
      for (let u = -0.6; u < TOMB.chamber - 0.4; u += 0.82) { const k = (r() - 0.5) * 0.5; flag((-0.95 + k) / 2, u, 0.95 + k, 0.8); flag((0.95 + k) / 2, u, 0.95 - k, 0.8); }
      for (let i = -3; i <= 3; i++) for (let j = 0; j < 6; j++) if (Math.abs(i) < 2 || (j > 0 && j < 4)) flag(i * 0.9 + (j % 2) * 0.2 - 0.1, 11.1 + j * 0.88, 0.88, 0.86);
    }
    // ---- the chamber: a cross in plan, its roof stepping inward to one capstone
    const up = (x: number, z: number, w: number, turn: number, h = 2.35) => {
      b.set(Surf.Stone, r() < 0.3 ? 0x94918a : 0x807d77);
      b.box(x, f1 - 0.4, z, w, h + 0.4, 0.42, { round: true, jit: 0.05, turn, shade: 0.8 + r() * 0.35 });
    };
    for (const s of [-1, 1]) {
      up(s * 1.2, 11.0, 0.95, 0); up(s * 1.95, 11.38, 1.2, 0); up(s * 2.56, 12.05, 1.2, Math.PI / 2); up(s * 2.56, 13.2, 1.25, Math.PI / 2);
      up(s * 1.98, 13.98, 1.25, 0); up(s * 1.22, 14.5, 1.15, Math.PI / 2); up(s * 1.2, 15.3, 0.9, Math.PI / 2);
    }
    b.set(Surf.Stone, 0x8f8c84); b.box(0, f1 - 0.4, TOMB.back + 0.2, 2.3, 2.9, 0.4, { jit: 0.0, shade: 1 }); // the stone the sun finds
    const layers = low ? 6 : 9;
    for (let k = 0; k < layers; k++) {
      const q = k / (layers - 1), rad = lerp(2.85, 0.75, Math.pow(q, 1.15)), y = lerp(f1 + 2.3, 5.75, q), n = Math.max(7, Math.round(rad * 5.2));
      for (let i = 0; i < n; i++) {
        const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
        b.set(Surf.Stone, r() < 0.4 ? 0x8a8780 : 0x75726c);
        b.box(Math.sin(a) * (rad + 0.28), y, 12.75 + Math.cos(a) * (rad + 0.28), ((rad + 0.3) * 6.4) / n, 0.44, 0.75, { round: true, jit: 0.07, turn: a, tilt: 0.05, shade: 0.75 + r() * 0.35 });
      }
    }
    b.set(Surf.Stone, 0x8a8780); b.box(0, 5.95, 12.75, 2.2, 0.36, 2.1, { round: true, jit: 0.05 });
    b.set(Surf.Stone, 0x3a3835); b.lathe(0, 12.75, [[3.35, f1 + 1.9], [3.3, f1 + 2.6], [2.3, 5.2], [1.2, 6.2], [0, 6.35]], 14, { shade: () => 0.5 });
    // a shallow basin in the right-hand recess
    b.set(Surf.Stone, 0x9a968d); b.lathe(1.75, 12.7, [[0.5, f1 - 0.1], [0.66, f1 + 0.12], [0.68, f1 + 0.27], [0.6, f1 + 0.3], [0.42, f1 + 0.19], [0, f1 + 0.15]], 18);
    { const [x, z] = b.world(1.75, 12.7); colliders.push({ kind: 'cylinder', x, z, r: 0.62, y0: t.y, y1: t.y + f1 + 0.28 }); }

    // ---- solid: the hill in squares, open along the passage and in the arms of the cross
    const C = 1.52;
    for (let i = -10; i <= 10; i++) for (let j = 0; j < 20; j++) {
      const w = i * C, u = (j + 0.5) * C - 1.3, a = Math.atan2(w, TOMB.mound - u), e = Math.hypot(w, TOMB.mound - u) / edgeAt(a);
      if (e > 0.985) continue;
      const row = Math.abs(i), open = u < 0.6 ? row === 0 : row === 0 ? u < TOMB.back : row === 1 && u > 11.4 && u < 13.9;
      const [x, z] = b.world(w, u), y1 = t.y + dome(a, e);
      colliders.push({ kind: 'box', x, z, hx: C / 2, hz: C / 2, yaw, y0: open ? t.y + (u > 11 ? 5.4 : CEILING) : t.y - 1, y1 });
    }

    // three stones out before the door, and one long one lying across the way with spirals all over it
    b.set(Surf.Stone, GRANITE);
    for (const [x, z, h] of [[-6.8, -7.5, 2.3], [6.4, -8.4, 2.6], [10.6, -4.6, 1.9]]) {
      b.box(x, ground(x, z) - 0.5, z, 1.0, h + 0.5, 0.6, { round: true, worn: true, jit: 0.09, taper: 0.72, turn: r() * 3, tilt: (r() - 0.5) * 0.16 });
      const [wx, wz] = b.world(x, z); colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.5, y0: t.y - 1, y1: t.y + ground(x, z) + h });
    }
    const ex = 2.75, ez = -1.9, eg = ground(ex, ez), et = -0.42;
    b.set(Surf.Stone, 0x9c9890); b.box(ex, eg - 0.3, ez, 3.0, 1.45, 0.75, { turn: et, shade: 1 });
    { const [x, z] = b.world(ex, ez); colliders.push({ kind: 'box', x, z, hx: 1.5, hz: 0.38, yaw: yaw + et, y0: t.y - 1, y1: t.y + eg + 1.12 }); }
    this.object.add(b.mesh(built, !low));

    // ---- what was cut into the stones
    {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], kind: number[] = [], W = (x: number, y: number, z: number) => { const [wx, wz] = b.world(x, z); return [wx, t.y + y, wz]; };
      const plate = (x: number, y: number, z: number, w: number, h: number, turn: number, k: number) => {
        // seen from the side the stone's -z face looks toward
        const cx = Math.cos(turn), sx = Math.sin(turn), Q = [[1, -1], [-1, -1], [-1, 1], [1, 1]].map(([i, j]) => W(x + cx * i * w, y + j * h, z - sx * i * w));
        const n0 = W(x, y, z), n1 = W(x - sx, y, z - cx), n = [n1[0] - n0[0], 0, n1[2] - n0[2]];
        for (const q of [0, 1, 2, 0, 2, 3]) { pos.push(...Q[q]); nor.push(...n); uv.push([-w, w, w, -w][q], [-h, -h, h, h][q]); kind.push(k); }
      };
      plate(0, SPIRAL, TOMB.back - 0.012, 0.66, 0.62, 0, 0);
      plate(ex + Math.sin(-et) * 0.0 - Math.sin(et) * 0.385, eg + 0.5, ez - Math.cos(et) * 0.385, 1.42, 0.56, et, 1);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
      const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      m.onBeforeCompile = (s) => {
        s.uniforms.uCarve = this.carve;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind; varying float vKind; varying vec2 vCut;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vCut = uv;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
          varying float vKind; varying vec2 vCut; uniform float uCarve;\n${ATM}\n${LAND}
          // one coil, wound twice: how far across its groove, and how far out from its middle
          vec2 coil(vec2 p, float turn, float hand, float R) {
            float a = atan(p.y, p.x * hand) / 6.28318 + turn, d = length(p), pitch = 0.098;
            return vec2(abs(fract(d / pitch * 1.0 + a * 2.0) - 0.5) * 2.0, d / R);
          }
          float cut(vec2 p) {
            float g = 1.0, near = 9.0;
            if (vKind < 0.5) {
              for (int i = 0; i < 3; i++) {
                float a = 1.5708 + float(i) * 2.0944; vec2 c = coil(p - vec2(cos(a), sin(a)) * 0.262, float(i) * 0.33, 1.0, 0.232);
                if (c.y < near) { near = c.y; g = c.x; }
              }
              return smoothstep(0.52, 0.30, g) * smoothstep(1.06, 0.98, near);
            }
            // the long stone: two rows of coils, lozenges at one end
            for (int i = 0; i < 6; i++) {
              float f = float(i); vec2 at = vec2(-1.05 + 0.44 * f + 0.05 * sin(f * 5.0), mod(f, 2.0) < 0.5 ? 0.20 : -0.20); float R = 0.27 + 0.03 * sin(f * 3.0);
              vec2 c = coil(p - at, f * 0.21, mod(f, 2.0) < 0.5 ? 1.0 : -1.0, R); if (c.y < near) { near = c.y; g = c.x; }
            }
            float coils = smoothstep(0.52, 0.30, g) * smoothstep(1.06, 0.98, near);
            vec2 z = abs(fract(vec2(p.x + p.y, p.x - p.y) * 3.6) - 0.5);
            return max(coils, smoothstep(0.36, 0.42, max(z.x, z.y)) * step(1.12, near) * step(1.0, p.x * 1.0 + 0.0));
          }`)
          .replace('#include <color_fragment>', /* glsl */ `
            float gv = cut(vCut), peck = texture2D(tNoise, vCut * 3.0).a, lip = cut(vCut + vec2(0.006, -0.009)) - gv;
            gv *= smoothstep(0.16, 0.42, peck);
            diffuseColor = vec4(mix(vec3(0.10, 0.095, 0.085), vec3(0.62, 0.59, 0.52), clamp(lip, 0.0, 1.0)), max(gv * 0.86, clamp(lip, 0.0, 1.0) * 0.55));
            if (vKind < 0.5) totalEmissiveRadiance += vec3(1.0, 0.33, 0.045) * uCarve * gv * (1.5 + 0.8 * peck);`);
      };
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = false; mesh.renderOrder = 2;
      this.object.add(mesh); this.trash.push(m);
    }
    // ---- dust in the shaft of sun
    {
      const L = TOMB.back, g = new THREE.BoxGeometry(1, 1, 1);
      const m = new THREE.ShaderMaterial({
        uniforms: { ...shared }, transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `${ATM}\nvarying vec3 vP;
          void main() { // the shaft, leaning with the sun
            float u = (position.z + 0.5) * ${L.toFixed(2)}, w = position.x * ${(SLOT.half * 2).toFixed(2)} + aTombLean.x * u, y = mix(${SLOT.low.toFixed(2)}, ${SLOT.high.toFixed(2)}, position.y + 0.5) - aTombLean.y * u;
            vP = aTomb.xyz + vec3(aTombWay.y * w + aTombWay.x * u, y, -aTombWay.x * w + aTombWay.y * u);
            gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
          }`,
        fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; varying vec3 vP;
          vec3 into(vec3 p) { vec3 d = p - aTomb.xyz; float u = d.x * aTombWay.x + d.z * aTombWay.y, w = d.x * aTombWay.y - d.z * aTombWay.x; return vec3(w - aTombLean.x * u, d.y + aTombLean.y * u, u); }
          void main() {
            vec3 a = into(cameraPosition), b = into(vP), d = b - a, lo = vec3(${(-SLOT.half).toFixed(2)}, ${SLOT.low.toFixed(2)}, 0.0), hi = vec3(${SLOT.half.toFixed(2)}, ${SLOT.high.toFixed(2)}, ${L.toFixed(2)});
            vec3 t0 = (lo - a) / d, t1 = (hi - a) / d, n = min(t0, t1), f = max(t0, t1);
            float s = max(max(n.x, max(n.y, n.z)), 0.0), e = min(min(f.x, min(f.y, f.z)), 1.0), len = max(e - s, 0.0) * length(vP - cameraPosition), sum = 0.0;
            for (int i = 0; i < 5; i++) { vec3 q = a + d * mix(s, e, (float(i) + 0.5) / 5.0); sum += texture2D(tNoise, vec2(q.z * 0.09 - aTime * 0.006, q.y * 0.35 + q.x * 0.21 + aTime * 0.011)).r * smoothstep(${SLOT.half.toFixed(2)}, 0.30, abs(q.x)); }
            gl_FragColor = vec4(vec3(1.0, 0.66, 0.30) * aTombLean.z * (1.0 - exp(-len * 0.30)) * (sum / 5.0) * (sum / 5.0) * 3.4, 1.0);
          }`,
      });
      const mesh = (this.shaft = new THREE.Mesh(g, m)); mesh.frustumCulled = false; mesh.renderOrder = 22; mesh.visible = false;
      this.object.add(mesh); this.trash.push(m);
    }
  }

  update(dt: number, state: GameState, cam: THREE.Vector3) {
    const t = this.island.tomb;
    if (!t || !this.shaft) return;
    light.on = Math.hypot(cam.x - t.x, cam.z - t.z) < 170;
    const drop = (SLOT.low + SLOT.high) / 2 - light.dip * TOMB.back - SPIRAL, off = Math.abs(light.slew) * TOMB.back;
    const hit = light.sun * clamp(1.25 - Math.abs(drop) * 1.7, 0, 1) * clamp(1.5 - off * 1.9, 0, 1);
    this.sunlit += (hit - this.sunlit) * (1 - Math.exp(-dt * 1.5));
    if (dt > 0.4) this.sunlit = hit;
    light.glow = this.sunlit;
    // the cut lines keep the light a little while after it has gone
    this.carve.value = this.sunlit > this.carve.value ? this.sunlit : this.carve.value * Math.exp(-dt / 9);
    const dx = cam.x - t.x, dz = cam.z - t.z, u = dx * t.s + dz * t.c, w = dx * t.c - dz * t.s;
    this.shaft.visible = light.sun > 0.02 && u > 0.2 && u < 16.4 && Math.abs(w) < 3.2 && cam.y > t.y && cam.y < t.y + 5.8;
    void state;
  }

  dispose() { this.trash.forEach((q) => q.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
