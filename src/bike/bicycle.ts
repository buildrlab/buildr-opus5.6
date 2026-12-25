/** A postman's bicycle of the time: black, upright, rod brakes, a sprung saddle, a lamp, and a canvas bag of letters on the front. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Cycling } from '../core/types';
import { clamp } from '../core/math';
import { LETTERS } from './ride';

/** All in its own frame: +Z the way it goes, +X her left, Y up from the road. */
export const WHEEL = 0.355;
const BACK = -0.55;
const FRONT = 0.62;
const HUB = new THREE.Vector3(0, 0.29, -0.06);
const CRANK = 0.165;
const SADDLE = new THREE.Vector3(0, 0.865, -0.24);
/** Where the steering turns: a point on the head tube, and its lean. */
const HEAD = new THREE.Vector3(0, 0.8, 0.4);
const RAKE = 0.38;

const BLACK = 0x101112;
const STEEL = 0xb9bcbd;
const LEATHER = 0x4a2a17;
const CANVAS = 0x8a7c5c;
const PAPER = 0xe9e2d0;

type V = [number, number, number];
const c = new THREE.Color();

/** A long soft patch, darkest under the tyre and gone at its edge. */
function smudge(z: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(0, 1, 20, 4).rotateX(-Math.PI / 2);
  const { position } = g.attributes;
  const out = new Float32Array(position.count * 4);
  for (let i = 0; i < position.count; i++) out[i * 4 + 3] = 0.75 * clamp(1 - Math.hypot(position.getX(i), position.getZ(i))) ** 1.4;
  g.setAttribute('color', new THREE.BufferAttribute(out, 4));
  return g.scale(0.11, 1, 0.3).translate(0, 0.012, z);
}

/** Gives a shape one colour, or a colour for each of its points. */
function paint(
  g: THREE.BufferGeometry,
  colour: number | ((x: number, y: number, z: number, out: THREE.Color) => void),
): THREE.BufferGeometry {
  const { position } = g.attributes;
  const out = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    if (typeof colour === 'number') c.set(colour);
    else colour(position.getX(i), position.getY(i), position.getZ(i), c);
    c.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.deleteAttribute('uv');
  return g;
}
const tube = (points: V[], r: number, colour: number, sides = 8, along = 6): THREE.BufferGeometry =>
  paint(
    new THREE.TubeGeometry(
      points.length === 2
        ? new THREE.LineCurve3(new THREE.Vector3(...points[0]), new THREE.Vector3(...points[1]))
        : new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
      points.length === 2 ? 1 : points.length * along,
      r,
      sides,
    ),
    colour,
  );
const box = (w: number, h: number, d: number, at: V, colour: number, turn: V = [0, 0, 0]): THREE.BufferGeometry =>
  paint(
    new THREE.BoxGeometry(w, h, d)
      .rotateX(turn[0])
      .rotateY(turn[1])
      .rotateZ(turn[2])
      .translate(...at),
    colour,
  );
const ball = (r: number, squash: V, at: V, colour: number): THREE.BufferGeometry =>
  paint(new THREE.SphereGeometry(r, 16, 12).scale(...squash).translate(...at), colour);
/** Merges shapes with and without an index. */
const join = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)))!;

