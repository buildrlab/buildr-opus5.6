import type { GameState } from '../core/types';
import { clamp, lerp, smooth } from './noise';

/**
 * A sky for each day of the week, asked for by name. Everything is told as a change to what the hour
 * and the storm make of the day, so a look can last from morning to night, and none at all leaves
 * the world exactly as it was.
 */
type Tint = [number, number, number];
interface Recipe {
  /** How much of the sky the clouds fill, 0 to 1, in place of the hour's own */
  cover?: number;
  /** One flat pale ceiling over everything, 0 to 1 */
  lid?: number;
  /** What the colours are multiplied by: overhead, half way down, low, low by the sun, sunlight, light from the sky, lit cloud, cloud in shade */
  high?: Tint; mid?: Tint; low?: Tint; glow?: Tint; sun?: Tint; amb?: Tint; lit?: Tint; shade?: Tint;
  /** Colour taken out of the sky and the light, 0 to 1 */
  grey?: number;
  haze?: number;
  /** How many times faster the clouds go */
  race?: number;
  /** Fine lines of light under the clouds, and pools of it on the ground, 0 to 1 */
  shafts?: number; pools?: number;
  /** Rain in the air and water on the ground, 0 to 1 */
  rain?: number; wet?: number;
  /** Mist on the ground: how thick, and how high it lies in metres */
  mist?: number; mistTop?: number;
  /** Wind in the grass and the trees, added to the day's own */
  wind?: number;
  /** Clouds going across the moon, 0 to 1 */
  hunted?: number;
  /** By moonlight the eye sees shapes and hardly any colour: how much of that, 0 to 1 */
  silver?: number;
  aurora?: number;
  /** Down by the shore the pale sand can be seen without help, so there a fire may have a dark night round it, 0 to 1 */
  strand?: number;
  /** The strip of light under a gale's cloud gone the yellow-green of an old bruise, 0 to 1 */
  sick?: number;
  /** Lines of black rain coming in off the sea, 0 to 1 (squall.ts) */
  squalls?: number;
  /** Mares' tails combed out high up, 0 to 1 */
  tails?: number;
  /** A bank of cloud lying far out over the open sea, 0 to 1 */
  bank?: number;
}

