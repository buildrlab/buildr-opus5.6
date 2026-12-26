/** What stands on the field: lines, goals, nets, flags, the bench with the balls and hurleys, and the scoreboard. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Collider, SharedUniforms } from '../core/types';
import { settle } from '../life/steady';
import { GOAL } from './flight';
import { hurleyGeometry } from './hurley';
import type { Tally } from './score';

const WHITE = 0xf1efe6;
const ASH = 0xd9b57c;
const TAR = 0x2a2420;
const TIMBER = 0x7d6a52;

export type FlagColour = 'green' | 'white' | 'orange';
const FLAG = { green: new THREE.Color(0x0f8a3c), white: new THREE.Color(1.6, 1.56, 1.46), orange: new THREE.Color(0xf07a14) };

/** A solid of one colour, ready to be merged with the rest. */
function part(g: THREE.BufferGeometry, color: number, at: [number, number, number] = [0, 0, 0], turn: [number, number, number] = [0, 0, 0]): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  out.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at));
  const c = new THREE.Color(color);
  const n = out.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
const rod = (r: number, h: number, sides = 12) => new THREE.CylinderGeometry(r, r, h, sides);

export interface Shape { length: number; width: number }

export class Pitch {
  readonly object = new THREE.Group();
  /** In the field's own frame; the owner turns them into the world's. */
  readonly solids: Collider[] = [];
  /** Where the bench stands, field frame. */
  readonly bench: THREE.Vector3;
  private uniforms = { uHit: { value: new THREE.Vector4(0, 0, 0, 0) }, uEnd: { value: 1 } };
  private flagGoal: number[] = [];
  private flagNow: number[] = [];
  private flags: THREE.InstancedMesh;
  private flagUp: THREE.InstancedBufferAttribute;
  private flagHold = 0;
  private board: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture };
  private lines: THREE.Mesh;
  private trash: { dispose(): void }[] = [];

  constructor(readonly shape: Shape, shared: SharedUniforms, shadows: boolean) {
    this.bench = new THREE.Vector3(shape.width / 2 + 2.4, 0, shape.length / 2 - 30);
    this.lines = this.drawLines();
    this.object.add(this.lines);
    const solid = this.buildSolids(shadows);
    this.object.add(solid, this.buildNets());
    [this.flags, this.flagUp] = this.buildFlags(shared);
    this.object.add(this.flags);
    this.board = this.buildBoard();
  }

  private keep<T extends { dispose(): void }>(t: T): T {
    this.trash.push(t);
    return t;
  }

  /** One flat sheet; the lines are worked out in the shader, so they stay crisp close to and do not shimmer far off. */
  private drawLines(): THREE.Mesh {
    const { length, width } = this.shape;
    const g = this.keep(new THREE.PlaneGeometry(width + 1, length + 1).rotateX(-Math.PI / 2));
    const m = this.keep(new THREE.MeshStandardMaterial({
      color: WHITE, roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    }));
    m.onBeforeCompile = (s) => {
      s.uniforms.uField = { value: new THREE.Vector2(width / 2, length / 2) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vField;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvField = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
        varying vec2 vField; uniform vec2 uField;
        // Line from distance to its middle: 9 cm wide, never thinner than a pixel but fading as it would.
        float mark(float d, float px) { float w = 0.05; float e = max(w, px * 0.6); return (1.0 - smoothstep(e - px * 0.5, e + px * 0.5, abs(d))) * min(1.0, w / e * 1.15); }
        float within(float v, float a, float px) { return 1.0 - smoothstep(a, a + max(px, 0.02), abs(v)); }
        float rough(vec2 p) { return fract(sin(dot(floor(p * 34.0), vec2(12.9, 78.2))) * 43758.5); }`)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        { vec2 p = vField; vec2 f = fwidth(p); float px = max(f.x, f.y);
          float L = uField.y, W = uField.x, a = 0.0;
          a = max(a, mark(abs(p.x) - W, px) * within(p.y, L, px));
          float in1 = within(p.x, W, px);
          a = max(a, mark(abs(p.y) - L, px) * in1);
          float z = L - abs(p.y); // metres out from the nearer goal line
          a = max(a, mark(z - 13.0, px) * in1);
          a = max(a, mark(z - 20.0, px) * in1);
          a = max(a, mark(z - 45.0, px) * in1);
          a = max(a, mark(p.y, px) * within(p.x, 5.0, px));
          // small and large rectangles
          a = max(a, mark(abs(p.x) - 7.0, px) * step(z, 4.5) * step(0.0, z));
          a = max(a, mark(z - 4.5, px) * within(p.x, 7.0, px));
          a = max(a, mark(abs(p.x) - 9.5, px) * step(z, 13.0) * step(0.0, z));
          // the D on the 20, and the 40 metre arc
          a = max(a, mark(length(vec2(p.x, z - 20.0)) - 13.0, px) * step(20.0, z));
          a = max(a, mark(length(vec2(p.x, z)) - 40.0, px) * step(20.0, z) * in1);
          // penalty spot
          a = max(a, 1.0 - smoothstep(0.11, 0.11 + max(px, 0.02), length(vec2(p.x, z - 11.0))));
          float worn = mix(0.62 + 0.38 * rough(p), 0.86, smoothstep(0.01, 0.05, px));
          diffuseColor.a = a * worn * 0.94;
          if (diffuseColor.a < 0.01) discard; }`);
    };
    m.customProgramCacheKey = () => 'gaa-lines';
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = 0.025;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    return mesh;
  }

  private buildSolids(shadows: boolean): THREE.Mesh {
    const { length, width } = this.shape;
    const parts: THREE.BufferGeometry[] = [];
    const { half, bar, post, height, deep, deepTop } = GOAL;
    for (const end of [1, -1]) {
      const z = (length / 2) * end;
      for (const s of [1, -1]) {
        const x = s * (half + post);
        parts.push(part(rod(post, height + 0.4, 16), WHITE, [x, height / 2 - 0.2, z]));
        parts.push(part(new THREE.SphereGeometry(post * 1.02, 12, 6), WHITE, [x, height, z]));
        // sleeve at the foot, the club's colours
        parts.push(part(rod(post + 0.045, 1.5, 16), 0x17603a, [x, 0.75, z]));
        parts.push(part(rod(post + 0.05, 0.14, 16), 0xe0b23a, [x, 1.46, z]));
        // stanchions the net hangs from
        parts.push(part(rod(0.022, deepTop, 6), 0x8d9290, [x, bar, z + (deepTop / 2) * end], [Math.PI / 2, 0, 0]));
        const run = deep - deepTop;
        const slant = Math.hypot(run, bar);
        parts.push(part(rod(0.022, slant, 6), 0x8d9290, [x, bar / 2, z + ((deepTop + deep) / 2) * end], [-Math.atan2(run, bar) * end, 0, 0]));
        this.solids.push({ kind: 'cylinder', x, z, r: post + 0.05, y0: -1, y1: height });
        this.solids.push({ kind: 'box', x, z: z + deep * 0.5 * end, hx: 0.06, hz: deep * 0.5, yaw: 0, y0: -1, y1: bar });
      }
      parts.push(part(rod(post, half * 2 + post * 2, 16), WHITE, [0, bar, z], [0, 0, Math.PI / 2]));
      parts.push(part(rod(0.02, half * 2 + 0.2, 6), 0x8d9290, [0, bar, z + deepTop * end], [0, 0, Math.PI / 2]));
      this.solids.push({ kind: 'box', x: 0, z: z + deep * end, hx: half, hz: 0.08, yaw: 0, y0: -1, y1: bar * 0.8 });
      // staffs for the umpires' flags
      for (const s of [1, -1]) parts.push(part(rod(0.018, 2.5, 6), ASH, [s * (half + 1.15), 1.2, z + 0.5 * end]));
    }
    for (const sx of [1, -1]) for (const z of [length / 2, 0, -length / 2]) parts.push(part(rod(0.016, 1.5, 6), WHITE, [sx * (width / 2), 0.75, z]));

    // A bench, a string bag of footballs, and hurleys leaning where they were left.
    const b = this.bench;
    for (const dz of [-0.8, 0.8]) parts.push(part(new THREE.BoxGeometry(0.34, 0.44, 0.09), TIMBER, [b.x, 0.22, b.z + dz]));
    parts.push(part(new THREE.BoxGeometry(0.4, 0.06, 2.1), 0x927c60, [b.x, 0.47, b.z]));
    parts.push(part(new THREE.BoxGeometry(0.05, 0.16, 2.1), 0x927c60, [b.x + 0.2, 0.8, b.z], [0, 0, -0.16]));
    for (const dz of [-0.8, 0.8]) parts.push(part(new THREE.BoxGeometry(0.05, 0.6, 0.07), TIMBER, [b.x + 0.19, 0.68, b.z + dz], [0, 0, -0.16]));
    for (const [i, tilt] of [0.27, 0.33, 0.24].entries()) {
      const h = hurleyGeometry().toNonIndexed();
      h.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI + tilt).setPosition(b.x - 0.04, 0.9, b.z - 0.5 + i * 0.24));
      parts.push(h);
    }
    this.solids.push({ kind: 'box', x: b.x + 0.05, z: b.z, hx: 0.28, hz: 1.1, yaw: 0, y0: -1, y1: 0.95 });

    // Scoreboard behind the main goal.
    const [bx, bz] = [this.boardAt.x, this.boardAt.z];
    for (const s of [1, -1]) parts.push(part(new THREE.BoxGeometry(0.14, 4.1, 0.14), TIMBER, [bx + s * 1.75, 1.7, bz + 0.12]));
    parts.push(part(new THREE.BoxGeometry(4.3, 1.75, 0.1), TAR, [bx, 2.85, bz + 0.02]));
    parts.push(part(new THREE.BoxGeometry(4.5, 0.1, 0.34), TIMBER, [bx, 3.78, bz]));
    this.solids.push({ kind: 'box', x: bx, z: bz + 0.1, hx: 1.9, hz: 0.1, yaw: 0, y0: -1, y1: 3.7 });

    const g = this.keep(mergeGeometries(parts)!);
    const mesh = new THREE.Mesh(g, this.keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))));
    mesh.castShadow = mesh.receiveShadow = shadows;
    return mesh;
  }

  private get boardAt(): { x: number; z: number } {
    return { x: 11.5, z: this.shape.length / 2 + 5.2 };
  }

  private buildNets(): THREE.Mesh {
    const { half, bar, deep, deepTop } = GOAL;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const sheet = (nu: number, nv: number, f: (u: number, v: number) => [number, number, number], su: number, sv: number, end: number) => {
      const o = pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const [x, y, z] = f(i / nu, j / nv);
        pos.push(x, y, (this.shape.length / 2 + z) * end);
        uv.push((i / nu) * su, (j / nv) * sv);
        if (i < nu && j < nv) {
          const a = o + j * (nu + 1) + i;
          idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
        }
      }
    };
    const x = half + 0.03;
    for (const end of [1, -1]) {
      sheet(22, 10, (u, v) => [(u * 2 - 1) * x, bar * (1 - v), deepTop + (deep - deepTop) * v], x * 2, Math.hypot(bar, deep - deepTop), end);
      sheet(22, 3, (u, v) => [(u * 2 - 1) * x, bar - 0.05 * Math.sin(Math.PI * v), deepTop * v], x * 2, deepTop, end);
      for (const s of [1, -1]) sheet(5, 10, (u, v) => [s * x, bar * (1 - v), (deepTop + (deep - deepTop) * v) * u], deep, bar, end);
    }
    const g = this.keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = this.keep(new THREE.MeshStandardMaterial({ color: 0xe9ece4, roughness: 0.9, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
    m.defines = { USE_UV: '' };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uHit;')
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          { vec3 d = position - uHit.xyz; float k = exp(-dot(d, d) * 1.1);
            transformed += vec3(0.0, 0.0, sign(position.z)) * uHit.w * k; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        { vec2 q = vUv / 0.11; q = vec2(q.x + q.y, q.x - q.y) * 0.7071; vec2 w = fwidth(q);
          vec2 c = abs(fract(q) - 0.5);
          // As thin as cord is from close by, and thicker further off, or there would be nothing left to see.
          float off = length(vViewPosition); float t = mix(0.016, 0.055, smoothstep(2.5, 9.0, off));
          vec2 l = 1.0 - smoothstep(vec2(t), vec2(t) + w, 0.5 - c);
          float near = max(l.x, l.y);
          // far off the cords run together into a veil
          diffuseColor.a = mix(near * 0.85, 0.2, smoothstep(0.25, 0.8, max(w.x, w.y)));
          // Never across a face: right up against the lens it isn't there at all.
          diffuseColor.a *= smoothstep(1.2, 4.2, off);
          if (diffuseColor.a < 0.02) discard;
          diffuseColor.a *= opacity; }`);
    };
    m.customProgramCacheKey = () => 'gaa-net';
    this.cord = m;
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 11; // after the sea, which would otherwise paint over it
    return mesh;
  }

  private buildFlags(shared: SharedUniforms): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] {
    const { length, width } = this.shape;
    const g = this.keep(new THREE.PlaneGeometry(0.78, 0.52, 12, 6).translate(0.39, -0.26, 0));
    const m = this.keep(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }));
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = shared.uTime;
      s.uniforms.uWind = shared.uWind;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aUp; uniform float uTime; uniform vec3 uWind;')
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          { float a = position.x / 0.78; float blow = clamp(length(uWind.xz) * 1.6 + aUp * 0.6, 0.25, 1.0);
            float ph = uTime * (5.0 + 7.0 * blow) + instanceMatrix[3].x * 2.0 - a * 6.0;
            transformed.z += sin(ph) * 0.11 * a * (0.5 + blow);
            transformed.y += sin(ph * 0.7 + 1.0) * 0.04 * a - (1.0 - blow) * a * 0.5;
            transformed.x *= mix(0.55, 1.0, blow); }`);
    };
    m.customProgramCacheKey = () => 'gaa-flag';
    const at: { x: number; y: number; z: number; s: number; c: THREE.Color; goal: number }[] = [];
    // Umpires' flags, green on the left as you face the goal; the white or orange one on the right. Main goal, then the other.
    for (const end of [1, -1]) for (const s of [1, -1]) at.push({ x: s * (GOAL.half + 1.15), y: 0, z: (length / 2 + 0.5) * end, s: 1.5, c: s * end > 0 ? FLAG.green : FLAG.white, goal: 1 });
    for (const sx of [1, -1]) for (const z of [length / 2, 0, -length / 2]) at.push({ x: sx * (width / 2), y: 1.5, z, s: 0.62, c: new THREE.Color(z ? 0xd8412f : 0xf6f4ea), goal: 0 });
    const mesh = new THREE.InstancedMesh(g, m, at.length);
    mesh.frustumCulled = false;
    const up = new THREE.InstancedBufferAttribute(new Float32Array(at.length), 1);
    g.setAttribute('aUp', up);
    const mat = new THREE.Matrix4();
    at.forEach((f, i) => {
      this.flagGoal.push(f.goal ? 0 : 1);
      this.flagNow.push(f.goal ? 0 : 1);
      mesh.setMatrixAt(i, mat.makeScale(...(f.goal ? [0.001, 0.001, 0.001] : [f.s, f.s, f.s]) as [number, number, number]).setPosition(f.x, f.y, f.z));
      mesh.setColorAt(i, f.c);
    });
    this.flagSpots = at;
    return [mesh, up];
  }
  private flagSpots: { x: number; y: number; z: number; s: number; goal: number }[] = [];

  private buildBoard() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 200;
    const texture = this.keep(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const g = this.keep(new THREE.PlaneGeometry(4.1, 1.6));
    const m = this.keep(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }));
    const mesh = new THREE.Mesh(g, m);
    mesh.rotation.y = Math.PI;
    mesh.position.set(this.boardAt.x, 2.85, this.boardAt.z - 0.05);
    this.object.add(mesh);
    return { canvas, texture };
  }

  /** Chalks the score up the way it is read out: goals, then points. */
  chalk(tally: Tally, title: string): void {
    const c = this.board.canvas.getContext('2d')!;
    c.fillStyle = '#1d2422';
    c.fillRect(0, 0, 512, 200);
    c.strokeStyle = '#d9d4c2';
    c.lineWidth = 4;
    c.strokeRect(8, 8, 496, 184);
    c.fillStyle = '#efe9d6';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = "italic 34px Fell, Georgia, serif";
    c.fillText(title, 256, 38);
    c.font = "500 112px 'Alegreya Sans', sans-serif";
    c.fillText(`${tally.goals}-${String(tally.points).padStart(2, '0')}`, 256, 124);
    this.board.texture.needsUpdate = true;
  }

  /** Both sides of a match. */
  chalkBoth(hers: Tally, theirs: Tally, us: string, them: string): void {
    const c = this.board.canvas.getContext('2d')!;
    c.fillStyle = '#1d2422';
    c.fillRect(12, 12, 488, 176);
    c.fillStyle = '#efe9d6';
    c.textBaseline = 'middle';
    [
      [us, hers, 62],
      [them, theirs, 144],
    ].forEach(([name, t, y]) => {
      const { goals, points } = t as Tally;
      c.textAlign = 'left';
      c.font = 'italic 48px Fell, Georgia, serif';
      c.fillText(name as string, 32, y as number, 280);
      c.textAlign = 'right';
      c.font = "500 72px 'Alegreya Sans', sans-serif";
      c.fillText(`${goals}-${String(points).padStart(2, '0')}`, 484, y as number);
    });
    this.board.texture.needsUpdate = true;
  }

  /** Green for a goal, white for a point, orange for two. */
  raise(colour: FlagColour, end: 1 | -1, hold = 2.6): void {
    const base = end > 0 ? 0 : 2;
    const green = this.flagSpots[base].x * end > 0 ? base : base + 1;
    const other = green === base ? base + 1 : base;
    const i = colour === 'green' ? green : other;
    this.flags.setColorAt(i, FLAG[colour]);
    this.flags.instanceColor!.needsUpdate = true;
    this.flagGoal[i] = 1;
    this.flagHold = hold;
  }

  /** Flags down at once, as if nothing had happened yet. */
  furl(): void {
    this.flagHold = 0;
    this.flagGoal.fill(0);
    this.flagNow.fill(0.001);
  }

  hitNet(x: number, y: number, z: number, speed: number): void {
    this.uniforms.uHit.value.set(x, y, z, Math.min(0.75, speed * 0.035));
    this.netTime = 0;
    this.netPush = this.uniforms.uHit.value.w;
  }
  private cord: THREE.Material | null = null;
  /** Thins the nets to next to nothing, for looking out through one. */
  veil(on: boolean, left = 0.08): void {
    if (this.cord) this.cord.opacity = on ? left : 1;
  }
  private netTime = 9;
  private netPush = 0;

  private m4 = new THREE.Matrix4();
  update(dt: number, near: boolean): void {
    this.lines.visible = near;
    this.netTime += dt;
    this.uniforms.uHit.value.w = this.netPush * Math.exp(-this.netTime * 3.2) * Math.cos(this.netTime * 9);
    this.flagHold -= dt;
    let moved = false;
    for (let i = 0; i < 4; i++) {
      if (this.flagHold <= 0) this.flagGoal[i] = 0;
      const k = 1 - Math.exp(-dt * (this.flagGoal[i] ? 13 : 4));
      const now = this.flagNow[i] + (this.flagGoal[i] - this.flagNow[i]) * k;
      if (Math.abs(now - this.flagNow[i]) < 1e-5) continue;
      this.flagNow[i] = now;
      const f = this.flagSpots[i];
      const s = f.s * Math.max(0.001, Math.min(1, now * 1.4));
      this.flags.setMatrixAt(i, this.m4.makeScale(s, s, s).setPosition(f.x, 0.9 + now * 1.55, f.z));
      this.flagUp.setX(i, now);
      moved = true;
    }
    if (moved) {
      this.flags.instanceMatrix.needsUpdate = true;
      this.flagUp.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
    this.flags.dispose();
  }
}