/** A wheel at the origin, turning about X. */
function wheel(): { solid: THREE.BufferGeometry; spokes: THREE.BufferGeometry } {
  const solid = join([
    paint(new THREE.TorusGeometry(WHEEL - 0.02, 0.02, 10, 56).rotateY(Math.PI / 2), 0x17171a),
    paint(new THREE.TorusGeometry(WHEEL - 0.043, 0.011, 6, 56).rotateY(Math.PI / 2), STEEL),
    paint(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 10).rotateZ(Math.PI / 2), STEEL),
    paint(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 12).rotateZ(Math.PI / 2).translate(0.035, 0, 0), STEEL),
    paint(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 12).rotateZ(Math.PI / 2).translate(-0.035, 0, 0), STEEL),
  ]);
  const at: number[] = [];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    // Crossed, as they are laced.
    const b = a + (i % 4 < 2 ? 0.9 : -0.9);
    at.push(
      i % 2 ? 0.035 : -0.035,
      0.028 * Math.sin(b),
      0.028 * Math.cos(b),
      0,
      (WHEEL - 0.045) * Math.sin(a),
      (WHEEL - 0.045) * Math.cos(a),
    );
  }
  const spokes = new THREE.BufferGeometry();
  spokes.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  return { solid, spokes };
}
/** A strip of tin bent round the top of a wheel, in from the tyre. */
function mudguard(z: number, from: number, to: number): THREE.BufferGeometry {
  const n = 22;
  const r = WHEEL + 0.022;
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    for (let j = 0; j <= 4; j++) {
      const across = (j / 4 - 0.5) * 2;
      const q = r - 0.012 * across * across;
      at.push(across * 0.031, WHEEL + q * Math.sin(a), z + q * Math.cos(a));
      if (i < n && j < 4) {
        const p = i * 5 + j;
        index.push(p, p + 1, p + 5, p + 1, p + 6, p + 5);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return paint(g, BLACK);
}

export class Bicycle {
  readonly object = new THREE.Group();
  /** What the drawing of her needs to sit on it. */
  readonly pose: Cycling;
  /** The dark under each tyre where it meets the road, which the sun's own shadow stops short of. It lies flat while she leans. */
  readonly under: THREE.Mesh;
  private steer = new THREE.Group();
  private wheels: THREE.Group[] = [];
  private cranks = new THREE.Group();
  private pedals: THREE.Mesh[] = [];
  private post: THREE.Mesh[] = [];
  private trash: { dispose(): void }[] = [];
  private turned = 0;
  private roll = 0;
  private grips: THREE.Vector3[] = [];

  constructor(shadows: boolean) {
    const own = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);
    const enamel = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.25, side: THREE.DoubleSide }));
    const cloth = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    const wire = own(new THREE.LineBasicMaterial({ color: 0x9c9fa0, transparent: true, opacity: 0.75 }));
    const dark = own(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      }),
    );
    this.under = new THREE.Mesh(own(mergeGeometries([smudge(BACK), smudge(FRONT)])!), dark);
    this.under.renderOrder = 6;
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.Mesh(own(g), m);
      mesh.castShadow = shadows;
      to.add(mesh);
      return mesh;
    };

    // The frame. A loop at the front, so that a coat goes over it.
    const frame: THREE.BufferGeometry[] = [
      tube(
        [
          [0, 0.84, 0.385],
          [0, 0.6, 0.45],
        ],
        0.021,
        BLACK,
        10,
      ),
      tube(
        [
          [0, 0.79, 0.4],
          [0, 0.6, 0.26],
          [0, 0.44, 0.08],
          [0, 0.4, -0.08],
          [0, 0.42, -0.13],
        ],
        0.0145,
        BLACK,
      ),
      tube(
        [
          [0, 0.62, 0.445],
          [0, 0.42, 0.24],
          [0, 0.3, 0.05],
          [0, HUB.y, HUB.z],
        ],
        0.0155,
        BLACK,
      ),
      tube(
        [
          [0, HUB.y, HUB.z],
          [0, 0.78, -0.21],
        ],
        0.0145,
        BLACK,
      ),
      tube(
        [
          [0, 0.74, -0.2],
          [0, 0.835, -0.226],
        ],
        0.0115,
        STEEL,
      ),
      paint(new THREE.CylinderGeometry(0.026, 0.026, 0.08, 14).rotateZ(Math.PI / 2).translate(0, HUB.y, HUB.z), BLACK),
      mudguard(BACK, 0.75, Math.PI + 0.35),
    ];
    for (const x of [0.052, -0.052]) {
      frame.push(
        tube(
          [
            [x * 0.6, HUB.y, HUB.z - 0.03],
            [x, 0.31, -0.24],
            [x, WHEEL, BACK],
          ],
          0.009,
          BLACK,
          6,
          4,
        ),
        tube(
          [
            [x * 0.5, 0.72, -0.2],
            [x, 0.6, -0.31],
            [x, WHEEL, BACK],
          ],
          0.008,
          BLACK,
          6,
          4,
        ),
        // The carrier behind, and its legs.
        tube(
          [
            [x, WHEEL + 0.02, BACK],
            [x * 1.5, 0.765, -0.66],
          ],
          0.005,
          BLACK,
          5,
        ),
        tube(
          [
            [x * 1.5, 0.77, -0.31],
            [x * 1.5, 0.77, -0.82],
          ],
          0.0055,
          BLACK,
          5,
        ),
        tube(
          [
            [x * 0.45, 0.77, -0.31],
            [x * 0.45, 0.77, -0.82],
          ],
          0.0045,
          BLACK,
          5,
        ),
      );
    }
    for (const z of [-0.31, -0.48, -0.65, -0.82])
      frame.push(
        tube(
          [
            [0.078, 0.77, z],
            [-0.078, 0.77, z],
          ],
          0.005,
          BLACK,
          5,
        ),
      );
    // The chain, shut in out of the way of trousers.
    const cased = new THREE.Shape();
    cased.absarc(HUB.z, HUB.y, 0.105, -Math.PI / 2, Math.PI / 2, false);
    cased.lineTo(BACK, WHEEL + 0.05);
    cased.absarc(BACK, WHEEL, 0.05, Math.PI / 2, (Math.PI * 3) / 2, false);
    cased.closePath();
    frame.push(
      paint(
        new THREE.ExtrudeGeometry(cased, {
          depth: 0.018,
          bevelEnabled: true,
          bevelSize: 0.004,
          bevelThickness: 0.004,
          bevelSegments: 2,
          curveSegments: 20,
        })
          .rotateY(-Math.PI / 2)
          .translate(-0.05, 0, 0),
        BLACK,
      ),
    );
    // The lamp behind, a red eye on the mudguard.
    frame.push(ball(0.021, [1, 1, 0.7], [0, 0.6, -0.86], 0x8c1410));
    add(this.object, join(frame), enamel);

    // Saddle: broad at the back, and two coils under it.
    const seat = new THREE.SphereGeometry(0.13, 24, 16);
    const p = seat.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i) / 0.13, p.getY(i) / 0.13, p.getZ(i) / 0.13];
      const nose = clamp((z + 0.35) / 1.35);
      p.setXYZ(
        i,
        x * (0.115 - 0.088 * nose ** 0.7),
        SADDLE.y - 0.026 + (y > 0 ? y * 0.026 : y * 0.034) + 0.012 * z * z,
        SADDLE.z + z * 0.145 + 0.015,
      );
    }
    seat.computeVertexNormals();
    const springs = [0.062, -0.062].map((x) => {
      const turns: V[] = [];
      for (let i = 0; i <= 26; i++)
        turns.push([x + 0.017 * Math.cos(i * 0.9), SADDLE.y - 0.1 + i * 0.0026, SADDLE.z - 0.085 + 0.017 * Math.sin(i * 0.9)]);
      return tube(turns, 0.0032, STEEL, 5, 2);
    });
    add(this.object, join([paint(seat, LEATHER), ...springs]), enamel);

    // Everything that turns with the bars, about the head tube.
    const { steer } = this;
    steer.position.copy(HEAD);
    const off = (g: THREE.BufferGeometry) => g.translate(-HEAD.x, -HEAD.y, -HEAD.z);
    const front: THREE.BufferGeometry[] = [
      tube(
        [
          [0, 0.83, 0.388],
          [0, 0.985, 0.345],
        ],
        0.0125,
        STEEL,
      ),
      mudguard(FRONT, 0.35, Math.PI - 0.55),
      tube(
        [
          [0, 0.6, 0.45],
          [0, 0.565, 0.46],
        ],
        0.02,
        BLACK,
      ),
      ball(0.03, [1, 0.62, 1], [0.105, 1.012, 0.33], STEEL),
      // The front lamp, on its bracket.
      paint(new THREE.CylinderGeometry(0.042, 0.03, 0.07, 18).rotateX(Math.PI / 2).translate(0, 0.8, 0.49), BLACK),
      ball(0.038, [1, 1, 0.35], [0, 0.8, 0.525], 0xf2ead0),
    ];
    for (const x of [1, -1]) {
      front.push(
        tube(
          [
            [0.048 * x, 0.575, 0.458],
            [0.052 * x, 0.46, 0.51],
            [0.05 * x, WHEEL, FRONT],
          ],
          0.0095,
          BLACK,
          8,
          4,
        ),
        // The bars: out, and swept back to where her hands are.
        tube(
          [
            [0, 0.985, 0.345],
            [0.09 * x, 0.99, 0.37],
            [0.185 * x, 1.0, 0.34],
            [0.243 * x, 1.0, 0.255],
            [0.312 * x, 0.99, 0.125],
          ],
          0.0105,
          STEEL,
          8,
          6,
        ),
        tube(
          [
            [0.262 * x, 0.998, 0.222],
            [0.319 * x, 0.988, 0.113],
          ],
          0.0165,
          0x1b1714,
          10,
        ),
        // The rods, and the levers under the grips.
        tube(
          [
            [0.03 * x, 0.955, 0.39],
            [0.19 * x, 0.965, 0.35],
            [0.243 * x, 0.965, 0.25],
            [0.29 * x, 0.957, 0.155],
          ],
          0.0035,
          STEEL,
          5,
          5,
        ),
        tube(
          [
            [0.03 * x, 0.955, 0.39],
            [0.03 * x, 0.73, 0.46],
          ],
          0.0032,
          STEEL,
          5,
        ),
        // Stays for the big carrier.
        tube(
          [
            [0.055 * x, WHEEL + 0.01, FRONT + 0.005],
            [0.15 * x, 0.77, 0.79],
          ],
          0.005,
          BLACK,
          5,
        ),
        tube(
          [
            [0.17 * x, 0.77, 0.47],
            [0.17 * x, 0.77, 0.84],
          ],
          0.006,
          BLACK,
          5,
        ),
      );
    }
    for (const z of [0.47, 0.595, 0.72, 0.84])
      front.push(
        tube(
          [
            [0.17, 0.77, z],
            [-0.17, 0.77, z],
          ],
          0.005,
          BLACK,
          5,
        ),
      );
    add(steer, off(join(front)), enamel);

    // The bag: sagging canvas with a broad flap thrown back.
    const bag = new THREE.BoxGeometry(0.35, 0.21, 0.31, 14, 8, 12);
    const q = bag.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const [x, y, z] = [q.getX(i) / 0.175, q.getY(i) / 0.105, q.getZ(i) / 0.155];
      // Full in the middle, open and hollow at the top.
      const belly = 1 + 0.09 * (1 - y * y) + 0.012 * Math.sin(x * 9 + z * 5) * (1 - y);
      const rim = y > 0.98 && Math.max(Math.abs(x), Math.abs(z)) < 0.93 ? -0.07 : 0;
      const round = 1 - 0.07 * Math.min(Math.abs(x), Math.abs(z)) ** 3;
      q.setXYZ(i, x * 0.165 * belly * round, 0.885 + y * 0.105 + rim + 0.006 * Math.sin(x * 7 + 1), 0.655 + z * 0.145 * belly * round);
    }
    bag.computeVertexNormals();
    const seams = (x: number, y: number, z: number, out: THREE.Color) =>
      out
        .set(CANVAS)
        .multiplyScalar((0.9 + 0.1 * Math.sin(x * 260) * Math.sin(y * 240 + z * 200)) * (y < 0.8 ? 0.78 : y > 0.985 ? 1.12 : 1));
    const straps = [0.09, -0.09].map((x) => box(0.026, 0.16, 0.006, [x, 0.88, 0.815], 0x5a3a20));
    add(steer, off(join([paint(bag, seams), ...straps])), cloth);
    for (let i = 0; i < LETTERS; i++) {
      const row = i % 12;
      const g = box(
        0.15 - 0.03 * ((i * 7) % 3),
        0.105,
        0.004,
        [(i < 12 ? 0.062 : -0.062) + 0.012 * Math.sin(i * 5), 0.965 + 0.014 * Math.sin(i * 3.1), 0.545 + row * 0.0185],
        i % 5 === 2 ? 0xb99a68 : i % 7 === 3 ? 0xd6dde2 : PAPER,
        [0.16 * Math.sin(i * 2.3) - 0.06, 0, 0.1 * Math.sin(i * 1.7)],
      );
      this.post.push(add(steer, off(g), cloth));
    }
    this.object.add(steer);

    for (const z of [BACK, FRONT]) {
      const { solid, spokes } = wheel();
      const group = new THREE.Group();
      add(group, solid, enamel);
      group.add(new THREE.LineSegments(own(spokes), wire));
      if (z === FRONT) {
        group.position.set(0, WHEEL - HEAD.y, FRONT - HEAD.z);
        steer.add(group);
      } else {
        group.position.set(0, WHEEL, z);
        this.object.add(group);
      }
      this.wheels.push(group);
    }

    const { cranks } = this;
    cranks.position.copy(HUB);
    add(
      cranks,
      join([
        paint(new THREE.TorusGeometry(0.085, 0.006, 6, 30).rotateY(Math.PI / 2).translate(-0.03, 0, 0), STEEL),
        box(0.012, CRANK + 0.02, 0.02, [0.078, CRANK / 2, 0], STEEL),
        box(0.012, CRANK + 0.02, 0.02, [-0.078, -CRANK / 2, 0], STEEL),
        tube(
          [
            [0.078, 0, 0],
            [-0.078, 0, 0],
          ],
          0.01,
          STEEL,
        ),
      ]),
      enamel,
    );
    this.object.add(cranks);
    const block = join([
      box(0.085, 0.02, 0.026, [0, 0, 0.026], 0x201d1b),
      box(0.085, 0.02, 0.026, [0, 0, -0.026], 0x201d1b),
      tube(
        [
          [0.045, 0, 0],
          [-0.045, 0, 0],
        ],
        0.006,
        STEEL,
      ),
    ]);
    for (let i = 0; i < 2; i++) this.pedals.push(add(this.object, i ? block.clone() : block, enamel));

    this.pose = {
      position: this.object.position,
      quaternion: this.object.quaternion,
      yaw: 0,
      speed: 0,
      lean: 0,
      look: 0,
      effort: 0,
      brake: 0,
      foot: 0,
      jolt: 0,
      seat: SADDLE,
      handL: new THREE.Vector3(),
      handR: new THREE.Vector3(),
      pedalL: new THREE.Vector3(),
      pedalR: new THREE.Vector3(),
    };
    this.grips = [new THREE.Vector3(0.302, 0.991, 0.143).sub(HEAD), new THREE.Vector3(-0.302, 0.991, 0.143).sub(HEAD)];
    this.letters = LETTERS;
    this.move(0, 0, 0);
  }

  set letters(n: number) {
    this.post.forEach((m, i) => (m.visible = i < n));
  }

  /** Rolled on by `far` metres, with the pedals turned by `round` radians and the bars by `bars`. */
  move(far: number, round: number, bars: number): void {
    const { pose, steer, cranks, pedals, grips } = this;
    this.roll = (this.roll + far / WHEEL) % (Math.PI * 2);
    this.turned = (this.turned + round) % (Math.PI * 2);
    for (const w of this.wheels) w.rotation.x = this.roll;
    // About the head tube, which leans back.
    steer.quaternion.setFromAxisAngle(axis, bars);
    cranks.rotation.x = this.turned;
    ([pose.pedalL, pose.pedalR] as const).forEach((v, i) => {
      const way = i ? -1 : 1;
      v.set(0.13 * way, HUB.y + Math.cos(this.turned) * CRANK * way, HUB.z + Math.sin(this.turned) * CRANK * way);
      pedals[i].position.copy(v);
      ([pose.handL, pose.handR] as const)[i].copy(grips[i]).applyQuaternion(steer.quaternion).add(HEAD);
    });
  }
  /** Where the cranks are, 0 with her left foot at the top. */
  get round(): number {
    return this.turned;
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
const axis = new THREE.Vector3(0, Math.cos(RAKE * 0.7), -Math.sin(RAKE * 0.7)).normalize();
