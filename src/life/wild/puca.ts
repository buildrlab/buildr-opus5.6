/**
 * The Púca: a great black horse with embers for eyes and a mane that comes away as smoke.
 * Whoever rides it decides where it is; this is its body and the fire under its feet.
 */
import * as THREE from 'three';
import type { Ctx, GameState, World } from '../../core/types';
import { clamp, damp, lerp, smooth } from '../rig';
import { MOONLIT } from '../steady';
import { Crowd } from './crowd';
import { pony } from './hoofed';
import { Quad, type Ground } from './quad';

/** Height at the withers about 1.75 m. */
const SIZE = 1.24;
/** Longer in the leg and leaner than the pony it is made from. */
const STRETCH = [0.95, 1.09, 1.05] as const;
/** Blue-black coat, mane like a chimney at night. */
const TINT = [0.017, 0.019, 0.027, 0, 0.045, 0.05, 0.065, 0, 1, 1, 1, 0];
/** A stallion's neck and long ears, where the pony is thick and short. */
const longer = (y: number, z: number) =>
  y + 0.17 * smooth(0.4, 0.8, z) * smooth(1.0, 1.3, y) + 0.55 * Math.max(0, y - 1.64) * smooth(0.79, 0.81, z) * smooth(0.88, 0.86, z);
const HEARD = 80;

const SMOKE = 0;
const SPARK = 1;
const PRINT = 2;
const FLARE = 3;
const DROP = 4;

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();

/** Smoke, sparks and burning hoofprints, in one draw call. Each is set going once and the graphics chip does the rest. */
class Fire {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private from: THREE.InstancedBufferAttribute;
  private going: THREE.InstancedBufferAttribute;
  private look: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private next = 0;
  private last = -10;
  private now = 0;

  constructor(
    private max: number,
    wind: { value: THREE.Vector3 },
  ) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    const make = (name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.from = make('aFrom');
    this.going = make('aGoing');
    this.look = make('aLook');
    for (let i = 0; i < max; i++) this.from.setW(i, -100);
    this.geo.instanceCount = max;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uNow: { value: 0 }, uWind: wind },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.mesh.visible = false;
  }

  throw(kind: number, at: THREE.Vector3, vx: number, vy: number, vz: number, life: number, size: number, heat: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.from.setXYZW(i, at.x, at.y, at.z, this.now);
    this.going.setXYZW(i, vx, vy, vz, life);
    this.look.setXYZW(i, kind, size, heat, (i * 0.618) % 1);
    for (const a of [this.from, this.going, this.look]) {
      a.addUpdateRange(i * 4, 4);
      a.needsUpdate = true;
    }
    this.last = Math.max(this.last, this.now + life);
  }

  update(dt: number): void {
    this.now += dt;
    this.mat.uniforms.uNow.value = this.now;
    this.mesh.visible = this.now < this.last;
  }
  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

