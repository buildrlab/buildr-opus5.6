import { holly } from '../festive';
import * as THREE from 'three';
import { settle } from '../steady';
import { evenly, thinned } from '../thin';
import { coatMaterial, coatShown, growCoat } from './coat';
import { kerchief } from './kerchief';
import { CollarLamp } from './lamp';
import { furMaterial, furUniforms, shellGeometry, type FurUniforms } from '../fur';
import { Cloth, Sheet } from '../cloth';
import { Rig, clamp, smooth, type BoneDef } from '../rig';
import { mirror, sculpt, smoothWeights, toGeometry, type Prim, type V3 } from '../sculpt';

/** A tricolour collie, about 55 cm at the shoulder. Faces +Z, left is +X. */
const side = (L: 1 | -1): BoneDef[] => {
  const s = L > 0 ? 'L' : 'R';
  return [
    { name: 'ear' + s, parent: 'head', at: [0.048 * L, 0.716, 0.37] },
    { name: 'tip' + s, parent: 'ear' + s, at: [0.066 * L, 0.767, 0.363] },
    { name: 'upper' + s, parent: 'chest', at: [0.068 * L, 0.395, 0.205] },
    { name: 'fore' + s, parent: 'upper' + s, at: [0.076 * L, 0.292, 0.112] },
    { name: 'wrist' + s, parent: 'fore' + s, at: [0.074 * L, 0.118, 0.13] },
    { name: 'hand' + s, parent: 'wrist' + s, at: [0.074 * L, 0.03, 0.15] },
    { name: 'thigh' + s, parent: 'pelvis', at: [0.062 * L, 0.435, -0.225] },
    { name: 'shin' + s, parent: 'thigh' + s, at: [0.076 * L, 0.285, -0.15] },
    { name: 'hock' + s, parent: 'shin' + s, at: [0.074 * L, 0.15, -0.292] },
    { name: 'foot' + s, parent: 'hock' + s, at: [0.074 * L, 0.03, -0.27] },
  ];
};

export const DOG_BONES: BoneDef[] = [
  { name: 'pelvis', parent: null, at: [0, 0.465, -0.215] },
  { name: 'loin', parent: 'pelvis', at: [0, 0.485, -0.085] },
  { name: 'chest', parent: 'loin', at: [0, 0.485, 0.055] },
  { name: 'neck', parent: 'chest', at: [0, 0.5, 0.2] },
  { name: 'nape', parent: 'neck', at: [0, 0.575, 0.275] },
  { name: 'head', parent: 'nape', at: [0, 0.655, 0.342] },
  { name: 'jaw', parent: 'head', at: [0, 0.642, 0.4] },
  { name: 'tail0', parent: 'pelvis', at: [0, 0.482, -0.3] },
  { name: 'tail1', parent: 'tail0', at: [0, 0.45, -0.365] },
  { name: 'tail2', parent: 'tail1', at: [0, 0.405, -0.425] },
  { name: 'tail3', parent: 'tail2', at: [0, 0.36, -0.485] },
  { name: 'tail4', parent: 'tail3', at: [0, 0.325, -0.55] },
  ...side(1),
  ...side(-1),
];

const BLACK = new THREE.Color(0x25222a);
const WHITE = new THREE.Color(0xf3ead9);
const TAN = new THREE.Color(0xa9622e);
const PINK = new THREE.Color(0xc98078);

export interface DogModel {
  rig: Rig;
  root: THREE.Group;
  fur: FurUniforms;
  lamp: CollarLamp;
  lids: THREE.Object3D[];
  eyes: THREE.Object3D[];
  tongue: THREE.Object3D;
  brows: THREE.Object3D[];
  scarf: THREE.Mesh;
  /** Holly on his neckerchief. */
  festive(on: boolean): void;
  bib: Cloth;
  /** Lives in world space. */
  bibMesh: THREE.Mesh;
  bibRest: Float32Array;
  triangles: number;
  /** Draw as many shells as the distance deserves. */
  detail(distance: number): void;
  dispose(): void;
}

