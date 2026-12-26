/**
 * The island as pure data: heights, biomes, footpaths and sites, all from a seed.
 * No three.js in here, so other areas and tests can use it in plain Node.
 *
 * 1 unit = 1 metre, +Y up, sea level y = 0. North is -Z, east is +X.
 */
import { bedAt, CAVE, fromCave, hollow, toCave, type CavePlan } from './cavern';
import { Noise, clamp, lerp, smooth, type Rand } from './noise';

export type RngFactory = (name: string) => Rand;
export interface P3 { x: number; y: number; z: number }
export interface PSpot { position: P3; yaw: number }
export type PLightId = 'strand' | 'moor' | 'cliff' | 'tide' | 'summit';
export interface PLight extends PSpot {
  id: PLightId; base: P3; lamp: P3; gallery: PSpot; radius: number;
  /** Tower height, ground to gallery floor */
  tower: number;
  /** Turn of the keeper's cottage from straight behind the door, chosen so no trail runs through it */
  annex: number;
}
/** Middle of the pub's one room: far off the chart and above the tide, with level floor for 12 m round it (see snug.ts) */
export const SNUG_FLOOR = { x: 900, y: 60, z: 900 };
export type RuinKind =
  // the ten places with a page, in order
  | 'slip' | 'lightyard' | 'sheepfold' | 'chapel' | 'bench' | 'hermitage' | 'stern' | 'village' | 'doorframe' | 'cairn'
  // scenery
  | 'boathouse' | 'stones' | 'towerhouse' | 'graveyard' | 'well'
  // people still live here
  | 'pub' | 'croft' | 'ringfort' | 'pier'
  // something to stop at where the walk was bare
  | 'dolmen' | 'bog' | 'tractor' | 'causeway' | 'tomb' | 'lough';
/** A dressed place. The first ten each hold a logbook page. */
export interface Ruin { kind: RuinKind; position: P3; yaw: number; radius: number }
export interface PBrazier extends PSpot { bowl: P3; /** Way the shelter wall's back faces */ back: number; plain: boolean }
export interface PPath { from: string; to: string; points: P3[] }
export interface PSites {
  landing: PSpot; lighthouses: PLight[]; braziers: PBrazier[]; pages: PSpot[]; shards: PSpot[];
  chimes: (PSpot & { top: P3 })[]; launch: PSpot; paths: PPath[];
  /** Gaelic pitch: middle, yaw along its length toward the main goal, line to line sizes. gate: where the trail comes in */
  pitch?: PSpot & { length: number; width: number; gate: { x: number; z: number } };
  /** Sheepdog field: the handler's post, yaw up the field. Clear from 6 m behind to 74 m ahead and 25 m each side */
  field?: PSpot;
  /** Handball alley: the middle of its floor, yaw toward the front wall */
  alley?: PSpot;
  /** Basalt columns stepping into the sea: where the trail comes in, yaw out to sea, and the outermost dry one */
  causeway?: PSpot & { tip: P3; crag: P3 };
  /** Passage tomb: before its door, yaw into the hill, which is straight away from the sunrise; the middle of its chamber */
  tomb?: PSpot & { chamber: P3 };
  /** Mountain lough: its middle, how far the open water reaches every way, the water's height, where the trail comes down to it (yaw over the water), and the foot of its waterfall */
  lough?: { centre: P3; radius: number; level: number; shore: PSpot; fall: P3 };
  /** Sea cave: middle of its mouth at the waterline (yaw the way in), the middle of its chamber, where she steps out (yaw to the carving), and how far the open water of the chamber reaches */
  cave?: { mouth: PSpot; middle: P3; beach: PSpot; radius: number; level: number };
  /** The clear yard before the pub's half-door, facing away from it */
  cottage?: PSpot;
}
export interface Column { x: number; z: number; y: number; /** lattice place, for finding its neighbours */ i: number; j: number }
/** x, y, z: middle of the doorway at the ground. (s, c): the way in. */
export interface TombPlan { x: number; y: number; z: number; s: number; c: number }
/** Dark water in a hollow under a crag. See lough.ts, which draws it. */
export interface LoughPlan {
  x: number; z: number; level: number;
  /** Middling distance to the shore, which wanders a little */
  r: number;
  /** Way to the crag, to the beach and to where the stream leaves, as angles from +x toward +z */
  up: number; beach: number; out: number;
  /** The beck from its spring down to the lip and the foot of the fall, and the stream from the lough down the hill */
  fall: P3[]; stream: P3[];
  /** The flat stone: middle of its top, and its turn */
  seat: P3 & { yaw: number };
}
/** Across the flats of one basalt column */
export const COLUMN = 1.04;
/** The tomb, in metres in from the door and to either side: see tomb.ts */
export const TOMB = { half: 0.76, chamber: 11, middle: 13, back: 15.6, wide: 2.35, rise: 0.9, mound: 13.2, radius: 14.4 };
export type Biome = 'sea' | 'beach' | 'meadow' | 'moor' | 'rock' | 'cliff' | 'summit' | 'seabed';

export const SIZE = 1536;
/** Vertices per side of the full height grid */
export const N = 1025;
export const CELL = SIZE / (N - 1);
export const HALF = SIZE / 2;
/** Vertices per side of the half-resolution working grid and of the ground masks */
export const M = 513;
const MC = SIZE / (M - 1);
const LAMP_ABOVE_GALLERY = 1.9;

export interface Island {
  /** Row-major, z then x: heights[j * N + i] */
  heights: Float32Array;
  /** RGBA on the M grid: path, heather, sand, cavity (128 = flat) */
  splat: Uint8Array;
  heightAt(x: number, z: number): number;
  /** On the pier's paving */
  pierAt(x: number, z: number): boolean;
  normalAt(x: number, z: number, out?: P3): P3;
  /** 0 flat .. 1 vertical */
  slopeAt(x: number, z: number): number;
  biomeAt(x: number, z: number): Biome;
  /** 0..1 how much a worn path covers this point */
  pathAt(x: number, z: number): number;
  heathAt(x: number, z: number): number;
  sandAt(x: number, z: number): number;
  /** metres outside the lines of the Gaelic pitch, negative on it */
  pitchAt(x: number, z: number): number;
  /** On the open strand either side of the landing, kept free of anything solid for the pony race */
  strandAt(x: number, z: number): boolean;
  /** Tops of the basalt columns: x, z, height of each */
  columns: Column[];
  /** The passage tomb's ground plan, if this island had room for it */
  tomb?: TombPlan;
  /** The mountain lough, if this island had room for it */
  lough?: LoughPlan;
  /** Metres from the lough's edge, negative over its water */
  loughAt(x: number, z: number): number;
  /** The sea cave. The land over it is untouched, but for the hole in its roof */
  cave?: CavePlan;
  /** While `on`, she is down at the water beside the cave and heightAt gives its floor; else the cliff top over it */
  below: { on: boolean };
  /** Floors laid over the ground since: whatever one of them answers is stood on in place of the ground */
  floors: ((x: number, z: number, ground: number) => number | undefined)[];
  /** Metres from the cave's walls, negative within */
  caveAt(x: number, z: number): number;
  /** Metres outside the sheepdog field, negative within */
  fieldAt(x: number, z: number): number;
  sites: PSites;
  ruins: Ruin[];
  stack: { x: number; z: number; r: number };
  islet: { x: number; z: number };
}

