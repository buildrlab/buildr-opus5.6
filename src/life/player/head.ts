/**
 * A head to stand face to face with. One skin runs over brow, lids, nose, lips and jaw, slit where the
 * eyes and the mouth open, so everything a face does moves all of it a little: the jaw takes the lower lip
 * and the chin with it, a smile pushes the cheeks up under the eyes, a lid slides down over the ball.
 *
 * Everything is in the face's own space: +z ahead, the middle of the skull a little above and behind.
 * Heads are worn at nine tenths of this size.
 */
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../rig';

/** What makes one face a different person's from another. Lengths are 1 for the ordinary. */
export interface Bones {
  /** Lines, folds, thinner lips and heavier lids: 0 a child, 0.3 thirty, 1 past eighty. */
  age: number;
  man?: boolean;
  /** Flesh on the cheeks and under the jaw: -1 gaunt, 1 stout. */
  full?: number;
  /** How far the lower face comes down, and how wide the jaw is. */
  long?: number;
  jaw?: number;
  nose?: { long?: number; wide?: number; hump?: number; up?: number };
  lips?: number;
  /** The bone over the eyes. */
  ridge?: number;
  /** How much the upper lid hangs, 0..1, and how large the eyes are. */
  hood?: number;
  eyes?: number;
  chin?: number;
  /** How far the face narrows from the cheekbones to the chin, 0..1. */
  taper?: number;
  /** Brows that lie low and level over the eyes, 0..1. */
  calm?: number;
  /** Corners of the mouth that turn up by themselves, 0..1. */
  merry?: number;
  /** How wide the mouth is. */
  mouth?: number;
  /** How much narrower the whole face is below the brow, 0..1. */
  slim?: number;
  /** Rounded all over, with nothing of the bone showing: 1 a young woman's. */
  soft?: number;
}

/**
 * What the face can do; each is a morph of the one skin, in this order. Five are for feelings: the inner ends of the
 * brows drawn up, the corners of the mouth down over a bunched chin, lips pressed thin, lips stretched back, and a raised lip.
 * The last is a laugh out loud, all of it at once: cheeks up, corners wide, the upper lip off the teeth and the jaw dropped.
 */
export const MOVES = [
  'blink',
  'squint',
  'smile',
  'open',
  'round',
  'lift',
  'knit',
  'grieve',
  'fall',
  'press',
  'draw',
  'sneer',
  'laugh',
] as const;
export type Moves = Record<(typeof MOVES)[number], number>;

/** Between which heights each of them moves anything, in the face's own space. */
const REACH: Record<keyof Moves, readonly [number, number]> = {
  blink: [-0.016, 0.044],
  squint: [-0.075, 0.044],
  smile: [-0.12, 0.035],
  open: [-1, 0.0],
  round: [-1, 0.01],
  lift: [-0.012, 0.085],
  knit: [-0.012, 0.085],
  grieve: [-0.016, 0.085],
  fall: [-1, 0.0],
  press: [-1, 0.0],
  draw: [-1, 0.0],
  sneer: [-0.12, 0.02],
  laugh: [-1, 0.035],
};

/** The middle of each eyeball, and its size. */
export const BALL = { x: 0.0332, y: 0.012, z: 0.0592, r: 0.0141 };
/** Where an eyebrow begins, out from the middle, and how far it goes. */
export const BROW = { from: 0.0118, long: 0.0385 };
/** How far its outer end falls. Any lower than where it begins, and the face is always sorry about something. */
export const TAIL = 0.36;
/** Half the length of the opening between the lids. */
const SLIT = 0.0143;

const bell = (d: number) => Math.exp(-d * d);
const hill = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  Math.exp(-(((x - cx) / rx) ** 2) - ((y - cy) / ry) ** 2);
/** A smooth line through points given from the top down. */
function line(points: readonly (readonly [number, number])[]) {
  return (y: number): number => {
    const n = points.length;
    if (y >= points[0][0]) return points[0][1];
    if (y <= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (points[i + 1][0] > y) i++;
    const at = (k: number) => points[clamp(k, 0, n - 1)];
    const [y1, v1] = at(i);
    const [y2, v2] = at(i + 1);
    const t = (y1 - y) / (y1 - y2);
    const m1 = ((v2 - at(i - 1)[1]) / (at(i - 1)[0] - y2 || 1)) * (y1 - y2);
    const m2 = ((at(i + 2)[1] - v1) / (y1 - at(i + 2)[0] || 1)) * (y1 - y2);
    const [a, b] = [t * t, t * t * t];
    return (2 * b - 3 * a + 1) * v1 + (b - 2 * a + t) * m1 + (3 * a - 2 * b) * v2 + (b - a) * m2;
  };
}
/** The larger of two, with the join rounded over `k`. */
const over = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (a - b)) / k);
  return b + (a - b) * h + k * h * (1 - h);
};

const TOP = 0.106;

/** The shape of one head: where any point of its skin lies, whatever it is doing. */
export class Skull {
  readonly age: number;
  readonly mouth: number;
  readonly chin: number;
  /** Under the nose. */
  readonly base: number;
  /** Half the width of the mouth. */
  readonly wide: number;
  private depth: (y: number) => number;
  private width: (y: number) => number;
  private b: Required<Omit<Bones, 'nose' | 'man'>> & { man: number };
  private nose: { long: number; wide: number; hump: number; up: number };

