/** Shapes of the four-legged and the finned. All face +Z. */
import * as THREE from 'three';
import { clamp, smooth, type BoneDef } from '../rig';
import { mirror, sculpt, smoothWeights, toGeometry, type Axis, type Prim, type V3 } from '../sculpt';
import { Dress, ear, PLAIN } from './dress';

type Colour = (x: number, y: number, z: number, n: THREE.Vector3, bone: string, out: THREE.Color) => void;
export interface Shape {
  bones: BoneDef[];
  geometry: THREE.BufferGeometry;
}

export class Clay {
  prims: Prim[] = [];
  private names: string[];
  constructor(readonly bones: BoneDef[]) {
    this.names = bones.map((b) => b.name);
  }
  id(n: string) {
    const i = this.names.indexOf(n);
    if (i < 0) throw new Error(n);
    return i;
  }
  add(bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) {
    this.prims.push({ bone: this.id(bone), a, b, ra, rb, k, ...extra });
    return this;
  }
  /** Both sides. Names ending in L get a partner ending in R; others share the bone. */
  pair(bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) {
    const p: Prim = { bone: this.id(bone), a, b, ra, rb, k, ...extra };
    const o = bone.endsWith('L') ? this.id(bone.slice(0, -1) + 'R') : p.bone;
    this.prims.push(p, mirror(p, o));
    return this;
  }
  build(
    box: [V3, V3],
    cell: number,
    colour: Colour,
    eyes: { at: V3; r: number }[],
    detail?: (x: number, y: number, z: number) => number,
    /** A part worth finer clay than the rest, and how fine. */
    fine?: { from: V3; to: V3; cell: number },
  ): Shape {
    const names = this.names;
    const parent = this.bones.map((b) => (b.parent === null ? -1 : names.indexOf(b.parent)));
    const axis = (i: 0 | 1 | 2): Axis => ({
      from: box[0][i],
      to: box[1][i],
      cell: (at) => (fine && at > fine.from[i] && at < fine.to[i] ? fine.cell : cell),
    });
    const s = sculpt(this.prims, { x: axis(0), y: axis(1), z: axis(2) }, parent, 1, detail);
    smoothWeights(s, this.bones.length, 1);
    let g = toGeometry(s);
    const c = new THREE.Color();
    const n = new THREE.Vector3();
    const col = new Float32Array(s.count * 3);
    for (let i = 0; i < s.count; i++) {
      n.fromArray(s.normal, i * 3);
      colour(s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2], n, names[s.bone[i]], c);
      c.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (eyes.length) g = withEyes(g, eyes, Math.max(0, this.names.indexOf('head')));
    return { bones: this.bones, geometry: g };
  }
}

function withEyes(g: THREE.BufferGeometry, eyes: { at: V3; r: number }[], bone: number): THREE.BufferGeometry {
  const parts = eyes.flatMap((e) =>
    [1, -1].map((s) => {
      const b = new THREE.SphereGeometry(e.r, 12, 9);
      b.translate(e.at[0] * s, e.at[1], e.at[2]);
      return b;
    }),
  );
  return withParts(g, parts, bone, (_n, o) => o.setRGB(0.008, 0.007, 0.009));
}
/** Adds plain shapes that follow one bone, with hard edges of their own. Uses them up. */
export function withParts(
  g: THREE.BufferGeometry,
  parts: THREE.BufferGeometry[],
  bone: number,
  colour: (n: THREE.Vector3, out: THREE.Color) => void,
): THREE.BufferGeometry {
  const pos = Array.from(g.attributes.position.array);
  const nor = Array.from(g.attributes.normal.array);
  const col = Array.from(g.attributes.color.array);
  const si = Array.from(g.attributes.skinIndex.array);
  const sw = Array.from(g.attributes.skinWeight.array);
  const idx = Array.from(g.index!.array);
  const c = new THREE.Color();
  const n = new THREE.Vector3();
  for (const b of parts) {
    const base = pos.length / 3;
    const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) {
      n.fromBufferAttribute(b.attributes.normal, i);
      colour(n, c);
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.x, n.y, n.z);
      col.push(c.r, c.g, c.b);
      si.push(bone, 0, 0, 0);
      sw.push(1, 0, 0, 0);
    }
    for (const k of b.index!.array) idx.push(base + k);
    b.dispose();
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  o.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  o.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  o.setIndex(idx);
  g.dispose();
  return o;
}

