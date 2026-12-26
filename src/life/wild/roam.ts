/**
 * The large animals: wild ponies that let you ride them, red deer, goats and foxes.
 * They are on the island from the first minute, near enough to the way that you meet them.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import type { Ctx, GameState, Ponies, Pony, Ride, World } from '../../core/types';
import { PELTS } from './pelts';
import { insideCollider, type Nav } from '../nav';
import { clamp, damp, smooth, wrapAngle } from '../rig';
import { Crowd } from './crowd';
import type { Hares } from './herds';
import { EyeShine, darkness } from './night';
import { deer, fox, goat, pony, type Animal } from './hoofed';
import { Quad, type Ground } from './quad';

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();

type Kind = 'pony' | 'deer' | 'goat' | 'fox' | 'donkey';
type Doing = 'graze' | 'stand' | 'aside' | 'stroll' | 'run' | 'spar' | 'come' | 'ridden' | 'wait' | 'follow' | 'pounce' | 'stalk' | 'rush';

interface Manner {
  /** Heads come up when someone is this near, and off they go at this distance. */
  alert: number;
  flee: number;
  /** From the dog. */
  dog: number;
  stroll: number;
  run: number;
  /** How far apart they like to stand. */
  room: number;
  steep: number;
  turn: number;
}
const MANNERS: Record<Kind, Manner> = {
  pony: { alert: 15, flee: 0, dog: 0, stroll: 0.9, run: 9.5, room: 2.3, steep: 0.75, turn: 2.4 },
  donkey: { alert: 22, flee: 0, dog: 0, stroll: 0.6, run: 4, room: 2.2, steep: 0.7, turn: 1.8 },
  deer: { alert: 42, flee: 19, dog: 15, stroll: 0.8, run: 11, room: 2.1, steep: 1.0, turn: 3 },
  goat: { alert: 13, flee: 5.5, dog: 6, stroll: 0.6, run: 5.5, room: 1.3, steep: 1.4, turn: 4 },
  fox: { alert: 20, flee: 9, dog: 13, stroll: 1.5, run: 7.5, room: 1, steep: 1.1, turn: 5 },
};

interface Beast {
  q: Quad;
  crowd: Crowd;
  tint: number[];
  do: Doing;
  /** Seconds left of this. */
  t: number;
  to: THREE.Vector3;
  pace: number;
  yaw: number;
  look: number;
  lookPitch: number;
  /** Heading being steered, and when it was last thought about. */
  way: number;
  think: number;
  hooves: number;
  stuck: number;
  /** Which way it steps aside: 1 to the left of whoever is coming, -1 to the right. */
  hand: number;
  /** Seconds before it tries to follow again after losing the way. */
  sulk: number;
  /** Voice: opens the mouth and lifts the head while it lasts. */
  cry: number;
  /** Sparring: seconds into a round. */
  round: number;
  mate: Beast | null;
  shown: boolean;
  prey: { p: THREE.Vector3; up: number } | null;
}

export const COATS: number[][] = [
  // coat, 0, mane, 0, patches, how much of them. Greys and duns first, as in Connemara.
  [0.58, 0.58, 0.57, 0, 0.7, 0.69, 0.66, 0, 0.2, 0.205, 0.22, -0.66], // dapple grey
  [0.46, 0.31, 0.16, 0, 0.075, 0.05, 0.034, 0, 1, 1, 1, 0], // dun
  [0.72, 0.68, 0.6, 0, 0.66, 0.6, 0.52, 0, 0.055, 0.035, 0.026, 0.56], // piebald
  [0.15, 0.075, 0.042, 0, 0.05, 0.031, 0.022, 0, 1, 1, 1, 0], // brown, as the little black-brown ones of the Kerry bogs
  [0.2, 0.078, 0.034, 0, 0.034, 0.018, 0.012, 0, 1, 1, 1, 0], // bay
  [0.25, 0.105, 0.048, 0, 0.4, 0.26, 0.15, 0, 1, 1, 1, 0], // liver chestnut with a sun-bleached mane
];
/** How far a fox's eyes are to either side. */
const EYES = [0.034, -0.034];
const GOATS: number[][] = [
  [0.7, 0.67, 0.6, 0, 0.62, 0.58, 0.5, 0, 0.05, 0.04, 0.035, 0.5],
  [0.3, 0.21, 0.14, 0, 0.12, 0.08, 0.05, 0, 0.62, 0.58, 0.5, 0.36],
  [0.08, 0.06, 0.052, 0, 0.05, 0.04, 0.035, 0, 0.6, 0.55, 0.46, 0.42],
  [0.5, 0.42, 0.32, 0, 0.4, 0.33, 0.25, 0, 0.13, 0.09, 0.06, 0.3],
];
const PLAIN = [1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0];

const NOBODY: Beast[] = [];
/** Metres of the pub yard left to the people on the big night. */
const CLEAR = 25;

/** Seconds that a fox stays on the road in front of her. */
const LEAD = 4;
/** Seconds of those that it stands and looks back at her. */
const STOP = 1.4;
/** Metres to either side of her line where it looks for bare ground to run on. */
const ASTRIDE = [1.8, -1.8, 3, -3, 0.6, -0.6];

/** One group that keeps together. */
class Band {
  /** Out and about, and not put away while she is on the mainland. */
  out = true;
  readonly list: Beast[] = [];
  readonly mid = new THREE.Vector3();
  /** Where they belong, and where they are staying now. */
  readonly home: THREE.Vector3;
  readonly now: THREE.Vector3;
  private callT: number;
  private runT: number;
  private bolted = 0;
  /** Moves until a fox next thinks of hares. */
  private hunt = 1;
  constructor(
    readonly kind: Kind,
    at: THREE.Vector3,
    private owner: Roam,
    private rng: Rng,
  ) {
    this.home = at.clone();
    this.now = at.clone();
    this.callT = rng.range(5, 16);
    this.runT = rng.range(35, 70);
  }

  add(crowd: Crowd, animal: Animal, size: number, tint: number[]) {
    const M = MANNERS[this.kind];
    const q = new Quad(animal.build);
    q.crowd = crowd;
    q.size = size;
    q.seed = this.rng() * 60;
    for (let i = 0; i < 60; i++) {
      const a = this.rng() * 6.283;
      const r = (this.list.length ? M.room * 1.1 : 0) + this.rng() * (2 + this.list.length * M.room * 0.6 + i * 0.1);
      v.set(this.home.x + Math.sin(a) * r, 0, this.home.z + Math.cos(a) * r);
      if (this.owner.fit(v.x, v.z, M.steep * 0.8) && this.list.every((o) => Math.hypot(o.q.at.x - v.x, o.q.at.z - v.z) > M.room)) break;
      v.copy(this.home);
    }
    v.y = this.owner.world.heightAt(v.x, v.z);
    q.place(v, this.rng() * 6.283);
    const b: Beast = {
      q,
      crowd,
      tint,
      do: 'graze',
      t: this.rng() * 8,
      to: v.clone(),
      pace: 0,
      yaw: q.yaw,
      look: 0,
      lookPitch: 0,
      way: q.yaw,
      think: this.rng() * 0.3,
      hooves: this.rng() * 0.5,
      stuck: 0,
      hand: 1,
      sulk: 0,
      cry: 0,
      round: 0,
      mate: null,
      shown: false,
      prey: null,
    };
    this.list.push(b);
    return b;
  }