export function createIsland(rng: RngFactory): Island {
  const r = rng('island');
  const rr = (a: number, b: number) => a + (b - a) * r();
  const nA = new Noise(r), nB = new Noise(r), nC = new Noise(r);
  const TAU = Math.PI * 2, RAD = Math.PI / 180;

  // ---- the plan ------------------------------------------------------------
  // Bearings are measured from east (+X) toward south (+Z). South beach, western
  // sunset cliffs, eastern tidal islet, summit in the middle.
  const landA = (90 + rr(-13, 13)) * RAD;
  const launchA = (200 + rr(-14, 16)) * RAD;
  const tideA = (4 + rr(-16, 14)) * RAD;
  const near = (a: number, b: number, w: number) => {
    let d = Math.abs(a - b) % TAU;
    if (d > Math.PI) d = TAU - d;
    return 1 - smooth(w * 0.4, w, d);
  };
  const coastR = (a: number) => {
    const c = Math.cos(a), s = Math.sin(a);
    let R = 452 + 98 * nA.at(c * 1.15 + 5, s * 1.15 + 5) + 56 * nA.at(c * 2.9 + 40, s * 2.9) + 22 * nA.at(c * 6.5, s * 6.5 + 70);
    R = lerp(R, clamp(R, 420, 470), near(a, tideA, 0.6));
    R = lerp(R, clamp(R + 25, 440, 495), near(a, launchA, 0.35));
    // the landing is a bay
    return lerp(R, clamp(R, 420, 480) - 26, near(a, landA, 0.42));
  };
  const cliffAt = (c: number, s: number) => {
    const a = Math.atan2(s, c);
    const v = smooth(-0.22, 0.4, c * -0.78 + s * -0.62 + 0.42 * nB.at(c * 1.9 + 9, s * 1.9 - 4));
    return Math.max(v * (1 - near(a, landA, 0.75)) * (1 - near(a, tideA, 0.5)), near(a, launchA, 0.55));
  };
  const cliffHAt = (c: number, s: number) => 42 + 24 * nB.at(c * 2.3 - 20, s * 2.3 + 12);

  const peak = { x: rr(-45, 35), z: rr(-75, 5) };
  const moorA = (150 + rr(-10, 12)) * RAD, moorR = rr(225, 265);
  const moor = { x: Math.cos(moorA) * moorR, z: Math.sin(moorA) * moorR };
  const pk2A = (300 + rr(-22, 22)) * RAD;
  const pk2 = { x: Math.cos(pk2A) * 235, z: Math.sin(pk2A) * 235, h: rr(40, 64) };

  // The coast is warped, so walk out from the middle to find the true shore.
  const warpX = (x: number, z: number) => x + 40 * nA.fbm(x * 0.0052 + 3, z * 0.0052, 3) + 11 * nB.at(x * 0.024, z * 0.024);
  const warpZ = (x: number, z: number) => z + 40 * nA.fbm(x * 0.0052 - 50, z * 0.0052 + 8, 3) + 11 * nB.at(x * 0.024 + 50, z * 0.024);
  const inland = (x: number, z: number) => {
    const wx = warpX(x, z), wz = warpZ(x, z);
    return coastR(Math.atan2(wz, wx)) - hyp(wx, wz);
  };
  const planShore = (a: number) => {
    let R = 640;
    while (R > 200 && inland(Math.cos(a) * R, Math.sin(a) * R) < 0) R -= 3;
    return R;
  };
  const landR = planShore(landA), launchR = planShore(launchA), tideR = planShore(tideA);
  // strand: a knoll 175 m from the landing, up the beach and to the west
  const phi = rr(48, 60) * RAD, strandD = rr(170, 185);
  const li = { x: -Math.cos(landA), z: -Math.sin(landA) }; // inland from the landing
  const lx = Math.cos(landA) * (landR - 9), lz = Math.sin(landA) * (landR - 9);
  const lt = { x: -Math.sin(landA), z: Math.cos(landA) }; // along the shore, toward the west
  const strand = {
    x: lx + strandD * (li.x * Math.cos(phi) + lt.x * Math.sin(phi)),
    z: lz + strandD * (li.z * Math.cos(phi) + lt.z * Math.sin(phi)), h: rr(17, 21),
  };
  // the launch headland and the cliff light's stack, straight out to sea
  const headH = rr(48, 56), stackTop = headH - rr(17, 20);
  const lc = Math.cos(launchA), ls = Math.sin(launchA);
  const head = { x: lc * (launchR - 26), z: ls * (launchR - 26) };
  const edgeR = launchR - 2;
  const stackR = 17.5, stackAt = edgeR + 62 + stackR;
  const stack = { x: lc * stackAt, z: ls * stackAt, r: stackR };
  // the tidal islet
  const isleR = tideR + rr(128, 150);
  const isle = { x: Math.cos(tideA) * isleR, z: Math.sin(tideA) * isleR };
  const isleTop = rr(10, 13);

  // ---- broad shape at half resolution --------------------------------------
  const H = new Float32Array(M * M);
  // (long loops are cut into rows, each a function of its own, because a browser won't speed up one this size)
  const shapeRow = (j: number) => {
    const z = -HALF + j * MC;
    for (let i = 0; i < M; i++) {
      const x = -HALF + i * MC;
      const wx = warpX(x, z), wz = warpZ(x, z);
      const rad = hyp(wx, wz) + 1e-6;
      const c = wx / rad, s = wz / rad;
      const d = coastR(Math.atan2(wz, wx)) - rad;
      const cl = cliffAt(c, s);
      let h: number;
      if (d < 0) {
        const beach = d * 0.05;
        const steep = -15 * smooth(0, -16, d) + d * 0.11;
        h = lerp(beach, steep, cl);
        if (d > -95 && cl > 0.15) {
          const k = nC.at(x * 0.034, z * 0.034) + 0.4 * nC.at(x * 0.09, z * 0.09);
          h = Math.max(h, lerp(-20, 7 * cl, smooth(0.5, 0.95, k)));
        }
        h = Math.max(h, -42);
      } else {
        const beach = d * 0.05 + 5 * smooth(26, 80, d);
        const cH = cliffHAt(c, s);
        const stepD = 8 + 9 * nC.at(x * 0.02, z * 0.02 + 90);
        const cliff = cH * (0.62 * smooth(0, 13, d) + 0.38 * smooth(stepD, stepD + 26, d));
        h = lerp(beach, cliff, cl);
        const inl = smooth(25, 250, d);
        h += inl * (15 + 25 * nC.fbm(x * 0.0062, z * 0.0062, 4));
        // the moor: broad, rolling and open
        const dm = hyp(x - moor.x, z - moor.z);
        h = lerp(h, 31 + 13 * nC.fbm(x * 0.011 + 9, z * 0.011, 3) + 7 * Math.exp(-((dm / 45) ** 2)), 0.85 * (1 - smooth(75, 190, dm)) * smooth(20, 110, d));
        const d1 = hyp(x - peak.x, z - peak.z) / 158, d2 = hyp(x - pk2.x, z - pk2.z) / 105;
        const rid = nB.ridged(x * 0.0058 + 7, z * 0.0058, 4);
        if (d1 < 2.6) h += inl * 122 * Math.exp(-Math.pow(d1, 1.55) * 1.5) * lerp(1, 0.4 + 0.85 * rid, smooth(0.05, 0.5, d1));
        if (d2 < 2.4) h += inl * pk2.h * Math.exp(-d2 * d2 * 1.45) * (0.45 + 0.75 * rid);
      }
      const ks = hyp(x - strand.x, z - strand.z);
      if (ks < 90) h = lerp(h, strand.h, Math.exp(-Math.pow(ks / 40, 3)));
      const di = hyp(x - isle.x, z - isle.z) + 11 * nC.at(x * 0.03 + 8, z * 0.03) + 5 * nC.at(x * 0.1, z * 0.1);
      if (di < 90) h = Math.max(h, (isleTop + 3) * smooth(50, 24, di) + 1 - 22 * smooth(42, 90, di));
      const hd = hyp(x - head.x, z - head.z);
      if (hd < 95 && d > 0) h = lerp(h, headH, (1 - smooth(20, 95, hd)) * smooth(0, 9, d));
      H[j * M + i] = h;
    }
  };
  for (let j = 0; j < M; j++) shapeRow(j);
  // bring the summit to about 150 m whatever the noise did
  let top = 0;
  for (let q = 0; q < H.length; q++) top = Math.max(top, H[q]);
  const target = rr(146, 160);
  for (let q = 0; q < H.length; q++) if (H[q] > 45) H[q] = 45 + (H[q] - 45) * ((target - 45) / (top - 45));

  erode(H, M, rng('erosion'), 60000);
  thermal(H, M, MC, 3);

  // ---- up to full resolution, with fine relief --------------------------------
  const heights = new Float32Array(N * N);
  upsample(H, M, heights, N);
  const stacks: { x: number; z: number; r: number; h: number }[] = [];
  const nStacks = 6 + Math.floor(r() * 5);
  for (let k = 0, tries = 0; k < nStacks && tries < 200; tries++) {
    const a = rr(150, 292) * RAD;
    const c = Math.cos(a), s = Math.sin(a);
    if (cliffAt(c, s) < 0.55) continue;
    let R = 700;
    while (R > 100 && sampleGrid(H, M, MC, c * R, s * R) < 1) R -= 4;
    const off = 28 + r() * 85;
    const st = { x: c * (R + off), z: s * (R + off), r: 5 + r() * 9, h: 14 + r() * 30 };
    if (Math.max(Math.abs(st.x), Math.abs(st.z)) > HALF - 40) continue;
    // keep the glide to the cliff light clear, and the sunset behind it
    if (hyp(st.x - stack.x, st.z - stack.z) < 85 || hyp(st.x - head.x, st.z - head.z) < 85) continue;
    if (stacks.some((o) => hyp(o.x - st.x, o.z - st.z) < 34)) continue;
    stacks.push(st);
    k++;
  }
  for (let j = 0; j < N; j++) {
    const z = -HALF + j * CELL;
    for (let i = 0; i < N; i++) {
      const o = j * N + i;
      let h = heights[o];
      if (h < -30) continue;
      const x = -HALF + i * CELL;
      const gx = heights[j * N + Math.min(N - 1, i + 1)] - heights[j * N + Math.max(0, i - 1)];
      const gz = heights[Math.min(N - 1, j + 1) * N + i] - heights[Math.max(0, j - 1) * N + i];
      const sl = hyp(gx, gz) / (2 * CELL);
      const rocky = smooth(0.55, 1.15, sl);
      const f1 = nA.at(x * 0.11, z * 0.11), f2 = nB.at(x * 0.27, z * 0.27);
      const calm = smooth(0.5, 6, h) * 0.75 + 0.25; // beaches stay smooth
      h += (0.28 * calm + 1.5 * rocky) * f1 + (0.1 * calm + 0.75 * rocky) * f2;
      if (rocky > 0 && h > 0) {
        // bedding planes: tilted strata cut ledges into the steep faces
        const bed = h + x * 0.07 - z * 0.05 + 1.4 * f1;
        const st = 4.6, q = bed / st - Math.floor(bed / st);
        h += rocky * (smooth(0.25, 0.85, q) - q) * st * 0.85;
      }
      heights[o] = h;
    }
  }
  const column = (st: { x: number; z: number; r: number; h: number }, rough: number, foot = 0) =>
    stampDisc(heights, st.x, st.z, st.r + 28, (x, z, h, d) => {
      const e = d + rough * (2.6 * nC.at(x * 0.13, z * 0.13) + 1.2 * nC.at(x * 0.4, z * 0.4));
      const tp = st.h + rough * 2.2 * nB.at(x * 0.12, z * 0.12);
      const wall = 1 - smooth(st.r - 1, st.r + 7.5, e);
      const skirt = (1 - smooth(st.r + 3, st.r + 24, e)) * 14 - 13 - foot;
      return Math.max(h, wall > 0.001 ? lerp(-12, tp, wall) : -99, skirt);
    });
  stacks.forEach((st) => column(st, 1));
  // clear water under the glide, then the light's own stack
  for (let t = 14; t < 62; t += 6) {
    stampDisc(heights, lc * (edgeR + t), ls * (edgeR + t), 30, (_x, _z, h, d) =>
      (hyp(_x, _z) < edgeR + 7 ? h : Math.min(h, lerp(-12, h, smooth(18, 30, d)))));
  }
  column({ x: stack.x, z: stack.z, r: stackR, h: stackTop }, 0.55, 9);
  // a crisp lip on the launch headland
  stampDisc(heights, head.x, head.z, 46, (x, z, h, d) => {
    const out = x * lc + z * ls + 1.6 * nC.at(x * 0.16, z * 0.16);
    const side = Math.abs(-x * ls + z * lc);
    if (out < edgeR) return side < 26 ? lerp(headH + 0.35 * nA.at(x * 0.1, z * 0.1), h, Math.max(smooth(12, 26, side), smooth(24, 46, d))) : h;
    return Math.min(h, lerp(headH, -12, smooth(edgeR, edgeR + 7, out)));
  });

  let lough: LoughPlan | undefined, loughAt = (_x: number, _z: number) => 1e3;
  const heightAt = (x: number, z: number) => sampleTri(heights, N, CELL, x, z);
  let cave: CavePlan | undefined;
  const below = { on: false }, floors: Island['floors'] = [];
  const caveAt = (x: number, z: number) => {
    if (!cave) return 1e3;
    const { u, w } = toCave(cave, x, z);
    return u < -8 || u > CAVE.end + 4 || Math.abs(w) > 17 ? 1e3 : Math.max(hollow(u, w, 0.8, cave.hand), -8 - u);
  };
  let deck: { x: number; z: number; ox: number; oz: number } | null = null;
  const pierAt = (x: number, z: number) => {
    if (!deck) return false;
    const dx = x - deck.x, dz = z - deck.z, u = dx * deck.ox + dz * deck.oz;
    return u > -0.6 && u < 30.85 && Math.abs(dx * deck.oz - dz * deck.ox) < 3.42;
  };
  /** Ground to stand on: the terrain, or the pier's paving over it */
  const floorAt = (x: number, z: number) => {
    if (x > 880 && hyp(x - SNUG_FLOOR.x, z - SNUG_FLOOR.z) < 12) return SNUG_FLOOR.y;
    const y = heightAt(x, z);
    for (const f of floors) { const q = f(x, z, y); if (q !== undefined) return q; }
    if (below.on && caveAt(x, z) < 0.9) { const q = toCave(cave!, x, z); return Math.min(y, bedAt(q.u, q.w)); }
    if (loughAt(x, z) < 0) return Math.max(y, lough!.level - KNEE); // its real depth is not for wading
    if (!pierAt(x, z)) return y;
    // eased over the first pace, so there is no lip to trip on
    const u = (x - deck!.x) * deck!.ox + (z - deck!.z) * deck!.oz;
    return Math.max(y, DECK - Math.max(0, 0.9 - u) * 0.3);
  };
  const p3 = (x: number, z: number): P3 => ({ x, y: heightAt(x, z), z });
  const shoreAt = (a: number, level: number, start = 620) => {
    const c = Math.cos(a), s = Math.sin(a);
    let R = start;
    while (R > 60 && !(heightAt(c * R, s * R) > level && heightAt(c * (R - 26), s * (R - 26)) > level)) R -= 1.5;
    return R;
  };
  const faceTo = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.x - from.x, to.z - from.z);
  const flat = (x: number, z: number, r0: number, r1: number, y?: number) =>
    flatten(heights, x, z, r0, r1, y ?? heightAt(x, z));

  // ---- fixed places --------------------------------------------------------
  const landRR = shoreAt(landA, 1.4);
  const land = { x: Math.cos(landA) * landRR, z: Math.sin(landA) * landRR };
  flat(land.x, land.z, 8, 26, 1.6);
  flat(strand.x, strand.z, 11, 22);
  {
    // nothing may stand between the landing and the first light
    const ex = land.x, ez = land.z, ey = 3, ty = heightAt(strand.x, strand.z) + 6;
    for (let t = 0.12; t < 0.86; t += 0.03) {
      const lim = lerp(ey, ty, t) - 0.8;
      stampDisc(heights, lerp(ex, strand.x, t), lerp(ez, strand.z, t), 26, (_x, _z, h, d) =>
        (h > lim ? lerp(lim, h, smooth(9, 26, d)) : h));
    }
  }
  // the moor light stands on the best rise near the plan point
  {
    let bv = -1e9, bx = moor.x, bz = moor.z;
    for (let k = 0; k < 90; k++) {
      const a = r() * TAU, R = r() * 45, x = moor.x + Math.cos(a) * R, z = moor.z + Math.sin(a) * R;
      const v = heightAt(x, z) - R * 0.1;
      if (v > bv) { bv = v; bx = x; bz = z; }
    }
    moor.x = bx; moor.z = bz;
    flat(bx, bz, 11, 30, bv + 0.6);
  }
  flat(stack.x, stack.z, stackR - 4, stackR + 1, stackTop);
  flat(isle.x, isle.z, 13, 26, isleTop);
  let sum: P3 = { x: 0, y: -99, z: 0 };
  for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
    const h = heights[j * N + i];
    if (h > sum.y) sum = { x: -HALF + i * CELL, y: h, z: -HALF + j * CELL };
  }
  flat(sum.x, sum.z, 12.5, 40, sum.y - 3.5);

  const tc = Math.cos(tideA), ts = Math.sin(tideA);
  const chR = shoreAt(tideA, 0.6, tideR + 45) - 24;
  const chime = { x: tc * chR, z: ts * chR };
  const chY = clamp(heightAt(chime.x, chime.z), 2.6, 4.6);
  flat(chime.x, chime.z, 11, 30, chY);

  // ---- the seabed walk ---------------------------------------------------------
  const splat = new Uint8Array(M * M * 4);
  const seaPts: P3[] = [];
  {
    const dx = isle.x - chime.x, dz = isle.z - chime.z, L = hyp(dx, dz);
    const bend = (r() < 0.5 ? -1 : 1) * L * 0.1;
    const n = Math.round(L / 5);
    const yard = 11.5, y0 = chY, ph = r() * TAU;
    for (let k = 0; k <= n; k++) {
      const t = k / n, s = t * L;
      const b = Math.sin(t * Math.PI) * bend + Math.sin(t * TAU * 1.5) * 2.2 * Math.sin(t * Math.PI);
      const bed = -2.25 + 0.55 * Math.sin(t * 13 + ph);
      const down = lerp(y0, bed, smooth(10, 42, s));
      const up = lerp(isleTop, bed, clamp((L - s - yard) / 32, 0, 1));
      const y = L - s < yard + 32 ? up : down;
      seaPts.push({ x: chime.x + dx * t - (dz / L) * b, y, z: chime.z + dz * t + (dx / L) * b });
    }
    const mid = seaPts.filter((_, k) => { const s = (k / n) * L; return s > 14 && L - s > yard + 20; });
    stampPath(heights, null, mid, 8.2, 15);
    stampPath(heights, null, seaPts, 2.4, 6);
  }

  // ---- footpaths ----------------------------------------------------------------
  const routes: PPath[] = [];
  const G = 257, GC = SIZE / (G - 1);
  const onPath = new Float32Array(N * N); // 1 where a finished path already sets the height
  const paint = (pts: P3[], core: number) => stampPath(onPath, null, pts.map((p) => ({ ...p, y: 1 })), core, 0.01);
  const keep: { x: number; z: number; r: number }[] = [
    { ...strand, r: 5.5 }, { ...moor, r: 5.5 }, { x: sum.x, z: sum.z, r: 5.5 }, { ...isle, r: 6 },
  ];
  let cuts = 0;
  const carve = (from: P3, to: P3, names?: [string, string]) => {
    cuts++;
    let raw = simplify(dijkstra(heightAt, G, GC, from, to, (x, z) => sampleTri(onPath, N, CELL, x, z) > 0.5,
      (x, z) => keep.some((k) => hyp(x - k.x, z - k.z) < k.r + 1.5)));
    raw = resample(chaikin(chaikin(raw)), 2.5);
    // rounding the corners may cut across a tower's foot: walk round it
    for (let it = 0; it < 4; it++) {
      if (it) raw = resample(raw, 2.5);
      for (const p of raw) for (const k of keep) {
        const d = hyp(p.x - k.x, p.z - k.z), R = k.r + 1.4;
        if (d < R) { const q = d > 0.01 ? R / d : 0; p.x = q ? k.x + (p.x - k.x) * q : k.x + R; p.z = q ? k.z + (p.z - k.z) * q : k.z; }
      }
    }
    const pts = raw.map((p) => p3(p.x, p.z));
    const n = pts.length, fixed = pts.map((p, k) => k === 0 || k === n - 1 || sampleTri(onPath, N, CELL, p.x, p.z) > 0.5);
    const y = pts.map((p, k) => (fixed[k] ? p.y : Math.max(p.y, 1.1)));
    const gap = pts.map((p, k) => (k ? Math.max(0.4, hyp(p.x - pts[k - 1].x, p.z - pts[k - 1].z)) : 1));
    for (let it = 0; it < 26; it++) for (let k = 1; k < n - 1; k++) if (!fixed[k]) y[k] = lerp(y[k], (y[k - 1] + y[k + 1]) / 2, 0.5);
    for (let it = 0; it < 400; it++) {
      let worst = 0;
      const fwd = it % 2 === 0;
      for (let q = 1; q < n; q++) {
        const k = fwd ? q : n - q, cap = gap[k] * 0.47, d = y[k] - y[k - 1], ex = Math.abs(d) - cap;
        if (ex <= 0) continue;
        worst = Math.max(worst, ex);
        const e = ex * Math.sign(d), a = fixed[k], b = fixed[k - 1];
        if (!a && !b) { y[k] -= e / 2; y[k - 1] += e / 2; } else if (!a) y[k] -= e; else if (!b) y[k - 1] += e;
      }
      if (worst < 0.02) break;
    }
    pts.forEach((p, k) => { p.y = y[k]; });
    const main = !!names;
    // carve along the same corners the route is published with
    const line = thin(pts);
    stampPath(heights, splat, line, main ? 1.9 : 1.1, main ? 6.5 : 4);
    paint(line, main ? 2 : 1.2);
    if (names) routes.push({ from: names[0], to: names[1], points: line });
    if (main) easeSteep(heights, line);
    return line;
  };
  const doorR = 7;
  const toward = (c: { x: number; z: number }, t: { x: number; z: number }, d: number) => {
    const l = hyp(t.x - c.x, t.z - c.z);
    return p3(c.x + ((t.x - c.x) / l) * d, c.z + ((t.z - c.z) / l) * d);
  };
  const landP = p3(land.x, land.z);
  const strandDoor = toward(strand, land, doorR);
  const moorDoor = toward(moor, strand, doorR);
  const launchP = p3(lc * (edgeR - 2.6), ls * (edgeR - 2.6));
  const chimeP = toward(chime, sum, 0.01);
  const sumDoor = toward(sum, { x: lerp(chime.x, land.x, 0.35), z: lerp(chime.z, land.z, 0.35) }, doorR);
  // ---- a level field for the Gaelic pitch, before the trail between the first two lights is laid round it ----
  let pitch: PSites['pitch'];
  const EDGE = 5;
  /** metres outside a rectangle, 0 within it */
  const outside = (x: number, z: number, c: { x: number; z: number }, s: number, k: number, hl: number, hw: number) => {
    const dx = x - c.x, dz = z - c.z;
    return hyp(Math.max(0, Math.abs(dx * s + dz * k) - hl), Math.max(0, Math.abs(dx * k - dz * s) - hw));
  };
  /** a bank no steeper than about one in three, easing into the hill */
  const banked = (h: number, y: number, d: number) => {
    const f = 0.05 + 0.34 * d, t = Math.abs(h - y) / f;
    return t < 0.6 ? h : y + Math.sign(h - y) * f * (0.6 + 0.4 * Math.tanh((t - 0.6) / 0.4));
  };
  {
    const fixed = [{ ...strand, r: 14 }, { ...moor, r: 14 }, { x: sum.x, z: sum.z, r: 60 }, { ...chime, r: 40 }, { x: land.x, z: land.z, r: 25 }, { x: launchP.x, z: launchP.z, r: 60 }];
    // the walk up the beach stays open
    for (let t = 0.15; t < 0.9; t += 0.12) fixed.push({ x: lerp(land.x, strand.x, t), z: lerp(land.z, strand.z, t), r: 9 });
    const ax = moor.x - strand.x, az = moor.z - strand.z, al = hyp(ax, az);
    let best = { v: 1e9, x: 0, z: 0, yaw: 0, y: 0, len: 0, wid: 0 };
    for (const size of [1, 0.9, 0.8, 0.7]) {
      const len = 90 * size, wid = 55 * size, hl = len / 2 + EDGE, hw = wid / 2 + EDGE;
      for (let q = 0.1; q < 0.91; q += 0.05) for (let e = -110; e <= 110; e += 11) for (let t = 0; t < 12; t++) {
        const c = { x: strand.x + ax * q - (az / al) * e, z: strand.z + az * q + (ax / al) * e }, yaw = (t / 12) * Math.PI, s = Math.sin(yaw), k = Math.cos(yaw);
        let mean = 0, lo = 1e9, hi = -1e9;
        for (let u = -3; u <= 3; u++) for (let v = -2; v <= 2; v++) {
          const p = (u / 3) * hl, w = (v / 2) * hw, h = heightAt(c.x + p * s + w * k, c.z + p * k - w * s);
          mean += h / 35; lo = Math.min(lo, h); hi = Math.max(hi, h);
        }
        const v = (hi - lo) + Math.abs(e) * 0.035 + Math.abs(q - 0.4) * 5;
        if (v >= best.v || lo < 2.2 || mean < 4.6 || hi - lo > 24) continue;
        if (fixed.some((w) => { const d = outside(w.x, w.z, c, s, k, hl, hw) - w.r, h = heightAt(w.x, w.z); return d < 6 || (d < 70 && Math.abs(banked(h, mean, d) - h) > 0.3); })) continue;
        best = { v, x: c.x, z: c.z, yaw, y: mean, len, wid };
      }
      if (best.v < 1e8) break;
    }
    if (best.v < 1e8) {
      const { x, z, y, len, wid } = best, hl = len / 2 + EDGE, hw = wid / 2 + EDGE, R = hyp(hl, hw);
      // play toward the mountain
      const yaw = best.yaw + (Math.sin(best.yaw) * (sum.x - x) + Math.cos(best.yaw) * (sum.z - z) < 0 ? Math.PI : 0), s = Math.sin(yaw), k = Math.cos(yaw);
      stampDisc(heights, x, z, R + 70, (px, pz, h, dd) => lerp(banked(h, y, outside(px, pz, { x, z }, s, k, hl, hw)), h, smooth(R + 40, R + 70, dd)));
      pitch = { position: { x, y, z }, yaw, length: len, width: wid, gate: { x, z } };
      const step = hl / 2;
      for (let q = 0; q < 4; q++) { const e = -hl + step * (q + 0.5); keep.push({ x: x + e * s, z: z + e * k, r: hyp(hw, step / 2) + 4 }); }
    }
  }
  carve(landP, strandDoor, ['landing', 'strand']);
  carve(strandDoor, moorDoor, ['strand', 'moor']);
  carve(moorDoor, launchP, ['moor', 'launch']);
  carve(moorDoor, chimeP, ['moor', 'chimes']);
  const tideDoor = toward(isle, seaPts[seaPts.length - 5], doorR);
  routes.push({ from: 'chimes', to: 'tide', points: [...seaPts.filter((p) => hyp(p.x - isle.x, p.z - isle.z) > doorR + 1), tideDoor] });
  carve(chimeP, sumDoor, ['chimes', 'summit']);
  const route = (to: string) => routes.find((q) => q.to === to)!.points;

  // ---- lighthouses ------------------------------------------------------------------
  const lights: PLight[] = [];
  const addLight = (id: PLightId, c: { x: number; z: number }, door: P3, tower: number, radius: number, look: number) => {
    const y = heightAt(c.x, c.z), gy = y + tower, out = 2.55;
    lights.push({
      id, tower, radius, annex: 0, base: { x: c.x, y, z: c.z }, position: door, yaw: faceTo(door, c),
      lamp: { x: c.x, y: gy + LAMP_ABOVE_GALLERY, z: c.z },
      gallery: { position: { x: c.x + Math.sin(look) * out, y: gy, z: c.z + Math.cos(look) * out }, yaw: look },
    });
  };
  addLight('strand', strand, strandDoor, 16, 3.3, faceTo(strand, moor));
  addLight('moor', moor, moorDoor, 14, 3.6, faceTo(moor, head));
  const cliffDoor = toward(stack, head, doorR);
  addLight('cliff', stack, cliffDoor, 30, 3.5, faceTo(stack, head));
  addLight('tide', isle, tideDoor, 27, 4.1, faceTo(isle, sum));
  addLight('summit', sum, sumDoor, 19, 4.4, faceTo(sum, land));

  // ---- small places beside the way --------------------------------------------------------
  const used: { x: number; z: number; r: number }[] = [
    { ...strand, r: 14 }, { ...moor, r: 14 }, { x: sum.x, z: sum.z, r: 14 }, { ...isle, r: 13 },
    { ...chime, r: 13 }, { x: land.x, z: land.z, r: 7 }, { x: launchP.x, z: launchP.z, r: 6 }, { x: stack.x, z: stack.z, r: 5 },
  ];
  const clearOf = (x: number, z: number, rad: number) => used.every((u) => hyp(u.x - x, u.z - z) > u.r + rad);
  // most places asked about are nowhere near a path: squares of eight cells that have any path in them, marked again after each new one is cut
  const BLOCK = 8, B = Math.ceil(N / BLOCK), trodden = new Uint8Array(B * B); let marked = -1;
  const offPath = (x: number, z: number, rad: number) => {
    if (marked !== cuts) { marked = cuts; trodden.fill(0); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (onPath[j * N + i] > 0) trodden[((j / BLOCK) | 0) * B + ((i / BLOCK) | 0)] = 1; }
    const sq = (v: number) => clamp(Math.floor((v + HALF) / CELL / BLOCK), 0, B - 1), i1 = sq(x + rad + CELL * 2), j0 = sq(z - rad - CELL * 2), j1 = sq(z + rad + CELL * 2); let any = false;
    for (let j = j0; j <= j1 && !any; j++) for (let i = sq(x - rad - CELL * 2); i <= i1; i++) if (trodden[j * B + i]) { any = true; break; }
    if (!any) return true;
    for (let q = rad; q > 0.8; q -= 2.6) {
      const n = Math.max(8, Math.ceil(q * 2.6));
      for (let k = 0; k < n; k++) if (sampleTri(onPath, N, CELL, x + q * Math.cos((k / n) * TAU), z + q * Math.sin((k / n) * TAU)) > 0.3) return false;
    }
    return sampleTri(onPath, N, CELL, x, z) < 0.3;
  };
  const tilt = (x: number, z: number, e: number) =>
    hyp(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);

  // ---- the trail into the Gaelic pitch --------------------------------------------------------
  if (pitch) {
    const { x, z, y } = pitch.position, s = Math.sin(pitch.yaw), k = Math.cos(pitch.yaw), hl = pitch.length / 2 + EDGE, hw = pitch.width / 2 + EDGE;
    let bd = 1e9, bp = strandDoor;
    for (const p of route('moor').slice(2, -2)) { const d = outside(p.x, p.z, pitch.position, s, k, hl, hw); if (d < bd) { bd = d; bp = p; } }
    const dx = bp.x - x, dz = bp.z - z, a = dx * s + dz * k, b = dx * k - dz * s, byEnd = Math.abs(a) - hl > Math.abs(b) - hw;
    // beside a goal, not behind it
    const u = byEnd ? Math.sign(a) * (hl - 2) : clamp(a, 14 - hl, hl - 14), v = byEnd ? (b < 0 ? -1 : 1) * clamp(Math.abs(b), 12, hw - 8) : Math.sign(b) * (hw - 2);
    const gate = { x: x + u * s + v * k, z: z + u * k - v * s }, held = keep.splice(keep.length - 4, 4);
    carve(p3(bp.x, bp.z), p3(gate.x, gate.z));
    pitch.gate = gate;
    keep.push(...held);
    used.push(...held);
    // the digging since may not leave a dent in the field
    stampDisc(heights, x, z, hyp(hl, hw) + 2, (px, pz, h) => (outside(px, pz, pitch!.position, s, k, hl, hw) < 1.2 ? y : h));
  }

  const braziers: PBrazier[] = [];
  const addBrazier = (x: number, z: number, look: { x: number; z: number }, plain: boolean) => {
    // bowl at x,z; the player stands 1.7 m from it on the path side
    const y0 = heightAt(x, z);
    const yaw = faceTo(look, { x, z }), px = x - Math.sin(yaw) * 1.7, pz = z - Math.cos(yaw) * 1.7;
    softenKeep(heights, onPath, x, z, 3.6, 7.5, y0);
    const by = heightAt(x, z);
    braziers.push({ position: p3(px, pz), yaw, bowl: { x, y: by + (plain ? 0.35 : 0.95), z }, back: yaw, plain });
    used.push({ x, z, r: 5.5 });
  };
  const besidePath = (pts: P3[], t: number, off: number) => {
    // best level spot near fraction t of the route, to one side of it
    let bx = 0, bz = 0, bv = -1e9, look = pts[0];
    const span = Math.max(3, Math.floor(pts.length * 0.1));
    for (let q = -span; q <= span; q++) for (const sd of [-1, 1]) {
      const k = clamp(Math.round(t * pts.length) + q, 2, pts.length - 3), a = pts[k - 1], b = pts[k + 1];
      const l = hyp(b.x - a.x, b.z - a.z) || 1;
      const x = pts[k].x - ((b.z - a.z) / l) * off * sd, z = pts[k].z + ((b.x - a.x) / l) * off * sd;
      if (!offPath(x, z, 1.6) || !clearOf(x, z, 5)) continue;
      const v = -tilt(x, z, 3) * 14 - Math.abs(q) / span - Math.abs(heightAt(x, z) - pts[k].y) * 1.5 + (heightAt(x, z) < 1 ? -50 : 0);
      if (v > bv) { bv = v; bx = x; bz = z; look = pts[k]; }
    }
    if (bv > -1e8) addBrazier(bx, bz, look, false);
  };
  {
    // the driftwood fire, a few steps up the beach
    const q = route('strand')[2];
    const side = 4.2, f = { x: land.x + li.x * 7 - lt.x * side, z: land.z + li.z * 7 - lt.z * side };
    addBrazier(f.x, f.z, q ?? landP, true);
  }
  besidePath(route('moor'), 0.52, 4.6);
  besidePath(route('launch'), 0.42, 4.6);
  {
    const b = { x: launchP.x - lc * 8 - ls * 5.5, z: launchP.z - ls * 8 + lc * 5.5 };
    addBrazier(b.x, b.z, { x: launchP.x - lc * 8, z: launchP.z - ls * 8 }, false);
    const w = { x: stack.x - lc * 3 + ls * 10, z: stack.z - ls * 3 - lc * 10 };
    addBrazier(w.x, w.z, stack, false);
  }
  besidePath(route('chimes'), 0.26, 4.6);
  besidePath(route('chimes'), 0.52, 4.6);
  besidePath(route('chimes'), 0.78, 4.6);
  besidePath(route('chimes'), 0.97, 4.6);
  besidePath(route('summit'), 0.38, 4.6);
  besidePath(route('summit'), 0.72, 4.6);

  // ---- ruins, one for each page ----------------------------------------------------------------
  const ruins: Ruin[] = [];
  const links: { x: number; z: number; r: number }[] = [];
  const put = (kind: RuinKind, x: number, z: number, radius: number, yaw: number) => {
    ruins.push({ kind, position: p3(x, z), yaw, radius });
    used.push({ x, z, r: radius });
  };
  type Score = (x: number, z: number, h: number) => number;
  /** Best free, level ground within reach of a point */
  const addRuin = (kind: RuinKind, radius: number, around: { x: number; z: number }, reach: number, score: Score, link: boolean, yaw?: (x: number, z: number) => number, level = 0.72) => {
    let bx = around.x, bz = around.z, bv = -1e9;
    for (let k = 0; k < 420; k++) {
      const a = r() * TAU, R = Math.sqrt(r()) * reach * (1 + k / 420);
      const x = around.x + Math.cos(a) * R, z = around.z + Math.sin(a) * R, h = heightAt(x, z);
      if (h < 1.2 || !clearOf(x, z, radius + 3) || !offPath(x, z, radius * 0.8)) continue;
      const v = score(x, z, h) - tilt(x, z, radius * 0.8) * 55 - (R / reach) * 2;
      if (v > bv) { bv = v; bx = x; bz = z; }
    }
    if (level > 0) soften(heights, bx, bz, radius, radius + 14, level, onPath);
    put(kind, bx, bz, radius, yaw ? yaw(bx, bz) : r() * TAU);
    if (link) links.push({ x: bx, z: bz, r: radius });
  };
  const at = (pts: P3[], t: number) => pts[Math.round(clamp(t, 0, 1) * (pts.length - 1))];
  const along = (d: number, up: number) => ({ x: land.x + lt.x * d + li.x * up, z: land.z + lt.z * d + li.z * up });
  const facing = (pts: P3[]) => (x: number, z: number) => {
    let b = pts[0];
    for (const p of pts) if (hyp(p.x - x, p.z - z) < hyp(b.x - x, b.z - z)) b = p;
    return faceTo({ x, z }, b);
  };
  const none: Score = () => 0;
  { const q = along(-13, 3); put('slip', q.x, q.z, 4, faceTo(q, land)); }
  addRuin('lightyard', 5, toward(strand, along(120, 60), 17), 9, none, false, (x, z) => faceTo({ x, z }, strand));
  addRuin('sheepfold', 12, at(route('moor'), 0.6), 60, none, true, facing(route('moor')));
  addRuin('chapel', 11, at(route('launch'), 0.42), 85, (_x, _z, h) => h * 0.03, true, facing(route('launch')));
  {
    // a bench on the headland that looks back east over the whole island
    let bx = 0, bz = 0, bv = -1e9;
    for (let k = 0; k < 200; k++) {
      const a = r() * TAU, R = rr(14, 52), x = launchP.x + Math.cos(a) * R, z = launchP.z + Math.sin(a) * R, h = heightAt(x, z);
      if (h < headH - 7 || !clearOf(x, z, 4) || !offPath(x, z, 2.6)) continue;
      const v = -tilt(x, z, 2.5) * 20 - R * 0.05;
      if (v > bv) { bv = v; bx = x; bz = z; }
    }
    softenKeep(heights, onPath, bx, bz, 2.6, 6, heightAt(bx, bz));
    put('bench', bx, bz, 2.4, faceTo({ x: bx, z: bz }, { x: lerp(sum.x, isle.x, 0.3), z: lerp(sum.z, isle.z, 0.3) }));
  }
  addRuin('hermitage', 9, { x: chime.x - tc * 30, z: chime.z - ts * 30 }, 48, (_x, _z, h) => -Math.abs(h - 6) * 0.5, true, facing(route('chimes')));
  {
    // the painted stern board, half buried beside the seabed walk
    const k = Math.floor(seaPts.length * 0.5), p = seaPts[k], q = seaPts[k + 1];
    const l = hyp(q.x - p.x, q.z - p.z), sd = r() < 0.5 ? -1 : 1;
    const x = p.x - ((q.z - p.z) / l) * 5.6 * sd, z = p.z + ((q.x - p.x) / l) * 5.6 * sd;
    put('stern', x, z, 3.5, faceTo({ x, z }, p));
  }
  addRuin('village', 20, at(route('summit'), 0.24), 75, (_x, _z, h) => -Math.abs(h - 24) * 0.12, true, facing(route('summit')));
  addRuin('doorframe', 7, at(route('summit'), 0.5), 60, (x, z) => prominence(heightAt, x, z) * 0.5, true, facing(route('summit')));
  {
    // a cairn just below the top, looking out over everything
    const a = Math.atan2(sum.z - sumDoor.z, sum.x - sumDoor.x);
    let bx = 0, bz = 0, bv = -1e9;
    for (let k = -9; k <= 9; k++) for (const rad of [18, 22, 26]) {
      const x = sum.x + Math.cos(a + k * 0.16) * rad, z = sum.z + Math.sin(a + k * 0.16) * rad;
      const v = -Math.abs(sum.y - 4.5 - heightAt(x, z)) - Math.abs(k) * 0.2 - (offPath(x, z, 3) ? 0 : 40);
      if (v > bv) { bv = v; bx = x; bz = z; }
    }
    softenKeep(heights, onPath, bx, bz, 3.4, 8, Math.max(heightAt(bx, bz), sum.y - 9));
    put('cairn', bx, bz, 3.5, faceTo(sum, { x: bx, z: bz }));
  }
  addRuin('boathouse', 6, along(62, 14), 34, (_x, _z, h) => -Math.abs(h - 3) * 3, false, facing([landP]));
  addRuin('well', 4, toward(moor, at(route('chimes'), 0.2), 80), 26, (x, z) => -prominence(heightAt, x, z) * 0.6, true);
  addRuin('stones', 11, moor, 120, (x, z) => prominence(heightAt, x, z) * 0.7, true, undefined, 0.85);
  addRuin('towerhouse', 9, at(route('chimes'), 0.45), 85, (x, z) => prominence(heightAt, x, z) * 0.9, true, facing(route('chimes')));
  addRuin('graveyard', 11, at(route('chimes'), 0.72), 80, none, true, facing(route('chimes')));
  // close by the trail, where its windows can be seen and its music heard
  const byTrail = (pts: P3[]): Score => (x, z) => { let d = 1e9; for (const p of pts) d = Math.min(d, hyp(p.x - x, p.z - z)); return -Math.abs(d - 17) * 0.5; };
  addRuin('pub', 9.5, at(route('moor'), 0.2), 60, byTrail(route('moor')), true, facing(route('moor')), 0.94);
  addRuin('croft', 9, at(route('launch'), 0.22), 60, byTrail(route('launch')), true, facing(route('launch')), 0.9);
  addRuin('ringfort', 17, at(route('chimes'), 0.4), 110, (x, z, h) => prominence(heightAt, x, z) * 0.25 - Math.max(0, h - 42) * 0.5 - tilt(x, z, 9) * 60, true, facing(route('chimes')), 0.85);
  {
    // an earthen ring with its ditch, a thousand years under grass
    const f = ruins[ruins.length - 1].position;
    stampDisc(heights, f.x, f.z, 20, (_x, _z, h, d) => h + 1.75 * Math.exp(-(((d - 11.5) / 2.1) ** 2)) - 0.85 * Math.exp(-(((d - 15.8) / 1.7) ** 2)));
  }
  {
    // a stone pier on the far side of the beach, running out past the breakers; everyone walks on its paving, not the sand below
    let b = { x: 0, z: 0, ox: 0, oz: 1, v: 1e9 };
    for (let d = -46; d >= -105; d -= 4) {
      const q = along(d, 0);
      for (let k = -3; k <= 3; k++) {
        const a = Math.atan2(q.z, q.x) + k * 0.12, ox = Math.cos(a), oz = Math.sin(a);
        let s = 40; while (s > -70 && heightAt(q.x + ox * s, q.z + oz * s) < 1.5) s -= 1.5;
        const x = q.x + ox * s, z = q.z + oz * s;
        if (s <= -70 || !clearOf(x, z, 9) || !offPath(x, z, 5)) continue;
        const v = Math.abs(heightAt(x + ox * 30, z + oz * 30) + 2.2) * 4 + Math.abs(d + 60) * 0.05 + tilt(x, z, 4) * 20;
        if (v < b.v) b = { x, z, ox, oz, v };
      }
    }
    if (b.v < 1e8) {
      const L = 30;
      // dug out alongside and beyond, so that a boat can lie there and get away
      stampDisc(heights, b.x + b.ox * 42, b.z + b.oz * 42, 40, (x, z, h) => {
        const dx = x - b.x, dz = z - b.z, u = dx * b.ox + dz * b.oz, w = Math.abs(dx * b.oz - dz * b.ox);
        const m = smooth(9, 17, u) * (1 - smooth(62, 78, u)) * (1 - smooth(8, 15, w));
        return Math.min(h, lerp(h, -1.5, m));
      });
      stampDisc(heights, b.x + b.ox * L / 2, b.z + b.oz * L / 2, L / 2 + 14, (x, z, h) => {
        const dx = x - b.x, dz = z - b.z, u = dx * b.ox + dz * b.oz, w = Math.abs(dx * b.oz - dz * b.ox);
        const m = (1 - smooth(2.0, 3.4, w - 2.2 * (1 - smooth(0, 3, u)))) * smooth(-12, -3, u) * (1 - smooth(L - 0.8, L + 0.6, u));
        // sand up to the paving at the landward end, then kept well under the flags
        return lerp(h, lerp(DECK + 0.02, DECK - 0.37, smooth(1.4, 3.0, u)), m);
      });
      put('pier', b.x, b.z, 5, Math.atan2(b.ox, b.oz));
      deck = b;
    }
  }
  // ---- something to stop at on the barest stretch of each walk ---------------------------------------
  {
    const seen = (x: number, z: number) => ruins.some((q) => hyp(q.position.x - x, q.position.z - z) < q.radius + 22)
      || lights.some((l) => hyp(l.base.x - x, l.base.z - z) < 40) || braziers.some((b) => hyp(b.position.x - x, b.position.z - z) < 14)
      || (pitch !== undefined && hyp(pitch.position.x - x, pitch.position.z - z) < 60);
    /** Longest run of a trail with nothing beside it, as point numbers */
    const bare = (pts: P3[]) => {
      let a = 0, best = { from: 0, to: 0 };
      for (let k = 0; k < pts.length; k++) { if (seen(pts[k].x, pts[k].z)) a = k + 1; else if (k - a > best.to - best.from) best = { from: a, to: k }; }
      return best;
    };
    /** Beside the middle of that run, on the most level ground, facing the trail. False where there is no room */
    const fill = (kind: RuinKind, pts: P3[], radius: number, gap: number, level: number) => {
      const run = bare(pts), mid = (run.from + run.to) / 2, half = Math.max(4, (run.to - run.from) * 0.36);
      let bx = 0, bz = 0, bp = pts[0], bv = -1e9;
      for (let k = Math.ceil(mid - half); k <= mid + half; k++) {
        if (k < 1 || k >= pts.length - 1) continue;
        const p = pts[k], dx = pts[k + 1].x - pts[k - 1].x, dz = pts[k + 1].z - pts[k - 1].z, l = hyp(dx, dz) || 1;
        for (const s of [-1, 1]) for (let e = 0; e < 4; e++) {
          const d = radius + gap + e * 2.5, x = p.x - (dz / l) * d * s, z = p.z + (dx / l) * d * s, h = heightAt(x, z);
          if (h < 3.5 || !clearOf(x, z, radius + 2) || !offPath(x, z, radius)) continue;
          const v = -tilt(x, z, radius * 0.8) * 40 - Math.abs(h - p.y) * 0.8 - e * 0.5 - (Math.abs(k - mid) / half) * 2;
          if (v > bv) { bv = v; bx = x; bz = z; bp = p; }
        }
      }
      if (bv < -24) return false;
      soften(heights, bx, bz, radius, radius + 8, level, onPath);
      put(kind, bx, bz, radius, faceTo({ x: bx, z: bz }, bp));
      return true;
    };
    fill('dolmen', route('launch'), 4.5, 3, 0.75);
    if (fill('bog', route('chimes'), 8.5, 1.5, 0.92)) {
      // the cutting: a level floor two sods down, open toward the trail
      const f = ruins[ruins.length - 1], s = Math.sin(f.yaw), c = Math.cos(f.yaw);
      stampDisc(heights, f.position.x, f.position.z, 11, (x, z, h) => {
        const dx = x - f.position.x, dz = z - f.position.z, u = Math.abs(dx * c - dz * s), w = dx * s + dz * c;
        return h - 0.95 * (1 - smooth(5.6, 7.2, u)) * smooth(-2.6, -1.6, w) * (1 - smooth(2.2, 7, w)) * (1 - near01(onPath, x, z));
      });
    }
    const spare = [route('strand'), route('moor'), route('chimes')].sort((a, b) => { const p = bare(a), q = bare(b); return q.to - q.from - (p.to - p.from); });
    for (const w of spare) if (fill('tractor', w, 3.6, 2.5, 0.7)) break;
  }
  // ---- columns of basalt stepping down into the sea, away from every beach and crossing ------------------
  const q9 = rng('marvels');
  let cause: { x: number; z: number; ox: number; oz: number; sd: number; ph: number; path: P3; /** height of the grass it starts from */ top: number } | undefined;
  const byWalk = routes.filter((q) => q.to !== 'tide').flatMap((q) => q.points.filter((_, k) => k % 3 === 0));
  const nearest = (x: number, z: number) => { let d = 1e9, b = landP; for (const p of byWalk) { const e = hyp(p.x - x, p.z - z); if (e < d) { d = e; b = p; } } return { d, p: b }; };
  {
    let bv = -1e9;
    for (let k = 0; k < 240; k++) {
      const a = (k / 240) * TAU, ox = Math.cos(a), oz = Math.sin(a), R = shoreAt(a, 1.5), x = ox * R, z = oz * R;
      const far = (p: { x: number; z: number }, d: number) => hyp(p.x - x, p.z - z) > d;
      if (!far(land, 135) || !far(stack, 130) || !far(launchP, 95) || !far(isle, 95) || seaPts.some((p) => !far(p, 60)) || (deck && !far(deck, 75))) continue;
      if (!clearOf(x - ox * 4, z - oz * 4, 20)) continue;
      const w = nearest(x - ox * 14, z - oz * 14), up = heightAt(x - ox * 16, z - oz * 16);
      if (w.d < 26 || w.d > 235 || up > 17) continue;
      const v = -w.d * 0.05 - Math.max(0, up - 7) * 0.9 - Math.abs(heightAt(x + ox * 26, z + oz * 26) + 3) * 0.25;
      if (v > bv) { bv = v; cause = { x, z, ox, oz, sd: q9() < 0.5 ? -1 : 1, ph: q9() * TAU, path: w.p, top: 4 }; }
    }
  }
  /** Height of the pavement u metres out from the shore and w to the side, or undefined off it */
  const paveAt = (u: number, w: number) => {
    const c = cause!, wob = 1.3 * Math.sin(u * 0.33 + c.ph) + 0.9 * Math.sin(u * 0.71 + c.ph * 2);
    const half = lerp(13.5, 3.4, smooth(-6, 34, u)) + wob, out = Math.abs(w + 1.2 * Math.sin(u * 0.16 + c.ph)) - half;
    if (u < -15 || u > 37 || out > 0) return undefined;
    // terraces down to the water, then a last few steps under it
    let h = lerp(c.top, 0.32, clamp((u + 13) / 45, 0, 1)) + 0.26 * Math.sin(u * 0.52 + w * 0.18 + c.ph);
    h = Math.round(h / 0.35) * 0.35;
    h -= 0.75 * smooth(-2.4, 0, out) * smooth(0, 10, u) + 1.1 * smooth(33, 37, u);
    // the crag: a stair of columns up one side, sheer on the other
    const cw = c.sd * (7.6 + 0.8 * Math.sin(u * 0.45 + c.ph)), du = u - clamp(u, -8, 0.5), dw = (w - cw) * c.sd, e = hyp(du * 0.92, dw > 0 ? dw * 1.7 : dw);
    // two heads, the taller inland, broken into clusters
    const head = 9.3 - 2.6 * smooth(-7, 1, u), rough = 0.42 * Math.sin(Math.round(u / 2.1) * 2.3 + Math.round(w / 1.9) * 4.1 + c.ph * 3);
    return Math.max(h, dw > 2.8 ? -9 : Math.min(head + rough, head + 1.1 - 1.0 * e + rough));
  };
  if (cause) {
    const c = cause, wx = -c.oz, wz = c.ox;
    c.top = clamp(heightAt(c.x - c.ox * 15, c.z - c.oz * 15) + 0.1, 2.6, 7);
    // dug out round the seaward half, so it stands in the water
    stampDisc(heights, c.x + c.ox * 18, c.z + c.oz * 18, 52, (x, z, h, d) => {
      const dx = x - c.x, dz = z - c.z, u = dx * c.ox + dz * c.oz, w = Math.abs(dx * wx + dz * wz);
      return lerp(Math.min(h, -2.1 + 0.34 * Math.max(0, 13 - u) + 0.3 * Math.max(0, w - 15)), h, Math.max(smooth(44, 52, d), near01(onPath, x, z)));
    });
    put('causeway', c.x + c.ox * 8, c.z + c.oz * 8, 24, Math.atan2(c.ox, c.oz));
    used.push({ x: c.x - c.ox * 12, z: c.z - c.oz * 12, r: 14 });
  }
  // ---- a passage tomb, its door square to the sun just risen ---------------------------------------------
  let tomb: TombPlan | undefined;
  {
    // the sun when it clears the horizon: see Atmosphere
    const l = hyp(1, 0.19), ux = 1 / l, uz = -0.19 / l; // out of the door
    let bv = -1e9, best: { x: number; z: number } | undefined;
    for (let k = 0; k < 5200; k++) {
      const p = byWalk[Math.floor(q9() * byWalk.length)], a = q9() * TAU, R = 24 + q9() * 70, x = p.x + Math.cos(a) * R, z = p.z + Math.sin(a) * R, h = heightAt(x, z);
      if (h < 9 || h > 74 || !clearOf(x, z, 21) || !clearOf(x + ux * 20, z + uz * 20, 5) || !offPath(x, z, 19)) continue;
      const t = tilt(x, z, 14);
      if (t > 0.34) continue;
      // nothing between it and the rising sun
      let block = 0;
      for (let d = 24; d < 700; d *= 1.18) block = Math.max(block, (heightAt(x + ux * d, z + uz * d) - h - 1.5) / d);
      if (block > 0.036) continue;
      const v = prominence(heightAt, x, z) * 0.5 - t * 60 - nearest(x, z).d * 0.03 - block * 40 + h * 0.02;
      if (v > bv) { bv = v; best = { x, z }; }
    }
    if (best) {
      const { x, z } = best, y = heightAt(x, z);
      // a level platform, eased into the hill all round and well out before the door
      stampDisc(heights, x, z, 40, (px, pz, h) => {
        const dx = px - x, dz = pz - z, f = dx * ux + dz * uz, g = Math.abs(dx * uz - dz * ux);
        const d = Math.min(hyp(dx, dz) - 15.5, Math.max(g - 5.5, Math.abs(f - 14) - 8));
        return lerp(lerp(y, h, smooth(0, 15, d)), h, near01(onPath, px, pz));
      });
      put('tomb', x, z, 19, Math.atan2(ux, uz));
      used.push({ x: x + ux * 20, z: z + uz * 20, r: 7 });
      tomb = { x: x + ux * TOMB.mound, y, z: z + uz * TOMB.mound, s: -ux, c: -uz };
    }
  }
  // side trails to the bigger places
  for (const l of links) {
    let bd = 1e9, bp = landP;
    for (const q of routes) if (q.to !== 'tide') for (const p of q.points) {
      const d = hyp(p.x - l.x, p.z - l.z);
      if (d < bd) { bd = d; bp = p; }
    }
    if (bd < l.r + 6 || bd > 220) continue;
    const stop = toward(l, bp, l.r * 0.8);
    carve(p3(bp.x, bp.z), stop);
  }
  // neither trail may climb over the place it leads to, so each comes to its own threshold
  if (cause) { const c = cause; carve(p3(c.path.x, c.path.z), p3(c.x - c.ox * 16.5, c.z - c.oz * 16.5)); }
  if (tomb) {
    const t = tomb, m = { x: t.x + t.s * TOMB.mound, z: t.z + t.c * TOMB.mound, r: TOMB.radius + 2 };
    keep.push(m);
    const w = nearest(t.x - t.s * 8, t.z - t.c * 8);
    carve(p3(w.p.x, w.p.z), p3(t.x - t.s * 7, t.z - t.c * 7));
    keep.pop();
  }

  // ---- a gentle field for the sheepdog, close by a trail, with nothing in it -------------------------------
  let field: PSpot | undefined;
  const fieldAt = (x: number, z: number) => {
    if (!field) return 1e3;
    const dx = x - field.position.x, dz = z - field.position.z, s = Math.sin(field.yaw), k = Math.cos(field.yaw);
    return Math.max(Math.abs(dx * s + dz * k - 34) - 40, Math.abs(dx * k - dz * s) - 25);
  };
  {
    // where nothing stands and no trail runs, on a 4 m grid
    const G = 4, R = 100, W = R * 2 + 1, open = new Uint8Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = (i - R) * G, z = (j - R) * G;
      open[j * W + i] = heightAt(x, z) > 5.5 && clearOf(x, z, 1) && near01(onPath, x, z) === 0 ? 1 : 0;
    }
    const trail = routes.filter((q) => q.to !== 'tide').flatMap((q) => q.points.filter((_, k) => k % 3 === 0));
    const best = fairField(open, G, R, trail, heightAt);
    if (best) {
      const f = best, s = Math.sin(f.yaw), c = Math.cos(f.yaw), cx = f.x + s * 34, cz = f.z + c * 34;
      field = { position: p3(f.x, f.z), yaw: f.yaw };
      let n = 0, sy = 0, sa = 0, sb = 0, ii = 0, jj = 0;
      stampDisc(heights, cx, cz, 50, (x, z, h) => { if (fieldAt(x, z) < 0) { const i = (x - cx) * c - (z - cz) * s, j = (x - cx) * s + (z - cz) * c; n++; sy += h; sa += i * h; sb += j * h; ii += i * i; jj += j * j; } return h; });
      // ironed to one easy slope, with a little of its own roll left in it
      const m = sy / n, a = clamp(sa / ii, -0.16, 0.16), b = clamp(sb / jj, -0.16, 0.16);
      stampDisc(heights, cx, cz, 72, (x, z, h) => {
        const i = (x - cx) * c - (z - cz) * s, j = (x - cx) * s + (z - cz) * c, d = fieldAt(x, z);
        return d > 18 ? h : lerp(h, lerp(m + a * i + b * j, h, 0.12), (1 - smooth(1, 18, d)) * (1 - near01(onPath, x, z)));
      });
      for (const e of [-6, 34, 74]) used.push({ x: f.x + s * lerp(e, 34, 0.45), z: f.z + c * lerp(e, 34, 0.45), r: 33 });
    }
  }

  // ---- a lough high on the mountain, under a crag with a waterfall ------------------------------------------
  {
    const q8 = rng('lough');
    const around = (x: number, z: number, d: number, n: number) => Array.from({ length: n }, (_, k) => heightAt(x + Math.cos((k / n) * TAU) * d, z + Math.sin((k / n) * TAU) * d));
    let bv = -1e9, best: { x: number; z: number; r: number; up: number; y: number } | undefined;
    for (const r of [26, 23, 20]) {
      for (let k = 0; k < 4200; k++) {
        const a = q8() * TAU, R = 62 + q8() * 190, x = sum.x + Math.cos(a) * R, z = sum.z + Math.sin(a) * R, h = heightAt(x, z);
        if (h < 34 || h > 112 || !clearOf(x, z, r + 11) || hyp(x, z) > 330) continue;
        const n = nearest(x, z).d;
        if (n < r + 15 || n > 175) continue;
        const ring = around(x, z, r + 3, 16);
        let gx = 0, gz = 0; ring.forEach((v, i) => { gx += v * Math.cos((i / 16) * TAU); gz += v * Math.sin((i / 16) * TAU); });
        const up = Math.atan2(gz, gx), cu = Math.cos(up), su = Math.sin(up);
        // the open side holds the water in with only a little bank
        const y = Math.min(...ring) + 1.3, crag = heightAt(x + cu * (r + 13), z + su * (r + 13)) - y;
        if (crag < 12 || crag > 40 || !offPath(x, z, r + 12) || !offPath(x + cu * (r + 14), z + su * (r + 14), 16)) continue;
        // the sides should not be walls as well
        const side = Math.max(heightAt(x - su * (r + 8), z + cu * (r + 8)), heightAt(x + su * (r + 8), z - cu * (r + 8))) - y;
        const v = -Math.abs(crag - 22) * 0.7 - Math.max(0, side - 9) * 0.6 - Math.max(0, n - 55) * 0.09 - Math.max(0, 48 - y) * 0.5 + q8() * 1.5;
        if (v > bv) { bv = v; best = { x, z, r, up, y }; }
      }
      if (best) break;
    }
    if (best) {
      const { x: cx, z: cz, r: R, up, y: L } = best, pa = q8() * TAU, pb = q8() * TAU, turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
      const rim = (a: number) => R * (1 + 0.052 * Math.sin(2 * a + pa) + 0.034 * Math.sin(3 * a + pb) + 0.012 * Math.sin(7 * a + pa));
      loughAt = (x, z) => { const d = hyp(x - cx, z - cz); return d > R + 90 ? d - R : d - rim(Math.atan2(z - cz, x - cx)); };
      const at = (a: number, d: number) => ({ x: cx + Math.cos(a) * (rim(a) + d), z: cz + Math.sin(a) * (rim(a) + d) });
      // the trail comes in from the side of the nearest way, never through the crag
      const w0 = nearest(cx, cz).p; let beach = turn(Math.atan2(w0.z - cz, w0.x - cx) - up);
      if (Math.abs(beach) < 1.5) beach = Math.sign(beach || 1) * 1.5;
      beach += up;
      const crest = up + (q8() - 0.5) * 0.24;
      stampDisc(heights, cx, cz, R + 62, (x, z, h, dd) => {
        const a = Math.atan2(z - cz, x - cx), d = loughAt(x, z), off = Math.abs(turn(a - up));
        // the bed as it is drawn, deep and dark; nobody can walk on it: see floorAt
        if (d < 0) return L - KNEE * smooth(0, 3.4, -d) - 3.4 * smooth(3.4, 9, -d);
        const crag = 1 - smooth(0.62, 1.28, off + 0.16 * nB.at(x * 0.05, z * 0.05)), sand = 1 - smooth(0.16, 0.42, Math.abs(turn(a - beach)));
        const rough = 2.2 * nA.at(x * 0.075, z * 0.075) + 1.3 * nC.at(x * 0.19, z * 0.19);
        // the wall behind: fallen stones at its foot, then up it goes, ledge over ledge
        // buttresses standing out of it, with clefts between that run from top to bottom
        const w = turn(a - up) * R, rib = 2.7 * (1 - Math.abs(Math.sin(w * 0.21 + pa + 1.1 * nB.at(w * 0.05, pb)))) + 1.3 * Math.abs(Math.sin(w * 0.47 + pb)) - 1.2;
        const e = Math.max(0, d - 3.2 + (rough + rib * smooth(2.0, 5.5, Math.abs(turn(a - crest)) * R)) * crag);
        const wall = 0.30 * Math.min(d, 2.6) + e * 2.9 + 1.5 * Math.sin(e * 1.25) * smooth(0, 2, e);
        const slope = 0.13 * Math.min(d, 7) + Math.max(0, d - 7) * lerp(0.62, 0.30, sand);
        const hi = lerp(slope, wall, crag), lo = 0.10 * Math.min(d, 5) - Math.max(0, d - 6 - 2 * nC.at(x * 0.04, z * 0.04)) * 0.46;
        // heads of rock to either side of the fall, standing up against the sky
        const over = Math.abs(turn(a - crest)) * (R + d), head = 5.2 * crag * smooth(4, 9, over) * (0.62 + 0.75 * nB.at(x * 0.06 + 9, z * 0.06)) * smooth(4, 9, d) * (1 - smooth(11, 27, d));
        const y = L + Math.max(lo, Math.min(hi, h - L + Math.max(0, head)));
        return lerp(y, h, Math.max(smooth(R + 44, R + 62, dd), near01(onPath, x, z)));
      });
      // the beck: down a groove in the hill, over the lip and into the water
      const beck: P3[] = [], cc = Math.cos(crest), sc = Math.sin(crest), ph = q8() * TAU;
      for (let d = 40; d >= 0.5; d -= 1.5) { const s = 0.8 * Math.sin(d * 0.19 + ph) * smooth(9, 20, d), q = at(crest, d); beck.push({ x: q.x - sc * s, y: 0, z: q.z + cc * s }); }
      const groove = (pts: P3[], deep: number, half: number, soft: number) => {
        let y = 1e9;
        for (const p of pts) { y = Math.min(y - 0.03, heightAt(p.x, p.z) - deep); p.y = y; }
        // where the ground heaves up the water would back up behind it, so it is cut through
        const box = { a: Math.min(...pts.map((p) => p.x)), b: Math.max(...pts.map((p) => p.x)), c: Math.min(...pts.map((p) => p.z)), d: Math.max(...pts.map((p) => p.z)) };
        stampDisc(heights, (box.a + box.b) / 2, (box.c + box.d) / 2, hyp(box.b - box.a, box.d - box.c) / 2 + soft + 2, (x, z, h) => {
          let bd = soft, by = 0;
          for (let k = 1; k < pts.length; k++) {
            const p = pts[k - 1], q = pts[k], dx = q.x - p.x, dz = q.z - p.z, t = clamp(((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz), 0, 1), e = hyp(p.x + dx * t - x, p.z + dz * t - z);
            if (e < bd) { bd = e; by = lerp(p.y, q.y, t); }
          }
          return bd < soft && loughAt(x, z) > 0.4 ? Math.min(h, lerp(by - 0.12, h, Math.max(smooth(half, soft, bd), near01(onPath, x, z)))) : h;
        });
      };
      groove(beck, 0.7, 1.3, 4.2);
      const foot = at(crest, -1.2);
      beck.push({ ...at(crest, -0.4), y: L + 0.25 }, { ...foot, y: L });
      // the stream takes the easiest way down the open side, and is lost in the rushes if it meets a trail
      let run: P3[] = [], rv = -1, out = up + Math.PI;
      for (let k = -8; k <= 8; k++) {
        const a = up + Math.PI + k * 0.13;
        if (Math.abs(turn(a - beach)) < 0.75) continue;
        const p0 = at(a, -1.5), pts: P3[] = [{ x: p0.x, y: 0, z: p0.z }];
        let { x, z } = at(a, 3), dx = Math.cos(a), dz = Math.sin(a), len = 0;
        for (; len < 420; len += 2.5) {
          if (heightAt(x, z) < 0.3 || (len > 0 && loughAt(x, z) < 1.6) || (len > 5 && (!offPath(x, z, 5) || !clearOf(x, z, 3)))) break;
          // going round in a hollow: it has gone to ground
          if (pts.length > 5 && hyp(x - pts[pts.length - 5].x, z - pts[pts.length - 5].z) < 5) break;
          pts.push({ x, y: 0, z });
          const e = 5, gx = heightAt(x - e, z) - heightAt(x + e, z), gz = heightAt(x, z - e) - heightAt(x, z + e), g = hyp(gx, gz);
          if (g / (2 * e) < 0.02 && len > 30) break;
          dx = dx * 0.62 + (gx / (g + 0.01)) * 0.38; dz = dz * 0.62 + (gz / (g + 0.01)) * 0.38;
          const l = hyp(dx, dz) || 1; x += (dx / l) * 2.5; z += (dz / l) * 2.5;
          if (heightAt(x, z) > heightAt(pts[pts.length - 1].x, pts[pts.length - 1].z) + 1.6) break;
        }
        const v = Math.min(len, 200) - Math.abs(k) * 3;
        if (v > rv) { rv = v; run = pts; out = a; }
      }
      if (run.length > 6) {
        // it leaves at the water's own level
        run.forEach((p) => { p.y = heightAt(p.x, p.z); });
        for (let it = 0; it < 6; it++) for (let k = 1; k < run.length - 1; k++) { run[k].x = (run[k - 1].x + 2 * run[k].x + run[k + 1].x) / 4; run[k].z = (run[k - 1].z + 2 * run[k].z + run[k + 1].z) / 4; }
        const spill = at(out, 2.5);
        stampDisc(heights, spill.x, spill.z, 6, (x, z, h, d) => (loughAt(x, z) > 0 ? lerp(Math.min(h, L - 0.05), h, smooth(1.2, 5.5, d)) : h));
        groove(run, 0.42, 0.9, 4);
        run[0].y = run[1].y = L - 0.02;
        for (let k = 2; k < run.length; k++) run[k].y = Math.min(run[k].y, run[k - 1].y - 0.01);
      } else run = [];
      put('lough', cx, cz, R + 4, Math.atan2(-Math.cos(up), -Math.sin(up)));
      const end = at(beach, 5), ring = { x: cx, z: cz, r: R * 1.09 + 0.5 };
      keep.push(ring);
      const near = nearest(end.x, end.z).p;
      carve(p3(near.x, near.z), p3(end.x, end.z));
      keep.pop();
      const sb = beach + (Math.abs(turn(beach + 0.17 - up)) > Math.abs(turn(beach - 0.17 - up)) ? 0.17 : -0.17), st = at(sb, 2.3), sy = heightAt(st.x, st.z);
      lough = { x: cx, z: cz, level: L, r: R, up, beach, out, fall: beck, stream: run, seat: { x: st.x, y: sy + 0.42, z: st.z, yaw: Math.atan2(cx - st.x, cz - st.z) } };
    }
  }

  // ---- keepers' cottages stand where no trail runs
  for (const l of lights) {
    const out = faceTo(l.base, l.position);
    let bv = -1e9;
    for (let k = -13; k <= 13; k++) {
      const a = Math.PI + k * 0.16, x = l.base.x + Math.sin(out + a) * (l.radius + 3.5), z = l.base.z + Math.cos(out + a) * (l.radius + 3.5);
      let m = 99;
      for (const q of routes) for (const p of q.points) m = Math.min(m, hyp(p.x - x, p.z - z));
      const v = Math.min(m, 9) - Math.abs(k) * 0.08;
      if (v > bv) { bv = v; l.annex = a - Math.PI; }
    }
    // trails that loop right round the tower leave no gap: there they swing out round the cottage
    const ax = -Math.sin(out + l.annex), az = -Math.cos(out + l.annex), cx = l.base.x + ax * (l.radius + 3.5), cz = l.base.z + az * (l.radius + 3.5);
    for (const q of routes) for (const p of q.points) {
      const dx = p.x - cx, dz = p.z - cz, f = dx * ax + dz * az, g = dx * az - dz * ax;
      if (Math.abs(g) < 6.6 && f < 5 && f > -5) { const e = 5.4 * Math.sqrt(1 - (g / 6.8) ** 4) - f; if (e > 0) { p.x += ax * e; p.z += az * e; } }
    }
  }

  // ---- shards: bare turf round the moor light -----------------------------------------------------
  const shards: PSpot[] = [];
  const walks = [...route('moor'), ...route('launch'), ...route('chimes')].filter((p) => hyp(p.x - moor.x, p.z - moor.z) < 130);
  /** Steepest metre on the straight way from the nearest trail */
  const approach = (x: number, z: number) => {
    let d = 1e9, n = walks[0];
    for (const p of walks) { const e = hyp(p.x - x, p.z - z); if (e < d) { d = e; n = p; } }
    let m = 0;
    const steps = Math.max(2, Math.ceil(d / 1.5));
    for (let k = 0; k < steps; k++) m = Math.max(m, tilt(lerp(n.x, x, k / steps), lerp(n.z, z, k / steps), 1.2));
    return { d, steep: m };
  };
  const pool: { x: number; z: number; v: number }[] = [];
  for (let q = 0; q < 900; q++) {
    const a = r() * TAU, R = rr(22, 95), x = moor.x + Math.cos(a) * R, z = moor.z + Math.sin(a) * R;
    if (heightAt(x, z) < 8 || !clearOf(x, z, 4) || !offPath(x, z, 2.5) || tilt(x, z, 2) > 0.24) continue;
    const ap = approach(x, z);
    if (ap.d > 44 || ap.d < 7 || ap.steep > 0.5) continue;
    pool.push({ x, z, v: r() + ap.d / 60 - ap.steep });
  }
  // three that make one round walk, 40 to 110 m from each to the next
  let trio: typeof pool = [], tv = -1e9;
  for (let q = 0; q < 4000 && pool.length > 2; q++) {
    const c = [0, 0, 0].map(() => pool[Math.floor(r() * pool.length)]);
    const gaps = [[c[0], c[1]], [c[1], c[2]], [c[0], c[2]]].map(([a, b]) => hyp(a.x - b.x, a.z - b.z));
    const miss = gaps.reduce((m, g, i) => m + Math.max(0, 44 - g) + Math.max(0, g - (i < 2 ? 100 : 130)), 0);
    const v = c[0].v + c[1].v + c[2].v - miss * 0.4;
    if (v > tv) { tv = v; trio = c; }
  }
  for (const c of trio) {
    softenKeep(heights, onPath, c.x, c.z, 2, 5, heightAt(c.x, c.z));
    shards.push({ position: p3(c.x, c.z), yaw: r() * TAU });
    used.push({ x: c.x, z: c.z, r: 4 });
  }

  const pitchAt = (x: number, z: number) => {
    if (!pitch) return 1e3;
    const dx = x - pitch.position.x, dz = z - pitch.position.z, s = Math.sin(pitch.yaw), k = Math.cos(pitch.yaw);
    return Math.max(Math.abs(dx * s + dz * k) - pitch.length / 2, Math.abs(dx * k - dz * s) - pitch.width / 2);
  };
  // whatever was dug nearby since, the field is level
  if (pitch) stampDisc(heights, pitch.position.x, pitch.position.z, 80, (px, pz, h) => { const d = pitchAt(px, pz); return d < 9 ? lerp(pitch!.position.y, h, smooth(6.2, 9, d)) : h; });

  // a level place near the village for the old handball alley
  const alley = layAlley(heights, onPath, ruins.find((q) => q.kind === 'village'), heightAt, clearOf, (x, z) => nearest(x, z).d);

  // the village street: each house on its own level floor (centres as in places.ts)
  for (const q of ruins) if (q.kind === 'village') {
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw);
    for (const [a, f] of [[11.5, 1.4], [-12, -3], [0, 0]]) { const x = q.position.x + a * c + f * s, z = q.position.z - a * s + f * c; flatten(heights, x, z, 5.4, 9.5, heightAt(x, z)); }
  }
  // a level yard at the pub, room enough for a session
  const yard = ruins.find((q) => q.kind === 'pub');
  if (yard) {
    const x = yard.position.x + Math.sin(yard.yaw) * 5.2, z = yard.position.z + Math.cos(yard.yaw) * 5.2;
    flatten(heights, x, z, 5.6, 10, heightAt(x, z));
  }

  // the floor of the tomb climbs a little toward its chamber
  const inTomb = (x: number, z: number) => { const dx = x - tomb!.x, dz = z - tomb!.z; return { u: dx * tomb!.s + dz * tomb!.c, w: dx * tomb!.c - dz * tomb!.s }; };
  if (tomb) {
    const t = tomb;
    stampDisc(heights, t.x + t.s * 9, t.z + t.c * 9, 13, (x, z, h) => { const { u, w } = inTomb(x, z); return lerp(h, t.y + TOMB.rise * smooth(1, 11, u), smooth(-4, -1, u) * (1 - smooth(4.5, 6, Math.abs(w))) * (1 - smooth(17.5, 19, u))); });
  }
  const columns: Column[] = [];
  let causeTip: P3 | undefined, causeCrag: P3 | undefined;
  if (cause) {
    const c = cause, wx = -c.oz, wz = c.ox, row = COLUMN * 0.866;
    for (let j = -17; j <= 44; j++) for (let i = -17; i <= 17; i++) {
      const u = j * row, w = (i + (j & 1) * 0.5) * COLUMN, h = paveAt(u, w);
      if (h === undefined) continue;
      const x = c.x + c.ox * u + wx * w, z = c.z + c.oz * u + wz * w, g = heightAt(x, z);
      let y = h + (q9() - 0.5) * (h > c.top + 0.4 ? 0.34 : 0.17);
      // at the landward edge they come up out of the grass
      y = lerp(g + 0.1 + (q9() - 0.4) * 0.16, y, smooth(-15, -9, u - Math.max(0, Math.abs(w) - 9) * 0.5));
      if (y < g - 0.35 && u < -12) continue;
      columns.push({ x, z, y, i, j });
    }
    let tu = -99, ty = -99, tip: Column | undefined, crag: Column | undefined;
    const uOf = (q: { x: number; z: number }) => (q.x - c.x) * c.ox + (q.z - c.z) * c.oz;
    for (const q of columns) {
      const u = uOf(q);
      if (q.y > 0.35 && u > tu) { tu = u; tip = q; }
      if (q.y > ty) { ty = q.y; crag = q; }
    }
    if (tip) {
      // worn by all who have gone out to the end: along that line no step is too high to walk up or down
      const ax = c.x - c.ox * 16, az = c.z - c.oz * 16, dx = tip.x - ax, dz = tip.z - az, l = hyp(dx, dz);
      const stray = (x: number, z: number) => Math.abs((x - ax) * dz - (z - az) * dx) / l, laid = new Set(columns.map((q) => q.i * 1000 + q.j));
      // and where the paving bends away from it, the gap is filled
      for (let j = -17; j <= 44; j++) for (let i = -17; i <= 17; i++) {
        const u = j * row, w = (i + (j & 1) * 0.5) * COLUMN, x = c.x + c.ox * u + wx * w, z = c.z + c.oz * u + wz * w;
        if (u < -9 || u > tu - 0.5 || laid.has(i * 1000 + j) || stray(x, z) > 1.45) continue;
        columns.push({ x, z, y: 0.45 + 0.1 * Math.sin(i * 2.3 + j * 1.7), i, j });
      }
      const way = columns.filter((q) => { const t = ((q.x - ax) * dx + (q.z - az) * dz) / l, off = Math.abs((q.x - ax) * dz - (q.z - az) * dx) / l; return t < l + 0.6 && off < (uOf(q) < -9 ? 2.7 : 1.45); });
      const pairs: [Column, Column, number][] = [];
      for (const q of way) { q.y = Math.max(q.y, 0.30); for (const p of way) if (p !== q && hyp(p.x - q.x, p.z - q.z) < COLUMN * 1.1) pairs.push([q, p, lerp(0.07, 0.36, smooth(-13, -9, uOf(q)))]); }
      for (let k = 0, again = true; again && k < 80; k++) { again = false; for (const [q, p, most] of pairs) if (q.y > p.y + most + 1e-6) { q.y = p.y + most; again = true; } }
      causeTip = { x: tip.x, y: tip.y, z: tip.z };
    }
    if (crag) causeCrag = { x: crag.x, y: crag.y, z: crag.z };
    // ground well under the tops, so that none of it shows between them
    stampDisc(heights, c.x + c.ox * 10, c.z + c.oz * 10, 42, (x, z, h) => {
      let lid = 1e9, d = 1e9, y = 0;
      for (const q of columns) { const e = hyp(q.x - x, q.z - z); if (e < 2.05) lid = Math.min(lid, q.y - 0.45); if (e < d) { d = e; y = q.y; } }
      // and the ground beside it slopes down to meet it
      const u = (x - c.x) * c.ox + (z - c.z) * c.oz;
      if (lid > 1e8 && u > -11) lid = Math.max(y, 0) - 0.2 + (d - 2) * 0.32;
      return Math.min(h, lerp(lid, h, near01(onPath, x, z)));
    });
    // no undercut banks on the sand to either side
    for (let k = 0; k < 5; k++) stampDisc(heights, c.x, c.z, 46, (x, z, h, d) => {
      if (h > 4 || h < -5) return h;
      let sum = 0;
      for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) sum += heightAt(x + a, z + b);
      return lerp(Math.min(sum / 4, h + 0.1), h, Math.max(smooth(38, 46, d), near01(onPath, x, z)));
    });
  }

  // ---- a sea cave, where the cliff stands straight out of deep water ------------------------------------
  // The land keeps its shape: the cliff is only drawn open (cave.ts), and heightAt answers for whoever is asking (floorAt).
  {
    let best: CavePlan | undefined, cost = Infinity;
    const hand = rng('cavern')() < 0.5 ? -1 : 1, trails = routes.flatMap((q) => q.points);
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * TAU, c = Math.cos(a), s = Math.sin(a);
      let R = 640;
      while (R > 150 && heightAt(c * R, s * R) < 0) R -= 1;
      const x = c * R, z = s * R;
      if (R <= 150 || R > 625 || !deck || hyp(x - deck.x, z - deck.z) < 440) continue;
      if (hyp(x - stack.x, z - stack.z) < 165 || hyp(x - head.x, z - head.z) < 105) continue;
      if (cause && hyp(x - cause.x, z - cause.z) < 90) continue;
      for (const t of [-0.5, -0.25, 0, 0.25, 0.5]) {
        const p: CavePlan = { x, z, s: -Math.cos(a + t), c: -Math.sin(a + t), hand, lid: 0, lip: 0 };
        const H = (u: number, w: number) => { const q = fromCave(p, u, w); return heightAt(q.x, q.z); };
        let ok = true, face = 0, low = 99;
        for (let u = 2; u < 11 && !face; u++) if (H(u, 0) > 9.5) face = u;
        if (!face || face > 9) continue;
        // a face that stands square to the way in, or the mouth is cut slantwise and one side of it runs out in a blade
        const meet = [-6.5, -3.2, 3.2, 6.5].map((w) => { let u = -7; while (u < 16 && H(u, w) < 4) u += 0.5; return u; }), skew = Math.max(...meet) - Math.min(...meet);
        if (skew > 6) continue;
        for (let u = -8; u > -60 && ok; u -= 3) for (let w = -8; w <= 8; w += 4) if (H(u, w) > -2) { ok = false; break; } // reefs in the way
        for (let u = face + 3; u < 45 && ok; u += 3) for (let w = -15; w <= 15; w += 3) {
          if (u < 16 ? Math.abs(w) > 8 : hyp(u - CAVE.u, w) > 16.5) continue;
          low = Math.min(low, H(u, w) - (u < 16 ? 0 : 3));
          if (low < 12) { ok = false; break; }
        }
        if (!ok) continue;
        const h = fromCave(p, CAVE.holeU, CAVE.holeW), top = heightAt(h.x, h.z);
        if (top < 17.5 || !clearOf(h.x, h.z, 14)) continue;
        let way = 1e9;
        for (const q of trails) way = Math.min(way, hyp(q.x - h.x, q.z - h.z));
        if (way < 30 || (tomb && hyp(tomb.x - x, tomb.z - z) < 120)) continue;
        const v = Math.max(0, top - 21) + 0.02 * hyp(x - deck.x, z - deck.z) + 0.4 * face + 1.6 * skew + 1.5 * Math.abs(t) + Math.max(0, 60 - way) * 0.1;
        if (v < cost) { cost = v; best = p; }
      }
    }
    if (best) {
      // the roof has fallen in at one place: a funnel in the turf, down to where the rock is thin
      const p = best, h = fromCave(p, CAVE.holeU, CAVE.holeW), top = heightAt(h.x, h.z), lid = Math.min(top, CAVE.roof + 5), lip = CAVE.hole + 0.8 + Math.max(0, top - lid) / 1.35;
      if (top > lid + 0.3) stampDisc(heights, h.x, h.z, 16, (x, z, y, d) => Math.min(y, lid + Math.max(0, d - CAVE.hole - 0.8 - 0.7 * nC.at(x * 0.2, z * 0.2)) * 1.35));
      cave = p; p.lid = lid; p.lip = lip;
      used.push({ x: h.x, z: h.z, r: lip + 3 });
    }
  }

  // ---- final heights for everything placed before the last digging ------------------------------------
  const settle = (p: P3) => { p.y = heightAt(p.x, p.z); };
  for (const q of routes) q.points.forEach(settle);
  for (const l of lights) settle(l.position);
  for (const b of braziers) { settle(b.position); b.bowl.y = heightAt(b.bowl.x, b.bowl.z) + (b.plain ? 0.35 : 0.95); }
  for (const s of shards) settle(s.position);
  for (const q of ruins) settle(q.position);
  if (field) settle(field.position);
  if (alley) settle(alley.position);

  const chimes: PSites['chimes'] = [];
  const chYaw = faceTo(chime, isle);
  for (let k = 0; k < 4; k++) {
    // an open arc, so the way down to the sea stays clear between them
    const a = chYaw + [-1.95, -0.72, 0.72, 1.95][k], R = 7.2;
    const x = chime.x + Math.sin(a) * R, z = chime.z + Math.cos(a) * R;
    const pos = p3(chime.x + Math.sin(a) * (R - 1.7), chime.z + Math.cos(a) * (R - 1.7));
    chimes.push({ position: pos, yaw: a, top: { x, y: heightAt(x, z) + [2.9, 2.3, 2.6, 3.3][k], z } });
  }

  // ---- knife edges ----------------------------------------------------------------------
  // A crest one cell wide that runs across the grain of the triangles would be drawn as a row of spikes. Bring up the
  // higher of the two cells beside each step of it, and the crest is whole.
  // Beside the trails, where she sees it close, wind and frost have worn the fin down and rounded it first.
  {
    const near = new Uint8Array(N * N);
    for (const w of routes) for (const p of w.points) {
      const ci = Math.round((p.x + HALF) / CELL), cj = Math.round((p.z + HALF) / CELL);
      for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) if (i * i + j * j < 400 && ci + i > 1 && ci + i < N - 2 && cj + j > 1 && cj + j < N - 2) near[(cj + j) * N + ci + i] = 1;
    }
    const fins: number[] = [];
    for (let o = 0; o < N * N; o++) if (near[o] && heights[o] > 12 && onPath[o] <= 0.02) fins.push(o);
    const cut = new Float32Array(fins.length);
    for (let it = 0; it < 6; it++) {
      fins.forEach((o, k) => {
        const h = heights, m = (h[o - 1] + h[o + 1] + h[o - N] + h[o + N]) * 0.17 + (h[o - N - 1] + h[o - N + 1] + h[o + N - 1] + h[o + N + 1]) * 0.08;
        cut[k] = Math.max(0, h[o] - m - 0.35) * 0.7;
      });
      fins.forEach((o, k) => { heights[o] -= cut[k]; });
    }
  }
  for (let j = 1; j < N - 2; j++) for (let i = 1; i < N - 2; i++) {
    const o = j * N + i, a = heights[o], b = heights[o + N + 1];
    if (a < 6 || b < 6) continue;
    const e = heights[o + 1], f = heights[o + N], gap = Math.min(a, b) - Math.max(e, f);
    if (gap < 0.3) continue;
    const at = e > f ? o + 1 : o + N, x = -HALF + (at % N) * CELL, z = -HALF + Math.floor(at / N) * CELL;
    if (sampleTri(onPath, N, CELL, x, z) > 0.02) continue;
    heights[at] = (a + b) / 2;
  }

  // ---- ground cover masks ---------------------------------------------------------------
  const low = new Float32Array(M * M), yards = ruins.filter((q) => q.kind === 'pub' || q.kind === 'croft'), cut = ruins.find((q) => q.kind === 'bog'), hamlet = ruins.find((q) => q.kind === 'village');
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) low[j * M + i] = heights[j * 2 * N + i * 2];
  const blur = boxBlur(boxBlur(low, M, 3), M, 3);
  const coverRow = (j: number) => { for (let i = 0; i < M; i++) {
    const o = j * M + i, h = low[o];
    const x = -HALF + i * MC, z = -HALF + j * MC;
    const n1 = nB.fbm(x * 0.0115 + 60, z * 0.0115, 3), n2 = nC.at(x * 0.045, z * 0.045);
    const dm = hyp(x - moor.x, z - moor.z);
    const wild = 0.42 * (1 - smooth(60, 230, dm)) + smooth(45, 95, h) * 0.45;
    splat[o * 4 + 1] = 255 * clamp(smooth(-0.02, 0.4, n1 * 0.9 + n2 * 0.2 - 0.16 + wild), 0, 1);
    if (h + n2 * 0.9 < 5.4) { // higher than that there is no sand
      const c = Math.atan2(z, x), cl = cliffAt(Math.cos(c), Math.sin(c));
      splat[o * 4 + 2] = 255 * clamp(smooth(5.4 - cl * 2.5, 2.3 - cl, h + n2 * 0.9), 0, 1);
    } else splat[o * 4 + 2] = 0;
    for (const q of yards) {
      const dx = x - q.position.x, dz = z - q.position.z; if (dx * dx + dz * dz > 400) continue;
      const s = Math.sin(q.yaw), k = Math.cos(q.yaw), a = dx * k - dz * s, f = dx * s + dz * k;
      // trodden earth before the door
      splat[o * 4] = Math.max(splat[o * 4], 255 * 0.47 * smooth(1, 0.55, hyp(a / 7.5, (f - 4.6) / 3.8) + n2 * 0.12));
    }
    if (hamlet && Math.abs(x - hamlet.position.x) < 34 && Math.abs(z - hamlet.position.z) < 34) {
      const dx = x - hamlet.position.x, dz = z - hamlet.position.z, s = Math.sin(hamlet.yaw), k = Math.cos(hamlet.yaw), a = dx * k - dz * s, f = dx * s + dz * k;
      splat[o * 4] = Math.max(splat[o * 4], 255 * 0.45 * smooth(1, 0.5, hyp(a / 9, (f - 5.4) / 4.2) + n2 * 0.25));
      splat[o * 4 + 1] *= smooth(14, 22, hyp(a, f));
      splat[o * 4 + 2] *= smooth(20, 33, hyp(a, f) + n2 * 6); // down on the shore they still built on turf, never on open sand
    }
    if (field) splat[o * 4 + 1] *= smooth(-1, 8, fieldAt(x, z)); // grazed: no heather
    if (cut && Math.abs(x - cut.position.x) < 12 && Math.abs(z - cut.position.z) < 12) {
      // bare peat where the turf has been cut
      const dx = x - cut.position.x, dz = z - cut.position.z, s = Math.sin(cut.yaw), k = Math.cos(cut.yaw), a = Math.abs(dx * k - dz * s), f = dx * s + dz * k;
      splat[o * 4] = Math.max(splat[o * 4], 255 * smooth(7, 5.6, a) * smooth(-3, -1.8, f) * smooth(5, 3.4, f));
    }
    if (cause && hyp(x - cause.x - cause.ox * 10, z - cause.z - cause.oz * 10) < 32) {
      const u = (x - cause.x) * cause.ox + (z - cause.z) * cause.oz, w = -(x - cause.x) * cause.oz + (z - cause.z) * cause.ox;
      if (u > -14 && u < 2 && heightAt(x, z) > 2 && [-4.5, 4.5].every((e) => paveAt(u, w + e) !== undefined && paveAt(u + Math.max(e, 0), w) !== undefined)) splat[o * 4] = 255; // nothing grows up between them
      if (u > -14) splat[o * 4 + 1] = 0;
    }
    if (tomb) {
      // bare earth within, close turf round about
      const { u, w } = inTomb(x, z), d = hyp(u - TOMB.mound, w);
      if (d < 24) splat[o * 4 + 1] *= smooth(16, 24, d);
      if (d < TOMB.radius - 0.5) splat[o * 4] = d < TOMB.radius - 1.6 ? 255 : 255 * 0.46; // under the flags nothing grows
      splat[o * 4] = Math.max(splat[o * 4], 255 * 0.46 * smooth(4.6, 2.4, hyp((u + 3.4) * 0.8, w)));
    }
    if (lough) {
      // stones where the trail comes in, bare mud under the water, wet moss about it
      const d = loughAt(x, z);
      if (d < 14) {
        const a = Math.atan2(z - lough.z, x - lough.x), b = Math.abs(Math.atan2(Math.sin(a - lough.beach), Math.cos(a - lough.beach)));
        splat[o * 4 + 1] *= smooth(3, 14, d);
        splat[o * 4] = Math.max(splat[o * 4], 255 * (d < -0.6 ? 1 : 0.95 * smooth(3.4 + n2 * 1.6, 1.2, d) * smooth(0.40, 0.26, b)));
      }
    }
    if (cave) { // bare rock in the funnel over the sea cave
      const { u, w } = toCave(cave, x, z), d = hyp(u - CAVE.holeU, w - CAVE.holeW);
      if (d < cave.lip + 7) splat[o * 4 + 1] *= smooth(cave.lip + 1, cave.lip + 7, d);
    }
    if (pitch) {
      // mown turf: no heather, no sand, and the trail stops at the rope
      const d = pitchAt(x, z), m = smooth(4, 12, d);
      if (m < 1) { splat[o * 4 + 1] *= m; splat[o * 4 + 2] *= m; if (d < 2) splat[o * 4] = 0; }
    }
    splat[o * 4 + 3] = clamp(128 + (h - blur[o]) * 26, 0, 255);
  } };
  for (let j = 0; j < M; j++) coverRow(j);

  if (alley) gravel(splat, alley);

  const strandAt = (x: number, z: number) => {
    const R = hyp(x, z), a = Math.atan2(x, z) - Math.atan2(land.x, land.z), h = heightAt(x, z);
    // the last forty-odd metres of sand before the water
    return h > 0 && h < 4.4 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 1.3 && heightAt(x + (x / R) * 46, z + (z / R) * 46) < 0.28;
  };
  const splatAt = (x: number, z: number, ch: number) => {
    const fx = clamp((x + HALF) / MC, 0, M - 1.001), fz = clamp((z + HALF) / MC, 0, M - 1.001);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = (j * M + i) * 4 + ch;
    return (lerp(lerp(splat[o], splat[o + 4], u), lerp(splat[o + M * 4], splat[o + M * 4 + 4], u), v)) / 255;
  };
  const normalAt = (x: number, z: number, out: P3 = { x: 0, y: 1, z: 0 }) => {
    const e = CELL;
    const nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e);
    const l = 1 / hyp(nx, 2 * e, nz);
    out.x = nx * l; out.y = 2 * e * l; out.z = nz * l;
    return out;
  };
  const tmp: P3 = { x: 0, y: 1, z: 0 };
  const slopeAt = (x: number, z: number) => 1 - normalAt(x, z, tmp).y;
  const biomeAt = (x: number, z: number): Biome => {
    const h = heightAt(x, z);
    if (h < 0) return h > -4 && hyp(x - (isle.x + chime.x) / 2, z - (isle.z + chime.z) / 2) < 95 ? 'seabed' : 'sea';
    const sl = slopeAt(x, z);
    if (sl > 0.4) return 'cliff';
    if (h > 100) return 'summit';
    if (sl > 0.24) return 'rock';
    if (splatAt(x, z, 2) > 0.5) return 'beach';
    return splatAt(x, z, 1) > 0.5 ? 'moor' : 'meadow';
  };

  return {
    heights, splat, heightAt: floorAt, pierAt, normalAt, slopeAt, biomeAt,
    pathAt: (x, z) => splatAt(x, z, 0),
    heathAt: (x, z) => splatAt(x, z, 1),
    sandAt: (x, z) => splatAt(x, z, 2),
    // whatever keeps off the pitch keeps off the alley too
    pitchAt: (x, z) => Math.min(pitchAt(x, z), alleyAt(alley, x, z) + 8.5), fieldAt, strandAt, loughAt: (x, z) => loughAt(x, z), lough,
    cave, below, floors, caveAt,
    sites: {
      // up the beach, turned a little toward the strand light so both it and the summit are in view
      landing: { position: p3(land.x, land.z), yaw: lerpAngle(faceTo(land, sum), faceTo(land, strand), 0.42) },
      lighthouses: lights, braziers, pages: ruins.slice(0, 10).map((q) => pageSpot(q, heightAt)), shards, chimes,
      launch: { position: p3(launchP.x, launchP.z), yaw: faceTo(launchP, stack) },
      paths: routes, pitch, field, alley,
      causeway: cause && { position: p3(cause.x - cause.ox * 16, cause.z - cause.oz * 16), yaw: Math.atan2(cause.ox, cause.oz), tip: causeTip!, crag: causeCrag! },
      tomb: tomb && { position: p3(tomb.x - tomb.s * 4.5, tomb.z - tomb.c * 4.5), yaw: Math.atan2(tomb.s, tomb.c), chamber: p3(tomb.x + tomb.s * TOMB.middle, tomb.z + tomb.c * TOMB.middle) },
      lough: lough && (() => {
        const l = lough, R = l.r * 0.9, s = { x: l.x + Math.cos(l.beach) * l.r, z: l.z + Math.sin(l.beach) * l.r };
        let d = 0; while (loughAt(s.x + Math.cos(l.beach) * d, s.z + Math.sin(l.beach) * d) < 1.3) d += 0.2;
        while (loughAt(s.x + Math.cos(l.beach) * d, s.z + Math.sin(l.beach) * d) > 1.5) d -= 0.2;
        return { centre: { x: l.x, y: l.level, z: l.z }, radius: R, level: l.level, shore: { position: p3(s.x + Math.cos(l.beach) * d, s.z + Math.sin(l.beach) * d), yaw: Math.atan2(-Math.cos(l.beach), -Math.sin(l.beach)) }, fall: l.fall[l.fall.length - 1] };
      })(),
      cave: cave && (() => {
        const at = (u: number, w = 0) => { const q = fromCave(cave!, u, w); return { x: q.x, y: 0, z: q.z }; }, yaw = Math.atan2(cave.s, cave.c), b = at(37.2);
        b.y = bedAt(37.2, 0);
        return { mouth: { position: at(0), yaw }, middle: at(25.5), beach: { position: b, yaw }, radius: 7.5, level: 0 };
      })(),
      cottage: yard && { position: p3(yard.position.x + Math.sin(yard.yaw) * 6.4, yard.position.z + Math.cos(yard.yaw) * 6.4), yaw: yard.yaw },
    },
    ruins, stack, islet: isle, columns, tomb,
  };
}

