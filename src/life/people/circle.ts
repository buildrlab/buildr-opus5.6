/**
 * Three or four of them standing together with nobody speaking to her: they talk among themselves. One has the
 * word and says it to somebody; the rest look from face to face, nod, and are not all listening. Now and then
 * something is funny, and it goes round them one after another.
 */
import * as THREE from 'three';
import type { GameState } from '../../core/types';
import type { PersonId } from '../../story/people';
import { clamp, smooth, wrapAngle } from '../rig';
import { eyesOf } from '../player/eyes';
import type { Islander } from './index';
import { gesture } from './moves';

/** What is said, and whether anybody laughs at it. Only the tune of it is ever heard: with her beside them they let it drop. */
const LINES: readonly (readonly [string, boolean])[] = [
  ["There's rain in that, before the night is out.", false],
  ['Well, that is what I said to him. And do you know what he said to me?', false],
  ['He put it down the wrong way round, and then he sat on it!', true],
  ['They will be wanting it back by Friday.', false],
  ["You would not get that on the mainland, I'll tell you.", false],
  ['And the goat was above on the roof the whole time!', true],
  ['It was my mother had the first one, and it never gave a day of trouble.', false],
  ['Is that so?', false],
  ['I would not like to be out in it, now.', false],
  ['He asked her was it the hat or the hen he was to bring!', true],
  ['She has the spuds in already, a full week before anybody.', false],
  ['Ah, go on. You never did!', true],
];

/** How soon each of them sees a joke, and how hard they take it. */
const LAUGHS: Record<PersonId, readonly [number, number]> = {
  nora: [0.35, 0.8],
  packie: [0.75, 0.7],
  sorcha: [0.2, 0.75],
  tadhg: [0.05, 1],
  grainne: [0.15, 0.9],
  colm: [0.5, 0.6],
  ingrid: [0.95, 0.4],
  delia: [0.3, 1],
};
const REACH = 3.4;
/** Nearer than this she could make out the words. */
const TUNE = 9;

/** What it needs to know of the rest of them. */
export interface Round {
  list: readonly Islander[];
  everybody: readonly Islander<any>[];
  rnd: () => number;
  /** Free to pass the time: put there, and nothing asked of them just now. */
  idle(p: Islander): boolean;
  say(p: Islander, text: string): void;
}

const v = new THREE.Vector3();

export class Circle {
  /** Those in it, and who has the word and for whom. */
  private readonly who: Islander[] = [];
  speaking: Islander | null = null;
  private to: Islander | null = null;
  private line: readonly [string, boolean] | null = null;
  private pause = 1.5;
  private look = 0;
  /** Seconds since something was funny, or -1. */
  private joke = -1;
  private quietly = false;
  private last = -1;
  /** Those who were stood together to say something in particular, how it is said, and who watches the road. */
  private led: { who: Islander[]; hushed: boolean; watch: Islander | null } | null = null;
  private laughing: { who: readonly PersonId[]; left: Islander[]; aloud: (p: Islander) => void } | null = null;
  private readonly her = new THREE.Vector3();
  private stare = false;
  /** For each: whom they look at, and for how much longer. */
  private readonly eyes = new Map<Islander, { on: Islander | null; left: number }>();

  constructor(private readonly n: Round) {}

  has(p: Islander<any>): boolean {
    return this.who.includes(p as Islander);
  }

  /** Not in the middle of anything: they can look up and see who is coming. */
  spare(p: Islander<any>): boolean {
    return this.speaking !== p && this.joke < 0;
  }

  /** These two or three have words of their own from now on, or with null are as anybody else. */
  lead(who: Islander[] | null, hushed = false, watch: Islander | null = null): void {
    this.led = who && { who, hushed, watch };
    this.stare = false;
    this.laughing = null;
    this.look = 0;
    this.drop();
  }
  /** One of them has just begun to say something to another. */
  word(p: Islander, to: Islander, laughs: readonly PersonId[] | undefined, aloud: (p: Islander) => void): void {
    this.speaking = p;
    this.to = to;
    if (laughs) this.laughing = { who: laughs, left: this.who.filter((q) => laughs.includes(q.id)), aloud };
    for (const q of this.who) this.eye(q).left = q === p ? 0 : 0.12 + 0.4 * this.n.rnd();
  }
  /** Nobody says anything more. */
  hush(): void {
    this.speaking = null;
    this.stare = false;
  }
  /** They have seen her, and stop where they are. */
  caught(her: THREE.Vector3): void {
    this.hush();
    this.laughing = null;
    this.joke = -1;
    this.her.copy(her);
    this.stare = true;
  }