const legs = (n: string, x: number, y: number, yk: number, z: number, body: string): BoneDef[] => [
  { name: n + 'L', parent: body, at: [x, y, z] },
  { name: n + 'kL', parent: n + 'L', at: [x, yk, z] },
  { name: n + 'R', parent: body, at: [-x, y, z] },
  { name: n + 'kR', parent: n + 'R', at: [-x, yk, z] },
];
// knee bones end in L/R too, so pair() finds them
const kneeFix = (b: BoneDef[]) => b;

const EYE = new THREE.Color(0.012, 0.009, 0.008);
const eweEar = ear([0.02, 0.017, 0.019], [0.12, 0.085, 0.085], [0.014, 0.012, 0.013], 0.14, 0.95);
const hareEar = ear([0.27, 0.18, 0.1], [0.55, 0.42, 0.33], [0.012, 0.009, 0.009], 0.12, 0.72);

/** A blackface ewe, about 75 cm at the shoulder, with a dab of red raddle. */
export function sheep(cell: number, plain = false): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0.55, 0] },
    { name: 'neck', parent: 'body', at: [0, 0.66, 0.32] },
    { name: 'head', parent: 'neck', at: [0, 0.8, 0.47] },
    ...kneeFix(legs('f', 0.12, 0.42, 0.22, 0.24, 'body')),
    ...kneeFix(legs('h', 0.12, 0.42, 0.24, -0.3, 'body')),
    { name: 'tail', parent: 'body', at: [0, 0.62, -0.42] },
  ];
  const c = new Clay(bones);
  c.add('body', [0, 0.57, 0.2], [0, 0.58, -0.24], 0.235, 0.24, 0.05, { soft: 0.05 });
  c.add('body', [0, 0.52, 0.0], [0, 0.52, -0.05], 0.245, 0.24, 0.06);
  c.add('neck', [0, 0.65, 0.34], [0, 0.74, 0.43], 0.15, 0.11, 0.09, { soft: 0.05 });
  c.add('head', [0, 0.81, 0.47], [0, 0.755, 0.62], 0.078, 0.05, 0.02);
  c.add('head', [0, 0.86, 0.44], [0, 0.86, 0.45], 0.075, 0.07, 0.03);
  c.pair('head', [0.06, 0.83, 0.45], [0.078, 0.826, 0.447], 0.032, 0.022, 0.02);
  // The brow and the cheekbone.
  c.pair('head', [0.044, 0.842, 0.52], [0.036, 0.834, 0.55], 0.026, 0.018, 0.02);
  for (const [n, z] of [
    ['f', 0.24],
    ['h', -0.3],
  ] as [string, number][]) {
    c.pair(n + 'L', [0.12, 0.42, z], [0.12, 0.25, z + (n === 'h' ? -0.03 : 0)], 0.075, 0.034, 0.04, { soft: 0.02 });
    c.pair(n + 'kL', [0.12, 0.24, z + (n === 'h' ? -0.03 : 0)], [0.12, 0.03, z], 0.031, 0.029, 0.015);
  }
  c.add('tail', [0, 0.62, -0.44], [0, 0.42, -0.5], 0.05, 0.03, 0.03);
  const wool = new THREE.Color(0xe9dfc8);
  const deep = new THREE.Color(0xb7a686);
  const face = new THREE.Color(0x1f1c1e);
  const red = new THREE.Color(0xb5432e);
  const shape = c.build(
    [
      // Room to spare at the sides: the grid ends at a whole cell, and a coarse one once ended inside the flank.
      [-0.35, -0.02, -0.6],
      [0.35, 1.0, 0.72],
    ],
    cell,
    (x, y, z, n, b, o) => {
      // The wool stops behind the cheeks, and lower down further forward: see `wool` in crowd.ts.
      if ((b === 'head' || b === 'neck') && z - 0.8 * Math.max(0, 0.76 - y) > (y < 0.872 ? 0.432 : 0.475)) o.copy(face);
      // And it leaves room for the ears.
      else if (b === 'head' && z > 0.4 && Math.hypot(Math.abs(x) - 0.085, y - 0.828, z - 0.445) < 0.05) o.copy(face);
      else if (b.length > 1 && 'fh'.includes(b[0]) && b !== 'head' && y < 0.33) o.copy(face);
      else {
        o.copy(deep).lerp(wool, clamp(0.55 + 0.5 * n.y + 0.25 * Math.sin(x * 60) * Math.sin(z * 55 + y * 40)));
        if (Math.hypot(z + 0.2, y - 0.78) < 0.13) o.lerp(red, 0.75);
      }
    },
    [],
    (x, y, z) =>
      y > 0.3 && z < 0.44
        ? 0.009 * Math.sin(x * 31 + y * 9 + z * 7) * Math.sin(y * 37 + z * 13 + 1) +
          0.008 * Math.sin(z * 53 + x * 29) * Math.sin(y * 24 - z * 11)
        : 0,
    plain ? undefined : { from: [-0.17, 0.68, 0.42], to: [0.17, 0.92, 0.7], cell: cell * 0.45 },
  );
  if (plain) return shape;
  // Amber eyes with a slot across them, which is how a sheep sees most of the way round: see faces.ts.
  const coarse = cell > 0.05;
  const d = new Dress(shape.geometry, bones, () => PLAIN);
  d.ball([0.0575, 0.829, 0.527], 0.0158, EYE, [0.7, 1, 1], true, coarse ? 7 : 10);
  d.lid([0.0575, 0.829, 0.527], 0.0158, [0.7, 1, 1], new THREE.Color(0.03, 0.026, 0.028), PLAIN);
  d.ears([0.066, 0.834, 0.455], [0.122, -0.022, 0.012], 0.035, PLAIN, coarse ? 5 : 8, eweEar, () => 'head');
  const geometry = d.done();
  geometry.userData.hide = 'ewe';
  return { bones, geometry };
}

