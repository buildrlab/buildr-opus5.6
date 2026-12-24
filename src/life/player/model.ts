import * as THREE from 'three';
import { settle, steady } from '../steady';
import { EYE, makeLids } from './eyes';
import { Rig, clamp, smooth, type BoneDef } from '../rig';
import { ease, share } from '../halfway';
import { mirror, sculpt, smoothWeights, toGeometry, type Prim, type V3 } from '../sculpt';
import { Cloth, Sheet } from '../cloth';
import { flesh, leather as grained, woolly } from './fabric';
import { SCARF, scarfShape, tailor, trimmed } from './dress';
import { growHair, type Hair } from './hair';
import { fingered } from './folk';
import { browShape, earShape, faceShape, freckled, lipShape } from './face';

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

/** Heads are sculpted a little large, to be easy to work on, and worn at the size a head is. */
export const HEAD = 0.9;

const OIL = new THREE.Color(0xe0a018);
const OIL_DARK = new THREE.Color(0xb87a10);
const BOOT = new THREE.Color(0x20302c);
const BOOT_TOP = new THREE.Color(0xb5a988);
const TROUSER = new THREE.Color(0x2b3a4c);
const SKIN = new THREE.Color(0xf1c7ac);
const WOOL = new THREE.Color(0x1c5458);
const LEATHER = new THREE.Color(0x6b4024);

export const CAPE = { cols: 25, rows: 8 };
export const SKIRT = { cols: 32, rows: 8 };

export interface KeeperModel {
  pupils: THREE.Group[];
  camera: THREE.Group;
  brows: THREE.Group;
  /** Left hand and right: how far each finger is held out straight. */
  fingers: number[][];
  lips: THREE.Mesh;
  /** The skin of the face: its morph lifts the cheeks. */
  skinned: THREE.Mesh;
  rig: Rig;
  root: THREE.Group;
  /** Hanging cloth, in world space. */
  loose: THREE.Group;
  cape: Cloth;
  skirt: Cloth;
  scarf: Cloth;
  scarfRest: Float32Array;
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
  lids: THREE.Mesh;
  dispose(): void;
}