  /** Set down round a new home. */
  settle(home: THREE.Vector3) {
    this.home.copy(home);
    this.now.copy(home);
    this.mid.copy(home);
    this.bolted = 0;
    for (const b of this.list) {
      this.near(home, v, 3 + this.list.length);
      v.y = this.owner.world.heightAt(v.x, v.z);
      b.q.place(v, this.rng() * 6.283);
      b.yaw = b.way = b.q.yaw;
      b.do = 'graze';
      b.pace = 0;
      b.mate = b.prey = null;
      b.to.copy(v);
      b.shown = false;
    }
  }

  /** Off somewhere together. */
  go(to: THREE.Vector3, pace: number) {
    this.now.copy(to);
    for (const b of this.list) {
      if (b.do === 'ridden' || b.do === 'come' || b.do === 'follow') continue;
      b.do = 'run';
      b.q.air = b.q.rise = 0;
      b.mate = null;
      b.pace = pace * this.rng.range(0.9, 1.08);
      b.t = 14;
      b.stuck = 0;
      this.near(to, b.to, 5);
    }
  }
  /** Set down out of sight at `from`, and across to `to`. */
  cross(from: THREE.Vector3, to: THREE.Vector3) {
    for (const b of this.list) {
      this.near(from, v, 4);
      v.y = this.owner.world.heightAt(v.x, v.z);
      b.q.place(v, Math.atan2(to.x - from.x, to.z - from.z));
      b.yaw = b.way = b.q.yaw;
      b.shown = false;
    }
    this.mid.copy(from);
    this.bolted = 5;
    this.go(to, MANNERS[this.kind].run * (this.kind === 'pony' ? 0.95 : 0.8));
  }
  /** Seconds it has left to trot along the open road before her, looking back, as a fox will; whether it has begun; and where it was going. */
  private lead = 0;
  private led = false;
  /** Seconds left of standing in the road and looking back. */
  private stop = 0;
  private readonly bound = new THREE.Vector3();
  /** Not running, but on its way, with time to look about. */
  trot(pace: number) {
    this.bolted = 0;
    this.lead = LEAD;
    this.led = false;
    this.stop = STOP;
    for (const b of this.list) {
      b.do = 'stroll';
      b.pace = pace;
      b.t = 20;
    }
  }
  private near(c: THREE.Vector3, out: THREE.Vector3, r: number) {
    for (let i = 0; i < 8; i++) {
      const a = this.rng() * 6.283;
      const d = Math.sqrt(this.rng()) * r;
      out.set(c.x + Math.sin(a) * d, 0, c.z + Math.cos(a) * d);
      if (this.owner.fit(out.x, out.z, MANNERS[this.kind].steep)) return;
    }
    out.copy(c);
  }

  update(dt: number, st: GameState) {
    const M = MANNERS[this.kind];
    const O = this.owner;
    const rng = this.rng;
    const pl = st.player.position;
    const dog = st.dog.position;
    const pv = Math.hypot(st.player.velocity.x, st.player.velocity.z);
    // The one you ride may be a long way from the rest.
    this.mid.set(0, 0, 0);
    let n = 0;
    let far = Infinity;
    for (const b of this.list) {
      far = Math.min(far, Math.hypot(b.q.at.x - pl.x, b.q.at.z - pl.z));
      if (O.friend === b && this.list.length > 1) continue;
      this.mid.add(b.q.at);
      n++;
    }
    this.mid.multiplyScalar(1 / n);
    if (far > 330) return;
    this.bolted -= dt;

    // Startled together.
    if (M.flee > 0 && this.bolted < 0) {
      for (const b of this.list) {
        const dp = Math.hypot(b.q.at.x - pl.x, b.q.at.z - pl.z);
        const dd = Math.hypot(b.q.at.x - dog.x, b.q.at.z - dog.z);
        // One that is keeping ahead of her knows how far off she is.
        const bold = this.led && this.lead > 0 && dp > 6 && dd > 3;
        if (bold || (dp > M.flee * (pv > 5.5 ? 1.3 : pv < 0.5 ? 0.6 : 1) && dd > M.dog)) continue;
        const from = dp < dd ? pl : dog;
        const to = O.away(b.q.at, from, this.kind === 'deer' ? 55 : this.kind === 'fox' ? 38 : 13, M.steep, this.home, rng);
        if (!to) break;
        this.bolted = this.kind === 'goat' ? 4 : 7;
        if (this.kind !== 'goat') O.call(this.kind, b.q.at);
        else O.call('goat', b.q.at);
        b.cry = 0.5;
        this.go(to, M.run);
        break;
      }
    }
    // Back to where they belong once nobody is near.
    if (this.bolted < -25 && far > 75 && this.now.distanceTo(this.home) > 12) {
      this.now.copy(this.home);
      this.go(this.home, M.stroll * 2.6);
      this.bolted = 0;
    }
    // Ponies run for the joy of it, now and then, where you can see them.
    this.runT -= dt;
    if (this.kind === 'pony' && this.runT < 0) {
      this.runT = rng.range(60, 110);
      const seen = Math.hypot(this.mid.x - pl.x, this.mid.z - pl.z);
      if (seen < 95 && seen > 9 && this.list.every((b) => b.do !== 'ridden' && b.do !== 'come' && b.do !== 'wait' && b.do !== 'follow')) {
        const back = this.now.distanceTo(this.home) > 15;
        const to = back ? this.home : O.spot(this.now, 24, 42, M.steep * 0.8, rng);
        if (to && O.clearRun(this.mid, to)) {
          O.call('pony', this.mid);
          this.go(to, M.run);
        }
      }
    }
    this.callT -= dt;
    if (this.callT < 0) {
      this.callT = rng.range(14, 34);
      const b = this.list[Math.floor(rng() * this.list.length)];
      const day = st.dayTime % 1;
      const dark = day < 0.26 || day > 0.72;
      if (b.do === 'graze' || b.do === 'stand') {
        const d = b.q.at.distanceTo(O.ctx.camera.position);
        if (this.kind === 'deer') {
          const stag = this.list[0];
          if (d < 120 && (stag.do === 'graze' || stag.do === 'stand')) {
            stag.do = 'stand';
            stag.t = 4;
            stag.cry = 2.2;
            O.call('stag', stag.q.at);
          }
        } else if (this.kind === 'pony') {
          b.cry = 0.7;
          O.call(d < 14 || rng() < 0.6 ? 'snort' : 'pony', b.q.at);
        } else if (this.kind === 'goat') {
          b.cry = 0.8;
          O.call('goat', b.q.at);
          if (rng() < 0.5) this.spar();
        } else if (this.kind === 'donkey') {
          if (d < 110) {
            b.do = 'stand';
            b.t = 4;
            b.cry = 2.8;
            O.call('donkey', b.q.at);
          }
        } else if (dark && d < 90) {
          b.cry = 0.5;
          O.call('fox', b.q.at);
        }
      }
    }

    for (const b of this.list) if (b.do !== 'ridden') this.live(b, dt, st, pv);
  }

  private spar() {
    const [a, b] = this.list;
    if (!a || !b || a.do === 'run' || b.do === 'run') return;
    if (a.q.at.distanceTo(b.q.at) > 9) return;
    a.mate = b;
    b.mate = a;
    a.do = b.do = 'spar';
    a.round = b.round = 0;
    a.t = b.t = 14;
  }

