/**
 * Hair the wind gets into. Each lock is a tapering ribbon of a few triangles, and the shader draws the strands in it:
 * the dark gaps between, the ragged ends, and the band of light that hair has and cloth has not.
 */
import * as THREE from 'three';
import type { Strips } from '../thin';
import { clamp, lerp, smooth } from '../rig';
import { moonlit, steady } from '../steady';
import { SOAK } from './fabric';
import { skinAt, skinRound } from './face';
import { CROWN, Scalp, hairline } from './scalp';
import type { Skull } from './head';

const scatter = (i: number, k: number) => {
  const s = Math.sin(i * 91.7 + k * 47.3) * 43758.5453;
  return s - Math.floor(s);
};

export interface Hair {
  mesh: THREE.Mesh;
  /** Which way loose hair wants to go, in the head's own space: down, plus wind and speed. */
  pull: { value: THREE.Vector3 };
  time: { value: number };
  /** 0..1, how far the breath coming out lifts a moustache; down to -1, how far a smile turns its ends up. */
  puff: { value: number };
}

/** The skull the hair lies on, in body space. */
const SKULL = new THREE.Vector3(0, 1.594, -0.006);
const SIZE = new THREE.Vector3(0.0985, 0.114, 0.108);

/** Below this length hair is cut to the head, and trimmed round the ears. */
export const CROPPED = 0.4;

/** `loose` to the shoulder, `tail` tied high, `plait` over one shoulder, `bun` behind, `swept` back under a scarf, `short`, and a boy's `mop`. */
export type HairStyle = 'loose' | 'tail' | 'plait' | 'bun' | 'swept' | 'short' | 'mop';

export interface HairLook {
  /** How it is worn. Left out, long hair is loose and the rest is short. */
  style?: HairStyle;
  /** How far it has gone from the temples, 0..1. */
  back?: number;
  dark: number;
  mid: number;
  light: number;
  /** How far the locks fall below the head, 1 for the keeper's own. */
  long: number;
  fringe: boolean;
  /** Hair that is tied behind: cut in a fringe over the forehead, or swept across it from a parting at the side. */
  front?: 'fringe' | 'swept';
  /** Under a cap: hair starts at its band. */
  capped?: boolean;
  /** A moustache and no beard. */
  moustache?: boolean;
  /** Length of a beard, 0 for none. */
  beard: number;
}
const COPPER: HairLook = {
  dark: 0x35150b,
  mid: 0x78351b,
  light: 0xb06237,
  long: 1,
  fringe: true,
  beard: 0,
};

interface Lock {
  /** Where it grows and where it leaves the head, as directions from the middle of the skull. */
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Length below that point, and width, in metres. */
  tail: number;
  width: number;
  /** Height above the skull: where it grows, and at the fullest part. */
  lift: number;
  full: number;
  /** 0 dark .. 1 light. */
  shade: number;
  /** Outward turn of the end, and the size of the wave in it. */
  flick: number;
  wave: number;
  /** 1 hangs straight down from where it leaves the head, as beside a face; 0 swings out the way it was lying. */
  drape?: number;
  /** How far down the head it is held before the wind can move it, 0..1. */
  held?: number;
  /** 1 to lie in close to the head by its end, as cut hair does. */
  close?: number;
  /** 1 for an end as broad as the rest of it, where the scissors went across. */
  blunt?: number;
  /** Where in its wave it is as it leaves the head. Left out, each lock has its own; locks that share one make a wave of the whole head. */
  phase?: number;
  /** How much lighter it is at the end. */
  pale?: number;
  seed: number;
}

const dir = (lon: number, lat: number) => new THREE.Vector3(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat));

/** Everything a lock's vertices need, gathered as they are laid. */
/** How far down the body of the hair is whole, 0..1. Below that it comes apart into strands. */
const CURTAIN_END = 0.74;

class Locks {
  private at: Record<'position' | 'normal' | 'color' | 'aRoot' | 'aLock' | 'aAlong', number[]> = {
    position: [],
    normal: [],
    color: [],
    aRoot: [],
    aLock: [],
    aAlong: [],
  };
  private index: number[] = [];
  /** The first corner of every lock. */
  private first: number[] = [];
  private dark: THREE.Color;
  private mid: THREE.Color;
  private light: THREE.Color;

  constructor(
    look: HairLook,
    readonly rows: number,
    private scalp: Scalp | null = null,
    /** How far a lock narrows to its end, 0..1. The finer shaders fray it as well; without them it comes to a point. */
    private point = 0.72,
  ) {
    this.dark = new THREE.Color(look.dark);
    this.mid = new THREE.Color(look.mid);
    this.light = new THREE.Color(look.light);
  }

  reach(d: THREE.Vector3): number {
    return this.scalp?.reach(d) ?? 0.1;
  }

  add(o: Lock) {
    const { rows } = this;
    // Cut hair ends on the head; the rest leaves it, and hangs.
    const over = o.close ? rows : Math.max(2, Math.round(rows * clamp(1 - o.tail * 3.4, 0.36, 0.62)));
    const { pts, out } = this.path(o, rows, over);
    this.lay(pts, out, o.close ? rows : over * (o.held ?? 0.8), o);
  }

