import * as THREE from 'three';
import type { Collider, Ctx, GameState, Sites, World } from '../core/types';
import { seaAt } from '../core/swell';
import { Builder, Surf } from './build';
import type { Island } from './island';
import type { LandTextures } from './land';
import { FAR, type Plot, type Plots } from './plots';
import type { Week } from './week';

type V3 = [number, number, number];
type DryWall = (b: Builder, y: number, pts: [number, number][], height: number, o?: { thick?: number; top?: (t: number) => number; cope?: boolean; size?: number }) => void;
/** `buried` is `after`, and he lies there himself */
export type Stage = 'before' | 'found' | 'after' | 'buried' | null;
export type Clue = 'stick' | 'moss' | 'raddle' | 'docket' | 'keel';

/** Where things lie in the field, across it and up it: he is along the foot of the wall at its head, which is the one between his land and Packie's */
const HEAD = -FAR.z, LIE = { x: -1.0, z: HEAD + 0.78 } as const;
const STAND: Record<'stick' | 'moss' | 'raddle' | 'docket', readonly [number, number]> = { moss: [-3.45, HEAD + 1.35], raddle: [-1.55, HEAD + 3.2], docket: [0.95, HEAD + 2.0], stick: [4.1, HEAD + 1.45] };
const STONE = { x: -2.62, z: HEAD + 0.86 }, SOCKET = { x: -4.75, z: HEAD + 2.3 }, STICK = { x: 4.15, z: HEAD + 0.30 };
/** The middle of his grave, up from the wall he was found under. How far across is chosen for each island (plants.ts keeps the grass off it) */
const GRAVE = HEAD + 2.45;

/** Manus Friel's far field, the mark on the strand, and Condy Boyce's boat. */
export class Friel {
  /** What the story needs to know of it */
  readonly farField: (NonNullable<Sites['farField']> & { /** Where one stands at his grave, facing the cross, once the field is `buried` */ grave?: { position: THREE.Vector3; yaw: number } }) | undefined;
  readonly keel: Sites['keel'];
  /** Condy's boat, for whoever has to sail her or sink her. Give her back with `hold` false. Waterline at 0, bow +z. */
  readonly boat = { object: new THREE.Group() as THREE.Object3D, moored: new THREE.Vector3(), yaw: 0, held: false, /** Keeps the sea out of her. Hide it as she fills */ dry: null as THREE.Object3D | null };
  private stage: Stage = null;
  private gone = new Set<Clue>();
  private inPort = false;
  private slope = new THREE.Vector3();
  private sea: World;
  private low: boolean;

  constructor(private ctx: Ctx, private island: Island, private week: Week, private built: THREE.Material, private colliders: Collider[], private kit: { dryWall: DryWall }, private plots: Plots, private tex: LandTextures) {
    this.low = ctx.quality === 'low';
    this.sea = { heightAt: island.heightAt } as World;
    const h = island.heightAt, v = (x: number, z: number) => new THREE.Vector3(x, h(x, z), z), f = plots.far, k = plots.keel;
    if (f) {
      const at = (x: number, z: number) => { const [X, Z] = spun(f, x, z); return v(X, Z); };
      this.farField = {
        position: at(0, FAR.z - 0.9), yaw: f.yaw + Math.PI, body: at(LIE.x, LIE.z), lie: f.yaw - Math.PI / 2,
        clues: { stick: at(...STAND.stick), moss: at(...STAND.moss), raddle: at(...STAND.raddle), docket: at(...STAND.docket) },
        lies: { stick: at(STICK.x + 0.08, STICK.z + 0.32).add(new THREE.Vector3(0, 0.4, 0)), moss: at(STONE.x, STONE.z) },
      };
      tex.uFar.value[0].set(f.x, f.z, Math.sin(f.yaw), Math.cos(f.yaw));
      this.field(f);
    }
    if (k) { this.keel = { position: v(k.x, k.z), yaw: k.yaw }; tex.uFar.value[2].set(k.x, k.z, Math.sin(k.yaw), Math.cos(k.yaw)); }
    this.condy();
  }

  set(stage: Stage) { this.stage = stage; this.gone.clear(); this.show(); }
  taken(clue: Clue) { this.gone.add(clue); this.show(); }
  /** Somebody has been over the mark of the keel with his boot */
  rubbed(k: number) { this.rub = k; this.tex.uFar.value[1].w = k; }
  private rub = 0;
  /** Condy's boat lying at the pier, or away */
  port(on: boolean) { this.inPort = on; if (on) this.boat.held = false; this.show(); }
  private show() {
    this.tex.uFar.value[1].set(this.stage === 'found' ? 1 : this.stage === 'buried' ? -20 - this.across : 0, this.stage === 'found' ? 1 : 0, this.stage === 'found' && !this.gone.has('moss') ? 1 : 0, this.rub);
    this.week.show();
  }

