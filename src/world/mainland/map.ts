/*
 * South-west Donegal, squeezed to the size of the island: Slieve League and Bunglass, the bog behind them, Glengesh, and the strand at Maghera.
 * Pure data like ../island.ts, and the same on every island: it is a real place.
 *
 * LEAGUE is the lie of the mountain, one byte every 16 m, 0.8 m a step: public survey heights (EU-DEM, European Union Copernicus programme),
 * drawn in to a fifth across and a third up, and turned twenty degrees. Everything finer is worked out here.
 */
import { CELL, HALF, M, N, SIZE, type Biome, type P3, type PSpot } from '../island';
import { Noise, clamp, lerp, mulberry, smooth } from '../noise';
import { MOUTHS, magBed } from './hollows';
import { pathTo, plots, type Home } from './homes';
import { SLIP, slipLevel, slipWorld } from './quay';
import { GLEN, TAR, VERGE, type P } from './road';

const MC = SIZE / (M - 1), LW = 59, LH = 79, LX = -768, LZ = -480, LS = 16;
const LEAGUE = 'amloZmJgXlxaWVdVU1FPTUxLSUdFRURBQEA/Pj49Ozo5ODc1Mi8uLS4uLSwtLi4vMTExMTExMjMzMzNpaGZkYV9dW1lYVlRSUE5NTEpIRkRDQkA/Pz8+PTw7Ojk3NjQxLy0sLCwrKysrLC0uLi8vLzAxMjMzM2dmY2FfXVxaWVdVU1FPTk1LSUhFQ0JAPz8+Pj08PDs5ODc1MjAuLSsrKioqKikpKissLS4uLzEyMzM0ZmRiYF1cWllYV1VTUU9OTEtJR0ZEQ0E/Pz49PTw7Ojg3NjQyMC4tLCsqKikpKSgpKSorLC0uMDEzMzRmZGJfXVtaWVhWVVNRT01LSklIRkZGREFAPz8+PTs6ODc2NDMyLy0sKyoqKSkpKCgoKCkqKywuMDIzNGVkYl9cW1lYV1ZVU1FOTUtKSUlISEhGREJCQj89PDo4NzY1NDIwLiwsKyopKSkoKCgoKCgqKiwvMTM0ZWNhXlxaWVhXVlRSUE5MS0tLTEtLSkhGRUZFQT49PDs5ODY1MzAuLSwrKikpKCgoKCgnJygoKi0vMjNkYmBeXFpYWFdVVFJQTk1MTU5QUVBQTUtKSUdDQUBAPjw6ODYzMS8tLCsqKSgoKCgoKCgnJycoKi0wMmRiYF5bWVhXV1ZUU1JRUE9RU1ZYVlVUUk9NSUZFQ0NCPz07ODQyLy0sKyopKCgoKCgoKCcnJicoLC8wY2FfXVtZWFdXVlVVVVVUVVhaXV5cW1pXVFJNSkhGRURDQD47NzQxLi0sKyoqKigoKSkpKSkoJycqLS5gYF5cWlhYV1dYV1hZWVlbX2FjY2JhXlpYV1JPTEpIR0VCQD46NzMxMTEwLy8tKyssLCwsKyonJygrLF5dXFtaWVhYWVlaXF1eYWNnaGloZ2dkX11bWFVSUE1MSURCQD07ODY4Ojk3NzQxMDAwMC8vLCgmJyosXFxbW1taWVlbXF5hY2ZpbW9xcXBwb2tmYmBeW1hVUlBMSERDQ0E+PT9DQ0A/PDk3NjU0MzEtJyUmKSxcXFxcXFtbXF9hZGhrb3N3d3h6e3l4dG5pZWRhXVlWVFBLSEhISEdGSU1OSkZDQD08OTc2My4nJCQoK1xcXV1eXl9iZGdqbnR5fYCAgYOEg4B9d3FsamdjX1tXUk5NTU5OUFJVWVtVTklGQ0E+OzczLykkIyQnXV5fYGFjZmlrbXB1fIKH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';
const byte = Uint8Array.from(atob(LEAGUE), (c) => c.charCodeAt(0));
/** The mountain's height, smoothly between the bytes. */
function league(x: number, z: number): number {
  const u = clamp((x - LX) / LS, 0, LW - 1.001), v = clamp((z - LZ) / LS, 0, LH - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j;
  const at = (p: number, q: number) => byte[clamp(q, 0, LH - 1) * LW + clamp(p, 0, LW - 1)];
  const cub = (p0: number, p1: number, p2: number, p3: number, t: number) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const row = (q: number) => cub(at(i - 1, q), at(i, q), at(i + 1, q), at(i + 2, q), a);
  return 0.8 * cub(row(j - 1), row(j), row(j + 1), row(j + 2), b);
}

/** The coast, land on the left hand going down the list: the western cliffs, the south, off the edge in the east, then the strand and the caves. */
const COAST: [number, number][] = [
  [-600, -590], [-690, -520], [-728, -400], [-715, -280], [-735, -160], [-722, -60], [-690, 20], [-650, 50], [-620, 90], [-610, 130], [-540, 135], [-480, 165], [-440, 190], [-405, 225], [-385, 280], [-385, 330], [-390, 380],
  [-370, 430], [-325, 470], [-305, 500], [-310, 530], [-350, 565], [-400, 580], [-450, 585], [-462, 610], [-455, 660], [-430, 700], [-380, 722], [-250, 712], [-120, 728], [0, 708], [130, 724], [280, 702], [420, 718], [560, 698], [700, 714],
  [900, 705], [900, -540], [700, -548], [560, -560], [470, -578], [400, -598], [350, -575], [250, -566], [100, -562], [-50, -560], [-180, -562], [-235, -575], [-262, -610], [-330, -625], [-420, -640], [-520, -625],
];
const RUN = [0]; for (let k = 0; k < COAST.length; k++) { const a = COAST[k], b = COAST[(k + 1) % COAST.length]; RUN.push(RUN[k] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
/** Metres in from the coast (negative out to sea), and how far along it the nearest place is. */
function shore(x: number, z: number): { d: number; s: number } {
  let best = 1e9, s = 0, inside = false;
  for (let k = 0, n = COAST.length; k < n; k++) {
    const a = COAST[k], b = COAST[(k + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez), 0, 1);
    const dx = x - a[0] - ex * t, dz = z - a[1] - ez * t, q = dx * dx + dz * dz;
    if (q < best) { best = q; s = RUN[k] + (RUN[k + 1] - RUN[k]) * t; }
    if ((a[1] > z) !== (b[1] > z) && x < a[0] + (z - a[1]) / ez * ex) inside = !inside;
  }
  return { d: inside ? Math.sqrt(best) : -Math.sqrt(best), s };
}

/** A line through the given places, a point about every 3 m. */
function through(p: [number, number][]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [], at = (k: number) => p[clamp(k, 0, p.length - 1)];
  for (let k = 0; k < p.length - 1; k++) {
    const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 3));
    for (let i = 0; i < n; i++) { const t = i / n, f = (q: 0 | 1) => b[q] + 0.5 * t * (c[q] - a[q] + t * (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q] + t * (3 * (b[q] - c[q]) + d[q] - a[q]))); out.push({ x: f(0), z: f(1) }); }
  }
  out.push({ x: at(p.length - 1)[0], z: at(p.length - 1)[1] }); return out;
}

