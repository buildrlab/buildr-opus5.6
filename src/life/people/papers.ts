/**
 * What people hold up while they talk about it: letters, forms, a photograph, a drawing, a lantern. Written on, because
 * they are held a metre from the lens. The same things are drawn larger beside the picture by src/saga/exhibit.ts.
 */
import * as THREE from 'three';
import type { Exhibit } from '../../core/types';
import { settle } from '../steady';
import { rods } from '../player/model';
import { bench } from './things';

type Keep = <T extends { dispose(): void }>(t: T) => T;
type Pen = CanvasRenderingContext2D;

/** How somebody has hold of a thing: by a lower corner, by both sides, hung from a fist, or across it. `bare` is only their own hand. */
export type Grip = 'corner' | 'both' | 'hung' | 'fist' | 'bare';
export interface Prop {
  object: THREE.Object3D;
  grip: Grip;
  wide: number;
  high: number;
  /** In the hand they would not use first. */
  other?: boolean;
}

/** Dots to a metre of paper. */
const FINE = 2600;
/** White paper beside a lamp would burn out. */
const LIT = new THREE.Color(0xdedede);
const HAND = "'Fell', Georgia, serif";
const PRINT = "'Alegreya Sans', sans-serif";
const INK = '#26334f';

interface Sheet {
  wide: number;
  high: number;
  paper: string;
  back?: number;
  draw(g: Pen, w: number, h: number): void;
  /** Where it was folded, as parts of its height, and of its width. */
  across?: number[];
  down?: number[];
  /** How far it is from flat, in metres, for something soft. */
  crumple?: number;
  /** Sheets lying askew behind it. */
  behind?: number;
  /** A card box rather than a sheet: how deep. */
  deep?: number;
  /** A torn left side. */
  torn?: boolean;
}

const words = (g: Pen, s: string, x: number, y: number, font: string, colour = INK, align: CanvasTextAlign = 'left') => {
  g.font = font;
  g.fillStyle = colour;
  g.textAlign = align;
  g.fillText(s, x, y);
};
const stroke = (g: Pen, colour: string, wide: number, ...points: [number, number][]) => {
  g.strokeStyle = colour;
  g.lineWidth = wide;
  g.lineCap = 'round';
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
};
const ring = (g: Pen, x: number, y: number, rx: number, ry: number) => {
  g.strokeStyle = '#b3261e';
  g.lineWidth = 5;
  g.beginPath();
  g.ellipse(x, y, rx, ry, -0.08, 0.2, Math.PI * 2 + 0.1);
  g.stroke();
};
/** A box to put an X in, and what it is for. */
const box = (g: Pen, y: number, label: string, crossed: boolean) => {
  g.strokeStyle = '#3f3a31';
  g.lineWidth = 3;
  g.strokeRect(36, y, 40, 40);
  if (crossed) {
    stroke(g, INK, 5, [43, y + 7], [70, y + 34]);
    stroke(g, INK, 5, [69, y + 6], [44, y + 35]);
  }
  words(g, label, 96, y + 31, `30px ${PRINT}`, '#3f3a31');
};
const form =
  (name: string, crossed: boolean, why: string[] = [], struck = false): Sheet['draw'] =>
  (g, w) => {
    words(g, 'DONEGAL COUNTY COUNCIL', w / 2, 46, `600 22px ${PRINT}`, '#3f3a31', 'center');
    stroke(g, '#7a705e', 2, [30, 62], [w - 30, 62]);
    words(g, 'Householder:', 36, 108, `26px ${PRINT}`, '#3f3a31');
    words(g, name, 186, 108, `italic 34px ${HAND}`);
    if (struck) stroke(g, INK, 4, [182, 100], [186 + g.measureText(name).width, 94]);
    box(g, 146, 'We would go.', false);
    box(g, 212, 'We would stay.', crossed);
    for (let i = 0; i < 5; i++) {
      stroke(g, '#b5ab96', 1.5, [36, 326 + i * 46], [w - 36, 326 + i * 46]);
      if (why[i]) words(g, why[i], 42, 318 + i * 46, `italic 30px ${HAND}`);
    }
  };

