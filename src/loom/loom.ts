/** Delia's loom: an oak frame, four shafts, a batten hung from the top, and two pedals. In its own frame: +Z away from the weaver, +X her left, Y up from the floor. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Cycling } from '../core/types';
import { Builder, Surf } from '../world/build';
import { BEFORE, Cloth, ENDS, WIDE } from './cloth';
import type { Weave } from './weave';

/** Height of the threads, where the cloth is made, and where the shafts part them. */
const Y = 0.93;
const FELL = 0.52;
const SHAFT = [0.86, 0.905, 0.95, 0.995] as const;
const BACK = 1.5;
/** How far a shaft goes up, or down. */
const PART = 0.062;
/** The top the batten hangs from, and how it swings: at rest behind the shuttle, and home against the cloth. */
const TOP = new THREE.Vector3(0, 1.72, 0.64);
const rest = new THREE.Vector3();
const REST = -0.135;
const HOME = 0.145;
/** Where the shuttle waits, in its box at either side. */
const BOX = 0.68;
const OAK = 0x54453a;
const PALE = 0x8a7a66;

const paint = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
  const c = new THREE.Color(hex);
  const out = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < out.length; i += 3) c.toArray(out, i);
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
};
/** Middle, then size. */
const box = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number) =>
  paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
/** Many thin upright threads or wires, as one shape. */
function wires(list: readonly number[], y0: number, y1: number, z: number, wide: number, hex: number): THREE.BufferGeometry {
  return mergeGeometries(list.map((x) => paint(new THREE.PlaneGeometry(wide, y1 - y0).translate(x, (y0 + y1) / 2, z), hex)))!;
}
const across = (end: number) => ((end + 0.5) / ENDS - 0.5) * WIDE;

export class Loom {
  readonly object = new THREE.Group();
  readonly cloth = new Cloth();
  /** What the drawing of her needs to work it. */
  readonly pose: Cycling;
  private batten = new THREE.Group();
  private shafts: THREE.Group[] = [];
  private treadles: THREE.Group[] = [];
  private handle: THREE.Group;
  private shuttle: THREE.Mesh;
  private trail: THREE.Mesh;
  private lift = { value: new THREE.Vector4() };
  private wantLift = [0, 0, 0, 0];
  private trash: { dispose(): void }[] = [];
  /** 0 at rest .. 1 against the cloth, and seconds since she last pulled it. */
  private swung = 9;
  private force = 1;
  private pulled = 9;
  private pull = 1;
  private rows = BEFORE;
  private press = [0, 0];

