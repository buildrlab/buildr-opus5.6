import * as THREE from 'three';
import { settle, steady } from '../steady';
import { EYE, type Gaze, type Morphs } from './eyes';
import { Rig, clamp, smooth, type BoneDef } from '../rig';
import { ease, share } from '../halfway';
import { mirror, sculpt, smoothWeights, toGeometry, type Prim, type V3 } from '../sculpt';
import { Cloth, Sheet } from '../cloth';
import { flesh, leather as grained, woolly } from './fabric';
import { tailor } from './dress';
import { growHair, type Hair } from './hair';
import { thinned } from '../thin';
import { FolkPattern, fingered, folkMaterial, folkMaterials, neckband, type FolkLook } from './folk';
import * as garb from './wardrobe';
import { CLOTH } from './wardrobe';
import { browShape, faceShape, lipShape } from './face';
import { makeVisage } from './visage';

/** The keeper: about 1.7 m, hooded oilskin, cape, sea boots. Faces +Z, left is +X. */
const side = (L: 1 | -1): BoneDef[] => {
  const s = L > 0 ? 'L' : 'R';
  return [
    { name: 'arm' + s, parent: 'chest', at: [0.172 * L, 1.352, -0.005] },
    { name: 'elbow' + s, parent: 'arm' + s, at: [0.292 * L, 1.119, -0.02] },
    { name: 'hand' + s, parent: 'elbow' + s, at: [0.385 * L, 0.892, 0.012] },
    { name: 'thigh' + s, parent: 'hips', at: [0.093 * L, 0.885, 0] },
    { name: 'knee' + s, parent: 'thigh' + s, at: [0.098 * L, 0.48, 0.015] },
    { name: 'ankle' + s, parent: 'knee' + s, at: [0.098 * L, 0.095, -0.025] },
    { name: 'toe' + s, parent: 'ankle' + s, at: [0.102 * L, 0.035, 0.095] },
  ];
};
export const KEEPER_BONES: BoneDef[] = [
  { name: 'hips', parent: null, at: [0, 0.93, 0] },
  { name: 'spine', parent: 'hips', at: [0, 1.06, -0.005] },
  { name: 'chest', parent: 'spine', at: [0, 1.22, -0.005] },
  { name: 'neck', parent: 'chest', at: [0, 1.425, -0.01] },
  { name: 'head', parent: 'neck', at: [0, 1.49, 0.005] },
  ...side(1),
  ...side(-1),
];

/** How much nearer the middle, and how much lower, a woman's shoulders are than on the block that everybody is cut from. */
export const SLOPE = { in: 0.02, down: 0.018 };
const ARMS = /^(arm|elbow|hand)[LR]$/;
/** The same bones with the arms hung from narrower shoulders. */
const HER_BONES: BoneDef[] = KEEPER_BONES.map((b) =>
  ARMS.test(b.name) ? { ...b, at: [b.at[0] - Math.sign(b.at[0]) * SLOPE.in, b.at[1] - SLOPE.down, b.at[2]] } : b,
);
export const bonesFor = (look: { woman?: boolean }): BoneDef[] => (look.woman ? HER_BONES : KEEPER_BONES);

/** Heads are sculpted a little large, to be easy to work on, and worn at the size a head is. */
export const HEAD = 0.9;