const SHEETS = {
  dublin: {
    wide: 0.15,
    high: 0.2,
    paper: '#eef0ee',
    across: [0.5],
    down: [0.5],
    draw(g, w) {
      words(g, 'Canal Gaels', w / 2, 56, `500 40px ${PRINT}`, '#1d4a86', 'center');
      words(g, 'Ladies’ Football, Dublin', w / 2, 86, `22px ${PRINT}`, '#1d4a86', 'center');
      stroke(g, '#1d4a86', 2, [30, 102], [w - 30, 102]);
      const lines = [
        'Dear Gráinne,',
        'Nobody here can stop',
        'a penalty.',
        'There is a job as well,',
        'in the bank.',
        'We would need to know',
        'by Sunday.',
      ];
      lines.forEach((s, i) => words(g, s, 34, 154 + i * 48, `italic 33px ${HAND}`));
    },
  },
  rule: {
    wide: 0.16,
    high: 0.225,
    paper: '#efe9d9',
    across: [0.34, 0.67],
    draw(g, w) {
      words(g, 'DONEGAL COUNTY COUNCIL', w / 2, 52, `600 24px ${PRINT}`, '#3f3a31', 'center');
      stroke(g, '#7a705e', 2, [30, 70], [w - 30, 70]);
      words(g, 'To the Householder', w / 2, 118, `600 32px ${PRINT}`, '#2c2820', 'center');
      const lines = [
        'If the whole island stays,',
        'the boat, the nurse and the',
        'teacher stay with it.',
        'If any house goes,',
        'they go too.',
      ];
      g.fillStyle = '#e8b9ae';
      g.fillRect(32, 312, 260, 88);
      lines.forEach((s, i) => words(g, s, 36, 176 + i * 42 + (i > 2 ? 38 : 0), `29px ${PRINT}`, '#2c2820'));
      stroke(g, '#b3261e', 4, [34, 352], [282, 349]);
      stroke(g, '#b3261e', 4, [34, 395], [200, 393]);
      stroke(g, INK, 3, [230, 520], [252, 492], [262, 524], [284, 500], [296, 520], [370, 508]);
    },
  },
  blank: { wide: 0.155, high: 0.215, paper: '#efe9d9', across: [0.5], draw: form('N. Coyle', false) },
  nobox: { wide: 0.155, high: 0.215, paper: '#efe9d9', across: [0.5], down: [0.5], draw: form('Tadhg', false, [], true) },
  bundle: {
    wide: 0.155,
    high: 0.215,
    paper: '#efe9d9',
    behind: 2,
    draw: form('P. Gannon', true, [
      'Biddy, Nell, Big Nell,',
      'the Bishop, Mrs Kelly,',
      'Nell again, the Lodger,',
      'Wee Biddy, and one',
      'I call only on Sundays',
    ]),
  },
  row: {
    wide: 0.16,
    high: 0.108,
    paper: '#f3efe4',
    draw(g, w, h) {
      g.save();
      g.beginPath();
      g.rect(14, 14, w - 28, h - 28);
      g.clip();
      const sky = g.createLinearGradient(0, 0, 0, h * 0.6);
      sky.addColorStop(0, '#a9b9c0');
      sky.addColorStop(1, '#dcdcd0');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#8b9366';
      g.fillRect(0, h * 0.66, w, h);
      g.fillStyle = '#77736c';
      g.fillRect(0, h * 0.78, w, h);
      for (let i = 0; i < 7; i++) {
        const x = i * 60 - 4;
        const y = h * 0.36;
        g.fillStyle = '#6e4d42';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 29, y - 28);
        g.lineTo(x + 58, y);
        g.fill();
        g.fillStyle = '#d5cdba';
        g.fillRect(x + 2, y, 54, h * 0.32);
        g.fillStyle = '#4c5759';
        for (const [a, b] of [
          [8, 12],
          [36, 12],
          [8, 48],
        ])
          g.fillRect(x + a, y + b, 14, 16);
        g.fillStyle = '#7c8f86';
        g.fillRect(x + 36, y + 46, 14, h * 0.32 - 46);
      }
      g.restore();
      ring(g, 205, h * 0.48, 40, 72);
    },
  },
  plan: {
    wide: 0.36,
    high: 0.25,
    paper: '#ddd0b2',
    back: 0xcdbf9f,
    across: [0.52],
    down: [0.33, 0.68],
    crumple: 0.0055,
    draw(g, w, h) {
      // The miller's name, faint, and the right way round: back to front it looked like a mistake.
      g.save();
      g.globalAlpha = 0.16;
      words(g, 'PLÚR', w / 2, h * 0.56, `700 210px ${PRINT}`, '#a23a2c', 'center');
      g.restore();
      const dark = '#3b342b';
      const at = (x: number, y: number): [number, number] => [x * 2.72 + 6, y * 3.7 + 50];
      const curve = (colour: string, wide: number, p: number[], fill?: string) => {
        g.beginPath();
        g.moveTo(...at(p[0], p[1]));
        for (let i = 2; i < p.length; i += 6) g.bezierCurveTo(...at(p[i], p[i + 1]), ...at(p[i + 2], p[i + 3]), ...at(p[i + 4], p[i + 5]));
        if (fill) {
          g.fillStyle = fill;
          g.fill();
        }
        g.strokeStyle = colour;
        g.lineWidth = wide;
        g.lineCap = 'round';
        g.stroke();
      };
      curve(dark, 2, [204, 102, 198, 86, 197, 74, 200, 62, 244, 60, 284, 50, 318, 34, 300, 76, 268, 98, 204, 102], '#2b2620');
      curve(dark, 6, [22, 48, 90, 66, 230, 68, 318, 34, 300, 76, 268, 98, 214, 102, 170, 102, 130, 102, 92, 102, 52, 98, 32, 78, 22, 48]);
      for (let x = 56; x < 196; x += 26) curve(dark, 3.5, [x, 58, x - 4, 72, x - 2, 90, x + 5, 101]);
      curve(dark, 3.5, [30, 66, 98, 84, 236, 84, 306, 58]);
      for (const [s, x] of [
        ['laths', 90],
        ['canvas', 178],
        ['tar', 262],
      ] as const) {
        words(g, s, ...at(x, 137), `italic 46px ${HAND}`, dark, 'center');
        stroke(g, dark, 3, at(x, 122), at(x, 106));
      }
      words(g, '16 foot, about', ...at(90, 22), `italic 46px ${HAND}`, dark, 'center');
    },
  },
  tides: {
    wide: 0.36,
    high: 0.2,
    paper: '#f1ecdc',
    down: [0.5],
    draw(g, w, h) {
      for (let x = 24; x < w; x += 26) stroke(g, '#c6d3d6', 1.5, [x, 14], [x, h - 14]);
      for (let y = 18; y < h; y += 26) stroke(g, '#c6d3d6', 1.5, [14, y], [w - 14, y]);
      const tall = [44, 47, 52, 56, 60, 66, 92, 66];
      g.strokeStyle = '#1f4f7a';
      g.lineWidth = 7;
      g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i <= 400; i++) {
        const x = i / 50;
        const k = Math.min(7, Math.floor(x));
        const y = h * 0.78 - tall[k] * 3.1 * (0.5 - 0.5 * Math.cos((x - k) * Math.PI * 2));
        if (i) g.lineTo(40 + x * 108, y);
        else g.moveTo(40, y);
      }
      g.stroke();
      ['Mon', 'Tue', 'Wed', 'Thu'].forEach((d, i) => words(g, d, 148 + i * 216, h - 26, `600 42px ${PRINT}`, '#33414a', 'center'));
      ring(g, 742, h * 0.78 - 280, 60, 42);
      words(g, '2 a.m.', 812, h * 0.78 - 290, `italic 40px ${HAND}`, '#b3261e');
    },
  },
  order: {
    wide: 0.062,
    high: 0.09,
    paper: '#ece5d2',
    back: 0x2f6148,
    deep: 0.021,
    draw(g, w) {
      ['1 boat.', 'The same', 'as that one.', '', 'Not smaller.'].forEach((s, i) =>
        words(g, s, 12, 40 + i * 34, `italic 27px ${HAND}`, '#1f2c4d'),
      );
      stroke(g, '#c9bfa6', 2, [0, 8], [w, 8]);
    },
  },
  envelope: {
    wide: 0.16,
    high: 0.108,
    paper: '#f1e8d2',
    draw(g, w) {
      ['The Editor,', 'The Rosses Lantern,', 'Co. Donegal.'].forEach((s, i) =>
        words(g, s, 62 + i * 14, 128 + i * 46, `italic 38px ${HAND}`),
      );
      g.fillStyle = '#2f7d4f';
      g.fillRect(w - 78, 18, 56, 68);
      words(g, 'éire', w - 50, 62, `26px 'Uncial', Georgia, serif`, '#eef3e6', 'center');
    },
  },
  unsent: {
    wide: 0.16,
    high: 0.108,
    paper: '#dfcfa6',
    crumple: 0.0006,
    draw(g) {
      ['To Dan Coyle’s', 'people,', 'Inishfan.'].forEach((s, i) => words(g, s, 58 + i * 16, 104 + i * 50, `italic 42px ${HAND}`));
    },
  },
  docket: {
    wide: 0.105,
    high: 0.078,
    paper: '#e6dfc9',
    torn: true,
    crumple: 0.0009,
    draw(g, w, h) {
      words(g, '...my share in the', 34, 48, `italic 29px ${HAND}`);
      words(g, 'far field, sold.', 34, 86, `italic 29px ${HAND}`);
      stroke(g, INK, 7, [w - 96, h - 72], [w - 50, h - 22]);
      stroke(g, INK, 7, [w - 52, h - 74], [w - 94, h - 20]);
    },
  },
  will: {
    wide: 0.155,
    high: 0.17,
    paper: '#ece4cd',
    across: [0.5],
    down: [0.5],
    draw(g, w, h) {
      const lines = ['I leave the far field to', 'the people of Una, that', 'was taken from this', 'island as a child.'];
      lines.forEach((s, i) => words(g, s, 34, 84 + i * 54, `italic 35px ${HAND}`));
      words(g, 'Manus Friel', w - 40, h - 60, `italic 42px ${HAND}`, INK, 'right');
    },
  },
  sworn: {
    wide: 0.165,
    high: 0.225,
    paper: '#ebe7da',
    draw(g, w, h) {
      words(g, 'STATEMENT', w / 2, 62, `600 34px ${PRINT}`, '#2c2820', 'center');
      const lines = ['I, Condy Boyce, dealer,', 'saw that woman above', 'the far field at two in', 'the morning, with a light.'];
      lines.forEach((s, i) => words(g, s, 36, 136 + i * 52, `italic 34px ${HAND}`));
      words(g, 'C. Boyce', w - 44, h - 84, `italic 46px ${HAND}`, INK, 'right');
    },
  },
} satisfies Record<string, Sheet>;
type Written = keyof typeof SHEETS;

