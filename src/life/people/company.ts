/**
 * The islanders with one another. Three things are apt to be going on: somebody at Delia's table over a cup of
 * tea, the post coming for Sorcha, and Tadhg making it hard for Packie to count. Whoever comes to visit does so
 * while nobody is looking, or on foot; the two talk by turns, and leave off when she walks up to them. A scene
 * that wants either of them has only to take them.
 */
import * as THREE from 'three';
import type { GameState } from '../../core/types';
import type { PersonId } from '../../story/people';
import { clamp, smooth, wrapAngle } from '../rig';
import type { Hold } from '../player/figure';
import type { Islander } from './index';
import { aimFist, follow, gesture, stroll } from './moves';

/** Those who take tea at Delia's, whoever would sooner first. */
export const GUESTS: readonly PersonId[] = ['nora', 'packie'];

type Line = readonly [who: PersonId, text: string];

/** Never written up, only heard as she goes by. */
const TEA: Partial<Record<PersonId, readonly Line[]>> = {
  nora: [
    ['delia', 'You will have another drop, Nóra.'],
    ['nora', 'I will not. Well. A small one.'],
    ['delia', 'I think it might rain before dark.'],
    ['nora', 'It will not. The gulls are all out on the water.'],
    ['delia', 'And how are the nets?'],
    ['nora', 'The same as myself. More holes than thread.'],
    ['delia', 'Ah now, Nóra. You will see us all down.'],
  ],
  packie: [
    ['packie', 'I can only stay the one minute. I have sheep to count.'],
    ['delia', 'You told me that an hour ago, Packie.'],
    ['packie', 'They were all there an hour ago.'],
    ['delia', 'And where would they go? It is an island.'],
    ['packie', 'You do not know them the way I know them.'],
    ['delia', 'Take another scone, so, and you will count better.'],
    ['packie', 'I might. A small one.'],
  ],
};
const POST: readonly Line[] = [
  ['colm', 'There you are, Sorcha. I have one here for you.'],
  ['sorcha', 'For me? Who would be writing to me?'],
];
const READ: readonly Line[] = [
  ['sorcha', 'It is only about the tar. It will be on the next boat.'],
  ['colm', 'I thought it might be something good.'],
  ['sorcha', 'That is good. Look at the state of her.'],
  ['colm', 'She will do another year.'],
  ['sorcha', 'You say that every year, Colm.'],
  ['colm', 'And I was never wrong yet. Good luck, now.'],
];
const RINGS: readonly Line[] = [
  ['tadhg', 'Packie! How many have you now?'],
  ['packie', 'I had thirty one. Now I have none, thanks to you.'],
  ['tadhg', 'Is it true that one of them can swim?'],
  ['packie', 'Would you ever stand still for one minute?'],
  ['tadhg', 'I am standing still. Look at me!'],
  ['packie', 'You are not. I am dizzy from looking at you.'],
];

export class Meeting {
  /** The one who is at home, and the one who has come. */
  readonly host: Islander;
  readonly guest: Islander;
  /** Where the guest is to be, and facing which way. */
  readonly spot = new THREE.Vector3();
  yaw = 0;
  phase: 'come' | 'up' | 'ask' | 'give' | 'read' | 'chat' | 'leave' = 'chat';
  /** Seconds in this phase, and altogether. */
  t = 0;
  age = 0;
  /** Still the two of them at it. When a scene has taken one, the other stays till nobody is looking. */
  on = true;
  speaking: Islander | null = null;
  /** They have left off for her. */
  hushed = false;
  near = 0;
  lines: readonly Line[] = [];
  next = 0;
  pause = 1.5;
  /** Tadhg's ring: how wide, where he is on it (0 is behind Packie's back), which way he is going, and how many more times. */
  ring = 1.6;
  arc = 1.4;
  ang = 1.4;
  way: 1 | -1 = -1;
  laps = 3;

  constructor(
    readonly kind: 'tea' | 'post' | 'rings',
    host: Islander,
    guest: Islander,
  ) {
    this.host = host;
    this.guest = guest;
  }
  enter(phase: Meeting['phase']): void {
    this.phase = phase;
    this.t = 0;
  }
  other(p: Islander): Islander {
    return p === this.host ? this.guest : this.host;
  }
}

