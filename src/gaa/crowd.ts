/**
 * The home crowd: a few islanders along the wall, with bunting and a banner. Everybody is one skinned mesh on one long
 * skeleton, so they cost a single draw call between them; the cloth is a second.
 */
import { Boots, heel } from './boots';
import { Gate } from './gate';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { smooth as soft } from '../core/math';
import type { Borrowed, Collider, Ctx, World } from '../core/types';
import { KICK_ARMS, KICK_BODY, PUNT_ARMS, PUNT_BODY, SWING_BODY, stick, curve, type Key } from '../life/player/ball';
import { Figure, Hold } from '../life/player/figure';
import { RUN_UP } from './duel';
import { hurleyGeometry } from './hurley';
import { MEET } from './play';
import { folkMaterial } from '../life/player/folk';
import { KEEPER_BONES, makeFace } from '../life/player/model';
import { Rig, clamp, damp, lerp, smooth } from '../life/rig';
import { evenAxis, mirror, sculpt, smoothWeights, toGeometry, type Prim, type V3 } from '../life/sculpt';
import { settle, steady } from '../life/steady';
import { type Result, worth } from './score';

/** How the field stands, for them: nothing doing, about to be struck, or in the air. */
export type Hush = 'easy' | 'still' | 'watch';

interface Look {
  name: string;
  x: number;
  /** Metres in from the goal line; for those on the sideline. Left out: behind the goal. */
  up?: number;
  sit?: boolean;
  child?: boolean;
  tall: number;
  girth: number;
  skin: number;
  hair: number;
  long?: boolean;
  bald?: boolean;
  beard?: boolean;
  cap?: number;
  top: number;
  legs: number;
  scarf?: boolean;
  /** What the arms do between kicks. */
  arms: 'hang' | 'fold' | 'clasp' | 'pockets' | 'hip';
  /** Back against the wall, one boot up on it. */
  leans?: boolean;
  /** Left at home on a slow machine. */
  extra?: boolean;
}

const GREEN = 0x1d6a37;
const [BOOT, EYE, PUPIL] = [0x241a14, 0xf3ebde, 0x1d1613];
const CREAM = 0xf1ecdc;
/** Between the wall and the posts, then three on the sideline by the bench. */
const PEOPLE: Look[] = [
  {
    name: 'Máirtín',
    x: -6.6,
    sit: true,
    tall: 1.0,
    girth: 1.3,
    skin: 0xe0a483,
    hair: 0xb9b3aa,
    beard: true,
    cap: 0x5f5c48,
    top: 0x3f4a36,
    legs: 0x3a352e,
    arms: 'clasp',
  },
  {
    name: 'Bríd',
    x: -5.7,
    sit: true,
    tall: 0.95,
    girth: 1.12,
    skin: 0xecbb9d,
    hair: 0x9b948c,
    top: 0x7d3f52,
    legs: 0x3a4254,
    scarf: true,
    arms: 'clasp',
    extra: true,
  },
  { name: 'Colm', x: -3.3, tall: 1.05, girth: 1.05, skin: 0xd99c79, hair: 0x2b1c14, top: CREAM, legs: 0x2f3440, scarf: true, arms: 'fold' },
  {
    name: 'Sadhbh',
    x: -2.2,
    tall: 0.7,
    child: true,
    girth: 1,
    skin: 0xf0c0a2,
    hair: 0xb1561f,
    long: true,
    top: 0xd8a02c,
    legs: 0x39506b,
    arms: 'hang',
  },
  { name: 'Nóra', x: 0.9, tall: 0.97, girth: 1, skin: 0xe9b18f, hair: 0x4a2a18, long: true, top: 0x2f6f63, legs: 0x33303a, arms: 'hip' },
  {
    name: 'Oisín',
    x: 2.1,
    sit: true,
    child: true,
    tall: 0.75,
    girth: 1,
    skin: 0xe6ab86,
    hair: 0x35231a,
    top: GREEN,
    legs: 0x4a4038,
    scarf: true,
    arms: 'clasp',
  },
  {
    name: 'Donal',
    x: 5.4,
    tall: 1.03,
    girth: 1.22,
    skin: 0xe2a07c,
    hair: 0x7c3315,
    beard: true,
    top: 0x8c3f28,
    legs: 0x33392f,
    arms: 'fold',
    leans: true,
    extra: true,
  },
  {
    name: 'Gráinne',
    x: 6.5,
    tall: 0.96,
    girth: 1.05,
    skin: 0xc98f6c,
    hair: 0x1b1310,
    long: true,
    top: 0xb8bcae,
    legs: 0x3b3040,
    scarf: true,
    arms: 'pockets',
  },
  {
    name: 'Peadar',
    x: 0,
    up: 13.5,
    sit: true,
    tall: 1.02,
    girth: 1.15,
    skin: 0xdfa384,
    hair: 0xd6d1c8,
    bald: true,
    top: 0x54483a,
    legs: 0x2f2d2c,
    arms: 'clasp',
  },
  {
    name: 'Siobhán',
    x: 0,
    up: 14.6,
    tall: 0.98,
    girth: 1.02,
    skin: 0xefc0a4,
    hair: 0xc98a3c,
    long: true,
    top: 0x9a5a7c,
    legs: 0x2f3d55,
    scarf: true,
    arms: 'fold',
    extra: true,
  },
  {
    name: 'Tadhg',
    x: 0,
    up: 17.4,
    tall: 1.06,
    girth: 1.1,
    skin: 0xd6966f,
    hair: 0x2a1a12,
    beard: true,
    cap: 0x39424a,
    top: 0x36566e,
    legs: 0x3d372f,
    arms: 'pockets',
    leans: true,
  },
];
/** From the lines to the middle of the wall, and to somebody standing at it. */
const WALL = 6.6;
const STAND = 5.45;
const SEAT = 1.1;
/** From the middle of the wall to somebody with their back to it. */
const LEAN = 0.44;
const FAR = 150;

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const M1 = new THREE.Matrix4();
const across = new THREE.Vector3();
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();
const pick = (n: number, k: number) => Math.abs(Math.sin(n * 12.9898 + k * 78.233) * 43758.5453) % 1;

/* ---------------------------------------------------------------- how they are made */

/** One plain body for everybody, in clay, and which garment each corner belongs to. */
class Tailor {
  private rig = new Rig(KEEPER_BONES);
  private body: THREE.BufferGeometry;
  private part: Uint8Array;

  constructor(cell: number) {
    const prims: Prim[] = [];
    const parts: number[] = [];
    const add = (part: number, bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.04, extra: Partial<Prim> = {}) => {
      prims.push({ bone: this.rig.id(bone), a, b, ra, rb, k, ...extra });
      parts.push(part);
    };
    const pair = (part: number, bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) => {
      const p: Prim = { bone: this.rig.id(bone + 'L'), a, b, ra, rb, k, ...extra };
      prims.push(p, mirror(p, this.rig.id(bone + 'R')));
      parts.push(part, part);
    };
    const flat = { squash: [{ n: [0, 0, 1] as V3, s: 0.72 }], soft: 0.05 };
    add(0, 'hips', [0, 0.93, -0.005], [0, 1.0, -0.005], 0.158, 0.152, 0.04, flat);
    add(0, 'spine', [0, 1.05, -0.005], [0, 1.15, -0.005], 0.148, 0.155, 0.06, flat);
    add(0, 'chest', [0, 1.22, -0.01], [0, 1.31, -0.01], 0.166, 0.155, 0.06, flat);
    add(0, 'chest', [0.08, 1.36, -0.012], [-0.08, 1.36, -0.012], 0.074, 0.074, 0.06, { soft: 0.03 });
    add(1, 'neck', [0, 1.4, -0.005], [0, 1.52, 0.004], 0.055, 0.053, 0.01);
    pair(0, 'arm', [0.158, 1.352, -0.005], [0.287, 1.128, -0.018], 0.07, 0.056, 0.05, { soft: 0.02 });
    pair(0, 'elbow', [0.292, 1.119, -0.02], [0.376, 0.912, 0.009], 0.056, 0.047, 0.03, { soft: 0.015 });
    pair(2, 'thigh', [0.088, 0.87, 0], [0.097, 0.5, 0.012], 0.097, 0.074, 0.02, { soft: 0.025 });
    pair(2, 'knee', [0.098, 0.48, 0.013], [0.098, 0.2, -0.012], 0.073, 0.066, 0.03, { soft: 0.02 });
    pair(3, 'knee', [0.098, 0.17, -0.018], [0.098, 0.11, -0.022], 0.058, 0.056, 0.012);
    const s = sculpt(
      prims,
      { x: evenAxis(-0.48, 0.48, cell), y: evenAxis(-0.04, 1.6, cell), z: evenAxis(-0.22, 0.24, cell) },
      this.rig.parent,
    );
    smoothWeights(s, this.rig.bones.length, 2);
    this.body = toGeometry(s);
    // Garments follow the bones, which is near enough at this distance.
    const name = this.rig.names;
    this.part = Uint8Array.from(s.bone, (b, i) => {
      const n = name[b];
      const y = s.position[i * 3 + 1];
      if (n.startsWith('hand') || n === 'neck' || n === 'head') return 1;
      if (n.startsWith('ankle') || n.startsWith('toe') || (n.startsWith('knee') && y < 0.18)) return 3;
      if (n.startsWith('thigh') || n.startsWith('knee')) return 2;
      return y < 0.885 ? 2 : 0;
    });
  }