const OIL = new THREE.Color(0xc58f1c);
const OIL_DARK = new THREE.Color(0xa87514);
const SKIN = new THREE.Color(0xf1c7ac);
/** Red-haired and freckled, thirty or so, and out in the wind. */
const HER = {
  skin: 0xecc3aa,
  brow: 0x6b3518,
  iris: 0x4d7a56,
  ruddy: 0.45,
  freckles: 0.7,
  rouge: 0.22,
  bones: {
    age: 0.1,
    jaw: 0.94,
    long: 0.9,
    taper: 0.62,
    full: 0.12,
    slim: 1,
    soft: 1,
    chin: 0.8,
    calm: 1,
    merry: 0.2,
    hood: 0.2,
    eyes: 1.03,
    lips: 1.25,
    mouth: 0.87,
    nose: { long: 0.74, wide: 0.78, up: 1 },
  },
};
const SCALP = 0x5e2812;
/** An oilskin over an Aran jumper, cord trousers and good wellingtons: what she packed for a week at home. */
const HERS: FolkLook = {
  scale: 1,
  girth: 1,
  woman: true,
  face: HER,
  hair: { dark: SCALP, mid: SCALP, light: SCALP, long: 1, fringe: false, beard: 0 },
  body: 0xcfc4a8,
  sleeve: 0xcfc4a8,
  collar: 0xcfc4a8,
  trousers: 0x3a3f45,
  boots: 0x27352d,
  wellies: true,
  knit: true,
  neck: 'roll',
  wear: [
    garb.trousers(0x3a3f45, 'twill', 0.3),
    garb.wellingtons(0x27352d),
    garb.coat({
      colour: 0xc58f1c,
      kind: 'oilskin',
      gap: [0.0015, 0.0015, 0.07],
      shut: 1.235,
      to: 0.978,
      thick: 0.0125,
      buttons: { colour: 0x4a3620, at: [1.215, 1.14, 1.065, 0.995], across: 0.013, r: 0.0085 },
      pockets: [{ x: 0.085, y: 1.225, wide: 0.075, deep: 0.03 }],
    }),
    garb.collar({
      colour: 0xc58f1c,
      kind: 'oilskin',
      open: 0.62,
      round: 0.078,
      tall: 0.027,
      fall: 0.054,
      point: 0.016,
      out: 0.034,
      thick: 0.004,
    }),
    garb.sling(0x6b4a2e, 0.0165),
  ],
};
const LEATHER = new THREE.Color(0x6b4024);

export const CAPE = { cols: 25, rows: 8 };
export const SKIRT = { cols: 32, rows: 8 };

export interface KeeperModel {
  gaze: Gaze;
  camera: THREE.Group;
  /** Lifted, knitted. */
  brows: Morphs;
  /** What mood.ts does to her face. */
  feel: Morphs;
  /** Left hand and right: how far each finger is held out straight. */
  fingers: number[][];
  /** Smile, open, round. */
  lips: Morphs;
  rig: Rig;
  root: THREE.Group;
  /** Hanging cloth, in world space. */
  loose: THREE.Group;
  cape: Cloth;
  skirt: Cloth;
  /** Seen only while she glides. */
  capeMesh: THREE.Mesh;
  hair: Hair;
  capeRest: Float32Array;
  skirtRest: Float32Array;
  lantern: THREE.Group;
  flame: THREE.Mesh;
  halo: THREE.Mesh;
  satchel: THREE.Group;
  /** Open mouth of the bag and two paws over its edge, for when he rides. */
  pouch: THREE.Group;
  /** Where the dog sits when he rides. */
  seat: THREE.Object3D;
  wing: THREE.Group;
  wingCloth: THREE.Mesh;
  page: THREE.Mesh;
  coat: THREE.MeshStandardMaterial;
  /** Out of the coat and into something else, cut from the same pattern, with anything given sewn on the back. Null puts the coat back on. */
  change(look: FolkLook | null, badge?: THREE.Object3D): void;
  dispose(): void;
}