  constructor(o: Bones) {
    const man = o.man ? 1 : 0;
    this.b = {
      full: 0,
      long: 1,
      jaw: 1,
      lips: 1,
      ridge: man ? 1 : 0.35,
      hood: 0,
      eyes: 1,
      chin: 1,
      taper: 0,
      calm: 0,
      merry: 0,
      mouth: 1,
      soft: 0,
      slim: 0,
      ...o,
      man,
    };
    this.nose = { long: 1, wide: 1, hump: 0, up: 0, ...o.nose };
    this.age = o.age;
    const { long, jaw, full, chin, taper, soft, slim } = this.b;
    const down = (y: number) => 0.012 + (y - 0.012) * long;
    this.base = down(-0.0365);
    this.mouth = down(-0.0565);
    this.chin = down(-0.109);
    this.wide = (0.0278 + 0.0014 * man) * (0.55 + 0.45 * long) * this.b.mouth;
    const f = 0.003 * full;
    this.depth = line([
      [TOP, 0.012],
      [0.099, 0.0445],
      [0.086, 0.063],
      [0.066, 0.0765],
      [0.048, 0.0825],
      [0.033, 0.0852 + 0.0022 * this.b.ridge],
      [0.017, 0.082],
      [0, 0.0828],
      [this.base, 0.0868],
      [this.mouth, 0.0872],
      [down(-0.074), 0.0838],
      [down(-0.092), 0.0862 + 0.0025 * (chin - 1)],
      [down(-0.103), 0.0805],
      [down(-0.1068), 0.0752],
      [this.chin, 0.0655],
    ]);
    this.width = line([
      [TOP, 0.012],
      [0.098, 0.039],
      [0.082, 0.0585],
      [0.055, 0.0722],
      [0.02, 0.0758 * (1 - 0.035 * slim)],
      [-0.004, 0.0772 * (1 - 0.03 * taper) * (1 - 0.065 * slim)],
      [down(-0.03), 0.0742 * (1 - 0.085 * taper) * (1 - 0.085 * slim) + f],
      [down(-0.055), 0.0665 * lerp(1, jaw, 0.7) * (1 - 0.18 * taper) * (1 - 0.09 * slim) + 1.6 * f + 0.002 * soft],
      [down(-0.075), 0.0592 * jaw * (1 - 0.24 * taper) + 2 * f + 0.0038 * soft],
      [down(-0.093), 0.0465 * jaw * (1 - 0.27 * taper) + 1.6 * f + 0.0042 * soft],
      // Rounded off below, or the chin would end like a spade.
      [down(-0.1035), (0.0335 + 0.003 * man) * jaw * (1 - 0.25 * taper) + 1.2 * f + 0.003 * soft],
      [down(-0.1068), (0.0262 + 0.005 * man) * jaw * (1 - 0.2 * taper) + 0.9 * f + 0.0015 * soft],
      [this.chin, (0.0145 + 0.0075 * man) * jaw + 0.6 * f],
    ]);
  }

  /** How far the lids stand from the middle of the eye at `u`, -1 the inner corner and 1 the outer. */
  private lids(u: number, m: Moves): [number, number] {
    if (Math.abs(u) >= 1) return [0, 0];
    const { hood, eyes } = this.b;
    const a = Math.pow(1 - Math.pow(Math.abs(u + 0.12 * (1 - u * u)), 2.3), 0.72);
    const c = Math.pow(1 - Math.pow(Math.abs(u - 0.14 * (1 - u * u)), 2.4), 0.8);
    const low = 0.0047 * eyes * c * (1 - 0.42 * m.squint) + 0.0006 * this.age * c;
    // At rest it covers the top of the iris.
    let up = 0.0036 * eyes * a * (1 - 0.3 * hood * (0.7 + 0.5 * u)) - 0.0008 * m.squint * a;
    // In grief the lid is lifted at the nose and falls away to the outside; under angry brows it is the other way about.
    up *= 1 - 0.34 * m.grieve * smooth(-0.5, 0.8, u) - 0.2 * m.knit * smooth(0.3, -0.8, u);
    up = lerp(up, -low * 0.86, m.blink);
    return [up, low];
  }