/** A grey seal, just over two metres. */
export function seal(cell: number): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0.26, 0] },
    { name: 'chest', parent: 'body', at: [0, 0.27, 0.35] },
    { name: 'head', parent: 'chest', at: [0, 0.33, 0.78] },
    { name: 'rear', parent: 'body', at: [0, 0.22, -0.38] },
    { name: 'tail', parent: 'rear', at: [0, 0.16, -0.78] },
    { name: 'finL', parent: 'chest', at: [0.23, 0.17, 0.38] },
    { name: 'finR', parent: 'chest', at: [-0.23, 0.17, 0.38] },
  ];
  const c = new Clay(bones);
  c.add('body', [0, 0.27, 0.18], [0, 0.26, -0.2], 0.27, 0.26, 0.08, { soft: 0.08 });
  c.add('chest', [0, 0.27, 0.35], [0, 0.3, 0.62], 0.25, 0.165, 0.09, { soft: 0.08 });
  c.add('rear', [0, 0.23, -0.35], [0, 0.17, -0.74], 0.225, 0.09, 0.09, { soft: 0.08 });
  c.add('head', [0, 0.35, 0.78], [0, 0.36, 0.86], 0.14, 0.125, 0.08, { soft: 0.05 });
  // A grey seal's long Roman nose, its cushions of whiskers, and the ridge over each eye.
  c.add('head', [0, 0.34, 0.92], [0, 0.325, 1.02], 0.084, 0.058, 0.05);
  c.pair('head', [0.034, 0.3, 0.985], [0.032, 0.296, 1.015], 0.048, 0.04, 0.03);
  c.add('head', [0, 0.272, 0.93], [0, 0.268, 0.99], 0.05, 0.036, 0.03);
  c.pair('head', [0.062, 0.425, 0.9], [0.05, 0.43, 0.925], 0.026, 0.02, 0.04);
  c.pair('tail', [0.03, 0.15, -0.8], [0.12, 0.13, -1.02], 0.06, 0.07, 0.04, { squash: [{ n: [0, 1, 0], s: 0.5 }] });
  c.pair('finL', [0.21, 0.17, 0.38], [0.38, 0.07, 0.24], 0.085, 0.065, 0.04, { squash: [{ n: [0.45, 0.85, 0.2], s: 0.5 }], soft: 0.03 });
  const back = new THREE.Color(0x5d6468);
  const belly = new THREE.Color(0xcdc5b4);
  const spot = new THREE.Color(0x2e3236);
  const shape = c.build(
    [
      [-0.5, -0.03, -1.14],
      [0.5, 0.58, 1.12],
    ],
    cell,
    (x, y, z, n, b, o) => {
      o.copy(belly).lerp(back, smooth(-0.35, 0.45, n.y + 0.12 * Math.sin(z * 9)));
      if (b === 'head') {
        // Dark round the eyes and paler on the muzzle.
        const eye = Math.hypot(Math.abs(x) - 0.08, y - 0.4, z - 0.93);
        o.lerp(spot, 0.75 * smooth(0.07, 0.03, eye));
        o.lerp(belly, 0.35 * smooth(0.96, 1.02, z) * smooth(0.36, 0.3, y));
      }
      if (z > 1.055 && y > 0.318 && Math.abs(x) < 0.036) o.setHex(0x17181a);
    },
    [{ at: [0.084, 0.398, 0.935], r: 0.0255 }],
    undefined,
    { from: [-0.17, 0.2, 0.76], to: [0.17, 0.5, 1.1], cell: cell * 0.45 },
  );
  // Whiskers, standing out stiffly from the cushions.
  const hairs: THREE.BufferGeometry[] = [];
  for (const s of [1, -1])
    for (let i = 0; i < 14; i++) {
      const row = i % 3;
      const long = 0.1 + 0.035 * ((i * 0.618) % 1);
      const g = new THREE.ConeGeometry(0.0016, long, 3).translate(0, long / 2, 0);
      g.rotateZ(-s * (1.25 + 0.16 * row + 0.05 * Math.sin(i * 9)));
      g.rotateY(s * (0.55 - 0.07 * i));
      hairs.push(g.translate(s * 0.058, 0.318 - 0.017 * row, 1.03 - 0.009 * Math.floor(i / 3)));
    }
  const head = bones.findIndex((b) => b.name === 'head');
  return { bones, geometry: withParts(shape.geometry, hairs, head, (_n, o) => o.setRGB(0.5, 0.46, 0.4)) };
}