/** A sheet facing +Z with its middle at 0, not quite flat, and plain on the other side. */
function sheet(keep: Keep, s: Sheet, solid: boolean): THREE.Object3D {
  const canvas = document.createElement('canvas');
  const [w, h] = [Math.round(s.wide * FINE), Math.round(s.high * FINE)];
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = s.paper;
  g.fillRect(0, 0, w, h);
  s.draw(g, w, h);
  // The folds have been handled more than the rest of it.
  g.globalAlpha = 0.16;
  for (const k of s.across ?? []) stroke(g, '#5b503c', 3, [0, (1 - k) * h], [w, (1 - k) * h]);
  for (const k of s.down ?? []) stroke(g, '#5b503c', 3, [k * w, 0], [k * w, h]);
  const map = keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const face = keep(settle(new THREE.MeshStandardMaterial({ map, color: LIT, roughness: 0.95 })));
  const plain = keep(
    settle(
      new THREE.MeshStandardMaterial({ color: s.back ?? new THREE.Color(s.paper).multiply(LIT).multiplyScalar(0.94), roughness: 0.95 }),
    ),
  );
  const out = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(geometry, m);
    o.castShadow = o.receiveShadow = solid;
    out.add(o);
    return o;
  };
  if (s.deep) {
    const card = keep(new THREE.BoxGeometry(s.wide, s.high, s.deep));
    const o = new THREE.Mesh(card, [plain, plain, plain, plain, face, plain]);
    o.castShadow = o.receiveShadow = solid;
    out.add(o);
    return out;
  }
  const flat = keep(new THREE.PlaneGeometry(s.wide, s.high, 24, 24));
  const p = flat.attributes.position;
  const rough = s.crumple ?? 0;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    const y = p.getY(i);
    const [u, v] = [x / s.wide + 0.5, y / s.high + 0.5];
    let z = 0.05 * s.wide * Math.sin(u * Math.PI) * (0.6 + 0.4 * v) - 0.03 * s.high * v * v;
    // Each fold stays a little shut.
    for (const k of s.across ?? []) z += 0.055 * s.high * Math.max(0, 1 - Math.abs(v - k) * 4);
    for (const k of s.down ?? []) z -= 0.035 * s.wide * Math.max(0, 1 - Math.abs(u - k) * 4);
    if (rough) {
      const a = Math.sin(u * 17 + v * 9) + Math.sin(v * 21 - u * 8 + 1);
      z += rough * (1 - Math.abs(a)) + 0.6 * rough * Math.sin(u * 7 - v * 13);
    }
    if (s.torn && u < 0.01) x += 0.0035 * Math.sin(v * 31) + 0.0025 * Math.sin(v * 73);
    p.setXYZ(i, x, y, z);
  }
  flat.computeVertexNormals();
  add(flat, face);
  const back = keep(flat.clone());
  back.setIndex([...back.index!.array].reverse());
  back.translate(0, 0, -0.0004);
  back.computeVertexNormals();
  add(back, plain);
  for (let i = 1; i <= (s.behind ?? 0); i++) {
    // Two more, fanned out, and only their edges to be seen.
    for (const [geometry, m] of [
      [flat, plain],
      [back, plain],
    ] as const) {
      const o = add(geometry, m);
      o.position.set(0.017 * i, 0.007 * i, -0.0022 * i);
      o.rotation.z = -0.1 * i;
    }
  }
  return out;
}