const RECIPES = {
  /** Sunday, coming home: hard, clean and cold. You can see every stone on the far side. */
  cold: { cover: 0.02, high: [0.66, 0.82, 1.06], mid: [0.74, 0.92, 1.12], low: [0.84, 0.98, 1.10], glow: [0.86, 0.98, 1.12], sun: [1.04, 1.07, 1.18], amb: [0.76, 0.93, 1.18], lit: [0.98, 1.0, 1.05], haze: 0.36, wind: 0.25 },
  /** Monday: a soft bright day with mares' tails combed out high up, and no more to it than that. */
  soft: { cover: 0.16, tails: 1, high: [1.12, 1.08, 1.0], mid: [1.12, 1.07, 1.0], low: [1.04, 1.02, 0.98], sun: [1.0, 0.98, 0.92], lit: [1.04, 1.02, 0.98], haze: 0.9, race: 0.8 },
  /** Tuesday, the sheep: a low dark ceiling with holes in it, and the light coming down through them. */
  shafts: { cover: 0.74, high: [0.60, 0.64, 0.70], mid: [0.62, 0.66, 0.70], low: [0.86, 0.84, 0.76], glow: [1.10, 1.02, 0.82], sun: [1.50, 1.34, 1.04], amb: [0.78, 0.83, 0.92], lit: [0.86, 0.84, 0.80], shade: [0.52, 0.56, 0.62], grey: 0.25, haze: 1.7, race: 1.8, shafts: 1, pools: 0.7, wind: 0.2 },
  /** Wednesday, the boat: hardly a breath, a pearl of a day with sea and sky the one colour. */
  pearl: { cover: 0.06, tails: 0.9, lit: [0.98, 0.95, 0.91], shade: [1.36, 1.30, 1.22], high: [1.35, 1.14, 0.98], mid: [1.22, 1.08, 0.98], low: [1.06, 1.0, 0.95], glow: [1.05, 1.0, 0.95], sun: [0.90, 0.88, 0.84], amb: [1.12, 1.08, 1.02], grey: 0.38, haze: 2.6, race: 0.3 },
  /** Wednesday evening, before the race: the whole west on fire, and not a good red. */
  ember: { cover: 0.55, high: [0.52, 0.52, 0.58], mid: [0.80, 0.62, 0.56], low: [0.90, 0.58, 0.46], glow: [1.22, 0.58, 0.34], sun: [1.15, 0.62, 0.44], amb: [0.82, 0.74, 0.76], lit: [1.25, 0.58, 0.40], shade: [0.62, 0.42, 0.40], grey: 0.18, haze: 0.7, race: 1.6 },
  /** Thursday morning, when he is found: no sun, no shadow, no colour, no far side to the world. */
  white: { cover: 1, lid: 1, high: [1.7, 1.8, 1.9], mid: [1.45, 1.5, 1.56], low: [1.10, 1.14, 1.19], glow: [1.0, 1.05, 1.12], sun: [0.09, 0.09, 0.10], amb: [1.36, 1.38, 1.42], lit: [1.0, 1.03, 1.07], shade: [1.45, 1.42, 1.42], grey: 1, haze: 1.9, race: 0.3, mist: 1.75, mistTop: 12, wet: 0.45 },
  /** Thursday night, in the cell: rain, and the moon somewhere behind it. */
  cell: { cover: 0.86, grey: 0.4, high: [0.70, 0.76, 0.86], mid: [0.72, 0.78, 0.88], low: [0.74, 0.82, 0.90], amb: [0.75, 0.82, 0.92], lit: [0.90, 0.95, 1.0], haze: 1.6, rain: 0.75, wet: 1, race: 2, wind: 0.2 },
  /** The chase: a hard white moon with rags of cloud going over it at a run. */
  hunted: { cover: 0.43, high: [0.40, 0.46, 0.55], mid: [0.44, 0.52, 0.60], low: [0.60, 0.70, 0.78], sun: [2.5, 2.45, 2.2], amb: [0.56, 0.62, 0.72], lit: [1.9, 1.85, 1.7], shade: [0.46, 0.52, 0.58], grey: 0.42, haze: 0.8, race: 7, hunted: 1, silver: 0.62, wet: 0.85, wind: 0.55 },
  /** Following a lantern up the dark side of the hill: a big moon behind it, and enough light off the sky to see the wall and the path by, on a phone in a bright room. */
  lantern: { cover: 0.16, high: [1.05, 1.08, 0.98], mid: [1.20, 1.20, 1.05], low: [1.35, 1.36, 1.20], sun: [2.3, 2.3, 2.15], amb: [2.4, 2.3, 2.0], lit: [1.25, 1.28, 1.35], silver: 0.55, haze: 1.1, race: 0.7 },
  /** The first Sunday, looking over from the mainland: still and nearly black, so that one lamp is the brightest thing in it. */
  lamp: { cover: 0.08, high: [0.34, 0.36, 0.46], mid: [0.38, 0.40, 0.50], low: [0.46, 0.50, 0.60], sun: [0.7, 0.7, 0.72], amb: [0.5, 0.52, 0.62], lit: [0.5, 0.5, 0.55], shade: [0.4, 0.42, 0.5], silver: 0.6, haze: 0.8, race: 0.3 },
  /** The dawn after it, on the pier: iron grey, with one bar of light under the lid. */
  iron: { cover: 0.80, high: [0.72, 0.70, 0.72], mid: [0.62, 0.62, 0.66], low: [0.86, 0.80, 0.78], glow: [1.15, 1.04, 0.92], sun: [1.0, 0.95, 0.88], amb: [0.82, 0.86, 0.94], lit: [0.70, 0.68, 0.70], shade: [0.58, 0.62, 0.72], grey: 0.72, haze: 1.1, race: 1.6, shafts: 0.35, wet: 0.6, wind: 0.2 },
  /** Friday, the match: a blowing blue day, big white clouds and their shadows running over the hill. */
  blowing: { cover: 0.40, high: [0.86, 0.96, 1.06], mid: [0.90, 1.0, 1.06], low: [0.98, 1.0, 1.02], sun: [1.12, 1.10, 1.02], lit: [1.14, 1.12, 1.08], shade: [0.92, 0.96, 1.0], haze: 0.6, race: 5, pools: 0.45, wind: 0.7 },
  /** Friday night, the old story: dark blue and very still, so that the fire is what lights them, and something moving in the north. */
  story: { cover: 0.12, high: [0.30, 0.38, 0.50], mid: [0.32, 0.40, 0.50], low: [0.40, 0.46, 0.54], glow: [0.80, 0.76, 0.76], sun: [0.62, 0.64, 0.66], amb: [0.38, 0.37, 0.35], lit: [0.50, 0.54, 0.62], shade: [0.34, 0.38, 0.46], silver: 0.78, haze: 0.6, race: 0.4, aurora: 0.8, strand: 0.62 },
  /** Saturday, the gale: as near black as day can be, with a strip of sick light under it. */
  black: { cover: 1, high: [0.42, 0.46, 0.54], mid: [0.46, 0.50, 0.56], low: [0.80, 0.86, 0.76], glow: [0.72, 0.78, 0.62], sun: [0.55, 0.58, 0.62], amb: [0.66, 0.72, 0.80], lit: [0.58, 0.60, 0.62], shade: [0.42, 0.46, 0.54], grey: 0.4, haze: 0.8, race: 2.6, wet: 1, wind: 0.5, sick: 1, squalls: 1 },
  /** Sunday, after it: washed, dripping and gold, and what is left of the gale lying far out over the sea. */
  gold: { cover: 0.0, bank: 1, high: [0.86, 0.98, 0.96], mid: [1.06, 1.14, 0.84], low: [1.10, 1.06, 0.76], glow: [1.26, 1.10, 0.64], sun: [1.36, 1.16, 0.80], amb: [1.02, 1.0, 0.90], lit: [1.20, 1.12, 0.82], shade: [0.98, 1.02, 0.92], haze: 0.62, race: 0.7, shafts: 0.25, wet: 0.8 },
} as const satisfies Record<string, Recipe>;

