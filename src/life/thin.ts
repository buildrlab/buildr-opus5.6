/**
 * Fewer triangles for what is further away. Every coarser cut of a shape uses the
 * corners of the finest one, so colours, bones and hair stay exactly where they were,
 * and all the cuts lie one after another in a single index: which one is drawn is only
 * a matter of where in the index to begin.
 *
 * A cut is chosen by how far its surface strays from the true one: never by more than
 * about a pixel on a full screen, so nobody can see it change.
 */
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

/** Where a cut lies in the index, and from how many metres away it will do. */
export interface Cut {
  start: number;
  count: number;
  from: number;
}

/** How far the surface may stray, in metres, for each coarser cut. */
const STRAY = [0.0045, 0.013, 0.036];
/** What one metre of straying needs in distance to be too small to see: a pixel at 1080 lines and an ordinary lens. */
const UNSEEN = 1500;
/** The lens these distances are for; a longer one brings everything nearer. */
const LENS = 2.1;
/** Hair is built as strips three corners across. */
const WIDE = 3;
/** Rows of quads in a lock of an animal's coat. */
const ROWS = 4;

/** Locks of hair: the first corner of each, and how many rows of quads it has. */
export interface Strips {
  first: number[];
  rows: number;
  /** Which of them only the finest cut has: more hair than anybody could tell from a few metres. */
  near?: (n: number) => boolean;
}
export const evenly = (corners: number, rows = ROWS): Strips => {
  const each = (rows + 1) * WIDE;
  return {
    rows,
    first: Array.from({ length: Math.floor(corners / each) }, (_, i) => i * each),
  };
};

/** Metres from the camera, as they count for a cut: less through a long lens. */
export function reach(camera: THREE.Camera, distance: number): number {
  return (distance * LENS) / Math.max(LENS, camera.projectionMatrix.elements[5]);
}

export function pick(cuts: readonly Cut[], distance: number): Cut {
  let c = cuts[0];
  for (const k of cuts) if (distance >= k.from) c = k;
  return c;
}

/** The few triangles that stand in for all those of the `n`th lock. */
function strand(base: number, n: number, rows: number, level: number, out: number[]): void {
  // Far off, every other lock does.
  if (level > 2 && n % 2) return;
  if (level === 1) {
    const step = rows > ROWS ? rows / 3 : 2;
    for (let r = 0; r < rows; r += step)
      for (let e = 0; e < WIDE - 1; e++) {
        const o = base + r * WIDE + e;
        out.push(o, o + step * WIDE, o + 1, o + 1, o + step * WIDE, o + step * WIDE + 1);
      }
    return;
  }
  // A kite: the root, both edges halfway, and the tip.
  const mid = base + (rows / 2) * WIDE;
  const tip = base + rows * WIDE + 1;
  out.push(base + 1, mid, mid + 2, mid + 2, mid, tip);
}

/**
 * Cuts `geo` and puts all the cuts in its index. Returns null where that cannot be done, and then
 * nothing has changed. `strips` says which of it is hair.
 */