/** Where the page lies, in the place's own frame: x right, z forward (metres), then the way the reader faces. */
const PAGE_AT: Partial<Record<RuinKind, [number, number, number]>> = {
  slip: [0, 1.7, Math.PI], lightyard: [0, 1.6, Math.PI], sheepfold: [0, 0, Math.PI], chapel: [0, -1.5, Math.PI],
  bench: [0, 1.5, Math.PI], hermitage: [0, 4.6, Math.PI], stern: [0, 1.9, Math.PI], village: [0, 3.2, Math.PI],
  doorframe: [0, 2.0, Math.PI], cairn: [0, -2.6, 0],
};
function pageSpot(q: Ruin, hAt: (x: number, z: number) => number): PSpot {
  const [a, b, w] = PAGE_AT[q.kind]!, c = Math.cos(q.yaw), s = Math.sin(q.yaw);
  const x = q.position.x + a * c + b * s, z = q.position.z - a * s + b * c;
  return { position: { x, y: hAt(x, z), z }, yaw: q.yaw + w };
}
function lerpAngle(a: number, b: number, t: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}
/** Contract: a point every 4 to 8 m */
function thin(p: P3[]) {
  const o = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const q = o[o.length - 1], e = p[p.length - 1];
    if (hyp(p[i].x - q.x, p[i].z - q.z) >= 4.6 && hyp(p[i].x - e.x, p[i].z - e.z) >= 2.5) o.push(p[i]);
  }
  o.push(p[p.length - 1]);
  return o;
}