  /** Along the road in front of her for a while, as far off as it feels safe, and then on to where it was going. Says how fast. */
  private before(b: Beast, dt: number, st: GameState): number {
    const pl = st.player.position;
    const { x: vx, z: vz } = st.player.velocity;
    const { at } = b.q;
    const cover = (x: number, z: number) => this.owner.world.coverAt?.(x, z) ?? 0;
    const pace = Math.hypot(vx, vz);
    if (!this.led) {
      if (at.distanceTo(pl) > 42) return b.pace;
      this.led = true;
      this.bound.copy(b.to);
    }
    const left = Math.hypot(b.to.x - at.x, b.to.z - at.z);
    // Getting there is not the same as being there, but it does not try for ever either.
    this.lead -= left < 7 ? dt : dt * 0.25;
    if (this.lead <= 0) {
      b.to.copy(this.bound);
      return b.pace;
    }
    // She has stopped, and so does it.
    if (pace <= 1) return 0;
    // Well ahead of her, and near enough to her line to be in the narrowest picture, it stands and looks back until she is nearly up to it.
    const gap = at.distanceTo(pl);
    const on = ((at.x - pl.x) * vx + (at.z - pl.z) * vz) / pace;
    if (this.stop > 0 && (this.stop < STOP || (gap > 15 && gap < 28 && on > gap * 0.975))) {
      this.stop = gap < 9 ? 0 : this.stop - dt;
      // Side on to her, by whichever way is the shorter turn, so that its head can come round and its eyes catch the light.
      const her = Math.atan2(pl.x - at.x, pl.z - at.z);
      const side = her + Math.sign(wrapAngle(b.q.yaw - her) || 1) * 0.9;
      b.to.set(at.x + Math.sin(side) * 6, 0, at.z + Math.cos(side) * 6);
      return 0.25;
    }
    const far = 12 + pace * 0.6;
    let least = Infinity;
    for (const side of ASTRIDE) {
      const x = pl.x + (vx * far + vz * side) / pace;
      const z = pl.z + (vz * far - vx * side) / pace;
      // The barest ground, but not far to one side for the sake of a little.
      const cost = cover(x, z) + Math.abs(Math.abs(side) - 1.8) * 0.03;
      if (cost >= least) continue;
      least = cost;
      b.to.set(x, 0, z);
    }
    // It has to hurry if she has turned off some other way.
    return clamp(pace * smooth(24, 9, left) + left * 0.55 + Math.min(0, 11 - on) * 0.6, 1.5, 9.5);
  }