export function buildKeeper(quality: 'low' | 'medium' | 'high'): KeeperModel {
  const low = quality === 'low';
  const rig = new Rig(bonesFor(HERS));
  ease(rig);
  const id = (n: string) => rig.id(n);
  rig.get('head').scale.setScalar(HEAD);
  // The same block as everybody else is cut from, in clothes of her own.
  const pattern = new FolkPattern(quality);
  const geo = pattern.cutFor(HERS);
  share(geo, rig);
  undercut(geo);
  const trash: { dispose(): void }[] = [geo, pattern];
  /** What comes off with the coat. */
  const shed: THREE.Object3D[] = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const coat = keep(folkMaterial(undefined, undefined, low, true));
  const root = new THREE.Group();
  root.name = 'keeper';
  root.add(rig.bones[0]);
  const mesh = new THREE.SkinnedMesh(geo, coat);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = quality !== 'low';
  mesh.bind(rig.skeleton, new THREE.Matrix4());
  root.add(mesh);

  const std = (color: THREE.ColorRepresentation, roughness = 0.8, extra = {}) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
  const put = (parent: string, m: THREE.Object3D, x: number, y: number, z: number) => {
    const r = rig.rest[id(parent)];
    m.position.set(x - r.x, y - r.y, z - r.z);
    rig.get(parent).add(m);
    m.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    return m;
  };
  const rod = rods(keep);
  const { face, skull, brows, feel, gaze, mouth: lips } = makeVisage(keep, quality, { ...HER, roots: SCALP }, 1.7, true);
  put('head', face, 0, 1.575, 0.034);
  const hair = growHair(quality, undefined, skull);
  put('head', hair.mesh, 0, 0, 0);
  // She is always close, so only her shadow is spared.
  thinned(hair.mesh, { full: true, locks: hair.mesh.geometry.userData.strips });
  thinned(mesh, { full: true });
  trash.push(hair.mesh.geometry, hair.mesh.material as THREE.Material, hair.mesh.customDepthMaterial!);

  // Inside each sleeve, where a sharp bend would otherwise pinch it flat.
  for (const e of [1, -1]) {
    const g = keep(new THREE.SphereGeometry(0.047, 18, 12).translate((0.292 - SLOPE.in) * e, 1.119 - SLOPE.down, -0.02));
    const { count } = g.attributes.position;
    g.setAttribute('aStuff', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    g.setAttribute('aKnit', new THREE.BufferAttribute(new Float32Array(count).fill(CLOTH.oilskin), 1));
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) OIL.toArray(c, i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    shed.push(put(e > 0 ? 'elbowL' : 'elbowR', new THREE.Mesh(g, coat), 0, 0, 0));
  }
  const skinM = std(SKIN, 0.6);
  if (!low) flesh(skinM);
  const scrap: { dispose(): void }[] = [];
  const fingers = ([1, -1] as const).map((e) => {
    const hand = new THREE.Mesh(keep(fingered((t) => (scrap.push(t), t), skinM, e)), skinM);
    put(e > 0 ? 'handL' : 'handR', hand, -SLOPE.in * e, -SLOPE.down, 0);
    return hand.morphTargetInfluences!;
  });
  // The roll of her jumper.
  const roll = put(
    'chest',
    new THREE.Mesh(keep(neckband((t) => (scrap.push(t), t), HERS)), keep(folkMaterials(low).skin as THREE.Material)),
    0,
    1.446,
    -0.003,
  );
  shed.push(roll);
  for (const s of scrap) s.dispose();

  // Hanging cloth
  const capeRest = capeShape();
  const skirtRest = skirtShape();
  const cape = new Cloth(CAPE.cols, CAPE.rows, false, capeRest);
  const skirt = new Cloth(SKIRT.cols, SKIRT.rows, true, skirtRest);
  for (const c of [cape, skirt]) c.carry = 0.8;
  cape.rise = 0.24;
  skirt.rise = 0.26;
  skirt.loose = 0.8;
  clothColours(cape, OIL, OIL_DARK, true);
  clothColours(skirt, OIL, OIL_DARK, false);
  const loose = new THREE.Group();
  let capeMesh!: THREE.Mesh;
  for (const [c, kind] of [
    [skirt, 'skirt'],
    [cape, 'cape'],
  ] as const) {
    const sheet = new Sheet(c, low ? 2 : 3, PLEATS[kind]);
    const m = new THREE.Mesh(
      sheet.geometry,
      keep(
        tailor(
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.55,
            side: THREE.DoubleSide,
          }),
          kind,
          low,
        ),
      ),
    );
    m.frustumCulled = false;
    m.castShadow = true;
    m.receiveShadow = quality !== 'low';
    loose.add(m);
    if (kind === 'cape') {
      // Only for the glide: it comes out of the bag and goes back in it.
      capeMesh = m;
      m.visible = false;
    }
    trash.push(c.geometry, sheet.geometry);
  }

  // Satchel on the left hip, slung towards the back
  const satchel = new THREE.Group();
  const leather = grained(std(LEATHER, 0.75), low);
  const sg = keep(roundedBox(0.2, 0.17, 0.085, 0.03));
  satchel.add(new THREE.Mesh(sg, leather));
  const flap = new THREE.Mesh(keep(roundedBox(0.208, 0.095, 0.095, 0.03)), grained(std(0x75482a, 0.7), low));
  flap.position.set(0, 0.045, 0);
  satchel.add(flap);
  const buckle = new THREE.Mesh(keep(roundedBox(0.026, 0.034, 0.012, 0.005)), std(0xd7a84a, 0.3, { metalness: 0.7 }));
  buckle.position.set(0, 0.002, 0.05);
  satchel.add(buckle);
  satchel.rotation.set(0, 1.95, 0);
  put('hips', satchel, 0.175, 0.9, -0.07);
  const pouch = new THREE.Group();
  const mouth = new THREE.Mesh(keep(new THREE.TorusGeometry(0.066, 0.017, 7, 20)), leather);
  mouth.rotation.x = Math.PI / 2;
  mouth.scale.set(1.35, 1.05, 1);
  mouth.position.set(0, 0.092, 0.012);
  const bulge = new THREE.Mesh(keep(new THREE.SphereGeometry(0.1, 16, 12)), leather);
  bulge.scale.set(0.98, 0.82, 0.78);
  bulge.position.set(0, 0.02, 0.015);
  const pawM = std(0xf3ead9, 0.9);
  const pawG = keep(new THREE.SphereGeometry(0.0235, 10, 8));
  pouch.add(mouth, bulge);
  for (const x of [1, -1]) {
    const paw = new THREE.Mesh(pawG, pawM);
    paw.scale.set(0.85, 0.8, 1.25);
    paw.position.set(0.042 * x, 0.108, 0.082);
    paw.rotation.x = 0.7;
    pouch.add(paw);
  }
  pouch.visible = false;
  satchel.add(pouch);
  const seat = new THREE.Object3D();
  put('spine', seat, 0.03, 1.2, -0.2);

  // Lantern
  const lantern = new THREE.Group();
  const brass = std(0xb98a3c, 0.35, { metalness: 0.65 });
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.036, 0.0045, 6, 18)), brass);
  ring.position.y = -0.036;
  lantern.add(ring);
  const cap = new THREE.Mesh(keep(new THREE.ConeGeometry(0.062, 0.05, 8)), brass);
  cap.position.y = -0.092;
  lantern.add(cap);
  const foot = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.056, 0.064, 0.026, 8)), brass);
  foot.position.y = -0.247;
  lantern.add(foot);
  const pg = keep(new THREE.CylinderGeometry(0.0045, 0.0045, 0.125, 5));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const post = new THREE.Mesh(pg, brass);
    post.position.set(Math.sin(a) * 0.052, -0.175, Math.cos(a) * 0.052);
    lantern.add(post);
  }
  const glass = new THREE.Mesh(
    keep(new THREE.CylinderGeometry(0.044, 0.044, 0.12, 12, 1, true)),
    std(0xbfd8d8, 0.1, {
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  glass.position.y = -0.175;
  lantern.add(glass);
  const fm = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, 0.7) }));
  const flg = keep(new THREE.SphereGeometry(0.019, 10, 10));
  const fp = flg.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const y = fp.getY(i) / 0.019;
    const t = y > 0 ? 1 - y * 0.75 : 1;
    fp.setXYZ(i, fp.getX(i) * t, y > 0 ? y * 0.05 : y * 0.018, fp.getZ(i) * t);
  }
  const flame = new THREE.Mesh(flg, fm);
  flame.position.y = -0.2;
  lantern.add(flame);
  const halo = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(haloMaterial()));
  halo.position.y = -0.18;
  halo.renderOrder = 5;
  lantern.add(halo);
  root.add(lantern);
  // A small folding camera in leather and brass, out only while it is being used
  const camera = new THREE.Group();
  const shell = new THREE.Mesh(keep(roundedBox(0.132, 0.084, 0.034, 0.012)), std(0x2a211d, 0.7));
  const bezel = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.031, 0.034, 0.034, 20)), brass);
  bezel.rotation.x = Math.PI / 2;
  bezel.position.z = 0.03;
  const lens = new THREE.Mesh(keep(new THREE.SphereGeometry(0.024, 16, 10)), std(0x0b1a26, 0.08));
  lens.scale.z = 0.4;
  lens.position.z = 0.045;
  const finder = new THREE.Mesh(keep(roundedBox(0.034, 0.02, 0.03, 0.005)), brass);
  finder.position.y = 0.05;
  camera.add(shell, bezel, lens, finder);
  camera.visible = false;
  root.add(camera);

  const { wing, cloth: wingCloth } = buildWing(keep);
  wing.visible = false;
  root.add(wing);

  const page = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.19, 0.25, 4, 4)), std(0xeadcb8, 0.9, { side: THREE.DoubleSide }));
  const pp = page.geometry.attributes.position;
  for (let i = 0; i < pp.count; i++) pp.setZ(i, 0.012 * Math.sin(pp.getX(i) * 14 + pp.getY(i) * 6));
  page.geometry.computeVertexNormals();
  page.visible = false;
  root.add(page);

  shed.push(satchel, loose, ...lantern.children);
  let kit: { geo: THREE.BufferGeometry; cloth: THREE.Material; band: THREE.Object3D; badge?: THREE.Object3D } | null = null;
  const change = (look: FolkLook | null, badge?: THREE.Object3D) => {
    if (kit) {
      kit.geo.dispose();
      kit.cloth.dispose();
      (kit.band as THREE.Mesh).geometry.dispose();
      kit.band.removeFromParent();
      kit.badge?.removeFromParent();
      kit = null;
    }
    for (const o of shed) o.visible = !look;
    mesh.geometry = geo;
    mesh.material = coat;
    if (!look) return;
    const cut = pattern.cutFor(look);
    share(cut, rig);
    const bits: { dispose(): void }[] = [];
    const band = put(
      'chest',
      new THREE.Mesh(
        neckband((t) => (bits.push(t), t), look),
        folkMaterials(low).skin as THREE.Material,
      ),
      0,
      1.446,
      -0.003,
    );
    for (const t of bits) t.dispose();
    if (badge) rig.get('chest').add(badge);
    const cloth = folkMaterial(undefined, undefined, low);
    kit = { geo: cut, cloth, band, badge };
    mesh.geometry = cut;
    mesh.material = cloth;
  };

  return {
    gaze,
    camera,
    brows,
    feel,
    fingers,
    lips,
    rig,
    root,
    loose,
    cape,
    skirt,
    capeMesh,
    hair,
    capeRest,
    skirtRest,
    lantern,
    flame,
    halo,
    satchel,
    pouch,
    seat,
    wing,
    wingCloth,
    page,
    coat,
    change,
    dispose() {
      change(null);
      for (const t of trash) t.dispose();
      rig.skeleton.dispose();
    },
  };
}

