/** What they put on for Saturday: oilskins to the neck, sou'westers, a shawl over the head, and the old kapok jackets for the boat. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AnyId, PersonId } from '../../story/people';
import type { GameState } from '../../core/types';
import { lerp, smooth, type Rig } from '../rig';
import { settle } from '../steady';
import type { FolkLook } from '../player/folk';
import type { Skull } from '../player/head';
import { Scalp } from '../player/scalp';
import * as wear from '../player/wardrobe';
import { shawl } from './clerk';
import { LOOKS, glasses, headscarf, hem } from './looks';
import { STRANGERS, waterproof } from './strangers';

type Keep = <T extends { dispose(): void }>(t: T) => T;

const BLACK = 0x2a322f;
const YELLOW = 0xb8821c;
const TAR = 0x3a2f20;
/** Hers is yellow already, and in the boat the two of them sit in one picture. */
const OLIVE = 0x434a33;

/** A long coat of oiled cotton with a fly over the buttons and its collar up, over whatever is on under it. */
function oilskin(look: FolkLook, colour: number, to: number, ...more: wear.Garment[]): FolkLook {
  const lining = new THREE.Color(colour).multiplyScalar(0.55).getHex();
  const wide = 0.184 + 0.1 * (look.girth - 1);
  const coat = hem([
    { colour, from: 1.0, to, wide: [wide, wide + 0.075], round: Math.PI, deep: 1 + 0.35 * Math.max(0, look.girth - 1.1), kind: 'oilskin' },
  ]);
  const under = look.hem;
  return {
    ...look,
    // What was a jumper is under it now, and a high roll of wool would come through the collar.
    knit: false,
    neck: 'none',
    strap: false,
    vest: undefined,
    over: undefined,
    body: colour,
    sleeve: colour,
    collar: lining,
    boots: 0x1b211e,
    wellies: true,
    wear: [
      ...(under ? [] : [wear.trousers(look.trousers, 'twill', 0.3)]),
      wear.wellingtons(0x1b211e),
      wear.coat({
        colour,
        kind: 'oilskin',
        gap: [0.001, 0.001, 0.04],
        shut: 1.345,
        to: 0.9,
        thick: 0.018,
        pockets: [{ x: 0.112, y: 0.945, wide: 0.13, deep: 0.05, flap: true }],
      }),
      // The fly, with a stud showing at the top of it.
      wear.fly(colour, 1.35, 0.9, 0.027),
      wear.collar({
        colour,
        kind: 'oilskin',
        open: 0.24,
        round: 0.075,
        tall: 0.05,
        fall: 0.04,
        point: 0.012,
        out: 0.02,
        thick: 0.004,
        shut: 0.012,
        above: 0.005,
      }),
      ...more,
    ],
    hem: under
      ? (bone) => {
          const parts = [under(bone), coat(bone)];
          const all = mergeGeometries(parts)!;
          for (const g of parts) g.dispose();
          return all;
        }
      : coat,
  };
}

/** What a sou'wester swells away from: the middle of the head, in the face's own space. */
const MIDDLE = new THREE.Vector3(0, 0.03, -0.028);

/**
 * A sou'wester: six soft gores sewn to a button, and a brim that is a hand long behind, where the water runs off over the
 * collar, and a finger wide in front, where it is turned up clear of the eyes. In the face's own space.
 */
