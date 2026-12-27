import { parcel } from './thrift';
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
  lamps: { x: number; y: number; z: number; on: number; lit: boolean }[] = [];
  private on: THREE.InstancedBufferAttribute;
  private flash = { value: 0 };
  private stones: THREE.Mesh; private heap: THREE.Object3D;
  private mats: THREE.Material[] = [];

  constructor(private ctx: Ctx, island: Island, built: THREE.Material, colliders: Collider[]) {
    const r = ctx.rng('world/climb'), h = island.heightAt, low = ctx.quality === 'low';
    const s = island.sites, pts = s.paths.find((p) => p.to === 'summit')!.points, b = new Builder(r, ctx.quality === 'low');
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
      // one bay of the rim has broken away, and lies in the heather where it fell
      const GAP0 = 0.42, GAP1 = 1.15, gap = (a: number) => a > GAP0 && a < GAP1;
      const ring = (rad: number, thick: number, hex: number, n: number, broken: boolean) => {
        b.set(Surf.Metal, hex);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * 6.28319, c = ((k + 1.06) / n) * 6.28319;
          if (broken && gap((a + c) / 2)) continue;
          b.bar([Math.sin(a) * rad, cy + Math.cos(a) * rad, 0], [Math.sin(c) * rad, cy + Math.cos(c) * rad, 0], thick, 6);
        }
      };
      ring(R, 0.13, 0x6d5a34, low ? 24 : 44, true); ring(1.74, 0.06, 0x7d6a40, low ? 18 : 32, false);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.28319 + 0.39; b.bar([Math.sin(a) * 1.74, cy + Math.cos(a) * 1.74, 0], [Math.sin(a) * R, cy + Math.cos(a) * R, 0], 0.045, 5); }
      { // the fallen bay
        const fx = 3.9, fz = 1.7, lay = (a: number, rad: number, up: number): [number, number, number] => {
          const u = Math.sin(a - 0.8) * rad, v = Math.cos(a - 0.8) * rad - 2.2, x = fx + u * 0.8 + v * 0.55, z = fz + v * 0.8 - u * 0.55;
          return [x, h(E.x + Math.cos(E.yaw) * x + Math.sin(E.yaw) * z, E.z - Math.sin(E.yaw) * x + Math.cos(E.yaw) * z) - y + up, z];
        };
        b.set(Surf.Metal, 0x64532f);
        for (let k = 0; k < 6; k++) b.bar(lay(GAP0 + k * 0.12, R, 0.03 * k - 0.04), lay(GAP0 + (k + 1.05) * 0.12, R, 0.03 * k - 0.01), 0.13, 6);
        for (const k of [1.2, 3.4]) b.bar(lay(GAP0 + k * 0.12, R, 0.03 * k), lay(GAP0 + k * 0.12, 1.95 + r() * 0.2, 0.05), 0.045, 5);
      }
      // stone feet hold it upright
      for (const q of [-1, 1]) {
        const gx = q * 2.85, wx = E.x + Math.cos(E.yaw) * gx, wz = E.z - Math.sin(E.yaw) * gx, g = h(wx, wz) - y;
        // broken masonry: rough courses that step in as they rise, no two stones alike
        const tall = q < 0 ? 7 : 5;
        for (let c = 0; c < tall; c++) {
          const t = c / tall, half = 0.72 - 0.34 * t, deep = 0.82 - 0.36 * t, yy = g - 0.35 + c * 0.33;
          for (const zz of [-1, 0, 1]) {
            if (c === tall - 1 && r() < 0.45) continue;
            let u = -half + r() * 0.12;
            while (u < half - 0.12) {
              const w = Math.min(half - u + 0.08, 0.30 + r() * 0.42);
              b.set(Surf.Stone, [0x9a958b, 0x8b877f, 0xa49c8c, 0x7f7d79][Math.floor(r() * 4)]);
              b.box(gx + q * 0.10 * t + u + w / 2, yy + (r() - 0.5) * 0.05, zz * deep * 0.62 + (r() - 0.5) * 0.10, w * 1.02, 0.35 + r() * 0.07, deep * 0.66, { round: true, jit: 0.17, turn: (r() - 0.5) * 0.28, roll: (r() - 0.5) * 0.10, tilt: (r() - 0.5) * 0.08, shade: 0.88 + r() * 0.2 });
              u += w;
            }
          }
        }
        for (let k = 0; k < 7; k++) {
          const a = r() * 6.28, d = 1.0 + r() * 0.9, x = gx + q * Math.abs(Math.sin(a)) * d, z = Math.cos(a) * d, w = 0.22 + r() * 0.36;
          const ty = h(E.x + Math.cos(E.yaw) * x + Math.sin(E.yaw) * z, E.z - Math.sin(E.yaw) * x + Math.cos(E.yaw) * z) - y;
          if (k % 2) b.rock(x, ty - 0.08, z, w * 1.3, w, w * 1.1, 0.85 + r() * 0.2); else b.box(x, ty - 0.08, z, w * 1.3, w * 0.8, w, { round: true, jit: 0.2, turn: r() * 6, tilt: (r() - 0.5) * 0.6, roll: (r() - 0.5) * 0.6 });
        }
        colliders.push({ kind: 'cylinder', x: wx, z: wz, r: 0.62, y0: y - 2, y1: y + 2.4 });
      }
      // glass: prism rings between the two frames, open in the middle to walk through
      const N = low ? 48 : 96, gp: number[] = [], ga: number[] = [];
      const c = Math.cos(E.yaw), q = Math.sin(E.yaw);
      for (let k = 0; k < N; k++) for (const [j, u] of [[k, 0], [k + 1, 0], [k + 1, 1], [k, 0], [k + 1, 1], [k, 1]]) {
        // jagged where the rim broke
        const a = (j / N) * 6.28319, whole = gap(a) ? 0.16 + 0.55 * Math.abs(Math.sin(j * 12.9898) * 43.7 % 1) : 1, rad = 1.76 + u * whole * (R - 1.84), lx = Math.sin(a) * rad;
        gp.push(E.x + lx * c, y + cy + Math.cos(a) * rad, E.z - lx * q); ga.push(u * whole, a);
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
            float lobe = fract(band + 0.5), arc = smoothstep(0.0, 0.22, lobe) * smoothstep(1.0, 0.70, lobe), n = texture2D(tNoise, vP.xz * 0.35).g;
            float m = smoothstep(1.0, 0.7, abs(vAt.x) * 2.0) * smoothstep(0.0, 0.08, vAt.y) * smoothstep(1.0, 0.35, vAt.y);
            gl_FragColor = vec4(hue(0.02 + lobe * 0.80) * arc * m * (0.5 + 0.8 * n) * (0.03 * aNight + uFlash * 0.42) * (1.0 - skHaze(cameraPosition, vP).w), 1.0);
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
        // a heap of field stones, each picked up from beside the path
        for (let k = 0; k < (low ? 3 : 5); k++) { const a = k * (low ? 2.09 : 1.257) + r() * 0.7, q = 0.21 + r() * 0.08; b.set(Surf.Stone, [0x8f8b84, 0x7d7a76, 0xa09786][k % 3]); b.rock(Math.sin(a) * q, -0.09 - r() * 0.05, Math.cos(a) * q, 0.40 + r() * 0.22, 0.30 + r() * 0.14, 0.36 + r() * 0.2, 0.85 + r() * 0.25); }
        for (let k = 0; k < (low ? 1 : 3); k++) { const a = k * 2.09 + r(), q = 0.09 + r() * 0.05; b.rock(Math.sin(a) * q, 0.12 + r() * 0.03, Math.cos(a) * q, 0.34 + r() * 0.12, 0.24 + r() * 0.06, 0.30 + r() * 0.1, 0.9 + r() * 0.2); }
        b.set(Surf.Stone, 0x98938a); b.box(0, 0.315, 0, 0.33, 0.07, 0.30, { round: true, jit: 0.16, turn: r() });
        // a small caged lantern
        const L0 = 0.385;
        b.set(Surf.Metal, 0x2c2822);
        b.lathe(0, 0, [[0.115, L0], [0.125, L0 + 0.035], [0.06, L0 + 0.06], [0, L0 + 0.06]], 8);
        b.lathe(0, 0, [[0.135, L0 + 0.335], [0.13, L0 + 0.355], [0.055, L0 + 0.43], [0.05, L0 + 0.46], [0, L0 + 0.47]], 8);
        for (let k = 0; k < 6; k++) { const a = k * 1.0472; b.bar([Math.sin(a) * 0.10, L0 + 0.03, Math.cos(a) * 0.10], [Math.sin(a) * 0.112, L0 + 0.345, Math.cos(a) * 0.112], 0.0075, 3); }
        if (!low) for (const yy of [0.13, 0.24]) for (let k = 0; k < 6; k++) { const a = k * 1.0472, c = a + 1.0472; b.bar([Math.sin(a) * 0.107, L0 + yy, Math.cos(a) * 0.107], [Math.sin(c) * 0.107, L0 + yy, Math.cos(c) * 0.107], 0.006, 3); }
        if (!low) for (let k = 0; k < 6; k++) { const a = k * 0.5236, c = a + 0.5236, U = (v: number): [number, number, number] => [Math.cos(v) * 0.10, L0 + 0.46 + Math.sin(v) * 0.09, 0]; b.bar(U(a), U(c), 0.006, 3); }
        this.lamps.push({ x, y: y + 0.565, z, on: 0, lit: false });
        glow.push(x, y + 0.565, z, r());
        next = run + 15 - 5 * t; sd = -q;
        break;
      }
    }
    this.stones = b.mesh(built, !low);
    this.stones.geometry.computeBoundingSphere();
    this.object.add((this.heap = ctx.quality === 'low' ? parcel(this.stones, 60) : this.stones));
    const n = this.lamps.length, quad = new THREE.PlaneGeometry(2, 2), hg = new THREE.InstancedBufferGeometry();
    hg.setAttribute('position', quad.getAttribute('position')); hg.setIndex(quad.getIndex());
    // two sheets each: the flame, which the cage crosses, and a soft glow in front of everything
    hg.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array([...glow, ...glow]), 4));
    hg.setAttribute('aFlame', new THREE.InstancedBufferAttribute(new Float32Array(n * 2).fill(1, 0, n), 1));
    this.on = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 1); this.on.setUsage(THREE.DynamicDrawUsage);
    hg.setAttribute('aOn', this.on); hg.instanceCount = n * 2;
    const hm = new THREE.ShaderMaterial({
      uniforms: { ...shared }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `${ATM}\nattribute vec4 aPos; attribute float aOn, aFlame; varying vec2 vQ; varying float vI, vF, vS;
        void main() {
          vF = aFlame; vS = aPos.w;
          vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
          float d = length(mv.xyz), size = aFlame > 0.5 ? max(0.115, d * 0.0042) : max(1.1, d * 0.012);
          vQ = position.xy;
          mv.xyz += normalize(-mv.xyz) * (aFlame > 0.5 ? 0.0 : min(0.45, d * 0.3));
          mv.xy += position.xy * size * step(0.004, aOn);
          float fl = 0.88 + 0.12 * sin(aTime * 7.0 + aPos.w * 40.0) * sin(aTime * 4.1 + aPos.w * 17.0);
          vI = aOn * fl * (1.0 - skHaze(cameraPosition, aPos.xyz).w * 0.7) * (aFlame > 0.5 ? 1.0 : 0.15 + 0.85 * aNight);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `${ATM}\nvarying vec2 vQ; varying float vI, vF, vS;
        void main() {
          vec3 c;
          if (vF > 0.5) { // a teardrop of flame, wavering
            float y = vQ.y * 0.5 + 0.5, x = vQ.x + 0.16 * y * y * sin(aTime * 9.0 + vS * 30.0 - y * 3.0);
            float w = 0.40 * sqrt(max(y - 0.10, 0.0) * 2.2) * smoothstep(1.0, 0.25, y);
            float f = smoothstep(w, w * 0.45, abs(x)) * step(0.10, y);
            c = mix(vec3(1.0, 0.30, 0.04) * 1.3, vec3(1.0, 0.66, 0.22) * 2.6, smoothstep(0.75, 0.2, y) * smoothstep(w, 0.0, abs(x))) * f;
            c += vec3(1.0, 0.42, 0.10) * 0.16 * max(0.0, 1.0 - length(vQ));
          } else { float e = max(0.0, 1.0 - length(vQ)); c = vec3(1.0, 0.48, 0.14) * (0.13 * e * e + 0.30 * pow(e, 6.0)); }
          gl_FragColor = vec4(c * vI, 1.0);
        }`,
    });
    this.mats.push(hm);
    const halo = new THREE.Mesh(hg, hm);
    halo.frustumCulled = false; halo.renderOrder = 31;
    this.object.add(halo);

    this.object.name = 'climb';
  }

  update(dt: number, state: GameState) {
    { // posts and lens are specks from the shore: leave them out, and their shadows sooner still
      const s = this.stones.geometry.boundingSphere!, away = this.ctx.camera.position.distanceTo(s.center) - s.radius;
      this.heap.visible = away < 260; this.stones.castShadow = this.ctx.quality !== 'low' && away < 70;
    }
    const p = state.player.position, wake = state.lit >= 4 && !state.week, n = this.lamps.length, a = this.on.array as Float32Array;
    let moved = false;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i], dx = l.x - p.x, dz = l.z - p.z;
      if (!l.lit && ((wake && dx * dx + dz * dz < 64) || (wake && state.lit >= 5))) l.lit = true;
      if (l.lit && !wake) l.lit = false; // a new night on the same island, or the week, in which nobody lights the way to the lens
      const to = l.lit ? 1 : 0;
      if (l.on === to) continue;
      l.on = Math.abs(to - l.on) < 0.004 ? to : l.on + (to - l.on) * Math.min(1, dt * 1.6);
      a[i] = a[n + i] = l.on;
      moved = true;
    }
    if (moved) this.on.needsUpdate = true;
    // how squarely any beam meets the old lens
    const A = shared.uAtm.value;
    this.nearest(A);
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
  }
  /** The six lit lamps nearest the eye go to the shaders, which light the ground and the plants from them. */
  private order: number[] = [];
  private far = new Float32Array(7);
  private nearest(A: Float32Array) {
    const c = this.ctx.camera.position, o = this.order, D = this.far, S = 25 * 4;
    D.fill(1e9); o.length = 0;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i];
      if (l.on < 0.004) continue;
      const d = Math.hypot(l.x - c.x, l.y - c.y, l.z - c.z);
      let k = 6;
      if (d >= D[6]) continue;
      while (k > 0 && D[k - 1] > d) { D[k] = D[k - 1]; o[k] = o[k - 1]; k--; }
      D[k] = d; o[k] = i;
    }
    // each fades out before a nearer one takes its place, so none pops
    const cut = Math.min(D[6], 90), night = 0.12 + 0.88 * A[3];
    for (let k = 0; k < 6; k++) {
      const q = S + k * 4;
      if (D[k] > 1e8) { A[q + 3] = 0; continue; }
      const l = this.lamps[o[k]];
      A[q] = l.x; A[q + 1] = l.y + 0.25; A[q + 2] = l.z;
      A[q + 3] = Math.max(0.011, l.on * night * Math.min(1, Math.max(0, (cut - D[k]) / 9)) * (0.94 + 0.06 * Math.sin(this.ctx.uniforms.uTime.value * 6.3 + o[k] * 2)));
    }
  }
  dispose() { this.mats.forEach((m) => m.dispose()); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