export interface Neighbours {
  list: readonly Islander[];
  rnd: () => number;
  height(x: number, z: number): number;
  clear(x: number, z: number): boolean;
  visible(at: THREE.Vector3): boolean;
  /** Straight back to where they belong. */
  home(p: Islander): void;
  habit(p: Islander, dt: number, st: GameState): void;
  say(p: Islander, text: string): void;
  busy(p: Islander): boolean;
}

const v = new THREE.Vector3();
const IN = new THREE.Vector3();
const axis = new THREE.Vector3();
/** She has to be this far from where somebody works before they go visiting. */
const FAR = 90;
/** And not have seen them for this long. */
const FORGOTTEN = 100;
/** Radius and half the angle. */
const SWEEPS = [1.9, 1.6, 1.3, 2.2].flatMap((r) => [1.4, 1.1, 0.85].map((arc) => [r, arc] as const));

const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const towards = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(b.x - a.x, b.z - a.z);

export class Company {
  private going: Meeting[] = [];
  private rest = { tea: 0, post: 0, rings: 0 };
  private kept: PersonId | null = null;
  private turn = 0;

  constructor(private n: Neighbours) {}

  private who(id: PersonId): Islander | undefined {
    return this.n.list.find((p) => p.id === id);
  }

  /* ---- who is with whom ---- */

  afresh(): void {
    this.rest.tea = this.rest.post = this.rest.rings = 0;
    for (const p of this.n.list) p.seen = -999;
  }
  keep(id: PersonId | null): void {
    this.kept = id;
  }
  /** Something else has taken this one; whoever they were with makes the best of it. */
  drop(p: Islander): void {
    const m = p.visit;
    if (!m) return;
    this.leave(p);
    this.finish(m);
  }
  /** Nobody is with anybody, and everybody is where they belong. */
  over(): void {
    for (const m of this.going.slice()) {
      m.on = false;
      this.going.splice(this.going.indexOf(m), 1);
      this.leave(m.host);
      if (m.guest.visit === m) {
        this.leave(m.guest);
        this.n.home(m.guest);
      }
    }
  }
  private leave(p: Islander): void {
    if (p.visit?.speaking === p) {
      p.visit.speaking = null;
      p.words.stop();
    }
    p.visit = null;
    p.loose = false;
    for (const k of ['cup', 'letter']) if (p.parts[k]) p.parts[k].visible = false;
  }
  private finish(m: Meeting): void {
    if (!m.on) {
      if (!m.guest.visit) this.going = this.going.filter((o) => o !== m);
      return;
    }
    m.on = false;
    this.hush(m);
    this.rest[m.kind] = 50 + 50 * this.n.rnd();
    if (m.host.visit === m) {
      this.leave(m.host);
      if (!m.host.posted) m.host.enter('work');
    }
    if (m.guest.visit !== m) this.going = this.going.filter((o) => o !== m);
    // The postman has his round to go on with, whoever is looking.
    else if (m.kind === 'post') m.enter('leave');
  }

  /** Nothing is asked of them. With `out`, a cup of tea at somebody's table can be left. */
  free(p: Islander | undefined, st: GameState, out = false): p is Islander {
    return (
      !!p &&
      p.here &&
      !p.posted &&
      !p.post &&
      !p.lent &&
      !p.boat &&
      !p.talking &&
      !p.astray &&
      (out || !p.visit) &&
      p.cross <= 0 &&
      p.id !== this.kept &&
      !this.n.busy(p) &&
      !st.cinematic
    );
  }
  /** They could be gone from where they are without her wondering at it. */
  private missed(p: Islander, st: GameState, now: number): boolean {
    return now - p.seen > FORGOTTEN && flat(st.player.position, p.place.at) > FAR && !this.n.visible(p.position);
  }
  private begin(m: Meeting, there: boolean): void {
    const { host, guest } = m;
    host.visit = guest.visit = m;
    this.going.push(m);
    for (const p of [host, guest]) {
      p.greet = -1;
      p.words.stop();
    }
    if (!there) return;
    guest.position.copy(m.spot);
    guest.yaw = guest.goal.yaw = m.yaw;
    if (guest.body) {
      for (const k of ['needle', 'net']) if (guest.parts[k]) guest.parts[k].visible = false;
      guest.body.want.stand();
      guest.body.place(guest.position, guest.yaw);
    }
  }