  /** How far the skin stands ahead at x, y. `s` is which side of a slit it is on: 1 above, -1 below. */
  private ahead(x: number, y: number, s: number, m: Moves): number {
    // Most moves carry the skin about without changing its shape, and the same places are asked for again and again.
    if (m.smile || m.fall || m.sneer || m.press || m.laugh) return this.shape(x, y, s, m);
    const key = Math.abs(x) * 7919.17 + y * 104.729 + (s > 0 ? 1e4 : 0);
    let z = this.known.get(key);
    if (z === undefined) this.known.set(key, (z = this.shape(x, y, s, m)));
    return z;
  }
  private known = new Map<number, number>();
  private shape(x: number, y: number, s: number, m: Moves): number {
    const a = Math.abs(x);
    const { full, ridge, lips, man, soft } = this.b;
    const { age, base, mouth } = this;
    const w = this.width(y);
    const q = Math.min(1, a / w);
    let z = this.depth(y) * Math.pow(1 - Math.pow(q, 2.55 - 0.35 * soft), 0.56 - 0.05 * soft);
    // Brow, sockets, cheekbones, and what lies under them.
    z += 0.0034 * ridge * hill(a, y, 0.024, 0.0315, 0.016, 0.0075) - 0.0014 * ridge * hill(x, y, 0, 0.03, 0.006, 0.008);
    z -= (0.0112 - 0.0034 * soft) * hill(a, y, 0.0325, 0.0135, 0.0175, 0.0125);
    z -= (0.0042 - 0.0016 * soft) * hill(a, y, 0.0165, 0.013, 0.0065 + 0.002 * soft, 0.0105);
    z += 0.0042 * (1 - 0.6 * soft) * hill(a, y, 0.0505, -0.0085, 0.0165, 0.0125);
    z += 0.0034 * soft * hill(a, y, 0.04, lerp(base, 0.012, 0.28), 0.021, 0.021);
    z -= (0.0036 - 0.0034 * full) * hill(a, y, 0.047, lerp(base, mouth, 0.8), 0.014, 0.018);
    z += (0.0015 + 0.0022 * Math.max(0, full)) * hill(a, y, 0.034, base + 0.006, 0.013, 0.016);
    z -= 0.0022 * hill(a, y, 0.064, 0.048, 0.012, 0.018);
    // Bags, and the trough from the inner corner of the eye across the cheek.
    const bag = 0.0004 + 0.0018 * age;
    const under = -0.0015 - 0.0035 * Math.sin(clamp((a - 0.017) / 0.032) * Math.PI);
    z += bag * bell((y - under) / 0.0036) * smooth(0.016, 0.024, a) * smooth(0.051, 0.043, a);
    z -= (0.0002 + 0.0016 * age * age) * bell((y - under + 0.0062) / 0.0034) * smooth(0.012, 0.019, a) * smooth(0.049, 0.035, a);
    // The fold from the nose past the corner of the mouth, and the one below it.
    const t = clamp((base + 0.006 - y) / (base + 0.006 - (mouth - 0.01)));
    const fold = 0.0192 + 0.0058 * t + 0.0115 * t * t;
    const here = smooth(base + 0.012, base + 0.002, y) * smooth(mouth - 0.016, mouth - 0.004, y);
    const crease =
      (0.0006 * (1 - soft) +
        0.0021 * age * (1 - 0.6 * soft) +
        0.0016 * (m.smile + 0.4 * m.fall + 0.9 * m.sneer + 1.3 * m.laugh) * (1 - 0.6 * soft) +
        0.0003 * full) *
      here *
      (1 - 0.35 * t);
    z += crease * (1.2 * bell((a - fold - 0.0078) / 0.0075) - 0.85 * bell((a - fold) / 0.0034));
    const marionette = smooth(mouth - 0.002, mouth - 0.009, y) * smooth(mouth - 0.034, mouth - 0.02, y);
    z -= 0.0014 * (age + 0.7 * m.fall) * marionette * bell((a - 0.031 - 0.12 * (mouth - y)) / 0.0028);
    z += 0.004 * clamp(age * 0.8 + 0.12 * full) * hill(a, y, 0.045, mouth - 0.027, 0.013, 0.013);
    z += this.noseAt(x, a, y);
    // Lips: each swells between its edge and the line where they meet, over the round of the teeth.
    z += (0.0031 - 0.0013 * soft) * hill(x, y, 0, mouth, 0.027 + 0.006 * soft, 0.0165);
    const [v, thin] = this.lip(x, y, s);
    if (v < 1.6) {
      const n = clamp(1 - v);
      const plump = (1 - 0.6 * m.press) * lips * (1 - 0.42 * age) * (s > 0 ? 0.0034 : 0.0044) * (1 - 0.34 * soft);
      z += plump * thin * Math.pow(Math.sin(Math.PI * Math.pow(n, 0.8) * 0.93), 0.8) - 0.0021 * Math.pow(n, 7) * Math.pow(thin, 0.4);
      z += 0.00025 * bell((v - 1.04) / 0.16) * thin * (1 - age);
    }
    z -= 0.0019 * (1 - 0.5 * age) * hill(x, y, 0, lerp(base, mouth, 0.45), 0.0033, 0.0058);
    z += 0.0008 * (1 - 0.6 * age) * hill(a, y, 0.0056, lerp(base, mouth, 0.45), 0.0024, 0.0062);
    z -= 0.0021 * hill(x, y, 0, lerp(mouth, this.chin, 0.34), 0.017, 0.0055);
    z += (0.0026 + 0.0014 * man) * this.b.chin * hill(x, y, 0, lerp(mouth, this.chin, 0.68), 0.0145, 0.0105);
    if (man) z += 0.0014 * hill(a, y, 0.0105, lerp(mouth, this.chin, 0.72), 0.008, 0.008);
    return z;
  }

  private noseAt(x: number, a: number, y: number): number {
    const { long, wide, hump, up } = this.nose;
    const { base, age } = this;
    const { soft, man } = this.b;
    const from = 0.0155;
    const tip = base + 0.0098 + 0.0022 * up - 0.0014 * age;
    let z = 0;
    if (y < from + 0.012 && y > base - 0.009) {
      const t = clamp((from - y) / (from - tip));
      const out = 0.0172 * long;
      const root = smooth(from + 0.012, from - 0.002, y);
      let h = lerp(0.0036, out, Math.pow(t, 1.12 + 0.55 * soft)) * root + (hump * 0.0032 + 0.0012) * bell((t - 0.42) / 0.23);
      // Under the tip it goes back to the lip.
      // The end is a ball and not a block: it draws up to either side.
      const round = tip + (0.0034 * soft + 22 * a * a * (0.4 + soft)) * (1 - man);
      if (y < round) {
        // Lowest in the middle, between the nostrils.
        const under = round - base + 0.003 + 0.003 * soft * bell(a / 0.0048) - 0.0022 * soft * (1 - man) * smooth(0.004, 0.011, a);
        h *= Math.pow(Math.max(0, 1 - ((round - y) / under) ** 2), 0.8 + 0.75 * soft);
      }
      const w = lerp(0.0064, 0.0086 * lerp(1, wide, 0.6), smooth(0.1, 0.95, t)) * (1 + 0.24 * soft);
      z += 0.72 * h * Math.exp(-Math.pow(a / w, 2.2 - (man ? 0.3 : 0.55) * soft)) + 0.4 * h * Math.exp(-Math.pow(a / (w * 1.95), 2));
      z +=
        (0.004 - 0.0008 * soft) * hill(a, y, 0.0022, tip + 0.0004 - 0.001 * soft, (0.0078 + 0.0022 * soft) * wide, 0.0072 + 0.0014 * soft);
    }
    const wing = 0.0138 * wide;
    // A woman's nostrils are cut higher than what lies between them, and finer.
    const fine = man ? 0 : 0.4 + 0.6 * soft;
    const cut = 0.0021 * fine * smooth(0.003, 0.0105, a);
    const k =
      hill(a, y, wing, base + 0.0066 + 0.0011 * fine, 0.0056 - 0.0006 * fine, 0.0066 - 0.0012 * fine) *
      smooth(base - 0.0022 + cut, base + 0.0012 + 1.6 * cut, y);
    z += (0.0104 - 0.0024 * fine) * k;
    z -= 0.0016 * bell(Math.hypot(a - wing - 0.0062, (y - base - 0.0075) * 0.55) / 0.0024);
    z -= (0.0052 - 0.0022 * soft) * hill(a, y, 0.0066 * wide, base + 0.0006 + 0.0008 * soft, 0.0034 + 0.0006 * soft, 0.0022 + 0.001 * soft);
    return z;
  }