  private live(b: Beast, dt: number, st: GameState, pv: number) {
    const M = MANNERS[this.kind];
    const O = this.owner;
    const rng = this.rng;
    const q = b.q;
    const W = q.want;
    const pl = st.player.position;
    const dx = pl.x - q.at.x;
    const dz = pl.z - q.at.z;
    const dp = Math.hypot(dx, dz);
    b.t -= dt;
    b.cry = Math.max(0, b.cry - dt);
    let speed = 0;
    let yaw = b.yaw;
    W.graze = 0;
    W.alert = 0;
    W.tail = 0;
    W.ears = 0;
    let steer = false;

    if (b.do === 'aside' && b.t < 0) {
      // Clear of the way. It watches her go by.
      b.do = 'stand';
      b.t = 3;
      b.look = clamp(wrapAngle(Math.atan2(dx, dz) - q.yaw), -1.2, 1.2);
    }

    // The pony you rode comes along behind while you are on foot, and grazes where you stop.
    const mine = O.friend === b && !st.player.riding;
    if (mine) {
      b.sulk -= dt;
      const walking = st.player.mode === 'walk' || st.player.mode === 'swim';
      if (b.do === 'follow') {
        if (dp < 5 || dp > 80 || !walking) {
          b.do = 'graze';
          b.t = 5;
        }
      } else if (walking && dp > 9 && dp < 70 && b.sulk < 0 && b.do !== 'come' && b.do !== 'run' && (b.do !== 'wait' || b.t < 36)) {
        b.do = 'follow';
        b.t = 99;
      }
    }
    if (b.t < 0 && b.do !== 'run' && b.do !== 'spar' && b.do !== 'follow' && mine && dp < 70) {
      b.do = rng() < 0.75 ? 'graze' : 'stand';
      b.t = rng.range(3, 8);
      b.look = rng.range(-0.8, 0.8);
    } else if (b.t < 0 && b.do !== 'run' && b.do !== 'spar' && b.do !== 'follow') {
      const r = rng();
      const off = Math.hypot(q.at.x - this.now.x, q.at.z - this.now.z);
      const span = 3 + this.list.length * M.room * 0.55;
      if (this.kind === 'donkey' && dp > 3 && dp < 18 && pv < 0.6 && r < 0.6) {
        // Curious about anyone who stands still, and in no hurry.
        b.do = 'stroll';
        b.t = 14;
        b.pace = M.stroll;
        b.to.set(pl.x - (dx / dp) * 1.9, 0, pl.z - (dz / dp) * 1.9);
      } else if (this.kind === 'fox') {
        // On its rounds: trot, stop, sniff, listen.
        this.hunt -= 1;
        const prey = this.hunt < 0 && dp > 13 && dp < 80 ? O.hares?.quarry(q.at, 42) : null;
        if (prey && O.nav.easy(q.at.x, q.at.z, prey.p.x, prey.p.z)) {
          this.hunt = 8;
          b.do = 'stalk';
          b.prey = prey;
          b.t = 26;
          b.round = 0;
        } else if (r > 0.72) {
          // Something moved in the grass.
          b.do = 'pounce';
          b.t = 9;
          b.round = 0;
        } else if (r < 0.45) {
          b.do = 'stroll';
          b.t = 12;
          b.pace = rng.range(1.2, 2.6);
          const to = O.spot(off > 26 ? this.now : q.at, 7, 18, M.steep, rng);
          if (to) b.to.copy(to);
        } else {
          b.do = r < 0.6 ? 'graze' : 'stand';
          b.t = rng.range(2, 5);
        }
      } else if (off > span * 1.6 || r < 0.24) {
        b.do = 'stroll';
        b.t = 12;
        b.pace = M.stroll * rng.range(0.7, 1.2) * (off > span * 2.5 ? 2 : 1);
        this.near(this.now, b.to, span);
      } else {
        b.do = r < 0.82 ? 'graze' : 'stand';
        b.t = rng.range(4, 12);
        b.look = rng.range(-0.9, 0.9);
      }
    }

    // Somebody coming straight at it, and not slowly: off the way in good time, to whichever side it is on already.
    const { x: hx, z: hz } = st.player.velocity;
    if ((this.kind === 'pony' || this.kind === 'donkey') && st.player.mode === 'walk' && pv > 1.5 && dp < 2 + pv * 2) {
      const on = (-dx * hx - dz * hz) / pv;
      const off = (-dx * hz + dz * hx) / pv;
      const quiet = b.do === 'graze' || b.do === 'stand' || b.do === 'stroll';
      // Room enough for a run, and less for somebody who may be coming to see it.
      const room = pv > 5.5 ? 2.6 : 1.5;
      if (on > 0 && Math.abs(off) < room && (quiet || b.do === 'aside')) {
        if (quiet) {
          b.do = 'aside';
          b.hand = Math.sign(off) || 1;
          const from = Math.atan2(hx, hz);
          const free = (hand: number) => O.heading(q, from + hand * 1.25, 2.6, M.steep, 3);
          let way = free(b.hand);
          if (way === null) way = free((b.hand = -b.hand));
          if (way !== null) b.way = way;
        }
        b.t = 0.4;
      }
    }

    switch (b.do) {
      case 'aside':
        // Head up, and a few quick steps.
        W.alert = 1;
        speed = 2.6;
        yaw = b.way;
        break;
      case 'graze':
        W.graze = 1;
        break;
      case 'stand':
      case 'wait':
        W.alert = 0.4;
        W.lookYaw = b.look;
        break;
      case 'stroll':
        W.graze = this.kind === 'fox' ? 0.25 : 0.3;
        speed = b.pace;
        steer = true;
        if (this.lead > 0) speed = this.before(b, dt, st);
        break;
      case 'run': {
        steer = true;
        speed = b.pace;
        W.tail = this.kind === 'pony' ? 0.5 : 0.35;
        b.hooves -= dt;
        if (b.hooves < 0) {
          b.hooves = 0.5;
          if (this.kind !== 'fox') O.call('hooves', q.at);
        }
        if (b.t < 0) b.do = 'stand';
        break;
      }
      case 'follow':
        b.to.set(pl.x - (dx / (dp || 1)) * 3.5, 0, pl.z - (dz / (dp || 1)) * 3.5);
        speed = clamp((dp - 4) * 0.7, 0.8, 10);
        steer = true;
        W.alert = 0.3;
        break;
      case 'come': {
        // Whistled for: right up to you, then stands.
        b.to.set(pl.x - (dx / (dp || 1)) * 2, 0, pl.z - (dz / (dp || 1)) * 2);
        speed = clamp((dp - 1.6) * 1.5, 1.2, 11);
        steer = true;
        if (dp < 2.7 || b.t < 0) {
          b.do = 'wait';
          b.t = 25;
          b.look = 0;
        }
        break;
      }
      case 'stalk': {
        // Belly to the ground, one foot at a time, and stock-still whenever a head comes up.
        const p = b.prey!;
        const d = Math.hypot(p.p.x - q.at.x, p.p.z - q.at.z);
        b.to.copy(p.p);
        W.ears = 1;
        W.graze = 0.42;
        W.lookPitch = 0.35;
        steer = true;
        speed = p.up > 0.45 && d < 24 ? 0 : d > 16 ? 1.7 : 0.75;
        if (d < 5.2 || (d < 9 && b.t < 3)) {
          b.do = 'rush';
          b.t = 2.6;
          q.speed = 4;
          O.hares?.bolt(p, q.at);
          O.call('hare', p.p);
        } else if (b.t < 0 || d > 48) {
          b.do = 'stand';
          b.t = 3;
        }
        break;
      }
      case 'rush': {
        const p = b.prey!;
        b.to.copy(p.p);
        steer = true;
        speed = 8.6;
        W.tail = 0.8;
        W.ears = 0.6;
        if (b.t < 0) {
          // Not this time. It watches where they went.
          b.do = 'stand';
          b.t = 5;
          b.look = clamp(wrapAngle(Math.atan2(p.p.x - q.at.x, p.p.z - q.at.z) - q.yaw), -1.2, 1.2);
          b.prey = null;
        }
        break;
      }
      case 'pounce': {
        // Stand and listen, gather, and come down on it nose first.
        b.round += dt;
        const t = b.round - 1.7;
        W.lookPitch = -0.5;
        W.ears = 1;
        if (t < 0) W.alert = 0.7 * (1 - smooth(-0.5, 0, t));
        else if (t < 0.88) {
          speed = q.speed = 2.5;
          q.air = Math.max(0.001, 4.3 * t - 4.9 * t * t);
          q.rise = (4.3 - 9.8 * t) * 2.2;
          W.tail = 1;
        } else {
          q.air = q.rise = 0;
          b.do = 'graze';
          b.t = 3;
        }
        break;
      }
      case 'spar': {
        // Face each other, step back, and run in with heads down.
        const m = b.mate!;
        const mx = m.q.at.x - q.at.x;
        const mz = m.q.at.z - q.at.z;
        const d = Math.hypot(mx, mz);
        yaw = Math.atan2(mx, mz);
        b.round += dt;
        const gap = 1.5;
        if (b.round < 2.2 || Math.abs(wrapAngle(yaw - q.yaw)) > 0.3) {
          speed = d > gap + 1.5 ? 1 : d < gap + 0.9 ? -0.5 : 0;
          W.alert = 1;
          if (b.round > 6) b.t = -1;
        } else {
          speed = d > gap ? 3.2 : 0;
          W.graze = 0.42;
          if (d <= gap + 0.05) {
            if (this.list.indexOf(b) < this.list.indexOf(m)) O.call('clash', q.at);
            b.round = m.round = rng() * 0.6;
            b.q.speed = m.q.speed = -1.1;
          }
        }
        if (b.t < 0 || m.do !== 'spar') {
          b.do = 'stand';
          b.t = 2;
          b.mate = null;
        }
        break;
      }
    }

    // Someone is near: heads up, ears forward.
    const range = M.alert * (st.player.riding && this.kind !== 'pony' ? 0.7 : 1);
    if (dp < range && b.do !== 'run' && b.do !== 'spar' && b.do !== 'pounce' && b.do !== 'stalk' && b.do !== 'rush') {
      const face = wrapAngle(Math.atan2(dx, dz) - q.yaw);
      const keen = this.kind !== 'pony' || b.do === 'aside' || dp < 7 || (q.seed + st.time) % 9 < 3.5;
      if (keen) {
        W.lookYaw = clamp(face, -1.5, 1.5);
        W.alert = this.kind === 'pony' ? 0.5 : 1;
        W.lookPitch = clamp((pl.y + 1.5 - q.at.y - 1.5 * q.build.scale) / Math.max(2, dp), -0.5, 0.5);
        if (b.do === 'graze' || (b.do === 'stroll' && this.kind !== 'pony' && this.kind !== 'fox')) {
          W.graze = 0;
          speed = 0;
          steer = false;
        }
      }
      if (this.kind === 'pony' && b.do !== 'come' && b.do !== 'follow' && b.do !== 'aside') {
        // Curious about someone who stands quietly, and stands for whoever comes up to it.
        if (dp < 4.5) {
          speed = 0;
          steer = false;
          if (b.do === 'stroll') b.do = 'stand';
          if (Math.abs(face) > 1.9) yaw = b.yaw = q.yaw + Math.sign(face) * 0.5;
        } else if (pv < 0.3 && dp < 12 && O.closest === b && !st.player.riding) {
          b.to.copy(pl);
          speed = 0.8;
          steer = true;
          W.graze = 0;
        }
      }
    } else if (b.do !== 'stand' && b.do !== 'wait' && b.do !== 'pounce' && b.do !== 'stalk') W.lookYaw = W.lookPitch = 0;
    if (b.cry > 0) {
      W.graze = 0;
      W.alert = 1.6;
      W.jaw = 1;
      W.lookPitch = this.kind === 'deer' && this.list[0] === b ? 0.75 : 0.2;
      speed = b.do === 'run' ? speed : 0;
    } else W.jaw = 0;

    if (steer) {
      const tx = b.to.x - q.at.x;
      const tz = b.to.z - q.at.z;
      const d = Math.hypot(tx, tz);
      if (d < (b.do === 'run' ? 3.2 : 0.7)) {
        speed = 0;
        if (b.do === 'run' || b.do === 'stroll') {
          b.do = b.do === 'run' ? 'stand' : 'graze';
          b.t = rng.range(2, 7);
          b.look = clamp(wrapAngle(Math.atan2(dx, dz) - q.yaw), -1.2, 1.2);
        }
      } else {
        if (b.do === 'run') speed = Math.min(speed, 2 + d * 0.8);
        b.think -= dt;
        if (b.think < 0) {
          b.think = 0.18;
          const w = O.heading(q, Math.atan2(tx, tz), clamp(1.2 + q.speed * 0.5, 1.4, 6), M.steep, d);
          if (w === null) {
            b.stuck += 0.18;
            if (b.stuck > 1.2) {
              b.do = 'graze';
              b.sulk = 12;
              b.t = 4;
              b.stuck = 0;
            }
          } else {
            b.way = w;
            b.stuck = Math.max(0, b.stuck - 0.1);
          }
        }
        yaw = b.way;
      }
    }

    // Keep apart.
    for (const o of this.list) {
      if (o === b) continue;
      const ax = q.at.x - o.q.at.x;
      const az = q.at.z - o.q.at.z;
      const a = Math.hypot(ax, az);
      const room = M.room * (b.do === 'spar' ? 0.6 : 0.8);
      if (a < room && a > 0.01) {
        const push = (room - a) * dt * 1.6;
        q.at.x += (ax / a) * push;
        q.at.z += (az / a) * push;
      }
    }
    // Nobody walks through a pony: it gives way a little.
    const girth = 0.34 * q.build.scale + 0.28;
    if (!st.player.riding && dp < 2) {
      const s = Math.sin(q.yaw);
      const c = Math.cos(q.yaw);
      const along = clamp(dx * s + dz * c, -0.75 * q.build.scale, 0.9 * q.build.scale);
      const ox = dx - s * along;
      const oz = dz - c * along;
      const o = Math.hypot(ox, oz);
      if (o < girth && o > 0.001 && Math.abs(pl.y - q.at.y) < 1.4) {
        const push = Math.min(girth - o, dt * 3.5);
        q.at.x -= (ox / o) * push;
        q.at.z -= (oz / o) * push;
      }
    }

    const size = Math.sqrt(q.build.scale);
    q.speed = damp(q.speed, speed, speed > q.speed ? 1.9 : 3, dt);
    if (Math.abs(q.speed) < 0.04 && speed === 0) q.speed = 0;
    const turn = clamp(wrapAngle(yaw - q.yaw) * 2.6, -1, 1) * M.turn * (b.do === 'aside' ? 1.3 : Math.abs(q.speed) > 0.2 ? 1 : 0.42);
    b.yaw = yaw;
    q.yaw = wrapAngle(q.yaw + turn * dt * (1 - 0.35 * smooth(4, 11, q.speed / size)));
    const nx = q.at.x + Math.sin(q.yaw) * q.speed * dt;
    const nz = q.at.z + Math.cos(q.yaw) * q.speed * dt;
    if (!O.nav.wallAt(nx, nz) || O.nav.wallAt(q.at.x, q.at.z)) {
      q.at.x = nx;
      q.at.z = nz;
    } else q.speed *= 0.9;
    q.at.y = O.world.heightAt(q.at.x, q.at.z);
  }
}