export function buildDog(quality: 'low' | 'medium' | 'high'): DogModel {
  const rig = new Rig(DOG_BONES);
  const id = (n: string) => rig.id(n);
  const prims: Prim[] = [];
  const add = (bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) =>
    prims.push({ bone: id(bone), a, b, ra, rb, k, ...extra });
  const pair = (bone: string, a: V3, b: V3, ra: number, rb: number, k = 0.03, extra: Partial<Prim> = {}) => {
    const p: Prim = {
      bone: id(bone.endsWith('_') ? bone.slice(0, -1) : bone + 'L'),
      a,
      b,
      ra,
      rb,
      k,
      ...extra,
    };
    prims.push(p, mirror(p, bone.endsWith('_') ? p.bone : id(bone + 'R')));
  };
  const slim = { squash: [{ n: [1, 0, 0] as V3, s: 0.84 }], soft: 0.05 };

  // Trunk
  add('chest', [0, 0.418, 0.16], [0, 0.405, 0.06], 0.1, 0.112, 0.04, slim);
  add('chest', [0, 0.41, 0.06], [0, 0.42, -0.01], 0.112, 0.103, 0.05, slim);
  add('loin', [0, 0.422, -0.03], [0, 0.438, -0.12], 0.1, 0.086, 0.06, slim);
  add('pelvis', [0, 0.437, -0.17], [0, 0.435, -0.25], 0.09, 0.08, 0.06, slim);
  add('chest', [0, 0.4, 0.2], [0, 0.44, 0.22], 0.072, 0.07, 0.06, {
    soft: 0.04,
  });
  // Neck
  add('neck', [0, 0.475, 0.19], [0, 0.56, 0.262], 0.09, 0.074, 0.07, {
    soft: 0.045,
  });
  add('nape', [0, 0.57, 0.27], [0, 0.645, 0.335], 0.071, 0.06, 0.05, {
    soft: 0.035,
  });
  // Skull, brow, cheeks, muzzle
  add('head', [0, 0.682, 0.376], [0, 0.682, 0.398], 0.0615, 0.057, 0.045, {
    soft: 0.02,
  });
  pair('head_', [0.026, 0.662, 0.402], [0.022, 0.652, 0.425], 0.034, 0.028, 0.03);
  add('head', [0, 0.664, 0.43], [0, 0.6505, 0.503], 0.0335, 0.0225, 0.028);
  add('head', [0, 0.676, 0.438], [0, 0.66, 0.507], 0.0165, 0.0135, 0.02);
  pair('head_', [0.012, 0.6445, 0.468], [0.0108, 0.6425, 0.504], 0.0195, 0.0145, 0.014);
  pair('head_', [0.021, 0.713, 0.415], [0.029, 0.708, 0.412], 0.014, 0.012, 0.02);
  // Sockets
  pair('head_', [0.0345, 0.689, 0.439], [0.0345, 0.689, 0.439], 0.0125, 0.0125, 0.012, { cut: true });
  // Ears: half pricked, tips folding forward
  const earN: V3 = [0.5, 0.1, 0.86];
  pair('ear', [0.046, 0.708, 0.362], [0.065, 0.764, 0.359], 0.0375, 0.0255, 0.016, {
    squash: [{ n: earN, s: 0.46 }],
    soft: 0.008,
  });
  // The hollow, open to the front and a little to the side.
  pair('ear', [0.058, 0.722, 0.389], [0.071, 0.764, 0.377], 0.018, 0.0125, 0.01, { cut: true });
  pair('tip', [0.066, 0.766, 0.36], [0.077, 0.806, 0.364], 0.0255, 0.0095, 0.006, {
    squash: [{ n: earN, s: 0.36 }],
    soft: 0.008,
  });
  // Front legs
  pair('upper', [0.06, 0.45, 0.145], [0.068, 0.385, 0.2], 0.05, 0.052, 0.04, {
    soft: 0.03,
  });
  pair('upper', [0.068, 0.385, 0.2], [0.076, 0.3, 0.115], 0.05, 0.037, 0.035, {
    soft: 0.02,
  });
  pair('fore', [0.076, 0.295, 0.112], [0.075, 0.2, 0.122], 0.035, 0.024, 0.025);
  pair('fore', [0.075, 0.2, 0.122], [0.074, 0.12, 0.13], 0.027, 0.0235, 0.015);
  pair('wrist', [0.074, 0.12, 0.132], [0.074, 0.045, 0.147], 0.0245, 0.0225, 0.012);
  pair('hand', [0.074, 0.026, 0.152], [0.074, 0.022, 0.176], 0.029, 0.0245, 0.014, {
    squash: [{ n: [0, 1, 0], s: 0.86 }],
  });
  // Hind legs
  pair('thigh', [0.052, 0.425, -0.225], [0.072, 0.315, -0.165], 0.077, 0.052, 0.045, {
    squash: [{ n: [1, 0, 0], s: 0.74 }],
    soft: 0.03,
  });
  pair('shin', [0.075, 0.3, -0.16], [0.074, 0.165, -0.285], 0.045, 0.0215, 0.03);
  pair('hock', [0.074, 0.156, -0.292], [0.074, 0.045, -0.273], 0.024, 0.022, 0.014);
  pair('foot', [0.074, 0.026, -0.268], [0.074, 0.022, -0.244], 0.028, 0.024, 0.014, {
    squash: [{ n: [0, 1, 0], s: 0.86 }],
  });
  // Tail
  const T = DOG_BONES.filter((b) => b.name.startsWith('tail')).map((b) => b.at);
  T.push([0, 0.3, -0.615]);
  const tr = [0.03, 0.026, 0.024, 0.023, 0.019, 0.008];
  for (let i = 0; i < 5; i++)
    add('tail' + i, T[i], T[i + 1], tr[i], tr[i + 1], i === 0 ? 0.03 : 0.004, {
      soft: 0.03,
    });

  const scale = quality === 'high' ? 1.28 : quality === 'medium' ? 1.5 : 1.95;
  const body = sculpt(
    prims,
    {
      x: {
        from: -0.145,
        to: 0.145,
        cell: (v) => (Math.abs(v) < 0.085 ? 0.0062 : 0.0095),
      },
      y: {
        from: -0.012,
        to: 0.835,
        cell: (v) => (v > 0.6 ? 0.006 : v < 0.07 ? 0.0075 : 0.0115),
      },
      z: { from: -0.65, to: 0.55, cell: (v) => (v > 0.33 ? 0.006 : 0.0115) },
    },
    rig.parent,
    scale,
  );
  smoothWeights(body, rig.bones.length, 2);
  const geo = toGeometry(body);
  paint(geo, body.bone, rig);

  const root = new THREE.Group();
  root.name = 'dog';
  root.add(rig.bones[0]);
  const fur = furUniforms();
  const layers = (fur.uLayers.value = quality === 'high' ? 8 : quality === 'medium' ? 5 : 3);
  const shells = shellGeometry(geo, layers);
  const mat = quality === 'low' ? furMaterial(fur) : furMaterial(fur, 0.0027);
  const coat = new THREE.SkinnedMesh(shells, mat);
  coat.frustumCulled = false;
  coat.receiveShadow = true;
  coat.bind(rig.skeleton, new THREE.Matrix4());
  root.add(coat);
  const trash: { dispose(): void }[] = [geo, shells, mat];
  const grown = growCoat(geo, quality, { ...COLLAR, wide: 1.35, drop: 0.16 });
  const locks = new THREE.SkinnedMesh(grown.geometry, coatMaterial(fur, quality));
  locks.frustumCulled = false;
  locks.receiveShadow = true;
  locks.bind(rig.skeleton, new THREE.Matrix4());
  root.add(locks);
  trash.push(locks.geometry, locks.material as THREE.Material);
  thinned(locks, {
    at: rig.get('head'),
    locks: {
      ...evenly(locks.geometry.attributes.position.count),
      near: (n) => grown.near[n] > 0,
    },
    stray: [0.0027, 0.0085, 0.0135],
  });
  let caster: THREE.SkinnedMesh | undefined;
  if (quality !== 'low') {
    // A plain copy of the skin only casts the shadow; the shells would cost too much.
    const sm = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
    });
    caster = new THREE.SkinnedMesh(geo, sm);
    caster.frustumCulled = false;
    caster.castShadow = true;
    caster.bind(rig.skeleton, new THREE.Matrix4());
    root.add(caster);
    trash.push(sm);
  }
  // Deep fur hides the skin beneath it, so even close to him it need not be the finest.
  thinned(coat, { at: rig.get('head'), stray: [0.0018, 0.005, 0.013], caster });

  const head = rig.get('head');
  const headAt = rig.rest[id('head')];
  const onHead = (o: THREE.Object3D, x: number, y: number, z: number, bone = head, at = headAt) => {
    o.position.set(x - at.x, y - at.y, z - at.z);
    bone.add(o);
    return o;
  };
  const std = (color: THREE.ColorRepresentation, roughness: number, extra = {}) => {
    const m = settle(new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
    trash.push(m);
    return m;
  };

  // Eyes: amber iris, wide pupil, a painted glint so they never look dead.
  const eyeGeo = new THREE.SphereGeometry(0.0142, 20, 18);
  eyeGeo.rotateX(Math.PI / 2);
  const ec = new Float32Array(eyeGeo.attributes.position.count * 3);
  const p = eyeGeo.attributes.position;
  const col = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const a = Math.acos(clamp(p.getZ(i) / 0.0142, -1, 1));
    if (a < 0.5) col.setHex(0x050304);
    else if (a < 0.98) col.setHex(0x8a4a16).lerp(new THREE.Color(0x3d1c08), smooth(0.75, 0.98, a));
    else if (a < 1.12) col.setHex(0x120a08);
    else col.setHex(0xd8cbbb);
    col.toArray(ec, i * 3);
  }
  eyeGeo.setAttribute('color', new THREE.BufferAttribute(ec, 3));
  trash.push(eyeGeo);
  const eyeMat = std(0xffffff, 0.12, { vertexColors: true });
  const glint = new THREE.MeshBasicMaterial({ color: 0xfff4e0 });
  const glintGeo = new THREE.SphereGeometry(0.0026, 8, 6);
  const lidGeo = new THREE.SphereGeometry(0.0159, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
  trash.push(glint, glintGeo, lidGeo);
  const lidMat = std(0x141014, 0.85, { side: THREE.DoubleSide });
  const eyes: THREE.Object3D[] = [];
  const lids: THREE.Object3D[] = [];
  const brows: THREE.Object3D[] = [];
  for (const s of [1, -1]) {
    const socket = new THREE.Group();
    socket.rotation.set(-0.06, 0.52 * s, 0);
    onHead(socket, 0.0312 * s, 0.6885, 0.4255);
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    socket.add(eye);
    eyes.push(eye);
    const g = new THREE.Mesh(glintGeo, glint);
    g.position.set(0.0038 - 0.002 * s, 0.0058, 0.0125);
    socket.add(g);
    const lid = new THREE.Mesh(lidGeo, lidMat);
    socket.add(lid);
    lids.push(lid);
    const under = new THREE.Mesh(lidGeo, lidMat);
    under.rotation.x = Math.PI + 0.42;
    socket.add(under);
    const brow = new THREE.Group();
    onHead(brow, 0.026 * s, 0.712, 0.427);
    brows.push(brow);
  }

  // Nose leather
  const noseGeo = new THREE.SphereGeometry(0.0145, 16, 12);
  noseGeo.scale(1.08, 0.86, 0.8);
  trash.push(noseGeo);
  onHead(new THREE.Mesh(noseGeo, std(0x0d0b0d, 0.28)), 0, 0.6625, 0.522);

  // Lower jaw, separate so that he can pant and bark
  const jawAt = rig.rest[id('jaw')];
  const jawPrims: Prim[] = [
    {
      bone: 0,
      a: [0, 0.6345, 0.41],
      b: [0, 0.628, 0.497],
      ra: 0.0225,
      rb: 0.0118,
      k: 0.01,
      squash: [{ n: [0, 1, 0], s: 0.62 }],
    },
  ];
  const js = sculpt(
    jawPrims,
    {
      x: { from: -0.03, to: 0.03, cell: () => 0.005 },
      y: { from: 0.605, to: 0.655, cell: () => 0.004 },
      z: { from: 0.38, to: 0.525, cell: () => 0.006 },
    },
    [-1],
  );
  const jawGeo = toGeometry(js);
  const jc = new Float32Array(js.count * 3);
  for (let i = 0; i < js.count; i++) {
    const up = js.normal[i * 3 + 1];
    col.copy(WHITE).multiplyScalar(0.86);
    if (up > 0.35) col.setHex(0x4a1e20);
    else if (up > -0.05) col.setHex(0x1a1214);
    col.toArray(jc, i * 3);
  }
  jawGeo.setAttribute('color', new THREE.BufferAttribute(jc, 3));
  jawGeo.translate(-jawAt.x, -jawAt.y, -jawAt.z);
  trash.push(jawGeo);
  const jawMesh = new THREE.Mesh(jawGeo, std(0xffffff, 0.7, { vertexColors: true }));
  rig.get('jaw').add(jawMesh);

  const tongueGeo = new THREE.SphereGeometry(1, 14, 10);
  const tp = tongueGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const z = tp.getZ(i);
    const x = tp.getX(i);
    // droop towards the tip, with a crease down the middle
    const t = (z + 1) / 2;
    tp.setXYZ(i, x * 0.0125, tp.getY(i) * 0.0032 - t * t * t * 0.014 - Math.exp(-x * x * 16) * 0.0016, 0.03 + z * 0.043);
  }
  tongueGeo.computeVertexNormals();
  trash.push(tongueGeo);
  const tongue = new THREE.Mesh(tongueGeo, std(0xd4686c, 0.42));
  tongue.position.set(0, 0.0005, 0.03);
  rig.get('jaw').add(tongue);

  // A keeper's red neckerchief: a rolled band with a knot, and a bib of real cloth
  const red = kerchief(quality === 'low');
  trash.push(red);
  const scarf = new THREE.Mesh(neckerchief(quality === 'low'), red);
  scarf.castShadow = quality !== 'low';
  scarf.receiveShadow = true;
  const nk = rig.rest[id('nape')];
  scarf.geometry.translate(-nk.x, -nk.y, -nk.z);
  trash.push(scarf.geometry);
  rig.get('nape').add(scarf);
  const lamp = new CollarLamp(fur);
  const hook = collar(0, 0.139, -0.012);
  lamp.object.position.set(hook.x - nk.x, hook.y - nk.y, hook.z - nk.z);
  trash.push(lamp);
  rig.get('nape').add(lamp.object);
  // A sprig of holly beside the knot, where it can be seen from behind him.
  let sprig: THREE.Mesh | null = null;
  const festive = (on: boolean) => {
    if (on && !sprig) {
      sprig = holly(trash);
      const at = collar(2.45, 0.168, 0.03);
      sprig.position.set(at.x - nk.x, at.y - nk.y, at.z - nk.z);
      const out = collar(2.45, 1, 0.55).sub(COLLAR.centre).normalize();
      sprig.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
      sprig.scale.setScalar(1.25);
      rig.get('nape').add(sprig);
    }
    if (sprig) sprig.visible = on;
  };
  const bibRest = bibShape();
  const bib = new Cloth(BIB, BIB, false, bibRest);
  // Drawn finer than it is worked out, with a few soft pleats running down from the band.
  const drawn = new Sheet(
    bib,
    quality === 'low' ? 1 : 3,
    (u, v) => 0.0035 * Math.sin(u * 19 + 0.6) * Math.sin(Math.PI * Math.min(1, 0.15 + v)) * (1 - 0.6 * v),
  );
  const laid = drawn.geometry.attributes.aCut;
  for (let i = 0; i < laid.count; i++)
    laid.setXY(i, (laid.getX(i) - 0.5) * 0.3 * (1 - 0.9 * laid.getY(i)) + 0.7, 0.03 + laid.getY(i) * 0.12);
  const bibMesh = new THREE.Mesh(drawn.geometry, red);
  bibMesh.frustumCulled = false;
  bibMesh.castShadow = quality !== 'low';
  trash.push(bib.geometry, drawn.geometry);

  return {
    rig,
    root,
    fur,
    lamp,
    lids,
    eyes,
    tongue,
    brows,
    scarf,
    festive,
    bib,
    bibMesh,
    bibRest,
    triangles: ((body.index.length / 3) * (layers + 1) + locks.geometry.index!.count / 3) | 0,
    detail(d) {
      const n = Math.max(2, Math.round(layers * clamp(1.35 - d * 0.075, 0.3, 1)));
      fur.uLayers.value = n;
      shells.instanceCount = n + 1;
      locks.visible = coatShown(d);
    },
    dispose() {
      for (const t of trash) t.dispose();
      rig.skeleton.dispose();
    },
  };
}