/** The head the caves of Maghera run in under: buttresses, a leaning slab, a gully that breaks the skyline, and benches where the beds lie back. The mouths stay as they were. */
function headland(heights: Float32Array, nA: Noise, nB: Noise) {
  const X0 = -312, X1 = -204, Z0 = -622, Z1 = -440, i0 = Math.floor((X0 + HALF) / CELL), j0 = Math.floor((Z0 + HALF) / CELL), W = Math.ceil((X1 - X0) / CELL), H = Math.ceil((Z1 - Z0) / CELL), old = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) old[j * W + i] = heights[(j0 + j) * N + i0 + i];
  // middle, half the breadth, how far it stands out (or is cut back), and how much it leans to one side
  const OUT: [number, number, number, number][] = [[-532, 7.5, 6.0, 0.35], [-565, 8, 4.5, -0.2], [-496, 8.5, 6.0, 0.9], [-505.5, 4.5, -11, 0], [-476, 9, 4.0, -0.3], [-486, 3.5, -5, 0], [-457, 7, 3.5, 0.3]];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = -HALF + (i0 + i) * CELL, z = -HALF + (j0 + j) * CELL, w = smooth(Z1, Z1 - 18, z) * smooth(Z0, Z0 + 14, z) * smooth(X0, X0 + 40, x) * smooth(X1, X1 - 5, x); if (w <= 0) continue;
    let free = 1; for (const [mz, half] of MOUTHS) free *= smooth(half + 2.2, half + 6.0, Math.abs(z - mz));
    const h0 = old[j * W + i], up = clamp((h0 - 2) / 24, 0, 1); let push = 1.6 * nA.at(z * 0.16, 4.4) + 0.8 * nB.at(z * 0.41, 1.7);
    for (const [mz, b, by, lean] of OUT) { const q = Math.abs(z - mz - lean * 6 * (up - 0.3)) / b; if (q < 1) push += by * (1 - q * q) * (1 - q * q) * (by < 0 ? 1 : 1 - 0.35 * up); }
    // over the mouths the brow may come and go, the arch itself may not
    push *= w * Math.max(free, smooth(15, 21, h0));
    const u = clamp(i - push / CELL, 0, W - 1.001), a = Math.floor(u); let h = lerp(old[j * W + a], old[j * W + a + 1], u - a);
    const high = smooth(13.5, 18, h) * w * smooth(-296, -262, x); if (high > 0) {
      const notch = Math.exp(-(((z + 505.5) / 5.5) ** 2)) * smooth(-275, -246, x);
      h += high * (3.4 * nB.at(z * 0.085, x * 0.03) + 1.0 * nA.at(z * 0.23, x * 0.12) - 9 * notch);
      const T = 6.2, bed = (h + z * 0.13 - x * 0.04 + 2.2 * nA.at(x * 0.045, z * 0.045)) / T, f = bed - Math.floor(bed); h += high * T * 0.66 * (smooth(0.30, 0.68, f) - f);
      h = Math.max(h, Math.min(old[j * W + i], 14.5));
    }
    heights[(j0 + j) * N + i0 + i] = h;
  }
}

