import * as THREE from 'three';
import type { Ctx, GameState, Quality } from '../core/types';
import { ATM, LAND } from './glsl';
import { LANDTEX, TURF, type LandTextures } from './land';
import type { Rand } from './noise';

/**
 * Grass, heather and flowers. Each layer is one instanced draw whose plants are laid out by the
 * vertex shader on a grid that wraps around the camera, so the whole island is covered and
 * nothing is streamed or sorted on the CPU.
 */
interface Layer {
  /** Side of the square patch, metres */
  size: number;
  count: number;
  geo: THREE.BufferGeometry;
  kind: Kind;
  height: number;
  width: number;
  /** Distance at which plants reach full width. Nearer ones are drawn finer, so nothing reads as a shard. */
  thin: number;
  /** Plants nearer than this give way to the finer layer */
  inner?: number;
}
/** 0 grass, 1 heather from afar, 2 flowers, 3 heather close to, 4 clover, 5 pebbles and straw, 6 flowers close to */
type Kind = 0 | 1 | 2 | 3 | 4 | 5 | 6;

interface Uniforms { [k: string]: THREE.IUniform }

/** Blades in one plant. Each vertex: position = (side, up, blade random), aOff = (dx, dz, yaw, height). */
function tuft(blades: number, segs: number, spread: number, r: Rand): THREE.BufferGeometry {
  const pos: number[] = [], off: number[] = [], idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * spread, yaw = r() * 6.283, h = 0.65 + r() * 0.5, q = r(), base = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const sides = s === segs ? [0] : [-1, 1];
      for (const x of sides) { pos.push(x * (1 - t * 0.55), t, q); off.push(Math.cos(a) * d, Math.sin(a) * d, yaw, h); }
    }
    for (let s = 0; s < segs; s++) {
      const o = base + s * 2;
      if (s === segs - 1) idx.push(o, o + 1, o + 2); else idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 4));
  g.setIndex(idx);
  return g;
}

/** Heather from a few strides off, for small machines: leaning lozenges, widest above the middle, that crowd into a rounded clump instead of standing up as spikes. */
function clump(tufts: number, spread: number, r: Rand): THREE.BufferGeometry {
  const pos: number[] = [], off: number[] = [], idx: number[] = [];
  for (let b = 0; b < tufts; b++) {
    const a = (b / tufts) * 6.283 + r(), d = (0.35 + 0.65 * r()) * spread, yaw = r() * 6.283, h = 0.75 + r() * 0.4, q = r(), o = pos.length / 3;
    for (const [x, y] of [[0, 0], [1, 0.62], [-0.85, 0.70], [0.12, 1]]) { pos.push(x, y, q); off.push(Math.cos(a) * d, Math.sin(a) * d, yaw, h); }
    idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 4));
  g.setIndex(idx);
  return g;
}

/** A few stems with small bright heads, with a notch between the petals where they are all that is seen close to. For head vertices, up is above 1 and side/random hold the petal shape. */
function flower(stems: number, r: Rand, petals = false): THREE.BufferGeometry {
  const pos: number[] = [], off: number[] = [], idx: number[] = [];
  for (let b = 0; b < stems; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.22, yaw = r() * 6.283, h = 0.7 + r() * 0.5, o = pos.length / 3;
    const add = (x: number, y: number, z: number) => { pos.push(x, y, z); off.push(Math.cos(a) * d, Math.sin(a) * d, yaw, h); };
    add(-0.35, 0, 0); add(0.35, 0, 0); add(0, 1, 0);
    idx.push(o, o + 1, o + 2);
    // head: a shallow four-sided cup
    const c = o + 3;
    add(0, 2, 0);
    const rim = petals ? 15 : 5;
    for (let k = 0; k < rim; k++) { const q = (k / rim) * 6.2832, d = petals ? [0.48, 0.98, 1.02][k % 3] : 1; add(Math.cos(q) * d, 3, Math.sin(q) * d); }
    for (let k = 0; k < rim; k++) idx.push(c, c + 1 + k, c + 1 + ((k + 1) % rim));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 4));
  g.setIndex(idx);
  return g;
}

