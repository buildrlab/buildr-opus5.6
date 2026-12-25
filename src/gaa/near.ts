/**
 * Somebody in a throng as they are close up: a sculpted body, a face with lids and lips, fingers, and hair in locks.
 * One piece with no bones, so that the shader moves it just as it moves the plain ones further off.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FolkPattern } from '../life/player/folk';
import { growHair, type HairLook } from '../life/player/hair';
import { makeLids } from '../life/player/eyes';
import { HEAD, KEEPER_BONES, makeFace } from '../life/player/model';
import { loft, PART, type Ring } from './person';

/** From the size the islanders are sculpted to the size a throng is drawn. */
const SIZE = 1.04;
/** How far the arms come in from where they are sculpted, to hang. */
const HANG = 0.31;
const SHOULDER = { x: 0.172, y: 1.352, z: -0.005 };
/** The head's own joint, which it is made smaller about. */
const NAPE = { y: 1.49, z: 0.005 };

const WHITE = 0xffffff;
const locks = (long: number, beard = 0): HairLook => ({ dark: 0x777777, mid: 0xb8b8b8, light: 0xffffff, long, fringe: true, beard });

/** The elbow, once the arms are hanging, for the shader to bend about. */
export const JOINTS = (() => {
  const { x, y } = hung(0.292, 1.119, 1);
  return { shoulder: [SHOULDER.x * SIZE, SHOULDER.y * SIZE, SHOULDER.z * SIZE], elbow: [x * SIZE, y * SIZE, -0.02 * SIZE] };
})();

function hung(x: number, y: number, weight: number): { x: number; y: number } {
  const s = Math.sign(x) || 1;
  const [dx, dy] = [Math.abs(x) - SHOULDER.x, y - SHOULDER.y];
  const [c, k] = [Math.cos(HANG), Math.sin(HANG)];
  return { x: x + s * weight * (dx * c + dy * k - dx), y: y + weight * (dy * c - dx * k - dy) };
}

/** Position, normal, `aPart` (which piece, and how much it is arm, + for the left), `aFore`, `aTint` and `aGlad`. */
let made: THREE.BufferGeometry | null = null;