// ------------------------------------------------------------------ the handball alley (built by src/alley)
// Out here and not in createIsland, which is as long as the engine will still speed up: any longer and an island takes half as long again.

/** Metres outside the ground the alley needs: the court, its walls and the gravel behind it */
function alleyAt(alley: PSpot | undefined, x: number, z: number) {
  if (!alley) return 1e3;
  const dx = x - alley.position.x, dz = z - alley.position.z, s = Math.sin(alley.yaw), k = Math.cos(alley.yaw);
  return Math.max(Math.abs(dx * s + dz * k + 2.5) - 10, Math.abs(dx * k - dz * s) - 4.6);
}
/** Finds the most level free ground handy for the village, and levels it. */
function layAlley(
  heights: Float32Array, onPath: Float32Array, village: Ruin | undefined, heightAt: (x: number, z: number) => number,
  clearOf: (x: number, z: number, rad: number) => boolean, toPath: (x: number, z: number) => number,
): PSpot | undefined {
  if (!village) return undefined;
  let bv = -1e9, best: { x: number; z: number; yaw: number } | undefined;
  for (const reach of [95, 170, 330]) {
    for (let cz = -reach; cz <= reach; cz += 6) for (let cx = -reach; cx <= reach; cx += 6) {
      const x = village.position.x + cx, z = village.position.z + cz, d = hyp(cx, cz);
      if (d > reach || -d * 0.09 < bv || heightAt(x, z) < 5 || near01(onPath, x, z) > 0 || !clearOf(x, z, 13)) continue;
      const near = toPath(x, z);
      if (near < 9) continue;
      for (let e = 0; e < 16; e++) {
        const yaw = (e / 8) * Math.PI, s = Math.sin(yaw), c = Math.cos(yaw); let lo = 1e9, hi = -1e9, ok = true;
        for (let f = -12.5; f <= 7.6 && ok; f += 4) for (let a = -4.6; a <= 4.7; a += 4.6) {
          const X = x + c * a + s * f, Z = z - s * a + c * f, y = heightAt(X, Z);
          lo = Math.min(lo, y); hi = Math.max(hi, y);
          // no better than one already found, or a trail runs there
          if (hi - lo > 5.5 || -(hi - lo) * 5 - d * 0.09 < bv || near01(onPath, X, Z) > 0) { ok = false; break; }
        }
        // level, handy for the village and the trail
        const v = -(hi - lo) * 5 - d * 0.09 - Math.max(0, near - 14) * 0.12;
        if (ok && v > bv) { bv = v; best = { x, z, yaw }; }
      }
    }
    if (best) break;
  }
  if (!best) return undefined;
  const alley = { position: { x: best.x, y: 0, z: best.z }, yaw: best.yaw }, s = Math.sin(best.yaw), c = Math.cos(best.yaw); let sum = 0, n = 0;
  for (let f = -12; f <= 7; f += 2) for (let i = -4; i <= 4; i += 2) { sum += heightAt(best.x + c * i + s * f, best.z - s * i + c * f); n++; }
  const y = (alley.position.y = sum / n);
  stampDisc(heights, best.x, best.z, 26, (x, z, h) => { const d = alleyAt(alley, x, z); return d < 9 ? lerp(y, h, Math.max(smooth(1.5, 9, d), near01(onPath, x, z))) : h; });
  return alley;
}
/** Gravel, with nothing growing up through the floor */
function gravel(splat: Uint8Array | Uint8ClampedArray, alley: PSpot) {
  const i0 = Math.round((alley.position.x + HALF) / MC), j0 = Math.round((alley.position.z + HALF) / MC), k = Math.ceil(20 / MC);
  for (let j = j0 - k; j <= j0 + k; j++) for (let i = i0 - k; i <= i0 + k; i++) {
    const o = (j * M + i) * 4, d = alleyAt(alley, -HALF + i * MC, -HALF + j * MC);
    if (d < 5) { splat[o + 1] *= smooth(0, 5, d); splat[o] = Math.max(splat[o], 255 * smooth(1.2, -0.4, d + 0.4 * Math.sin(i * 1.7) * Math.cos(j * 2.3))); }
  }
}