class Saddle implements Ride {
  readonly position = new THREE.Vector3();
  yaw: number;
  speed = 0;
  grounded = true;
  velocityY = 0;
  readonly seat = new THREE.Vector3();
  constructor(
    readonly beast: Beast,
    private owner: Roam,
  ) {
    this.position.copy(beast.q.at);
    this.yaw = beast.q.yaw;
  }
  dismount(): THREE.Vector3 {
    return this.owner.off(this);
  }
}

export class Roam implements Ponies {
  readonly object = new THREE.Group();
  readonly bands: Band[] = [];
  /** The shape of a pony, for others that need one. */
  readonly pony: Animal;
  private crowds: Crowd[] = [];
  private eyes = new EyeShine(6);
  private spark = new THREE.Vector3();
  private geos: THREE.BufferGeometry[] = [];
  private herd: Beast[] = [];
  /** The pony being ridden. */
  ride: Saddle | null = null;
  /** The last one ridden: it is the one that comes when you whistle. */
  friend: Beast | null = null;
  private from = new THREE.Vector3();
  closest: Beast | null = null;
  /** For the foxes. */
  hares: Hares | null = null;
  /** The head of the nearest animal, other than the one being ridden, and how far it is. */
  readonly sight = new THREE.Vector3();
  sightFar = Infinity;
  private off1: () => void;
  private tide = 0;
  private lastPlayer = new THREE.Vector3();