  /** The line a lock takes: over the head for the first `over` points, and hanging from there. */
  private path(o: Lock, rows: number, over: number): { pts: THREE.Vector3[]; out: THREE.Vector3[] } {
    const pts: THREE.Vector3[] = [];
    const out: THREE.Vector3[] = [];
    const turn = Math.acos(clamp(o.from.dot(o.to), -1, 1)) || 1e-3;
    const skin = (t: number) => {
      const d = new THREE.Vector3()
        .addScaledVector(o.from, Math.sin((1 - t) * turn) / Math.sin(turn))
        .addScaledVector(o.to, Math.sin(t * turn) / Math.sin(turn));
      const h = lerp(o.lift, o.full, Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5)) * (1 - 0.8 * (o.close ?? 0) * smooth(0.45, 1, t));
      if (this.scalp)
        return {
          d,
          p: d
            .clone()
            .multiplyScalar(this.scalp.reach(d.normalize()) + h)
            .add(CROWN),
        };
      return {
        d,
        p: new THREE.Vector3(d.x * (SIZE.x + h), d.y * (SIZE.y + h), d.z * (SIZE.z + h)).add(SKULL),
      };
    };
    for (let i = 0; i <= over; i++) {
      const { d, p } = skin(i / over);
      pts.push(p);
      out.push(d);
    }
    const away = new THREE.Vector3(o.to.x, 0, o.to.z).normalize();
    const side = new THREE.Vector3(away.z, 0, -away.x);
    const leave = pts[over];
    const going = new THREE.Vector3().subVectors(leave, pts[over - 1]).normalize();
    const phase = o.phase ?? o.seed * 6.283;
    const swing = 1 - 0.9 * (o.drape ?? 0);
    for (let i = 1; i <= rows - over; i++) {
      const t = i / (rows - over);
      const w = o.wave * (o.phase === undefined ? t : smooth(0, 0.45, t)) * Math.sin(phase + t * (o.phase === undefined ? 5.2 : 7.5));
      const p = leave.clone();
      p.y -= o.tail * (t - 0.12 * t * t * o.flick);
      // It goes on the way it was lying before its own weight turns it down.
      if (this.scalp) {
        const on = 0.62 * swing * o.tail * t * (1 - t) ** 2;
        p.addScaledVector(going, on);
        p.y += on * 0.8;
      }
      p.addScaledVector(away, o.tail * swing * (0.16 * Math.sin(t * 2.6) + 0.42 * o.flick * t * t * t) + w * 0.6);
      p.addScaledVector(side, w);
      this.outside(p);
      pts.push(p);
      out.push(new THREE.Vector3(away.x, 0.25 * (1 - t), away.z).normalize());
    }
    return { pts, out };
  }

  /**
   * One unbroken sheet of hair through a row of neighbouring locks: the body of a head of hair, which the locks
   * over it only give a surface. It moves with them. Its end is ragged, but nothing above that can be seen through.
   * `pointed` cuts the end into points, for the shader that has no strands to fray it with.
   */
  curtain(across: Lock[], rows: number, strands: number, seed: number, pointed: boolean) {
    const over = Math.round(rows * 0.45);
    const lines = across.map((o) => this.path(o, rows, over).pts);
    if (pointed) for (const [i, p] of lines.entries()) p[rows].lerpVectors(p[rows - 1], p[rows], 1.7 + 0.9 * Math.sin(i * 2.4));
    const cols = lines.length - 1;
    const first = this.at.position.length / 3;
    const [along, wide, n, a] = Array.from({ length: 4 }, () => new THREE.Vector3());
    const c = new THREE.Color();
    lines.forEach((pts, i) => {
      const o = across[i];
      const held = over * (o.held ?? 0.8);
      const root = pts[Math.round(held)];
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const p = pts[j];
        along.subVectors(pts[Math.min(rows, j + 1)], pts[Math.max(0, j - 1)]).normalize();
        wide.subVectors(lines[Math.min(cols, i + 1)][j], lines[Math.max(0, i - 1)][j]);
        n.crossVectors(along, wide).normalize();
        if (n.dot(a.set(p.x, Math.max(0, p.y - SKULL.y), p.z - SKULL.z)) < 0) n.negate();
        if (n.y < -0.15) n.setY(-0.15).normalize();
        const tone = clamp(o.shade * lerp(0.8, 1.12, smooth(0, 0.5, t)) + (o.pale ?? 0) * smooth(0.6, 1, t));
        if (tone < 0.5) c.copy(this.dark).lerp(this.mid, tone * 2);
        else c.copy(this.mid).lerp(this.light, (tone - 0.5) * 2);
        this.at.position.push(p.x, p.y, p.z);
        this.at.normal.push(n.x, n.y, n.z);
        this.at.color.push(c.r, c.g, c.b);
        this.at.aRoot.push(root.x, root.y, root.z);
        // The shader thins a lock out from half way down; here that is only the end of it.
        this.at.aLock.push(
          ((i / cols) * 2 - 1) * strands,
          t < CURTAIN_END ? (t / CURTAIN_END) * 0.5 : 0.5 + ((t - CURTAIN_END) / (1 - CURTAIN_END)) * 0.5,
          seed,
          clamp((j - held) / (rows - held)),
        );
        this.at.aAlong.push(along.x, along.y, along.z);
        if (i && j) {
          const k = first + i * (rows + 1) + j;
          const b = k - rows - 1;
          this.index.push(b - 1, k - 1, b);
          if (!pointed || j < rows) this.index.push(b, k - 1, k);
        }
      }
    });
  }

  /** Hair that hangs beside the face lies on the cheek, not in it. */
  private outside(p: THREE.Vector3): void {
    if (!this.scalp) return;
    const d = new THREE.Vector3();
    for (let k = 0; k < 14; k++) {
      const far = d.subVectors(p, CROWN).length();
      if (far > this.scalp.reach(d.divideScalar(far)) + 0.006) return;
      p.x *= 1.03;
      p.z *= 1.015;
    }
  }

  /** A ribbon along a line of points, `out` being which way is off the head at each; the wind has it from `held` on. */
  lay(pts: THREE.Vector3[], out: THREE.Vector3[], held: number, o: Pick<Lock, 'width' | 'shade' | 'pale' | 'seed' | 'close' | 'blunt'>) {
    const { rows } = this;
    const root = pts[Math.min(rows, Math.round(held))];
    const first = this.at.position.length / 3;
    const along = new THREE.Vector3();
    const across = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    this.first.push(this.at.position.length / 3);
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      along.subVectors(pts[Math.min(rows, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      across.crossVectors(along, out[i]).normalize();
      n.crossVectors(across, along).normalize();
      if (n.dot(out[i]) < 0) n.negate();
      // Hair is lit through, so its underside is never as dark as a solid's: a beard would show a black strap along the jaw.
      if (n.y < -0.15) n.setY(-0.15).normalize();
      const w =
        o.width *
        lerp(0.3, 1, smooth(0, 0.34, t)) *
        (1 - this.point * (1 - 0.8 * (o.blunt ?? 0)) * smooth(this.point > 0.8 ? 0.42 : 0.6, 1, t));
      const free = held >= rows ? 0 : clamp((i - held) / (rows - held));
      // Dark where it grows, light at the ends.
      const s = clamp(
        o.shade * (o.close ? lerp(0.86, 1.06, t) : lerp(0.62, 1.15, smooth(0, 0.45, t))) + (o.pale ?? 0.3) * smooth(0.6, 1, t),
      );
      if (s < 0.5) c.copy(this.dark).lerp(this.mid, s * 2);
      else c.copy(this.mid).lerp(this.light, (s - 0.5) * 2);
      for (let k = -1; k <= 1; k++) {
        const p = pts[i];
        const ridge = k ? 0 : w * 0.12;
        this.at.position.push(
          p.x + across.x * k * w * 0.5 + n.x * ridge,
          p.y + across.y * k * w * 0.5 + n.y * ridge,
          p.z + across.z * k * w * 0.5 + n.z * ridge,
        );
        const m = Math.hypot(1, k * 0.35);
        this.at.normal.push((n.x + across.x * k * 0.35) / m, (n.y + across.y * k * 0.35) / m, (n.z + across.z * k * 0.35) / m);
        this.at.color.push(c.r, c.g, c.b);
        this.at.aRoot.push(root.x, root.y, root.z);
        this.at.aLock.push(k, t, o.seed, free);
        this.at.aAlong.push(along.x, along.y, along.z);
      }
    }
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < 2; k++) {
        const a = first + i * 3 + k;
        this.index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      }
  }

  /** A close mat of hair over a surface: `at(s, t)` with s across the strands and t along them, 0..1. `strands` is how many abreast. */
  sheet(
    cols: number,
    rows: number,
    at: (s: number, t: number, out: THREE.Vector3) => THREE.Vector3,
    strands: number,
    seed: number,
    shade: number,
  ) {
    const first = this.at.position.length / 3;
    const [p, a, b, along, across, n] = Array.from({ length: 6 }, () => new THREE.Vector3());
    const c = new THREE.Color();
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const [s, t] = [i / cols, j / rows];
        at(s, t, p);
        along.subVectors(at(s, Math.min(1, t + 0.04), a), at(s, Math.max(0, t - 0.04), b)).normalize();
        across.subVectors(at(Math.min(1, s + 0.03), t, a), at(Math.max(0, s - 0.03), t, b)).normalize();
        n.crossVectors(along, across).normalize();
        if (n.dot(a.copy(p).sub(SKULL)) < 0) n.negate();
        if (n.y < -0.15) n.setY(-0.15).normalize();
        const tone = clamp(shade * lerp(0.75, 1.1, t));
        if (tone < 0.5) c.copy(this.dark).lerp(this.mid, tone * 2);
        else c.copy(this.mid).lerp(this.light, (tone - 0.5) * 2);
        this.at.position.push(p.x, p.y, p.z);
        this.at.normal.push(n.x, n.y, n.z);
        this.at.color.push(c.r, c.g, c.b);
        this.at.aRoot.push(p.x, p.y, p.z);
        this.at.aLock.push((s * 2 - 1) * strands, t, seed, 0);
        this.at.aAlong.push(along.x, along.y, along.z);
        if (i && j) {
          const k = first + j * (cols + 1) + i;
          const o = k - cols - 1;
          this.index.push(o - 1, k - 1, o, o, k - 1, k);
        }
      }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(this.at)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, k === 'aLock' ? 4 : 3));
    g.setIndex(this.index);
    g.userData.strips = { first: this.first, rows: this.rows } satisfies Strips;
    return g;
  }
}

/** What a beard needs to know of the face it grows on, all from the middle of the face. */
interface BeardFace {
  /** Below the lower lip, and below the nose. */
  under: number;
  nose: number;
  /** How far the innermost hair stands off the skin. */
  off: number;
  /** How far round it goes, and how long it is there beside how long it is in front. */
  back: number;
  side: number;
  /** Where the jaw ends at a turn from straight ahead. */
  edge(lon: number): number;
  round(lon: number, y: number, t: number, out: THREE.Vector3): void;
  /** How far in under the jaw it has turned, 0..1. */
  tuck(lon: number, y: number, t: number): number;
  at(x: number, y: number): number;
}
/** The plain head that the crowd at the pitch still has. */
const OLD_FACE: BeardFace = {
  under: -0.0655,
  nose: -0.0335,
  off: 0.0012,
  back: 1.52,
  side: 0.35,
  edge: () => -0.0985,
  round: (lon, y, t, out) => void skinRound(lon, Math.max(y, -0.062 - 0.012 * smooth(0, 1, t)), out),
  tuck: (_lon, _y, t) => smooth(0.5, 1, t),
  at: skinAt,
};
const faceOf = (skull: Skull): BeardFace => ({
  under: skull.mouth - 0.0125,
  nose: skull.base - 0.0065,
  off: 0.0022,
  back: 1.72,
  side: 0.1,
  edge: (lon) => skull.rim(lon) - 0.004,
  round: (lon, y, _t, out) => {
    const at = Math.max(y, skull.rim(lon) + 0.006);
    const wide = skull.halfWidth(at);
    const [x, z] = [Math.sin(lon), Math.cos(lon)];
    let [a, b] = [0.02, 0.13];
    for (let k = 0; k < 12; k++) {
      const m = (a + b) / 2;
      if (Math.abs(x * m) < wide && z * m < skull.rest(x * m, at)) a = m;
      else b = m;
    }
    out.set(x * a, at, z * a);
  },
  tuck: (lon, y) => smooth(0, 0.035, skull.rim(lon) - y),
  at: (x, y) => skull.rest(x, y),
});