/** Coat pattern, fur length and which way the fur lies, all from the resting shape. */
function paint(geo: THREE.BufferGeometry, bone: Uint16Array, rig: Rig) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const color = new Float32Array(p.count * 3);
  const fur = new Float32Array(p.count * 4);
  const c = new THREE.Color();
  const comb = new THREE.Vector3();
  const nor = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const ax = Math.abs(x);
    const y = p.getY(i);
    const z = p.getZ(i);
    nor.fromBufferAttribute(n, i);
    const b = rig.names[bone[i]];
    const wob = Math.sin(z * 61 + x * 40) * 0.5 + Math.sin(y * 73 + z * 29) * 0.5;
    c.copy(BLACK);
    let len = 0.036;
    comb.set(0, -0.45, -0.9);
    if (b === 'head' || b === 'jaw') {
      const muzzle = smooth(0.435, 0.475, z);
      len = 0.0035 + 0.012 * (1 - smooth(0.36, 0.43, z));
      // tan cheeks and eyebrow spots
      if (y < 0.676 - 0.1 * (z - 0.4) && ax > 0.018 && z < 0.475) c.copy(TAN);
      const bx = ax - 0.025;
      const by = y - 0.7135;
      if (bx * bx + by * by < 0.0068 ** 2 && z > 0.4) c.copy(TAN);
      // white blaze, wide at the nose, thin between the eyes
      const blaze = 0.0065 + muzzle * 0.017 + smooth(0.72, 0.745, y) * 0.004;
      if (ax < blaze + wob * 0.0014 && z > 0.375) c.copy(WHITE);
      if (z > 0.49) c.copy(WHITE);
      if (y < 0.644 - (0.47 - z) * 0.12 && z < 0.45) c.copy(WHITE);
      if (z < 0.4 && ax > 0.03) len += 0.017;
      comb.set(0, 0.1, -1);
    } else if (b.startsWith('ear') || b.startsWith('tip')) {
      // Bare inside, thick behind, and feathered at the root.
      len = nor.z > 0.45 ? 0.005 : 0.0125 + 0.009 * smooth(0.765, 0.715, y);
      if (nor.z > 0.4 && b.startsWith('ear')) c.copy(BLACK).lerp(PINK, 0.2);
      comb.set(Math.sign(x) * 0.2, 0.7, -0.2);
    } else if (b === 'nape' || b === 'neck') {
      len = 0.042 + 0.024 * smooth(0.62, 0.5, y);
      // the collie's white collar
      if (z + (y - 0.52) * -0.62 > 0.195 + wob * 0.008 && z < 0.4) c.copy(WHITE);
      if (nor.y > 0.45 + wob * 0.12 && z > 0.255) c.copy(BLACK);
      len *= mixN(0.75, 1.15, clamp(-nor.y * 0.5 + 0.5));
      comb.set(0, -1.1, -0.35);
    } else if (b === 'chest' || b === 'loin' || b === 'pelvis') {
      len = 0.035 + 0.026 * clamp(-nor.y);
      if (b === 'chest' && z > 0.15) {
        const front = smooth(0.15, 0.225, z);
        len += 0.034 * front;
        if (nor.z > 0.25 + wob * 0.12 || z > 0.235 + wob * 0.012) c.copy(WHITE);
        comb.set(0, -1.2, -0.4 + front * 0.4);
      }
      if (nor.y < -0.62 + wob * 0.1) c.copy(WHITE);
      if (b === 'pelvis' && nor.z < -0.4) {
        len = 0.05;
        comb.set(0, -1.2, -0.4);
        if (y < 0.44) c.copy(TAN).lerp(WHITE, 0.3);
      }
    } else if (b.startsWith('tail')) {
      const t = smooth(-0.3, -0.42, z);
      len = 0.026 + 0.068 * t * (1 - 0.4 * smooth(-0.56, -0.64, z));
      if (z < -0.525 + wob * 0.008) c.copy(WHITE);
      comb.set(0, -0.75, -0.9);
    } else if (b.startsWith('thigh') || b.startsWith('shin')) {
      const back = clamp(-nor.z);
      len = b.startsWith('thigh') ? 0.024 + 0.034 * back : 0.008 + 0.014 * back;
      if (b.startsWith('shin') && y < 0.235 + wob * 0.008) c.copy(TAN);
      if (y < 0.175 + wob * 0.006 && nor.z > -0.2) c.copy(WHITE);
      comb.set(0, -1.1, -0.35);
    } else if (b.startsWith('upper') || b.startsWith('fore')) {
      const back = clamp(-nor.z);
      len = b.startsWith('upper') ? 0.025 + 0.012 * back : 0.0095 + 0.042 * back * smooth(0.13, 0.26, y);
      if (b.startsWith('fore') && y < 0.272 + wob * 0.008) c.copy(TAN);
      if (y < 0.225 + wob * 0.008) c.copy(WHITE);
      if (b.startsWith('upper') && z > 0.215 && ax < 0.06) c.copy(WHITE);
      comb.set(0, -1.1, -0.45);
    } else {
      len = y < 0.05 ? 0.005 : 0.01 + 0.012 * clamp(-nor.z);
      c.copy(WHITE);
      if (y < 0.012) c.setHex(0x2a2022);
      comb.set(0, -0.9, 0);
    }
    c.toArray(color, i * 3);
    // keep only the part of the comb direction that lies along the skin
    comb.addScaledVector(nor, -comb.dot(nor));
    fur[i * 4] = comb.x;
    fur[i * 4 + 1] = comb.y;
    fur[i * 4 + 2] = comb.z;
    fur[i * 4 + 3] = len;
  }
  blur(geo.index!.array as Uint32Array, fur, 4, p.count, 3);
  blur(geo.index!.array as Uint32Array, color, 3, p.count, 1);
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.setAttribute('aFur', new THREE.BufferAttribute(fur, 4));
}

