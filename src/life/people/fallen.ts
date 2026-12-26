/**
 * Manus where he is found: on his back at the foot of the wall, his own coat over him to the chest and his cap beside
 * him, as if asleep. There are the marks of four blue fingers on the shoulder of the coat, and a torn paper in his fist.
 */
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../rig';
import { bake, droppedCap, type Folk, type FolkLook, type FolkShop } from '../player/folk';
import { Figure, Hold } from '../player/figure';
import * as wear from '../player/wardrobe';

type Keep = <T extends { dispose(): void }>(t: T) => T;

const TWEED = new THREE.Color(0x57564c);
const RADDLE = new THREE.Color(0x1d4ea6);

/** The same small unevenness every time. */
const uneven = (x: number, z: number) =>
  0.5 * Math.sin(x * 23 + 2 * Math.sin(z * 9 + 0.7)) * Math.sin(z * 17 + 1.3 * Math.sin(x * 11)) + 0.5 * Math.sin(x * 47 + z * 31 + 1.9);

/** How high he comes at a place, in his own space: x to his left, z towards his feet, with his hips in the middle. */
function rise(x: number, z: number): number {
  const chest = 0.262 * Math.exp(-(((z + 0.28) / 0.3) ** 4));
  const belly = 0.235 * Math.exp(-(((z + 0.02) / 0.24) ** 4));
  const legs = 0.225 * smooth(0.0, 0.16, z);
  const wide = lerp(0.19, 0.155, smooth(-0.2, 0.1, z));
  const trunk = Math.max(chest, belly) * Math.sqrt(Math.max(0, 1 - (x / wide) ** 4));
  const leg = legs * Math.exp(-(((Math.abs(x) - 0.1) / 0.095) ** 4));
  // His right arm, straight down between him and the wall.
  const arm = 0.135 * Math.exp(-(((x + 0.285) / 0.062) ** 4)) * smooth(0.24, 0.1, z);
  return Math.max(trunk, leg, arm);
}
/** Cloth lying over that: it bridges the hollows, and comes down to the grass in folds. */
function drape(x: number, z: number): number {
  let most = 0;
  for (let i = -4; i <= 4; i++)
    for (let j = -1; j <= 1; j++) {
      const [dx, dz] = [i * 0.03, j * 0.035];
      most = Math.max(most, rise(x + dx, z + dz) - 1.15 * Math.hypot(dx, dz) ** 1.25);
    }
  const loose = smooth(0.12, 0.3, Math.abs(x));
  const fold = (0.5 + 0.5 * Math.sin(z * 26 + 5 * Math.sin(x * 4) + (x > 0 ? 1.7 : 0))) ** 2;
  return most + 0.016 + 0.004 * uneven(x, z) + loose * fold * lerp(0.03, 0.012, smooth(0.38, 0.5, Math.abs(x)));
}

