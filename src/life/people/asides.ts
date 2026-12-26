/**
 * Two or three of them stopped by the way she is going, with something to say to each other that is not for her.
 * They are put there while nobody can see it, they talk as she goes by, and those who would sooner not be heard
 * leave off. Afterwards they stand a while longer, and are back at their work once she is out of sight.
 */
import * as THREE from 'three';
import type { Gathered, GameState, Gossip } from '../../core/types';
import { SHY, type Overheard } from '../../story/overheard';
import type { PersonId } from '../../story/people';
import type { Flow, Nav } from '../nav';
import { clamp } from '../rig';
import type { Circle } from './circle';
import type { Islander } from './index';
import type { Spots } from './spots';

export interface Bystanders {
  list: readonly Islander[];
  everybody: readonly Islander<any>[];
  rnd: () => number;
  nav: Nav;
  spots: Spots;
  circle: Circle;
  height(x: number, z: number): number;
  /** Out of the picture, or behind a hill or a house. */
  unseen(at: THREE.Vector3): boolean;
  /** Nothing is asked of them, and they could be somewhere else. */
  free(p: Islander, st: GameState): boolean;
  put(p: Islander, g: Gathered | null): void;
  say(p: Islander, text: string, hushed: boolean): void;
  /** Out loud, to her. */
  tell(p: Islander, text: string): void;
  laugh(p: Islander): void;
  stroll(p: Islander, to: THREE.Vector3): void;
}

interface Aside {
  readonly o: Overheard;
  readonly who: Islander[];
  readonly at: THREE.Vector3;
  phase: 'wait' | 'talk' | 'caught' | 'after';
  /** Seconds in this phase, and since they were put there. */
  t: number;
  age: number;
  next: number;
  hold: number;
  /** Seconds since the last of it was said. */
  quiet: number;
}

/**
 * How far ahead of her on the way they may be, and how much of the way has to be left beyond them. In open country
 * only those too far off to be drawn at all can be put anywhere, and then she walks up to them.
 */
const NEAR = 30;
const FAR = 150;
const LEFT = 26;
/** Seconds after one before there may be another. */
const REST = 32;
const GROW = 1500;