  private start(st: GameState, now: number): void {
    const { rest } = this;
    const { visible, height, clear } = this.n;
    if (st.storm > 0.6) return;
    if (rest.tea <= 0) {
      rest.tea = 3;
      const host = this.who('delia');
      const order = this.turn % 2 ? [...GUESTS].reverse() : GUESTS;
      const guest = order.map((id) => this.who(id)).find((p) => this.free(p, st) && this.missed(p, st, now));
      if (this.free(host, st) && guest) {
        const m = new Meeting('tea', host, guest);
        const { mid, yaw } = host.place;
        // At one side of the table or the other, so that neither has their back to whoever comes in.
        let least = Infinity;
        let side = 1;
        for (const s of [1, -1]) {
          const a = yaw + s * 1.65;
          const [x, z] = [mid!.x + Math.sin(a) * 0.84, mid!.z + Math.cos(a) * 0.84];
          const cost = Math.abs(height(x, z) - mid!.y) + (clear(x, z) ? 0 : 9);
          if (cost < least) [least, side] = [cost, s];
        }
        const a = yaw + side * 1.65;
        m.spot.set(mid!.x + Math.sin(a) * 0.84, 0, mid!.z + Math.cos(a) * 0.84);
        m.spot.y = height(m.spot.x, m.spot.z);
        m.yaw = a + Math.PI - side * 0.25;
        m.lines = TEA[guest.id]!;
        if (least < 1 && !visible(m.spot)) {
          this.turn++;
          this.begin(m, true);
        }
      }
    }
    if (rest.rings <= 0) {
      rest.rings = 3;
      const host = this.who('packie');
      const guest = this.who('tadhg');
      if (this.free(host, st) && this.free(guest, st) && this.missed(guest, st, now) && !visible(host.position)) {
        const m = new Meeting('rings', host, guest);
        m.lines = RINGS;
        // As wide a sweep behind him as the ground and the walls will give.
        const room = SWEEPS.find(([r, arc]) =>
          [-1, -0.5, 0, 0.5, 1].every((k) => {
            this.onRing(m, k * arc, r, v);
            return clear(v.x, v.z) && Math.abs(height(v.x, v.z) - host.position.y) < 0.9;
          }),
        );
        if (room) {
          [m.ring, m.arc] = room;
          m.ang = m.arc;
          this.onRing(m, m.ang, m.ring, m.spot);
          m.spot.y = height(m.spot.x, m.spot.z);
          m.yaw = towards(m.spot, host.position);
          this.begin(m, true);
        }
      }
    }
    if (rest.post <= 0) {
      rest.post = 1;
      const host = this.who('sorcha');
      const guest = this.who('colm');
      if (this.free(host, st) && this.free(guest, st) && host.state !== 'step') {
        const way = guest.way!;
        const m = new Meeting('post', host, guest);
        const { at, yaw } = host.place;
        const from = way.nearest(at.x, at.z);
        way.put(from.s, 0, v);
        // To the side of her that is nearer the road, and clear of the boat and of Nóra.
        let least = Infinity;
        for (const s of [1, -1]) {
          const x = host.position.x + Math.cos(yaw) * s * 0.92 - Math.sin(yaw) * 0.62;
          const z = host.position.z - Math.sin(yaw) * s * 0.92 - Math.cos(yaw) * 0.62;
          const crowd = this.n.list.some(
            (p) => p !== host && p !== guest && p.here && Math.hypot(p.position.x - x, p.position.z - z) < 1.6,
          );
          const cost = Math.hypot(v.x - x, v.z - z) + (clear(x, z) ? 0 : 50) + (crowd ? 50 : 0);
          if (cost >= least) continue;
          least = cost;
          m.spot.set(x, height(x, z), z);
        }
        m.yaw = towards(m.spot, host.position);
        m.lines = POST;
        if (least > 45) rest.post = 20;
        // Down the road with it, if that is the way he is going; or there already, if nobody could tell.
        else if (guest.state === 'walk' && guest.round % 4 >= 2 && guest.s < from.s + 70 && guest.s > from.s + 4) {
          m.enter('come');
          this.begin(m, false);
        } else if (!visible(guest.position) && !visible(m.spot) && now - guest.seen > FORGOTTEN) {
          m.enter('ask');
          this.begin(m, true);
        }
      }
    }
  }
  private onRing(m: Meeting, ang: number, r: number, out: THREE.Vector3): THREE.Vector3 {
    const { at, yaw } = m.host.place;
    const a = yaw + Math.PI + ang;
    return out.set(at.x + Math.sin(a) * r, at.y, at.z + Math.cos(a) * r);
  }