const VERTEX = /* glsl */ `
attribute vec4 aFrom, aGoing, aLook;
uniform float uNow; uniform vec3 uWind;
varying vec2 vAt; varying vec4 vLook; varying float vAge;
void main() {
  float t = uNow - aFrom.w;
  float age = t / aGoing.w;
  vAt = position.xy; vLook = aLook; vAge = age;
  if (age >= 1.0 || t < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = aFrom.xyz;
  float size = aLook.y;
  vec4 view;
  if (aLook.x < 0.5) {
    // Smoke: slows at once, then goes with the air and grows.
    p += aGoing.xyz * (1.0 - exp(-2.6 * t)) / 2.6 + vec3(0.0, 0.35, 0.0) * t + vec3(uWind.x, 0.0, uWind.z) * t * t * 0.9;
    size *= 0.45 + 1.9 * sqrt(age);
    float a = aLook.w * 6.28 + t * (aLook.w - 0.5) * 2.0;
    view = viewMatrix * vec4(p, 1.0);
    view.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size;
  } else if (aLook.x < 1.5 || aLook.x > 3.5) {
    // Sparks and drops: thrown, and drawn out along the way they fly.
    float g = aLook.x > 3.5 ? 11.0 : 8.5;
    p += aGoing.xyz * t - vec3(0.0, 0.5 * g * t * t, 0.0);
    vec3 go = (viewMatrix * vec4(aGoing.xyz - vec3(0.0, g * t, 0.0), 0.0)).xyz;
    view = viewMatrix * vec4(p, 1.0);
    size *= smoothstep(0.4, 3.0, -view.z);
    vec2 d = normalize(go.xy + vec2(1e-4, 0.0));
    view.xy += d * position.x * (size + length(go.xy) * 0.012) + vec2(-d.y, d.x) * position.y * size;
  } else if (aLook.x < 2.5) {
    // A hoofprint: a ring of heat lying on the ground.
    vec2 on = normalize(aGoing.xz + vec2(0.0, 1e-5));
    p += vec3(on.y, 0.0, -on.x) * position.x * size * 0.86 + vec3(on.x, 0.0, on.y) * position.y * size;
    view = viewMatrix * vec4(p, 1.0);
    view.xyz *= 0.985;
  } else {
    view = viewMatrix * vec4(p, 1.0);
    view.xy += position.xy * size * (0.5 + age);
  }
  gl_Position = projectionMatrix * view;
  if (aLook.x > 2.5 && aLook.x < 3.5) {
    // A flash belongs to the air: the ground must not cut it in half.
    vec4 fore = projectionMatrix * vec4(view.xyz * 0.55, 1.0);
    gl_Position.z = fore.z / fore.w * gl_Position.w;
  }
}`;
const FRAGMENT = /* glsl */ `
varying vec2 vAt; varying vec4 vLook; varying float vAge;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  vec3 hot = mix(vec3(1.0, 0.12, 0.01), vec3(1.0, 0.62, 0.22), vLook.z);
  if (vLook.x < 0.5) {
    float n = n2(vAt * 2.3 + vLook.w * 40.0 + vAge) * 0.65 + n2(vAt * 5.1 - vLook.w * 17.0) * 0.35;
    float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * (1.0 - vAge) * (1.0 - vAge) * smoothstep(0.0, 0.08, vAge);
    // Dark, with the moon on it, and still red inside when it first comes away.
    vec3 c = mix(vec3(0.012, 0.014, 0.02), vec3(0.06, 0.075, 0.105), n) + hot * vLook.z * exp(-vAge * 9.0) * 0.5 * n;
    gl_FragColor = vec4(c * a * 0.62, a * 0.62);
  } else if (vLook.x < 1.5) {
    float a = (1.0 - r) * (1.0 - vAge * vAge);
    gl_FragColor = vec4(mix(hot, vec3(1.0, 0.08, 0.0), vAge) * a * 9.0, 0.0);
  } else if (vLook.x < 2.5) {
    // The shoe, open at the heel, breaking up as it cools.
    float ring = smoothstep(0.2, 0.04, abs(r - 0.66)) * smoothstep(-0.72, -0.5, vAt.y);
    float crack = n2(vAt * 7.0 + vLook.w * 31.0);
    ring *= smoothstep(vAge * 1.1 - 0.2, vAge * 1.1 + 0.15, crack);
    float glow = pow(1.0 - r, 2.0) * 0.16 * (1.0 - vAge);
    gl_FragColor = vec4(mix(vec3(1.0, 0.2, 0.02), vec3(0.6, 0.03, 0.0), vAge) * (ring + glow) * (1.0 - vAge) * (0.6 + vLook.z) * 2.2, 0.0);
  } else if (vLook.x < 3.5) {
    float a = pow(1.0 - r, 2.0) * pow(1.0 - vAge, 2.0);
    gl_FragColor = vec4(hot * a * 0.8 * vLook.z, 0.0);
  } else {
    float a = (1.0 - r) * (1.0 - vAge) * 0.7;
    gl_FragColor = vec4(vec3(0.16, 0.2, 0.24) * a, a);
  }
}`;

export class Puca {
  readonly object = new THREE.Group();
  readonly at = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  /** Off the ground, and how fast it is rising. */
  flying = false;
  rise = 0;
  /** -1 left .. 1 right: which way it is being leaned. */
  lean = 0;
  /** 0 .. 1 how much light it has eaten. */
  fire = 0;
  /** What it should do with itself. */
  rear = 0;
  bow = 0;
  laugh = 0;
  /** What it watches when it stands, or null. */
  eye: THREE.Vector3 | null = null;
  ridden = false;
  out = false;
  private q: Quad | null = null;
  private crowd: Crowd | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private burn: Fire | null = null;
  private heat = { value: 0 };
  private shown = false;
  private time = 0;
  private puff = 0;
  private tide = 0;
  private random;

  constructor(
    private ctx: Ctx,
    private world: World,
    private floor: Ground,
  ) {
    this.object.name = 'puca';
    this.random = ctx.rng('puca-body');
  }

  /** What the keeper sits on. */
  get mount(): Quad | null {
    return this.ridden && this.out ? this.q : null;
  }