/** A sheet of cloth over him: `at` gives x and z for u across and t down, and how far it lies above the coat. */
class Cloth {
  private pos: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private c = new THREE.Color();
  sheet(
    cols: number,
    rows: number,
    at: (u: number, t: number) => [x: number, z: number, off: number],
    dye: (u: number, t: number, out: THREE.Color) => void,
  ): void {
    const first = this.pos.length / 3;
    for (let r = 0; r <= rows; r++)
      for (let k = 0; k <= cols; k++) {
        const [u, t] = [(k / cols) * 2 - 1, r / rows];
        const [x, z, off] = at(u, t);
        this.pos.push(x, drape(x, z) + off, z);
        dye(u, t, this.c.copy(TWEED));
        this.col.push(this.c.r, this.c.g, this.c.b);
        if (!r || !k) continue;
        const b = first + r * (cols + 1) + k;
        const a = b - cols - 1;
        this.idx.push(a - 1, b - 1, a, a, b - 1, b);
      }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aKnit', new THREE.BufferAttribute(new Float32Array(n).fill(wear.CLOTH.tweed), 1));
    g.setAttribute('aStuff', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** Where the coat begins, over his chest, and where it ends. */
const [TOP, END] = [-0.4, 0.42];
/** Its shoulder, on the side away from the wall, and the way the fingers went across it. */
const GRIP = { x: 0.165, z: -0.33, turn: 0.55 };

function coat(fine: boolean): THREE.BufferGeometry {
  const cloth = new Cloth();
  const shade = (k: number) => (_u: number, _t: number, c: THREE.Color) => void c.multiplyScalar(k);
  // Its back is uppermost, with the seam down the middle. The edges wander.
  const half = (t: number) => lerp(0.36, 0.45, smooth(0, 0.35, t)) + 0.02 * Math.sin(t * 7);
  cloth.sheet(
    fine ? 84 : 34,
    fine ? 64 : 26,
    (u, t) => {
      const w = half(t);
      const x = u * w;
      const top = TOP + 0.045 * smooth(0.35, 1, Math.abs(u)) + 0.012 * Math.sin(u * 5);
      const z = lerp(top, END + 0.02 * Math.sin(u * 6 + 1), t);
      // Turned under all round, so that no edge is a knife's.
      const edge = Math.min((1 - Math.abs(u)) * w, Math.min(t, 1 - t) * (END - TOP));
      const seam = 0.0025 * Math.exp(-((x / 0.004) ** 2));
      return [x, z, -0.014 * smooth(0.014, 0, edge) - seam];
    },
    (u, t, c) => {
      const seam = Math.exp(-(((u * half(t)) / 0.0055) ** 2));
      c.multiplyScalar(1 - 0.35 * seam);
    },
  );
  // The collar, turned over and lying along the top.
  cloth.sheet(
    fine ? 36 : 16,
    fine ? 8 : 4,
    (u, t) => {
      const x = u * 0.125 * (1 + 0.12 * t);
      return [x, TOP - 0.02 + 0.03 * u * u + t * 0.062, 0.006 + 0.012 * Math.sin(Math.PI * clamp(t * 0.85 + 0.08))];
    },
    shade(1.12),
  );
  // The sleeves, both fallen across his stomach, one lower than the other.
  for (const [from, to, bend] of [
    [new THREE.Vector2(-0.32, -0.24), new THREE.Vector2(-0.07, 0.22), 0.07],
    [new THREE.Vector2(0.33, -0.19), new THREE.Vector2(0.12, 0.28), -0.09],
  ] as const) {
    const along = to.clone().sub(from).normalize();
    const over = new THREE.Vector2(along.y, -along.x);
    const long = from.distanceTo(to);
    cloth.sheet(
      fine ? 14 : 8,
      fine ? 34 : 14,
      (u, t) => {
        const w = lerp(0.078, 0.056, t) * (1 + 0.08 * Math.sin(t * 11));
        const s = bend * Math.sin(Math.PI * t);
        const x = from.x + along.x * long * t + over.x * (u * w + s);
        const z = from.y + along.y * long * t + over.y * (u * w + s);
        const crease = 0.005 * Math.sin(t * 31 + u * 2) * (1 - u * u);
        return [x, z, 0.03 * Math.sqrt(Math.max(0, 1 - u ** 4)) * smooth(0, 0.08, t) * smooth(1, 0.985, t) + crease - 0.004];
      },
      shade(1.05),
    );
  }
  // Four fingers, dragged a little.
  const [s, c] = [Math.sin(GRIP.turn), Math.cos(GRIP.turn)];
  for (let i = 0; i < 4; i++) {
    const long = [0.062, 0.078, 0.074, 0.05][i];
    const side = (i - 1.5) * 0.0235;
    const down = [0.008, 0, 0.004, 0.014][i];
    cloth.sheet(
      fine ? 8 : 4,
      fine ? 18 : 8,
      (u, t) => {
        const w = 0.0095 * Math.sqrt(Math.max(0.02, 1 - (2 * Math.max(0, 0.18 - t)) ** 1.2)) * (1 - 0.25 * t);
        const [a, b] = [side + u * w + 0.004 * t * (i - 1.5), down + t * long];
        return [GRIP.x + a * c + b * s, GRIP.z - a * s + b * c, 0.0026];
      },
      (u, t, out) => {
        const worn = 0.5 + 0.5 * Math.sin(u * 5 + i * 3 + t * 23) * Math.sin(t * 41 + i);
        out.lerp(RADDLE, smooth(1, 0.55, Math.abs(u)) * smooth(0, 0.12, t) * smooth(1, 0.35, t) * (1 - 0.45 * worn * t) * 0.92);
      },
    );
  }
  return cloth.geometry();
}

/** Half of a sale docket: the end that was not torn off, crushed in the fist. In the hand's own space, at rest. */
function docket(keep: Keep): THREE.Group {
  const g = new THREE.Group();
  const sheet = (w: number, h: number, colour: number, x: number, y: number, z: number, torn: boolean) => {
    const o = keep(new THREE.PlaneGeometry(w, h, 14, torn ? 10 : 1));
    const p = o.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [px, py] = [p.getX(i), p.getY(i)];
      const rip = torn && py < -h / 2 + 1e-4 ? 0.0045 * Math.sin(px * 900) + 0.004 * Math.sin(px * 370 + 1) : 0;
      const [X, Y] = [px + x, py + y + rip];
      p.setXYZ(i, X, Y, z + 0.007 * Math.sin(X * 60 + 0.6) + 0.5 * Y * Y * 8);
    }
    o.computeVertexNormals();
    g.add(new THREE.Mesh(o, keep(new THREE.MeshStandardMaterial({ color: colour }))));
  };
  sheet(0.086, 0.066, 0xeadfc3, 0, 0, 0, true);
  // What is written on it, and an X.
  for (let i = 0; i < 4; i++) sheet(0.068 - 0.014 * (i % 2), 0.0021, 0x3a3f58, -0.004 * (i % 2), 0.024 - i * 0.0095, 0.0009, false);
  for (const a of [0.75, -0.75]) {
    const bar = keep(new THREE.PlaneGeometry(0.017, 0.0026));
    bar.rotateZ(a);
    const o = new THREE.Mesh(bar, keep(new THREE.MeshStandardMaterial({ color: 0x1c2030 })));
    o.position.set(0.018, -0.0165, 0.0072);
    g.add(o);
  }
  return g;
}

const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();
const v = new THREE.Vector3();
const pole = new THREE.Vector3();

export class Fallen {
  readonly object = new THREE.Group();
  readonly folk: Folk;

  constructor(look: FolkLook, shop: FolkShop, keep: Keep) {
    // Without his coat, his cap and his whistle.
    const { cap, ...rest } = look;
    this.folk = shop.make(
      {
        ...rest,
        hair: { ...look.hair, capped: false },
        wear: [wear.trousers(look.trousers, 'twill', 0.3), wear.wellingtons(look.boots!), wear.shirt(0xcfcabb, 0.28)],
      },
      keep,
    );
    const { folk, object } = this;
    object.name = 'fallen';
    object.add(folk.root);
    const fine = shop.quality !== 'low';
    const add = (g: THREE.BufferGeometry, m: THREE.Material, on: THREE.Object3D) => {
      const o = new THREE.Mesh(keep(g), m);
      o.castShadow = o.receiveShadow = fine;
      on.add(o);
      return o;
    };
    const over = add(coat(fine), shop.mats.cloth, folk.root);
    over.name = 'coat';
    // Made with materials of their own, which are thrown away once their colours are in the shape.
    const scrap: { dispose(): void }[] = [];
    const temp: Keep = (t) => (scrap.push(t), t);
    const dull = (g: THREE.BufferGeometry) => {
      g.setAttribute('aShine', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
      return g;
    };
    if (cap !== undefined) {
      // It rolled off, and lies on its crown, open to whoever comes.
      const o = add(droppedCap(temp, cap), shop.mats.hat, folk.root);
      o.name = 'dropped';
      o.position.set(0.33, 0.012, -0.95);
      o.rotation.set(0.12, 0.7, -0.42, 'ZXY');
    }
    const paper = add(
      dull(bake(docket(temp))),
      keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })),
      folk.rig.get('handL'),
    );
    paper.position.set(-0.035, -0.085, 0.045);
    paper.rotation.set(0.25, -1.2, -0.5);
    for (const s of scrap) s.dispose();
    this.lay();
  }