/** How the cloth was cut and gathered: folds too narrow for the simulation, metres proud of it. */
const fold = (x: number, k: number) => Math.sin(x + 0.9 * Math.sin(x * 0.37 + k) + 0.5 * Math.sin(x * 0.71 + k * 2.3));
const PLEATS = {
  skirt: (u: number, v: number) => {
    const a = u * Math.PI * 2;
    // The front lies flat, where it buttons over.
    const flat = 1 - 0.8 * Math.exp(-((Math.sin(a / 2) / 0.12) ** 2));
    const wave = 0.6 * Math.sin(9 * a + 1.1 * Math.sin(3 * a)) + 0.4 * Math.sin(14 * a + 1.3 * Math.sin(5 * a + 1) + 2 * v);
    return flat * (0.0008 + 0.0085 * smooth(0.05, 0.9, v)) * wave;
  },
  cape: (u: number, v: number) => (0.001 + 0.011 * smooth(0.15, 1, v)) * fold(u * 34 + v * 1.4, 1.7) * smooth(0, 0.08, Math.min(u, 1 - u)),
};

const UP = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3();

/** Shoulder cape: open at the front, longest down the back. Rest shape around the resting body. */
function capeShape(): Float32Array {
  const { cols, rows } = CAPE;
  const out = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const s = (c / (cols - 1)) * 2 - 1;
      const a = Math.PI + s * 2.45; // 180 degrees is straight behind
      const back = 0.5 + 0.5 * Math.cos(s * 2.45);
      const long = 0.23 + 0.11 * back;
      const k = Math.pow(t, 0.72);
      const wide = 0.1 + 0.152 * Math.min(1, k * 1.6) + 0.036 * t;
      const deep = 0.1 + 0.075 * Math.min(1, k * 1.6) + 0.07 * t * back;
      const i = (r * cols + c) * 3;
      out[i] = Math.sin(a) * wide;
      out[i + 1] = 1.452 - t * long - 0.035 * Math.min(1, t * 4);
      out[i + 2] = Math.cos(a) * deep - 0.012;
    }
  }
  return out;
}
/** What the coat skirts hide is drawn in a little, so that a bending waist or a lifted thigh never shows through them. */
function undercut(geo: THREE.BufferGeometry) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    if (Math.abs(x) > 0.23) continue;
    const k = 0.2 * smooth(0.72, 0.82, y) * smooth(1.0, 0.965, y);
    if (k > 0) p.setXYZ(i, x * (1 - k * 0.8), y, p.getZ(i) * (1 - k));
  }
}

