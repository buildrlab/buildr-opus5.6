import * as THREE from 'three';
import type { Ctx } from '../core/types';

/**
 * The stones of a wall, once more and rounder, for the few metres round the eye. Every wall on the island is built of
 * eight-sided stones (`cobble` in build.ts); this draws the ones that stand near again from what they were made from, each
 * with an outline of its own, and the wall leaves those out meanwhile. Far off the two are the same shape to a millimetre, and
 * the rounder one is reached by degrees, so nothing is seen to change.
 */

/** Numbers kept for each stone: six points of the table. Written by `cobble`. */
export const STONE = 24;
/** How far a corner may be from the heart of its own stone, for the wall's record of where that is */
export const REACH = 1.6;
/** Metres round the eye within which the wall leaves its stones to these, and the eye's travel before that is looked at again */
const ROUND = 6.2, STEP = 0.4, CELL = 4;

/** The eight corners a field stone is cut from, as in `cobble` */
export const CORNERS = [[1, -0.52], [1, 0.52], [0.68, 1], [-0.62, 1], [-1, 0.52], [-1, -0.52], [-0.70, -1], [0.62, -1]];

/** For the wall itself: whether this corner belongs to a stone that is being drawn rounder. Its fourth number is -1 for one that can be: what has none of this reads 1 there. */
export const WALL_COMMON = /* glsl */ `attribute vec4 aHeart; uniform vec4 uNear;`;
/** It is drawn in to its own middle, inside the rounder one: at the very edge, where the corners of one stone may not agree, sending them out of sight would stretch it across the picture. */
export const WALL_PROJECT = /* glsl */ `#include <project_vertex>
  if (aHeart.w < -0.5) { vec4 heart = modelMatrix * vec4(position, 1.0); heart.xyz += aHeart.xyz * ${REACH.toFixed(2)}; if (distance(heart.xyz, uNear.xyz) < uNear.w) gl_Position = projectionMatrix * viewMatrix * heart; }`;

/** For the rounder ones. `position` is which corner: along the outline (0 to 8), which ring, and which of the eight sides it closes (-1 on the face). */
export const NEAR_COMMON = /* glsl */ `
  attribute float aWho; uniform highp sampler2D tStones;
  vec4 kR[6]; vec2 kS[8]; float kW, kH, kD, kLid;
  float rnd(int i) { return kR[i / 4][i - (i / 4) * 4]; }
  vec3 dig(float v) { return mod(floor(vec3(v, v / 256.0, v / 65536.0)), 256.0) / 255.0; }
  float hsh(float n) { return fract(sin(n) * 43758.5453); }
  vec2 corner(int i) { vec2 s = kS[i]; float k = 1.04 - 0.24 * rnd(i), e = (rnd(i + 8) - 0.5) * 0.44;
    return (s * k + vec2(abs(s.x) < 1.0 ? e : 0.0, abs(s.y) < 1.0 ? e : 0.0)) * vec2(kW, kH) * 0.5; }
  // how much light the rim of a face has at a corner, and how dark a side is between the faces: 'up' and 'sideDark' in build.ts
  float litAt(vec2 s, vec3 bare) { float own = s.y > 0.0 ? 0.50 + 0.48 * bare.z : 0.44; return abs(s.x) < 1.0 ? own : max(own, 0.44 + (s.y > 0.0 ? 0.50 : 0.34) * (s.x > 0.0 ? bare.y : bare.x)); }
  float sideDark(int q, vec3 bare, bool cope) { bool shoulder = q == 1 || q == 3; float end = q < 2 || q == 7 ? bare.y : q == 2 || q == 6 ? 0.0 : bare.x, e1 = q == 2 ? bare.z : shoulder ? max(end, bare.z * 0.75) : end;
    return mix(cope && (q == 0 || q == 4) ? 0.62 : q == 2 ? 0.95 : 0.85, q == 0 || q == 4 ? 0.08 : shoulder ? 0.1 : q == 2 ? 0.0 : 0.4, e1); }
  #define WORN(k) (K[k] * 0.78 + (K[(k + 7) % 8] + K[(k + 1) % 8]) * 0.15)
  mat3 turned(vec3 a) { vec3 c = cos(a), s = sin(a);
    return mat3(c.x, 0.0, -s.x, 0.0, 1.0, 0.0, s.x, 0.0, c.x) * mat3(c.y, s.y, 0.0, -s.y, c.y, 0.0, 0.0, 0.0, 1.0) * mat3(1.0, 0.0, 0.0, 0.0, c.z, s.z, 0.0, -s.z, c.z); }`;