  constructor(built: THREE.Material, shadows: boolean, random: () => number) {
    const own = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);
    const wood = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }));
    const add = (to: THREE.Object3D, list: THREE.BufferGeometry[], m: THREE.Material = wood) => {
      const mesh = new THREE.Mesh(own(mergeGeometries(list)!), m);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      to.add(mesh);
      return mesh;
    };

    // The frame, pegged together by somebody who did not own a nail.
    const f = new Builder(random).at(0, 0, 0);
    const beam = (x: number, y: number, z: number, w: number, h: number, d: number, hex = OAK) =>
      f.set(Surf.Wood, hex).box(x, y, z, w, h, d, { jit: 0.006, shade: 0.9 + random() * 0.2 });
    for (const x of [-0.84, 0.84]) {
      beam(x, 0, 0.3, 0.09, 0.98, 0.1);
      beam(x, 0, 0.66, 0.1, 1.86, 0.12);
      beam(x, 0, BACK, 0.09, 1.02, 0.1);
      beam(x, 0.16, 0.9, 0.06, 0.1, 1.24);
      beam(x, 0.8, 0.9, 0.06, 0.1, 1.24);
      for (const z of [0.3, BACK]) for (const y of [0.2, 0.85]) beam(x + Math.sign(x) * 0.05, y, z, 0.03, 0.03, 0.03, PALE);
    }
    beam(0, 1.8, 0.66, 1.84, 0.1, 0.14);
    beam(0, 1.7, 0.94, 1.5, 0.07, 0.08);
    for (const x of [-0.7, 0.7]) beam(x, 1.77, 0.8, 0.07, 0.06, 0.4);
    // The breast beam, the beam behind, and the two rollers.
    f.set(Surf.Wood, PALE);
    f.bar([-0.84, Y - 0.035, 0.3], [0.84, Y - 0.035, 0.3], 0.034, 10);
    f.bar([-0.84, Y - 0.035, BACK], [0.84, Y - 0.035, BACK], 0.034, 10);
    f.bar([-0.86, 0.5, 0.42], [0.86, 0.5, 0.42], 0.055, 10);
    f.bar([-0.86, 0.45, BACK - 0.06], [0.86, 0.45, BACK - 0.06], 0.1, 12);
    // Her bench, worn to the shape of the people who were on it before her.
    beam(0, 0.62, 0.03, 0.86, 0.045, 0.27, PALE);
    for (const x of [-0.37, 0.37]) beam(x, 0, 0.03, 0.05, 0.63, 0.22);
    const frame = f.mesh(built, shadows);
    own(frame.geometry);
    this.object.add(frame);

    // Cloth: over the breast beam and down to its roller.
    const over: [number, number][] = [
      [Y, FELL],
      [Y, 0.32],
      [Y - 0.004, 0.296],
      [Y - 0.02, 0.272],
      [Y - 0.045, 0.264],
      [0.56, 0.37],
      [0.5, 0.362],
    ];
    const web = new THREE.Mesh(own(this.cloth.onLoom(over)), this.cloth.material);
    web.receiveShadow = true;
    this.object.add(web);
    this.object.add(this.warp(own));

    // The shafts: each lifts every fourth thread by an eye in a loop of cotton.
    SHAFT.forEach((z, k) => {
      const g = new THREE.Group();
      const mine = Array.from({ length: ENDS / 4 }, (_, i) => across(i * 4 + k));
      add(g, [
        box(0, 1.22, z, 1.1, 0.034, 0.02, PALE),
        box(0, 0.64, z, 1.1, 0.034, 0.02, PALE),
        wires(mine, 0.65, 1.21, z, 0.0022, 0xd8cfb6),
        wires([-0.4, 0.4], 1.23, 1.72, z, 0.006, 0x8d7d5c),
      ]);
      this.shafts.push(g);
      this.object.add(g);
    });

    // The batten: two swords, the race the shuttle runs on, the reed, the cap she pulls it by, and a box at each end.
    const b = this.batten;
    b.position.copy(TOP);
    const down = (y: number) => y - TOP.y;
    const parts = [
      box(0, down(0.875), 0.012, 1.02, 0.036, 0.075, OAK),
      box(0, down(1.085), 0.012, 1.3, 0.042, 0.05, PALE),
      box(0, down(1.7), 0, 1.4, 0.05, 0.05, OAK),
      wires(
        Array.from({ length: ENDS }, (_, i) => across(i)),
        down(0.893),
        down(1.066),
        0.018,
        0.0016,
        0x8f8b80,
      ),
    ];
    for (const s of [-1, 1]) {
      parts.push(box(s * 0.62, down(1.3), 0.012, 0.045, 0.86, 0.032, OAK));
      parts.push(box(s * 0.7, down(0.872), -0.012, 0.42, 0.03, 0.09, OAK));
      for (const z of [-0.055, 0.031]) parts.push(box(s * 0.72, down(0.907), z, 0.36, 0.045, 0.01, PALE));
      parts.push(box(s * 0.905, down(0.9), -0.012, 0.018, 0.07, 0.09, PALE));
      parts.push(paint(new THREE.BoxGeometry(0.03, 0.03, 0.05).translate(s * 0.88, down(0.945), -0.012), 0x3a2416));
    }
    add(b, parts);
    this.object.add(b);

    // Boxwood, pointed with steel at both ends, with the thread in its belly.
    const hull = new THREE.CylinderGeometry(0.019, 0.019, 0.2, 10, 6).rotateZ(Math.PI / 2);
    const p = hull.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = Math.sqrt(1 - Math.min(1, Math.abs(p.getX(i)) / 0.118) ** 2.4);
      p.setXYZ(i, p.getX(i), p.getY(i) * k * 0.8, p.getZ(i) * k * 1.15);
    }
    hull.computeVertexNormals();
    const tips = [-1, 1].map((s) =>
      paint(new THREE.ConeGeometry(0.0085, 0.04, 8).rotateZ((-s * Math.PI) / 2).translate(s * 0.115, 0, 0), 0xb9bcbd),
    );
    this.shuttle = add(b, [paint(hull, 0xb98a4a), ...tips]);
    const pirn = new THREE.Mesh(
      own(new THREE.CylinderGeometry(0.0105, 0.0105, 0.1, 8).rotateZ(Math.PI / 2).translate(0, 0.0095, 0)),
      own(new THREE.MeshStandardMaterial({ color: this.cloth.colours[1], roughness: 0.95 })),
    );
    (pirn.material as THREE.MeshStandardMaterial).color = this.cloth.colours[1];
    this.shuttle.add(pirn);
    this.shuttle.position.set(-BOX, down(0.91), -0.012);

    // What it leaves behind it, until that is beaten home.
    this.trail = new THREE.Mesh(own(new THREE.BoxGeometry(1, 0.0045, 0.0045).translate(0.5, 0, 0)), pirn.material);
    this.trail.visible = false;
    this.object.add(this.trail);

    // The cord she throws it with, and the wooden handle on the end.
    this.handle = new THREE.Group();
    this.handle.position.set(-0.17, 1.72, 0.5);
    add(this.handle, [
      box(0, -0.25, 0, 0.005, 0.5, 0.005, 0xa8936a),
      paint(new THREE.CylinderGeometry(0.013, 0.016, 0.12, 9).translate(0, -0.555, 0), PALE),
    ]);
    this.object.add(this.handle);

    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(s * 0.11, 0.07, 1.05);
      add(g, [box(0, 0, -0.34, 0.075, 0.028, 0.72, OAK)]);
      this.treadles.push(g);
      this.object.add(g);
    }

    this.pose = {
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      yaw: 0,
      speed: 0,
      lean: 0,
      look: 0,
      nod: 0.5,
      effort: 0,
      brake: 0,
      foot: 0,
      jolt: 0.9,
      seat: new THREE.Vector3(0, 0.665, 0.02),
      handL: new THREE.Vector3(),
      handR: new THREE.Vector3(),
      pedalL: new THREE.Vector3(),
      pedalR: new THREE.Vector3(),
    };
  }

  /** The long threads, from the cloth through the shafts to the beam behind. Each goes up and down with its own shaft. */
  private warp(own: <T extends { dispose(): void }>(t: T) => T): THREE.Mesh {
    const at: number[] = [];
    const which: number[] = [];
    const index: number[] = [];
    const thin = 0.0017;
    for (let e = 0; e < ENDS; e++) {
      const k = e % 4;
      const stops: [number, number, number][] = [
        [Y, FELL, 0],
        [Y, SHAFT[k], 1],
        [Y, BACK, 0],
        [0.52, BACK + 0.03, 0],
      ];
      stops.forEach(([y, z, share], i) => {
        for (const s of [-1, 1]) {
          at.push(across(e) + s * thin, y, z);
          which.push(k, share);
        }
        const q = at.length / 3;
        if (i) index.push(q - 4, q - 3, q - 2, q - 3, q - 1, q - 2);
      });
    }
    const g = own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('aShaft', new THREE.Float32BufferAttribute(which, 2));
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        at.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    g.setIndex(index);
    const m = own(new THREE.MeshStandardMaterial({ roughness: 0.95, side: THREE.DoubleSide }));
    m.color = this.cloth.colours[0];
    m.customProgramCacheKey = () => 'warp';
    m.onBeforeCompile = (s) => {
      s.uniforms.uLift = this.lift;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aShaft; uniform vec4 uLift;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += uLift[int(aShaft.x + 0.5)] * aShaft.y;');
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Back to the start of a new piece. */
  clear(): void {
    this.cloth.clear();
    this.rows = BEFORE;
    this.swung = this.pulled = 9;
    this.trail.visible = false;
  }
  /** She pulls the cord. */
  throw(side: 1 | -1): void {
    this.pulled = 0;
    this.pull = -side;
  }
  /** She pulls the batten to her. */
  beat(force: number): void {
    this.swung = 0;
    this.force = force;
  }

  private at = 0;

  update(dt: number, w: Weave | null): void {
    const { cloth, pose, batten } = this;
    this.swung += dt;
    this.pulled += dt;
    // Back on the bench with her hands on the beam until there is something to weave, so that the cloth can be seen.
    this.at = damp(this.at, w ? 1 : 0, 3.2, dt);

    // Which threads are up for the throw to come. They change as the batten comes home.
    const next = w ? w.next : { twill: true, step: 0, row: 0 };
    const open = !w || w.phase !== 'throw' || w.since > 0.05 ? 1 : 0.2;
    for (let k = 0; k < 4; k++) {
      const up = next.twill ? (k - next.step + 8) % 4 < 2 : (k + next.row) % 2 === 0;
      this.wantLift[k] = damp(this.wantLift[k], (up ? 1 : -1) * PART * open, 17, dt);
      this.shafts[k].position.y = this.wantLift[k];
    }
    this.lift.value.fromArray(this.wantLift);

    // Quick to come, a knock, and away again on its own weight.
    const t = this.swung;
    const come = t < 0.07 ? smooth(t / 0.07) : 1 - smooth(clamp((t - 0.11) / 0.3));
    batten.rotation.x = lerp(REST, HOME * (0.72 + 0.28 * this.force), come);
    if (w) this.rows = damp(this.rows, BEFORE + w.cloth.length, 26, dt);
    cloth.rows.value = this.rows;

    // The shuttle, and the thread it draws after it.
    const s = w?.side ?? -1;
    const across = w && w.phase === 'fly' ? smooth(clamp(w.crossed)) * 0.35 + clamp(w.crossed) * 0.65 : w?.phase === 'beat' ? 1 : 0;
    const x = lerp(s * BOX, -s * BOX, across);
    this.shuttle.position.x = x;
    const { trail } = this;
    trail.visible = across > 0.12;
    if (trail.visible) {
      const from = (s * WIDE) / 2;
      const to = clamp(x, -WIDE / 2, WIDE / 2);
      const z0 = FELL + 0.004;
      const z1 = FELL + 0.11;
      trail.position.set(from, Y - 0.012, z0);
      trail.scale.x = Math.max(0.001, Math.hypot(to - from, z1 - z0));
      trail.rotation.y = -Math.atan2(z1 - z0, to - from);
    }

    // The cord jerks to the side she sends it from, and swings.
    const jerk = this.pulled < 0.09 ? smooth(this.pulled / 0.09) : Math.exp(-(this.pulled - 0.09) * 5) * Math.cos((this.pulled - 0.09) * 9);
    this.handle.rotation.z = this.pull * 0.2 * jerk;
    this.handle.rotation.x = 0.05 * jerk;

    // Feet, by turns.
    const down = w ? w.foot : 1;
    [-1, 1].forEach((side, i) => {
      this.press[i] = damp(this.press[i], side === down ? 1 : 0, 13, dt);
      const g = this.treadles[i];
      g.rotation.x = lerp(0.24, 0.03, this.press[i]);
      const pedal = side > 0 ? pose.pedalL : pose.pedalR;
      pedal.set(side * 0.11, 0.105 + lerp(0.145, 0.018, this.press[i]), 0.47);
    });

    // Her left hand never leaves the batten, and her right never leaves the cord.
    batten.updateMatrix();
    pose.handL.set(0.13, 1.115 - TOP.y, -0.004).applyMatrix4(batten.matrix);
    this.handle.updateMatrix();
    pose.handR.set(0, -0.55, 0).applyMatrix4(this.handle.matrix);
    pose.handL.lerp(rest.set(0.2, Y + 0.02, 0.28), 1 - this.at);
    pose.handR.lerp(rest.set(-0.2, Y + 0.02, 0.28), 1 - this.at);
    pose.seat.z = lerp(-0.09, 0.02, this.at);
    pose.jolt = lerp(-1.6, 0.9, this.at);
    pose.effort = 0.25 * come;
    pose.nod = damp(pose.nod!, w && w.ease > 0.75 ? 0.36 : 0.5, 1.5, dt);
    pose.look = damp(pose.look, clamp(-x * 0.32, -0.25, 0.25), 6, dt);
  }

  dispose(): void {
    this.cloth.dispose();
    this.trash.forEach((t) => t.dispose());
  }
}
