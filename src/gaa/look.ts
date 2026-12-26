/** The balls, the streak behind one in flight, and the dots that show where a kick is headed. */
import * as THREE from 'three';
import { MAKES, type Ball } from './flight';
import type { Result } from './score';

const M4 = new THREE.Matrix4();
const ONE = new THREE.Vector3();
const TRAIL = 44;
/** Blades of grass that can be in the air at once. */
const BLADES = 48;
/** Seconds a football takes to come back to its shape. */
const GIVE = 0.13;
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const S4 = new THREE.Matrix4();
const DIR = new THREE.Vector3();
export const DOTS = 26;
const HUES: Record<Result, number> = {
  goal: 0x3dff86, point: 0xffd62e, two: 0xff8f1f, wide: 0xff4a35, short: 0xff4a35, post: 0xff4a35, saved: 0xff4a35,
};

export class Look {
  readonly object = new THREE.Group();
  private balls: THREE.InstancedMesh;
  private kinds: THREE.InstancedBufferAttribute;
  /** The smallest a ball in the air is ever drawn, as a share of how far off it is. */
  least = 0;
  private trail: THREE.Mesh;
  private trailAt = new Float32Array(TRAIL * 3);
  private trailSide = new THREE.Vector3();
  private trailCount = 0;
  private trailFade = 0;
  private dots: THREE.Points;
  private dark: THREE.InstancedBufferAttribute;
  private trailFrom = new THREE.Vector3();
  private dotSize = { value: 720 };
  private dotFade = { value: 0 };
  private spot: THREE.InstancedMesh;
  private hoop: THREE.Mesh;
  private hoopLook = { uColor: { value: new THREE.Color() }, uFade: { value: 0 } };
  private turf: THREE.InstancedMesh;
  /** For each blade: place, speed, turn, how it spins, and seconds left. */
  private blades = Array.from({ length: BLADES }, () => ({ at: new THREE.Vector3(), v: new THREE.Vector3(), turn: 0, spin: 0, left: 0, size: 1 }));
  private nextBlade = 0;
  private flying = false;
  private squashed: Ball | null = null;
  private squash = 0;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(private pool: Ball[], fine: boolean, shadows: boolean) {
    const g = new THREE.IcosahedronGeometry(1, fine ? 5 : 3);
    this.kinds = new THREE.InstancedBufferAttribute(new Float32Array(pool.length), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aKind', this.kinds);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.48 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind; varying float vKind; varying vec3 vSkin;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind; vSkin = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKind; varying vec3 vSkin;')
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        { vec3 p = normalize(vSkin); vec3 q = abs(p);
          if (vKind < 0.5) {
            // Eighteen panels: six faces of three strips, each face's strips crossing its neighbours'.
            vec3 f = q.x > q.y && q.x > q.z ? vec3(p.y, p.z, q.x) : q.y > q.z ? vec3(p.z, p.x, q.y) : vec3(p.x, p.y, q.z);
            vec2 uv = atan(f.xy, vec2(f.z)) / 0.7854;
            float px = fwidth(uv.x) + fwidth(uv.y) + 0.001;
            float d = min(abs(abs(uv.x) - 0.333), min(1.0 - abs(uv.x), 1.0 - abs(uv.y)));
            float seam = 1.0 - smoothstep(0.018, 0.03 + px, d);
            // the dark flashes that let you see it turn
            float band = step(abs(uv.x), 0.333) * smoothstep(0.52, 0.56, abs(uv.y)) * step(q.y, max(q.x, q.z));
            diffuseColor.rgb = mix(vec3(0.93, 0.92, 0.87), vec3(0.05, 0.16, 0.11), band);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12), seam * 0.8);
          } else {
            // One long raised rim wandering round a white leather ball.
            float s = p.z - 2.3 * p.x * p.y; vec3 grad = vec3(-2.3 * p.y, -2.3 * p.x, 1.0); grad -= p * dot(grad, p);
            float d = abs(s) / max(length(grad), 0.2);
            float rim = 1.0 - smoothstep(0.09, 0.13 + fwidth(d), d);
            diffuseColor.rgb = mix(vec3(0.96, 0.95, 0.9), vec3(0.16, 0.13, 0.11), rim);
          } }`);
    };
    m.customProgramCacheKey = () => 'gaa-ball';
    this.balls = new THREE.InstancedMesh(g, m, pool.length);
    this.balls.frustumCulled = false;
    this.balls.castShadow = shadows;

    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage));
    const age = new Float32Array(TRAIL * 2);
    const idx: number[] = [];
    for (let i = 0; i < TRAIL; i++) {
      age[i * 2] = age[i * 2 + 1] = i / (TRAIL - 1);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    tg.setAttribute('aAge', new THREE.BufferAttribute(age, 1));
    tg.setAttribute('aSide', new THREE.BufferAttribute(age.map((_, i) => (i % 2 ? 1 : -1)), 1));
    tg.setIndex(idx);
    this.trail = new THREE.Mesh(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uFade: { value: 0 } },
      vertexShader: 'attribute float aAge; attribute float aSide; varying float vAge; varying float vSide; void main() { vAge = aAge; vSide = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vAge; varying float vSide; uniform float uFade; void main() { float e = 1.0 - vSide * vSide; gl_FragColor = vec4(vec3(1.0, 0.97, 0.86), uFade * 0.4 * e * (1.0 - vAge) * (1.0 - vAge) * smoothstep(0.0, 0.06, vAge)); }',
    }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 12;

    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DOTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const k = new Float32Array(DOTS);
    for (let i = 0; i < DOTS; i++) k[i] = i / (DOTS - 1);
    dg.setAttribute('aK', new THREE.BufferAttribute(k, 1));
    this.dots = new THREE.Points(dg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uPx: this.dotSize, uFade: this.dotFade },
      vertexShader: /* glsl */ `attribute float aK; uniform float uPx; uniform float uFade; varying float vA;
        void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(0.13 * projectionMatrix[1][1] * uPx * 0.5 / max(0.5, -v.z), 3.0, 13.0 * uPx / 720.0);
          vA = uFade * (1.0 - aK * aK) * smoothstep(0.0, 0.08, aK); }`,
      fragmentShader: /* glsl */ `varying float vA; void main() { float d = length(gl_PointCoord * 2.0 - 1.0);
          float a = vA * smoothstep(1.0, 0.7, d); if (a < 0.01) discard;
          gl_FragColor = vec4(mix(vec3(0.12, 0.09, 0.05), vec3(1.25, 0.98, 0.52), smoothstep(0.9, 0.62, d)), a); }`,
    }));
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 13;

    const sg = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    this.spot = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12,
      vertexShader: 'attribute float aDark; varying float vDark; varying vec2 vP; void main() { vDark = aDark; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; varying float vDark; void main() { float d = length(vP); gl_FragColor = vec4(0.0, 0.02, 0.0, vDark * smoothstep(1.0, 0.25, d)); }',
    }), 3);
    this.dark = new THREE.InstancedBufferAttribute(new Float32Array(3), 1).setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute('aDark', this.dark);
    this.spot.frustumCulled = false;
    this.spot.renderOrder = 2;
    // The ring: a circle, a dot in the middle and a dark edge, so it reads on net, sky and grass. Always faces the eye.
    this.hoop = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false,
        uniforms: { ...this.hoopLook, uPx: this.dotSize },
        vertexShader: /* glsl */ `varying vec2 vP;
          void main() { vP = position.xy * 1.15; vec4 v = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float s = max(0.24, 0.042 * -v.z / projectionMatrix[1][1]) * 1.15;
            v.xy += position.xy * s; gl_Position = projectionMatrix * v; }`,
        fragmentShader: /* glsl */ `varying vec2 vP; uniform vec3 uColor; uniform float uFade;
          void main() { float d = length(vP); float w = max(0.02, fwidth(d));
            float band = 1.0 - smoothstep(0.11, 0.11 + w, abs(d - 0.82)); float dot0 = 1.0 - smoothstep(0.16, 0.16 + w, d);
            float edge = max(1.0 - smoothstep(0.22, 0.22 + w * 1.5, abs(d - 0.82)), 1.0 - smoothstep(0.28, 0.28 + w * 1.5, d));
            float ink = max(band, dot0); float a = max(ink, edge * 0.8) * uFade; if (a < 0.01) discard;
            gl_FragColor = vec4(mix(vec3(0.01, 0.03, 0.03), uColor, ink), a); }`,
      }),
    );
    this.hoop.frustumCulled = false;
    this.hoop.renderOrder = 14;
    this.hoop.visible = false;
    const bg = new THREE.PlaneGeometry(0.011, 0.075);
    this.turf = new THREE.InstancedMesh(bg, new THREE.MeshStandardMaterial({ color: 0x6f9a35, roughness: 1, side: THREE.DoubleSide }), BLADES);
    this.turf.frustumCulled = false;
    this.turf.visible = false;
    this.object.add(this.balls, this.trail, this.dots, this.spot, this.hoop, this.turf);
  }

  /** Grass knocked up from `at`, mostly the way the ball is going. `strength` 0..1. */
  tear(at: THREE.Vector3, vx: number, vz: number, strength: number, rnd: () => number): void {
    const l = Math.hypot(vx, vz) || 1;
    const n = Math.round(4 + 14 * strength);
    for (let i = 0; i < n; i++) {
      const b = this.blades[this.nextBlade];
      this.nextBlade = (this.nextBlade + 1) % BLADES;
      b.at.set(at.x + (rnd() - 0.5) * 0.18, 0.03, at.z + (rnd() - 0.5) * 0.18);
      const go = (0.4 + rnd() * 2.2) * (0.5 + strength);
      b.v.set((vx / l) * go + (rnd() - 0.5) * 1.4, (0.9 + rnd() * 2.1) * (0.5 + 0.6 * strength), (vz / l) * go + (rnd() - 0.5) * 1.4);
      b.turn = rnd() * 6.28;
      b.spin = (rnd() - 0.5) * 26;
      b.size = 0.6 + rnd() * 0.9;
      b.left = 1.1;
    }
    this.flying = true;
  }
  /** Leather gives under a boot. */
  dent(ball: Ball): void {
    this.squashed = ball.kind === 'football' ? ball : null;
    this.squash = 0;
  }
  private blow(dt: number): void {
    this.turf.visible = this.flying;
    if (!this.flying) return;
    this.flying = false;
    this.blades.forEach((b, i) => {
      b.left -= dt;
      const on = b.left > 0;
      if (on) {
        this.flying = true;
        b.v.multiplyScalar(Math.exp(-dt * 2.4));
        b.v.y -= 7 * dt;
        b.at.addScaledVector(b.v, dt);
        if (b.at.y < 0.02) {
          b.at.y = 0.02;
          b.v.set(0, 0, 0);
          b.spin = 0;
        }
        b.turn += b.spin * dt;
      }
      // They sink back into the sward at the end.
      const s = on ? b.size * Math.min(1, b.left / 0.3) : 0;
      this.turf.setMatrixAt(i, M4.compose(b.at, Q.setFromEuler(E.set(b.turn, i * 2.4, b.turn * 0.7)), ONE.setScalar(s)));
    });
    this.turf.instanceMatrix.needsUpdate = true;
  }

  /** Where the ball will go, coloured as the umpire's flag would be. Red is a miss. */
  ring(at: { x: number; y: number; z: number; result: Result }, strength: number): void {
    this.hoop.visible = strength > 0.01;
    if (!this.hoop.visible) return;
    this.hoop.position.set(at.x, at.y, at.z);
    this.hoopLook.uFade.value = strength;
    this.hoopLook.uColor.value.setHex(HUES[at.result]);
  }

  /** The dots' positions, for the owner to fill, then show(). */
  get path(): THREE.BufferAttribute {
    return this.dots.geometry.attributes.position as THREE.BufferAttribute;
  }
  show(strength: number): void {
    this.dotFade.value = strength;
    this.dots.visible = strength > 0.01;
    if (this.dots.visible) this.path.needsUpdate = true;
  }

  /** A soft dark patch on the grass. 0 is the ball's, 1 and 2 are for her boots, which the sun's shadow map leaves floating. */
  shade(i: number, x: number, y: number, z: number, r: number, dark: number): void {
    this.spot.setMatrixAt(i, M4.makeScale(r, 1, r).setPosition(x, y + 0.03, z));
    this.spot.instanceMatrix.needsUpdate = true;
    this.dark.setX(i, dark);
    this.dark.needsUpdate = true;
  }

  startTrail(from: THREE.Vector3): void {
    this.trailCount = 0;
    this.trailFade = 1;
    this.trailFrom.copy(from);
  }
  endTrail(): void {
    if (this.trailFade === 1) this.trailFade = 0.99;
  }

  /** `eye` and everything else in the field's frame. */
  update(dt: number, now: Ball | null, eye: THREE.Vector3, pixels: number, ground: number): void {
    this.dotSize.value = pixels;
    this.blow(dt);
    if (this.squashed && (this.squash += dt) > GIVE) this.squashed = null;
    this.pool.forEach((b, i) => {
      const r = b.live ? Math.max(MAKES[b.kind].r, eye.distanceTo(b.position) * this.least) : 0;
      M4.compose(b.position, b.turn, ONE.setScalar(r));
      if (b === this.squashed && b.velocity.lengthSq() > 1) {
        // Flat against the boot, then long, then round again.
        const t = this.squash / GIVE;
        const k = 1 - 0.34 * Math.cos(t * Math.PI * 1.5) * (1 - t) ** 1.2;
        const { x, y, z } = DIR.copy(b.velocity).normalize();
        const wide = 1 / Math.sqrt(k);
        const f = k - wide;
        S4.set(wide + f * x * x, f * x * y, f * x * z, 0, f * x * y, wide + f * y * y, f * y * z, 0, f * x * z, f * y * z, wide + f * z * z, 0, 0, 0, 0, 1);
        const { x: px, y: py, z: pz } = b.position;
        M4.setPosition(0, 0, 0).premultiply(S4).setPosition(px, py, pz);
      }
      this.balls.setMatrixAt(i, M4);
      this.kinds.setX(i, b.kind === 'football' ? 0 : 1);
    });
    this.balls.instanceMatrix.needsUpdate = true;
    this.kinds.needsUpdate = true;

    if (now?.live) {
      const h = Math.max(0, now.position.y - ground);
      const r = MAKES[now.kind].r * (1.5 + h * 0.18);
      this.shade(0, now.position.x, ground, now.position.z, r, 0.62 / (1 + h * 0.16));
    } else this.shade(0, 0, 0, 0, 0, 0);

    if (this.trailFade < 1) this.trailFade *= Math.exp(-dt * 3.5);
    this.trail.visible = this.trailFade > 0.02 && this.trailCount > 2;
    const t = this.trailAt;
    // It starts a few metres out, clear of the boot.
    if (now?.live && this.trailFade > 0.02 && now.position.distanceToSquared(this.trailFrom) > 12) {
      t.copyWithin(3, 0, (TRAIL - 1) * 3);
      now.position.toArray(t, 0);
      this.trailCount = Math.min(TRAIL, this.trailCount + 1);
    }
    if (!this.trail.visible || !now) return;
    (this.trail.material as THREE.ShaderMaterial).uniforms.uFade.value = this.trailFade;
    const out = this.trail.geometry.attributes.position as THREE.BufferAttribute;
    const wide = MAKES[now.kind].r * 0.6;
    for (let i = 0; i < TRAIL; i++) {
      const j = Math.min(i, this.trailCount - 1);
      const k = Math.min(j + 1, this.trailCount - 1);
      this.a.fromArray(t, j * 3);
      if (k !== j) {
        this.b.fromArray(t, k * 3).sub(this.a);
        this.trailSide.subVectors(eye, this.a).cross(this.b).normalize();
      }
      // Never thinner than a hair on screen, so a sliotar can be followed the whole way.
      const w = Math.max(wide, eye.distanceTo(this.a) * 0.0022) * (1 - (i / TRAIL) * 0.7);
      out.setXYZ(i * 2, this.a.x + this.trailSide.x * w, this.a.y + this.trailSide.y * w, this.a.z + this.trailSide.z * w);
      out.setXYZ(i * 2 + 1, this.a.x - this.trailSide.x * w, this.a.y - this.trailSide.y * w, this.a.z - this.trailSide.z * w);
    }
    out.needsUpdate = true;
  }

  dispose(): void {
    for (const o of [this.balls, this.trail, this.dots, this.spot, this.hoop, this.turf]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.balls.dispose();
    this.spot.dispose();
    this.turf.dispose();
  }
}