/** An Irish hare: long legs, black-tipped ears. */
export function hare(cell: number, coarse = false): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0.19, -0.08] },
    { name: 'chest', parent: 'body', at: [0, 0.2, 0.07] },
    { name: 'head', parent: 'chest', at: [0, 0.28, 0.16] },
    { name: 'ears', parent: 'head', at: [0, 0.35, 0.16] },
    { name: 'fore', parent: 'chest', at: [0, 0.17, 0.11] },
    { name: 'hind', parent: 'body', at: [0, 0.18, -0.12] },
    { name: 'shank', parent: 'hind', at: [0, 0.1, -0.05] },
  ];
  const c = new Clay(bones);
  c.add('body', [0, 0.18, -0.11], [0, 0.2, -0.02], 0.088, 0.078, 0.04, { soft: 0.03 });
  c.add('chest', [0, 0.2, 0.04], [0, 0.22, 0.11], 0.07, 0.055, 0.04, { soft: 0.03 });
  c.add('head', [0, 0.29, 0.17], [0, 0.275, 0.225], 0.046, 0.028, 0.03);
  c.pair('ears', [0.017, 0.325, 0.157], [0.019, 0.338, 0.155], 0.015, 0.01, 0.01);
  // Round cheeks, a split lip and a high brow.
  c.pair('head', [0.02, 0.272, 0.19], [0.014, 0.266, 0.225], 0.026, 0.02, 0.015);
  c.pair('head', [0.024, 0.312, 0.18], [0.02, 0.306, 0.2], 0.022, 0.016, 0.012);
  c.pair('fore', [0.035, 0.18, 0.11], [0.032, 0.02, 0.13], 0.019, 0.0135, 0.02);
  c.pair('hind', [0.05, 0.16, -0.12], [0.058, 0.1, -0.06], 0.055, 0.035, 0.03);
  c.pair('shank', [0.058, 0.1, -0.06], [0.056, 0.024, -0.13], 0.024, 0.016, 0.015);
  c.pair('shank', [0.056, 0.02, -0.13], [0.056, 0.018, 0.0], 0.016, 0.016, 0.01);
  c.add('body', [0, 0.22, -0.2], [0, 0.24, -0.22], 0.03, 0.026, 0.015);
  const top = new THREE.Color(0x86684a);
  const under = new THREE.Color(0xe9dcc2);
  const shape = c.build(
    [
      [-0.15, -0.01, -0.28],
      [0.15, 0.5, 0.28],
    ],
    cell,
    (_x, y, z, n, b, o) => {
      o.copy(under).lerp(top, smooth(-0.6, 0.1, n.y));
      if (z < -0.2 && b === 'body') o.copy(under);
    },
    [],
    undefined,
    coarse ? undefined : { from: [-0.07, 0.235, 0.13], to: [0.07, 0.36, 0.27], cell: cell * 0.4 },
  );
  const d = new Dress(shape.geometry, bones, () => PLAIN);
  d.ball([0.0378, 0.3, 0.195], 0.0105, EYE, [0.75, 1, 1], true, coarse ? 7 : 10);
  d.lid([0.0378, 0.3, 0.195], 0.0105, [0.75, 1, 1], new THREE.Color(0.1, 0.065, 0.042), PLAIN);
  d.ears([0.017, 0.33, 0.155], [0.02, 0.15, -0.028], 0.021, PLAIN, coarse ? 5 : 9, hareEar, () => 'ears');
  const geometry = d.done();
  geometry.userData.hide = 'hare';
  return { bones, geometry };
}

