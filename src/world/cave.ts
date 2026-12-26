import * as THREE from 'three';
import type { Collider, Ctx, GameState } from '../core/types';
import { shared } from './atmosphere';
import { Builder, Surf } from './build';
import { bedAt, CAVE, fromCave, hollow, toCave, type CavePlan } from './cavern';
import { ATM, LAND } from './glsl';
import type { Island } from './island';
import { LANDTEX, ROCK, type LandTextures } from './land';
import { clamp, lerp, Noise, smooth } from './noise';

const STIRS = 28;
/** What glows in the water: x, z, when it was stirred, how much. Read by sea.ts */
export const stirs = { uStir: { value: Array.from({ length: STIRS }, () => new THREE.Vector4(0, 0, -99, 0)) }, uStirred: { value: 0 } };
/** Needs ATM. How brightly the water shines blue at xz */
export const STIR = /* glsl */ `
uniform vec4 uStir[${STIRS}]; uniform float uStirred;
float skStir(vec2 xz, float grain) {
  float g = 0.0;
  if (uStirred < 0.01) return 0.0;
  // drawn out into wisps by the water it is in
  vec2 wisp = vec2(texture2D(tNoise, xz * 0.19 + aTime * 0.010).r, texture2D(tNoise, xz.yx * 0.19 - aTime * 0.012).r) - 0.5; xz += wisp * 1.5;
  for (int i = 0; i < ${STIRS}; i++) {
    vec4 s = uStir[i]; float age = aTime - s.z;
    if (age > 7.0) continue;
    vec2 d = xz - s.xy; float r = 0.34 + age * 0.26, l = dot(d, d) / (r * r);
    if (l > 6.0) continue;
    float ring = sqrt(l) - 1.0;
    g += s.w * exp(-age * 0.55) * (exp(-l * 1.7) * (0.07 + 0.95 * grain) + 0.30 * exp(-ring * ring * 14.0) * smoothstep(0.1, 0.8, age) * (0.3 + grain));
  }
  return g * uStirred;
}`;

/**
 * A cave in the sea cliff, rowed into. The cliff keeps its shape in the height map and is only drawn open where the cave runs;
 * this lines the hollow behind the opening with rock, stops boats and people at its walls, and lets the light in.
 */
/** The lamp in the arch: where it hangs, and how bright it burns */
export const lamp = { uLamp: { value: new THREE.Vector4() } };
/** How far in the lamp hangs */
const LAMP = 3.5;

export class Cave {
  readonly object = new THREE.Group();
  readonly plan?: CavePlan;
  /** Middle of the carving, and the way she faces to look at it */
  readonly carving?: { x: number; y: number; z: number; yaw: number };
  private trash: { dispose(): void }[] = [];
  private near: THREE.Object3D[] = [];
  private shaft?: THREE.Mesh;
  private next = 0; private last = -9; private step = 0; private glow = 0;
  private lit = new THREE.Vector3();
  private halo?: THREE.Sprite;
  private lamp = lamp;

  constructor(ctx: Ctx, private island: Island, built: THREE.Material, colliders: Collider[], tex: LandTextures) {
    this.object.name = 'cave';
    const p = island.cave;
    const A = shared.uAtm.value; A.fill(0, 46 * 4, 50 * 4);
    A[46 * 4] = A[46 * 4 + 1] = 9e3; lamp.uLamp.value.set(0, 0, 0, 0);
    if (!p) return;
    this.plan = p;
    A.set([p.x, p.z, p.s, p.c, p.hand, 0, 0, 0], 46 * 4);
    const low = ctx.quality === 'low', c = fromCave(p, CAVE.end - 0.6, 0);
    this.carving = { x: c.x, y: CAVE.carveY, z: c.z, yaw: Math.atan2(p.s, p.c) };
    this.lining(p, new Noise(ctx.rng('world/caverock')), low ? 1.0 : 0.66, tex);
    this.walls(p, colliders);
    this.beam(p, low);
    this.things(p, ctx, low, built, colliders);
  }

