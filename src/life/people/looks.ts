/** The eight who come over once lamps are lit: what each of them looks like and wears. */
import * as THREE from 'three';
import type { PersonId } from '../../story/people';
import { clamp, lerp, smooth } from '../rig';
import { bake, type FolkLook } from '../player/folk';
import type { HairLook } from '../player/hair';
import type { Skull } from '../player/head';
import { CROWN, Scalp } from '../player/scalp';
import * as wear from '../player/wardrobe';

type Keep = <T extends { dispose(): void }>(t: T) => T;

interface Sheet {
  colour: number;
  from: number;
  to: number;
  /** Half width at the top and at the bottom. */
  wide: [number, number];
  /** Half of the way round it goes, from the front: PI is all of it. Negative leaves the front open. */
  round: number;
  /** A band of another colour along the bottom. */
  trim?: number;
  /** How far it stands out before and behind, for a big stomach: 1 is ordinary. */
  deep?: number;
  /** What it is made of, if that has a grain to show. */
  kind?: wear.ClothKind;
  /** It goes in under something worn over it, down to this height, and is held close there. */
  tuck?: number;
}

/** Cloth hanging from the waist: skirts, aprons and the tails of coats. Two-faced, and carried by the legs. */
export function hem(sheets: Sheet[]) {
  return (bone: (name: string) => number): THREE.BufferGeometry => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const si: number[] = [];
    const sw: number[] = [];
    const knit: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    const n = new THREE.Vector3();
    const COLS = 30;
    const down = Array.from({ length: 10 }, (_, r) => r / 9);
    for (const s of sheets) {
      const base = new THREE.Color(s.colour);
      const trim = new THREE.Color(s.trim ?? s.colour);
      // The trim begins along a line, so there are two rows there, one of each colour.
      const rows: number[] = s.trim === undefined ? down : [...down.slice(0, -1), 0.95, 0.9501, 1];
      const ROWS = rows.length - 1;
      for (const face of [1, -1]) {
        const first = pos.length / 3;
        for (const t of rows) {
          const y = s.from + (s.to - s.from) * t;
          const under = s.tuck === undefined ? 0 : smooth(s.tuck - 0.012, s.tuck + 0.02, y);
          for (let k = 0; k <= COLS; k++) {
            const u = (k / COLS) * 2 - 1;
            const a = s.round > 0 ? u * s.round : Math.PI + u * -s.round;
            const fold = Math.sin(a * 9 + 1) * 0.5 + Math.sin(a * 5) * 0.5;
            const w = s.wide[0] + (s.wide[1] - s.wide[0]) * t ** 0.8 + fold * 0.014 * t - (face < 0 ? 0.005 : 0) - 0.017 * under;
            const x = Math.sin(a) * w;
            const z = Math.cos(a) * w * (0.74 + 0.16 * t) * (s.deep ?? 1) - 0.004;
            pos.push(x, y, z);
            n.set(Math.sin(a), (s.wide[1] - s.wide[0]) / Math.max(0.1, s.from - s.to), Math.cos(a) / 0.8)
              .normalize()
              .multiplyScalar(face);
            nor.push(n.x, n.y, n.z);
            c.copy(t > 0.95 ? trim : base).multiplyScalar((face > 0 ? 0.92 : 0.45) + 0.1 * fold * t);
            col.push(c.r, c.g, c.b);
            knit.push(s.kind ? wear.CLOTH[s.kind] : -1);
            // Down the leg it goes with the thigh, the front more than the back, and past the knee with what hangs from there.
            const left = smooth(-0.07, 0.07, x);
            const leg = smooth(0.92, 0.7, y) * lerp(0.72 + 0.23 * smooth(-0.1, 0.1, z), 0.97, smooth(0.7, 0.5, y));
            const past = smooth(0.545, 0.435, y);
            const side = left > 0.5 ? 'L' : 'R';
            const most = Math.max(left, 1 - left);
            const other = side === 'L' ? 'R' : 'L';
            si.push(bone('hips'), bone('lap' + side), bone((past > 0.5 ? 'drop' : 'lap') + other), bone('drop' + side));
            sw.push(1 - leg, leg * most * (1 - past), leg * (1 - most), leg * most * past);
          }
        }
        for (let r = 0; r < ROWS; r++)
          for (let k = 0; k < COLS; k++) {
            const a = first + r * (COLS + 1) + k;
            const b = a + COLS + 1;
            if (face > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
            else idx.push(a, a + 1, b, a + 1, b + 1, b);
          }
      }
    }
    const g = new THREE.BufferGeometry();
    const f = (x: number[], size: number) => new THREE.Float32BufferAttribute(x, size);
    g.setAttribute('position', f(pos, 3));
    g.setAttribute('normal', f(nor, 3));
    g.setAttribute('color', f(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', f(sw, 4));
    g.setAttribute('aKnit', f(knit, 1));
    g.setIndex(idx);
    return g;
  };
}

const ball = (keep: Keep, m: THREE.Material, at: [number, number, number], size: [number, number, number]) => {
  const o = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 20, 14)), m);
  o.position.set(...at);
  o.scale.set(...size);
  return o;
};