/** A common dolphin, 2.3 m, with the pale hourglass on its side. */
export function dolphin(cell: number): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0, 0] },
    { name: 'head', parent: 'body', at: [0, 0, 0.42] },
    { name: 'rear', parent: 'body', at: [0, 0, -0.35] },
    { name: 'tail', parent: 'rear', at: [0, 0, -0.78] },
  ];
  const c = new Clay(bones);
  c.add('body', [0, 0, 0.25], [0, 0, -0.2], 0.2, 0.185, 0.06, { soft: 0.1 });
  c.add('head', [0, 0, 0.45], [0, -0.005, 0.68], 0.185, 0.115, 0.08, { soft: 0.08 });
  c.add('head', [0, -0.03, 0.78], [0, -0.04, 0.98], 0.05, 0.032, 0.05);
  c.add('rear', [0, 0, -0.35], [0, 0, -0.78], 0.165, 0.065, 0.08, { soft: 0.1 });
  c.add('tail', [0, 0, -0.8], [0, 0, -1.0], 0.055, 0.035, 0.03);
  c.pair('tail', [0.02, 0, -0.98], [0.27, 0, -1.14], 0.085, 0.05, 0.03, { squash: [{ n: [0, 1, 0], s: 0.45 }] });
  c.add('body', [0, 0.17, 0.02], [0, 0.36, -0.14], 0.1, 0.035, 0.03, { squash: [{ n: [1, 0, 0], s: 0.42 }] });
  c.pair('body', [0.15, -0.08, 0.3], [0.32, -0.2, 0.12], 0.08, 0.045, 0.03, { squash: [{ n: [0.5, 0.8, 0.1], s: 0.48 }] });
  const back = new THREE.Color(0x26323c);
  const flank = new THREE.Color(0xd9b877);
  const belly = new THREE.Color(0xf0ede4);
  return c.build(
    [
      [-0.42, -0.32, -1.26],
      [0.42, 0.42, 1.06],
    ],
    cell,
    (_x, y, z, n, _b, o) => {
      const line = 0.02 + 0.09 * Math.cos(z * 4.2 + 0.4);
      o.copy(y > line ? back : belly);
      if (y < line && y > -0.1 && z > 0.02 && z < 0.62) o.copy(flank);
      if (y < line && y > -0.08 && z < 0.02) o.setHex(0x8b979d);
      if (Math.abs(n.y) > 0.8 && z < -0.9) o.copy(back);
    },
    [{ at: [0.105, 0.0, 0.7], r: 0.016 }],
  );
}