  /** How far from the line of the mouth to the edge of the lip a point is, 0..1 and on; and how full the lip is here. */
  lip(x: number, y: number, s: number): [number, number] {
    const u = Math.abs(x) / this.wide;
    if (u >= 1) return [9, 0];
    // Up at the eyes, 'below' means below the lids, which has nothing to do with the mouth.
    if (y > this.mouth + 0.02) s = 1;
    const { lips } = this.b;
    const thin = Math.pow(1 - Math.pow(u, 2.1), 0.72);
    const k = lips * (1 - 0.42 * this.age);
    const tall =
      s > 0
        ? 0.0078 * k * thin * (1 - 0.2 * bell(u / 0.13) + 0.12 * bell((u - 0.25) / 0.14))
        : 0.0098 * k * Math.pow(thin, 0.85) * (1 - 0.1 * u);
    const seam = this.mouth + this.curl(u) - 0.0009 * bell(u / 0.2) + 0.0006 * bell((u - 0.35) / 0.2);
    return [Math.max(0, s > 0 ? y - seam : seam - y) / Math.max(tall, 0.0007), thin];
  }
  /** How much higher the mouth is towards its corners. */
  private curl(u: number): number {
    return (0.0011 + 0.0016 * this.b.merry) * u * u;
  }
  private seam(x: number): number {
    const u = Math.min(1, Math.abs(x) / this.wide);
    return this.curl(u) - 0.0009 * bell(u / 0.2) + 0.0006 * bell((u - 0.35) / 0.2);
  }

  /** The front of an eyeball, or far behind where there is none. */
  static ball(a: number, y: number, r = BALL.r): number {
    const d = r * r - (a - BALL.x) ** 2 - (y - BALL.y) ** 2;
    return d > 0 ? BALL.z + Math.sqrt(d) : BALL.z - 0.01 * Math.sqrt(-d / (r * r));
  }

  /**
   * Where the skin that rests at x, y is while the face does `m`. `s` says which side of a slit it is on.
   * `deep` metres back from a lid's edge is its rim, against the eye; from a lip's edge, the inside of the mouth.
   */
  at(x: number, y: number, s: number, m: Moves, out: THREE.Vector3, deep = 0): THREE.Vector3 {
    const a = Math.abs(x);
    const side = x < 0 ? -1 : 1;
    const { mouth } = this;
    // The lids part the skin above and below the eye.
    const u = (a - BALL.x) / SLIT;
    let y1 = y;
    let edge = 9;
    const eyeward = Math.abs(u) < 1.6 && y > BALL.y - 0.02 && y < BALL.y + 0.024;
    const [up, low] = eyeward ? this.lids(u, m) : [0, 0];
    const slant = (this.b.man ? 0.0011 : 0.0031) * clamp(u, -1.4, 1.4) * smooth(1.7, 1, Math.abs(u));
    if (eyeward) {
      const d = y - BALL.y;
      const room = s > 0 ? 0.0165 : 0.0155;
      const k = clamp(1 - Math.abs(d) / room);
      y1 = y + (s > 0 ? up : -low) * k ** 1.35 + slant * k;
      edge = s > 0 ? y1 - (BALL.y + up + slant) : BALL.y - low + slant - y1;
    }
    // Near the mouth the grid leans to the line where the lips meet.
    y1 += this.seam(x) * bell((y - mouth) / 0.006);
    let z = this.ahead(x, y1, s, m);
    if (eyeward) {
      const near = smooth(1.45, 0.98, Math.abs(u));
      const thick = 0.0013 + 0.0006 * smooth(0, 0.003, edge) + (s > 0 ? 0.0006 * this.b.hood : 0);
      const lid = Skull.ball(a, y1) + thick;
      // Drawn down, the lid lies on the whole front of the eye.
      const shut = s > 0 ? 0.013 * m.blink : 0;
      const reach = near * smooth((s > 0 ? 0.0115 : 0.0085) + shut, 0.002 + 0.8 * shut, edge);
      z = lerp(z, over(z, lid, 0.0022), reach);
      // A crease above the lid, which goes as the eye shuts, and the brow's own weight hanging over it.
      if (s > 0) {
        const line = 0.0038 + 0.0012 * m.blink;
        const c = near * (1 - 0.65 * m.blink);
        z -= 0.0017 * c * bell((edge - line) / 0.0011);
        z += (0.001 + 0.0022 * this.b.hood) * c * bell((edge - line - 0.0032) / 0.0026);
      }
    }
    out.set(x, y1, z);
    if (deep > 0) {
      if (Math.abs(y - mouth) > 0.01) {
        out.z = Math.min(z, lerp(z, Skull.ball(a, y1) - 0.0006, clamp(deep / 0.002)));
      } else {
        out.z -= deep;
        out.y += s * Math.min(deep * 0.35, 0.002) * Math.max(0, 1 - (a / this.wide) ** 2);
      }
    }
    // What the muscles do.
    const wide = a / this.wide;
    const jaw = this.jaw(wide, y, s);
    const drop = (m.open + 0.62 * m.laugh) * jaw;
    // The chin goes further than the lip, which is held at both ends.
    const chinward = smooth(mouth - 0.008, mouth - 0.034, y);
    out.y -= drop * lerp(0.0112, 0.0172, chinward) * (1 - 0.35 * smooth(0.02, 0.07, a));
    out.z -= drop * lerp(0.0036, 0.0068, chinward);
    out.x *= 1 - 0.05 * drop;
    const corner = hill(a, y, this.wide, mouth, 0.013, 0.012);
    const lipward = hill(x, y, 0, mouth, 0.03, 0.017);
    out.x += side * m.smile * (0.0052 * corner + 0.0012 * hill(a, y, 0.042, mouth + 0.02, 0.018, 0.016));
    out.y += m.smile * (0.0048 * corner - 0.0012 * lipward * (1 - smooth(0, 1, wide)));
    out.z -= m.smile * 0.0024 * lipward;
    const cheek = hill(a, y, 0.043, lerp(this.base, 0.012, 0.36), 0.016, 0.015);
    out.y += (0.0052 * m.smile + 0.0024 * m.squint) * cheek;
    out.z += (0.0048 * m.smile + 0.0014 * m.squint) * cheek;
    if (m.laugh) {
      const lifted = s > 0 ? lipward * (1 - 0.55 * smooth(0.55, 1, wide)) : 0;
      out.x += side * m.laugh * (0.0082 * corner + 0.0022 * hill(a, y, 0.042, mouth + 0.02, 0.018, 0.016));
      out.y += m.laugh * (0.0062 * corner + 0.0046 * lifted + 0.0078 * cheek);
      out.z += m.laugh * (0.0066 * cheek - 0.003 * lipward);
    }
    const pucker = hill(x, y, 0, mouth, 0.034, 0.02);
    out.x *= 1 - 0.36 * m.round * pucker;
    out.z += m.round * 0.0052 * pucker;
    out.y -= m.round * 0.55 * jaw * 0.0105 * smooth(1, 0.7, wide);
    const brow = bell((y - 0.0345) / 0.0125) * smooth(0.066, 0.05, a);
    out.y += m.lift * brow * (0.0054 + 0.0012 * Math.sin(clamp(a / 0.05) * Math.PI));
    out.z -= m.lift * brow * 0.0008;
    const inner = brow * smooth(0.034, 0.012, a);
    out.y -= m.knit * (0.0044 * inner + 0.001 * brow);
    out.x -= side * m.knit * 0.0034 * inner * smooth(0, 0.008, a);
    out.z += m.knit * 0.0011 * inner;
    this.felt(x, y, s, m, out, { a, side, wide, corner, lipward, brow });
    return out;
  }

