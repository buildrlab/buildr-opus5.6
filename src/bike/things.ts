/** What is on the road down: potholes, wet, yellow signs before the bends, a tractor with a load of turf, the letterbox at the bottom, and letters in the wind. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Life } from '../core/types';
import type { Folk } from '../life/player/folk';
import type { Ride } from './ride';
import type { Mark, Road } from './road';

type V = [number, number, number];
type Height = (x: number, z: number) => number;
const at: Mark = { x: 0, y: 0, z: 0, yaw: 0 };
const c = new THREE.Color();

function paint(g: THREE.BufferGeometry, colour: number): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const out = new Float32Array(n * 3);
  c.set(colour);
  for (let i = 0; i < n; i++) c.toArray(out, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}
const box = (w: number, h: number, d: number, p: V, colour: number, tilt = 0) =>
  paint(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(...p), colour);
const drum = (r: number, w: number, p: V, colour: number, n = 24) =>
  paint(new THREE.CylinderGeometry(r, r, w, n).rotateZ(Math.PI / 2).translate(...p), colour);
const pole = (r: number, h: number, p: V, colour: number, tilt = 0, n = 10) =>
  paint(new THREE.CylinderGeometry(r, r, h, n).rotateX(tilt).translate(...p), colour);

/** Lies on the road round a middle, fading at its edge. */
function patches(
  road: Road,
  height: Height,
  list: { s: number; side: number; long: number; wide: number; seed: number }[],
  inner: V,
  alpha: number,
  lift: number,
): THREE.BufferGeometry {
  const RINGS = 4;
  const SIDES = 40;
  const place: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  for (const p of list) {
    const first = place.length / 3;
    for (let r = 0; r <= RINGS; r++) {
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2;
        const edge = 1 + 0.13 * Math.sin(a * 3 + p.seed) + 0.07 * Math.sin(a * 5 + p.seed * 2.7) + 0.035 * Math.sin(a * 9 + p.seed * 5);
        const far = (r / RINGS) * edge;
        road.at(p.s + Math.cos(a) * far * p.long, p.side + Math.sin(a) * far * p.wide, at);
        place.push(at.x, height(at.x, at.z) + lift, at.z);
        const k2 = 0.92 + 0.16 * Math.abs(Math.sin(k * 12.9 + r * 78 + p.seed));
        colour.push(inner[0] * k2, inner[1] * k2, inner[2] * k2, r === RINGS ? 0 : r === RINGS - 1 ? alpha * 0.85 : alpha);
        if (r < RINGS) {
          const q = first + r * SIDES + k;
          const n = first + r * SIDES + ((k + 1) % SIDES);
          index.push(q, n, q + SIDES, n, n + SIDES, q + SIDES);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A ring of paint round each, as the council does when it means to come back. */
function rings(
  road: Road,
  height: Height,
  list: { s: number; side: number; long: number; wide: number; seed: number }[],
  lift: number,
): THREE.BufferGeometry {
  const N = 48;
  const place: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  for (const p of list) {
    const first = place.length / 3;
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2;
      // By hand, from a tin: thick and thin, and he ran out near the end.
      const out = 1 + 0.05 * Math.sin(a * 2 + p.seed);
      const thick = 0.045 + 0.012 * Math.sin(a * 5 + p.seed * 3);
      const worn = k > N - 3 ? 0 : 0.72 + 0.2 * Math.sin(a * 11 + p.seed);
      for (const r of [-1, -0.6, 0.6, 1]) {
        road.at(p.s + Math.cos(a) * (p.long * out + r * thick * 1.7), p.side + Math.sin(a) * (p.wide * out + r * thick), at);
        place.push(at.x, height(at.x, at.z) + lift, at.z);
        colour.push(0.86, 0.8, 0.6, Math.abs(r) === 1 ? 0 : worn);
      }
      if (k === N) continue;
      for (let r = 0; r < 3; r++) {
        const q = first + k * 4 + r;
        index.push(q, q + 4, q + 1, q + 1, q + 4, q + 5);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The face of a sign: yellow, black-edged, with the bend drawn on it. */
function face(left: boolean): THREE.CanvasTexture {
  const el = document.createElement('canvas');
  el.width = el.height = 128;
  const g = el.getContext('2d')!;
  g.fillStyle = '#e0a51c';
  g.fillRect(0, 0, 128, 128);
  g.translate(64, 64);
  g.rotate(-Math.PI / 4);
  if (!left) g.scale(-1, 1);
  g.strokeStyle = '#15130f';
  g.lineWidth = 9;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(17, 34);
  g.lineTo(17, -10);
  g.arc(0, -10, 17, 0, Math.PI, true);
  g.lineTo(-17, 6);
  g.stroke();
  g.fillStyle = '#15130f';
  g.beginPath();
  g.moveTo(-30, 4);
  g.lineTo(-4, 4);
  g.lineTo(-17, 25);
  g.fill();
  g.resetTransform();
  g.lineWidth = 7;
  g.strokeRect(6, 6, 116, 116);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const LEAVES = 40;

export class Things {
  readonly object = new THREE.Group();
  private kept: { dispose(): void }[] = [];
  private laid: { dispose(): void }[] = [];
  private lying = new THREE.Group();
  private holeStuff: THREE.MeshStandardMaterial;
  private wetStuff: THREE.MeshStandardMaterial;
  private tractor = new THREE.Group();
  private wheels: [THREE.Mesh, number][] = [];
  private driver: Folk | null = null;
  private shake = 0;
  private post: THREE.InstancedMesh;
  private flying = Array.from({ length: LEAVES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, spin: 0, down: true }));
  private next = 0;

  constructor(
    private road: Road,
    private height: Height,
    private life: Life,
    private shadows: boolean,
  ) {
    const own = <T extends { dispose(): void }>(t: T): T => (this.kept.push(t), t);
    const flat = {
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    };
    this.holeStuff = own(new THREE.MeshStandardMaterial({ ...flat, roughness: 0.9 }));
    this.wetStuff = own(new THREE.MeshStandardMaterial({ ...flat, roughness: 0.07, metalness: 0.1 }));
    this.object.add(this.lying);

    const iron = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 }));
    const add = (to: THREE.Object3D, list: THREE.BufferGeometry[], m: THREE.Material = iron) => {
      const mesh = new THREE.Mesh(own(mergeGeometries(list)!), m);
      mesh.castShadow = this.shadows;
      mesh.receiveShadow = this.shadows;
      to.add(mesh);
      return mesh;
    };

    // Signs, a good way before each of the hairpins.
    const faces = [
      own(new THREE.MeshStandardMaterial({ map: own(face(true)), roughness: 0.55 })),
      own(new THREE.MeshStandardMaterial({ map: own(face(false)), roughness: 0.55 })),
    ];
    const plate = own(new THREE.PlaneGeometry(0.62, 0.62).rotateZ(Math.PI / 4));
    const back: THREE.BufferGeometry[] = [];
    let last = -99;
    for (let s = 40; s < road.length - 30; s++) {
      if (Math.abs(road.bend(s)) < 1 / 15 || s - last < 45) continue;
      last = s;
      road.at(s - 31, -road.lip + 0.25, at);
      const y = height(at.x, at.z);
      const m = new THREE.Mesh(plate, faces[road.bend(s) > 0 ? 0 : 1]);
      const yaw = at.yaw + Math.PI + 0.12;
      m.position.set(at.x + Math.sin(yaw) * 0.04, y + 1.95, at.z + Math.cos(yaw) * 0.04);
      m.rotation.y = yaw;
      this.object.add(m);
      const turn = new THREE.Matrix4().makeRotationY(yaw).setPosition(at.x, y, at.z);
      back.push(
        pole(0.03, 2.5, [0, 1.05, 0], 0xd8d6cf).applyMatrix4(turn),
        paint(new THREE.BoxGeometry(0.62, 0.62, 0.012).rotateZ(Math.PI / 4).translate(0, 1.95, 0.028), 0x55585a).applyMatrix4(turn),
      );
    }
    if (back.length) add(this.object, back);

    // The letterbox at the bottom, green since 1922 and repainted since.
    const GREEN = 0x1f6b3b;
    road.at(road.length - 4, -road.half - 0.55, at);
    const letterbox = add(this.object, [
      pole(0.2, 1.34, [0, 0.67, 0], GREEN, 0, 28),
      pole(0.225, 0.12, [0, 0.06, 0], 0x14171a, 0, 28),
      pole(0.228, 0.05, [0, 1.35, 0], GREEN, 0, 28),
      paint(new THREE.SphereGeometry(0.215, 26, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1).translate(0, 1.37, 0), GREEN),
      box(0.17, 0.028, 0.02, [0, 1.16, 0.196], 0x0c0f0d),
      box(0.13, 0.16, 0.012, [0, 0.97, 0.196], 0xe9e4d4),
      box(0.012, 0.62, 0.012, [0.13, 0.62, 0.152], 0x164f2b),
    ]);
    letterbox.position.set(at.x, height(at.x, at.z), at.z);
    letterbox.rotation.y = at.yaw - Math.PI / 2 - 0.5;

    this.makeTractor(add);
    this.object.add(this.tractor);

    this.post = new THREE.InstancedMesh(
      own(new THREE.PlaneGeometry(0.15, 0.1)),
      own(new THREE.MeshStandardMaterial({ color: 0xf0eadb, roughness: 0.9, side: THREE.DoubleSide })),
      LEAVES,
    );
    this.post.frustumCulled = false;
    this.post.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.object.add(this.post);
    this.clear();
  }

  /** Small, blue and older than its driver's cap. +Z is the way it goes. */
  private makeTractor(add: (to: THREE.Object3D, list: THREE.BufferGeometry[]) => THREE.Mesh): void {
    const BLUE = 0x2c5078;
    const DARK = 0x1a1b1d;
    const RED = 0xa8442a;
    const { tractor } = this;
    add(tractor, [
      box(0.44, 0.46, 1.25, [0, 1.02, 0.98], BLUE),
      box(0.36, 0.1, 1.2, [0, 1.29, 0.98], BLUE),
      box(0.4, 0.42, 0.03, [0, 1.02, 1.62], 0xc9c5b8),
      box(0.42, 0.42, 1.9, [0, 0.66, 0.35], DARK),
      box(0.62, 0.3, 0.4, [0, 0.78, -0.42], DARK),
      box(1.1, 0.09, 0.12, [0, 0.4, 1.36], DARK),
      pole(0.03, 0.8, [0.15, 1.68, 1.05], DARK),
      box(0.3, 0.05, 0.36, [0, 1.13, -0.5], 0x35302a),
      box(0.3, 0.26, 0.04, [0, 1.27, -0.68], 0x35302a, -0.15),
      pole(0.014, 0.6, [0, 1.26, 0.17], DARK, -0.95),
      paint(new THREE.TorusGeometry(0.19, 0.014, 8, 26).rotateX(Math.PI / 2 - 0.65).translate(0, 1.45, -0.05), DARK),
      ...[0.62, -0.62].map((x) =>
        paint(
          new THREE.TorusGeometry(0.72, 0.13, 3, 14, Math.PI * 0.72)
            .rotateY(Math.PI / 2)
            .rotateX(-0.5)
            .scale(1.5, 1, 1)
            .translate(x, 0.68, -0.42),
          BLUE,
        ),
      ),
      // The trailer: a plank box heaped with turf.
      box(1.5, 0.07, 2.7, [0, 0.72, -3.0], 0x6d5a41),
      ...[0.74, -0.74].map((x) => box(0.05, 0.5, 2.7, [x, 0.98, -3.0], RED)),
      ...[-1.65, -4.34].map((z) => box(1.5, 0.5, 0.05, [0, 0.98, z], RED)),
      box(0.08, 0.08, 1.1, [0, 0.58, -1.15], DARK),
    ]);
    const turf: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 230; i++) {
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233) * 12543.123;
      const x = ((a - Math.floor(a)) * 2 - 1) * 0.66;
      const z = -3 + ((b - Math.floor(b)) * 2 - 1) * 1.24;
      const y = 1.05 + 0.5 * (1 - (x / 0.72) ** 2) * (1 - ((z + 3) / 1.4) ** 2) + 0.05 * Math.sin(i * 3);
      const g = new THREE.BoxGeometry(0.1, 0.085, 0.27)
        .rotateY(i * 1.3)
        .rotateX(0.5 * Math.sin(i * 2.1))
        .translate(x, y, z);
      turf.push(paint(g, i % 3 ? 0x2a1c13 : 0x3b291b));
    }
    add(tractor, turf);
    for (const [r, w, x, y, z] of [
      [0.66, 0.26, 0.62, 0.66, -0.42],
      [0.36, 0.14, 0.55, 0.36, 1.36],
      [0.36, 0.16, 0.86, 0.36, -3.25],
    ]) {
      for (const side of [1, -1]) {
        const lugs: THREE.BufferGeometry[] = [
          drum(r * 0.95, w, [0, 0, 0], DARK, 28),
          drum(r * 0.6, w + 0.02, [0, 0, 0], RED, 24),
          drum(r * 0.2, w + 0.06, [0, 0, 0], 0xc9c5b8, 14),
        ];
        const n = r > 0.5 ? 18 : 26;
        for (let i = 0; i < n; i++)
          lugs.push(
            box(w * 0.96, 0.05, 0.06, [0, r * 0.965, 0], DARK).applyMatrix4(new THREE.Matrix4().makeRotationX((i / n) * Math.PI * 2)),
          );
        const m = add(tractor, lugs);
        m.position.set(x * side, y, z);
        this.wheels.push([m, r]);
      }
    }
    const driver = this.life.folk?.(
      {
        scale: 1.02,
        girth: 1.18,
        face: { skin: 0xd9ad93, brow: 0x6b645e, iris: 0x4f7f9c },
        hair: { dark: 0x57524d, mid: 0x8b857d, light: 0xc0bab1, long: 0.12, fringe: false, beard: 0.05 },
        body: 0x4a4f45,
        sleeve: 0x4a4f45,
        collar: 0xb9b19c,
        trousers: 0x2f3138,
        knit: false,
        cap: 0x6d6453,
        over: { kind: 'jacket', colour: 0x3c3a33 },
        wellies: true,
      },
      (t) => (this.kept.push(t), t),
    );
    if (!driver) return;
    this.driver = driver;
    driver.root.position.set(0, 0.3, -0.5);
    tractor.add(driver.root);
    this.seat(driver);
  }

  get tractorAt(): THREE.Vector3 | undefined {
    return this.tractor.visible ? this.tractor.position : undefined;
  }

  /** Sat to the wheel with his boots on the plates. One finger is free. */
  private seat({ rig }: Folk): void {
    const set = (name: string, x: number, y = 0, z = 0) => rig.get(name as Parameters<typeof rig.get>[0]).rotation.set(x, y, z);
    for (const [n, k] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      set(`thigh${n}`, -1.35, 0, 0.14 * k);
      set(`knee${n}`, 1.15);
      set(`arm${n}`, -0.75, 0, -0.1 * k);
      set(`elbow${n}`, -0.75);
    }
  }

  /** Puts down what one ride has in it. */
  lay(ride: Ride): void {
    for (const t of this.laid) t.dispose();
    this.laid.length = 0;
    this.lying.clear();
    const { road, height } = this;
    const lay = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
      this.laid.push(g);
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      this.lying.add(mesh);
    };
    const wets = ride.wets.map((w, i) => ({
      s: (w.from + w.to) / 2,
      side: w.side,
      long: (w.to - w.from) / 2 + 0.6,
      wide: w.half + 0.25,
      seed: i * 2.1 + 1,
    }));
    lay(patches(road, height, wets, [0.035, 0.04, 0.045], 0.62, 0.022), this.wetStuff, 1);
    const holes = ride.holes.map((h, i) => ({ s: h.s, side: h.side, long: h.r * 1.5 + 0.12, wide: h.r * 1.05 + 0.08, seed: i * 1.7 }));
    lay(patches(road, height, holes, [0.115, 0.1, 0.082], 0.8, 0.028), this.holeStuff, 2);
    lay(
      patches(
        road,
        height,
        holes.map((h) => ({ ...h, long: h.long * 0.76, wide: h.wide * 0.76, seed: h.seed + 1 })),
        [0.02, 0.018, 0.016],
        0.96,
        0.034,
      ),
      this.holeStuff,
      3,
    );
    lay(
      patches(
        road,
        height,
        holes.map((h) => ({ ...h, long: h.long * 0.5, wide: h.wide * 0.52, seed: h.seed + 2 })),
        [0.03, 0.035, 0.04],
        0.9,
        0.038,
      ),
      this.wetStuff,
      4,
    );
    lay(
      rings(
        road,
        height,
        ride.holes.map((h, i) => ({ s: h.s, side: h.side, long: h.r * 1.75 + 0.2, wide: h.r * 1.1 + 0.17, seed: i * 2.3 })),
        0.04,
      ),
      this.holeStuff,
      5,
    );
    this.clear();
  }

  /** `count` of them away on the wind from the bag. */
  scatter(from: THREE.Vector3, along: THREE.Vector3, count: number): void {
    for (let i = 0; i < count; i++) {
      const f = this.flying[this.next++ % LEAVES];
      f.p.copy(from);
      const a = i * 2.4 + this.next;
      f.v
        .copy(along)
        .multiplyScalar(0.55)
        .add(v.set(Math.cos(a) * 1.4, 2.6 + (i % 3) * 0.6, Math.sin(a) * 1.4));
      f.t = 0;
      f.spin = a;
      f.down = false;
    }
  }
  private clear(): void {
    m4.makeScale(0, 0, 0);
    for (let i = 0; i < LEAVES; i++) {
      this.flying[i].down = true;
      this.post.setMatrixAt(i, m4);
    }
    this.post.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, ride: Ride | null, wind: THREE.Vector3): void {
    let any = false;
    this.flying.forEach((f, i) => {
      if (f.down) return;
      any = true;
      f.t += dt;
      const drag = Math.exp(-1.6 * dt);
      f.v.multiplyScalar(drag);
      f.v.y -= 3.2 * dt;
      f.v.x += (wind.x * 0.9 + Math.sin(f.t * 5 + f.spin)) * dt;
      f.v.z += (wind.z * 0.9 + Math.cos(f.t * 4.3 + f.spin)) * dt;
      f.p.addScaledVector(f.v, dt);
      const floor = this.height(f.p.x, f.p.z) + 0.04;
      if (f.p.y < floor) {
        f.p.y = floor;
        f.down = true;
        e.set(-Math.PI / 2, 0, f.spin);
      } else e.set(f.t * 5 + f.spin, f.spin, Math.sin(f.t * 6) * 0.9);
      m4.compose(f.p, q.setFromEuler(e), one);
      this.post.setMatrixAt(i, m4);
    });
    if (any) this.post.instanceMatrix.needsUpdate = true;

    const t = ride?.tractor;
    this.tractor.visible = !!t && t.s > -10;
    if (!t || !this.tractor.visible) return;
    const { road, height, tractor } = this;
    road.at(t.s, t.side, at);
    const { x, z } = at;
    road.at(t.s - 1.8, t.side, at);
    const ahead = height(at.x, at.z);
    const y = height(x, z);
    const yaw = Math.atan2(at.x - x, at.z - z);
    this.shake += dt * 40;
    tractor.position.set(x, y + 0.006 * Math.sin(this.shake), z);
    tractor.rotation.set(-Math.atan2(ahead - y, 1.8), yaw, 0.004 * Math.sin(this.shake * 0.7), 'YXZ');
    for (const [wheel, r] of this.wheels) wheel.rotation.x += (t.speed * dt) / r;
    if (this.driver && ride) {
      // Every driver in Donegal lifts one finger.
      const near = Math.max(0, 1 - Math.abs(t.s - ride.s - 9) / 12);
      const hand = this.driver.rig.get('armR').rotation;
      hand.x = -0.75 - 0.75 * near;
      this.driver.gaze.update(dt, this.shake * 0.02, 0, 0, 0.3 * near);
    }
  }

  dispose(): void {
    for (const t of [...this.kept, ...this.laid]) t.dispose();
    this.post.dispose();
    this.object.removeFromParent();
  }
}
const v = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const m4 = new THREE.Matrix4();