export const NEAR_SHAPE = /* glsl */ `
  vec3 objectNormal, kAt, kHue; float kSurf; vec2 kEdge;
  {
    int who = int(aWho + 0.5); ivec2 tx = ivec2((who % 170) * 6, who / 170);
    vec4 a = texelFetch(tStones, tx, 0), b = texelFetch(tStones, tx + ivec2(1, 0), 0), c = texelFetch(tStones, tx + ivec2(2, 0), 0), d = texelFetch(tStones, tx + ivec2(3, 0), 0), e = texelFetch(tStones, tx + ivec2(4, 0), 0), f = texelFetch(tStones, tx + ivec2(5, 0), 0);
    { vec3 q[8]; q[0] = dig(e.x); q[1] = dig(e.y); q[2] = dig(e.z); q[3] = dig(e.w); q[4] = dig(f.x); q[5] = dig(f.y); q[6] = dig(f.z); q[7] = dig(f.w);
      kR[0] = vec4(q[0], q[1].x); kR[1] = vec4(q[1].yz, q[2].xy); kR[2] = vec4(q[2].z, q[3]); kR[3] = vec4(q[4], q[5].x); kR[4] = vec4(q[5].yz, q[6].xy); kR[5] = vec4(q[6].z, q[7]); }
    ${CORNERS.map(([u, v], i) => `kS[${i}] = vec2(${u.toFixed(2)}, ${v.toFixed(2)});`).join(' ')}
    kW = c.x; kH = c.y; kD = c.z; kLid = c.w; kSurf = a.w; kHue = d.rgb;
    vec3 bare = mod(floor(b.w / vec3(1.0, 16.0, 256.0)), 16.0) / 15.0; bool cope = mod(d.w, 2.0) > 0.5, crown = mod(floor(d.w / 2.0), 2.0) > 0.5; float looks = floor(d.w / 4.0);
    mat3 T = turned(b.xyz); vec3 heart = a.xyz + T * vec3(0.0, kH * 0.5, 0.0), out0 = cameraPosition - heart;
    float m = dot(out0, T[2]) < 0.0 ? -1.0 : 1.0, near = smoothstep(5.6, 3.4, length(out0)), ring = position.y;
    bool face = position.z < -0.5;
    float along = face && m < 0.0 ? 8.0 - position.x : position.x; if (along > 7.999) along -= 8.0;
    int i = int(along); float t = along - float(i); int j = (i + 1) % 8, h0 = (i + 7) % 8, j2 = (i + 2) % 8;
    vec2 K[8]; for (int k = 0; k < 8; k++) K[k] = corner(k);
    vec2 flat1 = mix(K[i], K[j], t);
    // every corner knocked back toward the two beside it, or one that stood out would still stand out as a tooth
    vec2 A = WORN(i), B = WORN(j), Z = WORN(h0), Y = WORN(j2);
    // a line through the corners that never turns sharply, a little uneven, and drawn in by as much as it swells
    vec2 easy = 0.5 * (2.0 * A + (B - Z) * t + (2.0 * Z - 5.0 * A + 4.0 * B - Y) * t * t + (3.0 * A - Z - 3.0 * B + Y) * t * t * t);
    float seed = a.x * 3.1 + a.z * 7.7 + a.y * 13.3; seed = fract(seed) * 61.0;
    easy *= 0.985 + 0.075 * (hsh(seed + floor(along * 3.0 + 0.5)) - 0.5) + 0.05 * sin(along * 1.5708 + seed) * sin(along * 0.7854 * 3.0 + seed * 1.7);
    vec2 p = mix(flat1, easy, near), s = mix(kS[i], kS[j], t);
    float wide = mix(rnd((i + 3) % 8), rnd((j + 3) % 8), t), shut = 1.0 - mix(litAt(kS[i], bare), litAt(kS[j], bare), t);
    // the rim of its front, and of its back
    float side = face ? m : ring < 0.5 ? 1.0 : -1.0, deep = kD * (0.36 + 0.10 * rnd(side > 0.0 ? 18 : 19)) * side;
    vec3 rim = vec3(p.x, p.y - (kLid == 1.0 && s.y > 0.0 ? kH * 0.10 * s.y : 0.0), deep * (0.86 + 0.28 * wide)), n = vec3(p / vec2(kW, kH) * 1.5, side * 0.75), at;
    if (face) {
      float r = ring; vec3 mid = vec3((rnd(16) - 0.5) * 0.3 * kW, (rnd(17) - 0.5) * 0.3 * kH, deep + kD * 0.09 * m), nm = normalize(vec3((rnd(20) - 0.5) * 0.4, (rnd(21) - 0.5) * 0.4, m));
      at = mix(mid, rim, r);
      // worn over towards the rim, and no plate in between
      float dome = r * (1.0 - r) * 4.0;
      at.z += near * m * kD * (0.05 * dome - 0.05 * r * r * r);
      n = normalize(mix(nm, normalize(n), mix(r, r * r * (0.4 + 0.6 * r), near)));
      kEdge = vec2(-60.0 - looks * 0.25, shut * r);
    } else {
      int q = int(position.z + 0.5); float open1 = 0.0;
      if (ring > 0.5 && ring < 2.5) {
        int k = ring < 1.5 ? 0 : 1; float z0 = k == 0 ? 0.24 : -0.20;
        if (crown) {
          float o = 1.03 + 0.07 * fract(rnd(4 + k) * 7.3), wa = fract(rnd((i + k * 3) % 8) * 11.7), wb = fract(rnd((j + k * 3) % 8) * 11.7), za = fract(rnd(i) * 5.1 + float(k) * 0.37), zb = fract(rnd(j) * 5.1 + float(k) * 0.37);
          at = vec3(p.x * o, p.y * (o + 0.06 * (mix(wa, wb, t) - 0.5)), kD * (z0 + 0.09 * (mix(za, zb, t) - 0.5))); n = vec3(p / vec2(kW, kH), z0 * 0.35);
        } else {
          float mine = kD * 0.36 * z0 * 4.0; at = vec3(p, mine * 0.6); n = vec3(p / vec2(kW, kH), z0 * 0.35);
        }
      } else { at = rim; at.z -= near * side * kD * 0.05; }
      n = normalize(n);
      // round the sides, where only the joints show them
      float dim = mix(0.5 * (sideDark((q + 7) % 8, bare, cope) + sideDark(q, bare, cope)), 0.5 * (sideDark(q, bare, cope) + sideDark((q + 1) % 8, bare, cope)), clamp(position.x - float(q), 0.0, 1.0)); // 'cornerDark' in build.ts
      // light comes in a little way from the front and from the back
      if (ring < 0.5 || ring > 2.5) dim = mix(dim, min(dim, 0.5), crown ? 1.0 : near);
      kEdge = vec2(-60.0 - mod(looks + 32.0, 64.0) * 0.25, dim);
    }
    kAt = heart + T * at; objectNormal = T * n;
  }`;