// ------------------------------------------------------------------ helpers

function sampleGrid(h: Float32Array, n: number, cell: number, x: number, z: number) {
  const fx = clamp((x + HALF) / cell, 0, n - 1.001), fz = clamp((z + HALF) / cell, 0, n - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * n + i;
  return lerp(lerp(h[o], h[o + 1], u), lerp(h[o + n], h[o + n + 1], u), v);
}

/** Exactly the surface the nearest terrain mesh draws (same triangle split). */
function sampleTri(h: Float32Array, n: number, cell: number, x: number, z: number) {
  const fx = (x + HALF) / cell, fz = (z + HALF) / cell;
  if (!(fx >= 0 && fz >= 0 && fx < n - 1 && fz < n - 1)) return -42;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * n + i;
  const a = h[o], b = h[o + 1], c = h[o + n], d = h[o + n + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

function prominence(hAt: (x: number, z: number) => number, x: number, z: number) {
  let s = 0;
  for (let k = 0; k < 8; k++) s += hAt(x + 45 * Math.cos((k * Math.PI) / 4), z + 45 * Math.sin((k * Math.PI) / 4));
  return hAt(x, z) - s / 8;
}

function upsample(src: Float32Array, m: number, dst: Float32Array, n: number) {
  // Catmull-Rom to exactly double resolution
  const at = (i: number, j: number) => src[clamp(j, 0, m - 1) * m + clamp(i, 0, m - 1)];
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) dst[j * 2 * n + i * 2] = at(i, j);
  for (let j = 0; j < m; j++) for (let i = 0; i < m - 1; i++)
    dst[j * 2 * n + i * 2 + 1] = (9 * (at(i, j) + at(i + 1, j)) - at(i - 1, j) - at(i + 2, j)) / 16;
  for (let j = 0; j < m - 1; j++) {
    const j0 = Math.max(0, j - 1) * 2 * n, j1 = j * 2 * n, j2 = (j + 1) * 2 * n, j3 = Math.min(m - 1, j + 2) * 2 * n;
    const o = (j * 2 + 1) * n;
    for (let i = 0; i < n; i++) dst[o + i] = (9 * (dst[j1 + i] + dst[j2 + i]) - dst[j0 + i] - dst[j3 + i]) / 16;
  }
}

/** How deep the lough is to walk in */
const KNEE = 0.47;
/** Height of the pier's paving */
export const DECK = 1.62;
function stampDisc(h: Float32Array, cx: number, cz: number, rad: number, f: (x: number, z: number, h: number, d: number) => number) {
  const i0 = Math.max(0, Math.floor((cx - rad + HALF) / CELL)), i1 = Math.min(N - 1, Math.ceil((cx + rad + HALF) / CELL));
  const j0 = Math.max(0, Math.floor((cz - rad + HALF) / CELL)), j1 = Math.min(N - 1, Math.ceil((cz + rad + HALF) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = -HALF + i * CELL, z = -HALF + j * CELL, d = hyp(x - cx, z - cz);
    if (d < rad) h[j * N + i] = f(x, z, h[j * N + i], d);
  }
}
function flatten(h: Float32Array, x: number, z: number, r0: number, r1: number, y: number) {
  stampDisc(h, x, z, r1, (_x, _z, old, d) => lerp(y, old, smooth(r0, r1, d)));
}
/** Pull the ground toward its local plane: levels a site but keeps its lie. */
function soften(h: Float32Array, x: number, z: number, r0: number, r1: number, k: number, keep: Float32Array) {
  let sy = 0, sxx = 0, sxy = 0, szy = 0, n = 0;
  stampDisc(h, x, z, r0, (px, pz, old) => {
    const dx = px - x, dz = pz - z;
    sy += old; sxx += dx * dx; sxy += dx * old; szy += dz * old; n++;
    return old;
  });
  const y = sy / n, gx = clamp(sxy / sxx, -0.16, 0.16), gz = clamp(szy / sxx, -0.16, 0.16);
  stampDisc(h, x, z, r1, (px, pz, old, d) =>
    lerp(old, y + gx * (px - x) + gz * (pz - z), k * (1 - smooth(r0, r1, d)) * (1 - near01(keep, px, pz))));
}
/** Level a small spot without moving any path that is already there. */
function softenKeep(h: Float32Array, keep: Float32Array, x: number, z: number, r0: number, r1: number, y: number) {
  stampDisc(h, x, z, r1, (px, pz, old, d) => lerp(old, y, (1 - smooth(r0, r1, d)) * (1 - near01(keep, px, pz))));
}
/** Where a trail is still too steep (tight switchbacks), wear the ground down around it. */
function easeSteep(h: Float32Array, line: P3[]) {
  for (let it = 0; it < 32; it++) {
    let bad = 0;
    for (let k = 1; k < line.length; k++) for (let t = 0; t < 1; t += 0.2) {
      const x = lerp(line[k - 1].x, line[k].x, t), z = lerp(line[k - 1].z, line[k].z, t), e = CELL;
      const gx = sampleTri(h, N, CELL, x + e, z) - sampleTri(h, N, CELL, x - e, z);
      const gz = sampleTri(h, N, CELL, x, z + e) - sampleTri(h, N, CELL, x, z - e);
      if (hyp(gx, gz) / (2 * e) < 0.57) continue;
      bad++;
      let s = 0, n = 0;
      stampDisc(h, x, z, 4.6, (_x, _z, old) => { s += old; n++; return old; });
      const mean = s / n;
      stampDisc(h, x, z, 4.6, (px, pz, old, d) => {
        // toward the average plane along the trail, not flat
        const tx = line[k].x - line[k - 1].x, tz = line[k].z - line[k - 1].z, l = hyp(tx, tz) || 1;
        const g = clamp((line[k].y - line[k - 1].y) / l, -0.47, 0.47);
        const y = mean + g * (((px - x) * tx + (pz - z) * tz) / l);
        return lerp(old, y, 0.3 * (1 - smooth(1.5, 4.6, d)));
      });
    }
    if (!bad) break;
  }
}
/** 1 on a path, fading to 0 about three cells away */
function near01(keep: Float32Array, x: number, z: number) {
  let m = 0;
  for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
    if (sampleTri(keep, N, CELL, x + a * CELL, z + b * CELL) > 0.5) m = Math.max(m, 1 - (Math.max(Math.abs(a), Math.abs(b)) - 1) / 3);
  }
  return Math.min(1, m);
}

function stampPath(h: Float32Array | null, splat: Uint8Array | null, pts: P3[], core: number, fall: number) {
  // Distance field to the polyline over the touched cells, then one blend per cell
  const stamp = (n: number, cell: number, reach: number, put: (o: number, d: number, y: number) => void) => {
    // nearby legs share the height by closeness, so switchback corners stay smooth
    const best = new Map<number, [number, number, number]>();
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-6;
      const i0 = Math.floor((Math.min(a.x, b.x) - reach + HALF) / cell), i1 = Math.ceil((Math.max(a.x, b.x) + reach + HALF) / cell);
      const j0 = Math.floor((Math.min(a.z, b.z) - reach + HALF) / cell), j1 = Math.ceil((Math.max(a.z, b.z) + reach + HALF) / cell);
      for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
        const px = -HALF + i * cell - a.x, pz = -HALF + j * cell - a.z;
        const t = clamp((px * dx + pz * dz) / l2, 0, 1);
        const d = hyp(px - dx * t, pz - dz * t);
        if (d > reach) continue;
        const o = j * n + i, q = best.get(o);
        const w = 1 / (d + 0.35) ** 4, y = a.y + (b.y - a.y) * t;
        if (!q) best.set(o, [d, w, w * y]);
        else { q[0] = Math.min(q[0], d); q[1] += w; q[2] += w * y; }
      }
    }
    best.forEach((q, o) => put(o, q[0], q[2] / q[1]));
  };
  if (h) stamp(N, CELL, core + fall, (o, d, y) => { h[o] = lerp(y, h[o], smooth(core, core + fall, d)); });
  if (splat) stamp(M, MC, core + 2.2, (o, d) => {
    splat[o * 4] = Math.max(splat[o * 4], 255 * (1 - smooth(core * 0.35, core + 2.2, d)));
  });
}