export interface MainlandMap {
  heights: Float32Array; splat: Uint8Array;
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number, out?: P3): P3;
  slopeAt(x: number, z: number): number;
  biomeAt(x: number, z: number): Biome;
  pathAt(x: number, z: number): number; heathAt(x: number, z: number): number; sandAt(x: number, z: number): number;
  /** Metres in from the coast, negative at sea */
  inland(x: number, z: number): number;
  homes: Home[];
  /** The tarred road, from Bunglass to the glen, down it, and on to the quay */
  bog: P[]; glen: P[]; low: P[];
  /** Two bytes on the full grid for the tarred road: metres off its middle, to the right positive (128 on it, 16 a metre), and how far away it is (32 a metre, 255 for anything farther). Then the same two for the path up the cliffs. */
  tar: Uint8Array;
  /** The way up along the cliffs to the top of Slieve League */
  climb: P[];
  /** The burn that comes down off the headwall, under the road and out to the strand; and how far a place is from it */
  burn: P[]; burnAt(x: number, z: number): number;
  /** Where the worn line of the climb lies, metres to the right of `climb`, by metres along it */
  wander(s: number): number;
  sites: Record<'quay' | 'slip' | 'strand' | 'caves' | 'glenFoot' | 'glenTop' | 'bunglass' | 'summit', PSpot>;
}