const souwester =
  (colour: number) =>
  (keep: Keep, skull: Skull): THREE.Object3D => {
    const ROUND = 72;
    const UP = 12;
    const OUT = 7;
    const outside = new THREE.Color(colour);
    const c = new THREE.Color();
    const shell = (inside: boolean) => {
      const puffed: number[] = [];
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      for (let j = 0; j <= UP + OUT; j++)
        for (let i = 0; i <= ROUND; i++) {
          const a = (i / ROUND) * Math.PI * 2;
          const [s, k] = [Math.sin(a), Math.cos(a)];
          const back = smooth(0.35, -0.9, k);
          // The band is level over the brow and comes down behind.
          const band = lerp(0.068, -0.02, back);
          // 1 on a seam, 0 half way between two of them.
          const seam = Math.abs(((a / (Math.PI / 3) + 0.5) % 1) - 0.5) * 2;
          const sewn = smooth(0.62, 1, 1 - seam);
          let [r, y] = [1, band];
          let dark = 1;
          let relief = 0;
          if (j <= UP) {
            const t = j / UP;
            // Full just above the band and then falling in, as soft cloth does, lower on one side than the other.
            const up = 1 - t;
            r = 1.03 * (1 - up ** 2.5) ** 0.62 * (1 + 0.02 * Math.sin(Math.min(up * 1.6, 1) * Math.PI));
            y = lerp(band, 0.166, up ** 0.86) - 0.012 * smooth(0.45, 1, up) * (1 + Math.sin(a + 1)) * 0.5;
            r *= 1 + Math.sin(up * Math.PI) * (0.03 * Math.sin(a * 2 + 0.7) + 0.022 * Math.sin(a * 5 + 2.1 + up * 4));
            // Every gore stands out between its seams, which draw it in.
            const held = smooth(0, 0.3, up) * smooth(0, 0.16, t);
            relief = (0.0062 * (1 - sewn) + 0.0012 * Math.sin(a * 7 + up * 9)) * held;
            dark = 1 - 0.38 * smooth(0.8, 1, sewn) * smooth(0.02, 0.1, t);
          } else {
            const t = (j - UP) / OUT;
            const wide = lerp(0.36, 1.42, back) + 0.12 * Math.abs(s) * (1 - back);
            r = 1.02 + 0.6 * wide * t * (1 - 0.22 * back * t);
            // Down over the collar behind, level at the sides, and turned up in front.
            const front = smooth(0.35, 0.9, k);
            y =
              band -
              (0.012 * (1 - front) + 0.082 * back) * t ** 1.1 +
              0.017 * front * t ** 1.4 +
              0.006 * Math.sin(a * 3 + 0.6) * t * (0.4 + back);
            // Rows of stitching keep it stiff.
            dark = 0.94 + 0.06 * Math.cos(t * OUT * Math.PI * 2) - 0.16 * smooth(0.9, 1, t);
          }
          const off = inside ? 0.0035 : 0;
          pos.push(s * (r * 0.1 - off), y - (j <= UP ? off : 0.0028 * (inside ? 1 : 0)), -0.028 + k * (r * 0.125 - off));
          c.copy(outside).multiplyScalar(inside ? 0.38 : dark);
          col.push(c.r, c.g, c.b);
          puffed.push(relief);
          if (!i || !j) continue;
          const q = j * (ROUND + 1) + i;
          const o = q - ROUND - 1;
          if (inside) idx.push(o - 1, o, q - 1, o, q, q - 1);
          else idx.push(o - 1, q - 1, o, o, q - 1, q);
        }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.rotateX(-0.09);
      new Scalp(skull).clear(g, (y) => (inside ? 0.0085 : 0.012) + 0.004 * smooth(0.08, 0.13, y));
      // Last, or wherever the head is near it the cloth would be as round and smooth as the head.
      const at = g.getAttribute('position');
      const v = new THREE.Vector3();
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i).sub(MIDDLE);
        v.setLength(v.length() + puffed[i]).add(MIDDLE);
        at.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      return g;
    };
    const m = keep(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.92 }));
    const g = new THREE.Group();
    g.add(new THREE.Mesh(shell(false), m), new THREE.Mesh(shell(true), m));
    // The button all six are sewn to.
    const button = new THREE.Mesh(keep(new THREE.SphereGeometry(0.0085, 10, 6)), m);
    button.scale.y = 0.55;
    const peak = (g.children[0] as THREE.Mesh).geometry.getAttribute('position');
    button.position.fromBufferAttribute(peak, 0);
    g.add(button);
    // Tapes from under it, down in front of the ears and tied below the chin.
    const tape = keep(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(colour).lerp(new THREE.Color(0x8a8170), 0.45), roughness: 0.85 }),
    );
    const chin = skull.chin - 0.007;
    for (const s of [1, -1]) {
      const w = (y: number) => skull.halfWidth(y) + 0.0035;
      const line = new THREE.CatmullRomCurve3(
        [
          [w(0.02) + 0.004, 0.03, 0.014],
          [w(-0.03), -0.03, 0.016],
          [w(-0.075), -0.075, 0.024],
          [0.024, chin + 0.003, 0.045],
          [0, chin - 0.002, 0.05],
        ].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)),
      );
      g.add(new THREE.Mesh(keep(new THREE.TubeGeometry(line, 18, 0.0026, 5)), tape));
    }
    return g;
  };