const mixN = (a: number, b: number, t: number) => a + (b - a) * t;

function blur(index: Uint32Array, data: Float32Array, size: number, count: number, passes: number) {
  const deg = new Float32Array(count);
  for (let p = 0; p < passes; p++) {
    const src = data.slice();
    deg.fill(1);
    for (let t = 0; t < index.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = index[t + e];
        const b = index[t + ((e + 1) % 3)];
        for (let k = 0; k < size; k++) data[a * size + k] += src[b * size + k];
        deg[a]++;
      }
    for (let v = 0; v < count; v++) for (let k = 0; k < size; k++) data[v * size + k] /= deg[v];
  }
}

const BIB = 9;
const COLLAR = {
  centre: new THREE.Vector3(0, 0.56, 0.262),
  up: new THREE.Vector3(0, 0.72, 0.69).normalize(),
  fwd: new THREE.Vector3(0, -0.69, 0.72).normalize(),
};
const collar = (a: number, r: number, h: number) =>
  new THREE.Vector3(Math.sin(a) * r * 0.96, 0, 0)
    .add(COLLAR.centre)
    .addScaledVector(COLLAR.fwd, Math.cos(a) * r * 1.05)
    .addScaledVector(COLLAR.up, h);

/** The triangle that hangs over his chest, as rows from the collar to the point. */
function bibShape(): Float32Array {
  const out = new Float32Array(BIB * BIB * 3);
  for (let r = 0; r < BIB; r++) {
    const t = r / (BIB - 1);
    for (let i = 0; i < BIB; i++) {
      const s = (i / (BIB - 1)) * 2 - 1;
      const v = collar(s * 1.35 * (1 - t * 0.9), 0.122 + 0.03 * Math.sin(t * 2.4), -0.012);
      v.y -= t * 0.118;
      v.z += 0.02 * Math.sin(t * 2.2);
      v.toArray(out, (r * BIB + i) * 3);
    }
  }
  return out;
}