export function createMainland(): MainlandMap {
  const r = mulberry(1980), nA = new Noise(r), nB = new Noise(r), nC = new Noise(r);
  const low = new Float32Array(M * M), into = new Float32Array(M * M), along = new Float32Array(M * M), rim = new Float32Array(M * M);
  // ---- the lie of the land, every 3 m -------------------------------------------------------
  const G = GLEN.filter((_, k) => k % 3 === 0);
  const glenAt = (x: number, z: number) => {
    let w = 0, y = 0, d2 = 1e9;
    for (const p of G) { const q = (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z), k = 1 / ((q + 40) * (q + 40)); w += k; y += k * p.y; if (q < d2) d2 = q; }
    return { y: y / w, d: Math.sqrt(d2) };
  };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const o = j * M + i, x = -HALF + i * MC, z = -HALF + j * MC;
    const wob = nA.fbm(x * 0.021, z * 0.021, 3) * 11, wob2 = nB.fbm(x * 0.021 + 40, z * 0.021, 3) * 11;
    const beach = smooth(-237, -226, x) * smooth(520, 330, x) * smooth(-420, -500, z);
    const { d, s } = shore(x + wob * (1 - beach), z + wob2 * (1 - beach));
    into[o] = d; along[o] = s;
    const n1 = nA.fbm(x * 0.0075 + 9, z * 0.0075, 3), n2 = nB.fbm(x * 0.023, z * 0.023 + 5, 3);
    const south = smooth(400, 690, z), north = smooth(-235 + 60 * n1, -455 + 50 * nC.at(x * 0.012, 3.3), z);
    // the country round the glen: high bog in the south, two mountains, and the flat green land behind the strand
    const bog = lerp(104, 40, south) + 9 * n1 + 2.4 * n2;
    let ridge = 160 + 30 * nC.fbm(x * 0.0042 + 3, z * 0.0042, 2) + 15 * n1 + 3 * n2 - 26 * smooth(420, 768, x);
    ridge = lerp(ridge, bog, smooth(150, 330, z));
    ridge = lerp(ridge, 11 + 5 * n1 + 3 * n2, north);
    let e = ridge;
    if (x > -140 && x < 470 && z < 520) {
      const g = glenAt(x, z), out = Math.max(smooth(-60, -140, x), smooth(370, 470, x), smooth(400, 520, z));
      // spurs and side valleys along the walls of the glen, so that neither runs straight
      const spur = nC.fbm(z * 0.011 + (x > 150 ? 30 : 0), x * 0.004, 3), side = smooth(11 + 4 * spur, 128 + 62 * spur, g.d);
      e = lerp(g.y + 1.2 * n2 * smooth(6, 20, g.d), Math.max(ridge, g.y), side * side * (1.4 - 0.4 * side));
      e = lerp(e, ridge, out);
    }
    // the mountain, its spurs and gullies bent a little so that no contour runs like a drawn line
    let m = league(x + wob * 0.8, z + wob2 * 0.8) + 1.6 * n2;
    // drawn in more across than up already; what stands over the bog is raised a little more, or the haze would flatten it, and its crest broken
    m += 0.30 * Math.max(0, m - 52); m += smooth(110, 170, m) * smooth(-250, -330, x) * (15 * nC.ridged(x * 0.012 + 5, z * 0.012, 3) - 8);
    m = lerp(m, 40 + 10 * n1, smooth(-300, -440, z) * smooth(-500, -300, x) * 0.6);
    m = lerp(m, 10 + 4 * n1 + 3 * n2, smooth(-340, -490, z) * smooth(-265, -205, x));
    low[o] = lerp(m, e, smooth(-75, 70, x + 25 * n1)) + 24 * Math.exp(-((x + 408) ** 2 + (z - 622) ** 2) / 4600);
  }
  // how steep it is, before the fine work
  for (let j = 1; j < M - 1; j++) for (let i = 1; i < M - 1; i++) { const o = j * M + i; rim[o] = Math.hypot(low[o + 1] - low[o - 1], low[o + M] - low[o - M]) / (2 * MC); }
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const o = j * M + i, x = -HALF + i * MC, z = -HALF + j * MC, d = into[o], s = along[o];
    let h = low[o];
    const beach = smooth(-237, -226, x) * smooth(520, 330, x) * smooth(-420, -500, z);
    const west = smooth(-250, -330, x) * smooth(-120, -20, z) * smooth(640, 560, z);
    // gullies run straight down to the sea, buttresses between them
    if (d > -10 && d < 330 && west > 0) {
      const st = smooth(0.40, 0.85, rim[o]) * west * smooth(-6, 14, d) * smooth(330, 220, d);
      if (st > 0) {
        const bend = 14 * nC.fbm(x * 0.012, z * 0.012, 2);
        const a = 1 - nB.ridged((s + bend) / 62, d / 420 + 3, 2), b = 1 - nC.ridged((s + bend * 1.6) / 23, d / 160 + 8, 2);
        h -= st * (17 * smooth(0.10, 0.75, a) + 5.5 * smooth(0.15, 0.8, b) - 7);
      }
    }
    // a sheer foot to it where the sea has cut in, and the strand where it has not
    const foot = 13 + 9 * nA.at(s / 55, 7.7) + 5 * nB.at(s / 17, 2.2), cut = lerp(Math.max(h, foot), -14, 1 - smooth(-3.5, 4.5, d));
    const sand = d < 0 ? Math.max(-9, d * 0.030) : Math.min(h, 0.034 * d + 5.5 * smooth(42, 92, d) * (0.75 + 0.6 * nB.at(x * 0.035, z * 0.035)));
    h = d < -3.5 ? lerp(-3.5 + d * 0.18, -14, smooth(-3, -30, d)) : cut;
    h = Math.max(h, d < -3.5 ? -30 : -14);
    low[o] = lerp(h, sand, beach);
    // deep water well before the map stops, so that its edge cannot be seen from the heights
    const rim0 = HALF - Math.max(Math.abs(x), Math.abs(z)); if (d < 0 && rim0 < 150) low[o] = lerp(low[o], Math.min(low[o], -14), smooth(135, 50, rim0));
  }
  // ---- every 1.5 m ---------------------------------------------------------------------------
  const heights = new Float32Array(N * N);
  // between the coarse points along a smooth curve: straight lines there showed on the hills as a net, once the light caught them
  const at4 = (o: number, i: number, last: number, by: number) => (9 * (low[o] + low[o + by]) - low[i > 0 ? o - by : o] - low[i < last - 1 ? o + 2 * by : o + by]) / 16;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = (j >> 1) * M + (i >> 1), x = -HALF + i * CELL, z = -HALF + j * CELL;
    let h = low[o]; const ii = i >> 1, jj = j >> 1;
    if (i & 1 && j & 1) { const up = at4(o - (jj > 0 ? M : 0), ii, M - 1, 1), here = at4(o, ii, M - 1, 1), next = at4(o + M, ii, M - 1, 1), on = at4(o + (jj < M - 2 ? 2 * M : M), ii, M - 1, 1); h = (9 * (here + next) - up - on) / 16; }
    else if (i & 1) h = at4(o, ii, M - 1, 1); else if (j & 1) h = at4(o, jj, M - 1, M);
    const k = clamp(rim[o], 0, 1);
    if (h > -6) {
      const sandy = h < 3.5 ? 0.15 : 1;
      h += sandy * (0.16 * nA.at(x * 0.19, z * 0.19) + 0.08 * nB.at(x * 0.43, z * 0.43));
      if (k > 0.45 && x < -240) { // the beds of the rock stand out as ledges, tipped gently to the north
        const bed = (h + z * 0.10 - x * 0.05 + 3 * nC.at(x * 0.02, z * 0.02)) / 6.5, f = bed - Math.floor(bed);
        h += smooth(0.45, 0.8, k) * (2.6 * (smooth(0.25, 0.75, f) - f) + 1.3 * nC.at(x * 0.11, z * 0.11));
      }
    }
    // the sand runs level into the mouths of the caves
    if (x > -230 && x < -210) for (const [mz, half] of MOUTHS) { const w = smooth(half + 3.4, half + 0.8, Math.abs(z - mz)) * smooth(-211, -219, x); if (w > 0) h = lerp(h, magBed(x, z), w); }
    heights[j * N + i] = h;
  }
  headland(heights, nA, nB);
  const heightAt = (x: number, z: number) => {
    const fx = clamp((x + HALF) / CELL, 0, N - 1.001), fz = clamp((z + HALF) / CELL, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * N + i;
    // the same two triangles as the drawn ground, split from b to c
    const a = heights[o], b = heights[o + 1], c = heights[o + N], d = heights[o + N + 1];
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };

  // the green at Bunglass, level enough to stand about on, with the whole of the cliffs before it
  const green = { x: -411, z: 600, y: 0 }; green.y = heightAt(green.x + 2, green.z + 10) - 0.5;
  for (let j = Math.floor((green.z - 30 + HALF) / CELL); j < (green.z + 30 + HALF) / CELL; j++) for (let i = Math.floor((green.x - 30 + HALF) / CELL); i < (green.x + 30 + HALF) / CELL; i++) {
    const z0 = -HALF + j * CELL - green.z, d = Math.hypot(-HALF + i * CELL - green.x, z0), o = j * N + i; heights[o] = lerp(Math.max(green.y + 0.25 * nA.at(i * 0.2, j * 0.2), heights[o] - 30), heights[o], smooth(8, z0 < 0 ? 13 : 20, d));
  }

  // ---- the road and the path ------------------------------------------------------------------
  const splat = new Uint8Array(M * M * 4), tar = new Uint8Array(N * N * 4).fill(255);
  /** Gives a line its heights: the ground's own, evened out along the way, and no steeper than `most`. */
  const grade = (line: { x: number; z: number }[], over: number, y0?: number, y1?: number): P[] => {
    let y = line.map((p) => heightAt(p.x, p.z));
    for (let n = 0; n < over; n++) { if (y0 !== undefined) y[0] = y0; if (y1 !== undefined) y.fill(y1, -6); y = y.map((v, k) => k === 0 || k === y.length - 1 ? v : (y[k - 1] + 2 * v + y[k + 1]) / 4); }
    if (y0 !== undefined) y[0] = y0; if (y1 !== undefined) y.fill(y1, -6);
    return line.map((p, k) => ({ x: p.x, y: y[k], z: p.z }));
  };
  /** What feet have made of the cliff path: metres to the right of the line it was cut to, by metres along it. Where it is steep they go from side to side. */
  const stray: { every: number; steep: number[] } = { every: 4, steep: [] };
  const wander = (s: number) => {
    const f = clamp(s / stray.every, 0, Math.max(0, stray.steep.length - 1.001)), k = f | 0, up = lerp(stray.steep[k] ?? 0, stray.steep[k + 1] ?? 0, f - k);
    return (0.30 + 0.75 * up) * Math.sin(s * 0.40 + 1.5 * Math.sin(s * 0.117 + 0.6)) + 0.18 * Math.sin(s * 1.13 + 2);
  };
  /** Cuts the ground to a line: level for `half` metres either side, then easing back over `soft`. `mark` is how worn it looks. */
  const lay = (line: P[], half: number, soft: number, mark: number, wide: number, kept: 0 | 2 | null = null, but: (x: number, z: number) => boolean = () => false, bends = kept === 2) => {
    const R = half + soft; let along = 0; const near = new Map<number, [number, number, number]>(), worn = new Map<number, number>();
    for (let k = 0; k < line.length - 1; k++) {
      const a = line[k], b = line[k + 1], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
      const go = (n: number, c: number, rad: number, f: (o: number, d: number, y: number, side: number, s: number) => void) => {
        const i0 = Math.max(0, Math.ceil((Math.min(a.x, b.x) - rad + HALF) / c)), i1 = Math.min(n - 1, Math.floor((Math.max(a.x, b.x) + rad + HALF) / c));
        const j0 = Math.max(0, Math.ceil((Math.min(a.z, b.z) - rad + HALF) / c)), j1 = Math.min(n - 1, Math.floor((Math.max(a.z, b.z) + rad + HALF) / c));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = -HALF + i * c, z = -HALF + j * c; if (but(x, z)) continue; const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / l2, 0, 1);
          f(j * n + i, Math.hypot(x - a.x - ex * t, z - a.z - ez * t), a.y + (b.y - a.y) * t, (x - a.x) * -ez + (z - a.z) * ex, along + t * Math.sqrt(l2));
        }
      };
      go(N, CELL, R, (o, d, y, side, s) => { const q = near.get(o); if (d < R && (!q || d < q[0])) near.set(o, [d, y, (side < 0 ? -d : d) - (bends ? wander(s) : 0)]); });
      go(M, MC, wide + 3, (o, d, _y, side, s) => { const w = smooth(wide + 1.4, wide - 1.0, bends ? Math.abs((side < 0 ? -d : d) - wander(s)) : d); if (w > (worn.get(o) ?? 0)) worn.set(o, w); });
      along += Math.sqrt(l2);
    }
    for (const [o, [d, y]] of near) heights[o] = lerp(y, heights[o], smooth(half, R, d));
    if (kept !== null) for (const [o, [d, , off]] of near) { const at = o * 4 + kept; if (d * 32 < tar[at + 1]) { tar[at] = clamp(Math.round(128 + off * 16), 0, 255); tar[at + 1] = Math.min(255, Math.round(d * 32)); } }
    for (const [o, w] of worn) splat[o * 4] = Math.max(splat[o * 4], 255 * mark * w);
  };
  const half = TAR / 2 + VERGE + CELL * 0.75;
  const bog = grade(through([[-398, 632], [-368, 652], [-300, 650], [-222, 612], [-160, 560], [-96, 520], [-30, 478], [24, 420], [62, 366], [84, 330], [95, 300]]), 7000, undefined, GLEN[0].y);
  const foot = GLEN[GLEN.length - 1];
  const down = grade(through([[foot.x, foot.z], [161, -398], [160, -432], [184, -462], [236, -484], [300, -506], [352, -534], [384, -566]]), 500, foot.y, 4.2);
  lay(bog, half, 20, 1, TAR / 2 + 0.4, 0); lay(GLEN, half, 9, 1, TAR / 2 + 0.4, 0); lay(down, half, 9, 1, TAR / 2 + 0.4, 0);
  // up along the cliffs, as near the edge as is safe
  const peak = { x: 0, z: 0, y: 0 }; for (let z = -200; z < 60; z += 3) for (let x = -620; x < -380; x += 3) { const y = heightAt(x, z); if (y > peak.y) { peak.x = x; peak.z = z; peak.y = y; } }
  for (let j = Math.floor((peak.z - 16 + HALF) / CELL); j < (peak.z + 16 + HALF) / CELL; j++) for (let i = Math.floor((peak.x - 16 + HALF) / CELL); i < (peak.x + 16 + HALF) / CELL; i++) {
    const d = Math.hypot(-HALF + i * CELL - peak.x, -HALF + j * CELL - peak.z), o = j * N + i; heights[o] = lerp(peak.y - 1.8 + 0.2 * nA.at(i * 0.3, j * 0.3), heights[o], smooth(4.5, 15, d));
  }
  const climb = grade(through([[-404, 640], [-352, 630], [-292, 606], [-240, 566], [-222, 516], [-240, 462], [-256, 414], [-268, 356], [-272, 300], [-280, 246], [-304, 192], [-338, 128], [-372, 74], [-410, 32], [-448, -14], [-484, -58], [peak.x + 3, peak.z + 4]]), 30);
  // level ground for the houses, and the way up to each door
  const homes = plots({ glen: GLEN, low: down });
  for (const p of homes) {
    const y = lerp(heightAt(p.x, p.z), heightAt(p.to.x, p.to.z), 0.5), R = 13.5; for (let j = Math.floor((p.z - R + HALF) / CELL); j <= (p.z + R + HALF) / CELL; j++) for (let i = Math.floor((p.x - R + HALF) / CELL); i <= (p.x + R + HALF) / CELL; i++) { const o = j * N + i; heights[o] = lerp(y, heights[o], smooth(7.4, R, Math.hypot(-HALF + i * CELL - p.x, -HALF + j * CELL - p.z))); }
    const way = through(pathTo(p).map((q): [number, number] => [q.x, q.z])), end = heightAt(p.to.x, p.to.z);
    lay(way.map((q, k) => ({ ...q, y: lerp(y, end, smooth(0.2, 0.95, k / (way.length - 1))) })), 0.9, 1.6, 0.9, 0.9);
  }
  { const n = 24; lay(Array.from({ length: n + 1 }, (_, k) => { const s = (k / n) * SLIP.long; return { ...slipWorld(0, s), y: slipLevel(s) - 0.22 }; }), SLIP.half + 0.2, 2.4, 0.8, 1.6); const e = down[down.length - 1]; lay([e, { ...slipWorld(0, 0.6), y: SLIP.y0 - 0.03 }], 2.4, 2.6, 1, TAR / 2 + 0.4, 0); }
  { // how steep it is, evened out over a dozen metres
    const at: number[] = [0]; for (let k = 1; k < climb.length; k++) at.push(at[k - 1] + Math.hypot(climb[k].x - climb[k - 1].x, climb[k].z - climb[k - 1].z));
    const level = (s: number) => { let k = 0; while (k < at.length - 2 && at[k + 1] < s) k++; return lerp(climb[k].y, climb[k + 1].y, clamp((s - at[k]) / (at[k + 1] - at[k] || 1), 0, 1)); };
    for (let s = 0; s <= at[at.length - 1] + 4; s += stray.every) stray.steep.push(smooth(0.18, 0.42, Math.abs(level(s + 6) - level(s - 6)) / 12) * smooth(at[at.length - 1] - 4, at[at.length - 1] - 16, s));
  }
  lay(climb, 1.3, 3.2, 0.94, 1.7, 2);
  { // beside it, crests as sharp as the edge of a box are worn round: the ground is drawn too coarsely to carry them, and they show as ruled lines against the sky
    const by = new Map<number, number>(), of = new Map<number, number>(), R = 20, r = Math.ceil(R / CELL);
    for (const p of climb) { const i0 = Math.round((p.x + HALF) / CELL), j0 = Math.round((p.z + HALF) / CELL); for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) { const o = j * N + i, d = Math.hypot(-HALF + i * CELL - p.x, -HALF + j * CELL - p.z); if (d < R && d < (by.get(o) ?? R)) { by.set(o, d); of.set(o, p.y); } } }
    for (const [o, d] of by) { const most = of.get(o)! + 0.4 + 0.72 * Math.max(0, d - 2.2), over = heights[o] - most; if (over > 0) heights[o] -= over * 0.62 * smooth(1.6, 5, d) * smooth(R, 9, d); } // where the way goes through a gap, its sides lie back
    for (let pass = 0; pass < 10; pass++) {
      const cut: [number, number][] = [];
      for (const [o, d] of by) { const e = heights[o] - (heights[o - 1] + heights[o + 1] + heights[o - N] + heights[o + N]) / 4 - 0.22; if (e > 0) cut.push([o, 0.6 * e * smooth(3.0, 5.5, d) * smooth(R, 13, d)]); }
      for (const [o, e] of cut) heights[o] -= e;
    }
  }
  const strandWay = grade(through([[160, -432], [142, -466], [96, -492], [40, -510]]), 10); lay(strandWay, 1.3, 3, 0.94, 1.0);
  // the burn: off the headwall where the land gathers it, down beside the last bends, once under the road, and away to the strand
  const burn = grade(through([[262, 186], [252, 185], [247, 176], [236, 175], [233, 165], [222, 162], [220, 150], [210, 143], [211, 130], [205, 118], [220, 88], [237, 62], [257, 40], [258, 20], [243, 2], [222, -20], [200, -44], [186, -84], [181, -122], [180, -160], [174, -200], [169, -232], [160, -262], [149, -292], [146, -336], [147, -384], [147, -424], [139, -448], [134, -480], [126, -508], [120, -534]]), 8);
  for (let k = 0; k < burn.length; k++) burn[k].y = Math.min(burn[k].y - 0.5, k ? burn[k - 1].y - 0.012 : 1e9); // water goes down
  const roads = [bog, GLEN, down], tarred = (x: number, z: number) => roads.some((L) => L.some((p) => Math.abs(p.x - x) < 7 && Math.hypot(p.x - x, p.z - z) < 5.3)); // there it is in a pipe
  lay(burn, 0.5, 2.9, 1, 1.9, 2, tarred, false);
  const burnAt = (x: number, z: number) => { let d = 1e9; for (const p of burn) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2); return Math.sqrt(d); };

  // ---- the blanket bog: where it lies wet and nearly level the peat has broken into hags, with bare black channels winding between them
  const wetland = (x: number, z: number) => smooth(-0.02, 0.22, nA.fbm(x * 0.0085 + 21, z * 0.0085 + 4, 2) + 0.26);
  const clearOf = (x: number, z: number) => {
    const o = clamp(Math.round((z + HALF) / CELL), 0, N - 1) * N + clamp(Math.round((x + HALF) / CELL), 0, N - 1), s = clamp(Math.round((z + HALF) / MC), 0, M - 1) * M + clamp(Math.round((x + HALF) / MC), 0, M - 1);
    let k = smooth(3.6, 6.8, Math.min(tar[o * 4 + 1], tar[o * 4 + 3]) / 32) * smooth(60, 8, splat[s * 4]) * smooth(0.46, 0.28, rim[s]) * smooth(10, 24, into[s]);
    if (k > 0) for (const p of homes) k *= smooth(20, 32, Math.hypot(p.x - x, p.z - z)); if (k > 0) k *= smooth(5, 9, burnAt(x, z)) * smooth(30, 44, Math.hypot(green.x - x, green.z - z)); return k;
  };
  const hagAt = (x: number, z: number, h: number) => {
    if (h < 34 || h > 185) return 0; const wet = wetland(x, z); if (wet <= 0) return 0;
    const c = Math.abs(nB.fbm(x * 0.026 + 3, z * 0.026 + 17, 2) + 0.12 * nC.at(x * 0.11, z * 0.11)), w = smooth(0.125 + 0.04 * wet, 0.055, c); return w > 0 ? w * wet * clearOf(x, z) * smooth(34, 40, h) : 0;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i, h = heights[o]; if (h < 34 || h > 185) continue; const k = hagAt(-HALF + i * CELL, -HALF + j * CELL, h); if (k > 0) heights[o] = h - 0.85 * k; }

  // ---- what grows where -------------------------------------------------------------------------
  const nrm = (x: number, z: number, out: P3 = { x: 0, y: 1, z: 0 }) => {
    const nx = heightAt(x - CELL, z) - heightAt(x + CELL, z), nz = heightAt(x, z - CELL) - heightAt(x, z + CELL), l = 1 / Math.hypot(nx, 2 * CELL, nz);
    out.x = nx * l; out.y = 2 * CELL * l; out.z = nz * l; return out;
  };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const o = j * M + i, x = -HALF + i * MC, z = -HALF + j * MC, h = heights[Math.min(N - 1, j * 2) * N + Math.min(N - 1, i * 2)];
    const n1 = nB.fbm(x * 0.0115 + 60, z * 0.0115, 3), n2 = nC.at(x * 0.045, z * 0.045), g = x > -20 && x < 330 ? smooth(150, 60, Math.abs(x - 170)) * smooth(250, 170, z) : 0;
    const wild = 0.40 * smooth(24, 70, h) - 0.75 * g * smooth(120, 80, h);
    splat[o * 4 + 1] = 255 * smooth(-0.05, 0.42, n1 * 0.9 + n2 * 0.2 - 0.12 + wild - 0.44 * smooth(34, 44, h) * wetland(x, z));
    const beach = smooth(-240, -228, x) * smooth(400, 345, x) * smooth(-440, -490, z), cove = 0;
    splat[o * 4 + 2] = 255 * clamp(Math.max(beach * smooth(5.2, 2.2, h + n2 * 0.9), smooth(1.4, 0.2, h) , cove, hagAt(x, z, h)), 0, 1); // high up this is bare peat, not sand
    let sum = 0; for (const [a, b] of [[-6, 0], [6, 0], [0, -6], [0, 6]]) sum += low[clamp(j + b, 0, M - 1) * M + clamp(i + a, 0, M - 1)];
    splat[o * 4 + 3] = clamp(128 + (low[o] - sum / 4) * 18, 0, 255);
  }
  const mask = (ch: number) => (x: number, z: number) => {
    const fx = clamp((x + HALF) / MC, 0, M - 1.001), fz = clamp((z + HALF) / MC, 0, M - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = (j * M + i) * 4 + ch;
    return lerp(lerp(splat[o], splat[o + 4], u), lerp(splat[o + M * 4], splat[o + M * 4 + 4], u), v) / 255;
  };
  const pathAt = mask(0), heathAt = mask(1), sandAt = mask(2), tmp: P3 = { x: 0, y: 1, z: 0 }, slopeAt = (x: number, z: number) => 1 - nrm(x, z, tmp).y;
  const inland = (x: number, z: number) => into[clamp(Math.round((z + HALF) / MC), 0, M - 1) * M + clamp(Math.round((x + HALF) / MC), 0, M - 1)];
  const spot = (x: number, z: number, tx: number, tz: number): PSpot => ({ position: { x, y: heightAt(x, z), z }, yaw: Math.atan2(tx - x, tz - z) });
  const top = climb[climb.length - 1];
  return {
    heights, splat, heightAt, normalAt: nrm, slopeAt, pathAt, heathAt, sandAt, inland, tar, homes, bog, glen: GLEN, low: down, climb, wander, burn, burnAt,
    biomeAt(x, z) {
      const h = heightAt(x, z); if (h < 0) return h > -3 ? 'seabed' : 'sea';
      const sl = slopeAt(x, z); if (sl > 0.4) return 'cliff'; if (h > 150) return 'summit'; if (sl > 0.26) return 'rock';
      return h < 30 && sandAt(x, z) > 0.5 ? 'beach' : heathAt(x, z) > 0.5 ? 'moor' : 'meadow';
    },
    sites: {
      bunglass: spot(green.x, green.z - 5, -462, 60), summit: spot(top.x, top.z, green.x, green.z),
      glenTop: spot(GLEN[0].x, GLEN[0].z, GLEN[8].x, GLEN[8].z), glenFoot: spot(foot.x, foot.z, 160, -432),
      strand: spot(40, -510, -60, -560), caves: spot(-190, -548, -250, -580), quay: spot(384, -566, 368, -604), slip: spot(slipWorld(0.6, 24).x, slipWorld(0.6, 24).z, slipWorld(3.6, 32).x, slipWorld(3.6, 32).z),
    },
  };
}