/** A square of cotton folded in two, close over the hair, drawn along the jaw and knotted under the chin. */
export const headscarf =
  (colour: number, edge: number) =>
  (keep: Keep, skull: Skull): THREE.Object3D => {
    const g = new THREE.Group();
    const scalp = new Scalp(skull);
    const [ROUND, BACK] = [72, 28];
    const base = new THREE.Color(colour);
    const line = new THREE.Color(edge);
    const col = new THREE.Color();
    // Under the chin, in the body's own space as the scalp is.
    const knot = new THREE.Vector3(0, 1.575 + skull.chin * 0.97 - 0.006, 0.034 + 0.05);
    const d = new THREE.Vector3();
    const p = new THREE.Vector3();
    // The edge round the face, from the top of the head to the knot, for the left side.
    const w = (y: number) => skull.halfWidth(y);
    const edgeLine = new THREE.CatmullRomCurve3(
      [
        [0, 0.1215, 0.004],
        [0.05, 0.1045, 0.008],
        [0.083, 0.05, 0.012],
        [w(0) + 0.008, 0, 0.012],
        [w(-0.04) + 0.0065, -0.045, 0.014],
        [w(-0.08) + 0.004, skull.rim(1.1) - 0.004, 0.024],
        [0.024, skull.rim(0.4) - 0.006, 0.044],
        [0.004, knot.y - 1.575, 0.05],
      ].map(([x, y, z]) => new THREE.Vector3(x, y + 1.575, z + 0.034)),
      false,
      'centripetal',
    );
    const e = new THREE.Vector3();
    const sheet = (off: number, inside: boolean) => {
      const pos: number[] = [];
      const color: number[] = [];
      const index: number[] = [];
      for (let j = 0; j <= BACK; j++)
        for (let i = 0; i <= ROUND; i++) {
          // Closest together at the edge, which is folded under and is all that is seen from the front.
          const t = (j / BACK) ** 1.45;
          const u = (i / ROUND) * 2 - 1;
          // Round the face from one side of the chin over the head to the other, and from its edge to the back.
          const a = u * lerp(2.5, Math.PI, smooth(0.1, 0.5, t));
          const top = Math.cos(a);
          const b = lerp(0.1, -1.56, t ** 0.9);
          d.set(Math.sin(a) * Math.cos(b), top * Math.cos(b), Math.sin(b)).normalize();
          // Loose behind, where the hair is pinned up under it, and with creases that run to the knot.
          const under = smooth(-0.25, -0.75, d.y);
          const crease =
            (0.0016 * Math.sin(a * 7 + 5 * t + 2 * Math.sin(a * 3)) + 0.0012 * Math.sin(a * 13 - 9 * t)) *
            smooth(1, -0.2, top) *
            smooth(0, 0.2, t);
          const slack = 0.0155 + 0.011 * smooth(0.1, 0.7, t) * (1 - under) + crease;
          p.copy(d)
            .multiplyScalar(scalp.reach(d) + slack)
            .add(CROWN);
          p.y = Math.max(p.y, 1.468 + 0.01 * t);
          edgeLine.getPoint(Math.abs(u), e);
          if (u < 0) e.x = -e.x;
          p.lerp(e, 1 - smooth(0, 0.34, t));
          // Folds fan out from the knot, up the cheeks and back over the ears, and are gone by the top of the head.
          const pull = smooth(0.8, -0.45, top) * smooth(0.02, 0.1, t) * smooth(0.95, 0.6, t);
          const gather = pull * (0.0045 + 0.0052 * Math.sin(t * 25 - 2.4 * top) + 0.0028 * Math.sin(t * 47 + 3.1 * top + 1));
          // On top it lies in one or two loose ones across, and its edge is not cut to a line.
          const loose = (1 - pull) * smooth(0.03, 0.2, t) * (0.0024 + 0.0034 * Math.sin(t * 17 + 1.4 * Math.sin(a * 2)));
          const edgeways = smooth(0.12, 0, t) * (0.0011 * Math.sin(u * 17 + 1) + 0.0008 * Math.sin(u * 41));
          p.addScaledVector(
            d,
            gather + loose + edgeways + 0.0017 * Math.sin(Math.PI * clamp(t / 0.07)) - off - 0.0018 * smooth(0.012, 0, t),
          );
          pos.push(p.x, p.y - 1.575, p.z - 0.034);
          col
            .copy(base)
            .lerp(line, 0.42 * smooth(0.04, 0.052, t) * smooth(0.078, 0.066, t))
            .multiplyScalar(inside ? 0.4 : 0.93 + 30 * crease + 30 * (gather + loose - 0.0034));
          color.push(col.r, col.g, col.b);
          if (i && j) {
            const k = j * (ROUND + 1) + i;
            const o = k - ROUND - 1;
            if (inside) index.push(o - 1, o, k - 1, o, k, k - 1);
            else index.push(o - 1, k - 1, o, o, k - 1, k);
          }
        }
      const s = keep(new THREE.BufferGeometry());
      s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      s.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      s.setIndex(index);
      s.computeVertexNormals();
      return s;
    };
    const m = keep(new THREE.MeshStandardMaterial({ color: colour }));
    g.add(new THREE.Mesh(sheet(0, false), m), new THREE.Mesh(sheet(0.0022, true), m));
    const [y, z] = [knot.y - 1.575, knot.z - 0.034];
    g.add(ball(keep, m, [0, y - 0.002, z + 0.004], [0.0125, 0.0105, 0.011]));
    g.userData.knot = { y: y - 0.004, z: z + 0.006 };
    // The two ends, flat and pointed.
    for (const s of [1, -1]) {
      const tail = keep(new THREE.PlaneGeometry(1, 1, 5, 9));
      const q = tail.attributes.position;
      for (let i = 0; i < q.count; i++) {
        const t = 0.5 - q.getY(i);
        const w = (0.011 + 0.024 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.75)) * (1 - smooth(0.7, 1, t) * 0.75);
        const x = q.getX(i) * w;
        q.setXYZ(i, x + s * (0.006 + 0.03 * t), -0.092 * t, 0.006 + 0.004 * Math.sin(x * 420 + s) + 0.009 * Math.sin(t * 2.6));
      }
      tail.computeVertexNormals();
      const back = keep(tail.clone());
      back.setIndex([...tail.index!.array].reverse());
      back.computeVertexNormals();
      for (const f of [tail, back]) {
        const o = new THREE.Mesh(f, m);
        o.position.set(0, y - 0.004, z + 0.006);
        g.add(o);
      }
    }
    return g;
  };