const v = new THREE.Vector3();
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class Asides {
  private g: Gossip | null = null;
  private now: Aside | null = null;
  /** Metres from her to those who have still something to say. */
  gap = Infinity;
  private flow: Flow | null = null;
  private rest = 5;
  private look = 0;
  private tide = 0;
  /** Those who have still to go home from the last one. */
  private readonly late: Islander[] = [];

  constructor(private readonly n: Bystanders) {}

  listen(g: Gossip | null): void {
    this.g = g;
    if (!g) this.leave();
  }
  /** Stood here by this, and by nothing in the story. */
  has(p: Islander<any>): boolean {
    return !!this.now?.who.includes(p as Islander) || this.late.includes(p as Islander);
  }
  /** Too taken up with it to look round at her, unless she is on top of them. */
  deep(p: Islander<any>, gap: number): boolean {
    const { now } = this;
    return !!now && now.phase !== 'after' && now.who.includes(p as Islander) && (now.phase === 'caught' || gap > 3.5);
  }
  /** They have nothing more to say, and go when they can. */
  leave(): void {
    const { now } = this;
    if (!now) return;
    this.now = null;
    this.rest = REST * (0.8 + 0.5 * this.n.rnd());
    this.n.circle.lead(null);
    this.late.push(...now.who);
  }
  /** Something else is wanted of this one. */
  forget(p: Islander<any>): void {
    const i = this.late.indexOf(p as Islander);
    if (i >= 0) this.late.splice(i, 1);
    if (!this.now?.who.includes(p as Islander)) return;
    this.leave();
    this.forget(p);
  }

  update(dt: number, st: GameState): void {
    this.tide = st.tide;
    this.gap = this.now && this.now.phase !== 'after' ? flat(st.player.position, this.now.at) : Infinity;
    for (const p of [...(this.now?.who ?? []), ...this.late]) if (!p.post || !p.here || p.lent || p.boat || p.seat) this.forget(p);
    for (let i = this.late.length; i--;) {
      const p = this.late[i];
      if (p.talking || p.fled || st.cinematic || flat(st.player.position, p.position) < 25) continue;
      if (!this.n.unseen(p.position) || !this.n.unseen(p.place.at)) continue;
      this.late.splice(i, 1);
      this.n.put(p, null);
    }
    if (this.now) return this.go(this.now, dt, st);
    if (!this.g?.open || st.cinematic || st.storm > 0.6) return;
    this.rest -= dt;
    this.seek(dt, st);
  }

  /* ---- finding them somewhere to stand ---- */

  private seek(dt: number, st: GameState): void {
    const g = this.g!;
    const { goal } = g;
    const her = st.player.position;
    if (this.rest > 0 || !goal || flat(her, goal) < NEAR + LEFT || this.late.length) return;
    if (!this.n.nav.prepare(3000)) return;
    if (!this.flow || flat(this.flow.goal, goal) > 6) this.flow = this.n.nav.field(goal.clone(), this.tide);
    if (!this.flow.finished) return this.flow.grow(GROW);
    if ((this.look -= dt) > 0) return;
    this.look = 0.4;
    const o = g.next((id: PersonId) => {
      const p = this.n.list.find((q) => q.id === id);
      return !!p && this.n.free(p, st) && this.n.unseen(p.position);
    });
    if (!o) return;
    const ids = [...new Set(o.lines.map((l) => l.who))];
    const who = ids.map((id) => this.n.list.find((p) => p.id === id)!);
    const places = this.places(who, o, her);
    if (!places) return;
    places.forEach((q, i) => this.n.put(who[i], q));
    const at = new THREE.Vector3();
    for (const q of places) at.addScaledVector(q.at, 1 / places.length);
    this.now = { o, who, at, phase: 'wait', t: 0, age: 0, next: 0, hold: 0, quiet: 0 };
    // One of those with something to hide keeps an eye on the road.
    this.n.circle.lead(who, !!o.hushed, o.hushed ? who[who.length - 1] : null);
  }

  /** Beside the way and never on it, on level ground, against something if there is anything to be against. */
  private places(who: Islander[], o: Overheard, her: THREE.Vector3): Gathered[] | null {
    const { spots, height, unseen } = this.n;
    const way = this.flow!.path(her.x, her.z);
    const wide = (o.hushed ? 0.43 : 0.55) * (who.length > 2 ? 1.3 : 1);
    // The guards are out: nobody goes further than the next door.
    const home = o.day === 'run';
    let best: Gathered[] | null = null;
    let least = Infinity;
    let gone = 0;
    let all = 0;
    for (let i = 1; i < way.length; i++) all += flat(way[i], way[i - 1]);
    for (let i = 1; i < way.length - 1 && gone < FAR; i++) {
      gone += flat(way[i], way[i - 1]);
      if (gone < NEAR || gone > all - LEFT || flat(way[i], her) < NEAR * 0.8) continue;
      const run = Math.atan2(way[i + 1].x - way[i - 1].x, way[i + 1].z - way[i - 1].z);
      for (const off of [-7.5, -5.5, -4, -2.9, 2.9, 4, 5.5, 7.5]) {
        const x = way[i].x + Math.cos(run) * off;
        const z = way[i].z - Math.sin(run) * off;
        const y = height(x, z);
        if (y < 1.8 + this.tide || spots.offTrail(x, z) < 1.5 + wide || this.crossed(way, i, x, z) < 1.9 + wide) continue;
        const by = spots.beside(x, z, y);
        const cost =
          Math.abs(Math.abs(off) - 3.4) * 0.5 +
          Math.abs(gone - 45) * 0.02 +
          spots.tilt(x, z) * 9 +
          (by.near < 2.6 ? 0 : by.near < 4.2 ? 1.4 : 3);
        if (cost >= least || (home && by.house > 9) || spots.tilt(x, z) > 0.22) continue;
        if (this.n.everybody.some((p) => p.here && !who.includes(p) && flat(p.position, { x, z }) < 7)) continue;
        // Along the way, so that both can be seen from it, and opened a little towards it.
        const open = Math.atan2(way[i].x - x, way[i].z - z);
        const some = who.map((p, k): Gathered => {
          const turn = who.length > 2 ? open + Math.PI + (k - 1) * ((Math.PI * 2) / 3) : run + k * Math.PI;
          const at = new THREE.Vector3(x + Math.sin(turn) * wide, 0, z + Math.cos(turn) * wide);
          at.y = height(at.x, at.z);
          const face = turn + Math.PI;
          const to = Math.atan2(Math.sin(open - face), Math.cos(open - face));
          return { id: p.id, at, yaw: face + (who.length > 2 ? 0 : 0.2 * Math.sign(to)), pose: 'stand' };
        });
        if (!some.every((q) => Math.abs(q.at.y - y) < 0.3 && spots.clear(q.at.x, q.at.z, q.at.y, 0.34) && unseen(q.at))) continue;
        least = cost;
        best = some;
      }
    }
    return best;
  }

  /** How near she could come to this on her way by. She cuts corners: from any part of it she may make straight for what is a few squares on. */
  private crossed(way: readonly { x: number; z: number }[], i: number, x: number, z: number): number {
    let least = Infinity;
    for (let j = Math.max(0, i - 6); j < Math.min(way.length - 1, i + 6); j++)
      for (let k = j + 1; k < Math.min(way.length, j + 6); k++) {
        const a = way[j];
        const dx = way[k].x - a.x;
        const dz = way[k].z - a.z;
        const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / Math.max(1e-6, dx * dx + dz * dz));
        least = Math.min(least, Math.hypot(a.x + dx * t - x, a.z + dz * t - z));
      }
    return least;
  }

  /* ---- how it goes ---- */

  private go(a: Aside, dt: number, st: GameState): void {
    const { circle, rnd } = this.n;
    const g = this.g!;
    const her = st.player.position;
    const gap = Math.min(...a.who.map((p) => flat(her, p.position)));
    a.t += dt;
    a.age += dt;
    const spoken = a.who.some((p) => p.talking);
    if (!g.open || st.cinematic || spoken) {
      for (const p of a.who) if (p === circle.speaking && !p.talking) p.words.stop();
      if (a.phase !== 'caught') circle.hush();
      // The story wants somebody, or she has stopped to speak to one of them.
      if (spoken || (st.cinematic && a.phase !== 'wait')) return this.leave();
      // Only a word from somebody else: they let it go by.
      if (a.phase === 'wait') return;
      a.t = Math.min(a.t, 0.5);
      a.hold = Math.max(a.hold, 0.6);
      if ((a.quiet += dt) > 14 || gap > g.earshot + 6) this.leave();
      return;
    }
    if (a.phase === 'wait') {
      // Not to her back, when there was something else to listen to as she came up.
      const on = (a.at.x - her.x) * st.player.velocity.x + (a.at.z - her.z) * st.player.velocity.z >= 0;
      if (gap < g.earshot && (on || gap < SHY)) {
        g.begun(a.o);
        a.phase = 'talk';
        a.hold = 0.2;
      } else if ((g.goal && this.flow && flat(g.goal, this.flow.goal) > 12) || gap > FAR + 40 || (a.t > 100 && gap > 40)) {
        // She has gone another way: it will keep.
        this.leave();
        this.rest = 2;
      }
      return;
    }
    const { shy } = a.o;
    if (a.phase === 'talk') {
      if (shy && gap < SHY) {
        for (const p of a.who) if (circle.speaking === p) p.words.stop();
        circle.caught(her);
        a.phase = 'caught';
        a.t = 0;
        return;
      }
      if ((a.hold -= dt) > 0) return;
      const l = a.o.lines[a.next];
      if (!l) {
        circle.hush();
        // She may yet come near enough for them to be sorry they said it.
        if (shy && gap < g.earshot && (a.quiet += dt) < 12) return;
        a.phase = 'after';
        a.t = 0;
        return;
      }
      a.next++;
      const one = a.who.find((p) => p.id === l.who)!;
      const then = a.o.lines[a.next]?.who ?? a.o.lines[a.next - 2]?.who;
      this.n.say(one, l.text, !!a.o.hushed);
      circle.word(one, a.who.find((p) => p.id === then && p !== one) ?? a.who.find((p) => p !== one)!, l.laughs, (p) => this.n.laugh(p));
      a.hold = l.hold + (l.laughs ? 1.1 : 0.15 + 0.3 * rnd());
      return;
    }
    if (a.phase === 'caught') {
      // They have seen her. Then one of them finds something to say.
      if (a.next >= 0 && gap > g.earshot * 0.6) return this.leave();
      if (a.next >= 0 && a.t > 0.75) {
        a.next = -1;
        this.n.tell(
          a.who.find((p) => p.id === shy!.who)!,
          shy!.text,
        );
      } else if (a.next < 0 && a.t > 0.75 + shy!.hold + 0.5) {
        // And the other remembers that there was a thing to be done.
        const one = a.who.find((p) => p.id !== shy!.who)!;
        const to = this.aside(one, her);
        if (to) this.n.stroll(one, to);
        circle.hush();
        a.phase = 'after';
        a.t = 0;
      }
      return;
    }
    if (a.t > 6 || gap > 30) this.leave();
  }

  /** A few steps away from her and from the others, off the road. */
  private aside(p: Islander, her: THREE.Vector3): THREE.Vector3 | null {
    const { spots, height } = this.n;
    const from = Math.atan2(p.position.x - her.x, p.position.z - her.z);
    for (const turn of [0.5, -0.5, 1, -1, 0, 1.5, -1.5])
      for (const far of [7, 5]) {
        v.set(p.position.x + Math.sin(from + turn) * far, 0, p.position.z + Math.cos(from + turn) * far);
        v.y = height(v.x, v.z);
        if (
          Math.abs(v.y - p.position.y) < 1 &&
          spots.offTrail(v.x, v.z) > 1.6 &&
          spots.clear(v.x, v.z, v.y, 0.5) &&
          spots.tilt(v.x, v.z) < 0.3
        )
          return v.clone();
      }
    return null;
  }
}
