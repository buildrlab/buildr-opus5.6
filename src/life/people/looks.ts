/** The eight who come over once lamps are lit: what each of them looks like and wears. */
import * as THREE from 'three';
import type { PersonId } from '../../story/people';
import { smooth } from '../rig';
import { bake, type FolkLook } from '../player/folk';
import type { HairLook } from '../player/hair';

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
    const ROWS = 9;
    for (const s of sheets) {
      const base = new THREE.Color(s.colour);
      const trim = new THREE.Color(s.trim ?? s.colour);
      for (const face of [1, -1]) {
        const first = pos.length / 3;
        for (let r = 0; r <= ROWS; r++) {
          const t = r / ROWS;
          const y = s.from + (s.to - s.from) * t;
          for (let k = 0; k <= COLS; k++) {
            const u = (k / COLS) * 2 - 1;
            const a = s.round > 0 ? u * s.round : Math.PI + u * -s.round;
            const fold = Math.sin(a * 9 + 1) * 0.5 + Math.sin(a * 5) * 0.5;
            const w = s.wide[0] + (s.wide[1] - s.wide[0]) * t ** 0.8 + fold * 0.014 * t - (face < 0 ? 0.005 : 0);
            const x = Math.sin(a) * w;
            const z = Math.cos(a) * w * (0.74 + 0.16 * t) - 0.004;
            pos.push(x, y, z);
            n.set(Math.sin(a), (s.wide[1] - s.wide[0]) / Math.max(0.1, s.from - s.to), Math.cos(a) / 0.8)
              .normalize()
              .multiplyScalar(face);
            nor.push(n.x, n.y, n.z);
            c.copy(t > 0.93 ? trim : base).multiplyScalar((face > 0 ? 0.92 : 0.45) + 0.1 * fold * t);
            col.push(c.r, c.g, c.b);
            knit.push(-1);
            // Down the leg it goes with the thigh, the front more than the back, and with the shin past the knee.
            const left = smooth(-0.07, 0.07, x);
            const leg = smooth(0.92, 0.7, y) * (0.72 + 0.23 * smooth(-0.1, 0.1, z));
            const shin = smooth(0.52, 0.38, y) * 0.45;
            const side = left > 0.5 ? 'L' : 'R';
            const most = Math.max(left, 1 - left);
            si.push(bone('hips'), bone('thigh' + side), bone('thigh' + (side === 'L' ? 'R' : 'L')), bone('knee' + side));
            sw.push(1 - leg, leg * most * (1 - shin), leg * (1 - most), leg * most * shin);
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

/** A square of cotton over the head, knotted under the chin. */
const headscarf = (colour: number, spot: number) => (keep: Keep) => {
  const g = new THREE.Group();
  const shell = keep(new THREE.SphereGeometry(1, 48, 28));
  const p = shell.attributes.position;
  const c = new Float32Array(p.count * 3);
  const a = new THREE.Color(colour);
  const b = new THREE.Color(spot);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The front edge runs from the hairline down past the cheeks: whatever is ahead of it is drawn back to it.
    const edge = 0.36 + 0.34 * smooth(0.9, 0.2, v.y) - 0.3 * smooth(-0.1, -0.8, v.y);
    const z = Math.min(v.z, edge);
    const slim = v.y < 0 ? 1 - 0.32 * v.y * v.y : 1;
    const fold = 1 + 0.018 * Math.sin(v.y * 16 + v.x * 5) * smooth(0.3, -0.6, v.y);
    p.setXYZ(
      i,
      v.x * 0.127 * slim * fold,
      0.02 + v.y * (v.y > 0 ? 0.13 - 0.016 * smooth(0, 0.5, v.z) : 0.144),
      -0.03 + z * 0.136 * fold - (z < 0 ? 0.012 * smooth(0, -1, v.y) : 0),
    );
    const dot = Math.sin(v.x * 26) * Math.sin(v.y * 26 + 1) * Math.sin(v.z * 26) > 0.42 ? 1 : 0;
    (dot ? b : a).toArray(c, i * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(c, 3));
  // What was drawn back lies flat over the face opening: leave it out.
  const index = shell.index!.array;
  const keepers: number[] = [];
  const src = new THREE.SphereGeometry(1, 48, 28).attributes.position;
  for (let i = 0; i < index.length; i += 3) {
    let open = 0;
    for (let k = 0; k < 3; k++) {
      v.fromBufferAttribute(src, index[i + k]);
      if (v.z > 0.36 + 0.34 * smooth(0.9, 0.2, v.y) - 0.3 * smooth(-0.1, -0.8, v.y)) open++;
    }
    if (open < 3) keepers.push(index[i], index[i + 1], index[i + 2]);
  }
  shell.setIndex(keepers);
  shell.computeVertexNormals();
  const m = keep(new THREE.MeshStandardMaterial({ color: colour }));
  g.add(new THREE.Mesh(shell, m));
  // Its inside, seen past the cheek.
  const lining = keep(shell.clone());
  lining.setIndex(keepers.slice().reverse());
  const dim = lining.attributes.color;
  for (let i = 0; i < dim.count; i++) a.toArray(dim.array, i * 3);
  for (let i = 0; i < dim.array.length; i++) dim.array[i] *= 0.4;
  lining.computeVertexNormals();
  lining.scale(0.985, 0.985, 0.985);
  g.add(new THREE.Mesh(lining, m));
  g.add(ball(keep, m, [0, -0.118, 0.05], [0.017, 0.013, 0.013]));
  for (const s of [1, -1]) {
    const tail = ball(keep, m, [0.018 * s, -0.142, 0.058], [0.012, 0.03, 0.006]);
    tail.rotation.z = 0.5 * s;
    g.add(tail);
  }
  return g;
};

export const woolHat = (colour: number, band: number) => (keep: Keep) => {
  const g = new THREE.Group();
  const shell = keep(new THREE.SphereGeometry(1, 120, 28, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const p = shell.attributes.position;
  const c = new Float32Array(p.count * 3);
  const a = new THREE.Color(colour);
  const b = new THREE.Color(band);
  const v = new THREE.Vector3();
  const out = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const rib = 1 + 0.02 * Math.cos(Math.atan2(v.x, v.z) * 26);
    const cuff = v.y < 0.24 ? 1.045 - 0.06 * smooth(0.14, 0, v.y) : 1;
    p.setXYZ(i, v.x * 0.119 * rib * cuff, 0.044 + v.y * 0.108, -0.022 + v.z * 0.127 * rib * cuff);
    const star = v.y > 0.36 && v.y < 0.56 && Math.sin(Math.atan2(v.x, v.z) * 12) > 0 !== v.y > 0.46;
    out.copy(v.y < 0.24 || star ? b : a).multiplyScalar(0.9 + 4 * (rib - 1));
    out.toArray(c, i * 3);
  }
  shell.setAttribute('color', new THREE.BufferAttribute(c, 3));
  shell.computeVertexNormals();
  const m = keep(new THREE.MeshStandardMaterial({ color: band }));
  const hat = new THREE.Group();
  hat.add(new THREE.Mesh(shell, m), ball(keep, m, [0, 0.166, -0.024], [0.027, 0.025, 0.027]));
  // Its inside, seen from below when the head goes back.
  const lining = keep(new THREE.SphereGeometry(1, 40, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
  lining.scale(0.1185, 0.106, 0.1265).translate(0, 0.0445, -0.022);
  lining.setIndex([...lining.index!.array].reverse());
  lining.computeVertexNormals();
  hat.add(new THREE.Mesh(lining, keep(new THREE.MeshStandardMaterial({ color: a.clone().multiplyScalar(0.35) }))));
  hat.rotation.x = -0.12;
  g.add(hat);
  return g;
};

const glasses = (keep: Keep) => {
  const g = new THREE.Group();
  const m = keep(new THREE.MeshStandardMaterial({ color: 0x5a4632 }));
  for (const s of [1, -1]) {
    const rim = new THREE.Mesh(keep(new THREE.TorusGeometry(0.0205, 0.0017, 6, 22)), m);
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
  const m = keep(new THREE.MeshStandardMaterial({ color: 0xc8452a }));
  const o = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0038, 0.0038, 0.13, 6)), m);
  o.position.set(-0.106, 0.028, 0.006);
  o.rotation.set(1.35, 0, 0.12);
  return o;
};

const hair = (dark: number, mid: number, light: number, long: number, more: Partial<HairLook> = {}): HairLook => ({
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
    face: { skin: 0xebcfbf, brow: 0xaaa39a, iris: 0x4c7391 },
    hair: hair(0x8f8b86, 0xb5b1aa, 0xdedad3, 0.1, { capped: true }),
    head: headscarf(0x9c2f3a, 0xf0e4cf),
    body: 0x24365a,
    sleeve: 0x24365a,
    collar: 0x1d2c4a,
    trousers: 0x4b3d35,
    socks: 0x4b3d35,
    boots: 0x2b1a16,
    knit: true,
    hem: hem([{ colour: 0x5a5b57, from: 1.0, to: 0.36, wide: [0.168, 0.255], round: Math.PI, trim: 0x4a4b48 }]),
  },
  packie: {
    scale: 1.03,
    girth: 1.2,
    face: { skin: 0xe3bda6, brow: 0x8c8379, iris: 0x55708a },
    hair: hair(0x6a645d, 0x97918a, 0xc7c2ba, 0.06, { capped: true, fringe: false, beard: 0.28 }),
    cap: 0x5d5a44,
    body: 0xb9a26f,
    sleeve: 0x6d5b41,
    collar: 0x6d5b41,
    trousers: 0x3b3c38,
    boots: 0x27382c,
    wellies: true,
    knit: true,
    over: { kind: 'jacket', colour: 0x75613f },
    hem: hem([
      { colour: 0x75613f, from: 1.0, to: 0.79, wide: [0.178, 0.212], round: -(Math.PI - 0.42) },
      // Tied shut with twine.
      { colour: 0xc9a864, from: 1.062, to: 1.048, wide: [0.19, 0.19], round: Math.PI },
    ]),
  },
  sorcha: {
    scale: 1.0,
    girth: 1.0,
    woman: true,
    face: { skin: 0xeccebc, brow: 0x4a2a16, iris: 0x5b7a45 },
    hair: hair(0x2c170d, 0x5f3820, 0x99643a, 0.55),
    bun: true,
    head: pencil,
    body: 0xd8cdb4,
    sleeve: 0xd8cdb4,
    collar: 0xcfc3a8,
    trousers: 0x34506b,
    knit: false,
    over: { kind: 'bib', colour: 0x34506b },
  },
  tadhg: {
    scale: 0.77,
    girth: 0.94,
    face: { skin: 0xf2d5c4, brow: 0x8a4a20, iris: 0x4a86a8 },
    hair: hair(0x6b2f10, 0xb4622a, 0xe39a52, 0.22),
    body: 0x3f7d4e,
    sleeve: 0x3f7d4e,
    collar: 0x2f6640,
    trousers: 0x4d5561,
    shorts: {},
    socks: 0xe8dcc0,
    boots: 0x5a3a22,
    knit: true,
  },
  grainne: {
    scale: 1.03,
    girth: 1.0,
    woman: true,
    face: { skin: 0xdcb79e, brow: 0x1d120c, iris: 0x4b3420 },
    hair: hair(0x0f0a08, 0x2a1c16, 0x55402f, 1.0),
    body: 0xe07a1f,
    sleeve: 0xe07a1f,
    collar: 0x20242c,
    trousers: 0x46505f,
    shorts: { below: 0x15171c },
    socks: 0xf0ece2,
    boots: 0x17191d,
    gloves: 0xdfe6ea,
    knit: false,
  },
  colm: {
    scale: 1.05,
    girth: 1.1,
    face: { skin: 0xe7c5b1, brow: 0x4a3a30, iris: 0x4f6a4a },
    hair: hair(0x3a2d26, 0x6a5a4e, 0x9c8f83, 0.12, { fringe: false }),
    cap: 0x1f3d33,
    body: 0xe6e2d6,
    sleeve: 0x24493c,
    collar: 0x24493c,
    trousers: 0x2c3036,
    knit: false,
    over: { kind: 'jacket', colour: 0x24493c },
    hem: hem([{ colour: 0x24493c, from: 1.0, to: 0.8, wide: [0.172, 0.2], round: -(Math.PI - 0.38), trim: 0xc9a227 }]),
  },
  ingrid: {
    scale: 1.04,
    girth: 1.04,
    woman: true,
    face: { skin: 0xf4dacb, brow: 0xb99a66, iris: 0x6b9ab8 },
    hair: hair(0xa98a58, 0xd4ba85, 0xf3e4bd, 0.8, { capped: true }),
    head: woolHat(0x24476b, 0xe9e2d0),
    body: 0x2d4b66,
    sleeve: 0xe2b21c,
    collar: 0xe2b21c,
    trousers: 0x6a6550,
    knit: true,
    over: { kind: 'jacket', colour: 0xe2b21c },
    hem: hem([{ colour: 0xe2b21c, from: 1.0, to: 0.77, wide: [0.18, 0.212], round: -(Math.PI - 0.3) }]),
  },
  delia: {
    scale: 0.92,
    girth: 1.26,
    woman: true,
    face: { skin: 0xefd6c9, brow: 0xc9c2ba, iris: 0x6a7f94 },
    hair: hair(0xb5b0aa, 0xd9d5cf, 0xf4f1ec, 0.12),
    bun: true,
    head: glasses,
    body: 0x6b3f63,
    sleeve: 0x6b3f63,
    collar: 0xe9ddc8,
    trousers: 0x7a5a48,
    socks: 0x7a5a48,
    knit: false,
    hem: hem([
      { colour: 0x6b3f63, from: 1.0, to: 0.36, wide: [0.18, 0.27], round: Math.PI },
      { colour: 0xf1ead9, from: 1.02, to: 0.46, wide: [0.196, 0.272], round: 1.15, trim: 0xb8493f },
    ]),
  },
};
export { bake };
