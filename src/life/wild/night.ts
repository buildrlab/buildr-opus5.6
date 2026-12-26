/**
 * What comes out in the dark: moths round the lantern, glow-worms along the last climb
 * that light behind the dog, and one barn owl that crosses the path and is gone.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import type { Ctx, GameState, World } from '../../core/types';
import { clamp, damp, smooth } from '../rig';
import { birdGeometry, birdMaterial } from './plumage';

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const m4 = new THREE.Matrix4();
const one = new THREE.Vector3(1, 1, 1);

/** How dark it is, 0..1: night, or a black storm. */
export function darkness(st: GameState): number {
  const height = Math.sin((st.dayTime - 0.25) * Math.PI * 2);
  return clamp(1 - smooth(-0.12, 0.22, height) + smooth(0.75, 1, st.storm) * 0.45);
}

const MOTHS = 9;
interface Moth {
  a: number;
  b: number;
  ra: number;
  rb: number;
  r: number;
  p: THREE.Vector3;
  here: number;
}

/** A few at a time, more for anyone who stands still. */
export class Moths {
  readonly object = new THREE.Group();
  private list: Moth[] = [];
  private wing: THREE.InstancedMesh;
  private shade: THREE.InstancedMesh;
  private beat: THREE.InstancedBufferAttribute;
  private strength: THREE.InstancedBufferAttribute;
  private trash: { dispose(): void }[] = [];
  private calm = 0;
  private time = 0;
  constructor(
    ctx: Ctx,
    private world: World,
  ) {
    const rng = ctx.rng('moths');
    for (let i = 0; i < MOTHS; i++)
      this.list.push({
        a: rng() * 6.28,
        b: rng() * 6.28,
        ra: rng.range(2.2, 4.4) * (rng() < 0.5 ? 1 : -1),
        rb: rng.range(1.3, 3.1),
        r: rng.range(0.22, 0.62),
        p: new THREE.Vector3(0, -999, 0),
        here: 0,
      });
    // Two wings, each a pair of triangles hinged on the body.
    const g = new THREE.BufferGeometry();
    const pos: number[] = [];
    for (const s of [1, -1]) {
      const P = [0, 0, 0.012, s * 0.034, 0, 0.022, s * 0.026, 0, -0.006, 0, 0, -0.012, s * 0.02, 0, -0.024];
      for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) pos.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.beat = new THREE.InstancedBufferAttribute(new Float32Array(MOTHS), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aBeat', this.beat);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: `attribute float aBeat; varying float vR;
        void main(){ vec3 p = position; float a = aBeat; vR = abs(position.x) * 30.0;
          p = vec3(p.x * cos(a), abs(p.x) * sin(a), p.z);
          gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying float vR; void main(){ gl_FragColor = vec4(mix(vec3(0.62, 0.4, 0.2), vec3(0.95, 0.72, 0.42), vR), 1.0); }`,
    });
    this.wing = new THREE.InstancedMesh(g, mat, MOTHS);
    // The lantern throws them on the ground, larger the closer they are to the flame.
    const d = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(MOTHS), 1).setUsage(THREE.DynamicDrawUsage);
    d.setAttribute('aDark', this.strength);
    const dm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      vertexShader: `attribute float aDark; varying float vD; varying vec2 vP;
        void main(){ vD = aDark; vP = position.xz; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vD; varying vec2 vP; void main(){ gl_FragColor = vec4(0.01, 0.008, 0.006, vD * smoothstep(1.0, 0.25, length(vP))); }`,
    });
    this.shade = new THREE.InstancedMesh(d, dm, MOTHS);
    for (const o of [this.wing, this.shade]) {
      o.frustumCulled = false;
      o.count = 0;
      this.object.add(o);
    }
    this.trash.push(g, mat, d, dm, this.wing, this.shade);
  }
  update(dt: number, st: GameState, flame: THREE.Vector3) {
    this.time += dt;
    const P = st.player;
    const pace = Math.hypot(P.velocity.x, P.velocity.z);
    this.calm = pace < 0.4 ? Math.min(1, this.calm + dt / 7) : Math.max(0, this.calm - dt / 1.5);
    const dark = darkness(st) * (P.flame > 0.15 && P.mode !== 'glide' && P.mode !== 'swim' ? 1 : 0);
    const want = dark > 0.55 ? 2 + this.calm * (MOTHS - 2) : 0;
    let k = 0;
    for (let i = 0; i < MOTHS; i++) {
      const o = this.list[i];
      if (o.here <= 0 && i >= want) continue;
      if (o.here <= 0) o.p.set(flame.x + Math.sin(o.a) * 3.5, flame.y + 1.2, flame.z + Math.cos(o.a) * 3.5);
      o.here = clamp(o.here + (i < want ? dt : -dt));
      // A moth never flies a clean circle: two speeds that never agree, and a lurch now and then.
      const lurch = Math.max(0, Math.sin(this.time * 1.7 + i * 2.4)) ** 6;
      o.a += o.ra * dt * (1 + lurch * 1.6);
      o.b += o.rb * dt;
      const r = o.r * (0.75 + 0.35 * Math.sin(o.b * 1.7)) + (1 - o.here) * 2.5;
      w.set(
        flame.x + Math.sin(o.a) * r,
        flame.y + 0.1 + 0.3 * Math.sin(o.b) + 0.07 * Math.sin(this.time * 11 + i),
        flame.z + Math.cos(o.a) * r,
      );
      v.copy(o.p);
      o.p.lerp(w, 1 - Math.exp(-(4.5 + pace * 0.6) * dt));
      v.subVectors(o.p, v);
      e.set(-0.35, Math.atan2(v.x, v.z), 0.5 * Math.sin(o.b * 2), 'YXZ');
      m4.compose(o.p, q.setFromEuler(e), one);
      this.wing.setMatrixAt(k, m4);
      this.beat.setX(k, 0.35 + 0.95 * Math.sin(this.time * 62 + i * 1.3));
      // Shadow: carry the line from flame through moth on to the ground.
      let dark1 = 0;
      const drop = flame.y - o.p.y;
      let scale = 0.001;
      w.copy(o.p);
      if (drop > 0.03) {
        const f = clamp((flame.y - this.world.heightAt(o.p.x, o.p.z)) / drop, 1, 9);
        w.set(flame.x + (o.p.x - flame.x) * f, 0, flame.z + (o.p.z - flame.z) * f);
        w.y = this.world.heightAt(w.x, w.z) + 0.02;
        scale = 0.03 * f;
        dark1 = 0.5 * o.here * dark * smooth(9, 3, f);
      }
      m4.makeScale(scale, 1, scale * 0.7).setPosition(w);
      this.shade.setMatrixAt(k, m4);
      this.strength.setX(k, dark1);
      k++;
    }
    this.wing.count = this.shade.count = k;
    if (!k) return;
    this.wing.instanceMatrix.needsUpdate = this.shade.instanceMatrix.needsUpdate = true;
    this.beat.needsUpdate = this.strength.needsUpdate = true;
  }
  dispose() {
    for (const t of this.trash) t.dispose();
  }
}

/** Little green lamps in the grass. They answer the dog, and fade behind him. */
export class GlowWorms {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private at: Float32Array;
  private glow: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private n: number;
  private woken = 0;
  private told = false;
  /** Called once, when a good long trail is alight behind him. */
  onTrail?: () => void;
  constructor(ctx: Ctx, world: World) {
    const rng = ctx.rng('glow-worms');
    const path = world.sites.paths.find((p) => p.from === 'chimes' && p.to === 'summit')?.points ?? [];
    const spots: number[] = [];
    const each = ctx.quality === 'low' ? 4 : 9;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (let k = rng() * 0.99; k < l * each * 0.55; k++) {
        const t = rng();
        const d = (0.8 + 1.8 * rng() ** 1.4) * (rng() < 0.5 ? 1 : -1);
        const x = a.x + (b.x - a.x) * t + ((b.z - a.z) / l) * d;
        const z = a.z + (b.z - a.z) * t - ((b.x - a.x) / l) * d;
        spots.push(x, world.heightAt(x, z) + 0.05 + rng() * 0.14, z, rng());
      }
    }
    this.n = spots.length / 4;
    this.at = new Float32Array(spots);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(this.at, 4));
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, this.n)), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aGlow', this.glow);
    this.geo.instanceCount = this.n;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uDark: { value: 0 }, uT: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 aAt; attribute float aGlow; uniform float uDark; uniform float uT; varying vec2 vP; varying float vG;
        void main(){ vP = position.xy; float idle = 0.07 + 0.09 * pow(0.5 + 0.5 * sin(uT * (0.4 + aAt.w * 0.5) + aAt.w * 40.0), 4.0);
          vec4 c = viewMatrix * vec4(aAt.xyz, 1.0); float d = -c.z;
          vG = (idle + aGlow) * uDark * exp(-d * 0.018);
          float s = (0.09 + 0.15 * aGlow) * (1.0 + d * 0.015);
          c.xy += position.xy * s; c.xyz *= 1.0 - min(0.5, (s + 0.1) / d);
          gl_Position = vG < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vP; varying float vG; void main(){ float r = length(vP); if (r > 1.0) discard; float h = 1.0 - r;
          gl_FragColor = vec4((vec3(0.32, 1.0, 0.16) * h * h * 0.42 + vec3(0.85, 1.0, 0.5) * smoothstep(0.24, 0.06, r) * 1.5) * vG, 1.0); }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  update(dt: number, st: GameState) {
    const on = st.lit >= 4 && this.n > 0 ? darkness(st) : 0;
    const u = this.mat.uniforms;
    u.uDark.value = damp(u.uDark.value, on, 0.7, dt);
    this.mesh.visible = u.uDark.value > 0.01;
    if (!this.mesh.visible) return;
    u.uT.value += dt;
    const g = this.glow.array as Float32Array;
    const d = st.dog.position;
    const fade = Math.exp(-dt / 12);
    for (let i = 0; i < this.n; i++) {
      const dx = this.at[i * 4] - d.x;
      const dz = this.at[i * 4 + 2] - d.z;
      const near = dx * dx + dz * dz < 2.7 * 2.7 && Math.abs(this.at[i * 4 + 1] - d.y) < 2;
      if (near && g[i] < 0.25) this.woken++;
      g[i] = near ? Math.min(1, g[i] + dt * 3.5) : g[i] * fade;
    }
    this.glow.needsUpdate = true;
    if (!this.told && this.woken > 60 && !st.cinematic) {
      this.told = true;
      this.onTrail?.();
    }
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

/** She crosses once, low, and does not look at you. */
export class Owl {
  readonly mesh: THREE.InstancedMesh;
  private geo = birdGeometry('owl');
  private mat = birdMaterial('owl');
  private move = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
  private more = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
  private live = new THREE.InstancedBufferAttribute(new Float32Array(4), 4);
  private path: THREE.Vector3[];
  /** Seconds into her flight; below zero she has not come yet. */
  t = -1;
  done = false;
  private rest = 0;
  readonly from = new THREE.Vector3();
  readonly dir = new THREE.Vector3();
  readonly p = new THREE.Vector3();
  constructor(private world: World) {
    this.geo.setAttribute('aLive', this.live);
    this.geo.setAttribute('aMove', this.move);
    this.geo.setAttribute('aMore', this.more);
    this.mat.emissive.setRGB(0.07, 0.08, 0.095);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, 1);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.path = world.sites.paths.find((p) => p.from === 'chimes' && p.to === 'summit')?.points ?? [];
  }
  /** Cross in front of someone at `a` who is heading along (hx, hz), going `along` that way for each metre across. Unless asked otherwise a little toward them, so that they see her face. */
  fly(a: THREE.Vector3, hx: number, hz: number, along = -0.16) {
    this.t = 0;
    this.done = true;
    this.dir.set(hz + hx * along, 0, -hx + hz * along).normalize();
    this.from.set(a.x + hx * 13 - this.dir.x * 32, 0, a.z + hz * 13 - this.dir.z * 32);
    this.p.copy(this.from);
    this.p.y = Math.max(this.world.heightAt(a.x + hx * 13, a.z + hz * 13), this.world.heightAt(this.p.x, this.p.z)) + 4;
  }
  update(dt: number, st: GameState) {
    if (!this.done && st.lit >= 4 && !st.cinematic && st.player.grounded && this.path.length > 8) {
      const a = st.player.position;
      for (let i = Math.floor(this.path.length * 0.3); i < this.path.length * 0.7; i++) {
        const c = this.path[i];
        const n = this.path[i + 2];
        if (Math.hypot(c.x - a.x, c.z - a.z) > 4) continue;
        const l = Math.hypot(n.x - c.x, n.z - c.z) || 1;
        this.fly(a, (n.x - c.x) / l, (n.z - c.z) / l);
        break;
      }
    }
    if (this.t < 0) {
      // Missed her? She comes by again another time.
      if (this.done && (this.rest -= dt) < 0) this.done = false;
      return;
    }
    this.t += dt;
    if (this.t > 12) {
      this.t = -1;
      this.rest = 75;
      this.mesh.visible = false;
      return;
    }
    const speed = 5.6;
    const { p, dir } = this;
    p.x += dir.x * speed * dt;
    p.z += dir.z * speed * dt;
    const h = this.world.heightAt;
    const floor = Math.max(h(p.x, p.z), h(p.x + dir.x * 5, p.z + dir.z * 5), h(p.x + dir.x * 10, p.z + dir.z * 10) - 1);
    const y0 = p.y;
    p.y = damp(p.y, floor + 1.9 + 0.25 * Math.sin(this.t * 1.3), 1.6, dt);
    // Four slow wingbeats, then a long glide.
    const flap = smooth(0.1, 0.4, Math.sin(this.t * 1.25 + 0.4));
    const ph = this.t * 11.5;
    const beat = Math.sin(ph) * flap;
    v.copy(p).y += -beat * 0.05;
    e.set(-Math.atan2(p.y - y0, speed * dt) * 0.7, Math.atan2(dir.x, dir.z), 0.12 * Math.sin(this.t * 0.9), 'YXZ');
    m4.compose(v, q.setFromEuler(e), w.setScalar(1.35 * smooth(0, 0.8, this.t) * (1 - smooth(11, 12, this.t))));
    this.mesh.setMatrixAt(0, m4);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.move.setXYZW(0, 0.2 + beat * 0.65, -0.1 - Math.cos(ph) * flap * 0.35, 0, 0.12);
    this.live.setXYZW(0, 0.5, 0.05, -Math.cos(ph) * flap, 1);
    // Her face turns to the path for a moment as she goes over it.
    this.more.setXYZW(0, 0, 0, 1, -0.7 * smooth(3.2, 4.4, this.t) * (1 - smooth(6, 7.2, this.t)));
    this.move.needsUpdate = this.more.needsUpdate = this.live.needsUpdate = true;
    this.mesh.visible = true;
  }
  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.dispose();
  }
}

const heading = new THREE.Vector3();
/** Light thrown back by the eyes of an animal that looks at you in the dark: a pale green spark, and nothing when it looks away. */
export class EyeShine {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private at: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private n = 0;
  constructor(private max: number) {
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aAt', this.at);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      // Far off it is a point of light, which does not get smaller than the eye can see.
      vertexShader: `attribute vec4 aAt; varying vec2 vP; varying float vG;
        void main(){ vP = position.xy; vec4 c = viewMatrix * vec4(aAt.xyz, 1.0); float d = -c.z;
          vG = aAt.w * exp(-d * 0.016); c.xy += position.xy * (0.022 + d * 0.0034);
          c.xyz *= 1.0 - min(0.5, 0.06 / d); gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vP; varying float vG; void main(){ float r = length(vP); if (r > 1.0) discard; float h = 1.0 - r;
          gl_FragColor = vec4((vec3(0.5, 0.95, 0.42) * h * h * 0.5 + vec3(0.95, 1.0, 0.7) * smoothstep(0.5, 0.15, r) * 2.2) * vG, 1.0); }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  begin(): void {
    this.n = 0;
  }
  /** One eye at `p`, in a head that faces `yaw`, seen from `eye` when it is as dark as `dark` says. */
  add(p: THREE.Vector3, yaw: number, eye: THREE.Vector3, dark: number): void {
    heading.subVectors(eye, p).normalize();
    const g = dark * smooth(0.35, 0.8, heading.x * Math.sin(yaw) + heading.z * Math.cos(yaw));
    if (g < 0.02 || this.n >= this.max) return;
    this.at.setXYZW(this.n++, p.x, p.y, p.z, g);
  }
  end(): void {
    this.mesh.visible = this.n > 0;
    this.geo.instanceCount = this.n;
    if (this.n) this.at.needsUpdate = true;
  }
  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
