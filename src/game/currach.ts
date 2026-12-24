/** The currach at the pier: tarred canvas on a frame of laths, two oars, and the sea under it. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ColliderIndex } from '../core/colliders';
import { angleTo, clamp, damp, smoothstep } from '../core/math';
import { grain, tarred, timber } from './timber';
import { swellAt, type Swell } from '../core/swell';
import type { Afloat, Ctx, GameState, Spot, World } from '../core/types';

const TAR = 0x24282b;
const LATH = 0xa88a5c;
const RAIL = 0x8c6f48;
const CANVAS = 0x4d4a42;
const BLADE = 0xc9a878;
const ROPE = 0xb59a66;

const LENGTH = 5.8;
const STERN = -2.6;
/** Where the oars turn: across, up, along. */
const PIN = new THREE.Vector3(0.6, 0.47, -0.02);
/** From the pin to the grips, and to the tip of the blade. */
const INBOARD = 0.46;
const OUTBOARD = 1.95;
const PULL = 0.45;
const EASY = 4.4;
const HARD = 7.4;
/** Water the boat needs under it. */
const DRAUGHT = 0.32;
const WAKE = 56;

/** The hull `t` of the way from stern to bow: half its width, the rail's height and the keel's. */
function section(t: number): { wide: number; rail: number; keel: number } {
  const fore = clamp((t - 0.5) / 0.5);
  const aft = clamp((0.5 - t) / 0.5);
  return {
    wide: 0.62 * (1 - 0.3 * aft * aft) * Math.sqrt(Math.max(0, 1 - fore ** 2.6)) + 0.02,
    rail: 0.43 + 0.42 * fore ** 2.2 + 0.05 * aft,
    keel: -0.13 + 0.62 * fore ** 3 + 0.08 * aft * aft,
  };
}
/** A point of the hull: `a` goes 0..1 from her right rail, under the keel, to her left. */
function skin(t: number, a: number, inset: number, out: THREE.Vector3): THREE.Vector3 {
  const { wide, rail, keel } = section(t);
  const turn = a * Math.PI;
  const x = Math.cos(turn);
  const y = Math.sin(turn);
  // Flatter underneath than a circle, as they are.
  const px = Math.sign(x) * Math.abs(x) ** 0.72 * (wide - inset);
  const py = rail - (rail - keel - inset) * y ** 0.72;
  return out.set(px, py, STERN + t * LENGTH);
}

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  if (!out.attributes.normal) out.computeVertexNormals();
  const c = new THREE.Color(color);
  const n = out.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return grain(out);
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color);
function lath(points: THREE.Vector3[], r: number, color: number, sides = 5): THREE.BufferGeometry {
  return paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, r, sides), color);
}