  /** Everything one person is made of, tied to their own nineteen bones. */
  make(look: Look, n: number, fine: boolean): THREE.BufferGeometry {
    const bones = this.rig.bones.length;
    const shift = n * bones;
    const out: THREE.BufferGeometry[] = [];
    const c = new THREE.Color();

    const body = this.body.clone();
    const dyes = [look.top, look.skin, look.legs, BOOT].map((h) => new THREE.Color(h));
    const p = body.attributes.position;
    const col = new Float32Array(p.count * 3);
    const knit = new Float32Array(p.count);
    const stuff = new Float32Array(p.count * 2);
    const idx = new Uint16Array(p.count * 4);
    const from = body.attributes.skinIndex;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const part = this.part[i];
      if (part === 0 && Math.abs(p.getX(i)) < 0.19) {
        const belly = (look.girth - 1) * Math.exp(-(((y - 1.07) / 0.17) ** 2));
        p.setXYZ(i, p.getX(i) * (1 + belly * 0.7), y, p.getZ(i) * (1 + belly * (p.getZ(i) > 0 ? 1.5 : 0.4)));
      }
      c.copy(dyes[part]).toArray(col, i * 3);
      if (part % 2) stuff[i * 2 + (part === 3 ? 1 : 0)] = 1;
      knit[i] = part === 0 && n % 3 !== 1 ? 1 : 0;
      for (let k = 0; k < 4; k++) idx[i * 4 + k] = from.getComponent(i, k) + shift;
    }
    body.setAttribute('color', new THREE.BufferAttribute(col, 3));
    body.setAttribute('aKnit', new THREE.BufferAttribute(knit, 1));
    body.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 2));
    body.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
    out.push(body);

    /** A hard piece that goes wherever one bone goes. */
    const piece = (
      g: THREE.BufferGeometry,
      bone: string,
      colour: number | ((x: number, y: number, z: number, out: THREE.Color) => void) | null,
    ) => {
      const o = g.index ? g.toNonIndexed() : g;
      const q = o.attributes.position;
      const id = this.rig.id(bone) + shift;
      const si = new Uint16Array(q.count * 4);
      const sw = new Float32Array(q.count * 4);
      const dye = colour === null ? null : new Float32Array(q.count * 3);
      for (let i = 0; i < q.count; i++) {
        si[i * 4] = id;
        sw[i * 4] = 1;
        if (!dye) continue;
        if (typeof colour === 'number') c.set(colour);
        else colour!(q.getX(i), q.getY(i), q.getZ(i), c);
        c.toArray(dye, i * 3);
      }
      if (dye) o.setAttribute('color', new THREE.BufferAttribute(dye, 3));
      o.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      o.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      o.setAttribute('aKnit', new THREE.BufferAttribute(new Float32Array(q.count), 1));
      // Skin, or something with a shine on it: leather and eyes. Everything else is cloth.
      const kind = new Float32Array(q.count * 2);
      if (colour === null || colour === look.skin) for (let i = 0; i < q.count; i++) kind[i * 2] = 1;
      else if (colour === BOOT || colour === EYE || colour === PUPIL) for (let i = 0; i < q.count; i++) kind[i * 2 + 1] = 1;
      o.setAttribute('aStuff', new THREE.BufferAttribute(kind, 2));
      for (const k of Object.keys(o.attributes))
        if (!['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'aKnit', 'aStuff'].includes(k)) o.deleteAttribute(k);
      out.push(o);
      if (o !== g) g.dispose();
    };
    /** The colour of each face from its middle, so that stripes stay sharp. */
    const striped = (g: THREE.BufferGeometry, bone: string, blueAt: (x: number, y: number, z: number) => boolean) => {
      piece(g, bone, CREAM);
      const o = out[out.length - 1];
      const [q, d] = [o.attributes.position, o.attributes.color];
      c.set(GREEN);
      const mid = (get: (i: number) => number, i: number) => (get(i) + get(i + 1) + get(i + 2)) / 3;
      for (let i = 0; i < q.count; i += 3) {
        if (
          !blueAt(
            mid((k) => q.getX(k), i),
            mid((k) => q.getY(k), i),
            mid((k) => q.getZ(k), i),
          )
        )
          continue;
        for (let k = 0; k < 3; k++) d.setXYZ(i + k, c.r, c.g, c.b);
      }
    };
    const lump = (bone: string, at: V3, size: V3, colour: number, nu = 8, nv = 6) =>
      piece(new THREE.SphereGeometry(1, nu, nv).scale(...size).translate(...at), bone, colour);

    // The same face as everybody else on the island, with eyes simple enough to read from the kicker's spot.
    const scrap: { dispose(): void }[] = [];
    const { face } = makeFace((t) => (scrap.push(t), t), 'low', { skin: look.skin, brow: look.hair, iris: 0x40607a });
    const shape = (face.children[0] as THREE.Mesh).geometry.clone();
    for (const s of scrap) s.dispose();
    // From here nobody can see an eyebrow move, and the other pieces have none.
    shape.morphAttributes = {};
    shape.morphTargetsRelative = false;
    piece(shape.translate(0, 1.575, 0.034), 'head', null);
    for (const s of [1, -1]) {
      lump('head', [0.0335 * s, 1.588, 0.1085], [0.0165, 0.0135, 0.006], EYE);
      lump('head', [0.0335 * s, 1.588, 0.1135], [0.0085, 0.0105, 0.004], PUPIL);
      piece(new THREE.BoxGeometry(0.033, 0.0075, 0.008).rotateZ(-0.12 * s).translate(0.034 * s, 1.6195, 0.1125), 'head', look.hair);
    }
    piece(new THREE.BoxGeometry(0.044, 0.0055, 0.006).translate(0, 1.5335, 0.1155), 'head', 0x8a3f30);

    // Hands, apart from the body, which is too coarse to hold on to them.
    for (const s of [1, -1]) {
      const side = s > 0 ? 'handL' : 'handR';
      const palm = new THREE.SphereGeometry(1, 8, 6).scale(0.027, 0.07, 0.04).rotateZ(0.17 * s);
      piece(palm.translate(0.393 * s, 0.845, 0.022), side, look.skin);
      const thumb = new THREE.SphereGeometry(1, 6, 5).scale(0.014, 0.036, 0.015).rotateX(-0.5);
      piece(thumb.translate(0.38 * s, 0.862, 0.06), side, look.skin);
    }

    // Shoulders that keep their size when the arms go up, where the skin alone would pinch.
    for (const s of [1, -1]) {
      const cap = new THREE.SphereGeometry(1, 9, 7).scale(0.06, 0.118, 0.06).rotateZ(0.52 * s);
      piece(cap.translate(0.193 * s, 1.292, -0.009), s > 0 ? 'armL' : 'armR', look.top);
    }

    // Boots, flat underneath.
    for (const s of [1, -1]) {
      const boot = new THREE.SphereGeometry(1, 10, 8);
      const b = boot.attributes.position;
      for (let i = 0; i < b.count; i++) {
        const [x, y, z] = [b.getX(i), b.getY(i), b.getZ(i)];
        // Higher at the ankle than over the toes.
        b.setXYZ(i, 0.1 * s + x * 0.053, Math.max(0.006, 0.05 + y * (0.058 - 0.022 * z)), 0.035 + z * 0.125);
      }
      boot.computeVertexNormals();
      piece(boot, s > 0 ? 'ankleL' : 'ankleR', BOOT);
    }

    // Hair: a cap of it drawn back from the face, down to the shoulders if it is long.
    const hair = new THREE.SphereGeometry(1, fine ? 18 : 12, fine ? 13 : 9);
    const h = hair.attributes.position;
    for (let i = 0; i < h.count; i++) {
      let [x, y, z] = [h.getX(i), h.getY(i), h.getZ(i)];
      const front = smooth(0.1, 0.55, z);
      const lock = 1 + 0.05 * Math.sin(Math.atan2(x, z) * 9);
      // Tucked inside the head wherever the face or a bald crown shows.
      const show = look.bald ? (y > 0.35 ? 0.72 : 1) : 1;
      const tuck = (y < 0.42 ? 1 - 0.45 * front : 1) * show;
      x *= 0.111 * tuck * lock;
      z = z * 0.121 * tuck * lock;
      if (look.long && y < 0 && front < 0.4) {
        z -= 0.03 * -y;
        y *= 2.1;
        x *= 1 + 0.12 * Math.sin(-y);
      } else if (y < 0) y *= 0.62;
      h.setXYZ(i, x, 1.612 + y * 0.118, z - 0.006);
    }
    hair.computeVertexNormals();
    const base = new THREE.Color(look.hair);
    piece(hair, 'head', (x, y, z, o) =>
      o.copy(base).multiplyScalar(0.82 + 0.3 * smooth(1.45, 1.72, y) + 0.08 * Math.sin(Math.atan2(x, z) * 17)),
    );
    if (look.beard) lump('head', [0, 1.515, 0.066], [0.066, 0.052, 0.054], look.hair, 10, 8);
    if (look.cap !== undefined) {
      piece(
        new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2)
          .scale(0.127, 0.075, 0.147)
          .rotateX(0.12)
          .translate(0, 1.65, 0.004),
        'head',
        look.cap,
      );
      lump('head', [0, 1.648, 0.128], [0.088, 0.01, 0.062], look.cap, 10, 5);
    }
    if (look.scarf) {
      const ring = new THREE.TorusGeometry(0.082, 0.034, 6, 20)
        .rotateX(Math.PI / 2 - 0.16)
        .scale(1, 1.15, 0.95)
        .translate(0, 1.435, 0.005);
      striped(ring, 'neck', (x, _y, z) => Math.floor((Math.atan2(x, z) / Math.PI) * 5 + 20) % 2 === 1);
      for (const [x, long, tilt] of [
        [0.05, 0.36, 0.06],
        [-0.035, 0.27, -0.08],
      ] as const) {
        const tail = new THREE.BoxGeometry(0.075, long, 0.022, 1, 8, 1)
          .rotateZ(tilt)
          .translate(x, 1.42 - long / 2, 0.128 + (look.girth - 1) * 0.12);
        const row = long / 8;
        striped(tail, 'chest', (_x, y) => Math.floor((1.42 - y) / row / 2) % 2 === 1);
      }
    }
    // The body's corners are shared, and the rest are counted off as they come, since stripes are dyed a triangle at a time.
    for (const g of out) if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
    const all = mergeGeometries(out)!;
    for (const g of out) g.dispose();
    return all;
  }

  dispose(): void {
    this.body.dispose();
  }
}