  private field(f: Plot) {
    const { week, kit, low } = this, H = 1.22, always = () => true, found = () => this.stage === 'found';
    // three sides of it and half the front either way: corners rounded, as a wall that was built by hand has them
    const X = FAR.x, Z = FAR.z, side: [number, number][] = [[1.55, Z], [X - 1.8, Z], [X - 0.4, Z - 0.5], [X, Z - 2], [X + 0.15, 0], [X, -Z]], left = side.map(([x, z]): [number, number] => [-x, z]);
    week.part('far-walls', f, always, (b, y, g) => {
      b.set(Surf.Stone, 0x9d988e);
      kit.dryWall(b, y, side, H, { cope: true, thick: 0.58 }); kit.dryWall(b, y, left.reverse(), H, { cope: true, thick: 0.58 });
      // a tall stone either side of the gap, one of them leaning a little
      for (const s of [-1, 1]) { const x = s * 1.36, G = g(x, Z); b.set(Surf.Stone, 0x8c8980); b.box(x, G - 0.4, Z, 0.40, 1.95, 0.36, { round: true, worn: true, jit: 0.09, taper: 0.78, roll: s * 0.03 + 0.02 }); week.post(b, x, Z, 0.24, 1.5); }
      // a hurdle of driftwood, drawn back against the wall inside
      b.set(Surf.Wood, 0x8d8069); const G = (x: number) => g(x, Z - 0.62) + 0.06;
      for (let k = 0; k < 4; k++) b.bar([1.75, G(1.75) + 0.16 + k * 0.27, Z - 0.60], [4.15, G(4.15) + 0.14 + k * 0.27, Z - 0.56], 0.034, 5, 0.026);
      for (const x of [1.85, 2.95, 4.05]) b.bar([x, G(x), Z - 0.66], [x + 0.03, G(x) + 1.12, Z - 0.60], 0.036, 5); b.bar([1.85, G(1.85) + 0.1, Z - 0.69], [4.05, G(4.05) + 1.0, Z - 0.63], 0.024, 5);
    });
    // the wall between them. Nothing has fallen out of it; a few of the stones along its top have been thrown down to look as if it had
    const head: [number, number][] = Array.from({ length: 12 }, (_, k): [number, number] => [-X + (k / 11) * 2 * X, HEAD + 0.12 * Math.sin(k * 1.3)]);
    week.part('far-head', f, () => !found(), (b, y) => { b.set(Surf.Stone, 0x9d988e); kit.dryWall(b, y, head, H, { cope: true, thick: 0.62 }); });
    week.part('far-head-found', f, found, (b, y) => { b.set(Surf.Stone, 0x9d988e); kit.dryWall(b, y, head, H, { cope: true, thick: 0.62, top: (t) => 1 - 0.09 * near(t * 2 * X - X, -2.35, 1.05) }); });
    week.part('far-fallen', f, found, (b, _y, g) => {
      const r = this.ctx.rng('world/friel/fallen');
      // round about him, as if they had come down on him: none on the coat or the hand he holds out, and room beside him for the dog
      const down: [number, number, number][] = [[-3.05, 0.42, 0.30], [-2.15, 0.36, 0.26], [-3.35, 0.95, 0.24], [-2.80, 1.50, 0.27], [-1.60, 2.42, 0.20], [-0.45, 2.30, 0.25], [-3.35, 1.85, 0.21], [-1.05, 2.65, 0.17], [0.85, 1.45, 0.22], [-2.45, 2.25, 0.16], [0.75, 0.45, 0.24], [-0.25, 0.30, 0.18]];
      down.forEach(([x, d, w], k) => { const z = HEAD + d; b.set(Surf.Stone, [0xa29d93, 0x8f8b83, 0x99948a, 0xaaa59a][k % 4]); const how = { turn: r() * 6, tilt: (r() - 0.5) * 0.5, roll: (r() - 0.5) * 0.6 }; b.loose(x, g(x, z) - 0.05, z, w * 1.5, w * 0.84, w * 1.12, how); });
    });
    week.part('far-stick', f, () => found() && !this.gone.has('stick'), (b, _y, g) => {
      // blackthorn, with the knob left on it and the stumps of its thorns
      const G = g(STICK.x, STICK.z + 0.52), P = (t: number): V3 => [STICK.x + 0.16 * t + 0.012 * Math.sin(t * 9), G - 0.02 + t * 1.02, STICK.z + 0.52 - 0.40 * t + 0.010 * Math.sin(t * 13)];
      b.set(Surf.Wood, 0x3a2219); const n = low ? 6 : 10; for (let k = 0; k < n; k++) b.bar(P(k / n), P((k + 1) / n), 0.0125 + 0.004 * k / n, 7, 0.0125 + 0.004 * (k + 1) / n);
      const e = P(1); b.rock(e[0], e[1] - 0.02, e[2], 0.062, 0.062, 0.056); b.set(Surf.Metal, 0x6d6a63); b.bar(P(0), P(0.035), 0.0145, 7);
      b.set(Surf.Wood, 0x4a2d20); for (let k = 0; k < 7; k++) { const p = P(0.15 + k * 0.115), a = k * 2.4; b.bar(p, [p[0] + Math.cos(a) * 0.024, p[1] + 0.012, p[2] + Math.sin(a) * 0.024], 0.007, 5, 0.003); }
    });
    // the stone that was carried: the side that lay in the ground is up, and its moss is underneath
    week.part('far-moss', f, () => found() && !this.gone.has('moss'), (b, _y, g) => {
      const { x, z } = STONE, G = g(x, z), r = this.ctx.rng('world/friel/moss');
      b.trodden = true; b.set(Surf.Stone, 0x9a8f7e); b.loose(x, G + 0.005, z, 0.38, 0.225, 0.29, { turn: 0.5, tilt: 0.12 }); b.trodden = false;
      b.set(Surf.Lime, 0x7f6d55); b.rock(x + 0.02, G + 0.186, z - 0.01, 0.25, 0.046, 0.18, 0.95); // earth still on it
      // a mat of it round the foot, torn along its upper edge
      const n = low ? 26 : 44, q = 0.5, P = (k: number, out: number, up: number): V3 => { const a = (k / n) * 6.2832, c = Math.cos(a), s = Math.sin(a), u = Math.sign(c) * Math.abs(c) ** 0.5 * 0.186 * out, w = Math.sign(s) * Math.abs(s) ** 0.5 * 0.137 * out; return [x + u * Math.cos(q) + w * Math.sin(q), G + up, z - u * Math.sin(q) + w * Math.cos(q)]; };
      const top = Array.from({ length: n }, (_, k) => 0.060 + 0.022 * Math.sin(k * 0.7) + 0.012 * Math.sin(k * 1.9 + 1) + r() * 0.012);
      for (let k = 0; k < n; k++) { const m = (k + 1) % n; b.set(Surf.Lime, [0x4b5c26, 0x455522, 0x52632b, 0x415020][(k * 7) % 4]); b.quad(P(k + 1, 1.13, -0.03), P(k, 1.13, -0.03), P(k, 1.12, top[k] * 0.55), P(k + 1, 1.12, top[m] * 0.55), 0.8); b.quad(P(k + 1, 1.12, top[m] * 0.55), P(k, 1.12, top[k] * 0.55), P(k, 0.97, top[k]), P(k + 1, 0.97, top[m]), 1.1); }
    });
    week.part('far-after', f, () => this.stage === 'after' || this.stage === 'buried', (b, _y, g) => {
      // clean stones among the grey ones, put in from either side
      const r = this.ctx.rng('world/friel/mended');
      for (const s of [-1, 1]) for (let k = 0; k < 26; k++) { const x = -5.5 + r() * 9.5, yy = 0.12 + r() * 0.92, w = 0.2 + r() * 0.16; b.set(Surf.Stone, [0xc4bdae, 0xb8b0a0, 0xcbc6ba][k % 3]); b.box(x, g(x, HEAD) + yy - 0.07, HEAD + 0.12 * Math.sin((x + X) / (2 * X) * 14.3) + s * (0.262 - 0.05 * yy), w * 1.3, 0.17, 0.13, { round: true, worn: !low, jit: 0.12, turn: (r() - 0.5) * 0.1 }); }
      const cx = LIE.x + 0.2, cy = g(cx, HEAD) + H + 0.18, cz = HEAD + 0.12 * Math.sin((cx + X) / (2 * X) * 14.3); b.set(Surf.Stone, 0xb8b0a0); b.box(cx, cy, cz, 0.62, 0.11, 0.56, { round: true, worn: !low, jit: 0.03, turn: 0.06 }); cap(b, cx, cy + 0.115, cz);
    });
    { // on level ground, where it is seen as soon as she stands in the gap
      const h = this.island.heightAt, G = (x: number, z: number) => h(...spun(f, x, z)), eye = G(0, Z + 0.5) + 1.6; let best = -Infinity;
      for (const x of [5.6, 3.6, -7.2]) {
        let clear = 9; for (let k = 1; k < 24; k++) { const t = k / 24; clear = Math.min(clear, eye + (G(x, GRAVE) + 0.15 - eye) * t - G(x * t, Z + 0.5 + (GRAVE - Z - 0.5) * t)); }
        const worth = Math.min(0.1, clear) * 6 - Math.abs(G(x + 0.6, GRAVE) - G(x - 0.6, GRAVE)) - Math.abs(G(x, GRAVE + 1) - G(x, GRAVE - 1)) * 0.6 + (x === 5.6 ? 0.05 : 0); if (worth > best) { best = worth; this.across = x; }
      }
    }
    { const [gx, gz] = spun(f, this.across, GRAVE + 1.9); this.farField!.grave = { position: new THREE.Vector3(gx, this.island.heightAt(gx, gz), gz), yaw: f.yaw + Math.PI }; }
    week.part('far-grave', f, () => this.stage === 'buried', (b, _y, g) => this.grave(b, g));
    week.part('far-hut', f, always, (b, y, g) => this.hut(b, y, g));
  }

