import * as THREE from 'three';
import type { Collider, Ctx } from '../core/types';
import { shared } from './atmosphere';
import { ATM } from './glsl';
import { Builder, Surf } from './build';
import type { Island } from './island';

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

    // ---- trunk and limbs, every twig leaning away from the sea (inland, +x)
    const b = new Builder(r);
    b.at(O.x, O.y, O.z, 0);
    const tips: V[] = [], hangs: V[] = [];
    const LEAN: V = [0.92, 0.1, 0.22];
    const norm = (v: V): V => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const limb = (p: V, d: V, len: number, rad: number, depth: number) => {
      const seg = depth > 3 ? 4 : 3;
      let q = p, e = d, rr = rad;
      for (let k = 0; k < seg; k++) {
        const w = depth > 4 ? 0.16 : 0.24, up = depth > 4 ? 0.10 : 0.02;
        e = norm([e[0] + LEAN[0] * w + (r() - 0.5) * 0.55, e[1] + up + (r() - 0.5) * 0.42, e[2] + LEAN[2] * w + (r() - 0.5) * 0.55]);
        const n: V = [q[0] + (e[0] * len) / seg, q[1] + (e[1] * len) / seg, q[2] + (e[2] * len) / seg], r2 = rr * 0.86;
        b.set(Surf.Wood, depth > 3 ? 0x6e6152 : 0x5a4d42);
        b.bar(q, n, rr, depth > 3 ? 8 : depth > 1 ? 5 : 3, r2);
        if (depth <= 2) { tips.push(n); if (depth === 2 && n[1] > 1.9) hangs.push(n); }
        q = n; rr = r2;
      }
      if (depth <= 1) return;
      const kids = depth > 4 ? 4 : low ? 2 : 3;
      for (let k = 0; k < kids; k++) {
        const a = (k / kids) * 6.283 + r() * 1.4, o = 0.62 + r() * 0.35;
        limb(q, norm([e[0] + Math.cos(a) * o, e[1] + 0.12 + r() * 0.2, e[2] + Math.sin(a) * o]), len * (0.66 + r() * 0.16), rr * (0.62 + r() * 0.12), depth - 1);
      }
    };
    limb([0, -0.4, 0], norm([0.12, 1, 0.05]), 2.5, 0.33, 5);
    for (let k = 0; k < 6; k++) { const a = k * 1.05 + r(); b.set(Surf.Wood, 0x5a4d42); b.bar([Math.cos(a) * 0.12, 0.42, Math.sin(a) * 0.12], [Math.cos(a) * 0.95, h(O.x + Math.cos(a) * 0.95, O.z + Math.sin(a) * 0.95) - O.y - 0.1, Math.sin(a) * 0.95], 0.17, 5, 0.06); }
    // a ring of white quartz, as people leave
    for (let k = 0; k < 19; k++) {
      const a = (k / 19) * 6.283, q = 3.3 + r() * 0.25, x = Math.cos(a) * q, z = Math.sin(a) * q, w = 0.26 + r() * 0.24;
      if (island.pathAt(O.x + x, O.z + z) > 0.3) continue;
      b.set(Surf.Paint, 0xe6e0d6); b.rock(x, h(O.x + x, O.z + z) - O.y - 0.06, z, w, w * 0.8, w);
    }
    this.object.add(b.mesh(built, shadows));
    colliders.push({ kind: 'cylinder', x: O.x, z: O.z, r: 0.45, y0: O.y - 1, y1: O.y + 2.4 });

    // ---- blossom: clumps of small petals on the twigs, and a drift of them fallen beneath
    const n = low ? 1100 : ctx.quality === 'medium' ? 3800 : 9200, at = new Float32Array(n * 4), hue = new Float32Array(n * 2);
    const fallen = Math.round(n * 0.26);
    for (let i = 0; i < n; i++) {
      if (i < fallen) {
        const a = r() * 6.283, q = 0.6 + Math.sqrt(r()) * 5.6, x = O.x + 1.4 + Math.cos(a) * q, z = O.z + Math.sin(a) * q;
        at.set([x, h(x, z) + 0.02, z, 0.018 + r() * 0.018], i * 4); hue.set([0.2 + r() * 0.5, 0], i * 2);
      } else {
        const t = tips[Math.floor(r() * tips.length)], g = 0.42;
        at.set([O.x + t[0] + (r() - 0.5) * g, O.y + t[1] + (r() - 0.35) * g * 0.8, O.z + t[2] + (r() - 0.5) * g, (low ? 0.16 : 0.07) + r() * 0.065], i * 4);
        hue.set([r(), 1], i * 2);
      }
    }
    const tri: number[] = [];
    for (let k = 0; k < 4; k++) {
      // four leaning petals make a clump that reads from every side
      const a = k * 1.571 + 0.4, c = Math.cos(a), q = Math.sin(a), y = k % 2 ? 0.5 : -0.1;
      tri.push(0, -0.15, 0, c * 1.0 - q * 0.62, y, q * 1.0 + c * 0.62, c * 1.0 + q * 0.62, y + 0.35, q * 1.0 - c * 0.62);
    }
    const bg = new THREE.InstancedBufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    bg.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
    bg.setAttribute('aHue', new THREE.InstancedBufferAttribute(hue, 2));
    bg.instanceCount = n;
    const bm = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    bm.customProgramCacheKey = () => 'blossom';
    bm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${ATM}\nattribute vec4 aAt; attribute vec2 aHue; varying vec3 vCol, vNrm; uniform vec3 uFoot;`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          vec3 out0 = normalize(aAt.xyz - (uFoot + vec3(1.8, 3.4, 0.4)));
          vec3 objectNormal = normalize(mix(vec3(0.0, 1.0, 0.0), out0 + vec3(0.0, 0.35, 0.0), aHue.y));
          vNrm = normalMatrix * objectNormal;
          float deep = mix(1.0, smoothstep(0.3, 2.6, length(aAt.xyz - (uFoot + vec3(1.8, 3.4, 0.4)))), aHue.y);
          vCol = aHue.x < 0.62 ? mix(vec3(0.94, 0.88, 0.84), vec3(1.0, 0.72, 0.76), fract(aHue.x * 7.0) * 0.7) : aHue.x < 0.80 ? vec3(0.90, 0.46, 0.56) : vec3(0.19, 0.27, 0.075);
          vCol *= 0.62 + 0.38 * deep;`)
        .replace('#include <begin_vertex>', /* glsl */ `
          float ang = aHue.x * 40.0, ca = cos(ang), sa = sin(ang);
          vec3 q = position * aAt.w; q.y *= mix(0.15, 1.0, aHue.y);
          vec3 transformed = aAt.xyz + vec3(q.x * ca - q.z * sa, q.y, q.x * sa + q.z * ca);
          float up = max(0.0, aAt.y - uFoot.y - 1.5) * aHue.y;
          transformed.xz += (aWindDir * (0.6 + sin(aTime * 1.9 + aAt.x * 0.9)) + vec2(sin(aTime * 5.0 + ang), cos(aTime * 4.3 + ang)) * 0.4) * up * 0.012 * (0.4 + aWindPow);`);
      sh.uniforms.uFoot = { value: O };
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCol, vNrm;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol * mix(1.0, 0.75, aStorm);')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNrm); vec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', /* glsl */ `
          { vec3 tv = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
            outgoingLight += vCol * aSunCol * skSun * pow(max(dot(tv, aSunDir), 0.0), 2.5) * 0.42; }
          #include <opaque_fragment>`);
    };
    this.mats.push(bm);
    const blossom = new THREE.Mesh(bg, bm);
    blossom.frustumCulled = false; blossom.receiveShadow = false;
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
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${ATM}\nattribute vec4 aRib;`)
        .replace('#include <begin_vertex>', /* glsl */ `
          float u = aRib.x, pw = min(1.4, aWindPow + 0.12), lift = clamp(pw * 0.95, 0.12, 0.95);
          vec2 wd = normalize(aWindDir + 1e-3), sd = vec2(-wd.y, wd.x);
          float t = aTime * (2.6 + 2.4 * pw) - u * 5.5 + aRib.w;
          vec3 along = normalize(vec3(wd.x * lift, -(1.05 - lift), wd.y * lift));
          vec3 transformed = position + along * u * aRib.z + vec3(sd.x, 0.0, sd.y) * sin(t) * 0.16 * u * (0.4 + pw) + vec3(0.0, 1.0, 0.0) * (sin(t * 1.3 + 1.0) * 0.12 * u * pw);
          transformed += normalize(vec3(sd.x * 0.5, 1.0, sd.y * 0.5)) * aRib.y * (1.0 - 0.3 * u);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * aSunCol * skSun * 0.10;\n#include <opaque_fragment>`);
    };
    this.mats.push(rm);
    const ribbons = new THREE.Mesh(rg, rm);
    ribbons.frustumCulled = false;
    this.object.add(ribbons);

    // ---- petals on the air
    const P = low ? 50 : 170, seed = new Float32Array(P * 4).map(() => r());
    const pg = new THREE.InstancedBufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -0.6, 1, 0, -0.6, 0, 0.3, 1], 3));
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
          vec3 o = position * 0.05 * smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.9, t);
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
