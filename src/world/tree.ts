import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { shared } from './atmosphere';
import { ATM, HIDE } from './glsl';
import { Builder, Surf } from './build';
import type { Island } from './island';
import { oldThorn } from './wilds';

type V = [number, number, number];

/**
 * The wishing thorn: one old hawthorn on the way from the moor to the cliff, bent by a lifetime of
 * wind, in full blossom and hung with the ribbons of everyone who ever asked it for something.
 */
export class WishingThorn {
  readonly object = new THREE.Group();
  /** Foot of the trunk */
  readonly position = new THREE.Vector3();
  /** Where the trail passes it */
  readonly from = new THREE.Vector3();
  /** Whether the island had room for it */
  stands = false;
  private mats: THREE.Material[] = [];
  private casters?: THREE.Object3D[];

  constructor(ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[]) {
    const r = ctx.rng('world/thorn'), h = island.heightAt, low = ctx.quality === 'low', shadows = !low;
    const s = island.sites, pts = s.paths.find((p) => p.to === 'launch')!.points;

    // the best stage beside the trail: high, level, nothing else near
    let best = -1e9;
    for (let i = Math.floor(pts.length * 0.5); i < pts.length * 0.88; i++) for (const sd of [-1, 1]) for (const d of [5, 6.5, 8]) {
      const a = pts[i - 1], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const x = pts[i].x - ((b.z - a.z) / l) * d * sd, z = pts[i].z + ((b.x - a.x) / l) * d * sd, y = h(x, z);
      const near = (p: { x: number; z: number }, q: number) => Math.hypot(p.x - x, p.z - z) < q;
      if (island.pathAt(x, z) > 0.05 || island.pitchAt(x, z) < 12 || island.fieldAt(x, z) < 5 || island.ruins.some((q) => near(q.position, q.radius + 6)) || s.braziers.some((q) => near(q.bowl, 11))
        || s.pages.some((q) => near(q.position, 8)) || s.shards.some((q) => near(q.position, 7)) || near(s.launch.position, 26)) continue;
      let ring = 0;
      for (let k = 0; k < 8; k++) ring += h(x + 26 * Math.cos(k * 0.785), z + 26 * Math.sin(k * 0.785)) / 8;
      const v = (y - ring) * 0.7 - island.slopeAt(x, z) * 9 - Math.abs(y - pts[i].y) * 0.8 - (colliders.some((c) => near(c, 3)) ? 4 : 0);
      if (v > best) { best = v; this.position.set(x, y, z); this.from.set(pts[i].x, pts[i].y, pts[i].z); }
    }
    if (best < -1e8) return;
    const O = this.position;

    this.stands = true;
    // the tree itself grows with the rest of the wood (wilds.ts); here is what people have brought to it
    const b = new Builder(r), hangs = oldThorn(ctx.rng('world/oldthorn'), false).hangs, up = { value: ctx.uniforms.uPlayer.value };
    b.at(O.x, O.y, O.z, 0);
    // a ring of white quartz, as people leave
    for (let k = 0; k < 19; k++) {
      const a = (k / 19) * 6.283, q = 3.3 + r() * 0.25, x = Math.cos(a) * q, z = Math.sin(a) * q, w = 0.26 + r() * 0.24;
      if (island.pathAt(O.x + x, O.z + z) > 0.3) continue;
      b.set(Surf.Stone, 0xf2eee6); b.rock(x, h(O.x + x, O.z + z) - O.y - 0.10, z, w, w * 0.62, w * 0.85);
    }
    this.object.add(b.mesh(built, shadows));
    colliders.push({ kind: 'cylinder', x: O.x, z: O.z, r: 0.45, y0: O.y - 1, y1: O.y + 2.4 });

    // ---- a drift of petals fallen beneath it
    const n = low ? 300 : ctx.quality === 'medium' ? 1000 : 2600, at = new Float32Array(n * 4), hue = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, q = 0.6 + Math.sqrt(r()) * 5.6, x = O.x + 1.4 + Math.cos(a) * q, z = O.z + Math.sin(a) * q;
      at.set([x, h(x, z) + 0.02, z, 0.012 + r() * 0.012], i * 4); hue[i] = r();
    }
    const tri: number[] = [];
    for (let k = 0; k < 4; k++) {
      // four leaning petals make a clump that reads from every side
      const a = k * 1.571 + 0.4, c = Math.cos(a), q = Math.sin(a), y = k % 2 ? 0.5 : -0.1;
      tri.push(0, -0.15, 0, c * 1.0 - q * 0.62, y, q * 1.0 + c * 0.62, c * 1.0 + q * 0.62, y + 0.35, q * 1.0 - c * 0.62);
    }
    const bg = new THREE.InstancedBufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    bg.setAttribute('normal', new THREE.Float32BufferAttribute(tri.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // without one, three.js shades it flat
    bg.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
    bg.setAttribute('aHue', new THREE.InstancedBufferAttribute(hue, 1));
    bg.instanceCount = n;
    const bm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    bm.customProgramCacheKey = () => 'blossom';
    bm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aAt; attribute float aHue; varying vec3 vCol;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0); vCol = mix(vec3(0.94, 0.90, 0.85), vec3(0.98, 0.78, 0.78), fract(aHue * 7.0) * 0.6);')
        .replace('#include <begin_vertex>', /* glsl */ `
          float ang = aHue * 40.0, ca = cos(ang), sa = sin(ang);
          vec3 q = position * vec3(aAt.w, aAt.w * 0.15, aAt.w), transformed = aAt.xyz + vec3(q.x * ca - q.z * sa, q.y, q.x * sa + q.z * ca);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCol;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    this.mats.push(bm);
    const blossom = new THREE.Mesh(bg, bm);
    blossom.frustumCulled = false;
    this.object.add(blossom);

    // ---- ribbons, streaming with the wind
    const R = low ? 34 : 88, SEG = 8, rp: number[] = [], ra: number[] = [], rc: number[] = [], rs: number[] = [];
    const dye = [0xc8322e, 0xe08a1e, 0xf0cf4a, 0x2f8f83, 0x2b5fa8, 0x7a3f98, 0xe9e2d2, 0xd35b86].map((c) => new THREE.Color(c));
    for (let i = 0; i < R && hangs.length; i++) {
      const p = hangs[Math.floor(r() * hangs.length)], L = 0.7 + r() * 1.5, w = 0.035 + r() * 0.035, c = dye[Math.floor(r() * dye.length)], ph = r() * 6.28;
      for (let k = 0; k < SEG; k++) for (const [e, u] of [[-1, k], [1, k], [1, k + 1], [-1, k], [1, k + 1], [-1, k + 1]]) {
        rp.push(O.x + p[0], O.y + p[1], O.z + p[2]); ra.push(u / SEG, e * w, L, ph); rc.push(c.r, c.g, c.b); rs.push(0, 1, 0);
      }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('normal', new THREE.Float32BufferAttribute(rs, 3));
    rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); rg.setAttribute('aRib', new THREE.Float32BufferAttribute(ra, 4));
    const rm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    rm.customProgramCacheKey = () => 'ribbon';
    rm.onBeforeCompile = (sh) => {
      sh.uniforms.uPlayer = up;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${ATM}\nattribute vec4 aRib; varying vec3 vRag;`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          // a strip of cloth: its width always lies across its length, and it turns slowly over as it streams
          float u = aRib.x, pw = min(1.4, aWindPow + 0.12), lift = clamp(pw * 0.95 * (0.7 + 0.6 * fract(aRib.w * 3.7)), 0.08, 0.92);
          vec2 wd = normalize(aWindDir + 1e-3); vec3 sd = vec3(-wd.y, 0.0, wd.x);
          float t = aTime * (2.6 + 2.4 * pw) - u * 5.5 + aRib.w;
          vec3 along = normalize(vec3(wd.x * lift, -(1.05 - lift), wd.y * lift)), wide = normalize(cross(along, sd));
          vec3 slope = along * aRib.z + sd * (sin(t) - u * 5.5 * cos(t)) * 0.16 * (0.4 + pw) + wide * (sin(t * 1.3 + 1.0) - u * 7.1 * cos(t * 1.3 + 1.0)) * 0.10 * pw;
          float turn = aRib.w * 5.0 + (u * 2.2 + 0.5 * sin(aTime * 0.7 + aRib.w)) * (fract(aRib.w * 1.9) - 0.5) * 2.0;
          vec3 way = normalize(slope), side0 = normalize(cross(way, sd)), side = side0 * cos(turn) + cross(way, side0) * sin(turn);
          vec3 objectNormal = cross(way, side); vRag = vec3(aRib.y, u * aRib.z, aRib.w);`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed = position + along * u * aRib.z + sd * sin(t) * 0.16 * u * (0.4 + pw) + wide * sin(t * 1.3 + 1.0) * 0.10 * u * pw;
          transformed += side * aRib.y * (0.55 + 0.45 * smoothstep(0.0, 0.16, u));`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform vec3 uPlayer; varying vec3 vRag;\n${HIDE}\nvoid main() {`)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          if (skHide(vec2(0.9, 0.45), vec2(2.3, 1.4)) > skGrain()) discard;
          // rags tied years apart: some still bright, most washed out by rain and salt, woven, and darker where they have been wet
          { float age = fract(vRag.z * 7.13), eye = length(vViewPosition); vec2 th = vRag.xy * 420.0, aw = fwidth(th);
            float g = dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)), weave = sin(th.x) * sin(th.y) * smoothstep(1.6, 0.5, max(aw.x, aw.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(g) * vec3(1.05, 1.0, 0.92) + 0.05, 0.20 + 0.55 * age) * (0.80 + 0.14 * weave);
            diffuseColor.rgb *= 0.86 + 0.14 * sin(vRag.y * 9.0 + vRag.z * 3.0) * sin(vRag.x * 60.0 + vRag.z); }`)
        .replace('#include <opaque_fragment>', `{ vec3 wn = (vec4(normalize(vNormal), 0.0) * viewMatrix).xyz; outgoingLight += diffuseColor.rgb * aSunCol * skSun * 0.20 * abs(dot(wn, aSunDir)); }\n#include <opaque_fragment>`);
    };
    this.mats.push(rm);
    const ribbons = new THREE.Mesh(rg, rm);
    ribbons.frustumCulled = false;
    this.object.add(ribbons);

    // ---- petals on the air
    const P = low ? 50 : 170, seed = new Float32Array(P * 4).map(() => r());
    const petal: number[] = []; // a small cupped oval, narrower at the stalk
    for (let k = 0; k < 7; k++) { petal.push(0, 0, 0); for (const j of [k, k + 1]) { const a = (j / 7) * 6.283; petal.push(Math.sin(a) * 0.62 * (1 + 0.25 * Math.cos(a)), 0.28, Math.cos(a)); } }
    const pg = new THREE.InstancedBufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(petal, 3));
    pg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    pg.instanceCount = P;
    const pm = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...shared, uFoot: { value: O } },
      vertexShader: /* glsl */ `${ATM}\nattribute vec4 aSeed; uniform vec3 uFoot; varying float vB; varying vec3 vP;
        void main() {
          float life = 5.0 + 5.0 * aSeed.w, t = fract(aTime / life + aSeed.z), s = t * life, pw = 0.25 + aWindPow;
          vec3 p = uFoot + vec3(1.8 + (aSeed.x - 0.5) * 6.5, 2.4 + aSeed.y * 3.4, (aSeed.z * 7.0 - floor(aSeed.z * 7.0) - 0.5) * 6.0);
          p.xz += aWindDir * pw * s * 1.7 + vec2(sin(s * 1.7 + aSeed.x * 30.0), cos(s * 1.4 + aSeed.y * 30.0)) * 0.55;
          p.y += -s * 0.42 + sin(s * 2.1 + aSeed.w * 20.0) * 0.28;
          float a = s * (2.0 + 3.0 * aSeed.x) + aSeed.y * 9.0, c = cos(a), q = sin(a);
          vec3 o = position * 0.026 * smoothstep(0.5, 1.6, distance(p, cameraPosition)) * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.9, t);
          o = vec3(o.x * c - o.y * q, o.x * q + o.y * c, o.z); o = vec3(o.x, o.y * c - o.z * q, o.y * q + o.z * c);
          vB = 0.75 + 0.25 * c; vP = p + o;
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `${ATM}\nvarying float vB; varying vec3 vP;
        void main() {
          vec3 c = vec3(0.98, 0.80, 0.80) * (aAmbSky * 0.8 + aSunCol * 0.34) * vB;
          vec4 hz = skHaze(cameraPosition, vP);
          gl_FragColor = vec4(mix(c, hz.rgb, hz.w), 1.0);
        }`,
    });
    this.mats.push(pm);
    const petals = new THREE.Mesh(pg, pm);
    petals.frustumCulled = false;
    this.object.add(petals);
    this.object.name = 'thorn';
  }

  /** Too small to matter from far off, except as a pale shape on the hill */
  update(cam: THREE.Vector3) {
    const k = this.object.children, d = cam.distanceTo(this.position);
    if (!this.casters) this.casters = k.filter((m) => m.castShadow);
    for (const m of this.casters) m.castShadow = d < 100;
    if (k.length > 3) { k[2].visible = d < 170; k[3].visible = d < 60; }
  }
  dispose() { this.mats.forEach((m) => m.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