export type Look = keyof typeof RECIPES;
export const LOOKS = Object.keys(RECIPES) as Look[];

const TINTS = ['high', 'mid', 'low', 'glow', 'sun', 'amb', 'lit', 'shade'] as const;
/** where each number lives once a recipe is laid out flat, after the eight colours */
const AT = { own: 24, cover: 25, grey: 26, haze: 27, race: 28, shafts: 29, pools: 30, rain: 31, wet: 32, mist: 33, mistTop: 34, wind: 35, hunted: 36, aurora: 37, lid: 38, sick: 39, squalls: 40, silver: 41, tails: 42, bank: 43, strand: 44 } as const;
const SIZE = 45;
const flat = (r: Recipe | null): Float32Array => {
  const a = new Float32Array(SIZE).fill(1, 0, 24);
  a[AT.haze] = a[AT.race] = 1; a[AT.mistTop] = 34; a[AT.cover] = 0.4;
  if (!r) return a;
  TINTS.forEach((t, k) => { const c = r[t]; if (c) a.set(c, k * 3); });
  if (r.cover !== undefined) a[AT.own] = 1;
  for (const k of Object.keys(AT) as (keyof typeof AT)[]) if (k !== 'own' && r[k] !== undefined) a[AT[k]] = r[k];
  return a;
};
const PLAIN = flat(null), FLAT = Object.fromEntries(LOOKS.map((l) => [l, flat(RECIPES[l])])) as Record<Look, Float32Array>;

type Paint = { r: number; g: number; b: number };
/** What a look paints: the hour's colours, by the names atmosphere.ts gives them. */
export interface Painted { zen: Paint; mid: Paint; hor: Paint; horS: Paint; sun: Paint; amb: Paint; gnd: Paint; lit: Paint; shade: Paint; sunI: number; fog: number }

export class Looks {
  /** The look that is on, or on its way */
  now: Look | null = null;
  private from = PLAIN.slice();
  private a = PLAIN.slice();
  private to: Float32Array = PLAIN;
  private t = 1; private over = 1;
  /** 0 to 1, how brightly the moon gets through just now */
  moon = 1;

  /** Change to a look, or with null back to the plain day, over so many seconds. */
  set(name: Look | null, seconds = 12) {
    if (name === this.now) return;
    this.now = name; this.from.set(this.a); this.to = name ? FLAT[name] : PLAIN;
    this.t = 0; this.over = Math.max(0.001, seconds);
    if (seconds <= 0) this.step(1);
  }
  private step(dt: number) {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / this.over);
    const k = smooth(0, 1, this.t);
    for (let i = 0; i < SIZE; i++) this.a[i] = lerp(this.from[i], this.to[i], k);
  }
  /** Whether anything is different from the plain day at all */
  get on() { return this.now !== null || this.t < 1; }
  update(dt: number, state: GameState) {
    this.step(dt);
    // rags of cloud: it goes in slowly and comes out all at once
    const s = state.time, w = Math.sin(s * 0.41) + 0.6 * Math.sin(s * 0.67 + 1.3) + 0.35 * Math.sin(s * 1.13 + 0.4);
    this.moon = 1 - 0.72 * this.a[AT.hunted] * smooth(0.25, 1.0, w);
  }
  get race() { return this.a[AT.race]; }
  get shafts() { return this.a[AT.shafts]; }
  get pools() { return this.a[AT.pools]; }
  get rain() { return this.a[AT.rain]; }
  get wet() { return this.a[AT.wet]; }
  get mist() { return this.a[AT.mist]; }
  get mistTop() { return this.a[AT.mistTop]; }
  get wind() { return this.a[AT.wind]; }
  get aurora() { return this.a[AT.aurora]; }
  get sick() { return this.a[AT.sick]; }
  get squalls() { return this.a[AT.squalls]; }
  get silver() { return this.a[AT.silver]; }
  get tails() { return this.a[AT.tails]; }
  get bank() { return this.a[AT.bank]; }
  /** How far this look keeps its dark places dark, whatever screen they are seen on */
  get dark() { return this.a[AT.hunted]; }
  get strand() { return this.a[AT.strand]; }
  get lid() { return this.a[AT.lid]; }
  cover(own: number) { return lerp(own, this.a[AT.cover], this.a[AT.own]); }
  paint(p: Painted) {
    const a = this.a, grey = clamp(a[AT.grey], 0, 1);
    const one = (c: Paint, k: number) => {
      const o = k * 3, v = (c.r * 0.3 + c.g * 0.55 + c.b * 0.15);
      c.r = lerp(c.r, v, grey) * a[o]; c.g = lerp(c.g, v, grey) * a[o + 1]; c.b = lerp(c.b, v, grey) * a[o + 2];
    };
    one(p.zen, 0); one(p.mid, 1); one(p.hor, 2); one(p.horS, 3); one(p.sun, 4); one(p.amb, 5); one(p.gnd, 5); one(p.lit, 6); one(p.shade, 7);
    p.sunI *= this.moon; p.fog *= a[AT.haze];
  }
}
