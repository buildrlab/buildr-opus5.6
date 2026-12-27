/**
 * Those who are not of the eight, and are only on the island while the far field is in question: Manus Friel, whose
 * field it is, Condy Boyce, who buys sheep, and the guards. The uniform is the one worn until 1987: a navy tunic open
 * at the neck over a pale blue shirt and a navy tie, a cap with a hard black peak, and a sergeant's three silver bars.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GuestId } from '../../story/people';
import { lerp, smooth } from '../rig';
import type { FolkLook } from '../player/folk';
import * as wear from '../player/wardrobe';
import { woven } from '../../loom/yarns';
import { shawl } from './clerk';
import { glasses, hair, hem } from './looks';

type Keep = <T extends { dispose(): void }>(t: T) => T;

const NAVY = 0x262f47;
/** Lapels catch a little more light than the cloth under them. */
const FACING = 0x2d3752;
const SILVER = 0xb9bcc0;
/** The cloth of the tunic. */
const THICK = 0.012;
/** What the peak of a guard's cap keeps the light off, for the face under it. */
const PEAK = [0.056, 0.117, 0.166, 0.3] as const;

/** Something turned on a lathe and then pushed out of round: `ring` gives the points of each row at an angle. */
function turned(keep: Keep, rows: number, ring: (row: number, a: number) => [number, number, number], round = 56): THREE.BufferGeometry {
  const g = keep(new THREE.BufferGeometry());
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i <= round; i++) {
      pos.push(...ring(j, (i / round) * Math.PI * 2));
      if (!i || !j) continue;
      const k = j * (round + 1) + i;
      const o = k - round - 1;
      idx.push(o - 1, o, k - 1, o, k, k - 1);
    }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Where it closes on itself the two edges are one.
  const n = g.attributes.normal;
  for (let j = 0; j < rows; j++) {
    const [a, b] = [j * (round + 1), j * (round + 1) + round];
    const [x, y, z] = [n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)];
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** Row by row, from the bottom edge up and over: half width, half depth, height, and how much higher it is in front. */
type Profile = readonly (readonly [wide: number, deep: number, up: number, front: number])[];
const shell = (keep: Keep, p: Profile) =>
  turned(keep, p.length, (j, a) => {
    const [w, d, y, f] = p[j];
    return [Math.sin(a) * w, y + f * (0.5 + 0.5 * Math.cos(a)), Math.cos(a) * d - 0.026];
  });