export function buildKeeper(quality: 'low' | 'medium' | 'high'): KeeperModel {
  const low = quality === 'low';
  const rig = new Rig(KEEPER_BONES);
  ease(rig);
  const id = (n: string) => rig.id(n);
  rig.get('head').scale.setScalar(HEAD);
  const prims: Prim[] = [];
  const tags: string[] = [];
  const add = (tag: string, bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) => {
    prims.push({ bone: id(bone), a, b, ra, rb, k, ...extra });
    tags.push(tag);
  };
  const pair = (tag: string, bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) => {
    const p: Prim = { bone: id(bone + 'L'), a, b, ra, rb, k, ...extra };
    prims.push(p, mirror(p, id(bone + 'R')));
    tags.push(tag, tag);
  };
  const flat = { squash: [{ n: [0, 0, 1] as V3, s: 0.72 }], soft: 0.05 };
  add('coat', 'hips', [0, 0.93, -0.005], [0, 0.98, -0.005], 0.158, 0.15, 0.04, flat);
  add('coat', 'spine', [0, 1.05, -0.005], [0, 1.15, -0.005], 0.147, 0.158, 0.06, flat);
  add('coat', 'chest', [0, 1.22, -0.01], [0, 1.31, -0.01], 0.168, 0.158, 0.06, flat);
  add('coat', 'chest', [0.08, 1.36, -0.012], [-0.08, 1.36, -0.012], 0.078, 0.078, 0.06, { soft: 0.03 });
  // Neck, and a scarf wound twice round it
  add('skin', 'neck', [0, 1.4, -0.005], [0, 1.52, 0.004], 0.05, 0.05, 0.01);
  add('scarf', 'neck', [0.012, 1.43, -0.002], [-0.012, 1.436, 0.01], 0.099, 0.099, 0.012, {
    squash: [{ n: [0.12, 1, 0.1], s: 0.42 }],
    soft: 0.03,
  });
  add('scarf', 'neck', [-0.01, 1.468, 0.006], [0.01, 1.464, 0.014], 0.088, 0.088, 0.008, {
    squash: [{ n: [-0.14, 1, 0.12], s: 0.4 }],
    soft: 0.03,
  });
  // The skull under the hair, and the hood lying back on the shoulders
  add('scalp', 'head', [0, 1.6, -0.004], [0, 1.588, -0.012], 0.1, 0.099, 0.02);
  for (const e of [1, -1]) add('hood', 'chest', [0.03 * e, 1.4, -0.135], [0.105 * e, 1.425, -0.06], 0.046, 0.034, 0.03, { soft: 0.03 });
  add('hood', 'chest', [0, 1.392, -0.14], [0, 1.345, -0.155], 0.058, 0.026, 0.03, { soft: 0.03 });
  // Arms: roomy sleeves, turned cuffs
  pair('coat', 'arm', [0.158, 1.352, -0.005], [0.287, 1.128, -0.018], 0.066, 0.053, 0.05, { soft: 0.025 });
  pair('coat', 'elbow', [0.292, 1.119, -0.02], [0.356, 0.963, 0.004], 0.053, 0.049, 0.03, { soft: 0.02 });
  pair('skin', 'elbow', [0.366, 0.938, 0.006], [0.38, 0.905, 0.01], 0.031, 0.031, 0.008);
  pair('skin', 'hand', [0.383, 0.897, 0.012], [0.396, 0.862, 0.02], 0.034, 0.033, 0.01, { squash: [{ n: [0.92, 0.38, 0], s: 0.62 }] });
  pair('skin', 'hand', [0.385, 0.88, 0.034], [0.388, 0.846, 0.058], 0.0165, 0.014, 0.012);
  // Legs
  pair('leg', 'thigh', [0.088, 0.87, 0], [0.097, 0.5, 0.012], 0.093, 0.068, 0.02, { soft: 0.025 });
  pair('leg', 'knee', [0.098, 0.48, 0.013], [0.098, 0.4, 0.004], 0.067, 0.064, 0.03, { soft: 0.02 });
  pair('boot', 'knee', [0.098, 0.37, -0.002], [0.098, 0.13, -0.02], 0.07, 0.054, 0.012);
  pair('boot', 'ankle', [0.098, 0.085, -0.032], [0.1, 0.055, 0.06], 0.056, 0.05, 0.03);
  pair('boot', 'toe', [0.101, 0.05, 0.085], [0.103, 0.045, 0.13], 0.05, 0.044, 0.02, { squash: [{ n: [0, 1, 0], s: 0.85 }] });

  const cell = quality === 'high' ? 0.0135 : quality === 'medium' ? 0.0165 : 0.023;
  const s = sculpt(
    prims,
    {
      x: { from: -0.47, to: 0.47, cell: () => cell },
      y: { from: -0.02, to: 1.78, cell: () => cell },
      z: { from: -0.24, to: 0.22, cell: () => cell },
    },
    rig.parent,
    1,
  );
  smoothWeights(s, rig.bones.length, 2);
  const geo = toGeometry(s);
  share(geo, rig);
  paint(geo, prims, tags);
  undercut(geo);
  const trash: { dispose(): void }[] = [geo];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const coat = keep(tailor(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), 'coat', low));
  const root = new THREE.Group();
  root.name = 'keeper';
  root.add(rig.bones[0]);
  const mesh = new THREE.SkinnedMesh(geo, coat);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = quality !== 'low';
  mesh.bind(rig.skeleton, new THREE.Matrix4());
  root.add(mesh);

  // Satchel strap: a leather ribbon over the right shoulder to the left hip
  const strapMesh = new THREE.SkinnedMesh(
    keep(strap(id('chest'), id('spine'), id('hips'))),
    keep(grained(new THREE.MeshStandardMaterial({ color: LEATHER, roughness: 0.75, side: THREE.DoubleSide }), low)),
  );
  strapMesh.frustumCulled = false;
  strapMesh.bind(rig.skeleton, new THREE.Matrix4());
  root.add(strapMesh);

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
  const { face, brows, pupils, lips, skinned, skin } = makeFace(keep, quality);
  const lids = new THREE.Mesh(keep(makeLids(SKIN)), skin);
  face.add(lids);
  put('head', face, 0, 1.575, 0.034);
  const hair = growHair(quality);
  put('head', hair.mesh, 0, 0, 0);
  trash.push(hair.mesh.geometry, hair.mesh.material as THREE.Material, hair.mesh.customDepthMaterial!);

  // Inside each sleeve, where a sharp bend would otherwise pinch it flat.
  for (const e of [1, -1]) {
    const g = keep(new THREE.SphereGeometry(0.0505, 18, 12).translate(0.292 * e, 1.119, -0.02));
    const kind = new Float32Array(g.attributes.position.count * 4);
    for (let i = 0; i < kind.length; i += 4) kind[i] = 1;
    g.setAttribute('aStuff', new THREE.BufferAttribute(kind, 4));
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) OIL.toArray(c, i);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    put(e > 0 ? 'elbowL' : 'elbowR', new THREE.Mesh(g, coat), 0, 0, 0);
  }
  const skinM = std(SKIN, 0.6);
  if (!low) flesh(skinM);
  const scrap: { dispose(): void }[] = [];
  const fingers = ([1, -1] as const).map((e) => {
    const hand = new THREE.Mesh(keep(fingered((t) => (scrap.push(t), t), skinM, e)), skinM);
    put(e > 0 ? 'handL' : 'handR', hand, 0, 0, 0);
    return hand.morphTargetInfluences!;
  });
  for (const s of scrap) s.dispose();
  // Turned-back cuffs, open at the end so that the wrist goes up inside
  const cloth = std(new THREE.Color().setRGB(0.028, 0.076, 0.085), 0.88, { side: THREE.DoubleSide });
  trimmed(cloth, low);
  const turned = [
    [0.05, -0.03],
    [0.0585, -0.026],
    [0.061, -0.018],
    [0.0625, 0.02],
    [0.0615, 0.026],
    [0.057, 0.029],
    [0.051, 0.027],
    [0.046, 0.015],
    [0.03, -0.004],
  ];
  const cuff = keep(
    new THREE.LatheGeometry(
      turned.map(([r, y]) => new THREE.Vector2(r, -y)),
      quality === 'low' ? 14 : 28,
    ),
  );
  for (const e of [1, -1] as const) {
    const m = put(e > 0 ? 'elbowL' : 'elbowR', new THREE.Mesh(cuff, cloth), 0.3695 * e, 0.93, 0.0075);
    m.quaternion.setFromUnitVectors(UP, v.set(-0.4 * e, 1, -0.05).normalize());
  }
  // Thick stockings turned down over the boots
  const N = quality === 'low' ? 16 : 40;
  const sock = keep(
    new THREE.LatheGeometry(
      [
        [0.06, 0.05],
        [0.071, 0.047],
        [0.078, 0.038],
        [0.0815, 0.018],
        [0.0825, -0.014],
        [0.08, -0.024],
        [0.073, -0.026],
        [0.064, -0.02],
      ]
        .map(([r, y]) => new THREE.Vector2(r, y))
        .reverse(),
      N,
    ),
  );
  const fleece = std(BOOT_TOP, 0.95, { side: THREE.DoubleSide });
  if (!low) woolly(fleece);
  for (const e of [1, -1] as const) put(e > 0 ? 'kneeL' : 'kneeR', new THREE.Mesh(sock, fleece), 0.098 * e, 0.388, 0.001);
  // Horn toggles down the coat and a brass buckle
  const horn = std(0xe9d6ae, 0.45);
  const cord = std(0x5d3a1f, 0.8);
  for (const [bone, y, z] of [
    ['chest', 1.318, 0.108],
    ['spine', 1.128, 0.119],
    ['spine', 1.06, 0.115],
  ] as const) {
    const t = new THREE.Group();
    t.add(rod([-0.021, 0, 0.008], [0.021, 0, 0.008], 0.0085, horn), rod([-0.04, 0, 0], [0.04, 0, 0], 0.0042, cord));
    put(bone, t, 0, y, z);
  }
  const clasp = new THREE.Mesh(keep(new THREE.TorusGeometry(0.027, 0.0062, 6, 4)), std(0xd7a84a, 0.3, { metalness: 0.7 }));
  clasp.rotation.z = Math.PI / 4;
  put('hips', clasp, 0, 1.013, 0.138);
  put('hips', new THREE.Mesh(keep(beltBand()), grained(std(LEATHER, 0.7), low)), 0, 1.013, -0.004);

  // Hanging cloth
  const capeRest = capeShape();
  const skirtRest = skirtShape();
  const cape = new Cloth(CAPE.cols, CAPE.rows, false, capeRest);
  const skirt = new Cloth(SKIRT.cols, SKIRT.rows, true, skirtRest);
  for (const c of [cape, skirt]) c.carry = 0.8;
  cape.rise = 0.24;
  skirt.rise = 0.26;
  clothColours(cape, OIL, OIL_DARK, true);
  clothColours(skirt, OIL, OIL_DARK, false);
  const scarfRest = scarfShape();
  const scarf = new Cloth(SCARF.cols, SCARF.rows, false, scarfRest);
  scarf.carry = 0.7;
  scarf.rise = 0.62;
  scarf.shape = 0.006;
  const wool = new Float32Array(SCARF.cols * SCARF.rows * 3);
  for (let i = 0; i < wool.length; i += 3) WOOL.toArray(wool, i);
  scarf.geometry.setAttribute('color', new THREE.BufferAttribute(wool, 3));
  const loose = new THREE.Group();
  for (const [c, kind] of [
    [skirt, 'skirt'],
    [cape, 'cape'],
    [scarf, 'scarf'],
  ] as const) {
    const sheet = new Sheet(c, low ? 2 : 3, PLEATS[kind]);
    const m = new THREE.Mesh(
      sheet.geometry,
      keep(
        tailor(
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: kind === 'scarf' ? 0.95 : 0.55,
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

  return {
    pupils,
    camera,
    brows,
    fingers,
    lips,
    skinned,
    rig,
    root,
    loose,
    cape,
    skirt,
    scarf,
    scarfRest,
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
    lids,
    dispose() {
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
    return flat * (0.002 + 0.0115 * smooth(0.05, 0.9, v)) * wave;
  },
  cape: (u: number, v: number) => (0.001 + 0.011 * smooth(0.15, 1, v)) * fold(u * 34 + v * 1.4, 1.7) * smooth(0, 0.08, Math.min(u, 1 - u)),
  scarf: (u: number, v: number) => 0.004 * fold(v * 17 + u * 2, 0.4) + 0.003 * Math.sin(u * 9 + v * 5),
};

const UP = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3();

function strap(chest: number, spine: number, hips: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const si: number[] = [];
  const sw: number[] = [];
  const idx: number[] = [];
  const N = 72;
  for (let i = 0; i <= N; i++) {
    // all the way round, front and back
    const a = (i / N) * Math.PI * 2;
    const t = (1 - Math.cos(a)) / 2;
    const y = 1.447 - t * 0.44;
    // hug the trunk: narrow at the neck, round at the ribs
    const z = Math.sin(a) * (a > Math.PI ? 0.136 + 0.02 * Math.sin(t * Math.PI) : 0.143 + 0.006 * Math.sin(t * Math.PI)) - 0.008;
    const x = -0.085 + t * 0.262;
    for (const w of [-1, 1]) {
      pos.push(x + w * 0.016, y + w * 0.012, z);
      const c = smooth(1.12, 1.26, y);
      const h = 1 - smooth(0.98, 1.1, y);
      si.push(chest, spine, hips, 0);
      sw.push(c, Math.max(0, 1 - c - h), h, 0);
    }
    if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function paint(geo: THREE.BufferGeometry, prims: Prim[], tags: string[]) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const c = new Float32Array(p.count * 3);
  const stuff = new Float32Array(p.count * 4);
  const col = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    let best = 9;
    let tag = '';
    for (let j = 0; j < prims.length; j++) {
      const q = prims[j];
      const reachR = Math.max(q.ra, q.rb) * 1.6 + 0.05;
      if (y > Math.max(q.a[1], q.b[1]) + reachR || y < Math.min(q.a[1], q.b[1]) - reachR) continue;
      const d = Math.abs(dist(q, x, y, z));
      if (q.cut ? d < 0.004 && best > 0 : d < best) {
        best = q.cut ? 0 : d;
        tag = tags[j];
      }
    }
    switch (tag) {
      case 'boot':
        col.copy(BOOT);
        if (y < 0.022) col.multiplyScalar(0.5);
        break;
      case 'leg':
        col.copy(TROUSER);
        // The seat of the trousers is the coat's own lining, so no gap shows at the belt.
        if (y > 0.85) col.copy(OIL_DARK).multiplyScalar(0.8);
        break;
      case 'skin':
        col.copy(SKIN);
        break;
      case 'scarf':
        col.copy(WOOL);
        break;
      case 'scalp':
        col.setHex(SCALP);
        break;
      default:
        col.copy(OIL);
        if (tag === 'hood') col.lerp(OIL_DARK, 0.3);
    }
    // Coat, trousers, boots, skin: each creases and shines in its own way.
    const kind = tag === 'boot' ? 2 : tag === 'leg' ? (y > 0.85 ? 0 : 1) : tag === 'skin' ? 3 : tag === 'scarf' || tag === 'scalp' ? -1 : 0;
    if (kind >= 0) stuff[i * 4 + kind] = 1;
    // hand-painted shading: darker underneath and in the folds
    col.multiplyScalar(0.86 + 0.14 * clamp(n.getY(i) * 0.6 + 0.6));
    col.toArray(c, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.setAttribute('aStuff', new THREE.BufferAttribute(stuff, 4));
}
function dist(q: Prim, x: number, y: number, z: number) {
  const bx = q.b[0] - q.a[0];
  const by = q.b[1] - q.a[1];
  const bz = q.b[2] - q.a[2];
  let px = x - q.a[0];
  let py = y - q.a[1];
  let pz = z - q.a[2];
  if (q.squash)
    for (const s of q.squash) {
      const d = (px * s.n[0] + py * s.n[1] + pz * s.n[2]) * (1 / s.s - 1);
      px += s.n[0] * d;
      py += s.n[1] * d;
      pz += s.n[2] * d;
    }
  const bb = bx * bx + by * by + bz * bz;
  const t = bb > 0 ? clamp((px * bx + py * by + pz * bz) / bb) : 0;
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (q.ra + (q.rb - q.ra) * t);
}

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

/** A flat leather band round the waist, over the top of the skirts. */
function beltBand(): THREE.BufferGeometry {
  const edge = [
    [-0.004, -0.024],
    [0.004, -0.021],
    [0.006, 0],
    [0.004, 0.021],
    [-0.004, 0.024],
  ];
  const N = 48;
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    for (const [out, y] of edge) at.push(Math.sin(a) * (0.169 + out), y, Math.cos(a) * (0.134 + out));
    if (i === N) break;
    for (let j = 0; j + 1 < edge.length; j++) {
      const q = i * edge.length + j;
      const r = q + edge.length;
      index.push(q, r, q + 1, q + 1, r, r + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Coat skirts from the belt to the knee. */
function skirtShape(): Float32Array {
  const { cols, rows } = SKIRT;
  const out = new Float32Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const a = (c / cols) * Math.PI * 2;
      const pleat = 1 + 0.045 * t * Math.sin(a * 8);
      const i = (r * cols + c) * 3;
      out[i] = Math.sin(a) * (0.16 + 0.078 * t) * pleat;
      out[i + 1] = 1.02 - t * 0.38;
      out[i + 2] = Math.cos(a) * (0.125 + 0.085 * t) * pleat - 0.005;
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
      k.copy(base).lerp(dark, smooth(0.72, 1, t) * 0.55 + (cape ? 0.08 : 0.22));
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

const SCALP = 0x5e2812;

export interface FaceLook {
  skin: THREE.ColorRepresentation;
  brow: THREE.ColorRepresentation;
  iris: THREE.ColorRepresentation;
  /** Colour of the scalp, as it shows through the hair. */
  roots?: THREE.ColorRepresentation;
  /** The hair is cut short enough to show them. */
  ears?: boolean;
}

/** A face, weathered, kind and a bit amused, centred on its own middle. */
export function makeFace(keep: Keep, quality: 'low' | 'medium' | 'high', look?: FaceLook) {
  // Without a look of its own the face is the keeper's, seen closest and drawn finest.
  const mine = !look;
  look ??= { skin: SKIN, brow: 0x5e2812, iris: 0x3f7f58 };
  const std = (color: THREE.ColorRepresentation, roughness = 0.8, extra = {}) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
  const rod = rods(keep);
  const face = new THREE.Group();
  const skinned = new THREE.Mesh(
    keep(faceShape(mine ? (quality === 'low' ? 36 : 72) : quality === 'low' ? 28 : 48, look.skin, look.roots ?? SCALP)),
    keep(
      (mine ? freckled : settle)(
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
  if (!mine) white.color.setScalar(3);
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
  // Skin is never quite black, and lips by moonlight must not be either.
  if (mine) painted.emissive.setHex(0x1c0b09);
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
  const lips = new THREE.Mesh(keep(lipShape(look.skin, 0xc4453f, mine ? 0.6 : 0.36)), painted);
  face.add(lips);
  // Ears, mostly under the hair
  for (const e of [1, -1] as const) {
    if (look.ears) {
      face.add(new THREE.Mesh(keep(earShape(e, look.skin, quality !== 'low')), painted));
      continue;
    }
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