/** Made once, and shared by every throng there is. */
export function closeUp(): THREE.BufferGeometry {
  if (made) return made;
  const parts: THREE.BufferGeometry[] = [];
  const scrap: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(t: T): T => (scrap.push(t), t);
  type Of<T> = T | ((i: number) => T);
  const at = <T>(v: Of<T>, i: number): T => (typeof v === 'function' ? (v as (i: number) => T)(i) : v);

  /** `tint` is red, green, blue and a spare; `where` moves it into body space; `glad` is how it goes when they shout. */
  const add = (g: THREE.BufferGeometry, part: Of<number>, o: { arm?: Of<number>; fore?: Of<number>; tint?: Of<number[]>; glad?: (i: number) => number[]; hung?: boolean } = {}) => {
    const p = g.attributes.position;
    const n = p.count;
    const [who, fore, tint, glad] = [new Float32Array(n * 2), new Float32Array(n), new Float32Array(n * 4), new Float32Array(n * 3)];
    const normal = g.attributes.normal;
    const [c, k] = [Math.cos(HANG), Math.sin(HANG)];
    for (let i = 0; i < n; i++) {
      const arm = at(o.arm ?? 0, i);
      who[i * 2] = at(part, i);
      who[i * 2 + 1] = arm;
      fore[i] = at(o.fore ?? 0, i);
      tint.set(at(o.tint ?? [1, 1, 1, 0], i), i * 4);
      if (o.glad) glad.set(o.glad(i), i * 3);
      const [x, y] = [p.getX(i), p.getY(i)];
      if (arm && !o.hung) {
        const w = Math.abs(arm);
        const to = hung(x, y, w);
        p.setXY(i, to.x, to.y);
        const [nx, ny, s] = [normal.getX(i), normal.getY(i), Math.sign(x) || 1];
        normal.setXYZ(i, nx + w * (nx * c + s * ny * k - nx), ny + w * (ny * c - s * nx * k - ny), normal.getZ(i));
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', p);
    out.setAttribute('normal', normal);
    out.setAttribute('aPart', new THREE.BufferAttribute(who, 2));
    out.setAttribute('aFore', new THREE.BufferAttribute(fore, 1));
    out.setAttribute('aTint', new THREE.BufferAttribute(tint, 4));
    out.setAttribute('aGlad', new THREE.BufferAttribute(glad, 3));
    out.setIndex(g.index ?? [...Array(n).keys()]);
    parts.push(out);
  };

  // The body, with the weights of its arms.
  const pattern = keep(new FolkPattern('low'));
  const plain: HairLook = locks(1);
  const body = keep(
    pattern.cut({
      scale: 1, girth: 1, face: { skin: 1, brow: 0, iris: 0 }, hair: { ...plain, dark: 2 }, body: 3, sleeve: 3, collar: 3, trousers: 4, socks: 5, boots: 5, knit: false,
    }),
  );
  const tags = pattern.tags;
  const names = KEEPER_BONES.map((b) => b.name);
  const [si, sw] = [body.attributes.skinIndex, body.attributes.skinWeight];
  const sum = (i: number, which: RegExp) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (which.test(names[si.getComponent(i, k)])) w += sw.getComponent(i, k);
    return w;
  };
  const of: Record<string, number> = { body: PART.COAT, sleeve: PART.COAT, collar: PART.COAT, skin: PART.SKIN, scalp: PART.HAIR, leg: PART.LEGS, sock: PART.LEGS, boot: PART.SHOE };
  const bp = body.attributes.position;
  // The head is worn a little smaller than it is sculpted, and the skull under the hair goes with it.
  for (let i = 0; i < bp.count; i++) {
    const w = sum(i, /^head$/);
    if (w) bp.setXYZ(i, bp.getX(i) * (1 - w * (1 - HEAD)), bp.getY(i) + w * (HEAD - 1) * (bp.getY(i) - NAPE.y), bp.getZ(i) + w * (HEAD - 1) * (bp.getZ(i) - NAPE.z));
  }
  add(body, (i) => of[tags(i)], {
    arm: (i) => {
      const [l, r] = [sum(i, /^(arm|elbow|hand)L$/), sum(i, /^(arm|elbow|hand)R$/)];
      return l > r ? l : -r;
    },
    fore: (i) => Math.min(1, sum(i, /^(elbow|hand)/)),
    tint: (i) => (tags(i) === 'scalp' ? [0.42, 0, 0, 0] : [1, 1, 1, 0]),
  });

  const head = (g: THREE.BufferGeometry, local: boolean) => {
    if (local) g.translate(0, 1.575, 0.034);
    return g.translate(0, -NAPE.y, -NAPE.z).scale(HEAD, HEAD, HEAD).translate(0, NAPE.y, NAPE.z);
  };
  const { face, eyes, brows, lips, skinned } = makeFace(keep, 'low', { skin: WHITE, brow: 0x9a9a9a, iris: 0x4c3a24 });
  face.remove(eyes, brows, lips);
  const gather = (o: THREE.Object3D, part: number, seed = 0) => {
    o.updateMatrixWorld(true);
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      const smile = mesh.geometry.morphAttributes.position?.[0];
      const open = mesh.geometry.morphAttributes.position?.[1];
      const flat = keep(mesh.geometry.clone());
      flat.morphAttributes = {};
      const colour = flat.attributes.color;
      const tone = (mesh.material as THREE.MeshStandardMaterial).color;
      const was = (mesh.geometry.attributes.position as THREE.BufferAttribute).clone();
      const relative = mesh.geometry.morphTargetsRelative;
      flat.applyMatrix4(mesh.matrixWorld);
      // Ears are only half seen, and eyes are small: neither wants many corners.
      add(head(flat, true), part, {
        tint: (i) => (colour ? [colour.getX(i), colour.getY(i), colour.getZ(i), seed] : [tone.r, tone.g, tone.b, seed]),
        glad: (i) => [0, 1, 2].map((k) => {
          const less = (a?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => (a ? a.getComponent(i, k) - (relative ? 0 : was.getComponent(i, k)) : 0);
          return (less(smile) * 0.8 + less(open)) * HEAD * SIZE;
        }),
      });
    });
  };
  gather(face, PART.SKIN);
  gather(lips, PART.SKIN);
  gather(brows, PART.HAIR);
  gather(eyes, PART.EYE);
  const lids = keep(makeLids(WHITE));
  const lid = lids.attributes.color;
  // At rest, and not staring: a third of the way to a blink.
  const [open, shut] = [lids.attributes.position, lids.morphAttributes.position![0]];
  for (let i = 0; i < open.count; i++) for (let k = 0; k < 3; k++) open.setComponent(i, k, open.getComponent(i, k) * 0.7 + shut.getComponent(i, k) * 0.3);
  lids.morphAttributes = {};
  add(head(lids, true), PART.SKIN, { tint: (i) => [lid.getX(i), lid.getY(i), lid.getZ(i), 0] });
  void skinned;

  // Three heads of hair, of which each of them has the one: cropped, to the shoulder, and a beard to go with the first.
  const hair = (look: HairLook, part: number, from = 0): number => {
    const { mesh } = growHair('low', look);
    keep(mesh.material as THREE.Material);
    keep(mesh.customDepthMaterial!);
    const g = keep(mesh.geometry);
    const [lock, colour] = [g.attributes.aLock, g.attributes.color];
    const all = [...g.index!.array];
    const cut = keep(new THREE.BufferGeometry());
    cut.setAttribute('position', g.attributes.position);
    cut.setAttribute('normal', g.attributes.normal);
    cut.setIndex(all.slice(from));
    // Shade, across the lock, along it, and which lock it is.
    add(head(cut, false), part, { tint: (i) => [colour.getX(i), lock.getX(i), lock.getY(i), lock.getZ(i)] });
    return all.length;
  };
  const cropped = hair(locks(0.12), PART.SHORT);
  hair(locks(0.12, 0.45), PART.BEARD, cropped);
  hair(locks(1.15), PART.LONG);

  for (const s of [1, -1]) {
    // Fingers, a little closed, and each a little shorter or longer than the next.
    for (let f = 0; f < 4; f++) {
      const long = [0.92, 1, 0.96, 0.8][f];
      const z = 0.047 - f * 0.0175;
      const r = f === 3 ? 0.0078 : 0.0088;
      const y = (d: number) => 0.862 - d * long;
      const finger: Ring[] = [[y(0), r, r, 0.396 * s, z], [y(0.028), r, r * 0.95, 0.402 * s, z + 0.002], [y(0.052), r * 0.92, r * 0.9, 0.396 * s, z + 0.003], [y(0.074), r * 0.7, r * 0.7, 0.384 * s, z + 0.003]];
      add(loft(finger, 6), PART.SKIN, { arm: s, fore: 1 });
    }
    // A cuff, so that the sleeve ends in a clean line.
    add(loft([[0.948, 0.03, 0.03, 0.366 * s, 0.005], [0.944, 0.048, 0.049, 0.368 * s, 0.006], [0.918, 0.0495, 0.05, 0.378 * s, 0.009], [0.904, 0.047, 0.048, 0.383 * s, 0.011], [0.9, 0.034, 0.035, 0.385 * s, 0.011]], 12), PART.COAT, { arm: s, fore: 1 });
    // Trousers down over the boot, with a break in them where they land on it.
    const wide = (y: number, k: number): Ring => [y, 0.066 * k, 0.072 * k, 0.098 * s, -0.004 - 0.05 * (0.4 - y) * 0.5];
    add(loft([wide(0.44, 0.96), wide(0.36, 1.03), wide(0.28, 1.02), wide(0.21, 1.05), wide(0.16, 1.1), wide(0.12, 1.06), wide(0.085, 1.17), wide(0.055, 1.22)], 14), PART.LEGS);
  }
  // And a neckband.
  add(loft([[1.462, 0.05, 0.052, 0, 0.002], [1.464, 0.06, 0.068, 0, 0.001], [1.456, 0.069, 0.078, 0, -0.001], [1.438, 0.077, 0.083, 0, -0.004], [1.42, 0.08, 0.082, 0, -0.008], [1.405, 0.07, 0.07, 0, -0.01]], 20), PART.COAT);
  // The skirt of a coat or the hem of a jumper: the shader lets it down. It hangs in folds, more of them the further it falls.
  const skirt = loft([[1.12, 0.128, 0.09, 0, -0.005], [1.07, 0.158, 0.114, 0, -0.004], [1.02, 0.168, 0.122], [0.97, 0.173, 0.127], [0.92, 0.177, 0.132], [0.87, 0.181, 0.137], [0.82, 0.184, 0.141], [0.785, 0.185, 0.143]], 28);
  const kp = skirt.attributes.position;
  for (let i = 0; i < kp.count; i++) {
    const a = Math.atan2(kp.getX(i), kp.getZ(i));
    const down = Math.min(1, Math.max(0, (1.04 - kp.getY(i)) / 0.24));
    const k = 1 + down * (0.022 * Math.sin(a * 7 + 1) + 0.016 * Math.sin(a * 11 + 2.3));
    kp.setX(i, kp.getX(i) * k);
    kp.setZ(i, kp.getZ(i) * k);
  }
  skirt.computeVertexNormals();
  add(skirt, PART.COAT, { tint: [1, 1, 1, 1] });

  const g = mergeGeometries(parts)!;
  g.scale(SIZE, SIZE, SIZE);
  // These are cut to the throng's own size already.
  const loose: THREE.BufferGeometry[] = [];
  parts.length = 0;
  add(loft([[1.812, 0.03, 0.03, 0, -0.012], [1.8, 0.07, 0.078, 0, -0.012], [1.775, 0.095, 0.108, 0, -0.01], [1.74, 0.108, 0.124, 0, -0.008], [1.7, 0.113, 0.129, 0, -0.006], [1.672, 0.112, 0.127, 0, -0.004], [1.666, 0.104, 0.118, 0, -0.004]], 20), PART.CAP);
  add(new THREE.SphereGeometry(0.038, 9, 7).translate(0, 1.853, -0.012), PART.CAP);
  add(loft([[1.512, 0.076, 0.082, 0, 0.004], [1.503, 0.09, 0.096, 0, 0.006], [1.48, 0.1, 0.104, 0, 0.006], [1.46, 0.094, 0.098, 0, 0.004], [1.44, 0.108, 0.108, 0, 0.004], [1.418, 0.108, 0.104, 0, 0.002], [1.405, 0.09, 0.088, 0, 0]], 18), PART.SCARF);
  const tail = new THREE.BoxGeometry(0.075, 0.38, 0.016, 3, 8, 1);
  const tp = tail.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i);
    // Over the chest and away from it below, not a plank.
    tp.setXYZ(i, tp.getX(i) + 0.045 + 0.006 * Math.sin(y * 16), y + 1.24, tp.getZ(i) + 0.126 - 0.05 * Math.max(0, (y - 0.06) / 0.13) ** 2 + 0.004 * Math.sin(tp.getX(i) * 80 + y * 20));
  }
  tail.computeVertexNormals();
  add(tail, PART.SCARF);
  loose.push(g, ...parts);
  made = mergeGeometries(loose)!;
  made.computeBoundingSphere();
  for (const o of loose) o.dispose();
  for (const o of scrap) o.dispose();
  return made;
}