type Heap = { from: THREE.Object3D; first: number; count: number };

/** Chooses which stones stand near, and draws them. */
export class Stones {
  readonly mesh: THREE.Mesh; readonly total: number;
  private heaps: Heap[] = []; private at: Float32Array; private cells = new Map<number, Int32Array>(); private heapOf: Uint16Array;
  private seen: boolean[] = []; private who: THREE.InstancedBufferAttribute; private table: THREE.DataTexture;

  /** `near` is the wall's own uniform, which says how far round the eye it leaves its stones out. */
  constructor(ctx: Ctx, root: THREE.Object3D, near: { value: THREE.Vector4 }, make: (table: THREE.Texture) => THREE.Material) {
    this.near = near;
    const all: [THREE.Object3D, Float32Array][] = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g?.userData.stones) { all.push([o, g.userData.stones]); delete g.userData.stones; } });
    const n = (this.total = all.reduce((s, q) => s + q[1].length / STONE, 0)), rows = Math.max(1, Math.ceil(n / 170)), data = new Float32Array(rows * 170 * STONE);
    this.at = new Float32Array(n * 3); this.heapOf = new Uint16Array(n);
    const lists = new Map<number, number[]>(), v = new THREE.Vector3(), up = new THREE.Vector3(); let k = 0;
    for (const [from, list] of all) {
      const e = from.matrixWorld.elements, yaw = Math.atan2(-e[2], e[0]); this.heaps.push({ from, first: k, count: list.length / STONE }); this.seen.push(false);
      data.set(list, k * STONE);
      for (let i = 0; i < list.length; i += STONE, k++) {
        const o = k * STONE; v.set(data[o], data[o + 1], data[o + 2]).applyMatrix4(from.matrixWorld); data[o] = v.x; data[o + 1] = v.y; data[o + 2] = v.z; data[o + 4] += yaw;
        heart(data, o, up); this.at[k * 3] = up.x; this.at[k * 3 + 1] = up.y; this.at[k * 3 + 2] = up.z; this.heapOf[k] = this.heaps.length - 1;
        const key = cell(up.x, up.z); let l = lists.get(key); if (!l) lists.set(key, (l = [])); l.push(k);
      }
    }
    for (const [key, l] of lists) this.cells.set(key, Int32Array.from(l));
    this.table = new THREE.DataTexture(data, 170 * 6, rows, THREE.RGBAFormat, THREE.FloatType); this.table.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry(), seg = ctx.quality === 'high' ? 3 : 2, P: number[] = [], I: number[] = [], N = seg * 8, rings = ctx.quality === 'high' ? [0.5, 0.84, 1] : [0.7, 1];
    P.push(0, 0, -1);
    for (const r of rings) for (let i = 0; i < N; i++) P.push(i / seg, r, -1);
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; I.push(0, 1 + i, 1 + j); for (let r = 1; r < rings.length; r++) { const a = 1 + (r - 1) * N, b = a + N; I.push(a + i, b + i, b + j, a + i, b + j, a + j); } }
    for (let q = 0; q < 8; q++) { const o = P.length / 3; for (let k2 = 0; k2 < 4; k2++) for (let i = 0; i <= seg; i++) P.push(q + i / seg, k2, q);
      for (let k2 = 0; k2 < 3; k2++) for (let i = 0; i < seg; i++) { const a = o + k2 * (seg + 1) + i, b = a + seg + 1; I.push(a, b, b + 1, a, b + 1, a + 1); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); // (its normals are worked out as it is drawn, but without any three.js would shade it flat)
    this.who = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1); this.who.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aWho', this.who); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, make(this.table)); this.mesh.name = 'near stones'; this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  private near: { value: THREE.Vector4 };
  get count() { return (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount; }

  update(eye: THREE.Vector3) {
    let moved = false;
    for (let i = 0; i < this.heaps.length; i++) { let o: THREE.Object3D | null = this.heaps[i].from, on = true; while (o && on) { on = o.visible; o = o.parent; } if (on !== this.seen[i]) { this.seen[i] = on; moved = true; } }
    const q = this.near.value, dx = eye.x - q.x, dy = eye.y - q.y, dz = eye.z - q.z;
    if (!moved && q.w > 0 && dx * dx + dy * dy + dz * dz < STEP * STEP) return;
    let r = ROUND, n = this.gather(eye, r); while (n > MOST) n = this.gather(eye, (r *= 0.85));
    q.set(eye.x, eye.y, eye.z, r);
    this.who.clearUpdateRanges(); this.who.addUpdateRange(0, n); this.who.needsUpdate = n > 0;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n; this.mesh.visible = n > 0;
  }

  /** Puts down the number of each stone within `r` of the eye, and says how many. A hand's breadth over, since the wall's record of where its stones are is rounded. */
  private gather(eye: THREE.Vector3, r: number) {
    const w = this.who.array, far = (r + 0.03) ** 2, x1 = Math.floor((eye.x + r) / CELL), z1 = Math.floor((eye.z + r) / CELL); let n = 0;
    for (let x = Math.floor((eye.x - r) / CELL); x <= x1; x++) for (let z = Math.floor((eye.z - r) / CELL); z <= z1; z++) {
      const l = this.cells.get((x + 4096) * 8192 + z + 4096); if (!l) continue;
      for (let i = 0; i < l.length; i++) {
        const k = l[i], a = this.at[k * 3] - eye.x, b = this.at[k * 3 + 1] - eye.y, c = this.at[k * 3 + 2] - eye.z;
        if (a * a + b * b + c * c < far && this.seen[this.heapOf[k]]) { if (n < MOST) w[n] = k; n++; }
      }
    }
    return n;
  }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.table.dispose(); this.near.value.w = 0; }
}

/** The most that are ever drawn: more stand near only inside a house of stone, and there the furthest are left to the wall */
const MOST = 1400;
const cell = (x: number, z: number) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
/** The middle of a stone, from its foot and how it leans */
function heart(d: Float32Array, o: number, v: THREE.Vector3) {
  const h = d[o + 9] * 0.5, a = d[o + 4], r = d[o + 5], t = d[o + 6], y = Math.cos(t), z = Math.sin(t), x1 = -y * Math.sin(r), y1 = y * Math.cos(r);
  v.set(d[o] + h * (x1 * Math.cos(a) + z * Math.sin(a)), d[o + 1] + h * y1, d[o + 2] + h * (-x1 * Math.sin(a) + z * Math.cos(a)));
}