  /* ---- how it goes ---- */

  update(dt: number, st: GameState, now: number): void {
    const { rest } = this;
    rest.tea -= dt;
    rest.post -= dt;
    rest.rings -= dt;
    this.start(st, now);
    for (const m of this.going.slice()) this.meet(m, dt, st);
  }
  private hush(m: Meeting): void {
    if (!m.speaking) return;
    // The game may have given them something to say to her already.
    if (m.speaking.line <= 0) m.speaking.words.stop();
    m.speaking = null;
    m.pause = 1.2;
  }

  private meet(m: Meeting, dt: number, st: GameState): void {
    const { host, guest } = m;
    const { visible } = this.n;
    m.t += dt;
    m.age += dt;
    const unseen = !visible(guest.position) && !visible(guest.place.at) && !st.cinematic;
    if (!m.on) {
      if (m.kind !== 'post' && unseen && !guest.talking) this.n.home(guest);
      return;
    }
    if (!host.here || !guest.here || this.n.busy(host) || this.n.busy(guest)) return this.finish(m);
    const talking = host.talking || guest.talking;
    const wanted = this.kept === guest.id || this.kept === host.id;
    if (m.kind !== 'post' && !talking && unseen && (wanted || m.age > 170)) {
      this.finish(m);
      return;
    }
    if (m.kind === 'post' && wanted && !talking && m.phase !== 'leave') return this.finish(m);

    // She has come over. They wait to hear what she wants, and if it is nothing, go on with it.
    const her = st.player.position;
    const gap = Math.min(flat(her, host.position), flat(her, guest.position));
    m.near = gap < 4.2 && !st.cinematic ? m.near + dt : gap > 5.5 ? 0 : m.near;
    m.hushed = talking || (m.near > 0 && m.near < 11);
    if (m.hushed) this.hush(m);
    else if (m.speaking) {
      if (!m.speaking.words.on) {
        m.speaking = null;
        m.pause = 0.35 + 0.7 * this.n.rnd();
      }
    } else if ((m.pause -= dt) <= 0) this.speak(m);
  }
  private speak(m: Meeting): void {
    const quiet = m.phase !== 'chat' && m.phase !== 'ask';
    const moving = m.kind === 'rings' && m.laps > 0;
    if (quiet || moving || !m.host.body || !m.guest.body) return;
    const line = m.lines[m.next];
    if (!line) {
      if (m.phase === 'ask') {
        // The best of it is kept for when she is there to see.
        const { guest } = m;
        if (guest.seen < 0 || !this.n.visible(guest.position) || guest.gap > 45) return;
        return m.enter('give');
      }
      if (m.kind === 'post') return this.finish(m);
      m.next = 0;
      m.pause = 6 + 6 * this.n.rnd();
      return;
    }
    m.next++;
    // What the boy has to ask comes two at a time, with a run between.
    if (m.kind === 'rings' && m.next % 2 === 0) m.t = 0;
    m.speaking = line[0] === m.host.id ? m.host : m.guest;
    this.n.say(m.speaking, line[1]);
  }

  /** What one of the two does this frame, before she comes into it. */
  pose(p: Islander, dt: number, st: GameState): void {
    const m = p.visit!;
    p.loose = false;
    if (m.kind === 'tea') this.tea(m, p, dt);
    else if (m.kind === 'post') this.post(m, p, dt, st);
    else this.rings(m, p, dt, st);
  }