  private make(): Quad {
    const { ctx } = this;
    const low = ctx.quality === 'low';
    const animal = pony(ctx.quality === 'high' ? 0.026 : low ? 0.042 : 0.032, ctx.quality === 'high' ? 1.5 : low ? 0.7 : 1.1);
    const [sx, sy, sz] = STRETCH;
    const { build, geometry } = animal;
    this.geometry = geometry;
    // Its face is all shadow, and the wrong size for a pony's.
    geometry.userData.hide = undefined;
    for (const k of ['position', 'aRoot']) {
      const a = geometry.attributes[k] as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) {
        const y = a.getY(i);
        a.setXYZ(i, a.getX(i) * sx, longer(y, a.getZ(i)) * sy, a.getZ(i) * sz);
      }
    }
    // Eyes are the only thing on it that is this small, plain and dark; give them their own colour.
    const eye = geometry.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < eye.count; i++) if (Math.abs(eye.getX(i) - 0.012) < 1e-4) eye.setXYZ(i, 1, 0, 1);
    const bones = build.bones.map((b) => ({
      ...b,
      at: [b.at[0] * sx, longer(b.at[1], b.at[2]) * sy, b.at[2] * sz] as [number, number, number],
    }));
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.5,
      side: THREE.DoubleSide,
      shadowSide: THREE.BackSide,
    });
    this.crowd = new Crowd(bones, geometry, mat, 1, true, ctx.uniforms.uTime, ctx.uniforms.uWind);
    const before = mat.onBeforeCompile;
    mat.customProgramCacheKey = () => 'puca';
    mat.onBeforeCompile = (s, renderer) => {
      before.call(mat, s, renderer);
      s.uniforms.uHeat = this.heat;
      s.uniforms.uBlow = ctx.uniforms.uTime;
      // The mane has no end: the further out it is the longer it runs.
      s.vertexShader = s.vertexShader.replace(
        'normalize(o + vec3(0.0, 1e-5, 0.0)) * len;',
        'normalize(o + vec3(0.0, 1e-5, 0.0)) * len * (1.12 + 0.5 * t * t0.w);',
      );
      // Only the coat has a moonlit edge: on strands, which are nearly all edge, it would turn the mane grey.
      s.fragmentShader = s.fragmentShader
        .replace('uGlow * (', 'uGlow * (vPart.y > 0.0 ? 0.03 : 1.0) * (')
        .replace('edge * edge * edge', 'pow(edge, 5.5)')
        .replace('float above = 0.35 + 0.65 *', 'float above = 0.12 + 0.88 *');
      s.fragmentShader = s.fragmentShader.replace('uniform vec3 uGlow;', 'uniform vec3 uGlow; uniform float uHeat, uBlow;').replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
          if (vPart.x < 0.01 && vColor.b > 0.9 && vColor.g < 0.1) {
            diffuseColor.rgb = vec3(0.02);
            totalEmissiveRadiance += vec3(1.0, 0.2, 0.02) * (3.4 + 3.0 * uHeat + 0.5 * sin(uBlow * 7.0));
          }
          if (vPart.x > 1.5 && vPart.y > 0.0) {
            // It frays into smoke, and there is fire at the roots when it has been fed.
            float id = dot(vRest, vec3(37.0, 19.0, 53.0));
            float fray = cNoise(vec3(id, vPart.y * 5.0 - uBlow * 2.6, (vPart.x - 2.0) * 6.0 + id));
            if (fray < smoothstep(0.35, 1.05, vPart.y) * 0.85) discard;
            float ember = cNoise(vec3(id * 3.0 + (vPart.x - 2.0) * 9.0, vPart.y * 9.0 - uBlow * 4.0, id)) * 0.7 + cNoise(vec3((vPart.x - 2.0) * 26.0, vPart.y * 5.0 - uBlow * 2.0, id)) * 0.3;
            totalEmissiveRadiance += vec3(1.0, 0.2, 0.025) * smoothstep(0.52, 0.85, ember) * exp(-vPart.y * 2.4) * (0.12 + 3.4 * uHeat);
            diffuseColor.rgb += vec3(0.02, 0.024, 0.034) * vPart.y;
          }`,
      );
    };
    // The moon finds its edges, or it would be a hole in the night.
    this.crowd.glow.value.setRGB(0.5, 0.62, 0.85);
    this.crowd.tint.set(TINT);
    this.object.add(this.crowd.mesh);
    this.burn = new Fire(low ? 180 : 360, ctx.uniforms.uWind);
    this.object.add(this.burn.mesh);
    const q = new Quad({
      ...build,
      bones,
      gaits: [2.6, 6.6, 11],
      back: build.back * sy,
      wide: 1.13,
      tail: 0.5,
      flex: 0.2,
      // Head up and neck arched, so that it can be seen over its rider's shoulder.
      run: [-0.34, 0.02, 0.3],
    });
    q.crowd = this.crowd;
    q.size = SIZE;
    q.onStep = (_foot, at) => this.strike(at);
    return q;
  }

  /** A hoof comes down: noise, sparks, and a print that burns for a while. */
  private strike(at: THREE.Vector3): void {
    const { burn, random, ctx } = this;
    const wet = this.tide - at.y;
    if (wet > 0.9) return;
    if (at.distanceToSquared(ctx.camera.position) < HEARD * HEARD)
      ctx.events.emit('pony:step', {
        position: at,
        surface: wet > 0.08 ? 'water' : this.world.surfaceAt(at.x, at.z),
        speed: Math.abs(this.speed),
      });
    const hard = clamp((this.speed - 5) / 14);
    if (hard <= 0) return;
    v.copy(at).y += 0.06;
    if (wet > 0.02) return this.splash(at, 5, 2.4);
    burn!.throw(PRINT, v, Math.sin(this.yaw), 0, Math.cos(this.yaw), 2 + 1.5 * this.fire, 0.15, 0.5 + 0.5 * this.fire);
    this.sparks(v, Math.round((2 + 4 * this.fire) * hard + random() * 2), 1.6 + 2 * hard);
  }

  /** Thrown up and back from under it. */
  sparks(at: THREE.Vector3, n: number, force: number): void {
    const { random } = this;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    for (let i = 0; i < n; i++) {
      const a = (random() - 0.5) * 2.4;
      const back = this.speed * (0.25 + 0.35 * random());
      const wide = Math.sin(a) * force;
      this.burn?.throw(
        SPARK,
        at,
        fx * back + fz * wide,
        force * (0.5 + random()),
        fz * back - fx * wide,
        0.35 + 0.5 * random(),
        0.011 + 0.012 * random(),
        random(),
      );
    }
  }

  splash(at: THREE.Vector3, n: number, force: number): void {
    const { random } = this;
    for (let i = 0; i < n; i++) {
      const a = random() * 6.283;
      const o = force * (0.2 + 0.6 * random());
      this.burn?.throw(
        DROP,
        at,
        Math.sin(a) * o + Math.sin(this.yaw) * this.speed * 0.3,
        force * (0.6 + 0.8 * random()),
        Math.cos(a) * o + Math.cos(this.yaw) * this.speed * 0.3,
        0.6 + 0.4 * random(),
        0.02 + 0.03 * random(),
        0,
      );
    }
  }

  /** All four feet at once. */
  pound(fall: number): void {
    if (!this.out) return;
    v.copy(this.at).y += 0.1;
    if (this.tide - this.at.y > 0.05) return this.splash(v, 30, 4);
    this.sparks(v, Math.round(12 + fall * 2.5), 2.6 + fall * 0.22);
    this.burn?.throw(FLARE, v, 0, 0, 0, 0.45, 1.5 + fall * 0.12, 0.5);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283;
      this.burn?.throw(SMOKE, v, Math.sin(a) * 3.4, 0.5, Math.cos(a) * 3.4, 0.9, 0.55, 0);
    }
  }

  /** It comes out of smoke and goes back into it. */
  cloud(): void {
    if (!this.burn) return;
    const { random } = this;
    for (let i = 0; i < 46; i++) {
      const a = random() * 6.283;
      v.set(
        this.at.x + Math.sin(this.yaw) * (random() - 0.5) * 2.4,
        this.at.y + 0.3 + random() * 1.8,
        this.at.z + Math.cos(this.yaw) * (random() - 0.5) * 2.4,
      );
      this.burn.throw(
        SMOKE,
        v,
        Math.sin(a) * 1.3,
        0.4 + random(),
        Math.cos(a) * 1.3,
        1.1 + random() * 1.1,
        0.7 + random() * 0.4,
        random() < 0.3 ? 0.7 : 0,
      );
    }
  }

  hide(): void {
    this.out = this.ridden = false;
  }

  update(dt: number, st: GameState): void {
    this.time += dt;
    this.tide = st.tide;
    if (!this.out && !this.q) return;
    const fresh = !this.q;
    const q = (this.q ??= this.make());
    this.burn!.update(dt);
    if (!this.out) {
      if (this.shown) {
        this.crowd!.begin(this.ctx.camera);
        this.crowd!.end();
      }
      this.shown = false;
      MOONLIT.value.setRGB(0, 0, 0);
      return;
    }
    if (!this.shown || fresh || q.at.distanceToSquared(this.at) > 60) q.place(this.at, this.yaw);
    this.shown = true;
    // Its rider has the same moon on her.
    const moon = damp(MOONLIT.value.b, this.ridden ? 0.62 : 0, 3, dt);
    MOONLIT.value.setRGB(moon * 0.62, moon * 0.76, moon);
    this.heat.value = damp(this.heat.value, Math.max(this.fire, 0.75 * clamp((this.speed - 6) / 14)), 4, dt);
    q.at.copy(this.at);
    q.yaw = this.yaw;
    q.speed = this.speed;
    const g = this.floor(this.at.x, this.at.z, this.at.y + 0.3);
    q.air = this.flying ? Math.max(0.05, this.at.y - g) : 0;
    q.rise = this.rise;
    q.rear = damp(q.rear, this.rear, this.rear > q.rear ? 6 : 5, dt);
    q.bow = damp(q.bow, this.bow, 3.2, dt);
    const W = q.want;
    const fast = clamp((this.speed - 8) / 10);
    const ha = this.laugh * Math.sin(this.time * 17);
    W.graze = this.bow * 0.5;
    W.alert = (1 - fast) * (1 - this.bow) * (0.75 + 0.25 * this.laugh);
    W.ears = -0.7 * Math.max(fast, this.laugh);
    W.tail = 0.25 + 0.4 * fast;
    W.jaw = this.laugh * (0.5 + 0.5 * Math.sin(this.time * 17 + 1));
    W.lookYaw = -this.lean * 0.3 * fast;
    W.lookPitch = this.laugh * 0.35 + ha * 0.25;
    if (this.eye && fast === 0 && !this.ridden) {
      const a = Math.atan2(this.eye.x - this.at.x, this.eye.z - this.at.z) - this.yaw;
      W.lookYaw = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.2, 1.2);
    }
    q.update(dt, this.floor);
    // It goes into a turn like something that does not expect to fall.
    q.roll += this.lean * -0.2 * fast;
    const C = this.crowd!;
    C.tint[3] = 0.35 + clamp(this.speed * 0.062, 0, 1.25);
    C.begin(this.ctx.camera);
    q.draw();
    C.end();
    this.smoke(dt);
  }

  /** Off the crest of the neck and the end of the tail. */
  private smoke(dt: number): void {
    const near = this.at.distanceToSquared(this.ctx.camera.position) < 90 * 90;
    if (!near) return;
    const { random } = this;
    this.puff += dt * lerp(9, this.ctx.quality === 'low' ? 26 : 54, clamp(this.speed / 18));
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const tilt = this.q!.pitch;
    while (this.puff > 1) {
      this.puff--;
      const tail = random() < 0.3;
      const u = random();
      const y = (tail ? 0.85 + 0.25 * u : 1.38 + 0.36 * u) * SIZE;
      const z = (tail ? -0.75 - 0.35 * u : 0.3 + 0.5 * u - 0.25 * clamp(this.speed / 12)) * SIZE;
      const up = y * Math.cos(tilt) + z * Math.sin(tilt);
      const on = z * Math.cos(tilt) - y * Math.sin(tilt) * 0.4;
      const wide = (random() - 0.5) * 0.3;
      v2.set(this.at.x + s * on + c * wide, this.at.y + up + (this.rear > 0.1 ? 0.3 : 0), this.at.z + c * on - s * wide);
      const go = this.speed * 0.42;
      this.burn!.throw(
        SMOKE,
        v2,
        s * go + (random() - 0.5) * 0.7,
        0.2 + this.rise * 0.3 + random() * 0.4,
        c * go + (random() - 0.5) * 0.7,
        0.55 + random() * 0.75,
        0.13 + 0.15 * random(),
        random() < 0.25 + 0.4 * this.fire ? 0.4 + this.fire : 0,
      );
      if (this.fire > 0.3 && random() < this.fire * 0.25)
        this.burn!.throw(SPARK, v2, s * go, 0.6 + random(), c * go, 0.6 + random() * 0.5, 0.008, random() * 0.6);
    }
  }

  dispose(): void {
    this.crowd?.dispose();
    this.geometry?.dispose();
    this.burn?.dispose();
    this.object.removeFromParent();
  }
}
