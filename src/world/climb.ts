import * as THREE from 'three';
import type { Collider, Ctx, GameState } from '../core/types';
import { shared } from './atmosphere';
import { Builder, Surf } from './build';
import { ATM } from './glsl';
import type { Island } from './island';

/**
 * The last climb. Small lamps on cairns wake one by one as you pass, so the way you came stays drawn
 * on the dark below you; and halfway up stands the Old Eye, the first great lens, which breaks every
 * beam that crosses it into colour.
 */
export class Climb {
  readonly object = new THREE.Group();
  /** Middle of the old lens, and the way it faces */
  readonly eye = new THREE.Vector3();
  eyeYaw = 0;
  private lamps: { x: number; z: number; on: number; lit: boolean }[] = [];
  private on: THREE.InstancedBufferAttribute;
  private onPool: THREE.InstancedBufferAttribute;
  private flash = { value: 0 };
  private mats: THREE.Material[] = [];

  constructor(private ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[]) {
    const r = ctx.rng('world/climb'), h = island.heightAt, low = ctx.quality === 'low';
    const s = island.sites, pts = s.paths.find((p) => p.to === 'summit')!.points, b = new Builder(r);
    const side = (i: number) => {
      const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(c.x - a.x, c.z - a.z) || 1;
      return { x: pts[i].x, z: pts[i].z, sx: -(c.z - a.z) / l, sz: (c.x - a.x) / l, yaw: Math.atan2(c.x - a.x, c.z - a.z) };
    };
    const near = (x: number, z: number, q: number) => s.braziers.some((p) => Math.hypot(p.bowl.x - x, p.bowl.z - z) < q) || s.pages.some((p) => Math.hypot(p.position.x - x, p.position.z - z) < q * 0.6)
      || colliders.some((c) => Math.hypot(c.x - x, c.z - z) < (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r) + 0.7);

    // ---- the Old Eye: where the trail is straight and level enough, over half way up
    let at = -1, best = -1e9;
    for (let i = Math.floor(pts.length * 0.52); i < pts.length * 0.86; i++) {
      const p = side(i), y = h(p.x, p.z);
      if (near(p.x, p.z, 11) || near(p.x + p.sx * 2.7, p.z + p.sz * 2.7, 6) || near(p.x - p.sx * 2.7, p.z - p.sz * 2.7, 6)) continue;
      const roll = Math.abs(h(p.x + p.sx * 2.7, p.z + p.sz * 2.7) - y) + Math.abs(h(p.x - p.sx * 2.7, p.z - p.sz * 2.7) - y);
      const q = side(Math.min(pts.length - 1, i + 2)), o = side(Math.max(0, i - 2)), turn = Math.abs(Math.sin((q.yaw - o.yaw) / 2));
      const v = -roll * 1.2 - turn * 5 + (y > 60 ? 1 : 0);
      if (v > best) { best = v; at = i; }
    }
    const E = at < 0 ? null : side(at);
    if (E) {
      const y = h(E.x, E.z), R = 2.72, cy = 2.15;
      this.eye.set(E.x, y + cy, E.z); this.eyeYaw = E.yaw;
      b.at(E.x, y, E.z, E.yaw);
      const ring = (rad: number, thick: number, z: number, hex: number, n: number) => {
        b.set(Surf.Metal, hex);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * 6.28319, c = ((k + 1.06) / n) * 6.28319;
          b.bar([Math.sin(a) * rad, cy + Math.cos(a) * rad, z], [Math.sin(c) * rad, cy + Math.cos(c) * rad, z], thick, 6);
        }
      };
      ring(R, 0.13, 0, 0x6d5a34, low ? 22 : 40); ring(1.74, 0.06, 0, 0x7d6a40, low ? 18 : 32);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.28319 + 0.39; b.bar([Math.sin(a) * 1.74, cy + Math.cos(a) * 1.74, 0], [Math.sin(a) * R, cy + Math.cos(a) * R, 0], 0.045, 5); }
      // stone feet hold it upright
      for (const q of [-1, 1]) {
        const gx = q * 2.85, wx = E.x + Math.cos(E.yaw) * gx, wz = E.z - Math.sin(E.yaw) * gx, g = h(wx, wz) - y;
        b.set(Surf.Stone, 0x9a958b);
        b.box(gx, g - 0.6, 0, 1.0, 1.5, 1.35, { round: true, jit: 0.07 }); b.box(gx + q * 0.1, g + 0.85, 0, 0.8, 0.75, 1.05, { round: true, jit: 0.1 }); b.box(gx + q * 0.12, g + 1.55, 0, 0.6, 0.55, 0.8, { round: true, jit: 0.12 });
        colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.62, y0: y - 2, y1: y + 2.4 });
      }
      // glass: prism rings between the two frames, open in the middle to walk through
      const N = low ? 48 : 96, gp: number[] = [], ga: number[] = [];
      const c = Math.cos(E.yaw), q = Math.sin(E.yaw);
      for (let k = 0; k < N; k++) for (const [j, u] of [[k, 0], [k + 1, 0], [k + 1, 1], [k, 0], [k + 1, 1], [k, 1]]) {
        const a = (j / N) * 6.28319, rad = 1.76 + u * (R - 1.84), lx = Math.sin(a) * rad;
        gp.push(E.x + lx * c, y + cy + Math.cos(a) * rad, E.z - lx * q); ga.push(u, a);
      }
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('aAt', new THREE.Float32BufferAttribute(ga, 2));
      const gm = new THREE.ShaderMaterial({
        transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { ...shared, uFlash: this.flash, uN: { value: new THREE.Vector3(q, 0, c) } },
        vertexShader: 'attribute vec2 aAt; varying vec2 vAt; varying vec3 vP; void main() { vAt = aAt; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `${ATM}\nvarying vec2 vAt; varying vec3 vP; uniform float uFlash; uniform vec3 uN;
          vec3 hue(float t) { return clamp(abs(fract(t + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
          void main() {
            vec3 v = normalize(vP - cameraPosition);
            float w = vAt.x * 6.0, fw = fwidth(w), e = abs(fract(w) - 0.5) * 2.0;
            float edge = smoothstep(1.0 - max(0.22, fw * 2.5), 1.0, e);
            float slope = fract(w) - 0.5;
            vec3 n = normalize(uN * sign(-dot(v, uN)) + vec3(sin(vAt.y) * uN.z, cos(vAt.y), -sin(vAt.y) * uN.x) * slope * 1.1);
            vec3 sky = skAir(normalize(reflect(v, n) + vec3(0.0, 0.15, 0.0)));
            float f = pow(max(1.0 - abs(dot(v, n)), 0.0), 2.0);
            // each prism throws its own little spectrum, sliding as you move
            vec3 sp = hue(slope * 0.9 + dot(v, vec3(3.1, 1.7, 2.3)) * 0.7 + vAt.y * 0.16);
            vec3 c = sky * (0.10 + 0.45 * f + 0.6 * edge) + sp * (0.05 + 0.10 * edge + uFlash * (0.65 + 1.5 * edge));
            c += vec3(1.0, 0.85, 0.6) * uFlash * uFlash * edge * 2.5;
            float a = clamp(0.10 + 0.30 * f + 0.35 * edge + 0.2 * uFlash, 0.0, 0.8), hz = skHaze(cameraPosition, vP).w;
            gl_FragColor = vec4(c * (1.0 - hz), a * (1.0 - hz));
          }`,
      });
      this.mats.push(gm);
      const glass = new THREE.Mesh(gg, gm);
      glass.renderOrder = 19;
      this.object.add(glass);
      // the colours it throws on the ground, uphill
      const fp: number[] = [], fa: number[] = [], nx = low ? 10 : 18, nz = low ? 8 : 14;
      const G = (i: number, j: number) => {
        const u = i / nx - 0.5, t = j / nz, d = 0.8 + t * 11, w = u * (2.4 + d * 0.72), x = E.x + q * d + c * w, z = E.z + c * d - q * w;
        fp.push(x, h(x, z) + 0.07 + d * 0.004, z); fa.push(u, t);
      };
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { G(i, j); G(i, j + 1); G(i + 1, j); G(i + 1, j); G(i, j + 1); G(i + 1, j + 1); }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('aAt', new THREE.Float32BufferAttribute(fa, 2));
      const fm = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
        uniforms: { ...shared, uFlash: this.flash, tNoise: shared.tNoise },
        vertexShader: 'attribute vec2 aAt; varying vec2 vAt; varying vec3 vP; void main() { vAt = aAt; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `${ATM}\nvarying vec2 vAt; varying vec3 vP; uniform float uFlash; uniform sampler2D tNoise;
          vec3 hue(float t) { return clamp(abs(fract(t + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
          void main() {
            float r = length(vec2(vAt.x * 2.0, vAt.y * 0.9)), band = r * 3.2;
            float arc = pow(0.5 + 0.5 * cos(band * 6.28), 2.0), n = texture2D(tNoise, vP.xz * 0.35).g;
            float m = smoothstep(1.0, 0.7, abs(vAt.x) * 2.0) * smoothstep(0.0, 0.08, vAt.y) * smoothstep(1.0, 0.35, vAt.y);
            gl_FragColor = vec4(hue(band * 0.95 + 0.02) * arc * m * (0.5 + 0.8 * n) * (0.03 * aNight + uFlash * 0.42) * (1.0 - skHaze(cameraPosition, vP).w), 1.0);
          }`,
      });
      this.mats.push(fm);
      const fan = new THREE.Mesh(fg, fm);
      fan.renderOrder = 18;
      this.object.add(fan);
    }

    // ---- the lamps, alternating sides, closer together higher up
    const glow: number[] = [];
    let run = 0, next = 14, sd = 1;
    for (let i = 1; i < pts.length - 2; i++) {
      run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      if (run < next) continue;
      const p = side(i), t = i / pts.length;
      for (const q of [sd, -sd]) {
        const x = p.x + p.sx * q * 2.7, z = p.z + p.sz * q * 2.7;
        if (near(x, z, 5) || (E && Math.hypot(E.x - x, E.z - z) < 4.5) || island.slopeAt(x, z) > 0.8) continue;
        const y = h(x, z);
        b.at(x, y, z, r() * 6.28);
        b.set(Surf.Stone, 0x8f8b84);
        b.box(0, -0.25, 0, 0.62, 0.45, 0.56, { round: true, jit: 0.14 }); b.box(0.02, 0.18, 0, 0.46, 0.22, 0.42, { round: true, jit: 0.14, turn: 0.5 }); b.box(0, 0.38, 0.01, 0.34, 0.16, 0.32, { round: true, jit: 0.14, turn: 1.1 });
        b.set(Surf.Metal, 0x3a342c);
        b.lathe(0, 0, [[0.10, 0.53], [0.10, 0.57], [0.0, 0.575]], 8); b.lathe(0, 0, [[0.11, 0.80], [0.05, 0.88], [0.0, 0.93]], 8);
        for (let k = 0; k < 4; k++) { const a = k * 1.571; b.bar([Math.sin(a) * 0.088, 0.56, Math.cos(a) * 0.088], [Math.sin(a) * 0.088, 0.81, Math.cos(a) * 0.088], 0.009, 3); }
        this.lamps.push({ x, z, on: 0, lit: false });
        glow.push(x, y + 0.68, z, r());
        next = run + 15 - 5 * t; sd = -q;
        break;
      }
    }
    this.object.add(b.mesh(built, !low));
    const n = this.lamps.length, quad = new THREE.PlaneGeometry(2, 2), hg = new THREE.InstancedBufferGeometry();
    hg.setAttribute('position', quad.getAttribute('position')); hg.setIndex(quad.getIndex());
    hg.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(glow), 4));
    this.on = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.on.setUsage(THREE.DynamicDrawUsage);
    hg.setAttribute('aOn', this.on); hg.instanceCount = n;
    const hm = new THREE.ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `${ATM}\nattribute vec4 aPos; attribute float aOn; varying vec2 vQ; varying float vI;
        void main() {
          vQ = position.xy;
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          float d = length(mv.xyz), size = max(1.5, d * 0.014);
          mv.xyz += normalize(-mv.xyz) * min(0.25, d * 0.3);
          mv.xy += position.xy * size * step(0.004, aOn);
          float fl = 0.88 + 0.12 * sin(aTime * 7.0 + aPos.w * 40.0) * sin(aTime * 4.1 + aPos.w * 17.0);
          vI = aOn * fl * (1.0 - skHaze(cameraPosition, aPos.xyz).w * 0.7) * (0.35 + 0.65 * aNight);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec2 vQ; varying float vI; void main() { float r = length(vQ), e = max(0.0, 1.0 - r); gl_FragColor = vec4((vec3(1.0, 0.55, 0.20) * (0.20 * e * e + 1.1 * pow(e, 6.0)) + vec3(1.0, 0.84, 0.55) * 5.0 * smoothstep(0.10, 0.03, r)) * vI, 1.0); }',
    });
    this.mats.push(hm);
    const halo = new THREE.Mesh(hg, hm);
    halo.frustumCulled = false; halo.renderOrder = 31;
    this.object.add(halo);

    // warm light on the ground round each lamp, laid over the real slope
    const pp: number[] = [], pr: number[] = [], SEG = low ? 8 : 12, RINGS = [0, 1.2, 2.6, 4.2];
    for (const l of this.lamps) for (let k = 1; k < RINGS.length; k++) for (let j = 0; j < SEG; j++) {
      const V = (q: number, m: number) => { const a = (m / SEG) * 6.28319, x = l.x + Math.sin(a) * RINGS[q], z = l.z + Math.cos(a) * RINGS[q]; pp.push(x, h(x, z) + 0.06, z); pr.push(RINGS[q] / 4.2); };
      V(k - 1, j); V(k, j); V(k, j + 1); V(k - 1, j); V(k, j + 1); V(k - 1, j + 1);
    }
    const pg = new THREE.BufferGeometry(), per = (RINGS.length - 1) * SEG * 6;
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('aR', new THREE.Float32BufferAttribute(pr, 1));
    this.onPool = new THREE.BufferAttribute(new Float32Array(n * per), 1) as unknown as THREE.InstancedBufferAttribute; this.onPool.setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute('aOn', this.onPool);
    const pm = new THREE.ShaderMaterial({
      uniforms: { ...shared, tNoise: shared.tNoise }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      vertexShader: 'attribute float aR, aOn; varying float vR, vOn; varying vec3 vP; void main() { vR = aR; vOn = aOn; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, step(0.004, aOn)); }',
      fragmentShader: /* glsl */ `${ATM}\nuniform sampler2D tNoise; varying float vR, vOn; varying vec3 vP;
        void main() {
          float e = max(0.0, 1.0 - vR), n = 0.55 + 0.9 * texture2D(tNoise, vP.xz * 0.8).a;
          gl_FragColor = vec4(vec3(0.42, 0.20, 0.055) * e * e * n * vOn * (0.08 + 0.75 * aNight) * (1.0 - skHaze(cameraPosition, vP).w), 1.0);
        }`,
    });
    this.mats.push(pm);
    const pool = new THREE.Mesh(pg, pm);
    pool.frustumCulled = false; pool.renderOrder = 17;
    this.object.add(pool);
    this.per = per;
    this.object.name = 'climb';
  }
  private per = 0;

  update(dt: number, state: GameState) {
    const p = state.player.position, wake = state.lit >= 4, a = this.on.array as Float32Array, b = this.onPool.array as Float32Array;
    let moved = false;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i], dx = l.x - p.x, dz = l.z - p.z;
      if (!l.lit && ((wake && dx * dx + dz * dz < 64) || state.lit >= 5)) l.lit = true;
      if (l.lit && !wake) l.lit = false; // a new night on the same island
      const to = l.lit ? 1 : 0;
      if (l.on === to) continue;
      l.on = Math.abs(to - l.on) < 0.004 ? to : l.on + (to - l.on) * Math.min(1, dt * 1.6);
      a[i] = l.on; b.fill(l.on, i * this.per, (i + 1) * this.per);
      moved = true;
    }
    if (moved) { this.on.needsUpdate = true; this.onPool.needsUpdate = true; }
    // how squarely any beam meets the old lens
    const A = shared.uAtm.value;
    let f = 0;
    for (let i = 0; i < 5; i++) {
      const o = (11 + i) * 4, d = (16 + i) * 4;
      if (A[o + 3] < 0.01) continue;
      const x = this.eye.x - A[o], y = this.eye.y - A[o + 1], z = this.eye.z - A[o + 2], l = Math.hypot(x, y, z) || 1;
      // height is forgiven: the beams pass high over the hill
      const h1 = Math.hypot(x, z) || 1, h2 = Math.hypot(A[d], A[d + 2]) || 1;
      const c = (x * A[d] + z * A[d + 2]) / (h1 * h2);
      if (c > 0.9) f = Math.max(f, Math.exp((c - 1) * 110) * A[o + 3] * Math.min(1, 900 / (l + 500)));
    }
    this.flash.value += (f - this.flash.value) * Math.min(1, dt * 5);
    void this.ctx;
  }
  dispose() { this.mats.forEach((m) => m.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