export const woolHat = (colour: number, band: number) => (keep: Keep, skull: Skull) => {
  const g = new THREE.Group();
  const shell = keep(new THREE.SphereGeometry(1, 120, 28, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const p = shell.attributes.position;
  const CUFF = 24;
  const a = new THREE.Color(colour);
  const b = new THREE.Color(band);
  const v = new THREE.Vector3();
  const out = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const rib = 1 + 0.016 * Math.cos(Math.atan2(v.x, v.z) * 30) * smooth(0.3, 0.2, v.y);
    const cuff = v.y < 0.24 ? 1.05 - 0.05 * smooth(0.14, 0, v.y) : 1;
    p.setXYZ(i, v.x * 0.0945 * rib * cuff, 0.026 + v.y * 0.112, -0.034 + v.z * 0.12 * rib * cuff);
  }
  const scalp = new Scalp(skull);
  shell.rotateX(-0.12);
  scalp.clear(shell, (y) => 0.009 + 0.002 * smooth(0.06, 0.03, y));
  shell.computeVertexNormals();
  // Coloured stitch by stitch, each a whole square of the shape, so that the pattern has clean steps to it.
  const flat = keep(shell.toNonIndexed());
  const at = shell.index!.array;
  const c = new Float32Array(at.length * 3);
  const stitch = (col: number, row: number): boolean => {
    if (row >= CUFF) return true;
    const along = Math.abs((col % 10) - 4.5) - 0.5;
    const off = Math.abs(row - 18);
    return (along + off >= 3 && along + off <= 4 && off <= 3) || (off === 0 && along === 0) || (row === 12 && col % 4 < 2);
  };
  for (let k = 0; k < at.length; k += 3) {
    // Which square a triangle belongs to, from its first corner of all: 121 to a row.
    const [i, j, l] = [at[k], at[k + 1], at[k + 2]];
    const col = Math.min(i % 121, j % 121, l % 121);
    const row = Math.floor(Math.min(i, j, l) / 121);
    out.copy(stitch(col, row) ? b : a);
    for (let n = 0; n < 3; n++) out.toArray(c, (k + n) * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = keep(new THREE.MeshStandardMaterial({ color: band }));
  const hat = new THREE.Group();
  hat.add(new THREE.Mesh(flat, m), ball(keep, m, [0, 0.153, -0.054], [0.022, 0.021, 0.022]));
  // Its inside, seen from below when the head goes back.
  const lining = keep(new THREE.SphereGeometry(1, 40, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
  lining.scale(0.0925, 0.109, 0.1175).translate(0, 0.0275, -0.034);
  lining.rotateX(-0.12);
  scalp.clear(lining, () => 0.0065);
  lining.setIndex([...lining.index!.array].reverse());
  lining.computeVertexNormals();
  hat.add(new THREE.Mesh(lining, keep(new THREE.MeshStandardMaterial({ color: a.clone().multiplyScalar(0.35) }))));
  g.add(hat);
  return g;
};

/** Spectacles: round wire, or something heavier. */
export const glasses = (colour: number, thick: number) => (keep: Keep) => {
  const g = new THREE.Group();
  const m = keep(new THREE.MeshStandardMaterial({ color: colour }));
  for (const s of [1, -1]) {
    const rim = new THREE.Mesh(keep(new THREE.TorusGeometry(0.0205, thick, 6, 22)), m);
    rim.position.set(0.0335 * s, 0.008, 0.0965);
    rim.rotation.y = 0.22 * s;
    const arm = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0015, 0.0015, 0.1, 5)), m);
    arm.position.set(0.075 * s, 0.01, 0.045);
    arm.rotation.set(Math.PI / 2, 0, 0.4 * s);
    g.add(rim, arm);
  }
  const bridge = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0016, 0.0016, 0.026, 5)), m);
  bridge.position.set(0, 0.011, 0.1);
  bridge.rotation.z = Math.PI / 2;
  g.add(bridge);
  return g;
};