/** A storm lantern, hung from its handle at 0, with four red fingers on that. */
function lantern(keep: Keep, solid: boolean): THREE.Object3D {
  const iron = bench((temp, m) => {
    const [tin, dark, red] = [m(0x5d625f), m(0x33363a), m(0x9b2a20)];
    const rod = rods(temp);
    const out: THREE.Object3D[] = [];
    const turn = (r0: number, r1: number, h: number, y: number, mat: THREE.Material) => {
      const o = new THREE.Mesh(temp(new THREE.CylinderGeometry(r1, r0, h, 26)), mat);
      o.position.y = y;
      out.push(o);
    };
    turn(0.062, 0.057, 0.05, -0.315, tin);
    turn(0.048, 0.04, 0.02, -0.281, dark);
    turn(0.04, 0.046, 0.012, -0.146, dark);
    turn(0.046, 0.03, 0.03, -0.126, tin);
    turn(0.024, 0.024, 0.022, -0.1, tin);
    turn(0.034, 0.03, 0.006, -0.087, tin);
    const bend = (points: [number, number, number][], r: number, mat: THREE.Material) =>
      out.push(
        new THREE.Mesh(temp(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q))), 26, r, 7)), mat),
      );
    for (const e of [1, -1])
      bend(
        [
          [0.05 * e, -0.3, 0],
          [0.079 * e, -0.255, 0],
          [0.079 * e, -0.17, 0],
          [0.042 * e, -0.118, 0],
        ],
        0.0062,
        tin,
      );
    bend(
      [
        [0.064 * 1, -0.135, 0],
        [0.07, -0.07, 0],
        [0.036, -0.006, 0],
        [0, 0, 0],
        [-0.036, -0.006, 0],
        [-0.07, -0.07, 0],
        [-0.064, -0.135, 0],
      ],
      0.0026,
      dark,
    );
    for (const x of [0.05, 0.057, 0.063, -0.054, -0.061]) {
      const y = -0.004 - (Math.abs(x) - 0.036) * 1.9;
      out.push(rod([x, y, 0], [x * 1.06, y - 0.009, 0], 0.0036, red));
    }
    // The guard round the glass.
    for (const y of [-0.185, -0.24]) {
      const o = new THREE.Mesh(temp(new THREE.TorusGeometry(0.052, 0.0016, 5, 28)), dark);
      o.position.y = y;
      o.rotation.x = Math.PI / 2;
      out.push(o);
    }
    return out;
  });
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    keep(iron),
    keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 }))),
  );
  body.castShadow = body.receiveShadow = solid;
  const outline = [
    [0.037, -0.271],
    [0.047, -0.245],
    [0.049, -0.215],
    [0.044, -0.18],
    [0.037, -0.152],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const glass = new THREE.Mesh(
    keep(new THREE.LatheGeometry(outline, 28)),
    keep(settle(new THREE.MeshStandardMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }))),
  );
  const flame = new THREE.Mesh(
    keep(new THREE.SphereGeometry(1, 14, 12)),
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.5) })),
  );
  flame.scale.set(0.008, 0.021, 0.006);
  flame.position.y = -0.24;
  g.add(body, flame, glass);
  return g;
}