  /** Eyes on the other, words or nods, and hands to go with them. */
  private chat(m: Meeting, p: Islander, seated: boolean, dt: number): void {
    const b = p.body!;
    const o = m.other(p);
    if (m.on && o.body) {
      o.body.folk.rig.get('head').getWorldPosition(p.eyes).y += 0.05;
      b.look = p.eyes;
      b.close = true;
    }
    b.glad = 0.6;
    if (m.speaking === p) {
      gesture(p, seated);
      // Nobody stares the whole time they are talking.
      const spell = Math.floor(m.age / 1.1) + p.n;
      if (spell % 5 === 0) {
        const a = p.yaw + (spell % 2 ? 0.6 : -0.6);
        p.eyes.set(p.position.x + Math.sin(a) * 3, p.position.y + 1.1, p.position.z + Math.cos(a) * 3);
        b.close = false;
      }
      return;
    }
    if (m.speaking) {
      if (o.words.paused && this.n.rnd() < 0.6) p.agree = 0;
      p.agree += dt;
      b.want.nod = 0.02 + (p.agree < 0.7 ? 0.1 * Math.abs(Math.sin((p.agree / 0.7) * Math.PI * 2)) : 0);
      b.glad = clamp(0.55 + o.words.manner.warm);
      b.frown = 0.5 * o.words.manner.frown;
    } else if (Math.sin(m.age * 0.5 + p.n) > 0.5) {
      // Neither of them has anything to say, and it doesn't matter.
      const a = p.yaw + 0.5 * Math.sin(p.n * 3 + Math.floor(m.age * 0.16));
      p.eyes.set(p.position.x + Math.sin(a) * 20, p.position.y + 1.5, p.position.z + Math.cos(a) * 20);
      b.close = false;
    }
  }

  private tea(m: Meeting, p: Islander, dt: number): void {
    const b = p.body!;
    const W = b.want;
    p.parts.cup.visible = true;
    if (p === m.host) {
      p.parts.pot.visible = false;
      // Half round to her visitor, and half to whoever else might be coming up the road.
      p.goal.yaw = p.place.yaw + 0.55 * wrapAngle(towards(p.position, m.spot) - p.place.yaw);
      W.hips.z = -0.03;
      W.L.at.set(0.19, 0.72 / b.scale + 0.035, 0.27);
      W.L.fingers.set(-0.2, -0.1, 1);
      W.L.palm.set(0, -1, 0);
      W.L.pole.set(0.8, -0.6, -0.4);
      this.chat(m, p, false, dt);
      return;
    }
    p.goal.yaw = m.yaw;
    W.hips.set(0, 0.585 / Math.max(0.77, b.scale), -0.02);
    W.pelvis.set(0.05, 0, 0);
    W.spine.set(0.08, 0, 0);
    W.chest.set(0.05, 0, 0);
    W.knees.set(0.16, 0.2, 1);
    W.footL.set(0.13, 0.15, 0.34);
    W.footR.set(-0.12, 0.12, 0.4);
    W.L.at.set(0.13, 0.75 / b.scale, 0.27);
    W.L.fingers.set(-0.6, -0.1, 0.8);
    W.L.palm.set(0, -1, 0);
    W.L.pole.set(0.8, -0.6, -0.3);
    W.L.spread(0.7);
    // From the waist, towards the other.
    const a = clamp(wrapAngle(towards(p.position, m.host.position) - p.yaw), -0.9, 0.9) * (m.on ? 1 : 0);
    W.spine.y = a * 0.25;
    W.chest.y = a * 0.3;
    this.chat(m, p, true, dt);
  }