/* ---------------------------------------------------------------- what they do */

/** One of them out on the field, taking a penalty. */
export interface Taker {
  /** Seconds from boot on ball: negative before it. */
  t: number;
  /** Where the ball is, in the field's frame. */
  spot: THREE.Vector3;
  /** Which way the eyes go beforehand and the hips at the end, -1..1 to the left as the field has it. */
  glance: number;
  hips: number;
  /** A sliotar, to be lifted and struck with the hurley. */
  ash: boolean;
  /** Seconds since it was settled, and if they are pleased with it. Null until then. */
  after: number | null;
  glad: boolean;
}

/** One of them playing in a game: where, which way, and what the body is at. The game writes it. */
export interface Runner {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  /** Has a hurley. */
  ash: boolean;
  move: 'run' | 'punt' | 'swing' | 'pass' | 'catch' | 'pick' | 'tackle' | 'block' | 'cheer' | 'rue' | 'dive';
  /** Seconds since the move began, or from boot on ball for a kick: negative before it. */
  t: number;
  /** Has the ball in the hands. */
  carrying: boolean;
  /** 0..1 through a toe-tap, or -1. */
  solo: number;
  /** Which way to look, in the field's frame. */
  eyes: THREE.Vector3;
  /** Diving: how flat out, -1..1, and negative to their own left. */
  lean?: number;
  /** Sitting: 0..1 how far down, and the height of what is sat on. */
  sat?: number;
  seat?: number;
  /** Boots that stay where they come down: for those seen close to, on their way somewhere. */
  sure?: boolean;
}

/** Anybody who can be made to run about, whoever's bones they are. `root` says where they should stand. */
export interface Playing {
  readonly root: THREE.Group;
  play(dt: number, time: number, r: Runner): void;
  /** After `play`: puts a hand (1 the left, -1 the right) somewhere of the caller's choosing. */
  hand(S: 1 | -1, h: Hold): void;
  /** The same for a foot: where its ankle goes, how far the toes are tipped up, and how far they are turned out. */
  foot(S: 1 | -1, ankle: THREE.Vector3, tip: number, out: number): void;
}
export const dancer = (rig: Rig, tall: number, n: number): Playing =>
  new Fan({ ...PEOPLE[0], tall, girth: 1, child: false }, n, false, rig);

/** The run, metres, and where each boot lands on the way in, counted back from the last step. */
const RUN = 3.9;
const PACE = 1.02;
/** Seconds before a hurling penalty is struck that the taker bends for it. */
const PICK = 0.92;
//                     time   ankle: across up fwd   toes
const TAKER_LEG: Key[] = [
  [-0.24, -0.1, 0.24, -0.5, 0.9],
  [-0.1, -0.15, 0.6, -0.52, 1.2],
  [0, -0.1, 0.12, 0.42, 0.55],
  [0.07, -0.07, 0.42, 0.68, 0.2],
  [0.17, -0.03, 0.86, 0.68, -0.4],
  [0.36, -0.06, 0.42, 0.42, -0.1],
  [0.6, -0.12, 0.095, 0.04, 0],
];
const kicking = new Float32Array(8);

class Fan {
  readonly rig: Rig;
  readonly root = new THREE.Group();
  private figure: Figure;
  private L = new Hold();
  private R = new Hold();
  private up = 0;
  private woe = 0;
  private clap = 0;
  private hush = 0;
  private hop = 0;
  private lookX = 0;
  private lookY = 0;
  /** Which leg the weight is on, -1 to 1, and how long until it changes. */
  private weight = 0;
  private onto = 1;
  private shift = 0;

  constructor(
    readonly look: Look,
    private n: number,
    readonly sit: boolean,
    /** Somebody else's bones, for one who is only visiting: `root` then says where they should be, and holds nothing. */
    guest?: Rig,
  ) {
    this.rig = guest ?? new Rig(KEEPER_BONES);
    this.figure = new Figure(this.rig);
    this.root.scale.setScalar(look.tall);
    if (guest) return;
    if (look.child) this.rig.get('head').scale.setScalar(1.22);
    this.root.add(this.rig.bones[0]);
  }

  /** `since` is seconds since the ball was settled; `ball` is in the field's frame, as they are. */
  update(dt: number, time: number, hush: Hush, outcome: Result | null, since: number, ball: THREE.Vector3): void {
    const { rig, root, look, n, sit, L, R } = this;
    const own = pick(n, 1);
    const t = time * (0.92 + 0.16 * own) + n * 7.3;
    // Nobody reacts at quite the same moment, or for quite as long.
    const began = since > 0.06 + 0.32 * pick(n, 2);
    const over = since > (outcome === 'goal' ? 3.1 : 1.7) + 0.7 * pick(n, 3);
    const now = began && !over ? outcome : null;
    const glad = now !== null && worth(now) > 0;
    this.up = damp(this.up, glad ? 1 : 0, glad ? 11 : 3.5, dt);
    this.woe = damp(this.woe, now === 'wide' || now === 'short' || now === 'post' ? 1 : 0, now ? 8 : 3, dt);
    this.clap = damp(this.clap, now === 'saved' ? 1 : 0, now ? 8 : 3, dt);
    this.hop = damp(this.hop, now === 'goal' ? 1 : now === 'two' ? 0.55 : 0, 7, dt);
    this.hush = damp(this.hush, hush === 'still' ? 1 : 0, 5, dt);
    const { up, woe, clap } = this;
    const calm = (1 - up) * (1 - this.hush);

    // Where to look: at the ball, but for a glance at a neighbour now and then while nothing is happening.
    const turn = Math.floor(t / 3.1);
    const idle = hush === 'easy' && !now && pick(turn, n) > 0.62;
    let ly = 0;
    let lx = 0;
    if (idle) ly = pick(turn, n + 9) > 0.5 ? 0.75 : -0.75;
    else {
      v.copy(ball).sub(root.position);
      const a = Math.atan2(v.x, v.z) - root.rotation.y;
      ly = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.25, 1.25);
      lx = clamp(-Math.atan2(v.y - 1.55 * look.tall, Math.hypot(v.x, v.z)), -0.75, 0.5);
    }
    const quick = hush === 'watch' ? 9 : 4.5;
    this.lookY = damp(this.lookY, ly, quick, dt);
    this.lookX = damp(this.lookX, lx, quick, dt);

    // On one leg, and after a while on the other.
    if ((this.shift -= dt) < 0) {
      this.onto = -this.onto;
      this.shift = 5 + 8 * pick(turn, n + 4);
    }
    this.weight = damp(this.weight, this.onto * (look.child ? 0.5 : 1), 2.4, dt);
    const leans = !!look.leans && !sit;
    // Off the wall and up on both feet when there is something to see.
    const back = leans ? (1 - up) * (1 - woe) * (1 - 0.35 * this.hush) : 0;
    const sway = (Math.sin(t * 0.55) * 0.3 + this.weight * 1.25) * calm * (leans ? 0.4 : 1);
    const breath = Math.sin(t * 1.6) * 0.012;
    const beat = Math.sin(t * 10.5);
    const jump = this.hop * (look.child ? 0.27 : 0.15) * (look.girth > 1.2 ? 0.5 : 1) * Math.max(0, beat);
    const bounce = up * 0.02 * beat;
    // Each has a way of taking it, good news and bad.
    const glee = Math.floor(pick(n, 6) * 3);
    const rue = Math.floor(pick(n, 7) * 3);
    const lean = 0.05 + 0.13 * this.hush + woe * (rue === 2 ? 0.3 : 0.14) - up * 0.1 - back * 0.24;
    if (sit) v.set(0, SEAT / look.tall + bounce, -0.03);
    else v.set(sway * 0.042, 0.915 - this.hush * 0.012 - Math.abs(sway) * 0.01 - back * 0.035 + jump + bounce, -0.1 * back);
    this.figure.trunk(
      v,
      e1.set(lean * (sit ? 0.5 : 0.35), this.lookY * 0.12 + sway * 0.05, sway * 0.05),
      e2.set(lean * 0.5 + breath, this.lookY * 0.12, -sway * 0.05),
      e3.set(lean * 0.4 + breath - up * 0.06, this.lookY * 0.14 - sway * 0.04, -sway * 0.035 + up * 0.05 * Math.sin(t * 5.2)),
    );
    const nod = this.lookX - lean * 0.9 + woe * 0.3 + clap * 0.05 * beat;
    rig.get('neck').quaternion.setFromEuler(e1.set(nod * 0.4, this.lookY * 0.26, 0));
    rig.get('head').quaternion.setFromEuler(e1.set(nod * 0.6, this.lookY * 0.36, 0.06 * Math.sin(t * 0.4 + n) * calm));