/** His tin whistle, along X, with the label they tied to it. */
function whistle(keep: Keep, solid: boolean): THREE.Object3D {
  const g = bench((temp, m) => {
    const [tin, lip, hole, label] = [m(0xb9b6a8), m(0x2c5a3e), m(0x1b1a18), m(0xe9dfc4)];
    const rod = rods(temp);
    const out: THREE.Object3D[] = [
      rod([-0.15, 0, 0], [0.1, 0, 0], 0.0066, tin),
      rod([0.1, 0, 0], [0.142, 0, 0], 0.0088, lip),
      rod([0.142, 0, 0], [0.158, -0.001, 0], 0.0055, lip),
      rod([0.092, 0, 0.0062], [0.099, 0, 0.0062], 0.003, hole),
      rod([-0.125, 0, 0], [-0.122, -0.034, 0.006], 0.0007, label),
    ];
    for (const x of [-0.105, -0.085, -0.062, -0.032, -0.01, 0.012]) out.push(rod([x, 0, 0.0052], [x, 0, 0.0068], 0.0028, hole));
    const tag = new THREE.Mesh(temp(new THREE.BoxGeometry(0.05, 0.026, 0.0008)), label);
    tag.position.set(-0.113, -0.047, 0.007);
    tag.rotation.z = 0.12;
    out.push(tag);
    return out;
  });
  const o = new THREE.Mesh(keep(g), keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }))));
  o.castShadow = o.receiveShadow = solid;
  return o;
}

/** What is taken out for each of the things that are talked about. Nothing for those nobody could hold. */
export function propsFor(what: Exhibit, keep: Keep, solid: boolean): Prop[] | null {
  const paper = (name: Written, grip: Grip = 'corner', other = false): Prop => {
    const s: Sheet = SHEETS[name];
    return { object: sheet(keep, s, solid), grip, wide: s.wide, high: s.high, other };
  };
  switch (what) {
    case 'hands':
      return [paper('envelope'), paper('docket', 'corner', true)];
    case 'plan':
    case 'tides':
      return [paper(what, 'both')];
    case 'unsent':
    case 'dublin':
    case 'rule':
    case 'blank':
    case 'nobox':
    case 'bundle':
    case 'row':
    case 'order':
    case 'will':
    case 'sworn':
      return [paper(what)];
    case 'lantern':
      return [{ object: lantern(keep, solid), grip: 'hung', wide: 0, high: 0 }];
    case 'whistle':
      return [{ object: whistle(keep, solid), grip: 'fist', wide: 0, high: 0 }];
    case 'raddle':
      return [{ object: new THREE.Group(), grip: 'bare', wide: 0, high: 0 }];
    default:
      return null;
  }
}