function boxBlur(a: Float32Array, n: number, r: number) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length), w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += a[j * n + clamp(i, 0, n - 1)];
    for (let i = 0; i < n; i++) {
      t[j * n + i] = s * w;
      s += a[j * n + Math.min(n - 1, i + r + 1)] - a[j * n + Math.max(0, i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += t[clamp(j, 0, n - 1) * n + i];
    for (let j = 0; j < n; j++) {
      o[j * n + i] = s * w;
      s += t[Math.min(n - 1, j + r + 1) * n + i] - t[Math.max(0, j - r) * n + i];
    }
  }
  return o;
}

/** Droplet erosion: cuts gullies and lays down fans. */
function erode(h: Float32Array, n: number, rand: Rand, drops: number) {
  for (let q = 0; q < drops; q++) {
    let x = 2 + rand() * (n - 5), y = 2 + rand() * (n - 5);
    if (h[(y | 0) * n + (x | 0)] < 2) continue;
    let dx = 0, dy = 0, speed = 1, water = 1, sed = 0;
    for (let life = 0; life < 34; life++) {
      const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * n + i;
      const a = h[o], b = h[o + 1], c = h[o + n], d = h[o + n + 1];
      const gx = (b - a) * (1 - v) + (d - c) * v, gy = (c - a) * (1 - u) + (d - b) * u;
      const h0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
      dx = dx * 0.12 - gx * 0.88; dy = dy * 0.12 - gy * 0.88;
      const l = hyp(dx, dy);
      if (l < 1e-5) break;
      dx /= l; dy /= l;
      const nx = x + dx, ny = y + dy;
      if (nx < 1 || ny < 1 || nx >= n - 2 || ny >= n - 2) break;
      const dh = sampleRaw(h, n, nx, ny) - h0;
      const cap = Math.max(-dh, 0.02) * speed * water * 3.2;
      if (sed > cap || dh > 0) {
        const dep = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3;
        sed -= dep;
        h[o] += dep * (1 - u) * (1 - v); h[o + 1] += dep * u * (1 - v);
        h[o + n] += dep * (1 - u) * v; h[o + n + 1] += dep * u * v;
      } else {
        const er = Math.min((cap - sed) * 0.22, -dh);
        // spread over a 3x3 patch so channels are not one cell wide
        for (let jj = -1; jj <= 1; jj++) for (let ii = -1; ii <= 1; ii++) {
          const w = ii === 0 && jj === 0 ? 0.28 : ii === 0 || jj === 0 ? 0.12 : 0.06;
          h[o + jj * n + ii] -= er * w;
        }
        sed += er;
      }
      speed = Math.min(6, Math.sqrt(Math.max(0, speed * speed - dh * 1.6)));
      water *= 0.975;
      x = nx; y = ny;
      if (h[(y | 0) * n + (x | 0)] < -3) break;
    }
  }
}
function sampleRaw(h: Float32Array, n: number, x: number, y: number) {
  const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * n + i;
  return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + n] * (1 - u) + h[o + n + 1] * u) * v;
}
/** Knock single-cell spikes and pits off, leave real cliffs alone. */
function thermal(h: Float32Array, n: number, cell: number, its: number) {
  for (let t = 0; t < its; t++) for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const o = j * n + i;
    const avg = (h[o - 1] + h[o + 1] + h[o - n] + h[o + n]) / 4;
    const e = h[o] - avg;
    if (Math.abs(e) > cell * 0.35) h[o] -= e * 0.4;
    else h[o] -= e * 0.08;
  }
}