  /** The rock all round: the skin of `hollow` above the floor, facing inward */
  private lining(p: CavePlan, n: Noise, S: number, tex: LandTextures) {
    const lo = [-9, -6, -16], nx = Math.ceil(54 / S), ny = Math.ceil((p.lid + 10) / S), nz = Math.ceil(32 / S), W = nx + 1, H = ny + 1;
    const f = new Float32Array(W * H * (nz + 1));
    const at = (u: number, y: number, w: number) => Math.max(hollow(u, w, y, p.hand), bedAt(u, w) - y);
    for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) f[(k * H + j) * W + i] = at(lo[0] + i * S, lo[1] + j * S, lo[2] + k * S);
    const id = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], nor: number[] = [], idx: number[] = [];
    const cell = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let mask = 0; const v: number[] = [];
      for (let q = 0; q < 8; q++) { const e = f[((k + (q >> 2)) * H + j + ((q >> 1) & 1)) * W + i + (q & 1)]; v.push(e); if (e < 0) mask |= 1 << q; }
      if (mask === 0 || mask === 255) continue;
      let x = 0, y = 0, z = 0, m = 0;
      for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) {
        if (a & b || v[a] < 0 === v[a | b] < 0) continue;
        const t = v[a] / (v[a] - v[a | b]);
        x += (a & 1) + (b === 1 ? t : 0); y += ((a >> 1) & 1) + (b === 2 ? t : 0); z += (a >> 2) + (b === 4 ? t : 0); m++;
      }
      let u = lo[0] + (i + x / m) * S, h = lo[1] + (j + y / m) * S, w = lo[2] + (k + z / m) * S;
      const e = 0.12, g = [at(u - e, h, w) - at(u + e, h, w), at(u, h - e, w) - at(u, h + e, w), at(u, h, w - e) - at(u, h, w + e)], l = Math.hypot(g[0], g[1], g[2]) || 1;
      // knocked about a little more where it does not have to meet the cliff outside
      const q = fromCave(p, u, w), over = this.island.heightAt(q.x, q.z) - h, rough = smooth(1.5, 6, over) * smooth(0.3, 1.8, h - bedAt(u, w));
      const d = rough * (0.42 * n.at(u * 0.33 + h * 0.21, w * 0.33 - h * 0.27) + 0.20 * n.at(u * 0.9 - h * 0.5, w * 0.9 + h * 0.6));
      u += (g[0] / l) * d; h += (g[1] / l) * d; w += (g[2] / l) * d;
      const o = fromCave(p, u, w);
      id[cell(i, j, k)] = pos.length / 3; pos.push(o.x, h, o.z);
      nor.push((g[0] * p.s + g[2] * p.c) / l, g[1] / l, (g[0] * p.c - g[2] * p.s) / l);
    }
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz; k++) for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
      const o = f[(k * H + j) * W + i] < 0;
      if (o !== f[(k * H + j) * W + i + 1] < 0) quad(id[cell(i, j - 1, k - 1)], id[cell(i, j, k - 1)], id[cell(i, j, k)], id[cell(i, j - 1, k)], !o);
      if (o !== f[(k * H + j + 1) * W + i] < 0) quad(id[cell(i - 1, j, k - 1)], id[cell(i - 1, j, k)], id[cell(i, j, k)], id[cell(i, j, k - 1)], !o);
      if (o !== f[((k + 1) * H + j) * W + i] < 0) quad(id[cell(i - 1, j - 1, k)], id[cell(i, j - 1, k)], id[cell(i, j, k)], id[cell(i - 1, j, k)], !o);
    }
    // every face is wound the same way; which way that is, seen from inside, the normals say between them
    let vote = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], e = [0, 1, 2].map((q) => pos[b + q] - pos[a + q]), g = [0, 1, 2].map((q) => pos[c + q] - pos[a + q]);
      vote += (e[1] * g[2] - e[2] * g[1]) * nor[a] + (e[2] * g[0] - e[0] * g[2]) * nor[a + 1] + (e[0] * g[1] - e[1] * g[0]) * nor[a + 2];
    }
    if (vote < 0) idx.reverse();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.MeshLambertMaterial();
    m.customProgramCacheKey = () => 'cavewall';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, tex, this.lamp);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position; vWn = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vWn; uniform vec4 uLamp; vec3 skCut; float skGold;\n${ATM}\n${LAND}\n${LANDTEX}\n${ROCK}\n${CARVING}`)
        .replace('#include <color_fragment>', /* glsl */ `
          // outside the cliff there is nothing to line
          // (a hand's breadth into the hill, measured sideways: by height it would stick out as a blade where the cliff's foot runs out flat)
          { vec2 up0 = -skNormal(vW.xz).xz; float far0 = distance(vW, cameraPosition); if (vW.y > skHeight(vW.xz + up0 * inversesqrt(max(dot(up0, up0), 1e-4)) * (0.14 + 0.0015 * far0)) + 0.05 + 0.002 * far0) discard; }
          vec3 wn = normalize(vWn), eye = vW - cameraPosition; vec2 q = skCaveUW(vW.xz); float ey = length(eye), sea = vW.y;
          vec2 face = abs(wn.x) > abs(wn.z) ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y); if (abs(wn.y) > 0.75) face = vW.xz;
          vec4 a1 = texture2D(tNoise, face * 0.11), a2 = texture2D(tNoise, face * 0.47 + 0.3), a3 = texture2D(tNoise, face * 1.9);
          skLichen = smoothstep(3.0, -1.0, q.x);
          vec3 c = skRock(vW, wn) * (0.95 + 0.6 * a2.a) * vec3(0.96, 0.95, 1.0);
          // rust and lime let down by the drip, green where daylight gets to it
          float run = texture2D(tNoise, vec2(face.x * 0.15 + (a1.r - 0.5) * 0.32, vW.y * 0.055 + (a1.g - 0.5) * 0.14)).g, lets = smoothstep(0.44, 0.60, texture2D(tNoise, face * 0.052 + 0.17).r); // in some places and not in others
          c = mix(c, vec3(0.27, 0.135, 0.055) * (0.6 + a2.r), smoothstep(0.58, 0.72, run) * smoothstep(2.0, 5.0, sea) * 0.42 * lets);
          c = mix(c, vec3(0.44, 0.43, 0.38) * (0.7 + 0.5 * a3.a), smoothstep(0.60, 0.70, 1.0 - run) * smoothstep(1.8, 4.0, sea) * 0.40 * lets);
          float day = smoothstep(11.0, 17.0, vW.y) + 0.55 * smoothstep(9.0, 4.0, q.x) * smoothstep(-1.0, 3.0, q.x) * smoothstep(1.5, 3.5, sea);
          c = mix(c, mix(vec3(0.035, 0.085, 0.016), vec3(0.13, 0.20, 0.035), a3.a) * (0.6 + 0.7 * a2.g), clamp(day, 0.0, 1.0) * smoothstep(0.40, 0.62, a1.r * 0.6 + a2.a * 0.4 + 0.12 * wn.y) * 0.85);
          // the bands the tides paint: black lichen, barnacles, wrack hanging in straps, then kelp and pink crust
          float t0 = sea + (a1.g - 0.5) * 0.9, wall = smoothstep(0.75, 0.45, wn.y);
          c = mix(c, vec3(0.018, 0.022, 0.020) * (0.7 + a3.a), smoothstep(2.9, 2.0, t0) * smoothstep(1.0, 1.4, t0) * wall * 0.85);
          vec2 bq = face * 15.0 + (vec2(a2.r, a2.g) - 0.5) * 2.4, bi = floor(bq); vec3 bh = fract(sin(vec3(dot(bi, vec2(127.1, 311.7)), dot(bi, vec2(269.5, 183.3)), dot(bi, vec2(419.2, 371.9)))) * 43758.5453);
          float bd = length(fract(bq) - 0.5 - (bh.xy - 0.5) * 0.62) / (0.45 + 0.75 * bh.z), bar = smoothstep(0.40, 0.28, bd) * (0.55 + 0.45 * smoothstep(0.05, 0.30, bd)), bn = smoothstep(16.0, 6.0, ey);
          float zone = smoothstep(1.75, 1.35, t0) * smoothstep(0.35, 0.75, t0) * wall * smoothstep(0.38, 0.55, a2.r * 0.7 + a1.a * 0.3);
          c = mix(c, vec3(0.50, 0.485, 0.43) * (0.75 + 0.4 * bh.z), zone * mix(0.55, bar * step(0.18, bh.z) + 0.12, bn));
          float strap = texture2D(tNoise, vec2(face.x * 1.35, vW.y * 0.16 + a2.r * 0.1)).a, hang = smoothstep(0.95, 0.45, t0 + (strap - 0.5) * 1.6);
          vec3 weed = mix(vec3(0.020, 0.018, 0.005), vec3(0.150, 0.098, 0.018), smoothstep(0.35, 0.72, strap)) * (0.7 + 0.6 * a3.a);
          c = mix(c, weed, hang * wall * smoothstep(0.30, 0.42, a1.b + 0.12));
          c = mix(c, mix(vec3(0.23, 0.085, 0.10), vec3(0.05, 0.055, 0.02), smoothstep(0.45, 0.6, a1.r)), smoothstep(-0.6, -1.5, sea) * 0.7);
          // the bank at the back: rolled stones, wet at its edge
          float lie = smoothstep(0.80, 0.93, wn.y) * smoothstep(26.0, 29.0, q.x), wet = smoothstep(0.75, 0.25, sea - aTide + (a1.r - 0.5) * 0.3);
          if (lie > 0.01) {
            vec3 st = vec3(0.060, 0.056, 0.052); float h0 = 0.0;
            for (int k = 0; k < 3; k++) {
              float sc = k == 0 ? 9.0 : k == 1 ? 4.6 : 2.2, fade = smoothstep(70.0, 25.0, ey * sc * 0.4); vec2 g0 = mat2(0.8, -0.6, 0.6, 0.8) * vW.xz * sc + float(k) * 3.7, gi = floor(g0), gf = g0 - gi; float best = 9.0; vec3 hb = vec3(0.0); vec2 bf = vec2(0.0);
              for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
                vec2 o = vec2(float(i), float(j)), ci = gi + o; vec3 hh = fract(sin(vec3(dot(ci, vec2(127.1, 311.7)), dot(ci, vec2(269.5, 183.3)), dot(ci, vec2(419.2, 371.9)))) * 43758.5453);
                if (k == 2 && hh.y > 0.42) continue;
                vec2 e = gf - o - 0.5 - (hh.xy - 0.5) * 0.8; float an = hh.z * 6.28; vec2 e2 = vec2(e.x * cos(an) - e.y * sin(an), (e.x * sin(an) + e.y * cos(an)) * (1.1 + 0.5 * hh.x));
                float d = length(e2) / (0.34 + 0.22 * hh.z); if (d < best) { best = d; hb = hh; bf = e; }
              }
              float on = smoothstep(1.04, 0.92, best);
              st *= 1.0 - 0.5 * smoothstep(1.5, 1.0, best) * (1.0 - on);
              vec3 tint = mix(vec3(0.10, 0.105, 0.115), vec3(0.34, 0.31, 0.27), hb.y * hb.y); tint = mix(tint, vec3(0.52, 0.50, 0.47), step(0.92, hb.x)); tint = mix(tint, vec3(0.24, 0.11, 0.08), step(0.90, hb.z));
              vec3 dome = tint * (1.12 - 0.55 * best * best);
              st = mix(st, mix(tint * 0.7, dome, fade), on); if (on > 0.5) wn = normalize(wn + vec3(bf.x, 0.0, bf.y) * 0.9 * fade);
            }
            c = mix(c, st, lie);
            c = mix(c, weed * 0.8, lie * smoothstep(0.55, 0.68, a1.a * 0.6 + strap * 0.4) * smoothstep(0.35, 0.2, abs(sea - 0.9 - (a2.r - 0.5) * 0.7)) * 0.9);
          }
          c *= mix(1.0, 0.62, max(wet * lie, smoothstep(1.4, 0.4, t0) * 0.7));
          // toward the arch it turns into the cliff outside: the same bare rock, black and wet at the foot, facing more and more the same way
          vec3 out0 = skNormal(vW.xz); float rim = smoothstep(1.9, 0.15, (skHeight(vW.xz) - vW.y) * max(out0.y, 0.13)) * smoothstep(8.0, 3.0, q.x);
          if (rim > 0.0) { c = mix(c, skRock(vW, out0) * mix(1.0, 0.16, smoothstep(2.6, 1.3, sea + (a1.g - 0.5) * 0.9)), rim); wn = normalize(mix(wn, out0, rim * 0.75)); }
          // the old picture
          skCut = vec3(0.0); skGold = 0.0;
          vec2 cp = vec2(q.y, vW.y - ${CAVE.carveY.toFixed(2)});
          if (q.x > 37.0 && abs(cp.x) < 2.9 && abs(cp.y) < 1.9) {
            cp += (vec2(a1.g, a1.r) - 0.5) * 0.10; vec2 k0 = skCarving(cp), k1 = skCarving(cp + vec2(0.014, -0.022));
            float worn = smoothstep(0.22, 0.45, a3.a * 0.6 + a2.a * 0.4);
            skCut = vec3(max(k0.x, k0.y) * worn, clamp(max(k1.x, k1.y) - max(k0.x, k0.y), 0.0, 1.0), 0.0); skGold = k0.y * worn;
            c = mix(c, mix(vec3(0.20, 0.19, 0.18), vec3(0.26, 0.245, 0.225), a2.g) * (0.8 + 0.4 * a3.a), 0.75 * smoothstep(2.9, 1.9, abs(cp.x)) * smoothstep(1.9, 1.2, abs(cp.y))); // a face rubbed smooth for it
          }
          diffuseColor.rgb = c;`)
        .replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
          { vec3 bmp = vec3(a2.r - 0.5, a2.g - 0.5, a3.a - 0.5) * 1.1 * smoothstep(40.0, 6.0, ey) * (1.0 - lie);
            normal = normalize((viewMatrix * vec4(wn + bmp, 0.0)).xyz); }`)
        .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
          { float lan = 0.0;
            #if NUM_POINT_LIGHTS > 0
              for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 lv = pointLights[i].position + vViewPosition; lan += pointLights[i].color.r / (6.0 + dot(lv, lv)); }
            #endif
            { vec3 lv = uLamp.xyz - vW; float l2 = dot(lv, lv); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.52, 0.20) * uLamp.w * mix(0.10, 1.0, smoothstep(5.0, 12.0, q.x)) * (1.0 - 0.96 * smoothstep(4.5, 0.0, (skHeight(vW.xz) - vW.y) * max(out0.y, 0.13)) * smoothstep(9.0, 4.0, q.x)) * (0.25 + 0.75 * max(dot(lv * inversesqrt(l2), (vec4(normal, 0.0) * viewMatrix).xyz), 0.0)) / (1.2 + 0.55 * l2); }
            float show = clamp(lan * 1.6, 0.0, 1.0), day0 = clamp(show + 0.12, 0.0, 1.0);
            // cut lines hold their dark, their lower lips take the light; the flames were rubbed with something that still shines
            vec3 mul = mix(vec3(1.0), vec3(0.20, 0.10, 0.07), skCut.x * day0);
            reflectedLight.directDiffuse *= mul; reflectedLight.indirectDiffuse *= mul;
            reflectedLight.directDiffuse += vec3(0.30, 0.17, 0.08) * skCut.y * show * 0.55 + vec3(1.0, 0.46, 0.09) * skGold * show * (0.45 + 0.5 * a3.a);
            // wet rock catches the mouth and the lamp
            vec3 rv = reflect(normalize(eye), (vec4(normal, 0.0) * viewMatrix).xyz); vec2 rq = vec2(rv.x * aCaveAt.z + rv.z * aCaveAt.w, rv.y);
            float damp0 = max(smoothstep(2.6, 0.6, t0) * wall, lie * wet) * (0.4 + 0.9 * a3.a) * (1.0 - rim);
            reflectedLight.directDiffuse += (aAmbSky + aSunCol * 0.12) * mix(1.0, 0.2, aNight) * damp0 * pow(max(-rq.x, 0.0), 5.0) * 0.20 * smoothstep(34.0, 4.0, q.x) + vec3(1.0, 0.55, 0.22) * damp0 * show * 0.12 * a2.a; }`);
    };
    const mesh = new THREE.Mesh(g, m); mesh.name = 'cavewall';
    this.object.add(mesh); this.trash.push(g, m);
    // plain darkness a little way into the rock behind the rim: where cliff and lining do not quite meet, that shows, and not the sky
    const back: number[] = [], rim: number[] = [];
    for (let k = 0; k < pos.length; k++) back.push(pos[k] - nor[k] * 0.9);
    for (let t = 0; t < idx.length; t += 3) if (toCave(p, pos[idx[t] * 3], pos[idx[t] * 3 + 2]).u < 13) rim.push(idx[t], idx[t + 1], idx[t + 2]);
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(back, 3)); g2.setIndex(rim); g2.computeBoundingSphere();
    const m2 = new THREE.ShaderMaterial({
      uniforms: { ...shared, ...tex }, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${ATM}\n${LANDTEX}\nvarying vec3 vP; void main() { if (vP.y > skHeight(vP.xz) - 0.25) discard; gl_FragColor = vec4(aAmbSky * 0.018, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    });
    const dark = new THREE.Mesh(g2, m2); dark.name = 'cavedark'; this.object.add(dark); this.trash.push(g2, m2);
  }

  /** Solid rock, for the boat at the waterline, for her on the bank and for the camera behind them */
  private walls(p: CavePlan, colliders: Collider[]) {
    const land = (u: number, w: number) => { const q = fromCave(p, u, w); return this.island.heightAt(q.x, q.z); }, base = Math.atan2(p.s, p.c), S = 1.25;
    for (const [y0, y1, ys] of [[-7, 2.7, [-0.5, 0.4, 1.4, 2.4]], [2.7, 5.4, [2.8, 4, 5.2]], [5.4, 8.6, [5.6, 7, 8.4]]] as [number, number, number[]][]) {
      const f = (u: number, w: number) => Math.max(...ys.map((y) => hollow(u, w, y, p.hand)));
      for (let i = 0; i < 44; i++) for (let j = 0; j < 26; j++) {
        const u = -9 + i * S, w = -16.25 + j * S, c = [[u, w], [u + S, w], [u + S, w + S], [u, w + S]].map(([a, b]) => [a, b, f(a, b)]), cut: number[][] = [];
        for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; if (a[2] < 0 !== b[2] < 0) { const t = a[2] / (a[2] - b[2]); cut.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } }
        for (let k = 0; k + 1 < cut.length; k += 2) {
          const [a, b] = [cut[k], cut[k + 1]], mu = (a[0] + b[0]) / 2, mw = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 0.02) continue;
          let nu = f(mu + 0.2, mw) - f(mu - 0.2, mw), nw = f(mu, mw + 0.2) - f(mu, mw - 0.2); const l = Math.hypot(nu, nw) || 1; nu /= l; nw /= l;
          const top = Math.min(land(mu + nu * 0.9, mw + nw * 0.9), land(mu, mw)) - 0.25, hi = Math.min(y1, top);
          if (hi < y0 + 0.4) continue;
          const q = fromCave(p, mu + nu * 0.75, mw + nw * 0.75);
          colliders.push({ kind: 'box', x: q.x, z: q.z, hx: L / 2 + 0.12, hz: 0.75, yaw: base + Math.atan2(nw, nu), y0, y1: hi });
        }
      }
    }
    // overhead, only ever met by the camera
    for (let u = 2; u < CAVE.end; u += 2.4) for (let w = -12; w <= 12; w += 2.4) {
      if (hollow(u, w, 5, p.hand) > 0) continue;
      let y = 5; while (y < 17 && hollow(u, w, y, p.hand) < 0) y += 0.4;
      if (y >= 16 || land(u, w) < y + 2.2) continue;
      const q = fromCave(p, u, w); colliders.push({ kind: 'box', x: q.x, z: q.z, hx: 1.2, hz: 1.2, yaw: base, y0: y - 0.3, y1: y + 1.8 });
    }
    // nobody falls down the hole
    const h = fromCave(p, CAVE.holeU, CAVE.holeW);
    colliders.push({ kind: 'cylinder', x: h.x, z: h.z, r: p.lip + 0.5, y0: p.lid - 1, y1: p.lid + 80 });
  }

  /** The sun leaning in through the roof, seen in the damp air */
  private beam(p: CavePlan, low: boolean) {
    const g = new THREE.CylinderGeometry(1, 1, 1, low ? 14 : 28, 1, true);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `${ATM}\nvarying vec3 vP; varying vec2 vC; varying float vH;
        void main() {
          vH = position.y + 0.5; float y = mix(aTide, ${(CAVE.roof + 2.5).toFixed(1)}, vH), r = mix(${(CAVE.hole + 0.35).toFixed(2)}, ${(CAVE.hole - 0.35).toFixed(2)}, vH);
          vec2 q = vec2(${CAVE.holeU.toFixed(2)}, ${CAVE.holeW.toFixed(2)}) - aCaveRay.xy * (${CAVE.roof.toFixed(2)} - y); vC = q; q += position.xz * r;
          vP = vec3(aCaveAt.x + aCaveAt.z * q.x + aCaveAt.w * q.y, y, aCaveAt.y + aCaveAt.w * q.x - aCaveAt.z * q.y);
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `${ATM}\n${LAND}\nvarying vec3 vP; varying vec2 vC; varying float vH;
        void main() {
          vec2 q = skCaveUW(vP.xz) - vC; vec3 v = normalize(vP - cameraPosition); vec2 d = normalize(vec2(v.x * aCaveAt.z + v.z * aCaveAt.w, v.x * aCaveAt.w - v.z * aCaveAt.z) + 1e-4);
          float r = length(q), off = abs(q.x * d.y - q.y * d.x) / max(r, 0.1), thick = sqrt(max(1.0 - off * off, 0.0)); // how much of the shaft this line of sight passes through
          float s = texture2D(tNoise, vec2(off * sign(q.x * d.y - q.y * d.x) * 0.16 + 0.3, vH * 0.05 + aTime * 0.004)).r, mote = texture2D(tNoise, vec2(vP.y * 0.21 + aTime * 0.010, off * 0.11)).r;
          float a = thick * thick * thick * smoothstep(0.28, 0.72, s) * (0.8 + 0.3 * mote) * mix(0.35, 1.0, vH) * smoothstep(1.0, 0.86, vH) * smoothstep(-0.02, 0.22, vH) * smoothstep(0.5, 4.0, distance(vP, cameraPosition));
          gl_FragColor = vec4((aSunCol + aAmbSky * 0.35) * aCaveRay.z * a * 0.072, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = (this.shaft = new THREE.Mesh(g, m)); mesh.frustumCulled = false; mesh.renderOrder = 21; mesh.visible = false; mesh.name = 'caveshaft';
    this.object.add(mesh); this.trash.push(g, m); void p;
  }

  private things(p: CavePlan, ctx: Ctx, low: boolean, built: THREE.Material, colliders: Collider[]) {
    const r = ctx.rng('world/cavestones'), b = new Builder(ctx.rng('world/cavegrain'), low), h = this.island.heightAt;
    b.at(0, 0, 0, 0);
    // fallen stones along the foot of the walls behind the water, none on the way to the picture
    for (let k = 0; k < 60; k++) {
      const u = 31 + r() * 11, w = (r() - 0.5) * 22, d = hollow(u, w, 1.6, p.hand), size = 0.35 + r() * r() * 1.3;
      if (d > -0.1 || d < -1.9 || (Math.abs(w) < 4.4 && u > 33)) continue;
      const q = fromCave(p, u, w), y = bedAt(u, w);
      b.set(Surf.Stone, [0x5f5d59, 0x6d6b66, 0x55534f][Math.floor(r() * 3)]); b.rock(q.x, y - 0.2 * size, q.z, size, size * (0.6 + r() * 0.4), size * (0.7 + r() * 0.4));
      if (size > 0.8) colliders.push({ kind: 'cylinder', x: q.x, z: q.z, r: size * 0.45, y0: y - 1, y1: y + size * 0.6 });
    }
    // what the sea has left at the top of the bank: a bleached trunk and half an oar
    { const a = fromCave(p, 38.0, -6.2), c = fromCave(p, 35.8, -4.6), y = bedAt(37, -5.4); b.set(Surf.Wood, 0x9a8f80); b.bar([a.x, y + 0.42, a.z], [c.x, y + 0.02, c.z], 0.17, 7, 0.10); }
    { const a = fromCave(p, 36.7, 5.2), c = fromCave(p, 38.5, 6.4), y = bedAt(37, 5.8); b.set(Surf.Wood, 0x8a6b45); b.bar([a.x, y + 0.06, a.z], [c.x, y + 0.30, c.z], 0.035, 5); }
    // a lamp on a bracket just inside the arch: after dark it is the only way to tell the mouth from the cliff
    {
      const y = 4.6; let w = 0; while (w < 9 && hollow(LAMP, w, y, p.hand) < -1.0) w += 0.1;
      const a = fromCave(p, LAMP, w + 1.9), c = fromCave(p, LAMP, w), l = this.lamp.uLamp.value.set(c.x, y - 0.55, c.z, 0);
      b.set(Surf.Metal, 0x2c2a29); b.bar([a.x, y, a.z], [c.x, y, c.z], 0.035, 5); b.bar([a.x, y - 0.8, a.z], [(a.x + c.x) / 2, y, (a.z + c.z) / 2], 0.025, 5); b.bar([c.x, y, c.z], [c.x, y - 0.30, c.z], 0.012, 4);
      b.box(c.x, y - 0.38, c.z, 0.30, 0.07, 0.30); b.box(c.x, y - 0.84, c.z, 0.30, 0.05, 0.30);
      for (const e of [-1, 1]) for (const f of [-1, 1]) b.bar([c.x + e * 0.12, y - 0.8, c.z + f * 0.12], [c.x + e * 0.12, y - 0.36, c.z + f * 0.12], 0.012, 4);
      b.glow = 9; b.set(Surf.Glow, 0x241508); b.box(c.x, y - 0.79, c.z, 0.17, 0.38, 0.17); b.glow = 0;
      const n = 32, px = new Uint8Array(n * n * 4).fill(255);
      for (let i = 0; i < n * n; i++) { const d = Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5, v = Math.max(0, 1 - d); px[i * 4 + 3] = 255 * v * v * v; }
      const t = new THREE.DataTexture(px, n, n); t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
      const m = new THREE.SpriteMaterial({ map: t, color: 0xff9a48, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }), halo = (this.halo = new THREE.Sprite(m));
      halo.position.set(l.x, l.y - 0.05, l.z); halo.scale.setScalar(3.4); halo.renderOrder = 22; halo.name = 'cavehalo'; this.object.add(halo); this.trash.push(t, m);
    }
    // up on the cliff, a low wall round the hole to keep the sheep out of it
    const o = fromCave(p, CAVE.holeU, CAVE.holeW), ring: [number, number][] = [], R = p.lip + 0.7;
    for (let k = 0; k <= 26; k++) { const a = (k / 26) * Math.PI * 2; ring.push([o.x + Math.cos(a) * R, o.z + Math.sin(a) * R]); }
    // (only where they could get at it: not across a cliff)
    let run: [number, number][] = [];
    const build = () => { if (run.length > 2) { b.set(Surf.Stone, 0x8b8880); b.wall(run, 0.95, 0.5, { ground: h, size: low ? 0.6 : 0.42 }); } run = []; };
    ring.forEach(([x, z], k) => {
      const e = ring[Math.max(0, k - 1)], up = Math.abs(h(x, z) - h(e[0], e[1])) / (Math.hypot(x - e[0], z - e[1]) || 1), out = Math.abs(h(x + (x - o.x) / R, z + (z - o.z) / R) - h(x, z));
      if (up > 0.75 || out > 0.9) build(); else run.push([x, z]);
    });
    build();
    const mesh = b.mesh(built, !low); mesh.name = 'cavestones';
    this.object.add(mesh); this.near.push(mesh);
  }

  /** 0 in the open, 1 well inside. Only for whoever is down at the water: the cliff top over it is out of doors */
  inside(x: number, z: number): number {
    const p = this.plan;
    if (!p || !this.island.below.on) return 0;
    const { u, w } = toCave(p, x, z);
    return u < -1 || u > CAVE.end + 1 || Math.abs(w) > 14 || this.island.caveAt(x, z) > 1.2 ? 0 : smooth(-1, 9, u);
  }

  /** Before anything asks how high the ground is */
  where(state: GameState) {
    const p = this.plan, q = state.player.position;
    this.island.below.on = !!p && q.y < 9 && Math.hypot(q.x - p.x - p.s * 20, q.z - p.z - p.c * 20) < 90;
  }

  /** After the hour and the weather are known */
  update(dt: number, state: GameState, eye: THREE.Vector3, sun: THREE.Vector3) {
    const p = this.plan;
    if (!p) return;
    const far = Math.hypot(eye.x - p.x - p.s * 20, eye.z - p.z - p.c * 20), on = far < 200, A = shared.uAtm.value;
    for (const o of this.near) o.visible = far < 260;
    A[47 * 4 + 1] = on ? 1 : 0;
    if (!on) { this.shaft!.visible = false; stirs.uStirred.value = 0; A[49 * 4 + 3] = 0; return; }
    // the hole is deeper than it is wide: let the light lean only part of the way, or it would be gone but for an hour at noon
    const lean = 0.42 / Math.max(sun.y, 0.35), night = A[3];
    A[48 * 4] = clamp((sun.x * p.s + sun.z * p.c) * lean, -0.62, 0.62); A[48 * 4 + 1] = clamp((sun.x * p.c - sun.z * p.s) * lean, -0.62, 0.62);
    A[48 * 4 + 2] = smooth(0.12, 0.50, sun.y) * (1 - 0.92 * smooth(0.1, 0.7, state.storm));
    const q = state.player.position, inside = this.inside(q.x, q.z), eyeIn = this.inside(eye.x, eye.z);
    this.shaft!.visible = A[48 * 4 + 2] > 0.02 && eyeIn > 0.05;
    // ---- cold fire in the water
    const dark = smooth(0.35, 0.9, night); stirs.uStirred.value = dark;
    const put = (x: number, z: number, k: number) => { if (this.inside(x, z) < 0.12 || this.island.heightAt(x, z) > state.tide + 0.05) return; stirs.uStir.value[this.next].set(x, z, state.time, k); this.next = (this.next + 1) % STIRS; this.glow = Math.min(1.6, this.glow + 0.16 * k); };
    if (dark > 0 && inside > 0) {
      const boat = state.player.boat;
      if (boat) {
        const s = Math.sin(boat.yaw), c = Math.cos(boat.yaw), pull = boat.phase / 0.45;
        if (state.time - this.last > (boat.speed > 0.4 ? 0.34 : 1.7)) { this.last = state.time; put(boat.position.x + s * 2.5, boat.position.z + c * 2.5, 0.6 + Math.min(1.1, Math.abs(boat.speed) * 0.45)); }
        if (boat.effort > 0.1 && pull < 1 && state.time - this.step > 0.2) {
          this.step = state.time;
          for (const e of [-1, 1]) { const along = lerp(1.3, -1.2, pull); put(boat.position.x + s * along + c * e * 2.45, boat.position.z + c * along - s * e * 2.45, 1.9); }
        }
      } else {
        const v = Math.hypot(state.player.velocity.x, state.player.velocity.z), deep = state.tide - this.island.heightAt(q.x, q.z);
        if (deep > 0.02 && v > 0.3 && state.time - this.step > 0.26) { this.step = state.time; put(q.x + (Math.floor(state.time * 4) % 2 ? 0.14 : -0.14), q.z, 1.1); }
      }
      this.lit.set(q.x, state.tide + 0.2, q.z);
    }
    const flick = 0.94 + 0.04 * Math.sin(state.time * 7.3) + 0.02 * Math.sin(state.time * 17.1), burn = Math.max(smooth(0.05, 0.6, night), 0.7 * smooth(0.3, 0.8, state.storm));
    this.lamp.uLamp.value.w = 28 * burn * flick; this.halo!.material.opacity = 0.55 * burn * flick; this.halo!.visible = burn > 0.01;
    this.glow *= Math.exp(-dt * 0.9);
    A[49 * 4] = this.lit.x; A[49 * 4 + 1] = this.lit.y; A[49 * 4 + 2] = this.lit.z; A[49 * 4 + 3] = this.glow * dark * 0.95;
  }

  dispose() { this.trash.forEach((t) => t.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}

/** x: how deeply cut, y: the flames alone. p in metres from the middle of it */
const CARVING = /* glsl */ `
float skLine(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
float skGroove(float d, float w) { return smoothstep(w, w * 0.45, d); }
vec2 skCarving(vec2 p) {
  float g = 0.0, x = p.x;
  // the hull: a long low curve, both ends lifted, laths across it
  float keel = -0.62 + 0.150 * x * x + 0.012 * x * x * x * x, rail = -0.28 + 0.095 * x * x + 0.010 * x * x * x * x, in0 = step(abs(x), 1.86);
  g = max(g, skGroove(abs(p.y - keel) * 0.93, 0.042) * in0); g = max(g, skGroove(abs(p.y - rail) * 0.95, 0.034) * in0);
  g = max(g, skGroove(abs(fract(x * 2.6 + 0.5) - 0.5) / 2.6, 0.022) * step(keel, p.y) * step(p.y, rail) * in0);
  g = max(g, skGroove(skLine(vec2(abs(x), p.y), vec2(1.84, 0.02), vec2(2.02, 0.34)), 0.036));
  // six at the oars and one to steer
  for (int i = 0; i < 6; i++) {
    float cx = -1.18 + 0.44 * float(i), by = -0.24 + 0.095 * cx * cx;
    if (abs(x - cx) > 0.75) continue;
    vec2 hip = vec2(cx, by), neck = vec2(cx - 0.10, by + 0.34);
    g = max(g, skGroove(skLine(p, hip, neck), 0.040)); g = max(g, skGroove(abs(length(p - neck - vec2(-0.012, 0.105)) - 0.052), 0.026));
    g = max(g, skGroove(skLine(p, neck - vec2(0.0, 0.06), vec2(cx + 0.17, by + 0.14)), 0.026));
    g = max(g, skGroove(skLine(p, vec2(cx + 0.17, by + 0.14), vec2(cx - 0.24, -1.00)), 0.024)); g = max(g, skGroove(skLine(p, vec2(cx - 0.20, -0.90), vec2(cx - 0.25, -1.03)), 0.046));
  }
  { vec2 s = vec2(1.62, -0.02); g = max(g, skGroove(skLine(p, s, s + vec2(0.03, 0.40)), 0.042)); g = max(g, skGroove(abs(length(p - s - vec2(0.03, 0.51)) - 0.055), 0.026)); g = max(g, skGroove(skLine(p, s + vec2(0.03, 0.30), vec2(2.05, -0.75)), 0.026)); }
  // the sea under them
  for (int k = 0; k < 2; k++) { float yy = -1.17 - 0.17 * float(k) + 0.055 * (abs(fract(x * 2.3 + 0.5 * float(k)) - 0.5) * 4.0 - 1.0); g = max(g, skGroove(abs(p.y - yy) * 0.80, 0.028) * step(abs(x), 2.25 - 0.3 * float(k))); }
  // cup marks and rings to either side
  { vec2 c = vec2(abs(x) - 2.32, p.y - 0.62); float d = length(c); g = max(g, skGroove(abs(abs(d - 0.17) - 0.075), 0.026)); g = max(g, skGroove(d, 0.055)); }
  // five flames over them
  float fl = 0.0;
  for (int i = 0; i < 5; i++) {
    float k = float(i) - 2.0; vec2 f = p - vec2(k * 0.62, 1.02 - 0.055 * k * k); if (abs(f.x) > 0.3) continue;
    f.x += 0.05 * f.y * (k + 0.6) * step(0.0, f.y) * 2.0; float up = (f.y + 0.17) / 0.46, wide = 0.27 * sqrt(clamp(up, 0.0, 1.0)) * pow(clamp(1.0 - up, 0.0, 1.0), 1.25);
    fl = max(fl, smoothstep(0.022, -0.008, abs(f.x) - wide) * step(0.0, up) * step(up, 1.0));
    g = max(g, skGroove(abs(abs(f.x) - wide - 0.035), 0.018) * step(-0.05, up) * step(up, 1.0) * 0.8);
    g = max(g, skGroove(skLine(f, vec2(-0.09, -0.235), vec2(0.09, -0.235)), 0.028));
  }
  return vec2(g, fl);
}`;