  /** The moves that are only for feelings, on top of the rest. No face does these alike on both sides. */
  private felt(
    x: number,
    y: number,
    s: number,
    m: Moves,
    out: THREE.Vector3,
    at: { a: number; side: number; wide: number; corner: number; lipward: number; brow: number },
  ): void {
    const { mouth, base } = this;
    const { a, side, wide, corner, lipward, brow } = at;
    const near = brow * smooth(0.036, 0.01, a);
    out.y += m.grieve * (0.0092 * near - 0.0034 * brow * smooth(0.028, 0.05, a));
    out.x -= side * m.grieve * 0.0021 * near * smooth(0, 0.008, a);
    out.z += m.grieve * 0.0006 * near;
    const chin = hill(x, y, 0, lerp(mouth, this.chin, 0.6), 0.02, 0.013);
    // Only the corners fall. The middle of the lower lip is pushed up by the chin.
    const down = hill(a, y, this.wide * 1.02, mouth - 0.001, 0.0115, 0.0125);
    out.y += m.fall * (-0.0068 * down + 0.0025 * chin + 0.0016 * lipward * smooth(0.6, 0, wide));
    out.x += side * m.fall * 0.0008 * down;
    out.z += m.fall * (0.0018 * chin + 0.0008 * lipward * smooth(0.7, 0, wide));
    const red = bell((y - mouth) / 0.0098) * smooth(1.25, 0.8, wide);
    const line = mouth + this.seam(x);
    // With the mouth pulled down the cheeks hang; with it stretched they are drawn flat.
    const cheek = hill(a, y, 0.046, lerp(base, mouth, 0.4), 0.017, 0.019);
    out.y -= m.fall * 0.0026 * cheek;
    out.z -= (0.0014 * m.fall + 0.0024 * m.draw + 0.0012 * m.press) * cheek;
    out.y += m.press * (red * 0.42 * (line - y) + 0.0016 * chin);
    out.z -= m.press * (0.0021 * red - 0.0012 * chin);
    out.x += side * m.press * 0.0012 * corner;
    out.x += side * m.draw * 0.0068 * corner;
    out.y -= m.draw * (0.0022 * corner + (s < 0 ? 0.0026 * lipward * smooth(0.05, 0.6, wide) : 0));
    out.z -= m.draw * 0.0022 * lipward;
    const lifted = side > 0 ? 1 : 0.55;
    const upper = s > 0 ? hill(a, y, 0.014, mouth + 0.006, 0.013, 0.012) * smooth(1.15, 0.7, wide) : 0;
    const wing = hill(a, y, 0.0145 * this.nose.wide, base + 0.006, 0.007, 0.008);
    out.y += m.sneer * lifted * (0.0044 * upper + 0.0018 * wing + 0.0016 * hill(a, y, 0.026, base + 0.012, 0.014, 0.014));
    out.x += side * m.sneer * lifted * 0.0012 * wing;
    out.z += m.sneer * lifted * 0.0014 * hill(a, y, 0.024, base + 0.01, 0.012, 0.012);
  }

  /** How much the jaw carries a point with it, 0..1. */
  private jaw(wide: number, y: number, s: number): number {
    const { mouth } = this;
    const free = smooth(mouth + 0.02, mouth - 0.014, y);
    if (wide >= 1) return free;
    // The lips part in a curve and meet at the corners.
    // The rows of the mesh climb a little towards the jaw, so the height alone does not tell which lip it is.
    const upper = y > mouth + 0.01 || (s > 0 && y > mouth - 1e-6);
    return upper ? free * wide * wide : lerp(1, free, wide ** 1.6);
  }

  /** The skin at rest, for what lies on it. */
  rest(x: number, y: number): number {
    return this.ahead(x, y, y > this.mouth ? 1 : -1, REST);
  }
  /** The middle of an eyebrow, `t` of the way from its inner end to its outer. */
  brow(t: number): number {
    return 0.0308 - 0.0031 * this.b.calm + this.arch * (Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.78)) - TAIL * t * t);
  }
  /** How high it arches. */
  get arch(): number {
    return 0.0062 * (1 - 0.3 * this.b.calm);
  }
  /** The lower edge of the jaw at a turn from straight ahead. */
  rim(lon: number): number {
    const a = Math.min(Math.abs(lon), Math.PI / 2);
    const { full } = this.b;
    const side = lerp(this.chin, -0.064 - 0.006 * Math.max(0, full) - 0.004 * this.age, smooth(0.22, 1.5, a) ** 1.6);
    return lerp(side, -0.03, smooth(1.7, 2.6, Math.abs(lon)));
  }
  /** How far the throat hangs. */
  get sag(): number {
    return 0.007 * clamp(this.age * 0.7 + 0.6 * Math.max(0, this.b.full));
  }
  /** Once the face is made, nobody asks for this much again. */
  forget(): void {
    this.known.clear();
  }
  halfWidth(y: number): number {
    return this.width(y);
  }
}
export const REST: Moves = {
  blink: 0,
  squint: 0,
  smile: 0,
  open: 0,
  round: 0,
  lift: 0,
  knit: 0,
  grieve: 0,
  fall: 0,
  press: 0,
  draw: 0,
  sneer: 0,
  laugh: 0,
};