/** What each of them has for bad weather. */
const FOUL: Partial<Record<AnyId, () => FolkLook>> = {
  nora: () => ({
    ...oilskin(LOOKS.nora, BLACK, 0.5),
    head: undefined,
    headCloth: undefined,
    hat: souwester(BLACK),
  }),
  packie: () => ({ ...oilskin(LOOKS.packie, TAR, 0.5), cap: undefined, hat: souwester(TAR) }),
  sorcha: () => ({
    ...oilskin(LOOKS.sorcha, OLIVE, 0.52),
    head: undefined,
    hat: souwester(OLIVE),
    hair: { ...LOOKS.sorcha.hair, capped: true, style: undefined, long: 0.12 },
  }),
  // It was somebody else's, and there is room in it for next year.
  tadhg: () => ({
    ...oilskin(LOOKS.tadhg, YELLOW, 0.4),
    shorts: undefined,
    socks: undefined,
    hat: souwester(YELLOW),
    hair: { ...LOOKS.tadhg.hair, capped: true, style: undefined, long: 0.12 },
  }),
  grainne: () => ({
    ...oilskin({ ...LOOKS.grainne, trousers: 0x23272f, shorts: undefined, socks: undefined, gloves: undefined }, 0x24303a, 0.54),
    hat: souwester(0x24303a),
    hair: { ...LOOKS.grainne.hair, capped: true, style: undefined, long: 0.12 },
  }),
  // The coat goes over the uniform, and the cap is the Post Office's in any weather.
  colm: () => oilskin(LOOKS.colm, BLACK, 0.46),
  ingrid: () => ({
    ...oilskin(LOOKS.ingrid, 0xa8382b, 0.56),
    head: undefined,
    headCloth: undefined,
    hat: souwester(BLACK),
  }),
  // She is only ever as far out as her own step.
  delia: () => {
    const { hem: skirt } = LOOKS.delia;
    return {
      ...LOOKS.delia,
      hat: glasses(0x5a4632, 0.0017),
      head: headscarf(0x3d3a40, 0x2f2c33),
      headCloth: 'cotton',
      hair: { ...LOOKS.delia.hair, capped: true, style: undefined },
      hem: (bone) => {
        const parts = [skirt!(bone), shawl(0x3d3a40, 0x34313a, 0x5a5560)(bone)];
        const all = mergeGeometries(parts)!;
        for (const g of parts) g.dispose();
        return all;
      },
    };
  },
  sergeant: () => waterproof(STRANGERS.sergeant),
};
export const dressesForStorm = (id: AnyId): boolean => id in FOUL;
/** What somebody has on in the storm. */
export const inOilskins = (id: AnyId): FolkLook => FOUL[id]!();
/** Those who come in to the fire afterwards, and so need what they had on before. */
export const BY_THE_FIRE: readonly PersonId[] = ['delia', 'colm', 'packie', 'ingrid', 'sorcha', 'tadhg'];

const ORANGE = 0xc2571a;
const WEB = 0xb3a88c;
/**
 * A life jacket as the boats had them for fifty years: canvas pockets stuffed with kapok, two before and two behind, a roll
 * at the back of the neck, and white webbing round the lot. Drawn where it sits on somebody standing at rest in an oilskin.
 */