/** A guard's cap: a stiff crown wider than its band, a black band, a hard shiny peak and the badge. */
const peaked = (keep: Keep) => {
  const g = new THREE.Group();
  const cloth = keep(new THREE.MeshStandardMaterial({ color: NAVY }));
  const black = keep(new THREE.MeshStandardMaterial({ color: 0x0c0d12 }));
  const hard = keep(new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0 }));
  const metal = keep(new THREE.MeshStandardMaterial({ color: 0xd6d9dc, roughness: 0.2 }));
  const add = (geo: THREE.BufferGeometry, m: THREE.Material) => g.add(new THREE.Mesh(geo, m));
  add(
    shell(keep, [
      [0.0975, 0.1175, 0.046, -0.004],
      [0.1, 0.12, 0.047, -0.004],
      [0.1005, 0.1205, 0.079, 0.002],
      [0.099, 0.119, 0.08, 0.002],
    ]),
    black,
  );
  add(
    shell(keep, [
      [0.099, 0.119, 0.078, 0.002],
      [0.1025, 0.1235, 0.083, 0.005],
      [0.1125, 0.134, 0.102, 0.011],
      [0.118, 0.1395, 0.113, 0.014],
      [0.1188, 0.1402, 0.1172, 0.015],
      [0.1165, 0.138, 0.1205, 0.015],
      [0.096, 0.115, 0.1255, 0.012],
      [0.055, 0.067, 0.1285, 0.009],
      [0.0001, 0.0001, 0.129, 0.008],
    ]),
    cloth,
  );
  // The seam round the edge of the crown.
  add(
    turned(keep, 7, (j, a) => {
      const b = (j / 6) * Math.PI * 2;
      const r = 0.0017;
      return [
        Math.sin(a) * (0.1188 + r * Math.cos(b)),
        0.1172 + 0.015 * (0.5 + 0.5 * Math.cos(a)) - r * Math.sin(b),
        Math.cos(a) * (0.1402 + r * Math.cos(b)) - 0.026,
      ];
    }),
    black,
  );
  const peak = (under: number) => {
    const [N, M] = [30, 7];
    /** How far it stands out in front. Any more, or any steeper, and nobody sees the eyes under it. */
    const REACH = 0.047;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= M; j++)
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1;
        const a = u * 1.18;
        const t = j / M;
        const out = REACH * Math.sqrt(Math.max(0, 1 - u * u)) * t;
        const [w, d] = [0.0995 + out * 0.45, 0.1195 + out];
        const y = 0.052 - 0.017 * (out / REACH) - 0.012 * u * u - under;
        pos.push(Math.sin(a) * w, y, Math.cos(a) * d - 0.026);
        if (!i || !j) continue;
        const k = j * (N + 1) + i;
        const o = k - N - 1;
        if (under) idx.push(o - 1, o, k - 1, o, k, k - 1);
        else idx.push(o - 1, k - 1, o, o, k - 1, k);
      }
    const s = keep(new THREE.BufferGeometry());
    s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    s.setIndex(idx);
    s.computeVertexNormals();
    return s;
  };
  add(peak(0), hard);
  add(peak(0.0025), black);
  // The strap over the peak, and a button at each end of it.
  const strap = new THREE.CatmullRomCurve3(
    [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2].map(
      (a) => new THREE.Vector3(Math.sin(a) * 0.1015, 0.0535 - 0.002 * a * a, Math.cos(a) * 0.1218 - 0.026),
    ),
  );
  add(keep(new THREE.TubeGeometry(strap, 26, 0.0024, 6)), hard);
  const disc = (r: number, x: number, y: number, z: number, turn: number, points = 0) => {
    const s = keep(new THREE.CylinderGeometry(r, r * 1.08, 0.003, points ? points * 2 : 16));
    if (points) {
      // Rays, long and short.
      const p = s.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const [px, pz] = [p.getX(i), p.getZ(i)];
        const k = Math.round((Math.atan2(px, pz) / (Math.PI * 2)) * points * 2);
        const f = k % 2 ? 0.72 : 1;
        p.setXYZ(i, px * f, p.getY(i), pz * f);
      }
      s.computeVertexNormals();
    }
    const o = new THREE.Mesh(s, metal);
    o.position.set(x, y, z);
    o.rotation.set(Math.PI / 2 - 0.12, 0, 0);
    o.rotation.order = 'YXZ';
    o.rotation.y = turn;
    g.add(o);
  };
  disc(0.0165, 0, 0.083, 0.0985, 0, 8);
  disc(0.0085, 0, 0.083, 0.1005, 0);
  for (const s of [1, -1]) disc(0.0046, 0.0945 * s, 0.05, 0.019, 1.25 * s);
  g.rotation.x = -0.02;
  return g;
};