  update(dt: number, st: GameState): void {
    const { led, laughing } = this;
    if (led) {
      this.who.length = 0;
      for (const p of led.who) if (this.n.idle(p)) this.who.push(p);
      this.quietly = false;
      this.her.copy(st.player.position);
      if (this.joke >= 0 && (this.joke += dt) > 4) {
        this.joke = -1;
        this.laughing = null;
      }
      if (this.speaking && !this.speaking.words.on) {
        this.speaking = null;
        if (laughing && this.joke < 0) this.joke = 0;
      }
      if (laughing && this.joke >= 0)
        for (const p of laughing.left)
          if (this.joke > LAUGHS[p.id][0]) {
            laughing.left.splice(laughing.left.indexOf(p), 1);
            laughing.aloud(p);
            break;
          }
      return;
    }
    if ((this.look -= dt) <= 0) {
      this.look = 0.5;
      this.form(st);
    }
    if (this.speaking && !this.has(this.speaking)) this.drop();
    if (this.who.length < 2) return this.drop();
    if (this.joke >= 0 && (this.joke += dt) > 4) this.joke = -1;
    // While something is being filmed they keep it to themselves.
    if (this.quietly || st.cinematic) return;
    if (this.speaking) {
      if (this.speaking.words.on) return;
      const funny = this.line?.[1];
      if (funny && this.joke < 0) this.joke = 0;
      this.speaking = null;
      // A laugh is given its time, and sometimes there is nothing more to say for a while.
      this.pause = funny ? 2.6 : this.n.rnd() < 0.2 ? 3 + 3 * this.n.rnd() : 0.35 + 0.9 * this.n.rnd();
      return;
    }
    if ((this.pause -= dt) > 0 || this.who.some((p) => p.position.distanceTo(st.player.position) < TUNE)) return;
    this.next();
  }

  private drop(): void {
    this.speaking = this.to = null;
    this.joke = -1;
    if (this.who.length < 2) this.pause = 1.5;
  }

  /** The nearest of them to her who can see one another. */
  private form(st: GameState): void {
    const { who } = this;
    who.length = 0;
    let first: Islander | null = null;
    let near = 26;
    const free = this.n.list.filter((p) => this.n.idle(p));
    const next = (p: Islander) => free.filter((q) => q !== p && this.sees(p, q) && this.sees(q, p));
    for (const p of free) {
      const d = p.position.distanceTo(st.player.position);
      if (d < near && next(p).length) [first, near] = [p, d];
    }
    if (!first) return;
    who.push(first);
    for (let i = 0; i < who.length && who.length < 6; i++) for (const q of next(who[i])) if (!this.has(q) && who.length < 6) who.push(q);
    // Nobody jokes in the days after Manus, in front of a guard, or beside somebody who is troubled.
    const { weekDay } = st;
    const dark = st.week && weekDay !== undefined && weekDay > 3 && weekDay < 7;
    this.quietly =
      !!dark ||
      who.some((p) => p.felt && p.felt !== 'warm' && p.felt !== 'calm') ||
      this.n.everybody.some((q) => q.here && !this.n.list.includes(q as Islander) && q.position.distanceTo(first!.position) < 9);
    if (this.quietly) this.drop();
  }
  private sees(p: Islander, q: Islander): boolean {
    const x = q.position.x - p.position.x;
    const z = q.position.z - p.position.z;
    return Math.hypot(x, z) < REACH && Math.abs(wrapAngle(Math.atan2(x, z) - p.yaw)) < 1.5;
  }
  private any(but: Islander, from = this.who): Islander {
    const some = from.filter((p) => p !== but && this.sees(but, p));
    return some[Math.floor(this.n.rnd() * some.length)] ?? this.who.find((p) => p !== but)!;
  }

  private next(): void {
    // Mostly the one who was spoken to answers.
    const one = this.to && this.has(this.to) && this.n.rnd() < 0.6 ? this.to : this.who[Math.floor(this.n.rnd() * this.who.length)];
    let i = Math.floor(this.n.rnd() * LINES.length);
    if (i === this.last) i = (i + 1) % LINES.length;
    this.last = i;
    this.line = LINES[i];
    this.speaking = one;
    this.to = this.any(one);
    this.n.say(one, this.line[0]);
    // The others come round to whoever it is in their own time.
    for (const p of this.who) if (p !== one) this.eye(p).left = 0.12 + 0.5 * this.n.rnd();
  }
  private eye(p: Islander) {
    let e = this.eyes.get(p);
    if (!e) this.eyes.set(p, (e = { on: null, left: 0 }));
    return e;
  }