  private post(m: Meeting, p: Islander, dt: number, st: GameState): void {
    const { host, guest } = m;
    const b = p.body!;
    const W = b.want;
    const { phase, t } = m;
    if (p === guest) {
      const { letter } = p.parts;
      letter.visible = phase === 'up' || phase === 'ask' || (phase === 'give' && t < 1.25);
      if (phase === 'come') {
        // Along the road as on any day, as far as the boat.
        const way = p.way!;
        const to = way.nearest(m.spot.x, m.spot.z).s;
        if (p.talking) return;
        p.goal.speed = p.greet >= 0 && p.greet < 2.2 ? 0 : 1.3;
        follow(p, dt, -1, -1.6);
        if (p.s <= to + 0.6) m.enter('up');
        return;
      }
      p.loose = true;
      if (phase === 'leave') {
        const way = p.way!;
        const s = Math.max(20, way.nearest(p.position.x, p.position.z).s);
        way.put(s, 1.6, v);
        if (p.talking || !stroll(p, v.x, v.z, 1.3)) return;
        p.s = s;
        // Up the road again.
        p.round = 3;
        this.leave(p);
        this.going = this.going.filter((o) => o !== m);
        p.enter('walk');
        return;
      }
      if (phase === 'up') {
        // It is out of the bag before he gets there.
        this.hold(W.L, 1.05, 0.26);
        b.busyHands = 1;
        if (!p.talking && stroll(p, m.spot.x, m.spot.z, 1.2)) m.enter('ask');
        return;
      }
      p.goal.yaw = towards(p.position, host.position);
      this.chat(m, p, false, dt);
      if (letter.visible) {
        const out = phase === 'give' ? smooth(0, 0.8, t) : 0;
        this.hold(W.L, 1.05 + 0.08 * out, 0.26 + 0.24 * out, 0.12 - 0.1 * out);
        b.busyHands = 1;
        b.quick = 7;
        if (out > 0.2) this.lookAtHand(p, 0.5);
      }
      return;
    }
    const { letter } = p.parts;
    letter.visible = (phase === 'give' && t >= 1.25) || phase === 'read' || (phase === 'chat' && m.next < 4);
    if (phase === 'come' || phase === 'up') {
      this.n.habit(p, dt, st);
      // She hears him on the stones.
      if (phase === 'up' && !p.talking) {
        guest.body?.folk.rig.get('head').getWorldPosition(p.eyes);
        b.look = p.eyes;
      }
      return;
    }
    p.goal.yaw = towards(p.position, guest.position);
    this.chat(m, p, false, dt);
    if (phase === 'give') {
      const out = smooth(0.35, 1.1, t) * (1 - smooth(1.35, 2.1, t));
      this.hold(W.L, 1.08 + 0.05 * out, 0.27 + 0.24 * out, 0.05);
      if (t < 1.2) W.L.spread(0.7, 0.9);
      b.busyHands = 1;
      b.quick = 8;
      this.lookAtHand(p, 0.5);
      if (t > 2.3) m.enter('read');
    } else if (letter.visible) {
      // Read with the arms a little too long, and lowered when there is somebody to answer.
      const up = phase === 'read' ? 1 : 0;
      this.hold(W.L, 0.98 + 0.2 * up, 0.3, 0.06);
      b.busyHands = 1;
      if (up) {
        this.lookAtHand(p, 0.42);
        p.eyes.x += Math.cos(p.yaw) * 0.05 * Math.sin(t * 3.1);
        p.eyes.z -= Math.sin(p.yaw) * 0.05 * Math.sin(t * 3.1);
        b.glad = 0.2 + 0.5 * smooth(3, 4.2, t);
        b.brow = 0.4 * smooth(2.8, 3.1, t) * smooth(4.4, 3.8, t);
        if (t > 5) {
          m.enter('chat');
          m.lines = READ;
          m.next = 0;
          m.pause = 0.3;
        }
      }
    }
  }
  /** A letter held upright in the left hand. */
  private hold(h: Hold, up: number, on: number, side = 0.1): void {
    h.at.set(side, up, on);
    aimFist(h, 1, axis.set(-0.1, 1, 0.3), IN.set(-0.5, 0.2, -1));
    h.pinch();
    h.pole.set(0.7, -1, -0.1);
  }
  private lookAtHand(p: Islander, on: number): void {
    const b = p.body!;
    p.eyes.copy(p.position).add(v.set(Math.sin(p.yaw) * on, 1.15 * b.scale, Math.cos(p.yaw) * on));
    b.look = p.eyes;
    b.close = false;
  }