export function kapok(girth = 1): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const orange = new THREE.Color(ORANGE);
  const w = 0.93 + 0.07 * girth;
  const d = 0.72 + 0.28 * girth;
  /** A sheet closed on itself: `at` gives the point for each step along and round it. */
  const roll = (along: number, round: number, at: (u: number, a: number) => [number, number, number, number]) => {
    const first = pos.length / 3;
    const from = idx.length;
    for (let j = 0; j <= along; j++)
      for (let i = 0; i <= round; i++) {
        const [x, y, z, dark] = at(j / along, (i / round) * Math.PI * 2);
        pos.push(x * w, y, z * d);
        c.copy(orange).multiplyScalar(dark);
        col.push(c.r, c.g, c.b);
        if (!i || !j) continue;
        const q = first + j * (round + 1) + i;
        const o = q - round - 1;
        idx.push(o - 1, q - 1, o, o, q - 1, q);
      }
    // Whichever way it was drawn, it is seen from outside: what it holds is more than nothing.
    let holds = 0;
    for (let i = from; i < idx.length; i += 3) {
      const [a, b, e] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      holds +=
        pos[a] * (pos[b + 1] * pos[e + 2] - pos[b + 2] * pos[e + 1]) +
        pos[a + 1] * (pos[b + 2] * pos[e] - pos[b] * pos[e + 2]) +
        pos[a + 2] * (pos[b] * pos[e + 1] - pos[b + 1] * pos[e]);
    }
    if (holds < 0) for (let i = from; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  };
  /** One pocket from its lower edge to its upper one, sewn across so that it bulges between. */
  const pocket = (side: number, front: boolean) => {
    const [low, high] = front ? [1.045, 1.34] : [1.07, 1.35];
    const rows = front ? 4 : 3;
    roll(16, 12, (u, a) => {
      const stitch = Math.min(1, Math.abs(Math.sin(u * Math.PI * rows)) * 1.7) ** 0.7;
      const end = Math.min(1, Math.sin(Math.min(u, 1 - u) * Math.PI) * 3.2) ** 0.5;
      const fat = (front ? 0.036 : 0.021) * end * (0.7 + 0.3 * stitch);
      const half = 0.066 * (0.82 + 0.18 * end);
      // Squarer than round, and bent about the chest.
      const [s, k] = [Math.sin(a), Math.cos(a)];
      const across = Math.sign(s) * Math.abs(s) ** 0.55 * half + 0.075;
      const out = Math.sign(k) * Math.abs(k) ** 0.85 * fat;
      const y = lerp(low, high, u);
      const turn = across / 0.23;
      const deep = (front ? 0.182 : 0.168) + out;
      const lean = front ? -0.024 * smooth(1.26, 1.34, y) : 0.012 * smooth(1.25, 1.35, y);
      const z = Math.cos(turn) * (deep + 0.02) - 0.02 + lean;
      return [Math.sin(turn) * 0.23 * side, y, front ? z : -z + 0.004, (0.7 + 0.3 * stitch) * (0.8 + 0.2 * end)];
    });
  };
  for (const s of [1, -1]) for (const front of [true, false]) pocket(s, front);
  // The roll behind the neck, down over both shoulders to the front.
  roll(22, 8, (u, a) => {
    const t = (u * 2 - 1) * 2.1;
    const thick = 0.03 * (0.72 + 0.28 * Math.cos(t * 0.6)) * Math.min(1, Math.sin(u * Math.PI) * 5) ** 0.5;
    const r = 0.112 + Math.cos(a) * thick;
    return [
      Math.sin(t) * r,
      1.425 - 0.05 * smooth(1.1, 2.1, Math.abs(t)) + Math.sin(a) * thick * 0.9,
      -Math.cos(t) * r * 0.98 - 0.012,
      0.86 + 0.14 * Math.abs(Math.sin(t * 5)),
    ];
  });
  // Webbing: round the waist, and up over the pockets.
  const web = new THREE.Color(WEB);
  const strap = (n: number, path: (u: number) => [THREE.Vector3, THREE.Vector3, THREE.Vector3]) => {
    const first = pos.length / 3;
    for (let j = 0; j <= n; j++) {
      const [p, up, out] = path(j / n);
      for (const [k, o] of [
        [-1, 0.001],
        [1, 0.001],
      ]) {
        pos.push((p.x + up.x * 0.0115 * k + out.x * o) * w, p.y + up.y * 0.0115 * k, (p.z + up.z * 0.0115 * k + out.z * o) * d);
        col.push(web.r, web.g, web.b);
      }
      if (j) {
        const q = first + j * 2;
        // From both sides: it stands off what is under it here and there.
        idx.push(q - 2, q, q - 1, q - 1, q, q + 1);
      }
    }
  };
  const round = (y: number) =>
    strap(44, (u) => {
      const a = u * Math.PI * 2;
      const [s, k] = [Math.sin(a), Math.cos(a)];
      const pad = k > 0 ? 0.223 : 0.194;
      // Pulled into the gap between the pockets, and tight at the sides.
      const r = lerp(0.212, pad, smooth(0.15, 0.7, Math.abs(k))) - 0.008 * smooth(0.12, 0, Math.abs(s));
      return [new THREE.Vector3(s * r, y, k * r - 0.002), new THREE.Vector3(0, 1, 0), new THREE.Vector3(s, 0, k)];
    });
  round(1.142);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // The knot it is tied with, and its two ends.
  const tied: THREE.BufferGeometry[] = [g];
  const bit = (b: THREE.BufferGeometry) => {
    for (const k of Object.keys(b.attributes)) if (k !== 'position' && k !== 'normal') b.deleteAttribute(k);
    const n = b.attributes.position.count;
    const paint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) web.toArray(paint, i * 3);
    b.setAttribute('color', new THREE.BufferAttribute(paint, 3));
    tied.push(b);
  };
  bit(new THREE.SphereGeometry(1, 10, 8).scale(0.016, 0.0125, 0.01).translate(0, 1.142, 0.214 * d));
  for (const s of [1, -1]) {
    bit(
      new THREE.BoxGeometry(0.017, 0.105, 0.0025, 1, 4)
        .rotateZ(0.16 * s)
        .rotateX(0.05)
        .translate(0.012 * s, 1.086, 0.212 * d),
    );
  }
  const all = mergeGeometries(tied)!;
  for (const t of tied) t.dispose();
  return all;
}

/** The one she is given herself, on over her own coat for as long as she is in the boat on Saturday. */
export class HerJacket {
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null = null;
  constructor(
    private rig: Rig,
    private shadows: boolean,
  ) {}
  update(st: GameState): void {
    const today = !!st.week && st.weekDay === 6;
    // Made in the morning, and not as she steps in.
    if (today && !this.mesh) {
      const m = new THREE.Mesh(kapok(0.84), settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })));
      m.position.copy(this.rig.rest[this.rig.id('chest')]).negate();
      m.castShadow = m.receiveShadow = this.shadows;
      this.rig.get('chest').add(m);
      this.mesh = m;
    }
    if (this.mesh) this.mesh.visible = today && !!st.player.boat;
  }
  dispose(): void {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
  }
}