    for (const S of [1, -1] as const) {
      if (sit) {
        // Heels knocking on the wall.
        const swing = 0.07 * Math.sin(t * (look.child ? 2.6 : 0.8) + S) * (look.child ? 1 : 0.35) * (1 - this.hush) + up * 0.05 * beat * S;
        v.set(0.11 * S, SEAT / look.tall - 0.42, 0.37 + swing);
        this.figure.foot(S, v, w.set(0.12 * S, 0.5, 1), e1.set(0.25, 0.15 * S, 0));
      } else {
        // The leg that is resting goes a little forward, with the knee gone soft.
        const slack = clamp(-this.weight * S) * calm * (leans ? 0 : 1);
        v.set((0.115 + 0.03 * own + 0.02 * slack) * S, 0.095 + jump * 0.96 + this.hop * 0.02, -0.025 + 0.05 * S * (own - 0.5) + 0.07 * slack);
        let toes = jump * 2;
        if (leans) {
          v.z += 0.13 * back;
          if (S === (n % 2 ? 1 : -1)) {
            // The sole flat against the stones behind.
            v.y += 0.27 * back;
            v.z -= 0.36 * back;
            toes += 1.2 * back;
          }
        }
        this.figure.foot(S, v, w.set((0.2 + 0.25 * slack) * S, 0, 1), e1.set(toes, (0.2 + 0.15 * slack) * S, 0));
      }
      const H = S > 0 ? L : R;
      if (sit) {
        if (n % 2 || look.child) {
          // Hands on the coping either side.
          H.at.set(0.27 * S, SEAT / look.tall - 0.02, 0.02);
          H.fingers.set(0.35 * S, -0.35, 0.85);
          H.palm.set(0, -1, 0);
          H.pole.set(0.7, 0.1, -0.9);
        } else {
          H.at.set(0.11 * S, SEAT / look.tall + 0.012, 0.27);
          H.fingers.set(-0.5 * S, -0.2, 0.9);
          H.palm.set(0, -1, 0);
          H.pole.set(0.9, -0.6, -0.5);
        }
      } else if (look.arms === 'fold') {
        H.at.set(-0.095 * S, S > 0 ? 1.17 : 1.125, S > 0 ? 0.235 : 0.2);
        H.at.z += (look.girth - 1) * 0.16;
        H.fingers.set(-0.95 * S, 0.12, -0.05);
        H.palm.set(0, 0, -1);
        H.pole.set(0.8, -0.9, 0.1);
      } else if (look.arms === 'pockets' || (look.arms === 'hip' && S < 0)) {
        // Down in the pockets as far as the wrist, elbows out behind.
        H.at.set((0.158 + (look.girth - 1) * 0.1) * S, 0.965, 0.085);
        H.fingers.set(-0.35 * S, -0.9, 0.3);
        H.palm.set(-0.5 * S, 0, -1);
        H.pole.set(0.75, 0, -0.9);
      } else if (look.arms === 'hip') {
        H.at.set(0.185 * S, 1.0, 0.05);
        H.fingers.set(-0.45 * S, -0.55, 0.65);
        H.palm.set(-S, 0, 0);
        H.pole.set(1, 0.05, -0.35);
      } else if (look.arms === 'clasp') {
        H.at.set(0.085 * S, 0.96 + 0.012 * S, 0.275 + 0.012 * S + (look.girth - 1) * 0.16);
        H.fingers.set(-0.9 * S, -0.3, 0.12);
        H.palm.set(-0.4 * S, 0, -1);
        H.pole.set(0.9, -0.5, -0.4);
      } else {
        H.at.set(0.3 * S, 0.85, 0.05 + 0.02 * sway * S);
        H.fingers.set(0.05 * S, -1, 0.15);
        H.palm.set(-S, 0, 0);
        H.pole.set(0.5, -0.4, -0.8);
      }
      // The shoulders have gone back, and the hands with them.
      if (leans) H.at.z -= 0.13 * back;
      if (up > 0.002) {
        const pump = 0.06 * Math.sin(t * 10.5 + S * own * 2);
        const first = S === (n % 2 ? 1 : -1);
        if (glee === 0 || look.child || this.hop > 0.8)
          this.go(H, up, (0.3 + 0.06 * own) * S, 1.76 + pump + jump, 0.07, 0.1 * S, 1, 0.05, 0, 0.1, 1, 0.9, 0.1, -0.2);
        else if (glee === 1) {
          // A fist shaken at the sky, and the other arm left to itself.
          if (first) this.go(H, up, 0.27 * S, 1.6 + pump * 2.2 + jump, 0.24, -0.1 * S, 1, 0.1, -S, 0, 0, 0.9, -0.4, -0.1);
        } else {
          const open = 0.02 + 0.095 * (0.5 + 0.5 * Math.sin(t * 17));
          this.go(H, up, open * S, 1.42 + jump, 0.33 + (look.girth - 1) * 0.12, 0.05 * S, 0.85, 0.5, -S, 0, 0, 0.9, -0.6, -0.2);
        }
      }
      if (woe > 0.002) {
        if (rue === 0) this.go(H, woe, 0.095 * S, 1.71, 0.035, -0.9 * S, 0.25, -0.25, -0.25 * S, -1, 0, 1, 0.05, 0.25);
        // How did he miss that?
        else if (rue === 1) this.go(H, woe, 0.42 * S, 1.17, 0.27, 0.5 * S, 0.1, 0.85, 0, 1, 0.2, 0.7, -0.7, -0.4);
        else this.go(H, woe, 0.2 * S, 1.0, 0.03, -0.45 * S, -0.55, 0.65, -S, 0, 0, 1, 0.05, -0.35);
      }
      if (clap > 0.002) {
        const open = 0.02 + 0.085 * (0.5 + 0.5 * Math.sin(t * 17));
        this.go(H, clap, open * S, 1.2, 0.31 + (look.girth - 1) * 0.12, 0.05 * S, 0.75, 0.65, -S, 0, 0, 0.9, -0.7, -0.2);
      }
      this.figure.hand(S, H);
    }
  }

  private stride = { x: 0, y: 0, z: 0, tip: 0 };
  /** Where a boot is while running: `u` counts strides from when it came down, each `span` metres. */
  private boot(u: number, span: number): void {
    const { stride } = this;
    const k = u - Math.floor(u);
    // Down for four tenths of it, then through the air to the next.
    const ahead = 0.2 * span;
    if (k < 0.4) {
      stride.z = ahead - k * span;
      stride.y = 0;
      stride.tip = 0.9 * soft((k - 0.22) / 0.18);
    } else {
      const f = (k - 0.4) / 0.6;
      stride.z = lerp(-ahead, ahead, soft(f));
      stride.y = 0.34 * Math.sin(Math.PI * Math.pow(f, 0.8));
      stride.tip = lerp(0.9, -0.2, f);
    }
  }

  private gait = 0;
  private moving = 0;
  private sunk = 0;
  private boots: Boots | null = null;
  /** Where the hurley is, in the body's frame: grip, along, face. */
  readonly ash = new Float32Array(9);
  /** Running about in a game. */
  hand(S: 1 | -1, h: Hold): void {
    this.figure.hand(S, h);
  }
  foot(S: 1 | -1, ankle: THREE.Vector3, tip: number, out: number): void {
    this.figure.foot(S, ankle, w.set(0.15 * S + Math.sin(out) * 0.4 * S, 0.1, 1), e1.set(tip, out * S, 0, 'YXZ'));
    e1.order = 'XYZ';
  }

  play(dt: number, time: number, r: Runner): void {
    const { rig, root, look, L, R, stride } = this;
    const t = r.t;
    const dive = r.move === 'dive' ? soft(t / 0.24) * (1 - soft((t - 0.85) / 0.4)) : 0;
    // Off the ground at first, and then along it.
    root.position.set(r.x, dive ? 0.12 * dive + 0.45 * Math.sin(Math.PI * clamp(t / 0.5)) : 0, r.z);
    root.rotation.set(0, r.yaw, (r.lean ?? 0) * 1.42 * dive);
    const v0 = r.speed;
    const span = lerp(1.1, 2.5, clamp(v0 / 6.5)) * look.tall;
    this.gait = (this.gait + (v0 * dt) / span) % 1;
    this.moving = damp(this.moving, clamp(v0 / 1.4), 10, dt);
    const m = this.moving;
    const boots = r.sure ? (this.boots ??= new Boots()) : null;
    if (boots) {
      boots.step(dt, r.x, r.z, r.yaw, look.tall);
      this.gait = boots.gait;
    }
    const run = soft((v0 - 1.2) / 2.5) * m;
    const jog = Math.sin(this.gait * Math.PI * 2);
    const kick = r.move === 'punt' ? soft((t + 0.42) / 0.12) * (1 - soft((t - 0.45) / 0.2)) : 0;
    const swing = r.move === 'swing' ? soft((t + 0.5) / 0.15) * (1 - soft((t - 0.6) / 0.25)) : 0;
    const joy = r.move === 'cheer' ? soft(t / 0.3) : 0;
    const woe = r.move === 'rue' ? soft((t - 0.1) / 0.4) : 0;
    const bump = (a: number, b: number, c: number) => soft(t / a) * (1 - soft((t - b) / c));
    const reach = r.move === 'tackle' ? bump(0.12, 0.25, 0.25) : 0;
    const block = r.move === 'block' ? bump(0.12, 0.4, 0.25) : dive;
    const stoop = r.move === 'pick' ? bump(0.14, 0.18, 0.22) : 0;
    const fist = r.move === 'pass' ? soft((t + 0.2) / 0.1) * (1 - soft((t - 0.16) / 0.2)) : 0;
    const snatch = r.move === 'catch' ? bump(0.05, 0.12, 0.25) : 0;
    const solo = r.solo >= 0 && kick < 0.1 ? Math.sin(Math.PI * clamp(r.solo)) : 0;
    const beat = Math.sin(t * 10);
    const breath = Math.sin(time * 1.8 + this.n) * 0.012;

    kicking.fill(0);
    const whole = Math.max(kick, swing);
    if (kick > 0) curve(PUNT_BODY, clamp(t, -0.42, 0.66), kicking, 0);
    if (swing > 0) curve(SWING_BODY, clamp(t, -0.5, 0.85), kicking, 0);
    const [hx, hy, hz, pitch, roll, turned, twist] = kicking;
    const jump = joy * 0.12 * Math.max(0, beat) + (block - dive) * 0.14;
    v.set(
      hx * whole,
      0.9 + hy * whole + 0.032 * run * Math.abs(jog) - 0.03 * run + jump - stoop * 0.24 - reach * 0.05,
      hz * whole - stoop * 0.08,
    );
    const sat = r.sat ?? 0;
    const seat = (r.seat ?? 0.9) / look.tall;
    if (boots && !sat) {
      // Quickly down when a leg needs it, and no quicker up than a body goes.
      const want = Math.min(0, boots.hips - v.y);
      this.sunk = damp(this.sunk, Math.max(-0.16, want), want < this.sunk ? 40 : 12, dt);
      v.y += this.sunk;
    }
    if (sat > 0) v.set(v.x, lerp(v.y, seat + 0.1, sat), v.z - 0.03 * sat);
    const lean = 0.05 + 0.17 * run + woe * 0.2 - joy * 0.08 + stoop * 1.0 + reach * 0.3 - block * 0.08;
    this.figure.trunk(
      v,
      e1.set(lean * 0.6 + pitch * whole, turned * whole + run * 0.14 * jog, roll * whole),
      e2.set(lean * 0.3 + breath, twist * whole * 0.6 - run * 0.14 * jog, -roll * whole * 0.7),
      e3.set(lean * 0.2, twist * whole * 0.6 - run * 0.16 * jog + fist * 0.3 * soft((t + 0.02) / 0.08), 0),
    );
    v.copy(r.eyes).sub(root.position);
    const a = Math.atan2(v.x, v.z) - r.yaw;
    const down = Math.max(kick * 0.35 * (1 - soft((t - 0.05) / 0.2)), solo * 0.4, woe * 0.4);
    this.lookY = damp(this.lookY, clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.2, 1.2) * (1 - kick) * (1 - solo), 8, dt);
    this.lookX = damp(this.lookX, down + clamp(-Math.atan2(v.y - 1.55, Math.hypot(v.x, v.z)), -0.6, 0.4) * (1 - kick), 9, dt);
    rig.get('neck').quaternion.setFromEuler(e1.set(this.lookX * 0.4 - lean * 0.4, this.lookY * 0.5, 0));
    rig.get('head').quaternion.setFromEuler(e1.set(this.lookX * 0.6 - lean * 0.4, this.lookY * 0.6, 0));

    const both = r.ash ? stick(r.move === 'run' || r.move === 'catch' ? (r.carrying ? 'carry' : 'free') : r.move, t, 0, this.ash, 0) : 0;
    for (const S of [1, -1] as const) {
      this.boot(this.gait + (S > 0 ? 0 : 0.5), span / look.tall);
      const low = lerp(0.4, 1, run);
      let x = lerp(0.12, 0.08, run) * S;
      let y = 0.095 + stride.y * m * low;
      let z = lerp(S > 0 ? 0.06 : -0.08, stride.z, m) + reach * 0.3 * (S > 0 ? 1 : -0.6);
      let tip = stride.tip * m * low;
      if (S < 0 && kick > 0) {
        // The same leg as a kick off the ground, met a little higher.
        curve(TAKER_LEG, clamp(t, -0.24, 0.6), kicking, 0);
        const go = kick * soft((t + 0.3) / 0.08);
        x = lerp(x, kicking[0], go);
        y = lerp(y, kicking[1] + 0.3 * soft((t + 0.1) / 0.1) * (1 - soft((t - 0.02) / 0.1)), go);
        z = lerp(z, kicking[2] + 0.1, go);
        tip = lerp(tip, kicking[3], go);
      } else if (S < 0 && solo > 0 && !r.ash) {
        y = lerp(y, 0.46, solo);
        z = lerp(z, 0.5, solo);
        tip = lerp(tip, 0, solo);
      } else if (kick > 0) {
        const plant = kick * soft((t + 0.2) / 0.1);
        x = lerp(x, 0.105, plant);
        y = lerp(y, 0.095 + 0.07 * soft(t / 0.15), plant);
        z = lerp(z, 0.12, plant);
        tip = lerp(tip, 0.5 * soft(t / 0.2), plant);
      }
      if (sat > 0) {
        // Knees over the edge, and one heel against the stones.
        x = lerp(x, 0.13 * S, sat);
        y = lerp(y, Math.max(0.095, seat - 0.34), sat);
        z = lerp(z, S > 0 ? 0.42 : 0.34, sat);
        tip = lerp(tip, 0, sat);
      }
      if (boots && !sat) {
        const b = S > 0 ? boots.left : boots.right;
        heel(b, v);
        this.figure.foot(S, v, w.set(0.12 * S + Math.sin(b.turn) * 0.5, 0.1, 1), e1.set(b.tip, b.turn, 0, 'YXZ'));
        e1.order = 'XYZ';
      } else this.figure.foot(S, v.set(x, y + jump, z), w.set(0.12 * S, 0.1, 1), e1.set(tip, 0.12 * S, 0));

      const H = S > 0 ? L : R;
      H.at.set(0.29 * S, 0.88, 0.07);
      // Walking, each arm goes with the other leg.
      if (boots) H.at.z -= 0.13 * m * S * Math.cos(this.gait * Math.PI * 2);
      H.fingers.set(0.05 * S, -1, 0.2);
      H.palm.set(-S, 0, 0);
      H.pole.set(0.6, -0.5, -0.8);
      const q = jog * -S;
      this.go(H, run, 0.23 * S, 1.03 + 0.12 * q, 0.12 + 0.26 * q, -0.2 * S, 0.3, 1, -S, 0, 0, 0.6, -0.5, -0.8);
      const hold = r.ash ? 0 : r.carrying ? 1 - kick : fist * (1 - soft((t - 0.02) / 0.1));
      if (hold > 0.002)
        this.go(H, hold, (0.12 + 0.05 * solo) * S, 1.12 - 0.1 * solo, 0.31 + 0.06 * solo, -0.2 * S, 0.1, 1, -S, 0.2, 0, 0.8, -0.8, -0.3);
      if (S < 0 && fist > 0.002 && !r.ash) {
        // Drawn back and through the ball with the fist.
        const hit = soft((t + 0.08) / 0.1);
        this.go(H, fist, lerp(-0.3, -0.02, hit), lerp(0.95, 1.2, hit), lerp(-0.12, 0.52, hit), 0.1, 0.1, 1, 0, 0.2, 0, 0.8, -0.8, -0.5);
      }
      if (kick > 0) {
        curve(PUNT_ARMS, clamp(t, -0.42, 0.68), kicking, 0);
        const o = S > 0 ? 0 : 4;
        this.go(H, kick * clamp(kicking[o + 3]), kicking[o], kicking[o + 1], kicking[o + 2], 0.5 * S, -0.2, 0.6, 0, -1, 0, 0.6, -0.7, -0.5);
      }
      if (reach > 0.002) this.go(H, reach, 0.13 * S, 1.06, 0.62, 0, 0.1, 1, -S, 0, 0, 0.8, -0.6, -0.3);
      if (block > 0.002) this.go(H, block, 0.12 * S, 1.92, 0.24, 0, 1, 0.2, 0, 0, 1, 0.9, 0.2, 0);
      if (stoop > 0.002) this.go(H, stoop, 0.12 * S, 0.3, 0.5, 0, -0.8, 0.6, -S, 0, 0, 0.8, 0, -0.4);
      if (snatch > 0.002) this.go(H, snatch, 0.13 * S, 1.4, 0.42, 0, 0.7, 0.7, -S, 0, 0, 0.8, -0.6, -0.3);
      if (joy > 0.002) this.go(H, joy, 0.32 * S, 1.78 + 0.06 * beat, 0.08, 0.1 * S, 1, 0.05, 0, 0.1, 1, 0.9, 0.1, -0.2);
      if (woe > 0.002) this.go(H, woe, 0.095 * S, 1.71, 0.035, -0.9 * S, 0.25, -0.25, -0.25 * S, -1, 0, 1, 0.05, 0.25);
      if (r.ash) {
        const [gx, gy, gz, ax, ay, az] = this.ash;
        const l = Math.hypot(ax, ay, az) || 1;
        const down = S < 0 ? 0.05 : 0.17;
        const on = (S < 0 ? 1 : both) * (1 - joy) * (1 - woe);
        this.go(
          H,
          on,
          gx + (ax / l) * down,
          gy + (ay / l) * down,
          gz + (az / l) * down,
          0.4,
          0.5 - Math.abs(ay / l) * 0.5,
          0.6,
          -S,
          0,
          0,
          0.7,
          -0.6,
          -0.4,
        );
        // The left hand throws it up to be struck, and slaps it away for a pass.
        const toss = S > 0 ? Math.max(swing * (1 - both), fist) : 0;
        if (toss > 0.002)
          this.go(H, toss, 0.15, 1.08 + 0.2 * soft((t + (fist ? 0.08 : 0.5)) / 0.12), 0.46, 0, 0.1, 1, 0, 1, 0, 0.8, -0.7, -0.3);
      }
      this.figure.hand(S, H);
    }
  }

  /** What the body is at while taking a hurling penalty. */
  readonly runner: Runner = {
    x: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    ash: true,
    move: 'run',
    t: 0,
    carrying: false,
    solo: -1,
    eyes: new THREE.Vector3(),
  };
  /** Walks in, bends, lifts and strikes. The way the shoulders come round is the way it is going. */
  private lift(dt: number, time: number, k: Taker): void {
    const { runner, look } = this;
    const { t } = k;
    const near = soft((t + RUN_UP) / (RUN_UP - PICK));
    const yaw = -1.25 * soft((t + RUN_UP) / 0.45) + 0.42 * k.hips * soft((t + 0.75) / 0.35);
    const [mx, , mz] = MEET.swing;
    const [px, pz] = [mx * look.tall, mz * look.tall];
    const from = 2 * (1 - near);
    const [x, z] = [runner.x, runner.z];
    runner.x = k.spot.x - px * Math.cos(yaw) - pz * Math.sin(yaw) + 0.25 * from;
    runner.z = k.spot.z + px * Math.sin(yaw) - pz * Math.cos(yaw) - from;
    runner.yaw = yaw * (1 - 0.7 * soft((t - 0.5) / 0.6));
    const jumped = t < -RUN_UP;
    runner.speed = jumped || dt <= 0 || t > -0.4 ? 0 : Math.hypot(runner.x - x, runner.z - z) / dt;
    if (k.after !== null && t > 0.9) {
      runner.move = k.glad ? 'cheer' : 'rue';
      runner.t = k.after;
    } else if (t > -0.5) {
      runner.move = 'swing';
      runner.t = t;
    } else if (t > -PICK) {
      runner.move = 'pick';
      runner.t = t + PICK;
    } else runner.move = 'run';
    // Up at the corner while waiting, down at the ball, then after it.
    if (jumped) runner.eyes.set(k.glance * 3, 1, k.spot.z + 20.5);
    else runner.eyes.copy(k.spot);
    this.play(dt, time, runner);
  }

  /** Stands over it, runs in and kicks. The same kick as the keeper's own. */
  take(dt: number, time: number, k: Taker): void {
    if (k.ash) {
      this.lift(dt, time, k);
      return;
    }
    const { rig, root, look, L, R } = this;
    const { t } = k;
    const u = clamp((t + RUN_UP) / (RUN_UP - 0.1));
    const s = u * u * (1.75 - 0.75 * u);
    const left = RUN * (1 - s);
    // In from the side away from where it is going, more or less, then round on the last step.
    const from = -0.32 * k.hips;
    const turn = lerp(from, 0.42 * k.hips, soft((t + 0.42) / 0.36));
    const yaw = turn * (1 - 0.6 * soft((t - 0.3) / 0.5));
    root.rotation.y = yaw;
    const [mx, , mz] = MEET.kick;
    const [px, pz] = [mx * look.tall, mz * look.tall];
    const on = 0.34 * soft((t + 0.05) / 0.45);
    root.position.x = k.spot.x - px * Math.cos(yaw) - pz * Math.sin(yaw) - Math.sin(from) * left + Math.sin(yaw) * on;
    root.position.z = k.spot.z + px * Math.sin(yaw) - pz * Math.cos(yaw) - Math.cos(from) * left + Math.cos(yaw) * on;
    root.position.y = 0;

    const run = soft((u - 0.02) / 0.12) * (1 - soft((t + 0.12) / 0.1));
    const still = 1 - soft((t + RUN_UP + 0.1) / 0.2);
    const swing = clamp((t + 0.5) / 0.1) * (1 - soft((t - 0.55) / 0.15));
    kicking.fill(0);
    curve(KICK_BODY, clamp(t, -0.6, 0.68), kicking, 0);
    const [hx, hy, hz, pitch, roll, turned, twist] = kicking;
    const after = k.after ?? 0;
    const joy = k.after !== null && k.glad ? soft(after / 0.3) : 0;
    const woe = k.after !== null && !k.glad ? soft((after - 0.1) / 0.4) : 0;
    const beat = Math.sin(after * 10);
    const breath = Math.sin(time * 1.8) * 0.012;
    const jog = Math.sin((left / PACE) * Math.PI);
    const bob = run * 0.03 * Math.abs(jog);
    const jump = joy * 0.12 * Math.max(0, beat);
    v.set(hx * swing, 0.905 + hy * swing + bob - 0.02 * run + jump, hz * swing);
    const lean = 0.05 + 0.16 * run + woe * 0.2 - joy * 0.08;
    this.figure.trunk(
      v,
      e1.set(lean * 0.6 + pitch * swing, turned * swing + run * 0.14 * jog, roll * swing),
      e2.set(lean * 0.3 + breath, twist * swing * 0.6 - run * 0.14 * jog, -roll * swing * 0.7),
      e3.set(lean * 0.2, twist * swing * 0.6 - run * 0.16 * jog, 0),
    );
    // Over the ball: a look at the corner, a look at the ball. Then eyes down.
    const beatOf = t + RUN_UP;
    const peek = still * soft(Math.sin(beatOf * 2.6 + 1.2) * 2.5) * k.glance * 0.55;
    const down = soft((t + 1.2) / 0.3) * (1 - soft((t - 0.1) / 0.3)) * 0.42 + woe * 0.4;
    this.lookY = damp(this.lookY, peek, 10, dt);
    this.lookX = damp(this.lookX, down + still * 0.12 * (1 - Math.abs(peek)), 9, dt);
    rig.get('neck').quaternion.setFromEuler(e1.set(this.lookX * 0.4 - lean * 0.4, this.lookY * 0.5, 0));
    rig.get('head').quaternion.setFromEuler(e1.set(this.lookX * 0.6 - lean * 0.4, this.lookY * 0.6, 0));

    const { stride } = this;
    for (const S of [1, -1] as const) {
      const rest = S > 0 ? 0.06 : -0.12;
      this.boot((-left - (S > 0 ? 0.13 : 0.13 - PACE)) / (PACE * 2) + 0.2, PACE * 2);
      let x = lerp(0.12, 0.08, run) * S;
      let y = 0.095 + stride.y * run;
      let z = lerp(rest, stride.z, run);
      let tip = stride.tip * run;
      if (S > 0) {
        // Down beside the ball, and it stays there.
        const plant = soft((t + 0.22) / 0.1) * (1 - soft((t - 0.5) / 0.3));
        x = lerp(x, 0.115, plant);
        y = lerp(y, 0.095, plant);
        z = lerp(z, 0.13 - on, plant);
        tip = lerp(tip, 0.5 * soft((t - 0.02) / 0.2), plant);
        y += 0.09 * plant * soft((t - 0.02) / 0.2);
      } else {
        curve(TAKER_LEG, clamp(t, -0.24, 0.6), kicking, 0);
        const go = soft((t + 0.26) / 0.08) * (1 - soft((t - 0.55) / 0.2));
        x = lerp(x, kicking[0], go);
        y = lerp(y, kicking[1], go);
        z = lerp(z, kicking[2], go);
        tip = lerp(tip, kicking[3], go);
      }
      this.figure.foot(S, v.set(x, y + jump, z), w.set(0.12 * S, 0.1, 1), e1.set(tip, 0.12 * S, 0));

      const H = S > 0 ? L : R;
      // Hands on hips while waiting; pumping on the run; thrown out by the kick.
      H.at.set(0.24 * S, 1.0, 0.03);
      H.fingers.set(-0.8 * S, -0.6, 0.2);
      H.palm.set(-S, 0, 0);
      H.pole.set(1, 0.1, -0.5);
      const a = jog * -S;
      this.go(H, run, 0.23 * S, 1.02 + 0.12 * a, 0.12 + 0.26 * a, -0.2 * S, 0.3, 1, -S, 0, 0, 0.6, -0.5, -0.8);
      curve(KICK_ARMS, clamp(t, -0.6, 0.7), kicking, 0);
      const o = S > 0 ? 0 : 4;
      const hold = clamp(kicking[o + 3]) * swing;
      this.go(H, hold, kicking[o], kicking[o + 1], kicking[o + 2], 0.7 * S, -0.3, 0.5, 0, -1, 0, 0.6, -0.7, -0.5);
      if (joy > 0.002) this.go(H, joy, 0.32 * S, 1.78 + 0.06 * beat, 0.08, 0.1 * S, 1, 0.05, 0, 0.1, 1, 0.9, 0.1, -0.2);
      if (woe > 0.002) this.go(H, woe, 0.095 * S, 1.71, 0.035, -0.9 * S, 0.25, -0.25, -0.25 * S, -1, 0, 1, 0.05, 0.25);
      this.figure.hand(S, H);
    }
  }

  private go(
    h: Hold,
    k: number,
    ax: number,
    ay: number,
    az: number,
    fx: number,
    fy: number,
    fz: number,
    px: number,
    py: number,
    pz: number,
    ex: number,
    ey: number,
    ez: number,
  ): void {
    h.at.set(lerp(h.at.x, ax, k), lerp(h.at.y, ay, k), lerp(h.at.z, az, k));
    h.fingers.set(lerp(h.fingers.x, fx, k), lerp(h.fingers.y, fy, k), lerp(h.fingers.z, fz, k));
    h.palm.set(lerp(h.palm.x, px, k), lerp(h.palm.y, py, k), lerp(h.palm.z, pz, k));
    h.pole.set(lerp(h.pole.x, ex, k), lerp(h.pole.y, ey, k), lerp(h.pole.z, ez, k));
  }
}