/** The skirts of the coat, from the waist to half way down the thigh. */
function skirtShape(): Float32Array {
  const { cols, rows } = SKIRT;
  const out = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const a = (c / cols) * Math.PI * 2;
      const pleat = 1 + 0.028 * t * Math.sin(a * 6);
      const i = (r * cols + c) * 3;
      out[i] = Math.sin(a) * (0.158 + 0.07 * t) * pleat;
      out[i + 1] = 1.0 - t * 0.35;
      out[i + 2] = Math.cos(a) * (0.122 + 0.082 * t) * pleat - 0.005;
    }
  }
  return out;
}
function clothColours(c: Cloth, base: THREE.Color, dark: THREE.Color, cape: boolean) {
  const col = new Float32Array(c.cols * c.rows * 3);
  const k = new THREE.Color();
  for (let r = 0; r < c.rows; r++)
    for (let i = 0; i < c.cols; i++) {
      const t = r / (c.rows - 1);
      k.copy(base).lerp(dark, smooth(0.72, 1, t) * (cape ? 0.55 : 0.25) + (cape ? 0.08 : 0));
      if (!cape && (i === 0 || i === 1)) k.multiplyScalar(0.85);
      k.toArray(col, (r * c.cols + i) * 3);
    }
  c.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

export function roundedBox(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 6, 6, 4);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(clamp(v.x, -w / 2 + r, w / 2 - r), clamp(v.y, -h / 2 + r, h / 2 - r), clamp(v.z, -d / 2 + r, d / 2 - r));
    v.sub(c);
    if (v.lengthSq() > 0) v.setLength(r);
    v.add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function haloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uGlow: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 vUv; uniform float uGlow;
      void main(){ vUv = uv * 2.0 - 1.0;
        vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        c.xy += vUv * 0.62 * (0.6 + 0.4 * uGlow); c.z += 0.1;
        gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 vUv; uniform float uGlow;
      void main(){ float d = length(vUv); float g = pow(max(0.0, 1.0 - d), 3.0) * 0.55 + exp(-d * d * 60.0) * 0.8;
        gl_FragColor = vec4(vec3(1.0, 0.52, 0.16) * g * uGlow, 1.0); }`,
  });
}

/** A sail patched from old canvas on driftwood spars: about 3.6 m from tip to tip. */
function buildWing(keep: <T extends { dispose(): void }>(t: T) => T) {
  const wing = new THREE.Group();
  const C = 24;
  const R = 9;
  const pos: number[] = [];
  const idx: number[] = [];
  const uv: number[] = [];
  for (let r = 0; r <= R; r++)
    for (let c = 0; c <= C; c++) {
      const s = (c / C) * 2 - 1;
      const t = r / R;
      const [x, y, z] = wingPoint(s, t, 1);
      pos.push(x, y, z);
      uv.push(s, t);
    }
  for (let r = 0; r < R; r++)
    for (let c = 0; c < C; c++) {
      const a = r * (C + 1) + c;
      idx.push(a, a + C + 1, a + 1, a + 1, a + C + 1, a + C + 2);
    }
  const g = keep(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = keep(
    new THREE.MeshStandardMaterial({
      roughness: 0.95,
      side: THREE.DoubleSide,
      emissive: 0x3a2c18,
      emissiveIntensity: 0.35,
    }),
  );
  // Panels, stitches and patches are drawn per pixel so their edges stay crisp.
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  m.customProgramCacheKey = () => 'life-sail';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSail;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSail = uv;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      varying vec2 vSail;
      vec3 sailPanel(float i){ i = mod(i, 7.0);
        return i < 1.0 ? vec3(.80,.70,.50) : i < 2.0 ? vec3(.66,.55,.36) : i < 3.0 ? vec3(.56,.095,.045) : i < 4.0 ? vec3(.82,.76,.62)
          : i < 5.0 ? vec3(.72,.62,.42) : i < 6.0 ? vec3(.10,.22,.28) : vec3(.86,.80,.66); }`,
      )
      .replace(
        '#include <color_fragment>',
        `
      vec2 q = vec2(abs(vSail.x) * 5.0 + vSail.y * 0.35, vSail.y * 3.0);
      float row = floor(q.y); q.x += row * 0.37;
      float side = vSail.x < 0.0 ? 3.0 : 0.0;
      vec3 sail = sailPanel(floor(q.x) * 2.0 + row * 3.0 + side);
      vec2 f = fract(q); vec2 d = min(f, 1.0 - f) * vec2(0.36, 0.33);
      float seam = min(d.x, d.y);
      float dash = step(0.45, fract((d.x < d.y ? vSail.y * 1.3 : vSail.x * 1.8) * 22.0));
      sail *= 0.93 + 0.07 * sin(vSail.x * 260.0) * sin(vSail.y * 190.0);
      sail *= mix(0.72, 1.0, smoothstep(0.0, 0.012, seam));
      sail = mix(sail, vec3(0.9, 0.86, 0.74), dash * step(0.016, seam) * step(seam, 0.022) * 0.8);
      diffuseColor.rgb = sail;`,
      );
    s.fragmentShader = steady(s.fragmentShader);
  };
  const cloth = new THREE.Mesh(g, m);
  cloth.castShadow = true;
  wing.add(cloth);
  const wood = keep(new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 }));
  const spar = (a: V3, b: V3, r: number) => {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const o = new THREE.Mesh(keep(new THREE.CylinderGeometry(r * 0.7, r, A.distanceTo(B), 6)), wood);
    o.position.copy(A).add(B).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
    wing.add(o);
  };
  const nose = wingPoint(0, 0, 0);
  const lt = wingPoint(1, 0, 0);
  const rt = wingPoint(-1, 0, 0);
  spar(nose, lt, 0.017);
  spar(nose, rt, 0.017);
  spar(nose, wingPoint(0, 1, 0), 0.018);
  // control bar and its uprights
  spar([0.32, -0.78, 0.16], [-0.32, -0.78, 0.16], 0.015);
  spar([0.32, -0.78, 0.16], [0.02, 0.0, 0.05], 0.011);
  spar([-0.32, -0.78, 0.16], [-0.02, 0.0, 0.05], 0.011);
  return { wing, cloth };
}
/** s: -1..1 tip to tip, t: 0 leading edge .. 1 trailing edge, b: how full of wind. */
export function wingPoint(s: number, t: number, b: number): V3 {
  const a = Math.abs(s);
  const lead = 0.72 - a * 0.95;
  const chord = 1.35 * (1 - a * 0.72) - 0.16 * Math.sin(a * Math.PI * 3) * (1 - a);
  const billow = b * 0.24 * Math.sin(Math.PI * Math.min(1, a * 1.02)) * Math.sin(Math.PI * Math.pow(t, 0.7)) * (1 - 0.3 * a);
  return [s * 1.8, 0.02 + a * a * 0.2 + billow - t * 0.05, lead - chord * t];
}