/** A carpenter's pencil, where she will look for it last. */
const pencil = (keep: Keep) => {
  const m = keep(new THREE.MeshStandardMaterial({ color: 0x8f4a33 }));
  const o = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0032, 0.0036, 0.088, 6)), m);
  o.position.set(-0.0815, 0.03, -0.052);
  o.rotation.set(1.3, 0, 0.02);
  return o;
};

export const hair = (dark: number, mid: number, light: number, long: number, more: Partial<HairLook> = {}): HairLook => ({
  dark,
  mid,
  light,
  long,
  fringe: true,
  beard: 0,
  ...more,
});

export const LOOKS: Record<PersonId, FolkLook> = {
  nora: {
    scale: 0.93,
    girth: 1.14,
    woman: true,
    face: {
      skin: 0xe2b9a2,
      brow: 0xa39b92,
      iris: 0x5a7f9c,
      ruddy: 0.4,
      bushy: 0.5,
      bones: { age: 0.95, full: 0.15, jaw: 0.96, long: 0.97, lips: 0.7, hood: 0.7, nose: { long: 1.02, wide: 1.02, hump: 0.4 } },
    },
    hair: hair(0x8f8b86, 0xb5b1aa, 0xdedad3, 0.1, { capped: true, style: 'swept' }),
    headCloth: 'cotton',
    head: headscarf(0x7c3038, 0xcdbf9f),
    body: 0xcfc8b8,
    sleeve: 0xcfc8b8,
    collar: 0xcfc8b8,
    // The same as her skirt: it is what is under it.
    trousers: 0x55544f,
    socks: 0x6b5a4c,
    boots: 0x2b1a16,
    knit: false,
    neck: 'none',
    wear: [
      wear.coat({
        colour: 0x2b3850,
        kind: 'knit',
        gap: [0.004, 0.003, 0.06],
        shut: 1.24,
        // No longer than this, or her skirt comes up through it as she sits.
        to: 0.932,
        thick: 0.0062,
        bands: 0x263248,
        buttons: { colour: 0x1a1d26, at: [1.225, 1.16, 1.095, 1.03, 0.975], across: 0 },
      }),
      wear.shirt(0xd8d2c4, 0.3, 0.012, 0.007, 0.003),
    ],
    // It starts hardly above the edge of the cardigan: sitting, the top of it would come through the wool.
    hem: hem([{ colour: 0x55544f, from: 0.957, to: 0.4, wide: [0.162, 0.235], round: Math.PI, trim: 0x4c4b47, tuck: 0.95 }]),
  },
  packie: {
    scale: 1.03,
    girth: 1.2,
    face: {
      skin: 0xdfb298,
      brow: 0x8c8379,
      iris: 0x5b7690,
      ruddy: 0.65,
      stubble: 0.9,
      beard: 0x9b958c,
      bushy: 2,
      bones: {
        age: 0.88,
        man: true,
        full: 0.05,
        jaw: 1.06,
        long: 1.02,
        ridge: 1.4,
        hood: 0.75,
        nose: { long: 1.12, wide: 1.2, hump: 0.7 },
      },
    },
    hair: hair(0x6a645d, 0x97918a, 0xc7c2ba, 0.06, { capped: true, fringe: false, back: 1 }),
    cap: 0x5d5a44,
    body: 0x7b7460,
    sleeve: 0x7b7460,
    collar: 0x6d6753,
    trousers: 0x3b3c38,
    boots: 0x23302a,
    wellies: true,
    knit: true,
    stitch: 0.5,
    neck: 'none',
    wear: [
      wear.trousers(0x3b3c38, 'twill', 0.3),
      wear.wellingtons(0x23302a),
      wear.coat({
        colour: 0x6b5a40,
        kind: 'tweed',
        gap: [0.055, 0.03, 0.075],
        shut: 1.06,
        to: 0.8,
        thick: 0.014,
        lapels: { wide: 0.05 },
        pockets: [{ x: 0.108, y: 0.955, wide: 0.11, deep: 0.04 }],
      }),
      wear.shirt(0xc9c6bb, 0.26, 0.004, 0, 0.0075),
      // Tied shut with twine.
      wear.twine(0xa98d54, 1.05, 0.017),
    ],
  },
  sorcha: {
    scale: 1.0,
    girth: 1.0,
    woman: true,
    face: {
      skin: 0xe4b69b,
      brow: 0x3f2413,
      iris: 0x6b7a45,
      ruddy: 0.6,
      rouge: 0.12,
      freckles: 0.35,
      bushy: 0.8,
      bones: {
        soft: 0.75,
        age: 0.3,
        calm: 0.8,
        taper: 0.5,
        slim: 0.6,
        full: 0.05,
        jaw: 0.91,
        long: 0.95,
        eyes: 1.22,
        lips: 1.25,
        mouth: 0.93,
        nose: { long: 0.92, wide: 0.8, hump: 0.25, up: 0.3 },
      },
    },
    hair: hair(0x2c170d, 0x5f3820, 0x99643a, 0.55, { style: 'bun', front: 'swept' }),
    head: pencil,
    body: 0xb9b6a8,
    sleeve: 0xb9b6a8,
    collar: 0xb9b6a8,
    trousers: 0x33465a,
    boots: 0x3a2a1e,
    knit: false,
    neck: 'none',
    wear: [wear.trousers(0x33465a), wear.dungarees(0x33465a), wear.shirt(0xbfbcae, 0.34, 0.004, 0.008, 0.0085)],
  },
  tadhg: {
    scale: 0.77,
    girth: 0.94,
    face: {
      skin: 0xf0c7b0,
      brow: 0x8f5226,
      iris: 0x5a8fb0,
      ruddy: 0.4,
      freckles: 1,
      bushy: 0.5,
      bones: {
        age: 0,
        long: 0.86,
        jaw: 0.94,
        full: 0.55,
        ridge: 0,
        eyes: 1.22,
        chin: 0.85,
        lips: 0.92,
        nose: { long: 0.7, wide: 0.9, up: 1 },
      },
    },
    hair: hair(0x4f2814, 0x8f522d, 0xbd8250, 0.22, { style: 'mop' }),
    body: 0x4a6650,
    sleeve: 0x4a6650,
    collar: 0x42594a,
    trousers: 0x4d4f52,
    shorts: {},
    socks: 0xb9b4a4,
    boots: 0x4a3020,
    knit: true,
    stitch: 0.5,
    neck: 'none',
    wear: [
      wear.shirt(0xd5d2c6, 0.3, 0.011, 0, 0.003),
      wear.elbows(0x8a6a48),
      wear.welt(0x42594a, 0.935, 0.985, 0.009),
      // One up, one down.
      wear.band(0xb9b4a4, 0.1, 0.42, 0.004, ['leg', 'sock'], false, 1),
      wear.band(0x7d2f2c, 0.385, 0.4, 0.006, ['leg'], false, 1),
      wear.band(0xb9b4a4, 0.13, 0.2, 0.011, ['leg', 'sock'], false, -1),
      wear.band(0xa9a494, 0.15, 0.17, 0.016, ['leg', 'sock'], false, -1),
    ],
  },
  grainne: {
    scale: 1.03,
    girth: 1.0,
    woman: true,
    face: {
      skin: 0xdfae90,
      brow: 0x1d120c,
      iris: 0x5a3f28,
      ruddy: 0.62,
      freckles: 0.15,
      bushy: 0.95,
      bones: {
        age: 0.14,
        soft: 0.9,
        calm: 0.8,
        taper: 0.42,
        slim: 0.6,
        full: 0.15,
        jaw: 0.97,
        long: 0.95,
        eyes: 1.22,
        lips: 1.25,
        mouth: 0.92,
        nose: { long: 0.84, wide: 0.85, up: 0.5 },
      },
    },
    hair: hair(0x0f0a08, 0x2a1c16, 0x55402f, 1.0, { style: 'tail', front: 'fringe' }),
    body: 0xc07a2c,
    sleeve: 0xc07a2c,
    collar: 0x23262c,
    trousers: 0x2f3642,
    shorts: { below: 0x1b1c20 },
    socks: 0x2f3642,
    boots: 0x17191d,
    gloves: 0xc9ccc8,
    knit: false,
    wear: [
      wear.jersey(0xb8752c, 0x23262c),
      wear.band(0xd8d5cb, 0.345, 0.375, 0.004, ['leg']),
      wear.band(0x2f3642, 0.1, 0.345, 0.003, ['leg', 'sock']),
    ],
  },
  colm: {
    strap: true,
    scale: 1.05,
    girth: 1.1,
    face: {
      skin: 0xe3b59d,
      brow: 0x4a3a30,
      iris: 0x55704e,
      ruddy: 0.5,
      stubble: 0.25,
      beard: 0x4a3f38,
      bushy: 1.5,
      bones: { age: 0.62, man: true, full: 0.65, jaw: 1.1, long: 1, ridge: 0.8, hood: 0.35, nose: { long: 1, wide: 1.22, up: 0.3 } },
    },
    hair: hair(0x3a2d26, 0x6a5a4e, 0x9c8f83, 0.12, { fringe: false, back: 0.8, capped: true }),
    cap: 0x1f3d33,
    body: 0xc3cad0,
    sleeve: 0xc3cad0,
    collar: 0xc3cad0,
    trousers: 0x2a2f33,
    knit: false,
    neck: 'none',
    wear: [
      wear.trousers(0x2a2f33, 'serge', 0.11),
      wear.buttoned(0xc9d0d6),
      wear.tie(0x23282b, 1.12, 1.2),
      wear.coat({
        colour: 0x2b3d36,
        kind: 'serge',
        gap: [0.03, 0.001, 0.07],
        shut: 1.2,
        to: 0.81,
        lapels: { wide: 0.05 },
        buttons: { colour: 0xb8974a, metal: true, at: [1.18, 1.1, 1.02, 0.94], across: 0.012 },
        pockets: [
          { x: 0.105, y: 0.95, wide: 0.11, deep: 0.042 },
          { x: 0.085, y: 1.235, wide: 0.075, deep: 0.03 },
        ],
      }),
      wear.sling(0x55321a, 0.0215, 1, 0.086),
      // Bicycle clips.
      wear.band(0xa7abab, 0.142, 0.152, 0.0235, ['leg', 'sock'], true),
    ],
  },
  ingrid: {
    scale: 1.04,
    girth: 1.04,
    woman: true,
    face: {
      skin: 0xe3b394,
      brow: 0xa98a5c,
      iris: 0x7aa3bd,
      ruddy: 0.85,
      freckles: 0.45,
      bones: {
        age: 0.52,
        full: 0.15,
        jaw: 1.09,
        soft: 0.6,
        slim: 0.5,
        taper: 0.12,
        long: 1.02,
        ridge: 0.45,
        lips: 1.15,
        mouth: 0.95,
        hood: 0.3,
        nose: { long: 1, wide: 0.8, up: 0.3 },
      },
    },
    hair: hair(0xa98a58, 0xd4ba85, 0xf3e4bd, 0.8, { capped: true, style: 'plait' }),
    headCloth: 'wool',
    head: woolHat(0x24476b, 0xe9e2d0),
    body: 0x3f566a,
    sleeve: 0x3f566a,
    collar: 0x3f566a,
    trousers: 0x5d5a48,
    boots: 0x4a3524,
    knit: true,
    stitch: 0.5,
    neck: 'roll',
    wear: [
      wear.trousers(0x5d5a48),
      wear.patchPockets(0x5d5a48, [
        [0.9, 0.66],
        [-0.9, 0.66],
        [0.9, 0.5],
        [-0.9, 0.5],
      ]),
      wear.coat({
        colour: 0xa8382b,
        kind: 'oilskin',
        gap: [0.05, 0.035, 0.07],
        shut: 1.1,
        to: 0.8,
        thick: 0.015,
        pockets: [
          { x: 0.11, y: 0.93, wide: 0.11, deep: 0.1 },
          { x: 0.105, y: 1.24, wide: 0.08, deep: 0.03 },
        ],
      }),
      wear.collar({
        colour: 0xa8382b,
        kind: 'oilskin',
        open: 0.75,
        round: 0.078,
        tall: 0.036,
        fall: 0.05,
        point: 0.012,
        out: 0.02,
        thick: 0.004,
        above: 0.004,
      }),
    ],
  },
  delia: {
    scale: 0.92,
    girth: 1.26,
    woman: true,
    face: {
      skin: 0xe8bfab,
      brow: 0xb9b1a8,
      iris: 0x7288a0,
      ruddy: 0.45,
      bushy: 0.4,
      rouge: 0.25,
      bones: { age: 0.9, full: 0.95, jaw: 1.04, long: 0.95, lips: 0.8, hood: 0.4, nose: { long: 0.95, wide: 1.1, up: 0.4 } },
    },
    hair: hair(0xb5b0aa, 0xd9d5cf, 0xf4f1ec, 0.12, { style: 'bun', back: 0.25 }),
    head: glasses(0x5a4632, 0.0017),
    body: 0x54415a,
    sleeve: 0x54415a,
    collar: 0x54415a,
    trousers: 0x7a5a48,
    socks: 0x7a5a48,
    knit: false,
    neck: 'none',
    wear: [
      wear.coat({
        colour: 0x54415a,
        kind: 'jersey',
        gap: [0.003, 0.002, 0.05],
        shut: 1.31,
        // The rest of it is under the apron.
        to: 1.005,
        thick: 0.008,
        bands: 0x4c3a52,
        buttons: { colour: 0x2e2433, at: [1.3], across: 0 },
      }),
      wear.shirt(0xd9d2c4, 0.22, 0.014, 0.007, 0.004),
      wear.bib(0xd8d0bd, 1.27, 0.014),
    ],
    hem: hem([
      { colour: 0x54415a, from: 0.995, to: 0.4, wide: [0.182, 0.25], round: Math.PI, deep: 1.1 },
      { colour: 0xd8d0bd, from: 1.03, to: 0.48, wide: [0.187, 0.253], round: 1.15, trim: 0x8f4f47, deep: 1.1 },
    ]),
  },
};
/** The old woman at a door in the glen: a wraparound apron over a dark cardigan, thick stockings and flat shoes. */
export const WATCHER: FolkLook = {
  scale: 0.9,
  girth: 1.14,
  woman: true,
  face: {
    skin: 0xe0b69e,
    brow: 0xa8a097,
    iris: 0x6d7f74,
    ruddy: 0.6,
    bushy: 0.45,
    bones: { age: 1, full: 0.4, jaw: 1, long: 0.94, lips: 0.65, hood: 0.8, nose: { long: 1.05, wide: 1.12, hump: 0.25 } },
  },
  hair: hair(0x8d8983, 0xbab6b0, 0xe2dfda, 0.1, { style: 'bun', back: 0.35 }),
  body: 0x2c2a30,
  sleeve: 0x2c2a30,
  collar: 0x2c2a30,
  trousers: 0x6a5243,
  socks: 0x6a5243,
  boots: 0x1d1715,
  knit: false,
  neck: 'none',
  wear: [
    wear.coat({
      colour: 0x2c2a30,
      kind: 'knit',
      gap: [0.02, 0.02, 0.06],
      shut: 1.24,
      to: 0.93,
      bands: 0x26242a,
    }),
    wear.shirt(0xcfc7ba, 0.24, 0.006, 0, 0.004),
    wear.crossover(0x5b6f96, 0xd9d3c3, 0.017),
  ],
  hem: hem([
    { colour: 0x3a3335, from: 1.0, to: 0.36, wide: [0.165, 0.238], round: Math.PI },
    { colour: 0x5b6f96, from: 1.03, to: 0.43, wide: [0.176, 0.25], round: 2.5, trim: 0x4a5c80 },
  ]),
};
export { bake };