/** A soft brown felt: a pinched crown, a wide band, and the brim down in front and up behind. */
const felt =
  (colour: number, ribbon: number, brimmed = 1, tall = 1) =>
  (keep: Keep) => {
    const g = new THREE.Group();
    const m = keep(new THREE.MeshStandardMaterial({ color: colour }));
    const dark = keep(new THREE.MeshStandardMaterial({ color: ribbon }));
    const brim =
      (under: number) =>
      (j: number, a: number): [number, number, number] => {
        const t = under ? 1 - j / 5 : j / 5;
        const [w, d] = [lerp(0.1 + 0.051 * brimmed, 0.1, t), lerp(0.12 + 0.051 * brimmed, 0.12, t)];
        const roll = (1 - t) ** 1.5;
        const y =
          0.052 +
          roll * brimmed * (0.024 * Math.sin(a) ** 2 - 0.016 * Math.max(0, Math.cos(a)) + 0.012 * Math.max(0, -Math.cos(a))) -
          under;
        return [Math.sin(a) * w, y, Math.cos(a) * d - 0.026];
      };
    g.add(new THREE.Mesh(turned(keep, 6, brim(0)), m), new THREE.Mesh(turned(keep, 6, brim(0.0035)), m));
    const rows: [number, number, number][] = [
      [0.1, 0.12, 0.05],
      [0.0985, 0.118, 0.08],
      [0.095, 0.113, 0.115],
      [0.09, 0.106, 0.142],
      [0.081, 0.096, 0.154],
      [0.063, 0.076, 0.157],
      [0.036, 0.046, 0.15],
      [0.0001, 0.0001, 0.143],
    ];
    const at = (j: number, a: number, off = 0): [number, number, number] => {
      const [w, d, high0] = rows[j];
      const y = 0.05 + (high0 - 0.05) * tall;
      const high = smooth(0.09, 0.15, high0);
      // Pinched on both sides of the front, and creased along the top.
      const pinch = 0.24 * high * Math.exp(-(((Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) - 0.62) / 0.36) ** 2));
      const x = Math.sin(a) * (w + off) * (1 - pinch);
      const z = Math.cos(a) * (d + off) * (1 - 0.5 * pinch);
      const crease = 0.022 * high * Math.exp(-((x / 0.026) ** 2));
      return [x, y + 0.012 * high * Math.cos(a) - crease, z - 0.026 - 0.006 * high];
    };
    g.add(
      new THREE.Mesh(
        turned(keep, rows.length, (j, a) => at(j, a)),
        m,
      ),
    );
    g.add(
      new THREE.Mesh(
        turned(keep, 4, (j, a) => {
          const [x, , z] = at(1, a, j === 0 || j === 3 ? 0 : 0.0022);
          return [x * 1.004, [0.0535, 0.054, 0.0815, 0.082][j], z];
        }),
        dark,
      ),
    );
    g.rotation.set(-0.02, 0, 0.05);
    return g;
  };

/** Three bars on each sleeve, points down. */
const bars: wear.Garment = (t) =>
  t.wrap({
    where: (x, y, z, tag) => {
      if (tag !== 'sleeve') return -1;
      const ax = Math.abs(x) - 0.2;
      const down = ax * 0.385 + (1.33 - y) * 0.923;
      const side = ax * 0.923 + (1.33 - y) * -0.385;
      const v = down + Math.abs(z) * 0.62;
      let d = -1;
      for (const k of [0.13, 0.148, 0.166]) d = Math.max(d, 0.0052 - Math.abs(v - k) * 0.85);
      return Math.min(d, 0.031 - Math.abs(z), side + 0.012);
    },
    out: (x, y, z) => wear.sleeve(THICK, x, y, z, t.fine ? 1 : 0) + 0.0035,
    colour: SILVER,
    kind: 'plain',
    narrow: 3,
  });
/** The collar of a coat, standing a little and turned over on the shoulders, with its corners meeting the lapels. */
const lapelled = (colour: number, fall: number, open: number, above: number, kind: 'serge' | 'tweed' = 'serge'): wear.Garment =>
  wear.collar({
    colour,
    kind,
    open: open + 0.2,
    round: 0.07,
    tall: 0.022,
    fall,
    point: 0.012,
    out: 0.026,
    low: 0.004,
    thick: 0.004,
    above,
  });
/** A strap along each shoulder, buttoned by the neck. */
const straps: wear.Garment = (t) =>
  t.wrap({
    where: (x, y, z, tag) =>
      (tag === 'body' || tag === 'sleeve') && y > 1.33
        ? Math.min(0.018 - Math.abs(z + 0.012), Math.abs(x) - 0.082, 0.17 - Math.abs(x))
        : -1,
    out: 0.0165,
    colour: NAVY,
    kind: 'serge',
    narrow: 2,
  });