type Keep = <T extends { dispose(): void }>(t: T) => T;

/** Makes little round-ended rods from a to b, for fingers, brows and toggles. */
export function rods(keep: Keep) {
  return (a: V3, b: V3, r: number, m: THREE.Material) => {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const o = new THREE.Mesh(keep(new THREE.CapsuleGeometry(r, v.length(), 4, 8)), m);
    o.quaternion.setFromUnitVectors(UP, v.normalize());
    o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return o;
  };
}

export interface FaceLook {
  skin: THREE.ColorRepresentation;
  brow: THREE.ColorRepresentation;
  iris: THREE.ColorRepresentation;
  /** Colour of the scalp, as it shows through the hair. */
  roots?: THREE.ColorRepresentation;
}

/** A plain face for the crowd at the pitch, who are never seen from nearer than the wall. */
export function makeFace(keep: Keep, quality: 'low' | 'medium' | 'high', look: FaceLook) {
  const std = (color: THREE.ColorRepresentation, roughness = 0.8, extra = {}) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
  const rod = rods(keep);
  const face = new THREE.Group();
  const skinned = new THREE.Mesh(
    keep(faceShape(quality === 'low' ? 28 : 48, look.skin, look.roots ?? SCALP)),
    keep(
      settle(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.62,
          emissive: 0x46291d,
          emissiveIntensity: 0.32,
        }),
      ),
    ),
  );
  face.add(skinned);
  const dark = std(0x120c0b, 0.08);
  const white = std(0xffffff, 0.3, { emissive: 0x8a8a8a });
  // Baked with the rest there is no glow to give it, so it is made whiter than white.
  white.color.setScalar(3);
  const eyes = new THREE.Group();
  eyes.position.set(0, EYE.y, 0);
  const ball = keep(new THREE.SphereGeometry(1, 16, 12));
  const sclera = std(0xf3ede5, 0.12, { emissive: 0x2a2624 });
  const iris = std(look.iris, 0.16, {
    emissive: new THREE.Color(look.iris).multiplyScalar(0.12),
  });
  const limbus = std(new THREE.Color(look.iris).multiplyScalar(0.22), 0.12);
  /** The coloured part of each eye, which moves in the white. */
  const pupils: THREE.Group[] = [];
  const brows = new THREE.Group();
  const painted = keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
  for (const e of [1, -1] as const) {
    // White, iris, pupil and the light in it, each a little further out along the way the eye looks.
    const eye = new THREE.Group();
    eye.position.set(EYE.x * e, 0, EYE.z);
    eye.rotation.y = EYE.turn * e;
    eye.scale.setScalar(EYE.size);
    const pupil = new THREE.Group();
    pupils.push(pupil);
    const part = (m: THREE.Material, w: number, h: number, z: number, x = 0, y = 0) => {
      const o = new THREE.Mesh(ball, m);
      o.scale.set(w, h, 0.0035);
      o.position.set(x - 0.0012 * e, y, z);
      (m === sclera ? eye : pupil).add(o);
    };
    eye.add(pupil);
    part(sclera, 0.0165, 0.0138, 0.0025);
    part(limbus, 0.0077, 0.0077, 0.0038);
    part(iris, 0.0069, 0.0069, 0.0042);
    part(dark, 0.0033, 0.0033, 0.0052);
    part(white, 0.0016, 0.0018, 0.0064, 0.0024, 0.003);
    eyes.add(eye);
    brows.add(new THREE.Mesh(keep(browShape(e, look.brow)), painted));
  }
  face.add(eyes, brows);
  const lips = new THREE.Mesh(keep(lipShape(look.skin, 0xc4453f, 0.36)), painted);
  face.add(lips);
  // Ears, mostly under the hair
  for (const e of [1, -1] as const) {
    const ear = new THREE.Mesh(
      keep(new THREE.SphereGeometry(0.02, 10, 8)),
      std(new THREE.Color(look.skin).multiply(new THREE.Color(0.9, 0.7, 0.66)), 0.75),
    );
    ear.scale.set(0.45, 1.25, 0.85);
    ear.position.set(0.084 * e, -0.006, -0.03);
    ear.rotation.set(0.1, 0.35 * e, -0.12 * e);
    face.add(ear);
  }
  return { face, eyes, brows, pupils, lips, skinned, skin: skinned.material };
}