  /** Low, of cut sods with field stones laid round and on them; a cross of two boards, and flowers in a jam jar. */
  private across = 5.6;
  private grave(b: Builder, g: (x: number, z: number) => number) {
    const { low } = this, r = this.ctx.rng('world/friel/grave'), x = this.across, z = GRAVE, L = 1.02, W = 0.47;
    const up = (u: number, v: number) => 0.22 * Math.max(0, 1 - Math.abs(u / W) ** 2.4) * Math.max(0, 1 - Math.abs(v / L) ** 3.4) ** 0.7;
    // the mound, black earth where the sods have not met
    const n = low ? 6 : 10, m = low ? 9 : 15, P = (i: number, j: number): V3 => { const u = ((i / n) * 2 - 1) * W, v = ((j / m) * 2 - 1) * L; return [x + u, g(x + u, z + v) + up(u, v) - 0.03, z + v]; };
    b.set(Surf.Lime, 0x3a2c20); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) b.quad(P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j));
    // sods laid across it, cut with a spade and patted down, each a little domed and sunk at its edges, with its own grass still on it
    for (let j = 0; j < 7; j++) for (let i = 0; i < 3; i++) {
      const u0 = (i - 1) * 0.285 + (r() - 0.5) * 0.02, v0 = -0.84 + j * 0.28 + (r() - 0.5) * 0.02, q = low ? 3 : 4, shade = 0.80 + r() * 0.35, wry = (r() - 0.5) * 0.10, tint = [0x566233, 0x616a39, 0x4b582d, 0x686b3c][Math.floor(r() * 4)];
      const S = (a: number, c: number): V3 => { const da = a / q - 0.5, dc = c / q - 0.5, u = u0 + da * 0.282 - dc * wry, v = v0 + dc * 0.265 + da * wry, edge = Math.max(Math.abs(da), Math.abs(dc)) * 2; return [x + u, g(x + u, z + v) + up(u, v) + 0.035 - 0.040 * edge ** 4, z + v]; };
      b.set(Surf.Lime, tint); for (let a = 0; a < q; a++) for (let c = 0; c < q; c++) b.quad(S(a, c + 1), S(a + 1, c + 1), S(a + 1, c), S(a, c), shade * (0.9 + 0.2 * r()));
      for (let k = low ? 11 : 20; k--; ) { const e = S(r() * q, r() * q), a = r() * 6.283, h = 0.03 + 0.045 * r(); b.set(Surf.Paint, [0x5d6a2c, 0x6f7436, 0x4b5a25, 0x8a8247][Math.floor(r() * 4)]); b.bar([e[0], e[1] - 0.012, e[2]], [e[0] + Math.cos(a) * h * 0.7, e[1] + h, e[2] + Math.sin(a) * h * 0.7], 0.0075, 3, 0.0015); }
    }
    // stones from the field, close round the edge, and a few of the whitest along the top
    const around = low ? 19 : 24; for (let k = 0; k < around; k++) {
      const a = (k / around) * 6.2832 + (r() - 0.5) * 0.1, c = Math.cos(a), s = Math.sin(a), px = x + Math.sign(c) * Math.abs(c) ** 0.6 * (W + 0.06), pz = z + Math.sign(s) * Math.abs(s) ** 0.6 * (L + 0.05), w = 0.15 + r() * 0.10;
      b.set(Surf.Stone, [0xa29d93, 0x8f8b83, 0xb1aca0, 0x99948a][Math.floor(r() * 4)]); b.loose(px, g(px, pz) + 0.02, pz, w * 1.25, w * 0.8, w, { turn: r() * 6, tilt: (r() - 0.5) * 0.4, roll: (r() - 0.5) * 0.4, small: true, r });
    }
    for (let k = 0; k < 5; k++) { const v = -0.55 + k * 0.30 + (r() - 0.5) * 0.1, u = (r() - 0.5) * 0.16; b.set(Surf.Stone, 0xd8d4ca); b.loose(x + u, g(x + u, z + v) + up(u, v) + 0.035, z + v, 0.13 + r() * 0.05, 0.085, 0.11, { turn: r() * 6, small: true, r }); }
    // the cross: two boards that were something else once, and his name cut in the one across
    const cz = z - L - 0.14, G = g(x, cz), lean = 0.025, bx = (h: number) => x + lean * h;
    b.set(Surf.Wood, 0xa58a63); b.box(x, G - 0.3, cz, 0.105, 1.48, 0.038, { roll: -lean, jit: 0.02 }); b.set(Surf.Wood, 0xb0946b); b.box(bx(0.84), G + 0.76, cz + 0.036, 0.72, 0.135, 0.032, { roll: -lean, jit: 0.02 });
    b.set(Surf.Metal, 0x4a4641); for (const s of [-1, 1]) b.rock(bx(0.83) + s * 0.028, G + 0.80 + s * 0.035, cz + 0.054, 0.014, 0.014, 0.008);
    const FONT: Record<string, [number, number, number, number][]> = {
      M: [[0, 0, 0, 1], [0, 1, 0.5, 0.35], [0.5, 0.35, 1, 1], [1, 1, 1, 0]], '.': [[0, 0, 0, 0.09]], F: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.52, 0.7, 0.52]],
      R: [[0, 0, 0, 1], [0, 1, 0.8, 0.96], [0.8, 0.96, 0.8, 0.55], [0.8, 0.55, 0, 0.5], [0.3, 0.5, 0.95, 0]], I: [[0, 0, 0, 1]], E: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.52, 0.7, 0.52], [0, 0, 0.9, 0]], L: [[0, 1, 0, 0], [0, 0, 0.85, 0]],
    };
    b.set(Surf.Paint, 0x1d1510); let at = -0.221; const H = 0.078, zz = cz + 0.0535;
    for (const [q, wide, gap] of [['M', 0.066, 0.022], ['.', 0, 0.056], ['F', 0.046, 0.026], ['R', 0.050, 0.030], ['I', 0, 0.030], ['E', 0.046, 0.024], ['L', 0.046, 0]] as const) {
      const Q = (u: number, v: number): V3 => { const X = at + u * wide, Y = 0.793 + v * H - lean * X; return [bx(0.84) + X, G + Y, zz]; };
      for (const [a, c, d, e] of FONT[q]) b.bar(Q(a, c), Q(d, e), 0.0072, low ? 4 : 5);
      at += wide + gap;
    }
    // sea pinks, daisies and a buttercup or two
    const jx = x + 0.23, jz = cz + 0.24, jg = g(jx, jz) + up(0.23, jz - z) + 0.005, seg = low ? 8 : 12; b.set(Surf.Slate, 0xa9c2c0);
    b.lathe(jx, jz, [[0.036, jg], [0.040, jg + 0.012], [0.040, jg + 0.095], [0.032, jg + 0.110], [0.034, jg + 0.128], [0.029, jg + 0.128], [0.028, jg + 0.09], [0, jg + 0.088]], seg);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4, o = 0.035 + 0.055 * r(), t = 0.24 + 0.09 * r(), e: V3 = [jx + Math.cos(a) * o, jg + t, jz + Math.sin(a) * o]; b.set(Surf.Paint, 0x4c6a2c); b.bar([jx + Math.cos(a) * 0.012, jg + 0.10, jz + Math.sin(a) * 0.012], e, 0.0035, 3);
      const c = [0xd98aa8, 0xf2eee2, 0xd98aa8, 0xe8b923, 0xf2eee2][k % 5]; b.set(Surf.Paint, c); b.rock(e[0], e[1], e[2], c === 0xf2eee2 ? 0.052 : 0.040, c === 0xf2eee2 ? 0.014 : 0.030, c === 0xf2eee2 ? 0.052 : 0.040); if (c === 0xf2eee2) { b.set(Surf.Paint, 0xe0ac1c); b.rock(e[0], e[1] + 0.010, e[2], 0.018, 0.010, 0.018); }
    }
  }

  /** Where he slept when the ewes were lambing, or when he had no wish to go home: one room of dry stone under sods. */
  private hut(b: Builder, y: number, g: (x: number, z: number) => number) {
    const { low } = this, cx = -FAR.x + 2.75, cz = 1.6, W = 1.55, D = 2.05, H = 1.62, T = 0.5, r = this.ctx.rng('world/friel/hut'), size = low ? 0.5 : 0.34;
    // the gable with the door in it looks across the field
    const ex = cx + W, door = (t: number, yy: number) => Math.abs(t - 0.5) * 2 * D < 0.43 && yy < 1.42, base = Math.max(g(cx, cz), g(ex, cz + D), g(ex, cz - D), g(cx - W, cz - D), g(cx - W, cz + D));
    const ground = (x: number, z: number) => g(x, z), up = (x: number, z: number) => (base + H - g(x, z)) / (H + 0.9);
    b.set(Surf.Stone, 0x8f8b82);
    const run = (p: [number, number], q: [number, number], gable: boolean, hole?: (t: number, y: number) => boolean) => { b.wall([p, q], H + 0.9, T, { size, ground, top: (t, x, z) => Math.min(1, up(x, z) + (gable ? (1 - Math.abs(t - 0.5) * 2) * 0.80 / (H + 0.9) : 0)), hole }); };
    run([ex, cz + D], [ex, cz - D], true, door); run([cx - W, cz - D], [cx - W, cz + D], true); run([cx - W, cz + D], [ex, cz + D], false); run([ex, cz - D], [cx - W, cz - D], false);
    const wall = (x0: number, z0: number, x1: number, z1: number) => { const [ax, az] = b.world(x0, z0), [bx, bz] = b.world(x1, z1); this.colliders.push({ kind: 'box', x: (ax + bx) / 2, z: (az + bz) / 2, hx: Math.hypot(bx - ax, bz - az) / 2 + T / 2, hz: T / 2, yaw: Math.atan2(-(bz - az), bx - ax), y0: y + base - 2, y1: y + base + H + 0.4 }); };
    wall(ex, cz + D, ex, cz - D); wall(cx - W, cz + D, cx - W, cz - D); wall(cx - W, cz + D, ex, cz + D); wall(cx - W, cz - D, ex, cz - D);
    // dark within, a door of boards pulled to, a lintel
    b.set(Surf.Paint, 0x0b0907); b.quad([ex - 0.12, base - 0.3, cz + 0.6], [ex - 0.12, base - 0.3, cz - 0.6], [ex - 0.12, base + 1.5, cz - 0.6], [ex - 0.12, base + 1.5, cz + 0.6]);
    for (let k = 0; k < 5; k++) { b.set(Surf.Wood, [0x7c7466, 0x6d6558, 0x857c6b][k % 3]); b.box(ex + 0.10, g(ex, cz) + 0.03, cz - 0.33 + k * 0.165, 0.045, 1.36, 0.155, { shade: 0.8 + r() * 0.3 }); }
    b.set(Surf.Wood, 0x5f574b); for (const e of [0.25, 1.05]) b.box(ex + 0.14, g(ex, cz) + e, cz, 0.04, 0.11, 0.78); b.set(Surf.Metal, 0x2c2a28); b.box(ex + 0.17, g(ex, cz) + 0.72, cz + 0.26, 0.03, 0.10, 0.05);
    b.set(Surf.Stone, 0x7f7c75); b.box(ex + 0.02, g(ex, cz) + 1.40, cz, 0.60, 0.20, 1.35, { round: true, jit: 0.06 }); b.box(ex + 0.55, g(ex + 0.5, cz) - 0.22, cz, 0.62, 0.30, 1.05, { round: true, worn: true, jit: 0.05 });
    // sods, grown together again, hung with ropes and stones
    const rib = (e: number, lift: number): [number, number][] => Array.from({ length: 11 }, (_, i) => { const u = (i / 10) * 2 - 1; return [cz + u * (D + e), base + H + lift - 0.12 + 0.98 * (1 - Math.abs(u) ** 1.35)]; }), R = rib(0.38, 0), x0 = cx - W - 0.36, x1 = ex + 0.36;
    b.set(Surf.Thatch, 0x7d7f3e); b.thatch(R, x0, x1, 0.09);
    b.set(Surf.Thatch, 0x6a6a34); for (const s of [-1, 1]) { b.roll(Array.from({ length: 9 }, (_, k) => [x0 + (k / 8) * (x1 - x0), R[0][1] - 0.02 + (r() - 0.5) * 0.05, cz + s * (D + 0.34)]), 0.13); b.roll(R.map(([z, yy], k) => [s > 0 ? x1 - 0.04 : x0 + 0.04, yy - 0.07 + (r() - 0.5) * 0.03, k === 0 ? z + 0.08 : k === 10 ? z - 0.08 : z]), 0.13); }
    b.set(Surf.Thatch, 0x8a744a); for (const x of [cx - 1.1, cx, cx + 1.1]) { for (let k = 0; k < 10; k++) b.bar([x, R[k][1] + 0.045, R[k][0]], [x, R[k + 1][1] + 0.045, R[k + 1][0]], 0.016, 4); for (const s of [-1, 1]) { b.bar([x, R[0][1] + 0.03, cz + s * (D + 0.38)], [x, R[0][1] - 0.42, cz + s * (D + 0.46)], 0.014, 4); b.set(Surf.Stone, 0x8b877e); b.rock(x, R[0][1] - 0.58, cz + s * (D + 0.46), 0.22, 0.20, 0.17); b.set(Surf.Thatch, 0x8a744a); } }
    // what he left outside: a creepie stool, a bucket, a spade against the wall
    const sx = ex + 0.95, sz = cz + 1.35, sg = g(sx, sz); b.set(Surf.Wood, 0x8a6f4a); b.box(sx, sg + 0.30, sz, 0.36, 0.05, 0.26, { round: true, turn: 0.3 }); for (const [a, c] of [[-0.12, -0.08], [0.12, -0.08], [0, 0.1]]) b.bar([sx + a, sg + 0.31, sz + c], [sx + a * 1.4, sg - 0.02, sz + c * 1.4], 0.018, 5);
    const bx = ex + 0.62, bz = cz - 1.25, bg = g(bx, bz); b.set(Surf.Metal, 0x8f979a); b.lathe(bx, bz, [[0.11, bg], [0.155, bg + 0.27], [0.165, bg + 0.28], [0.145, bg + 0.26], [0.10, bg + 0.05], [0, bg + 0.05]], low ? 8 : 14);
    const px = ex + 0.36, pz = cz + 0.86, pg = g(px, pz); b.set(Surf.Wood, 0xa88a5c); b.bar([px + 0.14, pg + 0.34, pz], [px - 0.10, pg + 1.42, pz], 0.017, 6); b.set(Surf.Metal, 0x6d6963); b.box(px + 0.17, pg - 0.03, pz, 0.03, 0.40, 0.17, { roll: 0.22 });
  }

  /** Clinker, sixteen foot, sea green and cream, with an engine on her stern. */
  private condy() {
    const q = this.island.ruins.find((p) => p.kind === 'pier'); if (!q) return;
    const h = this.island.heightAt, side0 = (x: number) => { const [X, Z] = spun({ x: q.position.x, z: q.position.z, yaw: q.yaw }, x, 25); return h(X, Z); }, s = side0(5.2) < side0(-5.2) ? -1 : 1; // the side that the half-decker lies on; she has the outer berth
    const [x, z] = spun({ x: q.position.x, z: q.position.z, yaw: q.yaw }, s * 4.75, 28.9), b = new Builder(this.ctx.rng('world/friel/boat'), this.low); b.at(0, 0, 0, 0); const lid = launch(b, this.low);
    const o = this.boat.object; o.add(b.mesh(this.built, !this.low));
    { // nothing to see, but the sea is not drawn behind it, and so never inside the boat
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lid, 3)); const dry = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide })); dry.renderOrder = 9; o.add(dry); this.boat.dry = dry; } o.name = 'condy'; o.rotation.order = 'YXZ'; o.position.set(x, 0, z); o.rotation.y = q.yaw + 0.05; this.boat.moored.copy(o.position); this.boat.yaw = o.rotation.y; this.week.object.add(o);
    const c: Collider = { kind: 'box', x, z, hx: 0.95, hz: 2.5, yaw: q.yaw + 0.05, y0: -1, y1: 1.2 }; this.colliders.push(c); this.week.also('condy', o, () => this.inPort, [c]);
  }
  /** The boat on the water, while nobody else has the use of her */
  update(state: GameState) {
    const o = this.boat.object; if (!o.visible || !this.inPort || this.boat.held) return;
    const { x, z } = o.position, yaw = this.boat.yaw, s = Math.sin(yaw), c = Math.cos(yaw), at = (a: number, f: number) => seaAt(this.sea, x + a * c + f * s, z - a * s + f * c, state), t = state.time;
    const n = at(0, 1.8), e = at(0, -1.8), l = at(-0.7, 0), r = at(0.7, 0); this.slope.set(-Math.atan2(n - e, 3.6) * 0.8, 0, Math.atan2(r - l, 1.4) * 0.6);
    o.position.y = Math.max((n + e + l + r) / 4, this.island.heightAt(x, z) + 0.30) + 0.02 * Math.sin(t * 1.4);
    o.rotation.x = this.slope.x + 0.016 * Math.sin(t * 1.1 + 2); o.rotation.z = this.slope.z + 0.035 * Math.sin(t * 1.55);
  }
}