  /** What one of them does this frame. */
  pose(p: Islander, dt: number, time: number): void {
    const b = p.body!;
    const W = b.want;
    const seated = W.hips.y < 0.7;
    const e = this.eye(p);
    const { speaking, led } = this;
    const hushed = !!led?.hushed;
    if (this.stare) {
      // Whatever it was, it stops.
      b.look = this.atHer(p);
      b.close = true;
      b.glad = 0.15;
      b.brow = 0.7;
      const a = clamp(wrapAngle(Math.atan2(this.her.x - p.position.x, this.her.z - p.position.z) - p.yaw), -1.3, 1.3);
      W.spine.y += a * 0.2;
      W.chest.y += a * 0.25;
      return;
    }
    if ((e.left -= dt) <= 0) {
      const r = this.n.rnd();
      if (speaking === p) {
        // Said to one of them, with a look round the rest to see how it goes down.
        e.on = r < 0.68 ? this.to : this.any(p);
        e.left = 0.9 + 1.2 * this.n.rnd();
      } else if (led?.watch === p && r < 0.55) {
        e.on = null;
        e.left = 1.1 + 1.3 * this.n.rnd();
      } else if (speaking) {
        e.on = r < 0.8 ? speaking : r < 0.93 ? this.any(p) : null;
        e.left = e.on === speaking ? 1.6 + 2.2 * this.n.rnd() : 0.5 + 0.7 * this.n.rnd();
      } else {
        // Nobody has the word: at each other, at the ground, away over the water.
        e.on = r < (this.quietly ? 0.25 : 0.5) ? this.any(p) : null;
        e.left = 1.2 + 2.4 * this.n.rnd();
      }
    }
    if (e.on && !(e.on.body && this.has(e.on))) e.on = null;
    if (hushed) {
      // In together, from the hips up.
      W.pelvis.x += 0.05;
      W.spine.x += 0.09;
      W.chest.x += 0.05;
      W.nod += 0.05;
    }
    if (led?.watch === p && speaking !== p && !e.on) {
      // Up the road, and down it.
      const a = p.yaw + (Math.floor(time * 0.35) % 2 ? 1.05 : -1.05);
      b.look = p.eyes.set(p.position.x + Math.sin(a) * 16, p.position.y + 1.5, p.position.z + Math.cos(a) * 16);
      b.close = false;
      b.glad = 0.15;
      W.chest.y += 0.25 * Math.sin(a - p.yaw);
      return;
    }
    if (e.on) {
      b.look = eyesOf(e.on.body!.folk.rig.get('head'), p.eyes);
      b.close = true;
      // From the waist, towards whoever it is, and no more than they need.
      const a = clamp(wrapAngle(Math.atan2(p.eyes.x - p.position.x, p.eyes.z - p.position.z) - p.yaw), -1.1, 1.1);
      W.spine.y += a * 0.16;
      W.chest.y += a * 0.2;
    } else {
      const spell = Math.floor(time * 0.16 + p.n * 0.37);
      const a = p.yaw + 0.6 * Math.sin(spell * 2.4 + p.n * 3);
      const low = this.quietly || (spell + p.n) % 3 === 0;
      const far = low ? 1.7 : 14;
      b.look = p.eyes.set(p.position.x + Math.sin(a) * far, p.position.y + (low ? 0.2 : 1.5), p.position.z + Math.cos(a) * far);
      b.close = false;
    }
    if (this.quietly) {
      b.glad = 0.1;
      return;
    }
    b.glad = hushed ? 0.25 : 0.55;
    if (speaking === p) gesture(p, seated);
    else if (speaking) this.hears(p, speaking, dt);
    this.laughs(p);
  }

  private atHer(p: Islander): THREE.Vector3 {
    return p.eyes.set(this.her.x, this.her.y + 1.6, this.her.z);
  }

  private hears(p: Islander, other: Islander, dt: number): void {
    const b = p.body!;
    const { words } = other;
    if (words.paused && p.agree > 1.2 && this.n.rnd() < (this.to === p ? 0.6 : 0.3)) {
      p.agree = 0;
      p.nods = 1 + Math.floor(this.n.rnd() * 2.4);
    }
    p.agree += dt;
    const k = Math.floor(p.agree / 0.42);
    if (k < p.nods) b.want.nod += 0.11 * Math.sin((p.agree / 0.42) * Math.PI) ** 2 * 0.72 ** k;
    b.brow = Math.max(b.brow, 0.4 * words.manner.brow);
    b.frown = 0.5 * words.manner.frown;
    b.glad = clamp(0.5 + 0.6 * words.manner.warm);
  }

  /** It takes each of them in turn, bends them, and lets go of them slowly. */
  private laughs(p: Islander): void {
    if (this.joke < 0 || (this.laughing && !this.laughing.who.includes(p.id))) return;
    const b = p.body!;
    const [late, full] = LAUGHS[p.id];
    // Under the breath, if that is how it was said.
    const hard = this.led?.hushed ? 0.45 * full : full;
    const t = this.joke - late;
    const w = hard * smooth(0, 0.22, t) * smooth(1.1 + 1.3 * hard, 0.7 + 0.5 * hard, t);
    b.mirth = w;
    b.glad = Math.max(b.glad, 0.6 + 0.4 * smooth(0, 0.15, t) * smooth(3.6, 2.4, t));
    b.brow = Math.max(b.brow, 0.35 * w);
  }
}