  /** On his back, hips in the middle, his feet towards +z. It is done once: nothing of him moves. */
  private lay(): void {
    const { rig, gaze, mouth, brows } = this.folk;
    const figure = new Figure(rig);
    figure.trunk(v.set(0, 0.118, 0), e1.set(-Math.PI / 2, 0, 0), e2.set(0.03, 0.02, 0.03), e3.set(0.05, 0, 0.02));
    for (const S of [1, -1] as const) {
      // One knee has fallen out a little, and the boots lie open.
      v.set(S * (S > 0 ? 0.18 : 0.13), 0.085, S > 0 ? 0.806 : 0.822);
      pole.set(S * 0.55, 1, 0);
      figure.foot(S, v, pole, e2.set(-1.42, 0, -S * (S > 0 ? 0.62 : 0.42), 'ZXY'));
    }
    e2.order = 'XYZ';
    const h = new Hold();
    // His right arm beside him, under the coat, because the wall is there.
    h.at.set(-0.3, 0.06, 0.06);
    h.fingers.set(0, 0, 1);
    h.palm.set(0.5, -0.85, 0);
    h.pole.set(1, -0.4, 0);
    h.spread(0.5);
    figure.hand(-1, h);
    // The left one flung out from it on the grass, shut on what he would not let go of.
    h.at.set(0.47, 0.055, -0.1);
    h.fingers.set(0.35, 0.02, 0.9);
    h.palm.set(-0.25, 0.95, 0);
    h.pole.set(0.8, -0.2, -0.3);
    h.spread(0.06);
    figure.hand(1, h);
    rig.get('neck').rotation.set(0.05, 0.12, 0);
    rig.get('head').rotation.set(0.06, 0.24, 0.05);
    gaze.asleep = 1;
    for (let i = 0; i < 40; i++) gaze.update(0.1, i * 0.1, 0, 0, 0);
    mouth.morphTargetInfluences!.fill(0);
    brows.morphTargetInfluences!.fill(0);
  }

  /** On the ground at `at`, his feet towards `yaw`, on whatever slope there is. */
  place(at: THREE.Vector3, yaw: number, scale: number, height: (x: number, z: number) => number): void {
    const { root } = this.folk;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const y = (side: number, on: number) => height(at.x + c * side + s * on, at.z - s * side + c * on);
    const along = (y(0, 0.75) - y(0, -0.75)) / 1.5;
    const across = (y(0.3, 0) - y(-0.3, 0)) / 0.6;
    root.rotation.set(-Math.atan(along), yaw, Math.atan(across), 'YXZ');
    root.scale.setScalar(scale);
    root.position.set(at.x, Math.max(y(0, 0), (y(0, 0.75) + y(0, -0.75)) / 2), at.z);
  }
}