/** Collects vertices for the close-up plants, which also carry aBell = (corner x, corner y, size). */
class Sprig {
  pos: number[] = []; off: number[] = []; bell: number[] = []; idx: number[] = [];
  add(p: [number, number, number], o: [number, number, number, number], b: [number, number, number] = [0, 0, 0]) { this.pos.push(...p); this.off.push(...o); this.bell.push(...b); return this.pos.length / 3 - 1; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aOff', new THREE.Float32BufferAttribute(this.off, 4));
    g.setAttribute('aBell', new THREE.Float32BufferAttribute(this.bell, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/** A low bush: thin woody stems leaning out from the root, leaves below and small bells up the top half. */
function heather(stems: number, bells: number, r: Rand): THREE.BufferGeometry {
  const s = new Sprig();
  for (let b = 0; b < stems; b++) {
    const a = (b / stems) * 6.283 * 2.4 + r(), d = 0.03 + 0.17 * Math.sqrt((b + 0.5) / stems), o: [number, number, number, number] = [Math.cos(a) * d, Math.sin(a) * d, r() * 6.283, 1.12 - d * 2.2 + r() * 0.2], q = r();
    const i = s.add([-1, 0, q], o); s.add([1, 0, q], o); s.add([0, 1, q], o);
    s.idx.push(i, i + 1, i + 2);
    for (let k = 0; k < bells; k++) {
      const t = 0.30 + 0.72 * ((k + r() * 0.8) / bells), z = (0.75 + r() * 0.5) * (1.15 - 0.45 * t), sx = (k % 2 ? 1 : -1) * (0.5 + r() * 0.5), sy = r() * 0.6, j = s.pos.length / 3;
      s.add([0, t, q], o, [sx - 0.75, sy - 0.7, z]); s.add([0, t, q], o, [sx + 0.75, sy - 0.7, z]); s.add([0, t, q], o, [sx, sy + 0.95, z]);
      s.idx.push(j, j + 1, j + 2);
    }
  }
  return s.geometry();
}

/** Trefoils on short stalks, spread flat over the ground. */
function clover(n: number, r: Rand): THREE.BufferGeometry {
  const s = new Sprig();
  for (let b = 0; b < n; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.17, h = 0.5 + r() * 0.7, y0 = r() * 6.283, z = 0.75 + r() * 0.5;
    for (let k = 0; k < 3; k++) {
      const w = y0 + k * 2.094, o: [number, number, number, number] = [Math.cos(a) * d, Math.sin(a) * d, w, h], i = s.pos.length / 3;
      s.add([0, 1, 0], o, [0, 0, z]); s.add([0, 1, 1], o, [0.62, -0.42, z]); s.add([0, 1, 1], o, [0.95, 0, z]); s.add([0, 1, 1], o, [0.62, 0.42, z]);
      s.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
  }
  return s.geometry();
}

/** Two pebbles and a few dropped straws. */
function litter(r: Rand): THREE.BufferGeometry {
  const s = new Sprig();
  for (let b = 0; b < 2; b++) {
    const a = r() * 6.283, d = r() * 0.3, o: [number, number, number, number] = [Math.cos(a) * d, Math.sin(a) * d, r() * 6.283, 0], z = b ? 0.55 : 1, i = s.pos.length / 3, sq = 0.62 + r() * 0.3;
    s.add([0, 0.62, 0], o, [0.05, 0, z]);
    for (let k = 0; k < 6; k++) { const w = k * 1.047 + r() * 0.4, e = 0.8 + r() * 0.35; s.add([0, 0.36, 0], o, [Math.cos(w) * e * 0.72, Math.sin(w) * e * 0.72 * sq, z]); }
    for (let k = 0; k < 6; k++) { const w = k * 1.047 + r() * 0.3, e = 0.9 + r() * 0.3; s.add([0, -0.25, 0], o, [Math.cos(w) * e, Math.sin(w) * e * sq, z]); }
    for (let k = 0; k < 6; k++) { const n = (k + 1) % 6; s.idx.push(i, i + 1 + n, i + 1 + k, i + 1 + k, i + 1 + n, i + 7 + k, i + 1 + n, i + 7 + n, i + 7 + k); }
  }
  for (let b = 0; b < 5; b++) {
    const a = r() * 6.283, d = r() * 0.35, o: [number, number, number, number] = [Math.cos(a) * d, Math.sin(a) * d, r() * 6.283, 1], z = 1 + r() * 1.6, i = s.pos.length / 3;
    s.add([0, 0.1, 0], o, [-z * 1.4, -0.07, 1]); s.add([0, 0.1, 0], o, [-z * 1.4, 0.07, 1]); s.add([0, 0.35, 0], o, [z * 1.4, 0, 1]);
    s.idx.push(i, i + 1, i + 2);
  }
  return s.geometry();
}

/** Flowers to look into: five round petals about a yellow eye, a stem and two leaves. */
function bloom(stems: number, r: Rand): THREE.BufferGeometry {
  const s = new Sprig();
  for (let b = 0; b < stems; b++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 0.22, o: [number, number, number, number] = [Math.cos(a) * d, Math.sin(a) * d, r() * 6.283, 0.7 + r() * 0.5], z = 0.8 + r() * 0.45, q = r();
    const i = s.add([-0.3, 0, q], o); s.add([0.3, 0, q], o); s.add([0, 1, q], o); s.idx.push(i, i + 1, i + 2);
    for (const g of [-1, 1]) { const l = s.add([g * 0.2, 0.12, q], o); s.add([g * 5.5, 0.42, q], o); s.add([g * 1.6, 0.44, q], o); s.idx.push(l, l + 1, l + 2); }
    const c = s.add([0, 2, q], o, [0, 0, z]);
    for (let k = 0; k < 5; k++) for (const [t, m] of [[-0.5, 0.46], [-0.34, 0.86], [0, 1.0], [0.34, 0.84]]) { const w = (k + t) * 1.2566; s.add([0, 3, q], o, [Math.cos(w) * m, Math.sin(w) * m, z]); }
    for (let k = 0; k < 20; k++) s.idx.push(c, c + 1 + k, c + 1 + ((k + 1) % 20));
    const y = s.add([0, 4, q], o, [0, 0, z]);
    for (let k = 0; k < 6; k++) s.add([0, 4, q], o, [Math.cos(k * 1.047) * 0.24, Math.sin(k * 1.047) * 0.24, z]);
    for (let k = 0; k < 6; k++) s.idx.push(y, y + 1 + k, y + 1 + ((k + 1) % 6));
  }
  return s.geometry();
}

const plantVertex = (kind: Kind) => /* glsl */ `
  vec2 cell = aSeed.xy * uSize;
  vec2 xz = cell + floor((uCentre - cell) / uSize + 0.5) * uSize;
  vec2 fromC = abs(xz - uCentre) / (uSize * 0.5);
  float keep = 1.0 - smoothstep(0.72, 1.0, max(fromC.x, fromC.y) + (aSeed.z - 0.5) * 0.2);
  ${kind === 2 || kind === 6 ? /* glsl */ `
  // flowers come up where their seed fell: all the clumps of one square draw in to a drift of one kind, crowded in the middle and ragged at the rim, and many squares have none
  vec2 sq = floor(xz / 6.5); vec3 lot = fract(sin(vec3(dot(sq, vec2(12.99, 78.23)), dot(sq, vec2(39.35, 11.14)), dot(sq, vec2(73.16, 52.24)))) * 43758.5453);
  float stray = step(0.94, fract(aSeed.w * 17.3));
  { vec2 p = (xz / 6.5 - sq) * 2.0 - 1.0; float far1 = length(p), way = atan(p.y, p.x + 1e-4), tilt = lot.x * 6.283;
    p *= far1 * (0.75 + 0.40 * sin(way * 3.0 + lot.y * 20.0) * sin(way * 2.0 + lot.z * 30.0));
    p = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * (p * vec2(1.0, 0.55 + 0.4 * lot.y)) * (0.9 + 3.1 * lot.z * lot.z);
    xz = mix((sq + 0.22 + 0.56 * lot.yx) * 6.5 + p, xz, stray); }
  // every clump turned its own way, some tight and some strewn about
  float spin = aSeed.z * 41.0, strewn = fract(aSeed.w * 9.7);
  vec2 root = xz + mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * aOff.xy * vec2(1.0, 1.0 + aOff.z * 0.25) * (0.7 + 4.2 * strewn * strewn);` : 'vec2 root = xz + aOff.xy * (0.8 + 0.5 * aSeed.w);'}
  vec2 inside = step(abs(xz), vec2(745.0));
  keep *= inside.x * inside.y;
  // the pitch is mown: only the nearest grass is drawn there, cut to a finger's length
  float mown = smoothstep(4.4, 3.4, skPitch(root).z);
  ${kind === 0 ? 'keep *= uSize > 40.0 ? 1.0 - mown : 1.0;' : 'keep *= 1.0 - mown;'}
  float y = skHeight(root);
  vec4 lie = texture2D(tGround, skTex(root));
  vec3 gn; gn.xz = lie.rg * 2.0 - 1.0; gn.y = sqrt(max(0.02, 1.0 - dot(gn.xz, gn.xz)));
  vec4 sp = texture2D(tSplat, skTexM(root));
  float patchN = texture2D(tNoise, xz * 0.0093).r, fineN = texture2D(tNoise, xz * 0.061).r;
  float heath = smoothstep(0.40, 0.60, sp.g + (fineN - 0.5) * 0.4);
  // bitten to the quick here, left to grow there; and where a hollow holds the rain, rushes
  float rank = smoothstep(0.43, 0.57, patchN * 0.55 + fineN * 0.45), wet = smoothstep(0.475, 0.40, lie.b) * smoothstep(0.93, 0.975, gn.y) * (1.0 - heath) * smoothstep(0.10, 0.02, sp.b);
  // nothing grows on trails, sand, rock or under the tide
  ${kind === 4 ? 'keep *= smoothstep(0.80, 0.55, sp.r) * smoothstep(0.42, 0.56, fineN + 0.30 * smoothstep(0.05, 0.3, sp.r) + (aSeed.w - 0.5) * 0.25);'
    : kind === 5 ? 'keep *= smoothstep(0.98, 0.80, sp.r) * smoothstep(0.50, 0.62, 0.5 * smoothstep(0.04, 0.35, sp.r) + 0.5 * fineN + (aSeed.w - 0.5) * 0.5);'
      : 'keep *= smoothstep(0.66, 0.34, sp.r + (aSeed.w - 0.5) * 0.44);'}
  float bare = smoothstep(0.05, 0.22, sp.b) * smoothstep(0.80, 0.45, sp.b) * smoothstep(9.0, 6.0, y); // sand blown in among it, as the ground is painted
  keep *= smoothstep(0.52, 0.28, sp.b + bare * (0.20 + 1.5 * (0.50 - texture2D(tNoise, root * 0.115).r)) + (fineN - 0.5) * 0.25);
  float roots = smoothstep(0.76, 0.84, gn.y + (fineN - 0.5) * 0.10);
  ${kind === 0 ? `if (uFar[1].z > 0.5 && gn.y < 0.90 && y > 48.0) { // on Slieve League grass stands as steep as the ground is painted green: see hold in land.ts
    float tg = texture2D(tNoise, vec2(dot(root, vec2(0.5, 0.86)) * 0.036, y * 0.0065)).r, sc = texture2D(tNoise, root * 0.023).b;
    float hold = 0.610 + (0.5 - tg) * 0.42 + (sc - 0.5) * 0.18 - (lie.b * 0.6 + sp.a * 0.4 - 0.5) * 0.10 - 0.155 * smoothstep(-120.0, -20.0, root.x);
    roots = max(roots, smoothstep(0.02, 0.07, gn.y - hold) * smoothstep(0.52, 0.60, gn.y));
  }` : ''}
  keep *= roots * step(1.4, y);
  // the ground over the sea cave's mouth is only there on the map, and the spray keeps the shelf beside it bare
  if (y < 10.5) { vec2 cq = skCaveUW(root); keep *= max(smoothstep(6.0, 9.0, y), smoothstep(30.0, 40.0, length(cq))) * (1.0 - step(-8.0, cq.x) * step(cq.x, 12.0) * step(abs(cq.y), 8.5)); }
  float aloft = step(2000.0, skPitch(root).z); // Slieve League is grass to the top; only the island's own summit is bare
  keep *= max(aloft, smoothstep(125.0, 96.0, y + (fineN - 0.5) * 40.0));
  ${kind === 0 ? /* glsl */ `
  float lush = mix(0.34, 1.12, rank) * mix(1.0, 0.55 + 0.95 * fract(aSeed.w * 7.9), 0.35 + 0.65 * rank); // even where it is cropped, all heights in a tussock
  lush *= mix(1.0, 0.62, heath) * mix(1.0, 0.6, smoothstep(30.0, 90.0, y));
  float H = uHeight * lush * (0.7 + 0.6 * aSeed.w) * aOff.w * mix(1.0, 0.38, smoothstep(0.08, 0.50, sp.r)); // short where feet have been` : kind === 1 ? /* glsl */ `
  keep *= step(0.5, heath + (aSeed.w - 0.5) * 0.5);
  float H = uHeight * (0.6 + 0.7 * aSeed.w) * aOff.w * (0.6 + 0.6 * fineN);` : kind === 3 ? /* glsl */ `
  keep *= step(0.5, heath + (aSeed.w - 0.5) * 0.5);
  float H = uHeight * (0.65 + 0.6 * aSeed.z) * aOff.w * (0.7 + 0.5 * fineN);` : kind === 4 ? /* glsl */ `
  float H = uHeight * aOff.w * (0.7 + 0.6 * aSeed.z);` : kind === 5 ? /* glsl */ `
  float H = uHeight * (0.35 + 1.1 * aSeed.z * aSeed.z);` : /* glsl */ `
  // each kind in its own place: 0 sea pink by the shore, 1 daisies and 2 trefoil in bitten turf, 3 buttercups, 4 red clover and 5 scabious in the long grass, 6 tormentil on the heath, 7 bog cotton in its wet
  float turn = fract(lot.x * 5.7 + stray * aSeed.z), sort = heath > 0.5 ? (lie.b < 0.47 ? 7.0 : 6.0) : y < 8.5 && turn < 0.55 ? 0.0 : rank < 0.5 ? (turn < 0.66 ? 1.0 : 2.0) : turn < 0.50 ? 3.0 : turn < 0.78 ? 4.0 : 5.0;
  keep *= smoothstep(0.46, 0.30, sp.r + (aSeed.w - 0.5) * 0.2);
  float bogF = skBog(root, y); if (bogF > 0.0 && heath <= 0.5) { sort = mix(sort, lie.b < 0.50 || turn > 0.55 ? 7.0 : 6.0, step(0.35, bogF)); keep *= step(fract(lot.x * 3.1 + stray * aSeed.w * 7.0), 1.0 - 0.66 * bogF); } // on the bog, tormentil and bog cotton, and not many
  keep *= max(step(lot.y, 0.50 + uBloom * 0.22 + 0.9 * (patchN - 0.5)), stray);
  keep *= max(smoothstep(-2.0, 4.0, skField(root)), step(0.6, fract(aSeed.w * 17.3))); // the sheep have been at these
  float tall = sort < 0.5 ? 0.55 : sort < 1.5 ? 0.46 : sort < 2.5 ? 0.38 : sort < 3.5 ? 1.15 : sort < 4.5 ? 0.80 : sort < 5.5 ? 1.25 : sort < 6.5 ? 0.42 : 1.0;
  float big = sort < 0.5 ? 1.05 : sort < 1.5 ? 0.85 : sort < 2.5 ? 0.66 : sort < 3.5 ? 0.90 : sort < 4.5 ? 0.95 : sort < 5.5 ? 0.85 : sort < 6.5 ? 0.55 : 1.45;
  float H = uHeight * tall * (0.6 + 0.6 * aSeed.w) * aOff.w; big *= 0.72 + 0.56 * fract(aSeed.w * 5.9);`}
  H *= mix(1.0, 0.62, aloft * smoothstep(110.0, 160.0, y)); // bitten short by wind and sheep
  ${kind === 0 ? 'H *= 1.0 - 0.45 * aDeep;' : kind === 2 || kind === 6 || kind === 4 ? 'keep *= step(aDeep, 0.98 * fract(aSeed.w * 23.1) + 0.02 * (1.0 - aDeep));' : ''}
  float camD = distance(vec3(xz.x, y, xz.y), cameraPosition);
  keep *= smoothstep(uInner * 0.6, uInner * 1.1 + 0.001, camD + 0.0005);
  // wind: long gusts that roll across the hill, and a quick shiver
  vec2 wd = normalize(aWindDir + 1e-3);
  float roll = texture2D(tNoise, (xz - wd * aGustOff) * vec2(0.0085)).r;
  float gust = smoothstep(0.42, 0.72, roll) * (0.45 + 0.75 * aGust);
  float pw = min(aWindPow, 1.5);
  float lean = pw * (0.16 + 0.85 * gust) + 0.05 * sin(aTime * (2.6 + aSeed.z * 2.0) + xz.x * 0.7 + aSeed.w * 6.0) * (0.4 + pw);
  float t = min(position.y, 1.0);
  float yaw = aOff.z + aSeed.z * 6.283;
  vec2 fc = vec2(cos(yaw), sin(yaw));
  vec2 bend = wd * lean + fc.yx * vec2(-1.0, 1.0) * ${kind === 2 || kind === 6 ? '(aSeed.w - 0.5) * 0.5' : kind === 1 ? '(position.z - 0.5) * 1.3' : kind === 3 ? '(position.z - 0.5) * 0.5 + aOff.xy * 4.2' : '(position.z - 0.5) * 0.9 + aOff.xy * 3.5'};
  // the player and the dog part the grass
  vec2 dp = root - uPlayer.xz, dq = root - uDog.xz;
  float pp = smoothstep(1.0, 0.1, length(dp)) * step(abs(uPlayer.y - y), 1.6), pq = smoothstep(0.7, 0.05, length(dq)) * step(abs(uDog.y - y), 1.2);
  bend += normalize(dp + 1e-3) * pp * 1.5 + normalize(dq + 1e-3) * pq * 1.2;
  // at the edges of things plants get shorter and finer together, never stubby and wide
  ${kind === 0 ? `float rush = skField(root) < 4.0 ? skRush(root) : 0.0, reed = wet * step(0.50, fineN * 0.6 + fract(aSeed.w * 13.1) * 0.4);
  #ifdef SK_SPRIG
  float tallest = uSize > 40.0 ? 0.72 : 1.2; // too few of them here for a stand of rushes
  #else
  const float tallest = 1.5;
  #endif
  H *= mix(1.0, tallest / max(0.5, lush), reed); bend *= 1.0 - 0.65 * reed; // stiff and upright
  float bent = uSize < 40.0 ? rank * step(0.80, position.z) * (1.0 - reed) * (1.0 - heath) : 0.0; 
  #ifdef SK_SPRIG
  { float own1 = fract(position.z * 19.7 + aSeed.w * 11.0); H *= 1.0 + bent * (0.62 * own1 * own1 - 0.12); bend += bent * (vec2(fract(own1 * 7.1), fract(own1 * 13.3)) - 0.5) * 2.1; } // no two of a height, and each hung over its own way: few and upright they stood like canes
  #else
  H *= 1.0 + 0.55 * bent; // bents: thin stalks gone to seed
  #endif` : ''}
  { vec3 bed = skBeds(root); H *= mix(1.0, mix(0.16, 0.62, bed.y), bed.x); } // cropped on the ridges, thin and wet between them
  H *= mix(1.0, ${kind === 0 ? 'mix(0.33, 1.25, rush)' : '0.55'}, smoothstep(3.0, -1.0, skField(root))); // grazed short, all but the rushes
  { // Manus's field: trodden along the foot of the wall at its head, bare where the stone lay, and up to her waist in the corner he left
    vec2 fq = skFar(root); if (abs(fq.x) < 11.2 && abs(fq.y) < 8.7) { float corner = min(fq.x - 4.6, fq.y - 0.8);
      H *= mix(mix(0.62, 0.30, smoothstep(-3.2, -6.4, fq.y)), ${kind === 0 ? '2.3' : '1.5'}, smoothstep(-0.1, 0.5, corner));
      if (uFar[1].x < -0.5) H *= smoothstep(0.92, 1.45, length((fq - vec2(-20.0 - uFar[1].x, -6.1)) / vec2(0.62, 1.22))); // his grave: see friel.ts
      if (uFar[1].x > 0.5) H *= smoothstep(0.24, 0.40, length(fq - vec2(-4.75, -6.2))) * smoothstep(0.0, 0.35, max(abs(fq.x + 1.0) - 0.95, abs(fq.y + 7.72) - 0.36)); }
  }
  H *= keep${kind === 0 ? ' * mix(1.0, 0.045 / uHeight, mown)' : ''};
  H *= smoothstep(0.5, 1.9, camD); // a blade right in front of the lens is as wide as a plank
  ${kind === 0 ? /* glsl */ `
  #ifdef SK_SPRIG
  // on a small machine most of the grass on a heath is heather: the same few leaves, shorter and stiffer, fat above the middle and in flower
  float sprig = heath * step(fract(aSeed.w * 9.7), 0.86) * (1.0 - mown);
  H *= mix(1.0, 0.50 + 0.14 * fract(position.z * 23.0 + aSeed.w * 3.0), sprig); bend = mix(bend, bend * 0.6 + aOff.xy * 2.6, sprig); // low and spreading, its stems leaning out of one root: upright they stood like lavender
  H *= uSize > 100.0 ? mix(0.5, 1.0, smoothstep(14.0, 55.0, camD)) : 1.0; // made for far off: up close it would stand like stakes
  float close1 = uSize > 40.0 ? smoothstep(13.0, 4.0, camD) : 0.0; H *= mix(1.0, 0.45 + 0.85 * fract(position.z * 7.3 + aSeed.w * 3.1), close1); bend += (fract(vec2(position.z * 13.7, position.z * 5.9) + aSeed.zw * 7.0) - 0.5) * 1.5 * close1;
  #else
  const float sprig = 0.0;
  #endif` : ''}
  float bl = length(bend), curl = bl * t * t;
  vec3 up = normalize(mix(gn, vec3(0.0, 1.0, 0.0), 0.6));
  float W = uWidth * clamp(camD / uThin, 0.16, 1.0) * (1.0 + camD * 0.011) * (0.25 + 0.75 * keep) * step(0.01, H)${kind === 0 ? ' * mix(1.0, uSize < 40.0 ? mix(0.35, 1.45, smoothstep(0.1, 0.5, t)) : 1.25, sprig) * mix(1.0, 0.62, reed) * mix(1.0, t > 0.6 ? 1.25 : 0.42, bent)' : ''};
  ${kind === 0 ? `
  #ifdef SK_SPRIG
  W *= 1.0 - 0.52 * close1; W *= mix(1.0, 0.52, max(reed, rush) * smoothstep(16.0, 5.0, camD)); // a rush is a wire: from near by these were strips of paper
  W *= mix(1.0, t > 0.6 ? 0.80 : 1.15, bent);
  #endif` : ''}
  vec3 transformed = vec3(root.x, y - 0.03, root.y);
  transformed += up * H * t / sqrt(1.0 + curl * curl * 0.8);
  transformed.xz += bend * H * t * t * 0.62;
  ${kind === 2 ? /* glsl */ `
  if (position.y > 1.5) {
    float hs = W * 1.9 * big * step(0.01, H);
    #ifdef SK_SPRIG
    hs *= mix(0.62, 1.0, smoothstep(3.0, 9.0, camD)); // here these are the ones at her feet as well
    #endif
    // heads turn a little toward the eye, so they read as dots of colour from any side
    vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), uv = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1] + 0.7, viewMatrix[2][1]));
    transformed += (rt * position.x + uv * position.z * 0.8 + vec3(0.0, 0.3 * (position.y - 2.0), 0.0)) * hs;
  } else transformed.xz += fc * position.x * W * 0.4;` : kind === 6 ? /* glsl */ `
  if (position.y > 1.5) {
    // each head nods its own way, between the sky and the eye
    vec3 te = normalize(cameraPosition - transformed), fnN = normalize(vec3(0.0, 0.75, 0.0) + te * 0.55 + vec3(sin(position.z * 40.0 + aSeed.x * 90.0), 0.0, cos(position.z * 31.0 + aSeed.y * 90.0)) * 0.42);
    vec3 fx = normalize(cross(fnN, vec3(fc.x, 0.05, fc.y))), fy = cross(fnN, fx);
    float hs = 0.030 * big * aBell.z * step(0.01, H) * min(1.0, H * 8.0);
    transformed += (fx * aBell.x + fy * aBell.y) * hs + fnN * hs * (position.y > 3.5 ? 0.20 : position.y > 2.5 ? 0.34 : 0.0);
  } else transformed.xz += fc * position.x * W * 0.4;` : kind === 3 ? /* glsl */ `
  transformed.xz += fc * position.x * W * 0.32;
  if (aBell.z > 0.0) {
    vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), uv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    transformed += (rt * aBell.x + uv * aBell.y) * aBell.z * W;
  }` : kind === 4 ? /* glsl */ `
  { vec2 l = fc * aBell.x + vec2(-fc.y, fc.x) * aBell.y; transformed.xz += l * aBell.z * uWidth * keep; transformed.y += (0.25 * aBell.x - dot(l, gn.xz)) * uWidth * keep; }` : kind === 5 ? /* glsl */ `
  { vec2 l = fc * aBell.x + vec2(-fc.y, fc.x) * aBell.y; float g = aOff.w > 0.5 ? uHeight * step(0.05, keep) : H; transformed = vec3(root.x + l.x * g * aBell.z, 0.0, root.y + l.y * g * aBell.z);
    transformed.y = skHeight(transformed.xz) + position.y * (aOff.w > 0.5 ? 0.012 : g * aBell.z) - (keep < 0.05 ? 0.5 : 0.0); }` : 'transformed.xz += fc * position.x * W;'}
`;

const plantColor = (kind: Kind) => /* glsl */ `
  float bright = ${kind === 0 ? '0.42 + 0.92 * t' : '0.62 + 0.68 * t'};
  vec3 ground = skTurf(root, sp.g, y);
  // seen close, grass among the heather is straw and olive, not heather-coloured
  ground = mix(ground, mix(vec3(0.135, 0.145, 0.045), vec3(0.30, 0.25, 0.10), aSeed.w), heath * smoothstep(26.0, 9.0, camD));
  ${kind === 0 ? /* glsl */ `
  vec3 tip = mix(ground * 1.18, vec3(0.335, 0.300, 0.140), (0.34 * smoothstep(0.35, 0.8, aSeed.w) + 0.45 * step(0.88, aSeed.z)) * mix(0.22, 1.0, smoothstep(46.0, 14.0, camD)));
  // no two tufts of one green: blue-green, sap green and olive, old straw at the foot of the long grass
  float hue = fract(aSeed.w * 5.3 + position.z * 0.35), near1 = smoothstep(60.0, 12.0, camD);
  ground *= mix(vec3(1.0), mix(vec3(0.66, 0.84, 0.98), vec3(1.30, 1.10, 0.86), hue), 0.75 * near1);
  tip = mix(tip, tip * mix(vec3(0.72, 0.90, 0.95), vec3(1.22, 1.06, 0.88), hue), near1);
  vCol = mix(ground * 0.92, tip, t * t) * bright;
  vCol = mix(vCol, vec3(0.205, 0.165, 0.080) * bright, 0.55 * rank * near1 * (1.0 - t) * step(0.4, fract(position.z * 11.0)));
  vCol = mix(vCol, mix(vec3(0.200, 0.200, 0.075), vec3(0.330, 0.235, 0.165), smoothstep(0.55, 0.75, t)), bent);
  vCol = mix(vCol, mix(vec3(0.040, 0.066, 0.026), vec3(0.120, 0.150, 0.056), t) * (0.8 + 0.5 * hue), reed * 0.85);
  vCol = mix(vCol, vec3(0.40, 0.42, 0.29), gust * t * 0.30 * pw * (1.0 - 0.8 * max(reed, rush)));
  #ifdef SK_SPRIG
  vCol *= mix(1.0, 0.30 + 0.62 * t, max(reed, rush) * near1); // deep in the clump no light comes
  #endif
  { vec3 bell = mix(vec3(0.400, 0.175, 0.262), vec3(0.300, 0.175, 0.262), fract(aSeed.z * 5.3 + position.z));
    vCol = mix(vCol, mix(vec3(0.112, 0.118, 0.045), bell * (0.46 + 0.52 * fract(position.z * 17.0)), smoothstep(0.30, 0.95, t + (fract(position.z * 29.0 + aSeed.z * 7.0) - 0.5) * 0.4)) * (0.72 + 0.42 * fineN), sprig); }` : kind === 1 ? /* glsl */ `
  vec3 bell = mix(vec3(0.350, 0.155, 0.240), vec3(0.420, 0.250, 0.345), aSeed.z);
  bell = mix(bell, vec3(0.17, 0.155, 0.05), step(0.74, fract(aSeed.w * 13.7)));
  vCol = mix(vec3(0.100, 0.108, 0.042), bell, smoothstep(0.30, 0.80, t)) * (0.96 + 0.5 * fineN);` : kind === 3 ? /* glsl */ `
  float hueN = fract(aSeed.w * 13.7), one = fract(position.z * 17.0 + position.y * 31.0 + aSeed.z);
  vec3 bell = mix(vec3(0.440, 0.190, 0.300), vec3(0.330, 0.200, 0.335), smoothstep(0.1, 0.8, aSeed.z));
  bell = mix(bell, vec3(0.60, 0.46, 0.50), 0.45 * step(0.86, hueN));
  bell *= 0.72 + 0.62 * one;
  bell = mix(bell, vec3(0.30, 0.17, 0.09), step(0.88, one));
  vec3 leaf = mix(vec3(0.112, 0.138, 0.040), vec3(0.215, 0.225, 0.072), one);
  vCol = aBell.z > 0.0 ? mix(leaf, bell, smoothstep(0.48, 0.62, position.y + (one - 0.5) * 0.18)) : vec3(0.115, 0.070, 0.040);
  vCol *= (0.66 + 0.60 * smoothstep(0.0, 0.9, position.y)) * (0.85 + 0.3 * fineN);` : kind === 4 ? /* glsl */ `
  vCol = mix(vec3(0.060, 0.108, 0.034), vec3(0.120, 0.180, 0.058), fract(aSeed.z * 9.1 + aOff.w * 3.0)) * mix(1.25, 0.85, position.z) * (0.75 + 0.5 * fineN);` : kind === 5 ? /* glsl */ `
  vCol = aOff.w > 0.5 ? mix(vec3(0.42, 0.33, 0.16), vec3(0.27, 0.19, 0.09), aSeed.w) : mix(vec3(0.19, 0.185, 0.18), vec3(0.42, 0.39, 0.34), fract(aSeed.w * 5.3)) * (0.62 + 0.6 * position.y);` : /* glsl */ `
  vec3 petal = sort < 0.5 ? vec3(0.66, 0.33, 0.45) : sort < 1.5 ? vec3(0.90, 0.89, 0.82) : sort < 2.5 ? vec3(0.88, 0.56, 0.05) : sort < 3.5 ? vec3(0.88, 0.70, 0.07) : sort < 4.5 ? vec3(0.52, 0.17, 0.30) : sort < 5.5 ? vec3(0.27, 0.25, 0.55) : sort < 6.5 ? vec3(0.86, 0.66, 0.12) : vec3(0.88, 0.88, 0.84);
  petal *= 0.82 + 0.30 * fract(aSeed.w * 11.0);
  vCol = position.y > 1.5 ? (position.y > 2.5 ? petal : sort > 0.5 && sort < 1.5 ? vec3(0.80, 0.56, 0.08) : petal * 0.70) : ground * 1.1;
  ${kind === 2 ? `
  #ifdef SK_SPRIG
  // dark where one petal meets the next, and a yellow eye in the white ones
  if (position.y > 2.5) vCol *= length(position.xz) < 0.6 ? 0.58 : 1.04;
  else if (position.y > 1.5) vCol = sort > 6.5 || (sort > 0.5 && sort < 1.5) ? vec3(0.62, 0.50, 0.10) : petal * 0.45;
  #endif` : ''}
  ${kind === 6 ? 'if (position.y > 1.5) { float out1 = min(1.0, length(aBell.xy) / aBell.z), turn1 = sin(atan(aBell.y, aBell.x + 1e-4) * 5.0 + 0.7); vCol = petal * (0.66 + 0.36 * out1 + 0.10 * turn1 * out1) * (0.88 + 0.24 * fract(aSeed.w * 31.0)); } // deep in the throat, light at the rim, one side of a petal over the next\n  if (position.y > 3.5) vCol = vec3(0.92, 0.60, 0.05); else if (position.y < 1.5) vCol = mix(vec3(0.070, 0.115, 0.032), vec3(0.160, 0.220, 0.070), position.y);' : ''}`}
  ${kind === 0 ? 'vCol = mix(vCol, mix(vec3(0.130, 0.176, 0.052) * (0.62 + 0.62 * t), mix(vec3(0.050, 0.078, 0.028), vec3(0.150, 0.150, 0.060), t * t), rush), 0.7 * smoothstep(4.0, -2.0, skField(root)));' : ''}
  ${kind === 0 ? 'vCol = mix(vCol, vec3(0.122, 0.180, 0.052) * (0.70 + 0.55 * t), mown);' : ''}
  ${kind === 5 || kind === 4 ? '' : `if (aSnow > 0.01) { vCol = mix(vCol, vec3(0.90, 0.99, 1.02) * dot(vCol, vec3(0.30, 0.58, 0.12)) + vec3(0.030, 0.036, 0.044), min(0.72, aSnow * (0.52 + 0.5 * smoothstep(5.0, 62.0, y))) * smoothstep(5.0, 13.0, y)${kind === 0 ? ' * (1.0 - mown)' : ' * 0.7'}); vCol = mix(vCol, vec3(0.66, 0.70, 0.76), aSnow * (0.25 + 0.60 * smoothstep(8.0, 60.0, y)) * smoothstep(5.0, 11.0, y) * step(0.45, fract(aSeed.z * 5.7)) * ${kind === 0 ? '(1.0 - mown) * smoothstep(0.45, 1.0, t)' : '0.45'}); vCol = mix(vCol, vec3(0.74, 0.79, 0.86), aDeep * smoothstep(1.8, 4.5, y) * ${kind === 0 ? '(1.0 - mown) * mix(0.62, 0.95, step(0.35, fract(aSeed.z * 5.7)))' : '0.8'}); }`}
  vCol *= mix(vec3(0.42, 0.46, 0.50), vec3(1.0), lie.a);
  vThin = ${kind === 2 || kind === 6 ? 'position.y > 1.5 ? 0.7 : 0.3' : kind === 5 ? '0.0' : kind === 4 ? '0.5' : 't'};
`;

export class Plants {
  readonly object = new THREE.Group();
  private layers: { u: Uniforms; size: number; side: number; ahead: number; group: THREE.Group; blocks: { g: THREE.InstancedBufferGeometry; n: number; x: number; z: number }[]; step: number; heath: number }[] = [];
  private bloom = { value: 0 };
  private fwd = new THREE.Vector3();
  private view = new THREE.Frustum();
  private m4 = new THREE.Matrix4();
  private box = new THREE.Box3();

  constructor(private ctx: Ctx, tex: LandTextures, private heathAt: (x: number, z: number) => number, private heightAt: (x: number, z: number) => number) {
    const r = ctx.rng('world/plants'), q = ctx.quality;
    const n = (h: number, m: number, l: number) => ({ high: h, medium: m, low: l })[q as Quality];
    const hi = q === 'high', low = q === 'low';
    const layers: Layer[] = [
      // three finenesses of grass, each finer as it comes to the eye; the coarse ones, whose blades are one stiff
      // piece, stand back from it
      { size: n(36, 30, 24), count: n(7600, 4800, 4000), geo: tuft(low ? 4 : 5, 2, 0.13, r), kind: 0, height: 0.52, width: n(0.02, 0.026, 0.027), thin: n(14, 14, 10) },
      { size: n(96, 84, 64), count: n(15000, 9500, 7200), geo: tuft(4, 1, 0.34, r), kind: 0, height: n(0.62, 0.62, 0.56), width: n(0.062, 0.068, 0.056), thin: 26, inner: low ? 0 : 7 },
      { size: n(300, 220, 150), count: n(26000, 11000, 3000), geo: tuft(3, 1, 0.9, r), kind: 0, height: 0.85, width: n(0.13, 0.15, 0.2), thin: 60, inner: low ? 18 : 15 },
      low ? { size: 60, count: 2200, geo: clump(4, 0.17, r), kind: 1, height: 0.25, width: 0.085, thin: 26, inner: 8 }
        : { size: n(110, 90, 60), count: n(8000, 4600, 1500), geo: tuft(9, 1, 0.42, r), kind: 1, height: 0.46, width: n(0.055, 0.06, 0.09), thin: n(22, 20, 14), inner: 8 },
      { size: n(80, 70, 44), count: n(4800, 2600, 1000), geo: flower(3, r, low), kind: 2, height: 0.36, width: 0.02, thin: 0.01, inner: low ? 0 : 11 },
    ];
    // the sprigs near her feet, with fewer stems and larger bells: hidden altogether where no heather grows
    if (low) layers.push({ size: 17, count: 340, geo: heather(3, 8, r), kind: 3, height: 0.30, width: 0.024, thin: 6 });
    if (!low) layers.push(
      { size: hi ? 15 : 13, count: hi ? 4000 : 2100, geo: tuft(6, 3, 0.11, r), kind: 0, height: 0.40, width: 0.0140, thin: 6 },
      { size: hi ? 19 : 17, count: hi ? 1250 : 800, geo: heather(hi ? 11 : 9, hi ? 7 : 6, r), kind: 3, height: 0.36, width: hi ? 0.019 : 0.022, thin: 7 },
      { size: 27, count: hi ? 620 : 420, geo: bloom(3, r), kind: 6, height: 0.34, width: 0.02, thin: 0.01 },
      { size: hi ? 16 : 14, count: hi ? 1300 : 700, geo: clover(hi ? 7 : 5, r), kind: 4, height: 0.05, width: 0.020, thin: 0.01 },
      { size: hi ? 20 : 16, count: hi ? 900 : 500, geo: litter(r), kind: 5, height: 0.045, width: 0.02, thin: 0.01 },
    );
    for (const L of layers) this.add(L, tex, r);
    this.object.name = 'plants';
  }

  private add(L: Layer, tex: LandTextures, r: Rand) {
    const seed = new Float32Array(L.count * 4), side = Math.ceil(Math.sqrt(L.count));
    for (let i = 0; i < L.count; i++) {
      // jittered grid: even cover without clumps or rows
      seed[i * 4] = ((i % side) + r()) / side;
      seed[i * 4 + 1] = (Math.floor(i / side) + r()) / side;
      seed[i * 4 + 2] = r();
      seed[i * 4 + 3] = r();
    }
    // Sorted into square blocks, runs of neighbours drawn together, so what is behind you costs nothing.
    const B = this.ctx.quality === 'low' ? (L.size > 40 ? 4 : 1) : L.size > 60 ? 6 : 5, bins: number[][] = Array.from({ length: B * B }, () => []);
    for (let i = 0; i < L.count; i++) bins[Math.min(B - 1, Math.floor(seed[i * 4 + 1] * B)) * B + Math.min(B - 1, Math.floor(seed[i * 4] * B))].push(i);
    const sorted = new Float32Array(seed.length), buf = new THREE.InstancedInterleavedBuffer(sorted, 4);
    let at = 0;
    const blocks = bins.map((list, k) => {
      const g = new THREE.InstancedBufferGeometry();
      for (const n of ['position', 'aOff', 'aBell']) if (L.geo.hasAttribute(n)) g.setAttribute(n, L.geo.getAttribute(n));
      g.setIndex(L.geo.getIndex());
      g.setAttribute('aSeed', new THREE.InterleavedBufferAttribute(buf, 4, at * 4));
      g.instanceCount = list.length;
      for (const i of list) { for (let c = 0; c < 4; c++) sorted[at * 4 + c] = seed[i * 4 + c]; at++; }
      return { g, n: list.length, x: ((k % B) + 0.5) / B, z: (Math.floor(k / B) + 0.5) / B };
    });
    const u: Uniforms = {
      ...tex, uSize: { value: L.size }, uCentre: { value: new THREE.Vector2() }, uHeight: { value: L.height },
      uWidth: { value: L.width }, uThin: { value: L.thin }, uInner: { value: L.inner ?? 0 }, uFrom: { value: L.inner ?? 0 }, uBloom: this.bloom, uPlayer: this.ctx.uniforms.uPlayer, uDog: this.ctx.uniforms.uDog,
    };
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const kind = L.kind;
    m.customProgramCacheKey = () => `plants${kind}`;
    if (this.ctx.quality === 'low') m.defines = { ...m.defines, SK_SPRIG: 1 };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aSeed; attribute vec4 aOff; ${kind > 2 ? 'attribute vec3 aBell;' : ''}
          uniform float uSize, uHeight, uWidth, uBloom, uThin, uInner; uniform vec2 uCentre; uniform vec3 uPlayer, uDog;
          centroid varying vec3 vCol, vNrm; centroid varying float vThin; // a far blade is thinner than a pixel, and a colour guessed from beside it comes out black
          ${ATM}\n${LAND}\n${LANDTEX}\n${TURF}`)
        .replace('#include <beginnormal_vertex>', `${plantVertex(kind)}
          vec3 objectNormal = normalize(gn + vec3(fc.y, 0.0, -fc.x) * 0.38 + vec3(0.0, 0.25, 0.0)${kind === 0 ? ' + vec3(fc.x, 0.0, fc.y) * position.x * 0.55' : kind === 3 ? ' + vec3(aOff.x, 0.0, aOff.y) * 3.0' : kind === 5 ? ' + vec3(fc.x * aBell.x - fc.y * aBell.y, 0.0, fc.y * aBell.x + fc.x * aBell.y) * (1.0 - aOff.w) * 1.3' : ''});
          vNrm = normalMatrix * objectNormal;
          ${plantColor(kind)}`)
        .replace('#include <begin_vertex>', '');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\ncentroid varying vec3 vCol, vNrm; centroid varying float vThin;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol * mix(1.0, 0.8, aStorm);')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNrm); vec3 nonPerturbedNormal = normal;')
        .replace('#include <opaque_fragment>', /* glsl */ `
          { // light coming through the blades when you look toward the sun
            vec3 tv = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
            float th = pow(max(dot(tv, aSunDir), 0.0), 3.0) * vThin;
            outgoingLight += vCol * vec3(1.20, 1.18, 0.55) * aSunCol * skSun * th * 0.70;
          }
          #include <opaque_fragment>`);
    };
    const group = new THREE.Group();
    for (const b of blocks) {
      const mesh = new THREE.Mesh(b.g, m);
      mesh.frustumCulled = false;
      mesh.receiveShadow = this.ctx.quality !== 'low';
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    this.object.add(group);
    this.layers.push({ u, size: L.size, side: B, ahead: L.size * 0.29, group, blocks: B > 1 ? blocks : [], step: L.size / B, heath: kind === 3 ? L.size : 0 });
  }

  update(state: GameState) {
    const cam = this.ctx.camera, f = this.fwd;
    cam.getWorldDirection(f);
    const l = Math.hypot(f.x, f.z) || 1;
    cam.updateMatrixWorld();
    this.view.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const L of this.layers) {
      L.u.uInner.value = state.lockup ? Math.max(9, L.u.uFrom.value) : L.u.uFrom.value; // none comes up through the floor of the lock-up
      const k = (L.ahead * Math.min(1, l * 1.4)) / l;
      (L.u.uCentre.value as THREE.Vector2).set(cam.position.x + f.x * k, cam.position.z + f.z * k);
      if (L.heath) {
        // the detailed heather costs nothing where there is none
        const c = L.u.uCentre.value as THREE.Vector2;
        let any = false;
        for (let i = -2; i <= 2 && !any; i++) for (let j = -2; j <= 2 && !any; j++) any = this.heathAt(c.x + i * L.heath * 0.25, c.y + j * L.heath * 0.25) > 0.12;
        L.group.visible = any;
        if (!any) continue;
      }
      let run = -1;
      for (let i = 0; i < L.blocks.length; i++) {
        const b = L.blocks[i], on = this.seen(L, b);
        if (i % L.side === 0 || !on) run = -1;
        const first = on && run < 0;
        if (first) { run = i; b.g.instanceCount = b.n; } else if (on) L.blocks[run].g.instanceCount += b.n;
        L.group.children[i].visible = first;
      }
    }
    this.bloom.value += (state.lit / 5 - this.bloom.value) * 0.01;
  }
  /** Whether any copy of a block that falls in the patch round the eye is in view and on land. */
  private seen(L: Plants['layers'][number], b: { x: number; z: number }) {
    const c = L.u.uCentre.value as THREE.Vector2, S = L.size, s = L.step, half = (S + s) / 2, far = S * 0.12;
    const x0 = b.x * S + Math.floor((c.x - b.x * S) / S + 0.5) * S, z0 = b.z * S + Math.floor((c.y - b.z * S) / S + 0.5) * S;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const x = x0 + i * S, z = z0 + j * S;
      // the outer rim has faded to nothing already
      if (Math.abs(x - c.x) > half - far * 0.1 || Math.abs(z - c.y) > half - far * 0.1) continue;
      const y = this.heightAt(x, z), e = s * 0.5, hi = Math.max(y, this.heightAt(x - e, z - e), this.heightAt(x + e, z - e), this.heightAt(x - e, z + e), this.heightAt(x + e, z + e));
      if (hi < -1) continue;
      const lo = Math.min(y, this.heightAt(x - e, z - e), this.heightAt(x + e, z - e), this.heightAt(x - e, z + e), this.heightAt(x + e, z + e));
      const bump = s * 0.06;
      this.box.min.set(x - e - 0.4, lo - bump, z - e - 0.4); this.box.max.set(x + e + 0.4, hi + bump + 0.9, z + e + 0.4);
      if (this.view.intersectsBox(this.box)) return true;
    }
    return false;
  }
  dispose() {
    this.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    });
  }
}