  constructor(
    readonly ctx: Ctx,
    readonly world: World,
    readonly nav: Nav,
    private floor: Ground,
  ) {
    const high = ctx.quality === 'high';
    const low = ctx.quality === 'low';
    const rng = ctx.rng('roam');
    this.crossing = ctx.rng('crossing');
    this.object.add(this.eyes.mesh);
    const hair = high ? 1 : low ? 0.5 : 0.75;
    const make = (a: Animal, max: number): [Crowd, Animal] => {
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.82,
        side: THREE.DoubleSide,
        shadowSide: THREE.BackSide,
      });
      const c = new Crowd(a.build.bones, a.geometry, mat, max, true, ctx.uniforms.uTime, ctx.uniforms.uWind);
      c.yields = true;
      this.crowds.push(c);
      this.geos.push(a.geometry);
      this.object.add(c.mesh);
      return [c, a];
    };
    const paths = world.sites.paths;
    const first = paths[0]?.points ?? [];
    const second = paths[1]?.points ?? [];
    const third = paths[2]?.points ?? [];
    const band = (kind: Kind, path: THREE.Vector3[], u: number, r0: number, r1: number, steep: number) => {
      // Every island has every kind: if the best stretch has no room, somewhere further along or further off will.
      let at = this.beside(path, u, r0, r1, steep, rng);
      for (let i = 0; !at && i < 9; i++)
        at = this.beside(paths[i % paths.length].points, 0.2 + 0.3 * (i % 3), r0, r1 * (1.5 + i * 0.3), steep * (1.2 + i * 0.12), rng);
      if (!at) return null;
      const b = new Band(kind, at, this, ctx.rng('band-' + kind + this.bands.length));
      this.bands.push(b);
      return b;
    };

    const P = make(pony(high ? 0.023 : low ? 0.036 : 0.028, hair), 7);
    this.pony = P[1];
    // Fur you could put your hand in, on the ones close enough to show it.
    const layers = high ? 9 : low ? 0 : 6;
    const near = band('pony', first, 0.42, 9, 24, 0.4);
    for (let i = 0; near && i < (low ? 3 : 4); i++) this.herd.push(near.add(...P, [1, 1.04, 0.97, 0.93][i], COATS[i].slice()));
    const moor = band('pony', second, 0.45, 10, 30, 0.45);
    for (let i = 0; moor && i < 2; i++) this.herd.push(moor.add(...P, [1.03, 0.95][i], COATS[4 + i].slice()));

    const S = make(deer(high ? 0.021 : low ? 0.034 : 0.027, true), 3);
    const D = make(deer(high ? 0.021 : low ? 0.034 : 0.027, false), 9);
    const cut = (a: Animal) => {
      this.geos.push(a.geometry);
      return a.geometry;
    };
    if (layers) S[0].pelt(layers, 0.0085, 17, PELTS.deer, cut(deer(0.034, true)));
    if (layers) D[0].pelt(layers, 0.0085, 17, PELTS.deer, cut(deer(0.034, false)));
    for (const [p, u] of [
      [first, 0.8],
      [second, 0.7],
    ] as const) {
      const b = band('deer', p, u, 24, 46, 0.5);
      if (!b) continue;
      b.add(...S, 1.06, PLAIN);
      for (let i = 0; i < (low ? 2 : 4); i++) b.add(...D, i === 3 ? 0.7 : rng.range(0.86, 0.95), PLAIN);
    }

    const G = make(goat(high ? 0.0145 : low ? 0.023 : 0.018), 10);
    if (layers) G[0].pelt(layers + 3, 0.0085, 15, PELTS.goat, cut(goat(0.023)));
    for (const [p, u] of [
      [second, 0.22],
      [third, 0.55],
    ] as const) {
      const b = band('goat', p, u, 8, 26, 0.8);
      for (let i = 0; b && i < (low ? 3 : 5); i++) b.add(...G, i === 4 ? 0.62 : rng.range(0.98, 1.16), GOATS[i % GOATS.length].slice());
    }

    const F = make(fox(high ? 0.0092 : low ? 0.015 : 0.0115), 3);
    if (layers) F[0].pelt(layers + 3, 0.0046, 13, PELTS.fox, cut(fox(0.015)));
    for (const [p, u] of [
      [first, 0.66],
      [second, 0.86],
      [third, 0.3],
    ] as const)
      band('fox', p, u, 12, 28, 0.6)?.add(...F, 1.2, PLAIN);

    // One donkey, keeping its own company within sight of the first path.
    const A = make(pony(high ? 0.023 : low ? 0.036 : 0.028, hair, true), 1);
    if (layers) A[0].pelt(layers, 0.0075, 14, PELTS.donkey, cut(pony(0.036, hair, true)));
    band('donkey', first, 0.22, 7, 20, 0.4)?.add(...A, 0.84, PLAIN);

    this.off1 = ctx.events.on('player:whistle', () => this.whistled());
  }

  call(kind: string, at: THREE.Vector3) {
    if (at.distanceToSquared(this.ctx.camera.position) < 150 * 150) this.ctx.events.emit('wildlife:call', { kind, position: at });
  }

  // ---- ground --------------------------------------------------------------------

  /** Somewhere an animal could stand. */
  fit(x: number, z: number, steep: number): boolean {
    const h = this.world.heightAt;
    const y = h(x, z);
    if (y < 1.2 || this.nav.wallAt(x, z)) return false;
    const gx = h(x + 0.9, z) - h(x - 0.9, z);
    const gz = h(x, z + 0.9) - h(x, z - 0.9);
    return Math.hypot(gx, gz) / 1.8 < steep;
  }
  private open(x: number, z: number, steep: number): boolean {
    if (!this.fit(x, z, steep)) return false;
    for (let k = 0; k < 6; k++) if (!this.fit(x + Math.sin(k * 1.047) * 3, z + Math.cos(k * 1.047) * 3, steep * 1.3)) return false;
    return !this.world.colliders.some((c) => insideCollider(c, x, z, 2));
  }
  /** A place beside a path, in plain sight of someone walking along it. */
  private beside(path: THREE.Vector3[], u: number, r0: number, r1: number, steep: number, rng: Rng): THREE.Vector3 | null {
    if (path.length < 2) return null;
    let best: THREE.Vector3 | null = null;
    let most = -Infinity;
    for (let i = 0; i < 260; i++) {
      const w = clamp(u + rng.range(-0.13, 0.13), 0.06, 0.96);
      const at = path[Math.round(w * (path.length - 1))];
      const a = rng() * 6.283;
      const r = rng.range(r0, r1);
      const x = at.x + Math.sin(a) * r;
      const z = at.z + Math.cos(a) * r;
      // The cheap questions first: most tries fall at one of these two, before the ground is looked at.
      if (this.bands.some((b) => Math.hypot(b.home.x - x, b.home.z - z) < 34)) continue;
      let close = Infinity;
      for (let k = 0; k < path.length; k += 2) close = Math.min(close, Math.hypot(path[k].x - x, path[k].z - z));
      if (close < r0 * 0.75 || !this.open(x, z, steep)) continue;
      const y = this.world.heightAt(x, z);
      const biome = this.world.biomeAt(x, z);
      const rest = (biome === 'meadow' || biome === 'moor' ? 1.5 : 0) - Math.abs(w - u) * 12 + rng() * 0.5;
      // Seen from how much of the way before it? No need to finish counting once it cannot be the best.
      let seen = 0;
      for (let k = 1; k <= 8 && seen + 9 - k + rest > most; k++) {
        const p = path[Math.round(clamp(w - k * 0.03, 0, 1) * (path.length - 1))];
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < 75 && this.sees(p.x, p.y + 1.6, p.z, x, y + 1, z)) seen++;
      }
      if (seen + rest > most) {
        most = seen + rest;
        best = new THREE.Vector3(x, y, z);
      }
    }
    return best;
  }
  private sees(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      if (this.world.heightAt(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t) return false;
    }
    return true;
  }
  clearRun(a: THREE.Vector3, b: THREE.Vector3): boolean {
    return this.nav.easy(a.x, a.z, b.x, b.z);
  }
  spot(c: THREE.Vector3, r0: number, r1: number, steep: number, rng: Rng): THREE.Vector3 | null {
    for (let i = 0; i < 24; i++) {
      const a = rng() * 6.283;
      const r = rng.range(r0, r1);
      const x = c.x + Math.sin(a) * r;
      const z = c.z + Math.cos(a) * r;
      if (this.fit(x, z, steep) && this.nav.easy(c.x, c.z, x, z)) return v2.set(x, this.world.heightAt(x, z), z).clone();
    }
    return null;
  }
  /** Where to bolt to: far from what scared them, over ground they can run on. */
  away(at: THREE.Vector3, from: THREE.Vector3, r: number, steep: number, home: THREE.Vector3, rng: Rng): THREE.Vector3 | null {
    const base = Math.atan2(at.x - from.x, at.z - from.z);
    let best: THREE.Vector3 | null = null;
    let most = -Infinity;
    for (let i = 0; i < 26; i++) {
      const a = base + rng.range(-1.5, 1.5);
      const d = r * rng.range(0.55, 1.15);
      const x = at.x + Math.sin(a) * d;
      const z = at.z + Math.cos(a) * d;
      if (!this.fit(x, z, steep)) continue;
      const straight = this.nav.easy(at.x, at.z, x, z) ? 1 : 0;
      const score = straight * 2 - Math.abs(a - base) * 0.7 + d / r - Math.hypot(x - home.x, z - home.z) / 90;
      if (score > most) {
        most = score;
        best = new THREE.Vector3(x, 0, z);
      }
    }
    return best;
  }
  /** The nearest passable heading to the one wanted. */
  heading(q: Quad, want: number, look: number, steep: number, left: number): number | null {
    const h = this.world.heightAt;
    let best: number | null = null;
    let cost = Infinity;
    for (let i = 0; i < 11; i++) {
      const a = want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.42;
      let c = Math.abs(wrapAngle(a - want)) + Math.abs(wrapAngle(a - q.yaw)) * 0.25;
      let y = q.at.y;
      let ok = true;
      for (let k = 1; k <= 3 && ok; k++) {
        const d = Math.min((look * k) / 3, Math.max(0.6, left));
        const x = q.at.x + Math.sin(a) * d;
        const z = q.at.z + Math.cos(a) * d;
        const n = h(x, z);
        const s = Math.abs(n - y) / Math.max(0.3, look / 3);
        y = n;
        if (n < 0.8 || this.nav.wallAt(x, z)) ok = false;
        if (s > steep) c += (s - steep) * 4;
        if (s > steep * 2) ok = false;
      }
      if (ok && c < cost) {
        cost = c;
        best = a;
      }
    }
    return best;
  }

  // ---- riding ----------------------------------------------------------------------

  /** With a reach of more than 100 m it is the nearest pony anywhere, to be set down where it is wanted before it is mounted. */
  near(position: THREE.Vector3, reach = 2.6): Pony | null {
    if (this.ride) return null;
    let best: Beast | null = null;
    let least = reach;
    for (const b of this.herd) {
      if (reach <= 100 && (Math.abs(b.q.at.y - position.y) > 1.6 || b.q.speed > 3)) continue;
      const d = Math.hypot(b.q.at.x - position.x, b.q.at.z - position.z);
      if (d < least) {
        least = d;
        best = b;
      }
    }
    if (!best) return null;
    const q = best.q;
    this.from.copy(q.at);
    return {
      position: q.at,
      get yaw() {
        return q.yaw;
      },
      set yaw(y) {
        q.yaw = y;
      },
    };
  }
  mount(p: Pony): Ride {
    const b = this.herd.find((o) => o.q.at === p.position) ?? this.herd[0];
    b.do = 'ridden';
    b.mate = null;
    // Set down somewhere else: it stands there, with no walk to it.
    if (b.q.at.distanceToSquared(this.from) > 4) {
      b.q.speed = 0;
      b.q.place(b.q.at, b.q.yaw);
      b.shown = true;
    }
    this.friend = b;
    this.ride = new Saddle(b, this);
    b.q.onStep = (_i, at) => {
      const wet = this.tide - at.y;
      if (wet > 0.9) return;
      this.ctx.events.emit('pony:step', {
        position: at,
        surface: wet > 0.08 ? 'water' : this.world.surfaceAt(at.x, at.z),
        speed: Math.abs(b.q.speed),
      });
    };
    return this.ride;
  }
  off(r: Saddle): THREE.Vector3 {
    const b = r.beast;
    b.q.onStep = undefined;
    b.q.at.copy(r.position);
    b.q.air = 0;
    b.q.speed = Math.min(b.q.speed, 1);
    b.do = 'wait';
    b.t = 40;
    b.look = 0.4;
    b.yaw = b.way = b.q.yaw;
    if (this.ride === r) this.ride = null;
    // The left side first, as is proper.
    const out = new THREE.Vector3();
    for (const a of [1.57, -1.57, 2.4, -2.4, 0, Math.PI])
      for (const d of [1.0, 1.3]) {
        const x = r.position.x + Math.sin(r.yaw + a) * d;
        const z = r.position.z + Math.cos(r.yaw + a) * d;
        const y = this.floor(x, z, r.position.y);
        if (this.nav.wallAt(x, z) || Math.abs(y - r.position.y) > 0.8) continue;
        return out.set(x, y, z);
      }
    return out.copy(r.position);
  }
  private whistled() {
    if (this.ride || this.left) return;
    const p = this.lastPlayer;
    const f = this.friend;
    if (!f) {
      // They do not know you yet, but they hear.
      const b = this.herd.find((o) => o.q.at.distanceTo(p) < 60);
      if (b && b.do !== 'run') {
        b.cry = 1;
        this.call('pony', b.q.at);
      }
      return;
    }
    const d = f.q.at.distanceTo(p);
    if (d < 3 || d > 130) return;
    f.do = 'come';
    f.t = 30;
    f.cry = 0;
    this.call('pony', f.q.at);
  }

  /** Before the keeper is moved, so that the seat is where the pony has just taken it. */
  /** Seconds since she last had an animal to look at, and since it was last thought about. */
  private lonely = 0;
  private crossing: Rng;
  private wonder = 0;
  private last: Band | null = null;
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private ball = new THREE.Sphere();
  /** Could anybody be looking at this? */
  private watched(x: number, z: number, far: number): boolean {
    const c = this.ctx.camera.position;
    const y = this.world.heightAt(x, z);
    if (Math.hypot(x - c.x, z - c.z) > far) return false;
    this.ball.center.set(x, y + 1, z);
    this.ball.radius = 4;
    return this.frustum.intersectsSphere(this.ball) && this.sees(c.x, c.y, c.z, x, y + 2, z);
  }
  /**
   * The island is wide and she is mostly on her way somewhere. When she has walked a good while and met nothing,
   * a band from far off comes over the way in front of her.
   */
  private wander(dt: number, st: GameState) {
    const p = st.player;
    this.wonder += dt;
    if (this.wonder < 0.5) return;
    const { x: vx, z: vz } = p.velocity;
    const pace = Math.hypot(vx, vz);
    const out =
      (st.lit > 0 || !!st.week) && p.mode === 'walk' && p.grounded && !p.riding && !p.boat && !p.play && !st.inside && !st.cinematic;
    const cam = this.ctx.camera;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    if (out && pace > 2) this.lonely += this.wonder;
    this.wonder = 0;
    if (!out || this.bands.some((b) => b.list.some((q) => this.watched(q.q.at.x, q.q.at.z, 42)))) {
      if (out) this.lonely = 0;
      return;
    }
    if (this.lonely < 16 || pace < 2) return;
    const band = this.bands
      .filter((b, i) => i > 0 && b !== this.last && b.kind !== 'donkey' && !b.list.includes(this.friend as Beast))
      .filter((b) => b.list.every((q) => q.do !== 'ridden' && q.do !== 'come' && q.do !== 'wait' && q.do !== 'follow'))
      .filter((b) => b.list.every((q) => q.q.at.distanceTo(p.position) > 95 && !this.watched(q.q.at.x, q.q.at.z, 240)))
      // A fox is easily missed, so it goes last.
      .sort(
        (a, b) => Number(a.kind === 'fox') - Number(b.kind === 'fox') || a.mid.distanceTo(p.position) - b.mid.distanceTo(p.position),
      )[0];
    if (!band) return;
    if (this.bring(band, p.position, vx, vz, false)) this.last = band;
    // Not the ground for it. Again in a little while.
    else this.lonely -= 1;
  }

  /** Sets a band down out of sight and sends it over the way in front of somebody at `p`, going along (vx, vz). At a trot it has time to look at her. */
  private bring(band: Band, p: THREE.Vector3, vx: number, vz: number, trot: boolean): boolean {
    const { steep } = MANNERS[band.kind];
    const cam = this.ctx.camera;
    const pace = Math.hypot(vx, vz);
    const fx = vx / pace;
    const fz = vz / pace;
    const rng = this.crossing;
    // They are to pass a little in front of her as she comes up, not behind her or under her feet.
    const speed = trot ? 3 : MANNERS[band.kind].run * 0.85;
    const slow = speed < 6;
    const near = band.kind === 'fox' ? 7 : 11;
    for (let i = 0; i < 30; i++) {
      const side = rng() < 0.5 ? 1 : -1;
      const off = slow ? rng.range(13, 26) : rng.range(18, 38);
      const s0 = side * off;
      const ahead = (pace * off) / speed + rng.range(near, near + 8);
      const a0 = ahead + rng.range(-2, 6);
      const a1 = ahead + rng.range(-2, 8);
      const s1 = -side * rng.range(16, 34);
      const x0 = p.x + fx * a0 - fz * s0;
      const z0 = p.z + fz * a0 + fx * s0;
      const x1 = p.x + fx * a1 - fz * s1;
      const z1 = p.z + fz * a1 + fx * s1;
      if (!this.fit(x0, z0, steep) || !this.fit(x1, z1, steep) || this.watched(x0, z0, 240)) continue;
      // It has to pass where she will see it.
      const c = cam.position;
      let seen = 0;
      for (let j = 3; j <= 7; j++) {
        const mx = x0 + ((x1 - x0) * j) / 10;
        const mz = z0 + ((z1 - z0) * j) / 10;
        // Heather would close over a fox.
        if (band.kind === 'fox' && (this.world.coverAt?.(mx, mz) ?? 0) > 0.4) continue;
        if (this.sees(c.x, c.y, c.z, mx, this.world.heightAt(mx, mz) + 0.7, mz)) seen++;
      }
      if (seen < 3 || !this.nav.easy(x0, z0, x1, z1)) continue;
      band.cross(new THREE.Vector3(x0, this.world.heightAt(x0, z0), z0), new THREE.Vector3(x1, this.world.heightAt(x1, z1), z1));
      if (trot) band.trot(speed);
      this.call(band.kind, band.mid);
      this.lonely = 0;
      return true;
    }
    return false;
  }
  /** One of this kind from far off, over the way in front of her at a trot. */
  passing(kind: Kind, st: GameState): boolean {
    const { position, velocity } = st.player;
    const cam = this.ctx.camera;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const band = this.bands.find(
      (b) => b.kind === kind && b.out && b.list.every((q) => q.q.at.distanceTo(position) > 60 && !this.watched(q.q.at.x, q.q.at.z, 240)),
    );
    return !!band && this.bring(band, position, velocity.x, velocity.z, true);
  }
  /** She has something else to look at: nothing need come over the way for a while. */
  met(): void {
    this.lonely = 0;
  }

  /** Two people have stopped to talk at `at`: whatever is grazing there moves off a little, so that it is not between them and the picture. */
  makeWay(at: THREE.Vector3): void {
    for (const band of this.bands) {
      const { steep, run } = MANNERS[band.kind];
      for (const b of band.out ? band.list : NOBODY) {
        if (b.do === 'ridden' || b.q.at.distanceTo(at) > 5) continue;
        const to = this.away(b.q.at, at, 13, steep, b.q.at, this.crossing);
        if (!to) continue;
        b.do = 'run';
        b.q.air = b.q.rise = 0;
        b.mate = b.prey = null;
        b.pace = run * 0.4;
        b.t = 8;
        b.stuck = 0;
        b.to.copy(to);
      }
    }
  }

  private swept = 0;
  /** The last night of the week belongs to the people in the yard: the herds keep off as far as the edge of the light. */
  private sweep(dt: number, st: GameState) {
    const yard = this.world.sites.cottage?.position;
    if ((st.weekDay !== 7 && st.weekDay !== 6) || !yard || (this.swept += dt) < 0.4) return;
    this.swept = 0;
    const cam = this.ctx.camera;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const from = (at: THREE.Vector3) => Math.hypot(at.x - yard.x, at.z - yard.z);
    const rng = this.crossing;
    for (const band of this.bands) {
      const { steep } = MANNERS[band.kind];
      if (from(band.now) < CLEAR + 9) {
        const to = this.spot(yard, CLEAR + 10, CLEAR + 30, steep, rng);
        if (!to) continue;
        band.now.copy(to);
        band.home.copy(to);
      }
      for (const b of band.list) {
        // Hers stays with her until the music starts.
        const hers = b.do === 'ridden' || (!st.cinematic && (b.do === 'follow' || b.do === 'come' || b.do === 'wait'));
        if (hers || from(b.q.at) > CLEAR || this.watched(b.q.at.x, b.q.at.z, 240)) continue;
        const to = this.spot(band.now, 1, 9, steep, rng);
        if (!to || from(to) < CLEAR || this.watched(to.x, to.z, 240)) continue;
        to.y = this.world.heightAt(to.x, to.z);
        b.q.place(to, b.q.yaw);
        b.to.copy(to);
        b.do = 'graze';
        b.t = 4;
        b.pace = 0;
        b.mate = b.prey = null;
        b.shown = false;
      }
    }
  }

  /** Where each band was on the island, while some of them are lent to the mainland and the rest are put away. */
  private left: Map<Band, THREE.Vector3> | null = null;
  /** On the mainland only the kinds with a place there are out, one band of each. Null brings them all home. */
  travel(places: Partial<Record<Kind, THREE.Vector3>> | null): void {
    if (!places === !this.left) return;
    const homes = this.left;
    this.left = places ? new Map(this.bands.map((b) => [b, b.home.clone()])) : null;
    const rest = { ...places };
    for (const b of this.bands) {
      const to = homes ? homes.get(b)! : rest[b.kind];
      delete rest[b.kind];
      b.out = !!to;
      if (to) b.settle(to);
      else for (const q of b.list) q.shown = false;
    }
    this.lonely = 0;
  }

  update(dt: number, st: GameState) {
    if (!this.left) {
      this.wander(dt, st);
      this.sweep(dt, st);
    }
    this.tide = st.tide;
    this.lastPlayer.copy(st.player.position);
    const cam = this.ctx.camera;
    this.closest = null;
    let least = Infinity;
    for (const b of this.left ? NOBODY : this.herd) {
      const d = b.q.at.distanceToSquared(st.player.position);
      if (d < least) {
        least = d;
        this.closest = b;
      }
    }
    this.sightFar = Infinity;
    for (const g of this.bands)
      for (const b of g.out ? g.list : NOBODY) {
        const d = b.q.at.distanceTo(st.player.position);
        if (d >= this.sightFar || b.do === 'ridden') continue;
        this.sightFar = d;
        const k = b.q.size;
        this.sight.copy(b.q.at);
        this.sight.y += (g.kind === 'fox' ? 0.4 : g.kind === 'goat' ? 0.8 : 1.3) * k;
      }
    for (const b of this.bands) if (b.out) b.update(dt, st);
    const dark = darkness(st);
    this.eyes.begin();
    for (const c of this.crowds) {
      c.begin(cam);
      c.whole = -1;
    }
    for (const band of this.bands)
      for (const b of band.out ? band.list : NOBODY) {
        const q = b.q;
        const r = this.ride?.beast === b ? this.ride : null;
        if (r) {
          q.at.copy(r.position);
          q.yaw = r.yaw;
          q.speed = r.speed;
          const g = this.floor(q.at.x, q.at.z, q.at.y + 0.3);
          const deep = g < st.tide - 1.1 && r.position.y > g + 0.12 && r.grounded;
          q.water = st.tide;
          q.swim = damp(q.swim, deep ? 1 : 0, 5, dt);
          q.air = r.grounded ? 0 : Math.max(0.05, q.at.y - g);
          q.rise = r.velocityY;
          const W = q.want;
          W.graze = W.jaw = 0;
          W.lookYaw = W.lookPitch = 0;
          W.alert = deep ? 1 : 0.5 * (1 - smooth(2, 8, r.speed));
          W.ears = -0.5 * smooth(9, 13, r.speed);
          W.tail = 0.3 * smooth(4, 9, r.speed);
        } else if (q.swim > 0) q.swim = 0;
        const d2 = q.at.distanceToSquared(cam.position);
        const show = !!r || (d2 < 240 * 240 && b.crowd.seen(cam, q.at, 2.4 * q.build.scale));
        if (!show) {
          b.shown = false;
          continue;
        }
        if (!b.shown) {
          b.shown = true;
          q.place(q.at, q.yaw);
        }
        q.update(dt, r ? this.floor : this.ground);
        b.tint[3] = clamp(Math.abs(q.speed) * 0.085, 0, 1.1);
        b.crowd.tint.set(b.tint);
        if (r) b.crowd.whole = b.crowd.count;
        q.draw();
        if (band.kind === 'fox') {
          // The moon finds the edges of its fur, or nobody would know it was there.
          b.crowd.glow.value.setRGB(0.36, 0.29, 0.27).multiplyScalar(dark);
          if (dark > 0 && d2 < 60 * 60)
            for (const side of EYES) this.eyes.add(q.onHead(side, 0.459, 0.344, this.spark), q.yaw + q.now.lookYaw, cam.position, dark);
        }
        if (r) r.seat.copy(q.saddle);
      }
    for (const c of this.crowds) c.end();
    this.eyes.end();
  }
  private ground: Ground = (x, z) => this.world.heightAt(x, z);

  dispose() {
    this.off1();
    for (const c of this.crowds) c.dispose();
    this.eyes.dispose();
    for (const g of this.geos) g.dispose();
    this.object.removeFromParent();
  }
}