const near = (x: number, c: number, w: number) => { const u = Math.min(1, Math.abs(x - c) / w); return 1 - u * u * (3 - 2 * u); };
/** A point in a plot's own frame, out in the world */
export const spun = (p: Plot, x: number, z: number): [number, number] => [p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw), p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw)];

/** A flat tweed cap, set down on a wall */
function cap(b: Builder, x: number, y: number, z: number) {
  b.set(Surf.Lime, 0x6b6047); b.lathe(x, z, [[0.137, y], [0.143, y + 0.018], [0.146, y + 0.040], [0.128, y + 0.062], [0.080, y + 0.080], [0, y + 0.086]], 18);
  b.set(Surf.Lime, 0x5a513d); for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832; b.bar([x, y + 0.087, z], [x + Math.cos(a) * 0.128, y + 0.0635, z + Math.sin(a) * 0.128], 0.0022, 3); }
  // the peak
  b.set(Surf.Lime, 0x625840); for (let k = 0; k < 6; k++) { const a = 0.55 + (k / 6) * 2.04, e = 0.55 + ((k + 1) / 6) * 2.04, I = (q: number): V3 => [x + Math.cos(q) * 0.134, y + 0.024, z + Math.sin(q) * 0.134], O = (q: number): V3 => [x + Math.cos(q) * 0.130, y + 0.004, z + Math.sin(q) * 0.134 + 0.075 * Math.sin((q - 0.55) / 2.04 * Math.PI) ** 0.6]; b.quad(I(e), I(a), O(a), O(e)); b.quad(I(a), I(e), O(e), O(a)); }
  b.set(Surf.Lime, 0x575038); b.rock(x, y + 0.084, z, 0.022, 0.014, 0.022);
}