/** Steps from a to b, finer where `dense` is larger, always landing on each of `must`. */
function steps(a: number, b: number, size: (v: number) => number, must: number[]): number[] {
  const stops = [a, ...must.slice().sort((p, q) => p - q), b];
  const out = [a];
  for (let i = 0; i + 1 < stops.length; i++) {
    const [p, q] = [stops[i], stops[i + 1]];
    // As many as the local size asks for, spread by it.
    const N = 200;
    const sum = [0];
    for (let k = 0; k < N; k++) sum.push(sum[k] + (q - p) / N / size(p + ((k + 0.5) / N) * (q - p)));
    const n = Math.max(1, Math.round(sum[N]));
    let k = 0;
    for (let j = 1; j < n; j++) {
      const want = (j / n) * sum[N];
      while (sum[k + 1] < want) k++;
      out.push(p + ((k + (want - sum[k]) / (sum[k + 1] - sum[k])) / N) * (q - p));
    }
    out.push(q);
  }
  return out;
}

/** What a corner of the head is, for the shader. */
const enum Kind {
  Skin = 0,
  /** The wet edge of a lid. */
  Rim = 1,
  /** Inside the mouth. */
  Inside = 2,
  Hair = 3,
  Tooth = 4,
}

/** Where one corner of the mesh rests, so that it can be put where any move takes it. */
interface Corner {
  put: (m: Moves, out: THREE.Vector3) => void;
  kind: Kind;
  /** Distance over the lip: under 1 is on it. */
  lip: number;
  tint: number;
}

const scatter = (i: number, k: number) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface HeadLook {
  bones: Bones;
  /** Thickness of the eyebrows, 1 for an ordinary woman's. */
  bushy?: number;
}

/**
 * The skin with its moves as morphs, eyebrows and lashes hair by hair, teeth, and the inside of the mouth.
 * `aFace` holds what each corner is, how far over the lip, and a shade of its own.
 */