/** A beard from ear to ear and a moustache: mats of hair laid over the jaw, one on another, with ragged ends. Nothing shows between. */
function growBeard(locks: Locks, long: number, low: boolean, skull?: Skull) {
  // The middle of the face, in body space.
  const [Y, Z] = [1.575, 0.034];
  const deep = 0.006 + 0.012 * Math.min(1, long);
  const f = (lon: number) => Math.max(0, Math.cos(lon));
  const face = skull ? faceOf(skull) : OLD_FACE;
  const jaw = (layer: number) => (s: number, t: number, out: THREE.Vector3) => {
    const lon = (s * 2 - 1) * face.back;
    const turn = Math.abs(lon);
    // It starts under the lip, comes round the mouth, and goes up before the ear.
    const top = lerp(face.under, 0.02, smooth(0.2, 1.4, turn)) - 0.004 * layer;
    const y = lerp(top, face.edge(lon) - 0.066 * long * (face.side + (1 - face.side) * f(lon) ** 2) * (1 - 0.13 * layer), t);
    // Past the jaw the skin turns in under it, and the hair goes on down.
    face.round(lon, y, t, out);
    const thick = deep * (0.35 + 0.65 * f(lon)) * smooth(0, 0.45, t) * (1 - 0.16 * layer) + face.off;
    const r = Math.hypot(out.x, out.z) || 1;
    const w = (r * (1 - 0.13 * face.tuck(lon, y, t)) + thick) / r;
    out.set(out.x * w, y, out.z * w);
    return out.set(out.x, out.y + Y, out.z + Z);
  };
  const layers = long <= 0 ? 0 : low ? 1 : 3;
  // The innermost is whole; those over it are ragged at both ends, so that no edge is a line.
  for (let i = layers - 1; i >= 0; i--)
    locks.sheet(low ? 20 : 34, low ? 6 : 11, jaw(i), 9 + i * 2, (i === layers - 1 ? 3.1 : 2.1) + i * 0.17, 0.62 - 0.17 * i);
  // By itself a moustache is thicker, and meets in the middle; with a beard it is only the top of it.
  const alone = long <= 0 ? 1 : 0;
  for (const e of [1, -1])
    locks.sheet(
      low ? 3 : 5,
      low ? 5 : 9,
      (s, t, out) => {
        const x = lerp(0.0015 - 0.0065 * alone, 0.041 - 0.005 * alone, t);
        const tall = (0.0088 + 0.0058 * alone) * (1 - 0.55 * t * t);
        const y = face.nose - 0.006 * t - 0.017 * t * t * t - tall * (s - 0.35);
        const z = face.at(x, y) + face.off + (0.0062 + 0.003 * alone) * Math.sin(Math.PI * clamp(0.12 + s * 0.8)) * Math.sqrt(1 - 0.85 * t);
        // Where the two halves cross, the end of each goes in under the other, or the light would find the edge.
        return out.set(x * e, y + Y, z + Z - 0.004 * smooth(0, -0.004, x));
      },
      1.3,
      2.6 + e * 0.1,
      // Alone against the lip it is the shade under it that gives it its body.
      alone ? 0.16 : 0.66,
    );
  if (!alone || low) return;
  // Over that, the hairs themselves: down from under the nose and out to the ends, each a little its own way.
  const { rows } = locks;
  const hairs = 210;
  const p = new THREE.Vector3();
  for (let i = 0; i < hairs; i++) {
    const r = (k: number) => scatter(i + 900, k);
    const e = i % 2 ? 1 : -1;
    const u = (i + r(1)) / hairs;
    const from = lerp(0.0005, 0.024, u);
    // Combed out to the side, more so the further out it grows.
    const out = lerp(0.003, 0.0125, smooth(0, 0.7, u)) * lerp(0.7, 1.25, r(2));
    const high = face.nose + 0.0035 - 0.0035 * u - 0.0065 * r(3);
    const long = lerp(0.0125, 0.0095, u) * lerp(0.75, 1.15, r(4)) * (1 - 0.35 * r(3));
    const pts: THREE.Vector3[] = [];
    const away: THREE.Vector3[] = [];
    for (let k = 0; k <= rows; k++) {
      const t = k / rows;
      const x = from + out * t ** 1.2;
      const y = high - long * t - 0.004 * smooth(0.016, 0.036, x);
      const off = 0.0062 * Math.sin(Math.PI * clamp(0.16 + 0.62 * t)) * (1 - 0.35 * u) + 0.0012 * r(5);
      p.set(x * e, y, face.at(x, y) + face.off + off);
      pts.push(new THREE.Vector3(p.x, p.y + Y, p.z + Z));
      away.push(new THREE.Vector3(p.x * 4, 0.1, 1).normalize());
    }
    locks.lay(pts, away, rows, {
      width: lerp(0.0007, 0.0015, r(6)),
      shade: 0.1 + 0.4 * r(7) ** 1.5,
      pale: 0.05,
      seed: 1 + 0.9 * r(8),
    });
  }
}