/** Fingers, loosely closed, or with one of them (0 the first, 3 the little one) held out straight. The palm is part of the body. */
export function makeFingers(keep: Keep, skinM: THREE.Material, e: 1 | -1, out = -1): THREE.Group {
  const rod = rods(keep);
  const hand = new THREE.Group();
  for (let f = 0; f < 4; f++) {
    const z = 0.047 - f * 0.0175;
    const long = [0.92, 1, 0.97, 0.8][f];
    const k0: V3 = [0.398 * e, 0.853, z];
    const k1: V3 = [(0.402 - 0.004 * f * 0.3) * e, 0.853 - 0.031 * long, z + 0.002];
    const k2: V3 = [0.379 * e, 0.853 - 0.047 * long, z + 0.003];
    const k3: V3 = [0.363 * e, 0.853 - 0.034 * long, z + 0.002];
    if (f === out) {
      // Fanned a little, and never quite straight.
      const fan = (1.5 - f) * 0.0022;
      k1[0] = 0.4 * e;
      k1[1] = 0.853 - 0.038 * long;
      k2.splice(0, 3, 0.3965 * e, 0.853 - 0.065 * long, z + 0.002 + fan * 1.6);
      k3.splice(0, 3, 0.388 * e, 0.853 - 0.086 * long, z + 0.002 + fan * 2.6);
      k1[2] += fan;
    }
    const r = 0.0104 - (f === 3 ? 0.0013 : 0);
    hand.add(rod(k0, k1, r, skinM), rod(k1, k2, r * 0.95, skinM), rod(k2, k3, r * 0.88, skinM));
  }
  return hand;
}