export function headShape(skull: Skull, quality: 'low' | 'medium' | 'high', bushy = 1): THREE.BufferGeometry {
  const fine = quality === 'high' ? 0.00155 : quality === 'medium' ? 0.0021 : 0.0042;
  const corners: Corner[] = [];
  const index: number[] = [];
  const { mouth, wide } = skull;
  const add = (kind: Kind, put: Corner['put'], lip = 9, tint = 1) => corners.push({ put, kind, lip, tint }) - 1;
  const tri = (a: number, b: number, c: number) => index.push(a, b, c);

  // Rows from the crown down to the jaw, the same number at every turn; columns by the turn from straight ahead.
  const from = 0.1045;
  const nearFace = (y: number) =>
    y > 0.052
      ? fine * lerp(1, 3.6, smooth(0.052, 0.08, y))
      : y < mouth - 0.022
        ? fine * lerp(1, 2, smooth(mouth - 0.022, mouth - 0.04, y))
        : fine;
  const down = steps(-from, -skull.chin, (v) => nearFace(-v), [-BALL.y, -mouth]).map((v) => -v);
  const X = 0.0772;
  const turnOf = (x: number) => Math.asin(clamp(x / X, -1, 1));
  const half = steps(
    0,
    Math.PI,
    (t) => {
      const x = X * Math.sin(Math.min(t, Math.PI / 2));
      return t < turnOf(0.056) ? fine / (X * Math.cos(t)) : lerp(fine, quality === 'low' ? 0.012 : 0.0065, smooth(0.056, 0.0772, x)) / 0.05;
    },
    [Math.PI / 2],
  );
  const turns = [
    ...half
      .slice(1, -1)
      .reverse()
      .map((t) => -t),
    ...half,
  ];
  const COLS = turns.length;
  const ROWS = down.length;
  const eyeRow = down.indexOf(BALL.y);
  const lipRow = down.indexOf(mouth);
  /** Where the grid rests: below the eyes the rows close up towards the back, along the jaw. */
  const rest = (i: number, j: number): { x: number; y: number; back: number } => {
    const t = turns[i];
    const y0 = down[j];
    const rim = skull.rim(t);
    const y = y0 > BALL.y ? y0 : lerp(BALL.y, rim, (BALL.y - y0) / (BALL.y - skull.chin));
    return { x: Math.sin(t) * skull.halfWidth(y), y, back: Math.cos(t) };
  };
  const grid: number[] = [];
  const twin = new Map<number, number>();
  const slit = (i: number, j: number) => {
    const { x } = rest(i, j);
    if (Math.cos(turns[i]) <= 0) return 0;
    if (j === eyeRow && Math.abs(Math.abs(x) - BALL.x) < SLIT) return 1;
    if (j === lipRow && Math.abs(x) < wide) return 2;
    return 0;
  };
  const place =
    (i: number, j: number, s: number, deep = 0): Corner['put'] =>
    (m, out) => {
      const { x, y, back } = rest(i, j);
      // The jaw turns under before it ends, so that there is no edge to it.
      const v = (BALL.y - y) / (BALL.y - skull.rim(turns[i]));
      const roll = 0.13 * smooth(0.72, 1.02, v) ** 2 * smooth(0.12, 0.75, Math.abs(turns[i]));
      if (back > 0) {
        skull.at(x, y, s, m, out, deep);
        out.x *= 1 - roll;
        out.z *= 1 - roll;
        return;
      }
      out.set(x * (1 - roll), y, back * 0.072 * (1 - roll) * Math.sqrt(Math.max(0, 1 - (y / 0.112) ** 2)));
      out.y -= (m.open + 0.62 * m.laugh) * 0.004 * smooth(mouth, mouth - 0.02, y) * (1 + back);
    };
  const between = lerp(BALL.y, mouth, 0.5);
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const { x, y } = rest(i, j);
      // Above or below whichever slit is the nearer.
      const s = j <= eyeRow || (down[j] < between && j <= lipRow) ? 1 : -1;
      const lipness = Math.cos(turns[i]) > 0 && Math.abs(y - mouth) < 0.02 ? skull.lip(x, y, s)[0] : 9;
      grid.push(add(Kind.Skin, place(i, j, s), lipness));
      if (slit(i, j)) twin.set(j * COLS + i, add(Kind.Skin, place(i, j, -1), slit(i, j) === 2 ? 0 : 9));
    }
  const upper = (i: number, j: number) => grid[j * COLS + (i % COLS)];
  const lower = (i: number, j: number) => twin.get(j * COLS + (i % COLS)) ?? upper(i, j);
  const crown = add(Kind.Skin, (_m, out) => out.set(0, from + 0.002, 0));
  for (let i = 0; i < COLS; i++) {
    tri(crown, upper(i, 0), upper(i + 1, 0));
    for (let j = 0; j + 1 < ROWS; j++) {
      const [a, b, c, d] = [lower(i, j), lower(i + 1, j), upper(i, j + 1), upper(i + 1, j + 1)];
      tri(a, c, b);
      tri(b, c, d);
    }
  }
  // Under the jaw it goes back and up to the neck.
  let ring = turns.map((_, i) => upper(i, ROWS - 1));
  const CLOSE = 5;
  const sag = skull.sag;
  for (let r = 1; r <= CLOSE; r++) {
    const t = r / CLOSE;
    const next = turns.map((_, i) => {
      const put = place(i, ROWS - 1, -1);
      return add(Kind.Skin, (m, out) => {
        put(m, out);
        out.x *= 1 - t * 0.9;
        // The floor of the jaw is all but level when young, and sinks to the throat with age and flesh. Any lower and it stands out below the jaw as a step.
        out.y -= 0.0015 * Math.sin(Math.PI * Math.min(1, t * 1.6)) + (0.0012 + sag) * smooth(0.15, 1, t);
        out.z = lerp(out.z, -0.02, t * 0.9);
      });
    });
    for (let i = 0; i < COLS; i++) {
      const k = (i + 1) % COLS;
      tri(ring[i], next[i], ring[k]);
      tri(ring[k], next[i], next[k]);
    }
    ring = next;
  }

  // The wet rims of the lids, and lips that turn in over the teeth.
  for (const [row, kind, backs] of [
    [eyeRow, Kind.Rim, [0.0009, 0.0021]],
    [lipRow, Kind.Inside, [0.0016, 0.0045, 0.011]],
  ] as const)
    for (const s of [1, -1]) {
      const cols: number[] = [];
      for (let i = 0; i < COLS; i++) if (slit(i, row)) cols.push(i);
      // An edge of its own, so that the light breaks along it.
      // The upper lid's is marked, for the line that the lashes make.
      const mark = kind === Kind.Rim && s > 0 ? 1 : 0;
      let last = cols.map((i) => add(kind, place(i, row, s), mark, 1));
      backs.forEach((deep, n) => {
        const next = cols.map((i) => add(kind, place(i, row, s, deep), mark, 1 - (n + 1) / (backs.length + 0.4)));
        for (let k = 0; k + 1 < cols.length; k++) {
          if (cols[k + 1] !== cols[k] + 1) continue;
          const [a, b, c, d] = [last[k], last[k + 1], next[k], next[k + 1]];
          if (s > 0) {
            tri(a, c, b);
            tri(b, c, d);
          } else {
            tri(a, b, c);
            tri(b, d, c);
          }
        }
        last = next;
      });
    }

  // What an eyeball leaves of the opening at its corners.
  for (const e of [1, -1]) {
    const at = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([u, v]) =>
      add(
        Kind.Rim,
        (_m, out) => out.set((BALL.x + u * SLIT * 1.15) * e, BALL.y + v * 0.008, u > 0 ? BALL.z - 0.006 : BALL.z + 0.0058),
        0,
        0.45,
      ),
    );
    tri(at[0], e > 0 ? at[1] : at[2], e > 0 ? at[2] : at[1]);
    tri(at[0], e > 0 ? at[2] : at[3], e > 0 ? at[3] : at[2]);
  }

  // The dark at the back, the tongue, and the upper teeth, which stay where they are; the lower go with the jaw.
  const arch = (x: number) => skull.rest(0, mouth) - 0.0075 - 15 * x * x;
  const sheet = (kind: Kind, half: number, y0: number, y1: number, back: number, moves: boolean, tint = 1) => {
    const N = quality === 'low' ? 8 : 24;
    const at: number[] = [];
    for (let i = 0; i <= N; i++)
      for (const t of [0, 1]) {
        // Lower down the jaw is narrower, and nothing in it may show outside.
        const x = ((i / N) * 2 - 1) * Math.min(half, skull.halfWidth(lerp(y0, y1, t)) * 0.72);
        at.push(
          add(
            kind,
            (m, out) => {
              const drop = moves ? m.open * 0.0118 + m.round * 0.005 + m.laugh * 0.0073 : 0;
              out.set(x, lerp(y0, y1, t) - drop, arch(x) - back - (moves ? (m.open + 0.62 * m.laugh) * 0.003 : 0));
            },
            t,
            tint,
          ),
        );
      }
    for (let i = 0; i < N; i++) {
      const [a, b, c, d] = [at[i * 2], at[i * 2 + 1], at[i * 2 + 2], at[i * 2 + 3]];
      if (y1 < y0) {
        tri(a, b, c);
        tri(c, b, d);
      } else {
        tri(a, c, b);
        tri(c, d, b);
      }
    }
  };
  sheet(Kind.Inside, 0.046, mouth + 0.02, mouth - 0.028, 0.012, false, 0);
  if (quality !== 'low') sheet(Kind.Inside, 0.0165, mouth - 0.014, mouth - 0.0072, 0.0085, true, 0.86);
  sheet(Kind.Tooth, 0.0225, mouth + 0.009, mouth - 0.0026, 0.0024, false);
  sheet(Kind.Tooth, 0.0195, mouth - 0.012, mouth - 0.0044, 0.0046, true);

  // Hair by hair: a root on the skin, a point off it, and both go where the skin goes.
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  const strand = (
    x: number,
    y: number,
    s: number,
    dir: (m: Moves, n: THREE.Vector3, out: THREE.Vector3) => void,
    long: number,
    thick: number,
    tint: number,
  ) => {
    const tip = new THREE.Vector3();
    const across = new THREE.Vector3();
    const spot = (m: Moves, e: number, out: THREE.Vector3) => {
      skull.at(x, y, s, m, out);
      skull.at(x + 0.0006, y, s, m, p1);
      skull.at(x, y + 0.0006 * s, s, m, p2);
      n1.crossVectors(p1.sub(out), p2.sub(out)).normalize();
      if (n1.z < 0) n1.negate();
      dir(m, n1, tip);
      if (e === 9) out.addScaledVector(tip, long).addScaledVector(n1, 0.0003);
      else out.addScaledVector(across.crossVectors(tip, n1).normalize(), e * thick).addScaledVector(n1, 0.0002);
    };
    const [a, b, c] = [-1, 1, 9].map((e) => add(Kind.Hair, (m, out) => spot(m, e, out), e === 9 ? 1 : 0, tint));
    tri(a, b, c);
    tri(b, a, c);
  };
  const low = quality === 'low';
  for (const e of [1, -1]) {
    const N = Math.round((low ? 34 : quality === 'medium' ? 120 : 210) * (0.6 + 0.4 * bushy));
    for (let i = 0; i < N; i++) {
      const t = Math.pow((i + scatter(i, 1)) / N, 0.92);
      const x = BROW.from + BROW.long * t;
      const middle = skull.brow(t);
      const tall = 0.0031 * (0.65 + 0.35 * bushy) * Math.pow(Math.min(1, t * 6 + 0.4), 0.7) * (1 - 0.78 * t * t);
      const v = scatter(i, 2) * 2 - 1;
      const rise = lerp(0.72, 0.12, smooth(0, 0.4, t)) - 0.45 * v * smooth(0.1, 0.4, t) - 0.3 * t;
      const lean = (scatter(i, 3) - 0.5) * 0.45;
      strand(
        x * e,
        middle + v * tall,
        1,
        (_m, n, out) => {
          out.set(e * Math.cos(rise + lean), Math.sin(rise + lean), 0);
          out.addScaledVector(n, -out.dot(n) + 0.16).normalize();
        },
        (0.0058 + 0.0028 * scatter(i, 4)) * (0.8 + 0.2 * bushy) * (1 - 0.25 * t),
        (low ? 0.0007 : 0.00021) * (0.85 + 0.3 * scatter(i, 5)),
        0.75 + 0.5 * scatter(i, 6),
      );
    }
    for (const s of [1, -1]) {
      const L = low ? 7 : s > 0 ? 58 : 24;
      for (let i = 0; i < L; i++) {
        const u = lerp(-0.78, 0.95, (i + scatter(i, 7 + s) * 0.8) / L);
        const fan = u * 0.75 + (scatter(i, 8) - 0.5) * 0.3;
        strand(
          (BALL.x + u * SLIT) * e,
          BALL.y,
          s,
          (m, _n, out) => out.set(e * fan, s > 0 ? lerp(0.62, -0.75, m.blink) : -0.75, 1).normalize(),
          s > 0 ? 0.0062 * (0.75 + 0.35 * smooth(-0.6, 0.7, u)) : 0.0034,
          low ? 0.0005 : 0.00021,
          s > 0 ? 0.32 : 0.45,
        );
      }
    }
  }

  const count = corners.length;
  const v = new THREE.Vector3();
  /** Where everything is while the face does `m`. What lies outside `reach` stays as it was at rest. */
  const pose = (m: Moves, from?: Float32Array, reach?: readonly [number, number]) => {
    const out = from ? from.slice() : new Float32Array(count * 3);
    corners.forEach((c, i) => {
      if (from && (from[i * 3 + 1] < reach![0] || from[i * 3 + 1] > reach![1])) return;
      c.put(m, v);
      v.toArray(out, i * 3);
    });
    return out;
  };
  const g = new THREE.BufferGeometry();
  const rested = pose(REST);
  g.setIndex(index);
  g.setAttribute('position', new THREE.BufferAttribute(rested, 3));
  g.computeVertexNormals();
  const normal = g.attributes.normal.array as Float32Array;
  const face = new Float32Array(count * 3);
  corners.forEach((c, i) => face.set([c.kind, Math.min(c.lip, 9), c.tint], i * 3));
  g.setAttribute('aFace', new THREE.BufferAttribute(face, 3));
  const temp = new THREE.BufferGeometry();
  temp.setIndex(index);
  g.morphAttributes = { position: [], normal: [] };
  for (const k of MOVES) {
    const p = pose({ ...REST, [k]: 1 }, rested, REACH[k]);
    temp.setAttribute('position', new THREE.BufferAttribute(p, 3));
    temp.deleteAttribute('normal');
    temp.computeVertexNormals();
    const n = temp.attributes.normal.array as Float32Array;
    g.morphAttributes.position!.push(
      new THREE.BufferAttribute(
        p.map((q, i) => q - rested[i]),
        3,
      ),
    );
    g.morphAttributes.normal!.push(
      new THREE.BufferAttribute(
        n.map((q, i) => q - normal[i]),
        3,
      ),
    );
  }
  temp.dispose();
  skull.forget();
  g.morphTargetsRelative = true;
  return g;
}