function sheet(inset: number, inwards: boolean): THREE.BufferGeometry {
  const along = 44;
  const across = 26;
  const at: number[] = [];
  const index: number[] = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= along; i++) {
    for (let j = 0; j <= across; j++) skin(i / along, j / across, inset, p).toArray(at, at.length);
  }
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + across + 1;
      if (inwards) index.push(a, a + 1, b, a + 1, b + 1, b);
      else index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function hullGeometry(): { tar: THREE.BufferGeometry; wood: THREE.BufferGeometry; lid: THREE.BufferGeometry } {
  const parts: THREE.BufferGeometry[] = [paint(sheet(0.022, true), CANVAS)];
  const p = () => new THREE.Vector3();
  // Laths run the length of her, ribs across.
  for (let j = 1; j < 10; j++) {
    parts.push(lath(Array.from({ length: 12 }, (_, i) => skin(0.01 + (i / 11) * 0.95, j / 10, 0.035, p())), 0.013, LATH, 4));
  }
  for (let i = 0; i < 13; i++) {
    parts.push(lath(Array.from({ length: 11 }, (_, j) => skin(0.03 + (i / 12) * 0.86, j / 10, 0.055, p())), 0.016, LATH, 4));
  }
  for (const side of [0, 1]) {
    const rail = Array.from({ length: 14 }, (_, i) => skin(i / 13, side, 0, p()));
    parts.push(lath(rail, 0.032, RAIL, 6));
    parts.push(lath(Array.from({ length: 14 }, (_, i) => skin(0.01 + (i / 13) * 0.93, side ? 0.9 : 0.1, 0.04, p())), 0.02, RAIL, 6));
  }
  // A post closes the bow, where the two sides meet.
  const stem = [skin(0.9, 0.5, 0, p()), skin(0.96, 0.5, 0, p()), skin(1, 0.5, 0, p()), p().set(0, section(1).rail + 0.03, STERN + LENGTH + 0.01)];
  parts.push(lath(stem, 0.036, RAIL, 6));
  // The flat stern, three seats, and pins for the oars.
  const back = section(0);
  parts.push(box(back.wide * 1.9, 0.09, 0.05, 0, back.rail - 0.02, STERN, RAIL));
  const board = new THREE.Shape(Array.from({ length: 19 }, (_, j) => skin(0, j / 18, 0, p())).map((v) => new THREE.Vector2(v.x, v.y)));
  parts.push(paint(new THREE.ExtrudeGeometry(board, { depth: 0.03, bevelEnabled: false }).translate(0, 0, STERN - 0.015), RAIL));
  for (const [z, deep] of [[0.42, 0.26], [-1.25, 0.24], [1.75, 0.24]]) {
    const { wide } = section((z - STERN) / LENGTH);
    parts.push(box(wide * 1.86, 0.035, deep, 0, 0.27, z, RAIL));
  }
  for (const s of [1, -1]) {
    parts.push(box(0.1, 0.07, 0.34, s * PIN.x, PIN.y - 0.05, PIN.z, RAIL));
    parts.push(paint(new THREE.CylinderGeometry(0.017, 0.02, 0.2, 7).translate(s * PIN.x, PIN.y + 0.04, PIN.z + 0.05), BLADE));
  }
  // A loop of rope holds each oar to its pin, and cord ties the seats to the rail.
  for (const s of [1, -1]) {
    parts.push(paint(new THREE.TorusGeometry(0.062, 0.011, 6, 18).rotateY(Math.PI / 2).rotateZ(0.3 * s).translate(s * PIN.x, PIN.y + 0.02, PIN.z + 0.02), ROPE));
    for (const z of [0.42, -1.25, 1.75]) {
      const { wide } = section((z - STERN) / LENGTH);
      for (const off of [-0.07, 0, 0.07]) parts.push(paint(new THREE.TorusGeometry(0.036, 0.007, 5, 10).translate(s * wide * 0.9, 0.275, z + off), ROPE));
    }
  }
  // Boards to put her feet against, and a coil of rope in the stern.
  parts.push(box(0.7, 0.05, 0.06, 0, 0.02, -0.52, RAIL));
  const coil = Array.from({ length: 90 }, (_, i) => {
    const a = i * 0.42;
    const turn = Math.floor(a / (Math.PI * 2));
    const out = 0.2 - 0.034 * (turn % 3) + 0.006 * Math.sin(i * 1.7);
    return new THREE.Vector3(0.1 + Math.sin(a) * out, 0.02 + 0.024 * Math.floor(turn / 3) + 0.012 * (turn % 3) + 0.004 * Math.sin(i * 2.3), -2 + Math.cos(a) * out);
  });
  parts.push(paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), 260, 0.0135, 6), ROPE));
  const lid: THREE.Vector3[] = [];
  for (let i = 0; i < 20; i++) {
    const [a, b, c, d] = [skin(i / 20, 0, 0, p()), skin(i / 20, 1, 0, p()), skin((i + 1) / 20, 0, 0, p()), skin((i + 1) / 20, 1, 0, p())];
    lid.push(a, c, b, b, c, d);
  }
  return {
    tar: paint(sheet(0, false), TAR),
    wood: mergeGeometries(parts),
    lid: new THREE.BufferGeometry().setFromPoints(lid).translate(0, -0.03, 0),
  };
}

/** Thin at the edges and thick down the middle, and hardly wider than the loom. */
function blade(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 14, 1, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i) + 0.5;
    const across = p.getZ(i) * 2;
    const wide = 0.03 + 0.026 * smoothstep(0.02, 0.3, k) - 0.012 * smoothstep(0.93, 1, k);
    const thick = (0.026 - 0.017 * smoothstep(0.02, 0.4, k)) * (1 - 0.62 * across * across);
    p.setXYZ(i, 0.95 + k, across * wide, p.getY(i) * 2 * thick);
  }
  g.computeVertexNormals();
  return g.rotateX(Math.PI / 2);
}