/* ---------------------------------------------------------------- all of them */

export class Supporters {
  readonly object = new THREE.Group();
  private fans: Fan[] = [];
  private trash: { dispose(): void }[] = [];
  private time = 0;
  private made = false;
  readonly gate: Gate;

  constructor(
    private ctx: Ctx,
    private shape: { length: number; width: number },
    private world: World,
    private toWorld: (l: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3,
    /** Which way the field lies. */
    private turned: number,
  ) {
    this.gate = new Gate(ctx, shape, world, toWorld, WALL);
    this.object.add(this.gate.object);
    this.object.name = 'supporters';
    this.object.visible = false;
  }

  private keep = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);

  get here(): boolean {
    return this.object.visible;
  }

  private hurleys: THREE.InstancedMesh | null = null;
  /** Puts the hurleys in the hands of whoever is playing with one. */
  private arm(): void {
    const on = [...this.team].map(([fan, { runner }]) => ({ fan, runner })).filter(({ runner }) => runner.ash);
    if (this.out?.taker.ash) on.push({ fan: this.out.fan, runner: this.out.fan.runner });
    if (!on.length) {
      if (this.hurleys) this.hurleys.visible = false;
      return;
    }
    if (!this.hurleys) {
      this.hurleys = new THREE.InstancedMesh(
        this.keep(hurleyGeometry()),
        this.keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))),
        5,
      );
      this.hurleys.frustumCulled = false;
      this.hurleys.castShadow = this.ctx.quality !== 'low';
      this.object.add(this.hurleys);
    }
    const { hurleys } = this;
    hurleys.visible = true;
    hurleys.count = on.length;
    on.forEach(({ fan, runner }, i) => {
      const { ash } = fan;
      const along = v.fromArray(ash, 3).normalize();
      const face = w.fromArray(ash, 6);
      face.addScaledVector(along, -face.dot(along));
      if (face.lengthSq() < 1e-4) face.set(1, 0, 0).addScaledVector(along, -along.x);
      face.normalize();
      M1.makeBasis(across.crossVectors(along, face), along, face);
      M1.setPosition(ash[0] - along.x * 0.03, ash[1] - along.y * 0.03, ash[2] - along.z * 0.03);
      if (runner.move === 'cheer' || runner.move === 'rue') {
        // Left on the grass for the moment.
        M1.makeRotationX(Math.PI / 2).setPosition(-0.45, 0.02, 0.1);
      }
      fan.root.updateMatrix();
      hurleys.setMatrixAt(i, M1.premultiply(fan.root.matrix));
    });
    hurleys.instanceMatrix.needsUpdate = true;
  }

  private team = new Map<Fan, { runner: Runner; at: THREE.Vector3; yaw: number }>();
  private mesh: THREE.SkinnedMesh | null = null;
  /** Where each one's corners start in the one big mesh. */
  private starts: number[] = [];

  /** Calls grown-ups off the wall to play, as many as there are runners, and puts each in a bib. Returns their names. */
  sendIn(runners: Runner[], bibs: number[]): string[] {
    this.callBack();
    const fit = this.fans.filter((f) => !f.look.child).sort((a, b) => a.look.girth - b.look.girth);
    return runners.map((runner, i) => {
      const fan = fit[i];
      this.team.set(fan, { runner, at: fan.root.position.clone(), yaw: fan.root.rotation.y });
      this.dye(fan, fan.look.top, bibs[i]);
      return fan.look.name;
    });
  }
  /** Changes one colour of one person for another. */
  private dye(fan: Fan, from: number, to: number): void {
    const n = this.fans.indexOf(fan);
    const col = this.mesh!.geometry.attributes.color as THREE.BufferAttribute;
    const [a, b] = [new THREE.Color(from), new THREE.Color(to)];
    const same = (x: number, y: number) => Math.abs(x - y) < 1e-4;
    for (let i = this.starts[n]; i < this.starts[n + 1]; i++)
      if (same(col.getX(i), a.r) && same(col.getY(i), a.g) && same(col.getZ(i), a.b)) {
        col.setXYZ(i, b.r, b.g, b.b);
        this.dyed.push(i, from);
      }
    col.needsUpdate = true;
  }
  private dyed: number[] = [];

  private out: { fan: Fan; at: THREE.Vector3; yaw: number; taker: Taker } | null = null;
  private guest: { fan: Fan; who: Borrowed } | null = null;
  get visited(): boolean {
    return this.guest !== null;
  }
  /** One of the island's own people, on loan, takes the penalties until `callBack`. */
  invite(who: Borrowed, name: string, taker: Taker): void {
    this.callBack();
    const fan = new Fan({ ...PEOPLE[0], name, tall: who.tall, girth: 1, child: false }, 3, false, who.rig);
    this.guest = { fan, who };
    this.out = { fan, at: new THREE.Vector3(), yaw: 0, taker };
  }
  /** The nth of them who is fit for it leaves the wall to take a penalty. Returns the name. */
  sendOut(n: number, taker: Taker): string {
    this.callBack();
    const fit = this.fans.filter((f) => !f.sit && !f.look.child);
    const fan = fit[n % fit.length];
    this.out = { fan, at: fan.root.position.clone(), yaw: fan.root.rotation.y, taker };
    return fan.look.name;
  }
  callBack(): void {
    for (const [fan, { at, yaw }] of this.team) {
      fan.root.position.copy(at);
      fan.root.rotation.y = yaw;
    }
    this.team.clear();
    if (this.dyed.length) {
      const col = this.mesh!.geometry.attributes.color as THREE.BufferAttribute;
      const c = new THREE.Color();
      for (let i = 0; i < this.dyed.length; i += 2) {
        c.set(this.dyed[i + 1]);
        col.setXYZ(this.dyed[i], c.r, c.g, c.b);
      }
      this.dyed.length = 0;
      col.needsUpdate = true;
    }
    this.guest?.who.back();
    this.guest = null;
    if (!this.out) return;
    const { fan, at, yaw } = this.out;
    fan.root.position.copy(at);
    fan.root.rotation.y = yaw;
    this.out = null;
  }

  /** They turn up when play begins, and stay until she is well away. */
  come(): void {
    if (!this.made) this.make();
    this.gate.open();
    this.object.visible = true;
  }

  private make(): void {
    this.made = true;
    const { quality, uniforms } = this.ctx;
    const low = quality === 'low';
    const { length, width } = this.shape;
    const who = PEOPLE.filter((p) => !low || !p.extra);
    const tailor = new Tailor(low ? 0.068 : quality === 'medium' ? 0.054 : 0.045);
    const parts: THREE.BufferGeometry[] = [];
    const bones: THREE.Bone[] = [];
    const rests: THREE.Matrix4[] = [];
    who.forEach((look, n) => {
      const side = look.up !== undefined;
      const wall = v.set(side ? width / 2 + WALL : look.x, 0, side ? length / 2 - look.up! : length / 2 + WALL);
      // The wall is open where the path comes in; there they stand.
      const sit = !!look.sit && this.walled(wall);
      const fan = new Fan(look, n, sit);
      const { root } = fan;
      root.position.copy(wall);
      if (side) root.position.x -= sit ? 0.06 : look.leans ? LEAN : WALL - STAND;
      else root.position.z -= sit ? 0.06 : look.leans ? LEAN : WALL - STAND + 0.35 * pick(n, 5);
      this.toWorld(root.position, w);
      root.position.y = this.world.heightAt(w.x, w.z) - this.toWorld(w.set(0, 0, 0), w).y;
      // Square to the wall if they sit on it, otherwise turned towards the play.
      const to = Math.atan2(-root.position.x, length / 2 - 24 - root.position.z);
      root.rotation.y = side ? (sit || look.leans ? -Math.PI / 2 : -Math.PI / 2 - 0.25) : sit || look.leans ? Math.PI : to;
      this.object.add(root);
      parts.push(tailor.make(look, n, !low));
      bones.push(...fan.rig.bones);
      for (const r of fan.rig.rest) rests.push(new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z));
      this.fans.push(fan);
    });
    tailor.dispose();
    const g = this.keep(mergeGeometries(parts)!);
    this.starts = [0];
    for (const p of parts) this.starts.push(this.starts[this.starts.length - 1] + p.attributes.position.count);
    for (const p of parts) p.dispose();
    const crowd = new THREE.SkinnedMesh(g, this.keep(folkMaterial(undefined, undefined, low)));
    crowd.bind(this.keep(new THREE.Skeleton(bones, rests)), new THREE.Matrix4());
    // Told, not measured: measuring would walk every corner through its bones.
    crowd.boundingSphere = new THREE.Sphere(new THREE.Vector3(width / 4, 1, length / 2 - 5), width / 2 + 14);
    crowd.castShadow = crowd.receiveShadow = !low;
    this.mesh = crowd;
    this.object.add(crowd, this.cloth(uniforms, low));
  }

  private walled(at: THREE.Vector3): boolean {
    this.toWorld(at, w);
    return this.world.colliders.some((c) => c.kind === 'box' && c.hz < 0.32 && Math.hypot(c.x - w.x, c.z - w.z) < c.hx + 0.1 && c.hx < 1.6);
  }

  /** Bunting on poles along the wall and a banner between two of them, all from one painted sheet. */
  private cloth(uniforms: Ctx['uniforms'], low: boolean): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const map = this.keep(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    paint(canvas);
    void document.fonts?.load("500 100px 'Alegreya Sans'").then(
      () => {
        paint(canvas);
        map.needsUpdate = true;
      },
      () => {},
    );

    const pos: number[] = [];
    const uv: number[] = [];
    const loose: number[] = [];
    const corner = (x: number, y: number, z: number, u: number, t: number, l: number) => {
      pos.push(x, y, z);
      uv.push(u, t);
      loose.push(l);
    };
    const swatch = (i: number) => [(i + 0.5) / SWATCHES.length, 0.06] as const;
    const z = this.shape.length / 2 + WALL + 0.36;
    const pole = (x: number, top: number, at = z) => {
      const [u, t] = swatch(2);
      const r = 0.03;
      const ring = [
        [r, r],
        [-r, r],
        [-r, -r],
        [r, -r],
      ];
      for (let i = 0; i < 4; i++) {
        const [a, b] = [ring[i], ring[(i + 1) % 4]];
        for (const [q, y] of [
          [a, -0.3],
          [b, -0.3],
          [b, top],
          [a, -0.3],
          [b, top],
          [a, top],
        ] as const)
          corner(x + q[0], y, at + q[1], u, t, 0);
      }
    };
    const string = (x0: number, x1: number, high: number) => {
      const count = Math.round((x1 - x0) / 0.42);
      const y = (k: number) => high - 0.34 * 4 * k * (1 - k);
      for (let i = 0; i < count; i++) {
        const [k0, k1] = [i / count, (i + 1) / count];
        const [a, b] = [lerp(x0, x1, k0), lerp(x0, x1, k1)];
        const c = swatch(2);
        for (const [q, h] of [
          [a, y(k0)],
          [b, y(k1)],
          [b, y(k1) + 0.014],
          [a, y(k0)],
          [b, y(k1) + 0.014],
          [a, y(k0) + 0.014],
        ])
          corner(q, h, z, ...c, 0);
        const [u, t] = swatch(i % 3 === 2 ? 3 : i % 3);
        const m = (a + b) / 2;
        corner(m - 0.14, (y(k0) + y(k1)) / 2, z, u, t, 0);
        corner(m + 0.14, (y(k0) + y(k1)) / 2, z, u, t, 0);
        corner(m, (y(k0) + y(k1)) / 2 - 0.34, z, u, t, 1);
      }
    };
    const posts = [-20, -13.4, -7.4, -1.4, 4.6, 10.6].filter((x) => Math.abs(x) < this.shape.width / 2 + 2);
    posts.forEach((x, i) => {
      pole(x, 2.55);
      if (i) string(posts[i - 1], x, 2.5);
    });
    // The banner hangs in front of the wall, a little slack in the middle.
    const [x0, x1, y0, y1, bz] = [-13.3, -7.5, 0.72, 1.98, this.shape.length / 2 + WALL - 0.36];
    pole(x0, 2.05, bz);
    pole(x1, 2.05, bz);
    const [nu, nv] = low ? [8, 2] : [16, 4];
    const at = (i: number, j: number) => {
      const [a, b] = [i / nu, j / nv];
      const free = Math.sin(Math.PI * a);
      // From the field +x is on the left, which is where the words begin.
      corner(lerp(x1, x0, a), lerp(y0, y1, b) - 0.05 * free * b, bz, a, lerp(0.13, 1, b), free * 0.5 * (1 - b * 0.6));
    };
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++)
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
          [1, 1],
          [0, 1],
        ])
          at(i + a, j + b);

    const g = this.keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aLoose', new THREE.Float32BufferAttribute(loose, 1));
    g.computeVertexNormals();
    const m = this.keep(new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide }));
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = uniforms.uTime;
      s.uniforms.uWind = uniforms.uWind;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLoose; uniform float uTime; uniform vec3 uWind;')
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          { float blow = clamp(length(uWind.xz) * 1.4, 0.25, 1.2); float ph = uTime * (3.0 + 4.0 * blow) + position.x * 2.3 + position.y * 1.7;
            transformed.z += aLoose * blow * (0.09 * sin(ph) + 0.05 * sin(ph * 2.3 + 1.0));
            transformed.x += aLoose * blow * 0.04 * sin(ph * 0.7); }`,
        );
      s.fragmentShader = steady(s.fragmentShader);
    };
    m.customProgramCacheKey = () => 'gaa-cloth';
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = !low;
    return mesh;
  }

  /** Those on their feet, for walkers to go round. */
  static solids(shape: { length: number; width: number }, low: boolean): Collider[] {
    return PEOPLE.filter((p) => !p.sit && (!low || !p.extra)).map((p) => ({
      kind: 'cylinder' as const,
      r: 0.3,
      y0: -1,
      y1: 1.7,
      x: p.up === undefined ? p.x : shape.width / 2 + (p.leans ? WALL - LEAN : STAND),
      z: p.up === undefined ? shape.length / 2 + (p.leans ? WALL - LEAN : STAND - 0.17) : shape.length / 2 - p.up,
    }));
  }

  /** `pace` is how fast the ones who are playing move: slower in a replay. */
  update(
    dt: number,
    away: number,
    playing: boolean,
    hush: Hush,
    outcome: Result | null,
    since: number,
    ball: THREE.Vector3,
    pace = 1,
  ): void {
    if (!playing && away > FAR) this.object.visible = false;
    if (!this.object.visible) return;
    this.time += dt;
    // A ball in the air turns every head on the bank.
    this.gate.update(dt * pace, outcome, undefined, playing ? ball : undefined);
    for (const f of this.fans)
      if (f === this.out?.fan) f.take(dt, this.time, this.out.taker);
      else if (this.team.has(f)) f.play(dt * pace, this.time, this.team.get(f)!.runner);
      else f.update(dt, this.time, hush, outcome, since, ball);
    if (this.guest && this.out) {
      const { fan, who } = this.guest;
      fan.take(dt, this.time, this.out.taker);
      this.toWorld(fan.root.position, w);
      w.y = this.world.heightAt(w.x, w.z);
      who.stand(w, fan.root.rotation.y + this.turned, dt);
    }
    this.arm();
  }

  dispose(): void {
    this.gate.dispose();
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}

const SWATCHES = ['#1d6a37', '#e0ac1c', '#5b4a36', '#e2b23c'];

/** Bedsheet, house paint, and one of the children doing the ends. */
function paint(canvas: HTMLCanvasElement): void {
  const c = canvas.getContext('2d')!;
  const { width: W, height: H } = canvas;
  const bottom = 222;
  c.fillStyle = '#efe9d8';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#1d6a37';
  c.fillRect(0, 0, W, 13);
  c.fillRect(0, bottom - 13, W, 13);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = "500 104px 'Alegreya Sans', sans-serif";
  // Letter by letter, none of them quite straight.
  const text = 'UP THE KEEPERS';
  const wide = [...text].map((l) => c.measureText(l).width + 5);
  let x = W / 2 - wide.reduce((a, b) => a + b, 0) / 2;
  [...text].forEach((l, i) => {
    c.save();
    c.translate(x + wide[i] / 2, 114 + 6 * Math.sin(i * 2.1));
    c.rotate(0.05 * Math.sin(i * 3.7));
    c.lineWidth = 9;
    c.lineJoin = 'round';
    c.strokeStyle = c.fillStyle = i < 7 ? '#1d6a37' : '#a5341f';
    c.strokeText(l, 0, 0);
    c.fillText(l, 0, 0);
    c.restore();
    x += wide[i];
  });
  // A football at one end and Bosun's paw at the other.
  c.lineWidth = 6;
  c.strokeStyle = c.fillStyle = '#2a2420';
  c.beginPath();
  c.arc(64, 112, 36, 0, 7);
  c.moveTo(30, 100);
  c.quadraticCurveTo(64, 84, 98, 100);
  c.moveTo(30, 126);
  c.quadraticCurveTo(64, 142, 98, 126);
  c.stroke();
  c.beginPath();
  c.ellipse(W - 64, 128, 24, 20, 0, 0, 7);
  for (const [dx, dy] of [
    [-29, -26],
    [-10, -42],
    [12, -42],
    [30, -25],
  ]) {
    c.moveTo(W - 64 + dx + 9, 122 + dy);
    c.ellipse(W - 64 + dx, 122 + dy, 9, 12, 0, 0, 7);
  }
  c.fill();
  // The plain colours the bunting and the poles are cut from.
  SWATCHES.forEach((s, i) => {
    c.fillStyle = s;
    c.fillRect((i * W) / SWATCHES.length, bottom + 4, W / SWATCHES.length + 1, H - bottom - 4);
  });
}

/** One of the island's own people, on loan, standing about and watching a ball anywhere at all. Everything here is in the world's frame. */
export class Onlooker {
  readonly at = new THREE.Vector3();
  yaw = 0;
  private fan: Fan;
  private time = 0;
  constructor(readonly who: Borrowed) {
    this.fan = new Fan({ ...PEOPLE[0], tall: who.tall, girth: 1, child: false }, 3, false, who.rig);
  }
  /** `outcome` is how the last one went, `since` how long ago. */
  update(dt: number, hush: Hush, outcome: Result | null, since: number, ball: THREE.Vector3): void {
    const { fan, at, yaw } = this;
    this.time += dt;
    fan.root.position.copy(at);
    fan.root.rotation.y = yaw;
    fan.update(dt, this.time, hush, outcome, since, ball);
    this.who.stand(at, yaw, dt);
  }
  back(): void {
    this.who.back();
  }
}