/** Rolled band round the neck, knotted at the back with two short ends. */
function neckerchief(low: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const cut: number[] = [];
  const idx: number[] = [];
  const N = low ? 30 : 72;
  const M = low ? 8 : 16;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    for (let j = 0; j <= M; j++) {
      const b = (j / M) * Math.PI * 2;
      const lump = 1 + 0.1 * Math.sin(a * 9 + b) + 0.06 * Math.sin(a * 5 - b * 2);
      // Rolled cloth: ridges that wind round it, and slack where it turns under his chin.
      const roll = low ? 0 : 0.0016 * Math.sin(b * 3 + a * 4) + 0.001 * Math.sin(b * 5 - a * 7);
      const v = collar(a, 0.116 + Math.cos(b) * (0.0105 * lump + roll), Math.sin(b) * (0.0205 * lump + roll) - 0.004 * Math.cos(a));
      pos.push(v.x, v.y, v.z);
      cut.push(a * 0.116, (b / Math.PI) * 0.05);
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < M; j++) {
      const a = i * (M + 1) + j;
      idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1);
    }
  // knot
  const k = low ? new THREE.SphereGeometry(0.021, 10, 8) : new THREE.SphereGeometry(0.021, 20, 14);
  const kc = collar(Math.PI, 0.13, 0.004);
  let base = pos.length / 3;
  for (let i = 0; i < k.attributes.position.count; i++) {
    const [x, y, z] = [k.attributes.position.getX(i), k.attributes.position.getY(i), k.attributes.position.getZ(i)];
    const pinch = 1 - 0.16 * Math.exp(-((x / 0.005) ** 2));
    pos.push(x * 1.25 + kc.x, y * pinch + kc.y, z * pinch + kc.z);
    cut.push(0.4 + x, y + z);
  }
  for (const n of k.index!.array) idx.push(base + n);
  k.dispose();
  // two ends, like rabbit ears, spread to either side
  for (const e of [1, -1]) {
    base = pos.length / 3;
    const R = low ? 4 : 10;
    const C = low ? 1 : 3;
    for (let r = 0; r <= R; r++) {
      const t = r / R;
      const w = 0.008 + 0.024 * Math.sin(t * 2.3);
      for (let c = -C; c <= C; c++) {
        const u = c / C;
        pos.push(
          kc.x + e * (0.012 + t * 0.062) + u * w * 0.35 * -e,
          kc.y + 0.012 + 0.018 * Math.sin(t * 2.6) - t * 0.034 + u * w,
          kc.z - 0.012 - t * 0.042 + 0.007 * (1 - u * u) + (low ? 0 : 0.004 * Math.sin(u * 5 + t * 4) * t),
        );
        cut.push(0.5 + e * 0.05 + t * 0.08, u * w);
      }
    }
    const row = 2 * C + 1;
    for (let r = 0; r < R; r++)
      for (let c = 0; c < 2 * C; c++) {
        const a = base + r * row + c;
        idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCut', new THREE.Float32BufferAttribute(cut, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