/** Hair that knows the head it is on: it starts at the hairline and goes where it was combed. */
function wearHair(locks: Locks, quality: 'low' | 'medium' | 'high', look: HairLook) {
  const low = quality === 'low';
  const style = look.style ?? (look.long < CROPPED ? 'short' : 'loose');
  const back = look.back ?? 0;
  const many = low ? 0.3 : quality === 'medium' ? 0.62 : 1;
  const wide = low ? 2.1 : quality === 'medium' ? 1.35 : 1;
  const line = (lon: number) => hairline(lon, back);
  const { PI } = Math;
  let id = 0;
  const r = (k: number) => scatter(id, k);
  const tone = () => 0.36 + 0.34 * r(9);
  const put = (from: THREE.Vector3, to: THREE.Vector3, o: Partial<Lock> = {}) => {
    locks.add({
      from,
      to,
      tail: 0,
      width: lerp(0.008, 0.021, r(3) ** 1.6) * wide,
      lift: 0.0012,
      full: 0.0055 + 0.0055 * r(5),
      shade: tone(),
      flick: 0,
      wave: 0,
      pale: 0.18,
      seed: r(12),
      ...o,
    });
    id++;
  };

  if (style === 'short' || style === 'mop') {
    const mop = style === 'mop' ? 1 : 0;
    const N = Math.round((mop ? (low ? 1800 : 2100) : 1250) * many);
    // From everywhere on the head at once, out of a whorl behind the crown.
    const whorl = dir(PI - 0.35, 1.05);
    for (let i = 0; i < N; i++) {
      const lat = Math.asin(lerp(-0.72, look.capped ? 0.5 : 1, (i + 0.5) / N));
      const lon = ((i * 2.39996) % (2 * PI)) - PI;
      const a = Math.abs(lon);
      const over = lat - line(lon);
      if (over < 0.015) {
        id++;
        continue;
      }
      const from = dir(lon, lat);
      const flow = from.clone().sub(whorl);
      flow.addScaledVector(from, -flow.dot(from)).normalize();
      // In front it is combed across; at the sides it lies back a little.
      const front = smooth(1.0, 0.2, a) * smooth(0.2, 0.7, lat);
      const across = new THREE.Vector3(Math.cos(lon), 0, -Math.sin(lon));
      flow.addScaledVector(across, front * (mop ? 0.5 : 1.5));
      flow.addScaledVector(across, Math.sign(lon) * 0.35 * smooth(0.9, 1.3, a) * smooth(0.5, 0.1, lat));
      flow.addScaledVector(across, (r(1) - 0.5) * (0.35 + 0.3 * mop)).normalize();
      const long = (0.28 + 0.2 * r(2)) * (1 + 0.85 * mop) * (0.55 + 0.45 * smooth(-0.3, 0.6, lat)) * Math.min(1.25, 0.75 + look.long * 1.8);
      const to = from.clone().multiplyScalar(Math.cos(long)).addScaledVector(flow, Math.sin(long)).normalize();
      // It stops a finger's breadth past the line, no more; a boy's falls over his forehead.
      const tl = Math.atan2(to.x, to.z);
      const least = line(tl) - (mop ? 0.07 + (0.1 + 0.16 * r(7)) * smooth(1.0, 0.45, Math.abs(tl)) : 0.035);
      const lt = Math.asin(clamp(to.y, -1, 1));
      const end = lt < least ? dir(tl, least) : to;
      if (end.angleTo(from) < 0.07) {
        id++;
        continue;
      }
      put(from, end, {
        close: 0.85 - 0.1 * mop,
        lift: 0.001,
        full: look.capped ? 0.004 : (0.004 + 0.0055 * r(5)) * (1 + 0.7 * mop) * (0.55 + 0.45 * smooth(-0.2, 0.5, lat)),
        width: (mop ? lerp(0.002, 0.0046, r(3) ** 1.3) : lerp(0.0035, 0.0075, r(3))) * wide,
        shade: 0.4 + 0.2 * r(9),
        pale: 0.12 - 0.08 * mop,
        seed: r(12),
      });
    }
    return;
  }

  if (style === 'loose') {
    const part = (q: number, side: number) => dir(0.16 + side * 0.035, lerp(line(0.16) + 0.02, 2.0, q));
    // One wave goes through the whole head of it, a little different from place to place, and the locks go with it.
    const wave = (lon: number) => lon * 2.3 + 1.1 * Math.sin(lon * 3.1 + 0.7);
    const uneven = (lon: number) => 0.55 * Math.sin(lon * 7.3 + 1) + 0.3 * Math.sin(lon * 17.1) + 0.3 * Math.sin(lon * 31.7 + 2);
    const cols = low ? 44 : quality === 'medium' ? 72 : 100;
    const body: Lock[] = [];
    for (let i = 0; i <= cols; i++) {
      const lon = 0.86 + (i / cols) * (2 * PI - 1.72);
      const a = Math.min(lon, 2 * PI - lon);
      const behind = smooth(1.1, 2.9, a);
      const ahead = smooth(1.75, 1.05, a);
      const lump = Math.sin(lon * 13 + 1.5 * Math.sin(lon * 5));
      body.push({
        // It crosses from one side of the parting to the other behind the crown.
        from: part(clamp(behind * 0.95 - 0.03), clamp((PI - lon) * 4, -1, 1)),
        to: dir(lon, lerp(0.08, -0.4, behind) - 0.2),
        drape: ahead,
        // Shorter than the locks, so that the ends anybody sees are theirs, and every other point of its edge is higher.
        tail: (0.078 + 0.03 * ahead + 0.04 * behind + 0.014 * uneven(lon) - (i % 2) * (0.012 + 0.01 * Math.sin(i * 2.7))) * look.long,
        width: 0,
        lift: 0.003,
        full: 0.0085 + 0.002 * lump * (1 - ahead),
        shade: 0.4 + 0.07 * lump,
        flick: 0.2,
        wave: 0.019 * Math.min(1.3, look.long),
        phase: wave(lon),
        pale: 0.08,
        held: 0.86,
        seed: 0,
      });
    }
    locks.curtain(body, low ? 10 : 16, 15, 2.4, low);
    const N = Math.round((low ? 500 : 640) * many);
    for (let i = 0; i < N; i++) {
      const u = (i + 0.8 * r(1)) / N;
      // Where it leaves the head: from the temple round the back to the other.
      const lon = 0.86 + u * (2 * PI - 1.72);
      const a = Math.min(lon, 2 * PI - lon);
      const side = lon < PI ? 1 : -1;
      const behind = smooth(1.1, 2.9, a);
      const from = part(clamp(behind * 0.95 + (r(2) - 0.35) * 0.34), side);
      const ahead = smooth(1.75, 1.05, a);
      put(from, dir(lon + (r(4) - 0.5) * 0.16, lerp(0.08, -0.4, behind) - 0.5 * r(5)), {
        drape: ahead,
        tail: (0.1 + 0.03 * ahead + 0.045 * behind + (low ? 0.052 : 0.075) * r(6)) * look.long,
        width: lerp(low ? 0.0028 : 0.002, 0.0066, r(3) ** 1.4) * wide * (low ? 1.1 : 1),
        lift: 0.006,
        // Fullest over the crown, where it is lifted by what is under it.
        full: 0.014 + 0.011 * r(8) * (1 - 0.3 * ahead) - 0.003 * ahead - (low ? 0.003 : 0),
        shade: low ? 0.36 + 0.2 * r(9) : 0.28 + 0.42 * r(9),
        flick: lerp(-0.3, 0.8, r(10)),
        wave: (0.013 + 0.011 * r(11)) * Math.min(1.3, look.long),
        phase: wave(lon) + 1.1 * (r(7) - 0.5),
        pale: low ? 0.2 : 0.3,
        held: 0.86,
      });
    }
    // The edge beside the face is no sheet: single locks of it fall forward of the rest, a few of them over the cheek.
    for (let i = 0; i < (low ? 18 : 130 * many); i++) {
      const side = i % 2 ? 1 : -1;
      const near = r(1);
      put(part((r(2) - 0.2) * 0.2, side), dir(side * lerp(0.7, 1.12, near) + 0.05 * (r(4) - 0.5), lerp(0.1, -0.3, r(5))), {
        drape: 1,
        tail: (0.07 + 0.08 * r(6)) * look.long,
        width: lerp(low ? 0.0026 : 0.0016, 0.0048, r(3)) * wide,
        lift: 0.0015,
        full: 0.003 + 0.005 * r(8),
        shade: tone(),
        flick: lerp(-0.4, 0.5, r(10)),
        wave: 0.004 + 0.008 * r(11),
        pale: 0.3,
        held: 0.86,
      });
    }
    // What the parting would show: short new hair, lying with the rest.
    for (let i = 0; i < 70 * many; i++) {
      const side = i % 2 ? 1 : -1;
      const lon = 0.16 + side * lerp(0.1, 0.75, r(1));
      put(dir(lon, line(lon) + 0.02), dir(lon + side * 0.35, line(lon) + 0.12 + 0.2 * r(2)), {
        close: 1,
        width: lerp(low ? 0.0026 : 0.0016, 0.004, r(3)) * wide,
        full: 0.004,
        lift: 0.0004,
      });
    }
    // Loose strands that got away.
    for (let i = 0; i < (low ? 0 : 9); i++) {
      const lon = 1.15 + ((i + r(1)) / 9) * (2 * PI - 2.3);
      put(part(0.2 + 0.8 * r(2), lon < PI ? 1 : -1), dir(lon, 0.05 - 0.4 * r(3)), {
        tail: (0.08 + 0.07 * r(4)) * look.long,
        width: 0.002,
        lift: 0.003,
        full: 0.0095 + 0.005 * r(5),
        flick: 0.5,
        wave: 0.012,
        held: 0.6,
        seed: 1 + r(7),
      });
    }
    return;
  }

  // Everything else is drawn back from the hairline to where it is tied.
  const knot = style === 'tail' ? dir(PI, 0.5) : style === 'bun' ? dir(PI, look.front === 'swept' ? 0.78 : 0.2) : dir(PI, -0.42);
  /** A young woman ties hers loosely, parted to one side. */
  const parted = !back && !look.capped && (style === 'tail' || style === 'bun');
  for (let layer = 0; layer < 2; layer++) {
    const N = Math.round((layer ? 175 : 80) * many);
    for (let i = 0; i < N; i++) {
      const lon = ((i + 0.8 * r(1)) / N) * 2 * PI - PI;
      // What is parted lies over the front ones, so they would never be seen.
      if ((style === 'swept' && Math.abs(lon) > 1.35) || (parted && layer && Math.abs(lon) < 1.2)) {
        id++;
        continue;
      }
      // From the line itself, and from further up so that there is no end of them to see.
      const up = i % 3 ? 0.02 + 0.05 * r(2) : 0.12 + 0.75 * r(2);
      const from = dir(lon, Math.min(1.35, line(lon) + up));
      const to = knot.clone().addScaledVector(dir(lon, 0), 0.05).normalize();
      // Under a scarf it goes only as far as is covered, or it would come out through the back.
      if (style === 'swept') tucked(from, to);
      if (from.angleTo(to) < 0.2) {
        id++;
        continue;
      }
      put(from, to, {
        width: (layer ? lerp(0.008, 0.02, r(3)) : 0.034) * wide,
        lift: (0.0006 + 0.0012 * layer) * (look.capped ? 0.5 : 1),
        full: (0.0035 + layer * (0.0035 + 0.006 * r(5))) * (look.capped ? 0.3 : 1) * (style === 'swept' ? (low ? 0.7 : 1.6) : 1),
        // Under a scarf its ends lie flat, or they would come through at the edge.
        close: style === 'swept' ? 1 : 0,
        shade: layer ? tone() : 0.18,
        pale: 0.1,
      });
    }
  }
  // Down over the temples and back over the tops of the ears.
  for (let i = 0; i < (parted ? (low ? 130 : 330) * many : 0); i++) {
    const side = i % 2 ? 1 : -1;
    const q = r(1) ** 1.3;
    // With a fringe it comes from behind that; otherwise from the parting, well over to one side.
    const at = look.front === 'swept' ? 0.42 : 0.12;
    const from = dir(at + side * 0.03, lerp(line(at) + (look.front === 'fringe' ? 0.28 : 0.03), 1.9, q * 0.62));
    const to = dir(side * lerp(1.62, 2.35, clamp(q + 0.25 * (r(2) - 0.5))), lerp(0.02, 0.3, clamp(q + 0.3 * (r(4) - 0.5))));
    put(from, to, {
      width: lerp(0.0032, 0.011, r(3) ** 1.3) * wide,
      lift: 0.0016,
      full: 0.01 + 0.012 * r(5) + 0.007 * q,
      // Its ends go in with the rest, or the light would come through under them.
      close: 0.6,
      shade: 0.24 + 0.44 * r(9),
      pale: 0.14,
    });
  }
  if (parted) overForehead(put, line, look.front ?? 'swept', low ? 0.24 : many, wide, r, low ? 0.003 : 0);
  // Fine hair from the very line, thick enough that no skin shows behind it.
  for (let i = 0; i < (low ? 40 : 170 * many); i++) {
    const lon = lerp(-1.25, 1.25, (i + r(1)) / (low ? 40 : 170 * many));
    const from = dir(lon, line(lon) + 0.004 + 0.05 * r(2) + 0.012 * Math.sin(lon * 9 + 2) + 0.008 * Math.sin(lon * 23));
    const to = knot.clone().addScaledVector(dir(lon, 0), 0.05).normalize();
    to.lerp(from, 0.65 - 0.2 * r(4)).normalize();
    if (style === 'swept') tucked(from, to);
    put(from, to, {
      close: 1,
      width: lerp(0.003, 0.0075, r(3)) * wide,
      lift: 0.0004,
      full: look.capped ? 0.0012 : 0.0028,
      shade: 0.3 + 0.2 * r(9),
      pale: 0,
    });
  }
  // Short hair at the edges, too short for the pins: it lies back with the rest and only softens the line.
  // Not under a scarf, which holds the rest so flat that only the tips of these would come up through the skin.
  for (let i = 0; i < (low || style === 'swept' ? 0 : 260 * many); i++) {
    const lon = (i % 2 ? 1 : -1) * lerp(0.02, 1.2, r(1));
    const from = dir(lon, line(lon) - 0.075 * r(4) ** 1.8);
    const to = from
      .clone()
      .lerp(knot, 0.12 + 0.12 * r(2))
      .normalize();
    if (style === 'swept') tucked(from, to);
    put(from, to, {
      close: 1,
      width: lerp(low ? 0.0022 : 0.0007, low ? 0.0032 : 0.0019, r(3)) * wide,
      lift: 0.0011,
      full: 0.0028,
      shade: 0.4 + 0.3 * r(9),
      pale: 0.1,
    });
  }
  // And a few wisps that have come down before the ears.
  for (let i = 0; i < (low || style === 'swept' ? 0 : parted ? 26 : 14); i++) {
    const side = i % 2 ? 1 : -1;
    const lon = side * lerp(parted ? 0.98 : 1.08, 1.3, r(1));
    put(dir(lon, line(lon) + 0.06), dir(lon + side * 0.04, line(lon) - 0.12 - 0.1 * r(4)), {
      drape: 1,
      tail: parted ? 0.015 + 0.085 * r(6) ** 2 : 0.03 + 0.04 * r(6),
      width: (parted ? lerp(0.0007, 0.0016, r(3)) : 0.002) * wide,
      full: 0.003,
      flick: parted ? lerp(-0.2, 0.7, r(7)) : 0.3,
      wave: 0.005,
      pale: 0.25,
    });
  }
  const rows = low ? 6 : 12;
  const tie = locksAt(locks, knot, 0.012);
  const away = knot.clone();
  const V = THREE.Vector3;
  if (style === 'bun') {
    // Wound round and round and pinned.
    const [e1, e2] = [new V(1, 0, 0), new V(0, 1, 0).addScaledVector(away, -away.y).normalize()];
    const N = Math.round(64 * many) + 8;
    // Pinned up high, it is a bigger one, and looser.
    const big = look.front === 'swept' ? 1.3 : 1;
    for (let i = 0; i < N; i++) {
      const start = i * 2.39996;
      // From the outside in, evenly, so that nobody sees daylight through it.
      const ring = (0.0025 + 0.0365 * Math.sqrt((i + 0.5) / N)) * big;
      const pts: THREE.Vector3[] = [];
      const out: THREE.Vector3[] = [];
      for (let k = 0; k <= rows; k++) {
        const a = start + (k / rows) * 2.3;
        const w = ring * (1 + 0.09 * Math.sin(a * 2 + i));
        const o = new V().addScaledVector(e1, Math.cos(a) * w).addScaledVector(e2, Math.sin(a) * w * 0.92);
        const high = big * (0.03 * Math.sqrt(Math.max(0.05, 1 - (ring / 0.042 / big) ** 2)) + 0.004 * r(4));
        pts.push(
          tie
            .clone()
            .add(o)
            .addScaledVector(away, high - 0.004),
        );
        out.push(
          o
            .clone()
            .multiplyScalar(1 / 0.042)
            .addScaledVector(away, high / 0.03)
            .normalize(),
        );
      }
      locks.lay(pts, out, rows, { width: lerp(0.011, 0.019, r(3)) * wide, shade: tone(), pale: 0.1, seed: r(12) - 1 });
      id++;
    }
  } else if (style === 'tail') {
    const N = Math.round(95 * many) + 6;
    for (let i = 0; i < N; i++) {
      const a = r(1) * 2 * PI;
      const w = Math.sqrt(r(2));
      const long = 0.2 * look.long * (0.75 + 0.35 * r(6));
      const pts: THREE.Vector3[] = [];
      const out: THREE.Vector3[] = [];
      for (let k = 0; k <= rows; k++) {
        const t = k / rows;
        const full = (0.006 + 0.021 * Math.sin(Math.min(1, t * 1.7) * 1.75)) * w;
        const p = tie.clone();
        p.z -= 0.042 * Math.sin(Math.min(1, t * 2.4) * PI * 0.5) - 0.012 * t;
        p.y += 0.012 * Math.sin(Math.min(1, t * 3) * PI) - long * t ** 1.35;
        p.x += Math.cos(a) * full + 0.006 * Math.sin(t * 5 + i) * t;
        p.z += Math.sin(a) * full * 0.8;
        pts.push(p);
        out.push(new V(Math.cos(a), 0.15, Math.sin(a) - 0.4).normalize());
      }
      locks.lay(pts, out, rows * 0.12, {
        width: lerp(0.008, 0.017, r(3)) * wide,
        shade: tone(),
        pale: 0.3,
        seed: r(12),
      });
      id++;
    }
  } else if (style === 'plait') {
    const N = Math.round(11 * Math.max(0.5, many));
    // Three strands over and under, brought round over the shoulder; it lies on her and doesn't blow about.
    const PARTS = low ? 3 : 5;
    const track = (t: number, out: THREE.Vector3) =>
      out.set(lerp(0.004, 0.092, smooth(0, 0.42, t)), tie.y - 0.02 - 0.27 * t, lerp(tie.z - 0.012, 0.07, smooth(0.1, 0.75, t)));
    for (let s = 0; s < 3; s++)
      for (let q = 0; q < PARTS; q++)
        for (let i = 0; i < N; i++) {
          const pts: THREE.Vector3[] = [];
          const out: THREE.Vector3[] = [];
          const a = ((i + r(1)) / N) * 2 * PI;
          for (let k = 0; k <= rows; k++) {
            const t = (q + k / rows) / PARTS;
            const p = track(t, new V());
            const ahead = track(Math.min(1, t + 0.02), new V())
              .sub(p)
              .normalize();
            const sideways = new V().crossVectors(ahead, new V(p.x, 0, p.z).normalize()).normalize();
            const off = new V().crossVectors(sideways, ahead).normalize();
            if (off.dot(new V(p.x, 0, p.z)) < 0) off.negate();
            const f = t * 38 + (s * 2 * PI) / 3;
            const slim = 1 - 0.35 * t;
            p.addScaledVector(sideways, Math.sin(f) * 0.0105 * slim).addScaledVector(off, Math.sin(2 * f) * 0.0052 * slim);
            const n = new V().addScaledVector(sideways, Math.cos(a)).addScaledVector(off, Math.sin(a));
            pts.push(p.addScaledVector(n, 0.0078 * slim));
            out.push(n);
          }
          // Whole along its length: its ends are hidden in the next one's beginning.
          locks.lay(pts, out, rows, {
            width: 0.0085 * wide,
            shade: tone(),
            pale: 0,
            seed: 1 + r(12),
          });
          id++;
        }
  }
}
/** What comes down over the forehead of hair that is tied behind, and beside the face: no edge of it is a line. */
function overForehead(
  put: (from: THREE.Vector3, to: THREE.Vector3, o: Partial<Lock>) => void,
  line: (lon: number) => number,
  front: 'fringe' | 'swept',
  many: number,
  wide: number,
  r: (k: number) => number,
  /** The narrowest one that can still be drawn as a line and not as a row of dots. */
  least: number,
): void {
  const common = () => ({
    drape: 1,
    held: 0.9,
    lift: 0.004,
    shade: 0.22 + 0.4 * r(9),
    pale: 0.04,
    seed: r(12),
  });
  const N = Math.round((front === 'fringe' ? 240 : 150) * many);
  for (let i = 0; i < N; i++) {
    const u = (i + r(1)) / N;
    if (front === 'fringe') {
      // Longest at the temples, thin in places, and combed a little to one side.
      const lon = lerp(-0.98, 0.98, u);
      const gap = 0.5 + 0.5 * Math.sin(lon * 21 + 2 * Math.sin(lon * 7));
      const temple = smooth(0.6, 0.98, Math.abs(lon));
      // Every fourth is broad and lies under the others, so that they have hair behind them and not skin.
      const under = i % 4 === 0;
      const stray = i % 16 === 5;
      put(dir(lon * 0.42, 1.14 + 0.32 * r(2)), dir(lon + 0.07 + 0.06 * (r(4) - 0.5), line(lon) - 0.13 - 0.05 * r(5) - 0.02 * gap), {
        ...common(),
        lift: 0.0005,
        tail: 0.019 + (under ? 0 : 0.005 * r(6)) + 0.003 * gap + 0.028 * temple * r(7) + (stray ? 0.009 * r(10) : 0),
        width: Math.max(least, (under ? 0.0135 : stray ? 0.0009 : lerp(0.0018, 0.0062, r(3) ** 1.3)) * wide),
        full: under ? 0.006 : 0.008 + 0.007 * r(8),
        shade: under ? 0.2 + 0.1 * r(9) : 0.24 + 0.36 * r(9),
        blunt: stray ? 0 : 1 - temple,
        flick: 0.15,
        wave: stray ? 0.005 : 0.0015,
      });
    } else {
      // From the parting it goes across the brow and falls in a curve over either temple, most of it on the far side.
      if (i % 5 < 2) {
        // The front of it: lower and lower across the brow, the further it is from the parting.
        const q = clamp(u + 0.35 * (r(4) - 0.5));
        const lon = lerp(0.12, -0.92, q);
        put(dir(0.42, line(0.42) + 0.03 + 0.2 * r(2)), dir(lon, line(lon) + 0.03 - (0.08 + 0.34 * r(5) ** 1.4) * smooth(-0.1, 0.8, q)), {
          ...common(),
          tail: 0.004 + 0.03 * q * r(6),
          width: Math.max(least, lerp(0.0011, 0.0042, r(3) ** 1.3) * wide),
          full: 0.007 + 0.009 * r(8),
          flick: 0.8,
          drape: 0.6,
          wave: 0.003,
        });
        continue;
      }
      const over = i % 3 ? -1 : 1;
      const lon = over * lerp(0.6, 1.3, clamp(u + 0.3 * (r(4) - 0.5)));
      put(dir(0.4 + 0.03 * over, lerp(line(0.4) + 0.05, 1.25, u * 0.6 + 0.12 * r(2))), dir(lon, line(lon) + 0.1 - 0.1 * r(5)), {
        ...common(),
        tail: 0.016 + 0.034 * u + 0.016 * r(6),
        width: Math.max(least, lerp(0.0014, 0.0056, r(3) ** 1.3) * wide),
        full: 0.009 + 0.011 * r(8),
        flick: 0.9,
        drape: 0.75,
        wave: 0.003,
      });
    }
  }
  // Strands that have come down before the ears, one or two of them as far as the jaw.
  const swept = front === 'swept';
  for (let i = 0; i < 130 * many; i++) {
    const side = i % 2 ? 1 : -1;
    const lon = side * lerp(1.0, 1.34, r(1));
    put(dir(side * 0.5, 0.95 + 0.25 * r(2)), dir(lon, lerp(0.06, -0.12, r(5))), {
      ...common(),
      tail: swept ? 0.045 + 0.125 * r(6) ** 1.1 : 0.022 + 0.07 * r(6) ** 1.3,
      width: Math.max(least, (swept ? lerp(0.0014, 0.0052, r(3)) : lerp(0.0009, 0.0038, r(3))) * wide),
      full: 0.007 + 0.008 * r(8),
      flick: lerp(-0.3, 0.6, r(10)),
      wave: 0.005 + 0.006 * r(11),
    });
  }
}
/** Shortens the way from one direction to another so that it ends just inside the edge of a headscarf. */
function tucked(from: THREE.Vector3, to: THREE.Vector3): void {
  const end = to.clone();
  let [a, b] = [0, 1];
  for (let k = 0; k < 9; k++) {
    const m = (a + b) / 2;
    if (to.copy(from).lerp(end, m).normalize().z > 0.14) a = m;
    else b = m;
  }
  to.copy(from).lerp(end, a).normalize();
}
/** A point standing `high` off the head in a direction. */
function locksAt(locks: Locks, d: THREE.Vector3, high: number): THREE.Vector3 {
  return d
    .clone()
    .multiplyScalar(locks.reach(d) + high)
    .add(CROWN);
}