/** Condy's boat: planks lapped one over the next, thwarts, oars, and forty horses on the transom. Bow +z, waterline 0. */
export function launch(b: Builder, low: boolean): number[] {
  const n = low ? 10 : 18, m = 7, L = 5.0, Z = (t: number) => (t - 0.5) * L;
  const half = (t: number) => { const f = Math.max(0, (t - 0.42) / 0.58), a = Math.max(0, (0.42 - t) / 0.42); return 0.92 * Math.sqrt(Math.max(0, 1 - f ** 2.2)) * (1 - 0.16 * a * a) + 0.02; };
  const rail = (t: number) => 0.52 + 0.34 * Math.max(0, (t - 0.45) / 0.55) ** 2 + 0.05 * (1 - t) ** 2, keel = (t: number) => -0.26 + 0.34 * Math.max(0, (t - 0.74) / 0.26) ** 2;
  /** Along her, and up plank by plank; `out` stands the lower edge of each plank proud of the one below */
  const S = (i: number, v: number, s: number, out = 0): V3 => { const t = i / n, w = half(t) * Math.min(1, 0.06 + 0.97 * v ** 0.55) + out; return [s * w, keel(t) + (rail(t) - keel(t)) * v ** 1.35, Z(t) + 0.26 * v * Math.max(0, t - 0.8) * 4]; };
  for (const s of [-1, 1]) for (let j = 0; j < m; j++) {
    b.set(Surf.Paint, j < 2 ? 0x6d2a22 : j === m - 1 ? 0xeee6cf : 0x2e6e62);
    for (let i = 0; i < n; i++) {
      const v0 = j / m, v1 = (j + 1) / m, p = [S(i, v0, s, 0.026), S(i + 1, v0, s, 0.026), S(i + 1, v1, s, 0.004), S(i, v1, s, 0.004)], e = [S(i, v0, s, 0.002), S(i + 1, v0, s, 0.002)];
      if (s > 0) { b.quad(p[1], p[0], p[3], p[2]); b.quad(e[1], e[0], p[0], p[1], 0.45); } else { b.quad(p[0], p[1], p[2], p[3]); b.quad(e[0], e[1], p[1], p[0], 0.45); }
      const q = [S(i, v0, s, -0.02), S(i + 1, v0, s, -0.02), S(i + 1, v1, s, -0.02), S(i, v1, s, -0.02)]; b.set(Surf.Paint, 0xc9c1a8); if (s > 0) b.quad(q[0], q[1], q[2], q[3], 0.75 + 0.05 * (j % 2)); else b.quad(q[1], q[0], q[3], q[2], 0.75 + 0.05 * (j % 2)); b.set(Surf.Paint, j < 2 ? 0x6d2a22 : j === m - 1 ? 0xeee6cf : 0x2e6e62);
    }
    // the transom, plank by plank, and its inner side
    const a = S(0, j / m, -1), c = S(0, (j + 1) / m, -1); b.set(Surf.Wood, 0x7a4f2c); if (s > 0) { b.quad([a[0], a[1], a[2]], [c[0], c[1], c[2]], [-c[0], c[1], c[2]], [-a[0], a[1], a[2]]); b.quad([-a[0], a[1], a[2] + 0.035], [-c[0], c[1], c[2] + 0.035], [c[0], c[1], c[2] + 0.035], [a[0], a[1], a[2] + 0.035], 0.7); }
  }
  // gunwale, stem, ribs, boards underfoot
  b.set(Surf.Wood, 0xa67c49); for (const s of [-1, 1]) for (let i = 0; i < n; i++) b.bar(S(i, 1, s), S(i + 1, 1, s), 0.028, 6); b.bar(S(0, 1, -1), S(0, 1, 1), 0.028, 6);
  { const P = (v: number): V3 => { const p = S(n, v, 1); return [0, p[1], p[2] + 0.03]; }; for (let k = 0; k < 6; k++) b.bar(P(k / 6), P((k + 1) / 6), 0.032, 6); const p = P(1); b.bar(p, [0, p[1] + 0.09, p[2] + 0.02], 0.034, 6); }
  b.set(Surf.Wood, 0x8f8a74); if (!low) for (const s of [-1, 1]) for (let i = 2; i < n - 2; i += 2) for (let k = 1; k < 6; k++) b.bar(S(i, k / 6, s, -0.034), S(i, (k + 1) / 6, s, -0.034), 0.014, 4);
  b.set(Surf.Wood, 0x86745a); for (let k = -2; k <= 2; k++) b.box(k * 0.17, -0.11, -0.35, 0.155, 0.022, 3.3, { shade: 0.85 + 0.08 * (k & 1) });
  b.set(Surf.Wood, 0x9b7447); for (const t of [0.24, 0.47, 0.70]) { const w = half(t) * 0.80; b.box(0, 0.24, Z(t), w * 2, 0.035, 0.23); }
  // oars shipped along the thwarts, a coil of rope, a creel, a bailer, the painter over the bow
  b.set(Surf.Wood, 0xb89a68); for (const s of [-1, 1]) { b.bar([s * 0.42, 0.31, -1.55], [s * 0.34, 0.33, 1.10], 0.021, 6); b.box(s * 0.44, 0.285, -1.72, 0.12, 0.018, 0.5, { taper: 0.95 }); }
  b.set(Surf.Thatch, 0xb7a071); for (let q = 0; q < 3; q++) for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, e = ((k + 1) / 10) * 6.283, R = 0.15 - q * 0.018, y = -0.06 + q * 0.03; b.bar([Math.cos(a) * R, y, 1.35 + Math.sin(a) * R], [Math.cos(e) * R, y, 1.35 + Math.sin(e) * R], 0.016, 5); }
  b.set(Surf.Paint, 0x2f5fa0); b.lathe(-0.38, -0.72, [[0.10, -0.09], [0.115, 0.10], [0.10, 0.10], [0.085, -0.06], [0, -0.06]], 10); // blue in the bottom of it: what he marks his sheep with
  // the engine: cowl, leg, a tiller with a rubber grip, the clamp
  const E = -L / 2 - 0.13; b.set(Surf.Paint, 0x2b3a44); b.box(0, 0.62, E - 0.03, 0.25, 0.26, 0.40, { round: true, taper: 0.86, jit: 0.01 }); b.set(Surf.Paint, 0xd8d3c4); b.box(0, 0.70, E - 0.03, 0.262, 0.05, 0.405, { round: true }); b.set(Surf.Metal, 0x55606a); b.box(0, 0.54, E - 0.02, 0.21, 0.09, 0.30, { round: true });
  b.set(Surf.Metal, 0x6c767d); b.box(0, -0.42, E - 0.06, 0.075, 0.98, 0.14, { round: true }); b.box(0, -0.30, E - 0.11, 0.20, 0.016, 0.26); b.bar([0, -0.44, E + 0.06], [0, -0.44, E - 0.22], 0.045, 8, 0.03); for (let k = 0; k < 3; k++) { const a = k * 2.094; b.box(Math.cos(a) * 0.07, -0.44 + Math.sin(a) * 0.07 - 0.03, E - 0.24, 0.09, 0.06, 0.014, { roll: a, tilt: 0.4 }); }
  b.set(Surf.Metal, 0x3b4146); b.box(0, 0.34, E + 0.10, 0.17, 0.24, 0.10, { round: true }); b.bar([0.03, 0.62, E + 0.16], [0.08, 0.68, E + 0.62], 0.016, 6); b.set(Surf.Paint, 0x141516); b.bar([0.065, 0.665, E + 0.50], [0.082, 0.685, E + 0.66], 0.023, 7);
  // the opening of her, a little under the gunwale
  const lid: number[] = []; for (let i = 0; i < n; i++) { const a = S(i, 0.93, -1, -0.02), c = S(i, 0.93, 1, -0.02), d = S(i + 1, 0.93, 1, -0.02), f = S(i + 1, 0.93, -1, -0.02); lid.push(...a, ...c, ...d, ...a, ...d, ...f); }
  return lid;
}
