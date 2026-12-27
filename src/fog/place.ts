/** Where it happens: a rock at the edge of a real cliff, and somewhere along the cliff from it to set out from. */
import type * as THREE from 'three';
import type { Life, World } from '../core/types';

export interface Spot {
  x: number;
  z: number;
}
export interface Edge extends Spot {
  /** The way out over it. */
  out: number;
}

/** Metres along `a` from (x, z) to where the ground goes from under her, or Infinity if it does not within `reach`. */
export function lip(heightAt: (x: number, z: number) => number, x: number, z: number, a: number, reach: number): number {
  const s = Math.sin(a);
  const c = Math.cos(a);
  let last = heightAt(x, z);
  for (let d = 0.4; d <= reach; d += 0.4) {
    const h = heightAt(x + s * d, z + c * d);
    // Steeper than anybody could walk down, and still going a good bit further on: a bank or a ditch is only a bank or a ditch.
    if (last - h > 0.7 && last - heightAt(x + s * (d + 2.6), z + c * (d + 2.6)) > 4) return d - 0.4;
    last = h;
  }
  return Infinity;
}

const AROUND = 16;
const turn = (i: number) => (i / AROUND) * Math.PI * 2;

/** The nearest edge all round, and which way it is. */
export function nearest(heightAt: (x: number, z: number) => number, x: number, z: number, reach: number): { far: number; way: number } {
  let far = Infinity;
  let way = 0;
  for (let i = 0; i < AROUND; i++) {
    const d = lip(heightAt, x, z, turn(i), Math.min(reach, far));
    if (d < far) [far, way] = [d, turn(i)];
  }
  return { far, way };
}

/** Can she walk straight at the sound of him? She will, and there must be nothing under her feet on the way but the hill. */
export function straight(
  h: (x: number, z: number) => number,
  clear: (x: number, z: number, r: number) => boolean,
  x: number,
  z: number,
  to: Edge,
  sea: number,
): boolean {
  const a = Math.atan2(to.x - x, to.z - z);
  const long = Math.hypot(to.x - x, to.z - z) - 7;
  let last = h(x, z);
  for (let d = 2; d < long; d += 2) {
    const [px, pz] = [x + Math.sin(a) * d, z + Math.cos(a) * d];
    const y = h(px, pz);
    if (y < sea + 4 || Math.abs(y - last) > 1.7 || lip(h, px, pz, a, 3) < 3 || nearest(h, px, pz, 2.5).far < 2.5 || !clear(px, pz, 0.6))
      return false;
    last = y;
  }
  return true;
}

type Way = ReturnType<NonNullable<Life['way']>>;
export interface Place {
  /** Where he sits, looking out. */
  him: Edge;
  /** Where she sets out from. */
  from: Spot;
  /** The way between, and how long it is. */
  way: Way;
  long: number;
}

/** How long a way she has to go, in metres. */
const LONG = { least: 105, best: 135, most: 175, from: [100, 118, 136], turns: 28, tries: 24 };
/** Where the land is too broken for that anywhere, a shorter walk is better than none. */
const SHORT = { least: 58, best: 90, most: 130, from: [88, 76, 64], turns: 40, tries: 60 };

export function findPlace(world: World, life: Life, pen: THREE.Vector3, sea: number, clear: (x: number, z: number, r: number) => boolean): Place | null {
  return search(world, life, pen, sea, clear, LONG) ?? search(world, life, pen, sea, clear, SHORT);
}

function search(
  world: World,
  life: Life,
  pen: THREE.Vector3,
  sea: number,
  clear: (x: number, z: number, r: number) => boolean,
  walk: typeof LONG,
): Place | null {
  const h = (x: number, z: number) => world.heightAt(x, z);
  const leap = world.sites.launch.position;
  const edges: (Edge & { worth: number })[] = [];
  const STEP = 7;
  for (let i = -90; i <= 90; i++)
    for (let j = -90; j <= 90; j++) {
      const x = i * STEP;
      const z = j * STEP;
      const y = h(x, z);
      if (y < sea + 14 || Math.hypot(x - leap.x, z - leap.z) < 14) continue;
      if (Math.max(Math.abs(h(x + 2, z) - y), Math.abs(h(x - 2, z) - y), Math.abs(h(x, z + 2) - y), Math.abs(h(x, z - 2) - y)) > 1.2)
        continue;
      // Cheaply first: does it fall away at all?
      let most = 0;
      let out = 0;
      for (let k = 0; k < AROUND; k++) {
        const fall = y - h(x + Math.sin(turn(k)) * 10, z + Math.cos(turn(k)) * 10);
        if (fall > most) [most, out] = [fall, turn(k)];
      }
      if (most < 10) continue;
      const near = lip(h, x, z, out, 9);
      if (near === Infinity) continue;
      const over = h(x + Math.sin(out) * 45, z + Math.cos(out) * 45) < sea ? 0 : 160;
      edges.push({
        x: x + Math.sin(out) * (near - 1.1),
        z: z + Math.cos(out) * (near - 1.1),
        out,
        worth: Math.hypot(x - pen.x, z - pen.z) + over - Math.min(most, 24) * 2,
      });
    }
  edges.sort((a, b) => a.worth - b.worth);
  let tries = 0;
  for (const e of edges) {
    if (tries > walk.tries) break;
    // Room behind him for two more people, on much the same level.
    const y = h(e.x, e.z);
    const [s, c] = [Math.sin(e.out), Math.cos(e.out)];
    let level = clear(e.x, e.z, 1.2);
    for (const [back, side] of [
      [0.7, 0],
      [2.4, 0],
      [2.4, 1.6],
      [2.4, -1.6],
      [4.5, 0],
    ] as const) {
      const x = e.x - s * back + c * side;
      const z = e.z - c * back - s * side;
      if (Math.abs(h(x, z) - y) > 0.25 + back * 0.22 || !clear(x, z, 0.5)) level = false;
    }
    if (!level) continue;
    tries++;
    const goal = pen.clone().set(e.x - s * 3, 0, e.z - c * 3);
    const way = life.way?.(goal);
    if (!way) continue;
    for (let n = 0; n < 6 && !way.finished; n++) way.grow(1000);
    let best: Spot | null = null;
    let most = -Infinity;
    let long = 0;
    for (let i = 0; i < walk.turns; i++)
      for (const r of walk.from) {
        const a = (i / walk.turns) * Math.PI * 2;
        const x = e.x + Math.sin(a) * r;
        const z = e.z + Math.cos(a) * r;
        if (h(x, z) < sea + 5) continue;
        if (!straight(h, clear, x, z, e, sea)) continue;
        const l = way.from(x, z);
        if (l === Infinity || !clear(x, z, 1.5) || nearest(h, x, z, 6).far < 6) continue;
        const path = way.path(x, z);
        let metres = 0;
        let brink = 0;
        for (let k = 1; k < path.length; k++) metres += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
        for (let d = 14; d < r - 8; d += 9) if (nearest(h, x + ((e.x - x) * d) / r, z + ((e.z - z) * d) / r, 13).far < 13) brink++;
        if (metres < walk.least || metres > walk.most) continue;
        // The nearer it keeps to the cliff the better, and no great way round.
        const worth = Math.min(8, brink) * 3 - Math.abs(metres - walk.best) * 0.15 - (metres / r - 1) * 26;
        if (worth > most) [most, best, long] = [worth, { x, z }, metres];
      }
    if (best) return { him: { x: e.x, z: e.z, out: e.out }, from: best, way, long };
  }
  return null;
}