  private rings(m: Meeting, p: Islander, dt: number, st: GameState): void {
    const { host, guest } = m;
    const b = p.body!;
    const W = b.want;
    const running = m.on && m.laps > 0 && !m.hushed;
    const scold = m.on && !running && !m.hushed && (m.speaking || m.pause < 1.5);
    if (p === host) {
      if (scold) {
        // Off the wall, to have a word.
        p.goal.yaw = towards(p.position, guest.position);
        this.chat(m, p, false, dt);
        if (m.speaking === guest) {
          for (const S of [1, -1] as const) {
            const h = W.hand(S);
            h.at.set(0.185 * S, 1, 0.06);
            h.fingers.set(-0.5 * S, -0.5, 0.6);
            h.palm.set(-S, 0, -0.3);
            h.pole.set(1, 0, -0.5);
          }
          b.busyHands = 1;
        }
        return;
      }
      // Every time the boy goes by there is another number gone.
      if (running && p.state === 'count' && Math.abs(m.ang) < 0.4) p.enter('lost');
      this.n.habit(p, dt, st);
      if (running && Math.abs(m.ang) > 0.45 && guest.body) {
        guest.body.folk.rig.get('head').getWorldPosition(p.eyes);
        b.look = p.eyes;
        const a = clamp(wrapAngle(towards(p.position, p.eyes) - p.yaw), -1.2, 1.2);
        W.spine.y += 0.2 * a;
        W.chest.y += 0.25 * a;
        b.frown = 0.6;
        b.glad = 0.15;
      }
      return;
    }
    b.glad = 0.95;
    if (running && !p.talking) {
      const left = m.arc - m.ang * m.way;
      p.goal.speed = Math.min(3, 0.7 + left * m.ring * 1.5);
      m.ang += (m.way * b.speed * dt) / m.ring;
      this.onRing(m, m.ang, m.ring, v);
      const k = 1 - Math.exp(-9 * dt);
      p.position.x += (v.x - p.position.x) * k;
      p.position.z += (v.z - p.position.z) * k;
      p.goal.yaw = host.place.yaw + Math.PI + m.ang + (m.way * Math.PI) / 2;
      p.goal.turn = 11;
      if (Math.abs(wrapAngle(p.goal.yaw - p.yaw)) > 1) p.goal.speed = Math.min(p.goal.speed, 0.6);
      if (host.body) {
        host.body.folk.rig.get('head').getWorldPosition(p.eyes);
        b.look = p.eyes;
      }
      if (left < 0.04) {
        m.way = m.way > 0 ? -1 : 1;
        if (--m.laps <= 0) {
          m.pause = 0.7;
          m.t = 0;
        }
      }
      return;
    }
    // Out of breath, and full of questions.
    p.goal.yaw = towards(p.position, host.position);
    this.chat(m, p, false, dt);
    if (m.speaking !== p) {
      const puff = Math.sin(m.age * 8) * 0.02 * Math.exp(-m.t * 0.4);
      W.chest.x += puff;
      const hop = m.speaking || m.hushed ? 0 : Math.max(0, Math.sin(m.age * 7)) * 0.03;
      W.hips.y += hop - 0.015;
    }
    // Two lines, and he is off again.
    if (m.on && !m.hushed && !m.speaking && m.next % 2 === 0 && m.next > 0 && m.t > 2.5) {
      m.laps = 2 + Math.floor(this.n.rnd() * 3);
      if (m.next >= m.lines.length) m.next = 0;
    }
  }

  /** After everything else has had its say about the hands: the cup stays in the right one. */
  hands(p: Islander): void {
    const m = p.visit!;
    if (m.kind !== 'tea') return;
    const b = p.body!;
    const W = b.want;
    const { sign, side } = p.words.manner;
    const waving = p.greet >= 0 && !p.talking;
    if (waving || (p.words.on && sign && side < 0)) {
      // Whatever the right hand was to do, the left does.
      for (const k of ['at', 'fingers', 'palm'] as const) W.L[k].copy(W.R[k]).x *= -1;
      W.L.pole.copy(W.R.pole);
      for (let i = 0; i < 4; i++) W.L.open[i] = W.R.open[i];
    }
    const up = W.hips.y - 0.915;
    // A sip when it is the other one's turn, but not every time.
    const c = (m.age + (p === m.host ? 5 : 0)) % 11;
    const speaks = m.speaking === p || (p.talking && p.line > 0) || waving;
    const sip = speaks ? 0 : smooth(6, 6.9, c) * smooth(9.2, 8.3, c);
    const tip = sip * smooth(6.9, 7.4, c) * smooth(8.4, 8, c);
    const low = Math.max(0.72 / b.scale + 0.11, 1.0 + up);
    // The ear of the cup is on her right, and the back of her hand is out: more so with the cup at her lips.
    W.R.at.set(-0.144 + 0.058 * sip, low + (1.472 + up - low) * sip + 0.012 * tip, 0.313 - 0.083 * sip);
    aimFist(W.R, -1, axis.set(0, Math.cos(tip * 0.55), -Math.sin(tip * 0.55)), IN.set(0.6 * (1 - sip), 0, -0.8));
    W.R.pole.set(0.7, -0.9, -0.2);
    b.busyHands = 1;
    b.quick = Math.max(b.quick, 5);
    if (sip > 0.5) {
      W.nod += 0.06 * (1 - tip) - 0.05 * tip;
      b.glad = 0;
    }
  }
}