/** A humpback, 13 m before scaling. */
export function whale(cell: number): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0, 0] },
    { name: 'head', parent: 'body', at: [0, 0, 2.2] },
    { name: 'rear', parent: 'body', at: [0, 0, -2] },
    { name: 'stock', parent: 'rear', at: [0, 0.05, -4] },
    { name: 'fluke', parent: 'stock', at: [0, 0.1, -5.7] },
    { name: 'finL', parent: 'body', at: [1.2, -0.55, 1.6] },
    { name: 'finR', parent: 'body', at: [-1.2, -0.55, 1.6] },
  ];
  const c = new Clay(bones);
  c.add('body', [0, 0, 1.4], [0, 0, -1.2], 1.5, 1.3, 0.4, { soft: 0.6 });
  c.add('head', [0, 0, 2.2], [0, 0.1, 5.2], 1.45, 0.62, 0.5, { soft: 0.5, squash: [{ n: [0, 1, 0], s: 0.88 }] });
  c.add('head', [0, -0.6, 2.4], [0, -0.35, 5.1], 1.15, 0.55, 0.5, { soft: 0.5 });
  c.add('rear', [0, 0, -2], [0, 0.05, -4], 1.12, 0.55, 0.4, { soft: 0.5 });
  c.add('stock', [0, 0.05, -4], [0, 0.1, -5.7], 0.52, 0.26, 0.2, { soft: 0.4, squash: [{ n: [1, 0, 0], s: 0.7 }] });
  c.pair('fluke', [0.15, 0.1, -5.8], [2.0, 0.12, -6.7], 0.6, 0.3, 0.2, { squash: [{ n: [0, 1, 0], s: 0.4 }] });
  c.pair('fluke', [0.1, 0.1, -5.6], [1.2, 0.12, -6.2], 0.55, 0.5, 0.2, { squash: [{ n: [0, 1, 0], s: 0.34 }] });
  c.pair('finL', [1.15, -0.55, 1.6], [3.5, -1.15, 0.5], 0.55, 0.34, 0.2, { squash: [{ n: [0.25, 0.95, 0.1], s: 0.42 }], soft: 0.3 });
  c.add('body', [0, 1.15, -1.4], [0, 1.5, -1.9], 0.4, 0.12, 0.3, { squash: [{ n: [1, 0, 0], s: 0.5 }] });
  const back = new THREE.Color(0x232c35);
  const belly = new THREE.Color(0xe6e4dc);
  return c.build(
    [
      [-4.2, -2.1, -7.5],
      [4.2, 2.1, 6.1],
    ],
    cell,
    (x, y, z, n, b, o) => {
      o.copy(back);
      const groove = 0.82 + 0.18 * Math.sign(Math.sin(x * 11));
      if (b === 'finL' || b === 'finR') o.copy(n.y > 0.1 ? back : belly).lerp(belly, smooth(2.2, 3.2, Math.abs(x)) * 0.5);
      else if (b === 'fluke') o.copy(n.y > 0 ? back : belly);
      else if (n.y < -0.15)
        o.lerp(belly, smooth(-0.15, -0.4, n.y) * smooth(-3.2, -0.8, z) * smooth(-0.1, -0.4, y)).multiplyScalar(z > -1.5 ? groove : 1);
      const barn = Math.sin(x * 7 + 2) * Math.sin(z * 6) * Math.sin(y * 8 + 1);
      if (z > 4.4 && barn > 0.35) o.lerp(belly, 0.5);
    },
    [{ at: [1.08, -0.25, 3.5], r: 0.09 }],
  );
}