type P2 = { x: number; z: number };
/** The gentlest, smoothest 80 by 50 m of open ground, near a trail. On its own because the maker is too big for a browser to speed up. */
function fairField(open: Uint8Array, G: number, R: number, trail: P2[], heightAt: (x: number, z: number) => number) {
  const W = R * 2 + 1;
  let bv = -1e9, best: { x: number; z: number; yaw: number } | undefined;
  const Y: number[] = [];
  for (let cz = -380; cz <= 380; cz += 10) for (let cx = -380; cx <= 380; cx += 10) {
    if (!open[Math.round(cz / G + R) * W + Math.round(cx / G + R)]) continue;
    for (let e = 0; e < 16; e++) {
      const yaw = (e / 16) * Math.PI * 2, s = Math.sin(yaw), c = Math.cos(yaw);
      let n = 0, sy = 0, sa = 0, sb = 0, ii = 0, jj = 0, ok = true;
      // most fields fail at a corner or an end, so those are asked first
      for (let k = 0; k < 6 && ok; k++) {
        const i = (k % 2) * 50 - 25, j = (k >> 1) * 40 - 40;
        ok = open[Math.round((cz - s * i + c * j) / G + R) * W + Math.round((cx + c * i + s * j) / G + R)] === 1;
      }
      Y.length = 0;
      for (let j = -40; j <= 40 && ok; j += 5) for (let i = -25; i <= 25; i += 5) {
        const X = cx + c * i + s * j, Z = cz - s * i + c * j;
        if (!open[Math.round(Z / G + R) * W + Math.round(X / G + R)]) { ok = false; break; }
        if ((i + 25) % 10 || (j + 40) % 10) continue;
        const h = heightAt(X, Z); Y.push(i, j, h); n++; sy += h; sa += i * h; sb += j * h; ii += i * i; jj += j * j;
      }
      if (!ok) continue;
      const m = sy / n, a = sa / ii, b = sb / jj, x = cx - s * 34, z = cz - c * 34; let res = 0, d = 1e9;
      for (let q = 0; q < Y.length; q += 3) res += Math.abs(Y[q + 2] - m - a * Y[q] - b * Y[q + 1]) / n;
      const lie = -hyp(a, b) * 45 - res * 5;
      // too steep or too rough to beat the best so far, however near the trail it is
      if (lie <= bv) continue;
      for (const p of trail) d = Math.min(d, hyp(p.x - x, p.z - z));
      const v = lie - Math.max(0, d - 14) * 0.12;
      if (v > bv) { bv = v; best = { x, z, yaw }; }
    }
  }
  return best;
}
/** Cheapest walk from a to b: hates steep ground and water, likes trails that exist. */
function dijkstra(hAt: (x: number, z: number) => number, g: number, gc: number, from: P2, to: P2, trail: (x: number, z: number) => boolean, blocked: (x: number, z: number) => boolean): P2[] {
  const sx = from.x, sz = from.z;
  const H = new Float32Array(g * g), T = new Uint8Array(g * g);
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
    const x = -HALF + i * gc, z = -HALF + j * gc;
    H[j * g + i] = hAt(x, z);
    T[j * g + i] = blocked(x, z) ? 2 : trail(x, z) ? 1 : 0;
  }
  const cost = new Float32Array(g * g).fill(1e12), prev = new Int32Array(g * g).fill(-1);
  const idx = (x: number, z: number) =>
    clamp(Math.round((z + HALF) / gc), 0, g - 1) * g + clamp(Math.round((x + HALF) / gc), 0, g - 1);
  const start = idx(sx, sz), goal = idx(to.x, to.z);
  // binary heap of [cost, node]
  const hc: number[] = [0], hn: number[] = [start];
  cost[start] = 0;
  const nb: [number, number, number][] = [];
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
    if ((a || b) && (Math.abs(a) === 1 || Math.abs(b) === 1)) nb.push([a, b, hyp(a, b) * gc]);
  }
  while (hc.length) {
    const c = hc[0], o = hn[0], lc = hc.pop()!, ln = hn.pop()!;
    if (hc.length) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= hc.length) break;
        if (k + 1 < hc.length && hc[k + 1] < hc[k]) k++;
        if (hc[k] >= lc) break;
        hc[i] = hc[k]; hn[i] = hn[k]; i = k;
      }
      hc[i] = lc; hn[i] = ln;
    }
    if (o === goal) break;
    if (c > cost[o]) continue;
    const i = o % g, j = (o / g) | 0;
    for (const [a, b, len] of nb) {
      const x = i + a, y = j + b;
      if (x < 1 || y < 1 || x >= g - 1 || y >= g - 1) continue;
      const q = y * g + x, sl = Math.abs(H[q] - H[o]) / len;
      let w = len * (1 + sl * sl * 16);
      if (sl > 0.33) w += len * 60 * (sl - 0.33);
      if (T[q] === 1 && T[o] === 1) w = len * 0.55;
      if (T[q] === 2) w += len * 30;
      if (H[q] < 1.0) w += len * (H[q] < -0.5 ? 60 : 7);
      const nc = c + w;
      if (nc < cost[q]) {
        cost[q] = nc; prev[q] = o;
        let k = hc.length;
        hc.push(nc); hn.push(q);
        while (k > 0) {
          const p = (k - 1) >> 1;
          if (hc[p] <= nc) break;
          hc[k] = hc[p]; hn[k] = hn[p]; k = p;
        }
        hc[k] = nc; hn[k] = q;
      }
    }
  }
  const out: P2[] = [{ x: to.x, z: to.z }];
  let o = prev[goal];
  while (o >= 0 && o !== start) {
    out.push({ x: -HALF + (o % g) * gc, z: -HALF + ((o / g) | 0) * gc });
    o = prev[o];
  }
  out.push({ x: sx, z: sz });
  return out.reverse();
}
function simplify(p: P2[]) {
  // average out the grid's zigzag
  let q = p;
  for (let k = 0; k < 3; k++) q = q.map((c, i) => (i === 0 || i === q.length - 1 ? c
    : { x: (q[i - 1].x + c.x * 2 + q[i + 1].x) / 4, z: (q[i - 1].z + c.z * 2 + q[i + 1].z) / 4 }));
  return q;
}
function chaikin(p: P2[]) {
  if (p.length < 3) return p;
  const o: P2[] = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    o.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
  }
  o.push(p[p.length - 1]);
  return o;
}
function resample(p: P2[], step: number) {
  const o: P2[] = [p[0]];
  let carry = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], l = hyp(b.x - a.x, b.z - a.z);
    let t = step - carry;
    while (t <= l) { o.push({ x: lerp(a.x, b.x, t / l), z: lerp(a.z, b.z, t / l) }); t += step; }
    carry = l - (t - step);
  }
  const e = p[p.length - 1], q = o[o.length - 1];
  if (hyp(e.x - q.x, e.z - q.z) > step * 0.4) o.push(e); else o[o.length - 1] = e;
  return o;
}
/** Math.hypot guards against overflow that no island can reach, and takes ten times as long */
function hyp(a: number, b: number, c = 0): number { return Math.sqrt(a * a + b * b + c * c); }