export async function thin(geo: THREE.BufferGeometry, strips: Strips = { first: [], rows: ROWS }, stray = STRAY): Promise<Cut[] | null> {
  try {
    await MeshoptSimplifier.ready;
  } catch {
    return null;
  }
  if (!MeshoptSimplifier.supported || !geo.index) return null;
  const at = geo.attributes.position;
  const { normal, color } = geo.attributes;
  const whole = geo.index.array;
  const hair = new Uint8Array(at.count);
  for (const s of strips.first) hair.fill(1, s, s + (strips.rows + 1) * WIDE);
  const skin: number[] = [];
  for (let i = 0; i < whole.length; i += 3) if (!hair[whole[i]]) skin.push(whole[i], whole[i + 1], whole[i + 2]);
  const spot = new Float32Array(at.count * 3);
  const look = new Float32Array(at.count * 6);
  for (let i = 0; i < at.count; i++) {
    spot.set([at.getX(i), at.getY(i), at.getZ(i)], i * 3);
    look.set([normal.getX(i), normal.getY(i), normal.getZ(i)], i * 6);
    if (color) look.set([color.getX(i), color.getY(i), color.getZ(i)], i * 6 + 3);
  }
  const cuts: Cut[] = [{ start: 0, count: whole.length, from: 0 }];
  const parts: ArrayLike<number>[] = [whole];
  let end = whole.length;
  let last = new Uint32Array(skin);
  stray.forEach((far, k) => {
    if (last.length)
      last = MeshoptSimplifier.simplifyWithAttributes(last, spot, 3, look, 6, [0.03, 0.03, 0.03, 0.08, 0.08, 0.08], null, 0, far, [
        'ErrorAbsolute',
      ])[0];
    const locks: number[] = [];
    let n = 0;
    strips.first.forEach((s, i) => strips.near?.(i) || strand(s, n++, strips.rows, k + 1, locks));
    parts.push(last, locks);
    cuts.push({
      start: end,
      count: last.length + locks.length,
      from: far * UNSEEN,
    });
    end += last.length + locks.length;
  });
  const all = at.count > 65535 ? new Uint32Array(end) : new Uint16Array(end);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  geo.setIndex(new THREE.BufferAttribute(all, 1));
  geo.setDrawRange(0, cuts[0].count);
  return cuts;
}

/** The locks in an animal's body: hair is whatever has some length along it. */
export function strips(geo: THREE.BufferGeometry): Strips {
  const h = geo.attributes.aHair;
  const first: number[] = [];
  for (let i = 0; h && i < h.count; i++)
    if (h.getX(i) > 0) {
      first.push(i);
      i += (ROWS + 1) * WIDE - 1;
    }
  return { first, rows: ROWS };
}

const here = new THREE.Vector3();
const eye = new THREE.Vector3();

/** What the cuts of one mesh depend on. */
export interface Thinning {
  /** Where to measure the distance from; the mesh itself if nothing is given. */
  at?: THREE.Object3D;
  /** How far the surface may stray in each cut. */
  stray?: number[];
  /** What of it is hair. */
  locks?: Strips;
  /** How much each mesh is scaled up from what was cut. */
  scale?: number;
  /** Always the finest cut to look at, for whoever the camera follows; only the shadow is plain. */
  full?: boolean;
  /** Another mesh of the same shape that only casts its shadow. */
  caster?: THREE.Mesh;
}

/** The cut that casts the shadow is the first to stray this far: less than a point of the shadow's own picture, so nothing shades itself. */
const SHADE = 0.004;
/** On the lightest setting that picture is coarser than the pieces it leaves out, and a phone feels every triangle twice. */
export const plainer = { on: false };

/** Shapes that several meshes share are cut once. */
const cut = new WeakMap<THREE.BufferGeometry, Promise<Cut[] | null>>();

/**
 * One body with a skeleton, or one part of it: cut to suit its distance each time it is drawn, with a
 * plain cut for its shadow. The first few frames may come before the cuts are ready.
 */
export function thinned(mesh: THREE.Mesh, { at = mesh, stray = STRAY, locks, scale = 1, full = false, caster }: Thinning = {}): void {
  const geo = mesh.geometry;
  let ready = cut.get(geo);
  if (!ready) cut.set(geo, (ready = thin(geo, locks, stray)));
  void ready.then((cuts) => {
    if (!cuts) return;
    const k = stray.findIndex((s) => s >= (plainer.on ? SHADE * 3 : SHADE)) + 1;
    const plain = cuts[k || cuts.length - 1];
    const show = (c: Cut) => geo.setDrawRange(c.start, c.count);
    mesh.onBeforeRender = (_r, _s, camera) => {
      if (full) return show(cuts[0]);
      const far = here.setFromMatrixPosition(at.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld));
      show(pick(cuts, reach(camera, far) / scale));
    };
    if (caster) {
      caster.geometry.setIndex(geo.index);
      caster.geometry.setDrawRange(plain.start, plain.count);
    } else mesh.onBeforeShadow = () => show(plain);
  });
}