const tunic: wear.Garment[] = [
  wear.trousers(0x181d2c, 'serge', 0.09),
  wear.buttoned(0x9fb7d2, 0.011),
  wear.tie(0x12172a, 1.12, 1.21),
  wear.coat({
    colour: NAVY,
    kind: 'serge',
    gap: [0.012, 0.001, 0.058],
    shut: 1.21,
    to: 0.79,
    thick: THICK,
    lapels: { wide: 0.052, proud: 0.005, colour: FACING, top: 1.36 },
    buttons: { colour: SILVER, metal: true, at: [1.19, 1.12, 1.05, 0.98], across: 0.012 },
    pockets: [
      { x: 0.082, y: 1.215, wide: 0.072, deep: 0.034, flap: true },
      { x: 0.108, y: 0.935, wide: 0.115, deep: 0.05, flap: true },
    ],
  }),
  lapelled(FACING, 0.028, 0.3, 0.0065),
  straps,
  (t) => {
    for (const s of [1, -1]) {
      t.fasten(0.082 * s, 1.208, 0.0068, 0.006, SILVER);
      t.fasten(0.108 * s, 0.922, 0.0078, 0.0075, SILVER);
      // The crest on each lapel.
      t.fasten(0.072 * s, 1.305, 0.0062, 0.0075, SILVER);
    }
  },
  bars,
];

const PROOF = 0x1d2433;
/** For the night and the rain: a long waterproof over the uniform, buttoned to the neck. */
const raincoat: wear.Garment[] = [
  wear.trousers(0x181d2c, 'serge', 0.09),
  // Only the band of the shirt collar: its points would come out through the coat.
  wear.collar({ colour: 0x9fb7d2, kind: 'plain', open: 0.06, round: 0.05, tall: 0.036, fall: 0.038, point: 0.004, out: 0.007, shut: 0.02 }),
  wear.tie(0x12172a, 1.12, 1.32),
  wear.coat({
    colour: PROOF,
    kind: 'twill',
    gap: [0.012, 0.001, 0.05],
    shut: 1.32,
    to: 0.93,
    thick: 0.017,
    buttons: { colour: 0x0b0d12, at: [1.27, 1.17, 1.07, 0.97], across: 0.016, r: 0.0115 },
    pockets: [{ x: 0.115, y: 0.92, wide: 0.13, deep: 0.026 }],
  }),
  wear.collar({
    colour: PROOF,
    kind: 'twill',
    open: 0.34,
    round: 0.072,
    tall: 0.034,
    fall: 0.05,
    point: 0.02,
    out: 0.03,
    thick: 0.004,
    above: 0.007,
  }),
  wear.band(PROOF, 1.022, 1.072, 0.036, ['body']),
];
const mac = (to: number, wide = 0.176, deep = 1) =>
  hem([{ colour: PROOF, from: 1.052, to, wide: [wide, wide + 0.062], round: Math.PI, deep, kind: 'twill' }]);
/** The sergeant has one as well, for when he has to. */
export const waterproof = (look: FolkLook): FolkLook => ({ ...look, wear: raincoat, hem: mac(0.46, 0.194, 1.08) });

const MACINTOSH = 0x99917b;
/** The colours she wove on Tuesday, long threads and cross threads together and the flecks along the end; or Delia's father's grey, if she wove none. */
const tweedOf = (): [number, number, number] => {
  const y = woven();
  if (!y) return [0x8696a2, 0x566777, 0x6f7f8b];
  const [warp, weft, fleck] = y.map((h) => new THREE.Color(h));
  return [warp.getHex(), fleck.getHex(), weft.getHex()];
};
/** The skirts of his raincoat, and a cloth from Delia's loom, which is not his. */
const tails = (bone: (name: string) => number): THREE.BufferGeometry => {
  const parts = [
    hem([{ colour: MACINTOSH, from: 0.985, to: 0.5, wide: [0.192, 0.236], round: -2.5, kind: 'twill' }])(bone),
    shawl(...tweedOf())(bone),
  ];
  const all = mergeGeometries(parts)!;
  for (const g of parts) g.dispose();
  return all;
};

/** What the two from the mainland have on: jerseys out of the same shop as the boats, with a white band across them. */
const crew = {
  body: 0x2c4a78,
  sleeve: 0x2c4a78,
  collar: 0xe6e2d6,
  trousers: 0x23262c,
  boots: 0x1c2024,
  wellies: true,
  knit: true,
  neck: 'none',
  wear: [
    wear.trousers(0x23262c, 'serge', 0.2),
    wear.wellingtons(0x1c2024),
    wear.shirt(0xe6e2d6, 0.26, 0.004, 0, 0.0075),
    wear.welt(0x24406a, 0.935, 0.985, 0.009),
  ],
} satisfies Partial<FolkLook>;