/** A head of hair, parted a little to one side, swept back from the face and thick behind. */
export function growHair(quality: 'low' | 'medium' | 'high', look: HairLook = COPPER, skull?: Skull): Hair {
  const low = quality === 'low';
  if (skull) {
    const short = (look.style ?? (look.long < CROPPED ? 'short' : 'loose')) === 'short' || look.style === 'mop';
    const locks = new Locks(look, low || short ? 6 : 12, new Scalp(skull), low && !short ? 0.94 : 0.72);
    wearHair(locks, quality, look);
    if (look.beard > 0 || look.moustache) growBeard(locks, look.beard, low, skull);
    // Of a long lock only the first centimetre is where it comes out of the skin.
    return finish(locks, quality, true, short ? 0.2 : 0.05);
  }
  const locks = new Locks(look, low ? 6 : 12);
  const wide = low ? 2.4 : quality === 'medium' ? 1.3 : 1;
  /** Along the parting, 0 at the hairline .. 1 at the crown. */
  const parting = (q: number, side: number) => {
    const a = lerp(0.98, 2.15, q);
    return new THREE.Vector3(0.17 * (1 - 0.5 * q) + side * 0.05, Math.sin(a), Math.cos(a)).normalize();
  };
  const long = look.long;
  // Cut short, it follows the head down to the nape and ends there; longer, it leaves the head and hangs.
  const crop = long < CROPPED ? 1 : 0;
  const n = low ? 38 : quality === 'medium' ? 120 : 190;
  // An under layer, close and dark, that no skull shows through; then the locks that are seen, of all widths.
  for (let layer = 0; layer < 2; layer++) {
    const m = layer ? n : Math.round(n * (low ? 0.7 : 0.4));
    for (let i = 0; i < m; i++) {
      const id = i + layer * 100;
      const u = (i + 0.8 * scatter(id, 1)) / m;
      const lon = 1.12 + u * (Math.PI * 2 - 2.24);
      const back = 0.5 - 0.5 * Math.cos(lon);
      const side = Math.sin(lon) > 0 ? 1 : -1;
      // Trimmed round the ears.
      const over = 0.42 * Math.exp(-(((Math.min(lon, Math.PI * 2 - lon) - 1.62) / 0.24) ** 2));
      const from = look.capped
        ? dir(lon, 0.5 - layer * 0.05)
        : parting(clamp(smooth(0.12, 0.62, back) * 0.9 + (scatter(id, 2) - 0.4) * 0.45), side);
      const thick = scatter(id, 3) ** 2;
      const width = (layer ? lerp(0.009, 0.026, thick) : low ? 0.022 : 0.046) * wide;
      locks.add({
        from,
        to: dir(
          lon + (scatter(id, 4) - 0.5) * 0.3,
          -0.1 - (0.38 + 0.36 * crop) * back - (0.16 + 0.1 * crop) * scatter(id, 5) + over * crop,
        ),
        tail: (layer ? 0.07 + 0.06 * back + 0.075 * scatter(id, 6) : 0.085 + 0.05 * back) * long,
        width,
        lift: 0.002 + layer * (0.003 + 0.005 * ((i * 0.618) % 1)),
        full: look.capped ? 0.006 + layer * 0.006 : 0.01 + layer * (0.003 + 0.011 * ((i * 0.618) % 1)) * (0.45 + 0.55 * Math.min(1, long)),
        shade: layer ? 0.4 + 0.3 * scatter(id, 9) : 0.16,
        flick: layer ? lerp(-0.25, 1.1, scatter(id, 10)) * (1 - crop) : 0,
        close: crop,
        wave: (layer ? 0.007 + 0.012 * scatter(id, 11) : 0.006) * Math.min(1, long),
        // Cut short, it has no bleached ends.
        pale: 0.3 * Math.min(1, long * 2),
        seed: scatter(id, 12),
      });
    }
  }
  // A fringe swept across from the parting.
  const f = look.fringe ? (low ? 15 : 36) : 0;
  for (let i = 0; i < f; i++) {
    const u = i / (f - 1);
    const id = i + 200;
    const lon = lerp(-1.12, 1.05, u);
    // It falls to either side of the parting, a little at first and more further out.
    const part = smooth(-0.25, 0.65, lon) * 2 - 1;
    locks.add({
      from: look.capped ? dir(lon * 0.8, 0.95) : parting(0.02 + 0.3 * scatter(id, 1), part),
      to: dir(lon + (part > 0 ? 0.1 : 0.16) * part, 0.5 - 0.2 * Math.abs(u - 0.6) - 0.1 * scatter(id, 2)),
      tail: 0.012 + 0.04 * scatter(id, 3) + 0.026 * smooth(0.35, 0.5, Math.abs(u - 0.5)) * Math.min(1, long),
      width: low ? lerp(0.026, 0.046, scatter(id, 4)) : lerp(0.009, 0.019, scatter(id, 4)),
      lift: 0.006,
      full: 0.014 + 0.006 * scatter(id, 5),
      shade: 0.33 + 0.24 * scatter(id, 6),
      flick: 0.7,
      wave: 0.004,
      seed: scatter(id, 7),
    });
  }
  // Fine hair along the hairline, shorter and lighter, so that the forehead doesn't end at an edge.
  const down = low || !look.fringe ? 0 : quality === 'medium' ? 18 : 30;
  for (let i = 0; i < down; i++) {
    const id = i + 420;
    // Most of it where the parting would show skin.
    const lon = i % 3 ? lerp(-0.22, 0.6, (i + scatter(id, 1)) / down) : lerp(-0.95, 0.95, (i + scatter(id, 1)) / down);
    locks.add({
      from: look.capped ? dir(lon * 0.9, 0.95) : parting(0.24 * scatter(id, 2), clamp((lon - 0.2) * 2.5, -1, 1)),
      to: dir(lon + (scatter(id, 3) - 0.5) * 0.3, 0.74 - 0.3 * scatter(id, 4) ** 1.5),
      tail: 0.004 + 0.016 * scatter(id, 5),
      width: lerp(0.0045, 0.0095, scatter(id, 6)) * (quality === 'medium' ? 1.3 : 1),
      lift: 0.005,
      full: 0.0095 + 0.004 * scatter(id, 7),
      shade: 0.4 + 0.26 * scatter(id, 8),
      flick: 0.4,
      wave: 0.004,
      seed: scatter(id, 9),
    });
  }
  // Loose strands that got away.
  const stray = look.capped || long < 0.5 ? 0 : low ? 0 : 22;
  for (let i = 0; i < stray; i++) {
    const id = i + 300;
    const lon = 1.35 + ((i + scatter(id, 1)) / stray) * (Math.PI * 2 - 2.7);
    locks.add({
      from: parting(0.3 + 0.7 * scatter(id, 2), Math.sin(lon) > 0 ? 1 : -1),
      to: dir(lon, 0.15 - 0.5 * scatter(id, 3)),
      tail: 0.07 + 0.08 * scatter(id, 4),
      width: 0.0075,
      lift: 0.004,
      full: 0.02 + 0.01 * scatter(id, 5),
      shade: 0.5 + 0.25 * scatter(id, 6),
      flick: 0.6,
      wave: 0.012,
      held: 0.6,
      seed: 1 + scatter(id, 7),
    });
  }
  if (look.beard > 0) growBeard(locks, look.beard, low);
  return finish(locks, quality);
}