/** A shore crab, a good deal larger than life. */
export function crab(cell: number): Shape {
  const legsAt = [0.045, -0.005, -0.055];
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0.075, 0] },
    ...(['L', 'R'] as const).flatMap((s) => {
      const k = s === 'L' ? 1 : -1;
      return [
        ...legsAt.map((z, i): BoneDef => ({ name: `leg${i}${s}`, parent: 'body', at: [k * 0.09, 0.075, z] })),
        { name: 'arm' + s, parent: 'body', at: [k * 0.075, 0.08, 0.075] } as BoneDef,
        { name: 'claw' + s, parent: 'arm' + s, at: [k * 0.13, 0.09, 0.15] } as BoneDef,
      ];
    }),
  ];
  const c = new Clay(bones);
  const flat = [{ n: [0, 1, 0] as V3, s: 0.52 }];
  c.add('body', [-0.045, 0.085, 0.012], [0.045, 0.085, 0.012], 0.092, 0.092, 0.04, { squash: flat });
  c.add('body', [0, 0.08, -0.05], [0, 0.08, -0.03], 0.075, 0.09, 0.04, { squash: flat });
  legsAt.forEach((z, i) => {
    const back = [0.05, -0.01, -0.075][i];
    c.pair(`leg${i}L`, [0.09, 0.078, z], [0.185, 0.12, z + back * 0.8], 0.0165, 0.014, 0.012);
    c.pair(`leg${i}L`, [0.185, 0.12, z + back * 0.8], [0.255, 0.008, z + back * 1.7], 0.0145, 0.0105, 0.008);
  });
  c.pair('armL', [0.075, 0.08, 0.075], [0.135, 0.088, 0.135], 0.02, 0.022, 0.012);
  c.pair('clawL', [0.13, 0.09, 0.15], [0.1, 0.09, 0.2], 0.034, 0.03, 0.012);
  c.pair('clawL', [0.112, 0.092, 0.2], [0.07, 0.092, 0.25], 0.019, 0.0115, 0.008);
  c.pair('clawL', [0.082, 0.09, 0.198], [0.05, 0.09, 0.225], 0.014, 0.0105, 0.004);
  const shell = new THREE.Color(0xa8431c);
  const pale = new THREE.Color(0xe6c79a);
  const dark = new THREE.Color(0x4a2415);
  return c.build(
    [
      [-0.3, -0.01, -0.22],
      [0.3, 0.16, 0.28],
    ],
    cell,
    (x, y, z, n, b, o) => {
      o.copy(pale).lerp(shell, smooth(-0.5, 0.15, n.y));
      if (b === 'body') o.lerp(dark, smooth(0.35, 0.8, Math.sin(x * 70) * Math.sin(z * 62 + 1)) * smooth(0.2, 0.7, n.y) * 0.55);
      if (b.startsWith('claw') && z > 0.215) o.lerp(dark, 0.85);
      if (b.startsWith('leg') && y < 0.05) o.lerp(dark, 0.4);
    },
    [{ at: [0.03, 0.128, 0.1], r: 0.0135 }],
  );
}