export const STRANGERS: Record<GuestId, FolkLook> = {
  rower1: {
    ...crew,
    scale: 1.12,
    girth: 1.34,
    face: {
      skin: 0xe2b096,
      brow: 0x3a2a1e,
      iris: 0x5b7a8c,
      ruddy: 0.85,
      stubble: 0.9,
      beard: 0x3a2a1e,
      bushy: 1.6,
      bones: {
        age: 0.4,
        man: true,
        full: 0.6,
        jaw: 1.16,
        long: 1,
        ridge: 0.9,
        hood: 0.3,
        lips: 1,
        nose: { long: 1, wide: 1.25, hump: 0.4 },
      },
    },
    hair: hair(0x2a1d14, 0x4c3626, 0x7a5f48, 0.08, { fringe: false, back: 0.6 }),
  },
  rower2: {
    ...crew,
    scale: 1.04,
    girth: 1.04,
    face: {
      skin: 0xeac1a8,
      brow: 0xa8773e,
      iris: 0x6c8f7a,
      ruddy: 0.7,
      freckles: 0.4,
      stubble: 0.3,
      beard: 0xa8773e,
      bushy: 1.1,
      bones: { age: 0.25, man: true, full: -0.2, jaw: 1.02, long: 1.06, ridge: 0.5, lips: 0.9, nose: { long: 1.12, wide: 0.98 } },
    },
    hair: hair(0x7a5226, 0xb07f42, 0xdcb277, 0.1, { fringe: true, back: 0.8 }),
  },
  manus: {
    scale: 1.09,
    girth: 1.03,
    face: {
      skin: 0xd9a98c,
      brow: 0xb9b4ab,
      iris: 0x6f8fa6,
      ruddy: 0.75,
      stubble: 1,
      beard: 0xd9d6cf,
      bushy: 1.9,
      bones: {
        age: 0.96,
        man: true,
        full: -0.1,
        jaw: 1.0,
        long: 1.06,
        ridge: 0.9,
        hood: 0.55,
        lips: 0.8,
        calm: 0.75,
        merry: 0.45,
        mouth: 1.04,
        nose: { long: 1.18, wide: 1.08, hump: 0.55 },
      },
    },
    hair: hair(0x9b968f, 0xc3bfb8, 0xeae7e1, 0.09, { capped: true, fringe: false, back: 0.7 }),
    cap: 0x57534a,
    body: 0x4d4a3c,
    sleeve: 0x4d4a3c,
    collar: 0x4d4a3c,
    trousers: 0x4a4033,
    boots: 0x1f2622,
    wellies: true,
    knit: true,
    stitch: 0.5,
    neck: 'none',
    wear: [
      wear.trousers(0x4a4033, 'twill', 0.3),
      wear.wellingtons(0x1f2622),
      // Short points, that stay inside the coat.
      wear.collar({ colour: 0xcfcabb, kind: 'plain', open: 0.28, round: 0.056, tall: 0.03, fall: 0.03, point: 0.004, out: 0.006 }),
      wear.coat({
        colour: 0x57564c,
        kind: 'tweed',
        gap: [0.075, 0.045, 0.066],
        shut: 1.06,
        to: 0.77,
        thick: 0.015,
        lapels: { wide: 0.055, proud: 0.006, colour: 0x656356, top: 1.36 },
        pockets: [
          { x: 0.112, y: 0.935, wide: 0.12, deep: 0.05 },
          { x: 0.098, y: 1.23, wide: 0.07, deep: 0.02 },
        ],
      }),
      lapelled(0x656356, 0.03, 0.32, 0.007, 'tweed'),
      wear.elbows(0x5a4128, 'plain', true),
    ],
  },
  condy: {
    scale: 1.0,
    girth: 1.4,
    stain: 0x1d4ea6,
    face: {
      skin: 0xdcb09d,
      brow: 0x4b382c,
      iris: 0x4c4a36,
      ruddy: 0.72,
      brim: [0.044, 0.146, 0.166, 0.12],
      stubble: 0.34,
      beard: 0x4a3a30,
      bushy: 1.3,
      bones: {
        age: 0.55,
        man: true,
        full: 1.35,
        jaw: 1.18,
        long: 0.94,
        chin: 0.85,
        ridge: 0.35,
        hood: 0.3,
        lips: 1.15,
        calm: 0.8,
        merry: 0.15,
        mouth: 1.04,
        eyes: 0.92,
        nose: { long: 0.96, wide: 1.32, up: 0.25 },
      },
    },
    hair: hair(0x2b1f19, 0x55443a, 0x8a7a6c, 0.1, { capped: true, fringe: false, back: 0.6 }),
    hat: felt(0x4b3829, 0x1f1713),
    body: 0x6d2f2c,
    sleeve: 0xe4e0d6,
    collar: 0xe4e0d6,
    trousers: 0x34343a,
    boots: 0x5b2a14,
    knit: false,
    neck: 'none',
    wear: [
      wear.trousers(0x34343a, 'serge', 0.085),
      // The waistcoat ends in a line over the buckle, not wherever the cloth of him happens to be cut.
      wear.band(0x6d2f2c, 0.962, 1.0, 0.0075, ['body', 'leg']),
      wear.band(0x34343a, 0.87, 0.964, 0.0065, ['body', 'leg']),
      wear.buttoned(0xe9e5dc, 0.011),
      wear.tie(0x8a6a1f),
      wear.coat({
        colour: 0xb39468,
        kind: 'serge',
        gap: [0.075, 0.05, 0.07],
        shut: 1.08,
        to: 0.9,
        thick: 0.018,
        lapels: { wide: 0.074, proud: 0.0075, colour: 0xc6a97c, top: 1.36 },
        pockets: [{ x: 0.118, y: 0.93, wide: 0.12, deep: 0.052 }],
      }),
      lapelled(0xc6a97c, 0.042, 0.32, 0.0085),
    ],
    hem: hem([{ colour: 0xb39468, from: 0.985, to: 0.47, wide: [0.21, 0.255], round: -2.6, deep: 1.12, kind: 'serge', tuck: 0.92 }]),
  },
  sergeant: {
    scale: 1.05,
    girth: 1.22,
    face: {
      skin: 0xd6b19e,
      brow: 0x6d625a,
      iris: 0x5d6b6e,
      ruddy: 0.55,
      brim: PEAK,
      stubble: 0.6,
      beard: 0x6b6058,
      bushy: 1.5,
      bones: {
        age: 0.72,
        man: true,
        full: 0.55,
        jaw: 1.02,
        long: 1.08,
        chin: 1.1,
        ridge: 1,
        hood: 0.85,
        lips: 0.8,
        calm: 0.9,
        nose: { long: 1.1, wide: 1.18, hump: 0.35 },
      },
    },
    hair: hair(0x40352d, 0x6b5a4b, 0x9b8b7b, 0.06, { capped: true, fringe: false, back: 0.5, moustache: true }),
    hat: peaked,
    body: 0x9fb7d2,
    sleeve: 0x9fb7d2,
    collar: 0x9fb7d2,
    trousers: 0x181d2c,
    boots: 0x0e0e11,
    knit: false,
    neck: 'none',
    wear: tunic,
  },
  garda1: {
    scale: 1.1,
    girth: 0.98,
    face: {
      skin: 0xe9c2ab,
      brow: 0x9a5a2a,
      iris: 0x6b93ad,
      ruddy: 0.5,
      brim: PEAK,
      freckles: 0.7,
      bushy: 1,
      bones: {
        age: 0.08,
        man: true,
        full: -0.15,
        jaw: 1.02,
        long: 1.06,
        ridge: 0.5,
        lips: 0.95,
        nose: { long: 1.08, wide: 0.95, up: 0.3 },
      },
    },
    hair: hair(0x5a2a12, 0x96501f, 0xc98543, 0.06, { capped: true, fringe: false }),
    hat: peaked,
    body: 0x9fb7d2,
    sleeve: 0x9fb7d2,
    collar: 0x9fb7d2,
    trousers: 0x181d2c,
    boots: 0x0e0e11,
    knit: false,
    neck: 'none',
    wear: raincoat,
    hem: mac(0.44),
  },
  garda2: {
    scale: 0.99,
    girth: 1.32,
    face: {
      skin: 0xe4b7a0,
      brow: 0x201712,
      iris: 0x4a3524,
      ruddy: 0.7,
      brim: PEAK,
      stubble: 0.7,
      beard: 0x2c221d,
      bushy: 2,
      bones: { age: 0.45, man: true, full: 0.85, jaw: 1.14, long: 0.95, ridge: 1.2, hood: 0.3, lips: 1, nose: { long: 0.95, wide: 1.3 } },
    },
    hair: hair(0x15100d, 0x2e2520, 0x57493f, 0.06, { capped: true, fringe: false }),
    hat: peaked,
    body: 0x9fb7d2,
    sleeve: 0x9fb7d2,
    collar: 0x9fb7d2,
    trousers: 0x181d2c,
    boots: 0x0e0e11,
    knit: false,
    neck: 'none',
    wear: raincoat,
    hem: mac(0.5, 0.2, 1.12),
  },
  garda3: {
    scale: 1.03,
    girth: 1.08,
    face: {
      skin: 0xddb096,
      brow: 0x5c4a38,
      iris: 0x5e7a5a,
      ruddy: 0.45,
      brim: PEAK,
      stubble: 0.2,
      beard: 0x5c4a38,
      bushy: 1.3,
      bones: { age: 0.35, man: true, full: -0.4, jaw: 1.08, long: 1.03, ridge: 1, lips: 0.8, nose: { long: 1.15, wide: 1.05, hump: 0.9 } },
    },
    hair: hair(0x3b2c20, 0x6e5640, 0xa08769, 0.07, { capped: true, fringe: false, moustache: true }),
    hat: peaked,
    body: 0x9fb7d2,
    sleeve: 0x9fb7d2,
    collar: 0x9fb7d2,
    trousers: 0x181d2c,
    boots: 0x0e0e11,
    knit: false,
    neck: 'none',
    wear: raincoat,
    hem: mac(0.4),
  },
  county: {
    scale: 1.02,
    girth: 0.97,
    face: {
      skin: 0xe6c0ab,
      brow: 0x7b6f63,
      iris: 0x6d7f88,
      ruddy: 0.5,
      stubble: 0.1,
      beard: 0x7b6f63,
      bushy: 0.8,
      bones: {
        age: 0.7,
        man: true,
        full: -0.1,
        jaw: 0.93,
        long: 1.05,
        chin: 0.88,
        ridge: 0.3,
        hood: 0.5,
        lips: 0.85,
        calm: 0.7,
        merry: 0.35,
        mouth: 0.94,
        nose: { long: 1.12, wide: 0.9, hump: 0.15 },
      },
    },
    hair: hair(0x4e443b, 0x7d7268, 0xb0a79c, 0.06, { capped: true, fringe: false, back: 0.55 }),
    hat: felt(0x55584f, 0x23241f, 0.62, 0.8),
    head: glasses(0x2c1d14, 0.0024),
    body: 0xdfe2e4,
    sleeve: 0xdfe2e4,
    collar: 0xdfe2e4,
    trousers: 0x6d7177,
    boots: 0x17130f,
    knit: false,
    neck: 'none',
    wear: [
      wear.trousers(0x6d7177, 'serge', 0.105),
      wear.buttoned(0xdfe2e4, 0.011),
      wear.tie(0x54303a, 1.155),
      wear.coat({
        colour: 0x73777d,
        kind: 'serge',
        gap: [0.03, 0.002, 0.05],
        shut: 1.12,
        to: 0.91,
        thick: 0.009,
        lapels: { wide: 0.04, proud: 0.004, colour: 0x7d8187, top: 1.36 },
        buttons: { colour: 0x33353a, at: [1.1, 1.0], across: 0.011 },
      }),
      lapelled(0x7d8187, 0.024, 0.3, 0.005),
      wear.coat({
        colour: MACINTOSH,
        kind: 'twill',
        under: 1.1,
        gap: [0.1, 0.092, 0.086],
        shut: 1.1,
        to: 0.9,
        thick: 0.017,
        pockets: [{ x: 0.116, y: 0.93, wide: 0.12, deep: 0.03 }],
      }),
    ],
    hem: tails,
  },
};