/** Along +X, with the pin at the origin. Currach oars have hardly any blade. */
function oarGeometry(): THREE.BufferGeometry {
  const parts = [
    paint(new THREE.CylinderGeometry(0.019, 0.019, 0.15, 8).rotateZ(Math.PI / 2).translate(-INBOARD, 0, 0), BLADE),
    paint(new THREE.CylinderGeometry(0.03, 0.026, 1.4, 8).rotateZ(Math.PI / 2).translate(0.32, 0, 0), BLADE),
    box(0.3, 0.075, 0.075, 0.02, 0, 0, RAIL),
    paint(blade(), BLADE),
    // Leather where it rubs, and rope round it.
    paint(new THREE.CylinderGeometry(0.036, 0.035, 0.2, 10).rotateZ(Math.PI / 2).translate(0.19, 0, 0), 0x4a2f1c),
  ];
  return mergeGeometries(parts);
}

const v1 = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const swell: Swell = { height: 0, slopeX: 0, slopeZ: 0 };
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const tilt = new THREE.Quaternion();

export class Currach {
  readonly object = new THREE.Group();
  readonly afloat: Afloat;
  /** She is in it. */
  manned = false;
  /** How well it is being pulled: 1 is as usual. */
  vigour = 1;
  /** How quick the stroke is: 1 is as usual. */
  tempo = 1;
  /** Where it is tied up at the pier, and the place on the pier to step in from. */
  readonly mooring: Spot;
  readonly step: Spot;

  private hull = new THREE.Group();
  private oars: THREE.Mesh[] = [];
  private oarAt = { sweep: 0.2, dip: -0.12 };
  private roll = 0;
  private pitch = 0;
  private lift = 0;
  private rolling = 0;
  private turning = 0;
  private wake: THREE.Mesh;
  private wakeAt: { x: number; z: number; yaw: number; born: number; strong: number }[] = [];
  private lastWake = 0;
  private struck = 0;