function finish(locks: Locks, quality: 'low' | 'medium' | 'high', real = false, root = 0.1): Hair {
  const sizes = real ? '#define REAL\n#define REACH 0.165' : '#define REACH 0.2';
  const low = quality === 'low';
  // Four samples to a pixel let a tip finer than a pixel cover part of it.
  const soft = quality === 'high';
  const pull = { value: new THREE.Vector3(0, -1, 0) };
  const time = { value: 0 };
  const puff = { value: 0 };
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    side: THREE.DoubleSide,
    alphaToCoverage: soft,
  });
  const move = (s: THREE.WebGLProgramParametersWithUniforms) => {
    s.uniforms.uPull = pull;
    s.uniforms.uTime = time;
    s.uniforms.uPuff = puff;
    s.uniforms.uSoak = SOAK;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${sizes}\n${SWAY}`).replace(
      '#include <begin_vertex>',
      `vec3 swayed = normal;
      vec3 running = aAlong;
      vec3 transformed = sway(position, swayed, running);
      float tash = smoothstep(0.085, 0.105, position.z) * smoothstep(1.56, 1.545, position.y);
      transformed += vec3(0.0, 0.45, 1.0) * max(uPuff, 0.0) * (0.0025 + 0.11 * abs(position.x)) * tash;
      transformed += vec3(0.12 * sign(position.x), 0.3, -0.06) * max(-uPuff, 0.0) * abs(position.x) * smoothstep(0.004, 0.026, abs(position.x)) * tash;
      vAlong = normalize(normalMatrix * running);
      vLock = aLock;`,
    );
  };
  m.onBeforeCompile = (s) => {
    move(s);
    s.vertexShader = s.vertexShader.replace(
      '#include <beginnormal_vertex>',
      'vec3 objectNormal = normal;\nvec3 runs = aAlong;\nsway(position, objectNormal, runs);',
    );
    s.fragmentShader = steady(s.fragmentShader)
      .replace(
        '#include <common>',
        `#include <common>\n#define ROOT ${root.toFixed(3)}\n${real ? '#define REAL\n' : ''}${root > 0.1 ? '#define CUT\n' : ''}${low ? '#define PLAIN' : soft ? '#define SOFT' : ''}\n${STRANDS}`,
      )
      .replace(
        '#include <alphamap_fragment>',
        '#include <alphamap_fragment>\nhairRim = 1.0 - abs(dot(normalize(vNormal + vec3(0.0, 1e-5, 0.0)), normalize(vViewPosition)));\nstrands(diffuseColor.rgb);\ndiffuseColor.a = hairCover;',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(vNormal + vec3(0.0, 1e-5, 0.0));\nnormal = comb(normal);',
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.4, uSoak);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SHEEN}`);
    moonlit(s, 0.25);
  };
  m.customProgramCacheKey = () => 'keeper-hair' + (low ? '-plain' : soft ? '-soft' : '') + (real ? '-real' : '') + root;
  const mesh = new THREE.Mesh(locks.geometry(), m);
  const depth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
  });
  depth.onBeforeCompile = move;
  depth.customProgramCacheKey = () => 'keeper-hair-depth' + (real ? '-real' : '');
  mesh.customDepthMaterial = depth;
  mesh.castShadow = !low;
  mesh.frustumCulled = false;
  return { mesh, pull, time, puff };
}

/** Swings the loose part of a lock about the point where it leaves the head, more towards its end, and turns the normal with it. */
const SWAY = /* glsl */ `
attribute vec3 aRoot, aAlong; attribute vec4 aLock;
uniform vec3 uPull; uniform float uTime, uSoak, uPuff;
varying vec4 vLock; varying vec3 vAlong;
vec3 clear(vec3 q, vec3 middle, vec3 size) {
  vec3 e = (q - middle) / size;
  float r = length(e);
  return r < 1.0 ? middle + e / max(r, 0.15) * size : q;
}
vec3 turned(vec3 v, vec3 axis, float c) { return v * c + cross(axis, v) + axis * dot(axis, v) / (1.0 + max(c, -0.9)); }
vec3 sway(vec3 p, inout vec3 n, inout vec3 along) {
  float free = aLock.w;
  if (free <= 0.0) return p;
  vec3 d = p - aRoot;
  float len = length(d) + 1e-5;
  d /= len;
  float f = aLock.z * 40.0;
  float s = length(uPull);
  vec3 lean = uPull - vec3(0.0, -1.0, 0.0);
  // Locks beside the face blow back and out, never across her mouth.
  float front = smoothstep(-0.02, 0.05, aRoot.z);
  // Full of water it is heavy, and takes a real wind to lift.
  lean *= 1.0 - uSoak * mix(0.7, 0.25, smoothstep(0.4, 1.3, length(lean)));
  lean.z -= front * max(lean.z, 0.0);
  if (lean.x * aRoot.x < 0.0) lean.x *= 1.0 - 0.9 * front;
  float give = 0.75 + 0.5 * fract(aLock.z * 7.3);
  // The body of the hair stays under the locks when the wind has them up, and does not rise all in one piece.
  if (aLock.z > 2.0 && aLock.z < 3.0) {
    give = 0.62 + 0.09 * sin(aLock.x * 0.7) + 0.05 * sin(aLock.x * 1.9);
    f = aLock.x * 0.35;
  }
  // A ripple runs down each lock, faster and wider in more wind.
  float beat = uTime * (4.0 + 3.0 * s) - free * 4.0 + f;
  float loose = (0.04 + 0.13 * clamp(length(lean), 0.0, 1.6)) * (1.0 - 0.45 * uSoak);
  // What stood out from the head comes down against it.
  vec3 o = normalize(d + lean * free * (1.75 - 0.45 * free) * give + vec3(0.0, -0.45 * uSoak * free, 0.0)
    + loose * free * vec3(sin(beat), 0.7 * sin(beat * 1.31 + f), cos(beat * 0.87 + f * 2.0)));
  vec3 axis = cross(d, o);
  float c = dot(d, o);
  n = turned(n, axis, c);
  along = turned(along, axis, c);
  vec3 q = aRoot + o * len;
  // Never through the head, and over the collar and the hood, not into them.
  #ifdef REAL
  q = clear(q, vec3(0.0, 1.6, -0.014), vec3(0.0845, 0.106, 0.1));
  #else
  q = clear(q, vec3(0.0, 1.594, -0.006), vec3(0.103, 0.119, 0.113));
  #endif
  #ifdef REAL
  // The locks lie over the body of the hair, and that lies over the edge of the collar.
  float over = aLock.z < 2.0 ? 0.021 : 0.014;
  return clear(q, vec3(0.0, 1.35, -0.045), vec3(REACH, 0.121, 0.15) + over);
  #else
  return clear(q, vec3(0.0, 1.35, -0.045), vec3(REACH, 0.115, 0.15));
  #endif
}`;

const STRANDS = /* glsl */ `
varying vec4 vLock; varying vec3 vAlong;
uniform float uSoak;
float hairHash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float hairNoise(float x) { float i = floor(x); float f = fract(x); return mix(hairHash(i), hairHash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
float hairStrand, hairCover = 1.0, hairRim = 0.0;
void strands(inout vec3 colour) {
  float x = vLock.x * 0.5 + 0.5;
  float id = floor(vLock.z * 977.0);
  float bend = x + 0.05 * sin(vLock.y * 9.0 + id);
  // Fades to an even tone as strands become finer than the pixels.
  float fine = clamp(1.6 - fwidth(bend) * 13.0, 0.0, 1.0);
  float thick = hairNoise(bend * 6.0 + id);
  float thin = hairNoise(bend * 17.0 + id * 1.7);
  hairStrand = mix(0.5, thick * 0.45 + thin * 0.55, fine);
  #if !defined(PLAIN) && !defined(CUT)
  // Near enough, every strand is made of finer ones.
  float finest = clamp(1.5 - fwidth(bend) * 30.0, 0.0, 1.0);
  hairStrand = clamp(hairStrand + finest * 0.75 * (hairNoise(bend * 44.0 + id * 3.1 + 0.7 * sin(vLock.y * 5.0 + id)) - 0.5), 0.0, 1.0);
  #endif
  // A mat has no edges of its own.
  bool mat = vLock.z > 2.0;
  float edge = mat ? 0.0 : abs(vLock.x);
  #ifdef CUT
  // Cut short, no lock has a shape of its own.
  colour *= mix(0.7, 1.2, hairStrand);
  #else
  colour *= mix(0.58, 1.3, hairStrand) * (1.0 - 0.38 * edge * edge * (1.0 - vLock.w * 0.6));
  #endif
  colour *= mix(vec3(1.0), vec3(0.42, 0.36, 0.34), uSoak);
  #ifndef PLAIN
  // Every strand thins to its own tip, and the edges come apart where the lock hangs free.
  // A single loose strand (seed over 1) stays whole, and so does the mat under a beard.
  float cover = 1.0;
  // Wet, the ends run together into points, with gaps between one rope and the next.
  float rope = uSoak * smoothstep(0.15, 0.7, vLock.y) * vLock.w;
  float many = clamp(1.5 - fwidth(bend) * 11.0, 0.0, 1.0);
  float hangs = smoothstep(0.15, 0.5, vLock.w);
  float strand = hairNoise(bend * 21.0 + id * 2.3) * 0.7 + hairNoise(bend * 9.0 + id) * 0.3;
  #ifndef CUT
  strand = mix(strand, hairNoise(bend * 38.0 + id * 1.9), 0.45 * finest * hangs);
  #endif
  if (vLock.z < 1.0 || (mat && vLock.z < 3.0)) {
    #ifdef CUT
    float gone = smoothstep(0.62, 1.0, vLock.y + 0.1 * (hairNoise(bend * 5.0 + id) - 0.5));
    #else
    // Hair that hangs free is never all one length: it thins out over the last third.
    float gone = smoothstep(mix(0.62, 0.5, hangs), 1.0, vLock.y + mix(0.1, 0.22, hangs) * (hairNoise(bend * 5.0 + id) - 0.5));
    #endif
    // It comes out of the skin strand by strand as well.
    gone = max(gone, 1.0 - smoothstep(0.0, mat ? 0.13 : ROOT, vLock.y + (mat ? 0.0 : 0.5 * ROOT * hairNoise(bend * 14.0 + id))));
    // Seen from too far to tell one from the next, they are a haze that gets thinner.
    cover = mix(1.0 - gone, smoothstep(-0.12, 0.12, strand - gone * 1.12 + 0.06), many);
  }
  if (vLock.z < 1.0) {
    float rim = 1.0 - 0.45 * rope - 0.45 * vLock.w * hairNoise(vLock.y * 7.0 + id + vLock.x);
    cover *= 1.0 - smoothstep(-0.06, 0.06, edge - rim);
  }
  // Not a bun (seed under 0), which has more hair behind every side of it.
  if (vLock.z < 1.0 && vLock.z >= 0.0) {
    // Seen edge on, a lock is only the few hairs at its side, with the sky between them.
    cover *= smoothstep(-0.14, 0.14, mix(0.5, strand, many) - 0.62 * hangs * smoothstep(0.62, 1.0, hairRim));
  }
  hairCover = cover;
  #ifdef SOFT
  if (cover < 0.03) discard;
  #else
  if (cover < 0.5) discard;
  #endif
#endif
}
vec3 comb(vec3 n) {
  vec3 side = cross(n, vAlong);
  return normalize(n + side * (hairStrand - 0.5) * 0.5);
}`;

/** Light along the strands instead of off a surface, and red light coming through the edges against the sun. */
const SHEEN = /* glsl */ `
#ifdef REAL
// The sky slides off a sheet of cloth; between hairs most of it is lost.
reflectedLight.indirectSpecular *= 0.3;
reflectedLight.directSpecular *= 0.35;
#endif
#ifndef PLAIN
// A bright sky behind it comes through where it is thinnest.
reflectedLight.indirectDiffuse *= 1.0 + 1.3 * pow(hairRim, 4.0);
#endif
#if NUM_DIR_LIGHTS > 0
{
  // Grey hair stays grey under a red sky, as skin stays skin: see FLESH in fabric.ts.
  vec3 own = max(material.diffuseColor, vec3(1e-3)), lit = directionalLights[0].color;
  float hue = 0.6 * smoothstep(0.35, 0.85, 1.0 - min(lit.b, lit.g) / max(max(lit.r, lit.g), 1e-4));
  vec3 e = reflectedLight.directDiffuse / own, i = reflectedLight.indirectDiffuse / own;
  reflectedLight.directDiffuse = own * mix(e, 1.2 * vec3(dot(e, vec3(0.3, 0.6, 0.1))), hue);
  reflectedLight.indirectDiffuse = own * mix(i, 1.2 * vec3(dot(i, vec3(0.3, 0.6, 0.1))), hue);
}
#endif
#if defined( PLAIN ) && NUM_DIR_LIGHTS > 0
reflectedLight.indirectDiffuse += directionalLights[0].color * material.diffuseColor * RECIPROCAL_PI * 0.12;
#ifndef CUT
{
  // The band of light across it, as below, for next to nothing.
  float th = dot(normalize(vAlong + normal * (hairStrand - 0.5) * 0.5), normalize(directionalLights[0].direction + geometryViewDir));
  float band = max(0.0, 1.0 - th * th);
  band *= band; band *= band; band *= band;
  reflectedLight.directSpecular += reflectedLight.directDiffuse * band * (0.12 + 0.8 * hairStrand);
}
#endif
#endif
#if !defined( PLAIN ) && NUM_DIR_LIGHTS > 0
{
  if (dot(vAlong, vAlong) > 0.01) {
    vec3 T = normalize(normalize(vAlong) + normal * (hairStrand - 0.5) * 0.45);
    vec3 L = directionalLights[0].direction;
    vec3 lit = directionalLights[0].color;
    vec3 H = normalize(L + geometryViewDir);
    float th = dot(T, H);
    // As much of it as the light that reached the hair at all, so that none shines in the shade.
    float reach = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / (dot(lit * material.diffuseColor, vec3(0.32)) + 1e-4), 0.0, 1.0);
    float band = pow(max(0.0, 1.0 - th * th), 38.0);
    reflectedLight.directSpecular += lit * (material.diffuseColor * 0.55 + 0.004) * band * reach * (0.3 + hairStrand);
    float rim = pow(max(0.0, dot(-L, geometryViewDir)), 3.0) * (0.25 + 0.75 * vLock.w);
    reflectedLight.directDiffuse += lit * material.diffuseColor * vec3(1.0, 0.7, 0.45) * rim * 0.3;
    // Some of the sun gets through whatever hair is above, so none of it is ever black by day.
    reflectedLight.directDiffuse += lit * material.diffuseColor * RECIPROCAL_PI * 0.13 * (1.0 - reach);
  }
}
#endif`;