  constructor(private ctx: Ctx, private world: World, private colliders: ColliderIndex, private state: GameState, pier: { position: THREE.Vector3; yaw: number }, private quiet = false) {
    const c = Math.cos(pier.yaw);
    const s = Math.sin(pier.yaw);
    const at = (x: number, z: number) => new THREE.Vector3(pier.position.x + x * c + z * s, 0, pier.position.z - x * s + z * c);
    // Whichever side of the pier's end has the deeper water.
    const side = world.heightAt(at(5.2, 25).x, at(5.2, 25).z) < world.heightAt(at(-5.2, 25).x, at(-5.2, 25).z) ? 1 : -1;
    this.mooring = { position: at(side * 5.1, 25.5), yaw: pier.yaw };
    const step = at(side * 2.1, 25.5);
    step.y = world.heightAt(step.x, step.z);
    this.step = { position: step, yaw: pier.yaw + (side * Math.PI) / 2 };

    this.afloat = {
      position: this.mooring.position.clone(), quaternion: new THREE.Quaternion(), yaw: pier.yaw, speed: 0, phase: PULL, effort: 0,
      seat: new THREE.Vector3(0, 0.29, 0.42), feet: new THREE.Vector3(0, 0.02, -0.46),
      handL: new THREE.Vector3(), handR: new THREE.Vector3(), bow: new THREE.Vector3(0, 0.29, 1.72),
    };

    const { tar, wood, lid } = hullGeometry();
    const shadows = ctx.quality !== 'low';
    const skinMesh = new THREE.Mesh(tar, tarred());
    const woodMesh = new THREE.Mesh(wood, timber(0.82));
    // Nothing to see, but the sea is not drawn where it lies, and so never inside the boat.
    const dry = new THREE.Mesh(lid, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide }));
    dry.renderOrder = 9;
    const oar = oarGeometry();
    const oarWood = timber(0.7);
    for (const s of [1, -1]) {
      const mesh = new THREE.Mesh(oar, oarWood);
      mesh.position.set(s * PIN.x, PIN.y + 0.03, PIN.z);
      this.oars.push(mesh);
    }
    this.hull.add(skinMesh, woodMesh, dry, ...this.oars);
    for (const m of [skinMesh, woodMesh, ...this.oars]) m.castShadow = m.receiveShadow = shadows;
    this.wake = this.makeWake();
    this.object.add(this.hull, this.wake);
    this.settle(1 / 60, 1);
  }

  private makeWake(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    const n = WAKE * 4;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aFoam', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < WAKE - 1; i++) {
      for (const k of [0, 2]) {
        const a = i * 4 + k;
        index.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
      }
    }
    g.setIndex(index);
    const { uniforms } = this.ctx;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: uniforms.uTime, uLight: { value: new THREE.Color(1, 1, 1) } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 aFoam; varying vec3 vFoam; varying vec2 vAt;
        void main() { vFoam = aFoam; vAt = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uLight; varying vec3 vFoam; varying vec2 vAt;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          // x across the band, y how fresh, z how strong
          float edge = smoothstep(0.0, 0.5, vFoam.x) * smoothstep(1.0, 0.5, vFoam.x);
          float lace = noise(vAt * 5.0 + uTime * 0.2) * 0.65 + noise(vAt * 13.0 - uTime * 0.3) * 0.35;
          float a = vFoam.z * smoothstep(0.0, 0.3, edge * (0.45 + 0.4 * vFoam.y) + lace * 0.62 - 0.62);
          if (a < 0.01) discard;
          gl_FragColor = vec4(uLight, a * 0.62);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 11;
    for (let i = 0; i < WAKE; i++) this.wakeAt.push({ x: 0, z: 0, yaw: 0, born: -100, strong: 0 });
    return mesh;
  }

  private depth(x: number, z: number): number {
    return this.state.tide - this.world.heightAt(x, z);
  }

  /** Back to the pier, tied up. */
  moor(): void {
    const { afloat } = this;
    afloat.position.copy(this.mooring.position);
    afloat.yaw = this.mooring.yaw;
    afloat.speed = this.turning = 0;
    afloat.effort = 0;
  }

  /** Every step while she rows. The view decides which way is forward, as it does on foot. */
  row(dt: number, mx: number, my: number, hard: boolean, cameraYaw: number): void {
    const a = this.afloat;
    const s = Math.sin(cameraYaw);
    const c = Math.cos(cameraYaw);
    let amount = Math.min(1, Math.hypot(mx, my));
    const { position: pos } = a;
    let want = Math.atan2(s * my - c * mx, c * my + s * mx);
    // Far enough out, the current sets for home.
    const out = Math.hypot(pos.x, pos.z);
    const home = Math.atan2(-pos.x, -pos.z);
    if (out > 690) {
      const k = clamp((out - 690) / 60);
      want += angleTo(want, home) * k;
      if (k > 0.6) amount = Math.max(amount, 0.4);
    }
    const off = amount > 0.08 ? angleTo(a.yaw, want) : 0;
    a.effort = damp(a.effort, amount > 0.08 ? (hard ? 1 : 0.55) * (0.6 + 0.4 * amount) : 0, 3, dt);

    // She always finishes a stroke before she rests.
    const before = a.phase;
    if (amount > 0.08 || (before > 0.02 && before < 0.97)) {
      a.phase += (dt * this.tempo) / (2.3 - 0.85 * a.effort);
      if (a.phase >= 1) {
        a.phase -= 1;
        this.struck += 1;
        if (!this.quiet) this.ctx.events.emit('boat:stroke', { position: pos, effort: a.effort });
      }
    }
    const pulling = a.phase < PULL && amount > 0.08 ? Math.sin((a.phase / PULL) * Math.PI) : 0;
    const top = (hard ? HARD : EASY) * this.vigour * amount * clamp(1.1 - Math.abs(off) * 0.5, 0.12, 1);
    // The pull does the work, and she glides between.
    a.speed += pulling * Math.max(0, top - a.speed * 0.72) * 1.9 * dt;
    a.speed *= Math.exp(-(0.22 + 0.035 * Math.abs(a.speed)) * dt);
    this.turning = damp(this.turning, clamp(off * 1.6, -1, 1) * (0.85 + 0.25 * pulling), 2.2, dt);
    a.yaw += this.turning * dt;
    this.move(dt);
  }

  private move(dt: number): void {
    const a = this.afloat;
    const { position: pos } = a;
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    pos.x += fx * a.speed * dt;
    pos.z += fz * a.speed * dt;
    // Feel for the bottom and for rocks at the bow, amidships and at the stern.
    for (const d of [2.5, 0, -2.2]) {
      v1.set(pos.x + fx * d, this.state.tide - 0.2, pos.z + fz * d);
      const x = v1.x;
      const z = v1.z;
      this.colliders.resolve(v1, 0.75, 1.2, 0);
      const short = DRAUGHT - this.depth(v1.x, v1.z);
      if (short > 0) {
        const e = 1.5;
        const gx = this.depth(x + e, z) - this.depth(x - e, z);
        const gz = this.depth(x, z + e) - this.depth(x, z - e);
        const flat = Math.hypot(gx, gz) || 1;
        const push = Math.min(short * 1.2, 3 * dt);
        v1.x += (gx / flat) * push;
        v1.z += (gz / flat) * push;
      }
      const dx = v1.x - x;
      const dz = v1.z - z;
      if (!dx && !dz) continue;
      pos.x += dx;
      pos.z += dz;
      // Nudged at one end, she turns.
      a.yaw += clamp((dx * fz - dz * fx) * d * 0.12, -0.03, 0.03);
      if ((dx * fx + dz * fz) * a.speed < 0) a.speed *= Math.exp(-6 * dt);
    }
  }

  /** Lies on the water: height and tilt from the swell under her ends and sides. */
  private settle(dt: number, k: number): void {
    const a = this.afloat;
    const { position: pos } = a;
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    const height = (along: number, across: number) => {
      const x = pos.x + fx * along + fz * across;
      const z = pos.z + fz * along - fx * across;
      return swellAt(x, z, this.depth(x, z), this.state, swell).height;
    };
    const bow = height(2, 0);
    const stern = height(-2, 0);
    const left = height(0, 0.6);
    const right = height(0, -0.6);
    this.lift = damp(this.lift, (bow + stern + left + right) / 4, 9 * k, dt);
    this.pitch = damp(this.pitch, clamp((stern - bow) / 4, -0.3, 0.3) - 0.012 * a.effort * Math.sin(a.phase * 6.283), 6 * k, dt);
    const lean = clamp((left - right) / 1.2, -0.22, 0.22) * 0.7 - this.turning * 0.05 * clamp(Math.abs(a.speed) / 3);
    // A round hull rocks a little past where it settles.
    this.rolling += ((lean - this.roll) * 26 - this.rolling * 3.2) * dt;
    this.roll += this.rolling * dt;
    pos.y = this.state.tide + this.lift;
    a.quaternion.setFromEuler(euler.set(this.pitch, a.yaw, this.roll));
    this.hull.position.copy(pos);
    this.hull.quaternion.copy(a.quaternion);
  }

  /** Where the blades are. The sweep goes from the bow (+) to the stern (-), and the dip is into the water. */
  private pose(dt: number): void {
    const a = this.afloat;
    const { oarAt } = this;
    const working = a.effort > 0.04 || (a.phase > 0.02 && a.phase < 0.97);
    let sweep = 0.12;
    let dip = this.manned ? 0.1 : 0.02;
    let ease = 3;
    if (this.manned && working) {
      const f = a.phase;
      ease = 30;
      if (f < PULL) {
        const k = f / PULL;
        sweep = 0.62 - 1.2 * smoothstep(0, 1, k);
        dip = 0.33 * smoothstep(0, 0.16, k) * smoothstep(1, 0.86, k);
      } else {
        const k = (f - PULL) / (1 - PULL);
        sweep = -0.58 + 1.2 * smoothstep(0, 1, k);
        dip = -0.03 - 0.09 * Math.sin(k * Math.PI);
      }
    } else if (!this.manned) sweep = -1.25; // shipped along her sides
    oarAt.sweep = damp(oarAt.sweep, sweep, ease, dt);
    oarAt.dip = damp(oarAt.dip, dip, ease, dt);
    this.oars.forEach((mesh, i) => {
      const s = i === 0 ? 1 : -1;
      const turn = clamp(this.turning, -1, 1) * s * -0.12;
      const sweep = oarAt.sweep * (1 + (working ? turn : 0));
      const flat = Math.cos(oarAt.dip);
      v1.set(s * Math.cos(sweep) * flat, -Math.sin(oarAt.dip), Math.sin(sweep) * flat);
      mesh.quaternion.setFromUnitVectors(X, v1);
      // Feathered on the way back.
      tilt.setFromAxisAngle(X, working && a.phase > PULL ? 1.2 : 0.1);
      mesh.quaternion.multiply(tilt);
      // She faces the stern, so her left hand is on this frame's right.
      (s > 0 ? a.handR : a.handL).copy(mesh.position).addScaledVector(v1, -INBOARD);
    });
  }

  /** The tip of an oar in the world, for the drops off it. */
  tip(side: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
    const mesh = this.oars[side > 0 ? 0 : 1];
    return out.set(OUTBOARD - 0.25, 0, 0).applyQuaternion(mesh.quaternion).add(mesh.position)
      .applyQuaternion(this.hull.quaternion).add(this.hull.position);
  }

  private spread(): void {
    const a = this.afloat;
    const now = this.state.time;
    const fx = Math.sin(a.yaw);
    const fz = Math.cos(a.yaw);
    const head = this.wakeAt[0];
    if (now - this.lastWake > 0.16) {
      this.lastWake = now;
      const spare = this.wakeAt.pop()!;
      this.wakeAt.unshift(spare);
      spare.born = now;
    }
    const front = this.wakeAt[0] ?? head;
    front.x = a.position.x + fx * 1.9;
    front.z = a.position.z + fz * 1.9;
    front.yaw = a.yaw;
    front.born = now;
    // In the cave it is another sort of light that she leaves behind her.
    front.strong = this.manned ? clamp((a.speed - 0.8) / 4) * (1 - 0.85 * (this.world.inCave?.(front.x, front.z) ?? 0)) : 0;
    const g = this.wake.geometry;
    const at = g.attributes.position as THREE.BufferAttribute;
    const foam = g.attributes.aFoam as THREE.BufferAttribute;
    let any = false;
    this.wakeAt.forEach((w, i) => {
      const age = now - w.born;
      const life = clamp(1 - age / 6);
      any ||= w.strong * life > 0.01;
      const nx = Math.cos(w.yaw);
      const nz = -Math.sin(w.yaw);
      const y = this.state.tide + 0.035 + swellAt(w.x, w.z, this.depth(w.x, w.z), this.state, swell).height;
      const middle = 0.22 + Math.min(age, 0.5) * 0.75 + age * 0.4;
      const wide = 0.12 + age * 0.13;
      for (let k = 0; k < 4; k++) {
        const s = k < 2 ? 1 : -1;
        const off = s * (middle + (k % 2 ? wide : -wide));
        at.setXYZ(i * 4 + k, w.x + nx * off, y, w.z + nz * off);
        foam.setXYZ(i * 4 + k, k % 2, life, w.strong * life);
      }
    });
    this.wake.visible = any;
    if (!any) return;
    at.needsUpdate = foam.needsUpdate = true;
    const { sunColor } = this.world.sky;
    const top = Math.max(sunColor.r, sunColor.g, sunColor.b, 0.001);
    const day = this.state.dayTime % 1;
    const bright = 0.13 + 0.8 * clamp(Math.sin((day - 0.2) * Math.PI * 1.66)) * (day > 0.2 && day < 0.8 ? 1 : 0);
    const light = (this.wake.material as THREE.ShaderMaterial).uniforms.uLight.value as THREE.Color;
    light.setRGB(bright * (0.5 + (0.5 * sunColor.r) / top), bright * (0.5 + (0.5 * sunColor.g) / top), bright * (0.5 + (0.5 * sunColor.b) / top));
  }

  /** The nearest firm ground she could step out on to, or null. */
  shore(out: THREE.Vector3): THREE.Vector3 | null {
    const { position: pos, yaw } = this.afloat;
    if (pos.distanceTo(this.mooring.position) < 7) return out.copy(this.step.position);
    for (const reach of [2.2, 3.6, 5, 6.4]) {
      for (let i = 0; i < 12; i++) {
        const a = yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6);
        // Not standing in the boat.
        if (Math.abs(Math.sin(a - yaw)) * reach < 1.3 && Math.abs(Math.cos(a - yaw)) * reach < 4.2) continue;
        const x = pos.x + Math.sin(a) * reach;
        const z = pos.z + Math.cos(a) * reach;
        const y = this.world.heightAt(x, z);
        if (y < this.state.tide - 0.3 || y > this.state.tide + 1.4) continue;
        const further = this.world.heightAt(x + Math.sin(a) * 2, z + Math.cos(a) * 2);
        if (further - y > 1.6 || further < this.state.tide - 0.4) continue;
        if (this.colliders.topAt(x, z, y + 3) > y) continue;
        return out.set(x, y, z);
      }
    }
    return null;
  }

  update(dt: number): void {
    if (!this.manned) {
      const a = this.afloat;
      a.speed *= Math.exp(-1.5 * dt);
      a.effort = 0;
      a.phase = PULL;
      this.turning = damp(this.turning, 0, 2, dt);
    }
    // Only worth the sums when somebody could see it.
    const far = this.afloat.position.distanceTo(this.ctx.camera.position) > 420;
    this.hull.visible = !far;
    if (far) return;
    this.settle(dt, 1);
    this.pose(dt);
    this.spread();
  }
}
