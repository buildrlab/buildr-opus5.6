/**
 * What happens along the way while she has her own feet under her: something every half a minute or so, so that no stretch
 * of the night is only walking. Each is staged with one or two of the four, wherever they happen to be, and never takes the
 * controls away from her.
 *
 *   alarm   They find that she is gone, close behind her, and one comes a little way after her.
 *   pass    Someone comes down the road to meet her. She lies in the long grass, and his light stays on it a breath too long.
 *   line    Three of them abreast, coming over the field. Down in the grass, or round the end of it.
 *   track   One has found her boot marks, and is coming along behind at a trot.
 *   sheep   An old ewe gets up from under her feet. They look where it was, which is where she is, and then they look at it.
 *   hare    Bosun is after a hare and barking, too near. She can whistle him in, or go while they look for him.
 *   door    One of them is at the door she is going to.
 */
import * as THREE from 'three';
import { clamp, damp, dampAngle } from '../core/math';
import type { Ctx, GameEvents, Life } from '../core/types';
import type { Clump, Guard, Hunt, Point, Quarry } from './hunt';

type AnyId = GameEvents['folk:say']['who'];
type Of = 'alarm' | 'pass' | 'line' | 'track' | 'sheep' | 'hare' | 'door';
export type Beat = `${Of}:${string}`;

export interface Hands {
  ctx: Ctx;
  life: Life;
  hunt: Hunt;
  her: Quarry;
  /** One of the guards says this, from where he stands. */
  say(text: string, by: Guard, who?: string): void;
  /** Bosun runs off this way and barks. False if he has something else to do. */
  bark(): boolean;
  dogOut(): boolean;
}

/** Seconds that the light stays on her. */
const HOLD = 3.6;
const WHO: AnyId[] = ['garda1', 'garda2', 'garda3', 'sergeant'];
export const voice = (g: Guard): AnyId => WHO[g.n];

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export class Beats {
  /** What she should do about it, in place of the usual words. */
  tip: 'line' | 'track' | 'grass' | 'still' | 'go' | 'behind' | 'sheep' | 'slip' | 'call' | 'called' | 'door' | null = null;
  /** The clump that it asks her to go to. */
  grass: Clump | null = null;
  /** Whoever has his light on her, and 0..1 how far the picture has come down beside her for it. */
  over: Guard | null = null;
  close = 0;
  private now: { of: Of; part: string; t: number; all: number } | null = null;
  private due: { of: Of; at: number }[];
  private men: Guard[] = [];
  /** Seconds since the last one was over. */
  private rest = 0;
  private ewe = { on: false, x: 0, z: 0, yaw: 0, off: 0, speed: 0, from: { x: 0, z: 0 }, t: 0 };
  private said = false;

  constructor(
    private on: Hands,
    heat: number,
  ) {
    const L = on.hunt.length;
    this.due = heat
      ? [
          { of: 'alarm', at: 0 },
          { of: 'pass', at: 0.2 * L },
          { of: 'line', at: 0.38 * L },
          { of: 'track', at: 0.49 * L },
          { of: 'hare', at: 0.69 * L },
        ]
      : [
          { of: 'alarm', at: 0 },
          { of: 'pass', at: 0.17 * L },
          { of: 'sheep', at: 0.3 * L },
          { of: 'hare', at: 0.68 * L },
          { of: 'door', at: L - 62 },
        ];
    this.heat = heat;
  }
  private heat: number;

  /** What it is at, for whoever wants to know. */
  get at(): Beat | null {
    return this.now ? `${this.now.of}:${this.now.part}` : null;
  }
  /** Whether something is going on that nothing else should be laid over. */
  get busy(): boolean {
    return !!this.now && this.now.of !== 'alarm';
  }

  /** He is still beside the door, and she can't go in under his nose. */
  get barred(): boolean {
    return this.now?.of === 'door' && (this.now.part === 'knocks' || far(this.men[0], this.on.her) < 18);
  }

  private part(part: string): void {
    this.now!.part = part;
    this.now!.t = 0;
    const g = this.men[0];
    const { her, ctx } = this.on;
    ctx.events.emit('chase:beat', {
      of: this.at!,
      position: g ? new THREE.Vector3(g.x, g.y + 1.4, g.z) : new THREE.Vector3(her.x, her.y + 1, her.z),
    });
  }

  /** Called off: she is caught, or it is time for something else. */
  stop(): void {
    for (const g of this.men) g.order = null;
    this.men.length = 0;
    this.now = null;
    this.tip = null;
    this.grass = this.over = null;
    this.rest = 0;
  }
  /** Over, and they walk on the way they were going, so that nobody is left standing about beside her. */
  private leave(): void {
    const { hunt } = this.on;
    const gone = this.men.filter((g) => g.mind === 'beat');
    this.stop();
    for (const g of gone) g.order = { path: hunt.stretch(hunt.where(g), Math.max(0, hunt.along - 60)), pace: 3.2, aim: null, last: true };
  }
  /** Set back or carried on along the way: those that lie well behind her are not made up. */
  moved(): void {
    this.stop();
    const { along } = this.on.hunt;
    this.due = this.due.filter((d) => d.at > along - 90);
  }
  dispose(): void {
    this.stop();
    if (this.ewe.on) this.on.life.flock?.clear();
    this.ewe.on = false;
  }

  update(dt: number): void {
    const { hunt } = this.on;
    this.rest += dt;
    this.graze(dt);
    this.close = damp(this.close, this.over ? 1 : 0, this.over ? 2.6 : 4, dt);
    const { now } = this;
    if (!now) {
      // They come back to their full wits by degrees, so that a glimpse of her in the middle of one is not the end of her.
      // Slower to sharpen again each time she has been caught.
      hunt.dull = Math.min(1, Math.max(0.35, hunt.dull) + (dt * 0.09) / (1 + hunt.mercy * 0.8));
      const next = this.due[0];
      if (!next || hunt.rush >= 0 || hunt.chased || this.on.dogOut() || (next.at && this.rest < 5) || hunt.along < next.at) return;
      if (!this.begin(next.of)) {
        // Nowhere for it here. A bit further on there may be, and if not, it is let go.
        if (hunt.along > next.at + 110) this.due.shift();
        return;
      }
      this.due.shift();
      return;
    }
    now.t += dt;
    now.all += dt;
    // One of them has seen her, and there is nothing more to stage.
    if (hunt.chased || now.all > 45) return this.stop();
    this[now.of]();
  }

  private begin(of: Of): boolean {
    this.now = { of, part: '', t: 0, all: 0 };
    this.said = false;
    const ok = this.set(of);
    if (!ok) this.now = null;
    return ok;
  }

  /** Long grass to go to, close by and not behind her. */
  private shelter(): Clump | null {
    const { hunt, her } = this.on;
    let best: Clump | null = null;
    let least = 17;
    for (const c of hunt.clumps) {
      const s = hunt.where(c);
      const d = far(c, her);
      if (s < hunt.along - 3 || s > hunt.along + 16 || d >= least) continue;
      [best, least] = [c, d];
    }
    return best;
  }

  /** Whoever can be spared: the furthest off, or the nearest to `s` along her way who is out of her sight. */
  private pick(s: number, not: Guard[] = []): Guard {
    const { hunt, her } = this.on;
    const free = hunt.guards.filter((g) => !not.includes(g) && g.mind === 'beat' && !g.rest);
    const list = free.length ? free : hunt.guards.filter((g) => !not.includes(g));
    const cost = (g: Guard) => Math.abs(g.station - s) + (far(g, her) < 40 ? 600 : 0);
    return list.reduce((a, g) => (cost(g) < cost(a) ? g : a));
  }
  /** Out of sight he puts out his light, and here he lights it. */
  private stand(g: Guard, s: number, aside = 0): void {
    const { hunt } = this.on;
    const p = hunt.beside(s, aside);
    hunt.put(g, p, s);
    const to = hunt.at(Math.max(0, s - 4));
    g.yaw = g.torch = Math.atan2(to.x - g.x, to.z - g.z);
    g.lit = 0;
  }

  private set(of: Of): boolean {
    const { hunt, her } = this.on;
    const { along, length } = hunt;
    // Nobody is moved from in front of her: it waits until there are enough of them out of her sight.
    const men = { alarm: 1, track: 1, pass: this.heat ? 2 : 1, line: 3, sheep: 0, hare: 0 }[of as string] ?? 0;
    if (hunt.guards.filter((g) => far(g, her) >= 40).length < men) return false;
    if (of === 'alarm' || of === 'track') {
      const g = this.pick(length);
      this.men = [g];
      // Where she has just come from, and there may not be much of that yet.
      if (along < 16 || (of === 'track' && her.riding)) return false;
      this.stand(g, Math.max(0, along - 27));
      const on = hunt.at(along);
      g.yaw = g.torch = Math.atan2(on.x - g.x, on.z - g.z) + 1.9;
      g.order = { path: [], pace: 0, aim: null };
      this.part('found');
      return true;
    }
    if (of === 'pass') {
      if (her.riding || along + 50 > length) return false;
      // There has to be somewhere to go, and close by.
      const best = this.shelter();
      if (!best) return false;
      const s = Math.min(length - 2, along + 38);
      const a = this.pick(s);
      this.men = [a];
      this.stand(a, s, 0);
      if (this.heat) {
        const b = this.pick(s, [a]);
        this.men.push(b);
        this.stand(b, Math.min(length, s + 1.4), 1.5);
      }
      this.men.forEach((g, i) => (g.order = { path: hunt.stretch(s, Math.max(0, along - 34), i ? 1.5 : 0), pace: 2.4, aim: null }));
      // Nobody else at the same time.
      for (const g of hunt.guards) if (!this.men.includes(g) && far(g, her) < 46) hunt.away30(g, her);
      this.grass = best;
      this.tip = 'grass';
      hunt.dull = 0.4;
      this.part('comes');
      return true;
    }
    if (of === 'line') {
      const best = this.shelter();
      if (!best || her.riding || along + 60 > length) return false;
      const s = along + 42;
      for (const aside of [0, -12, 12]) {
        const g = this.pick(s, this.men);
        this.men.push(g);
        this.stand(g, s, aside);
        g.order = { path: hunt.stretch(s, Math.max(0, along - 26), aside), pace: 2.1, aim: null };
      }
      for (const g of hunt.guards) if (!this.men.includes(g) && far(g, her) < 60) hunt.away30(g, her);
      this.grass = best;
      this.tip = 'line';
      hunt.dull = 0.4;
      this.part('comes');
      return true;
    }
    if (of === 'sheep') {
      if (!this.on.life.flock || her.riding || along + 60 > length) return false;
      const { ewe } = this;
      const s = along + 21;
      for (const side of [5, -5, 3.4, -3.4]) {
        const p = hunt.beside(s, side);
        if (Math.abs(p.x - hunt.at(s).x) + Math.abs(p.z - hunt.at(s).z) < 2) continue;
        Object.assign(ewe, { on: true, x: p.x, z: p.z, speed: 0, t: 0, from: { ...p }, yaw: Math.atan2(p.x - her.x, p.z - her.z) + 1.3 });
        this.part('lies');
        return true;
      }
      return false;
    }
    if (of === 'hare') {
      if (her.riding || !this.on.bark()) return false;
      this.tip = 'call';
      this.part('off');
      // Somebody has to be near enough to hear him.
      if (hunt.guards.every((g) => far(g, her) > 50)) this.stand(this.pick(along), Math.min(length - 2, along + 46));
      return true;
    }
    const g = this.pick(length);
    this.men = [g];
    this.stand(g, length - 5);
    const end = hunt.at(length);
    g.order = { path: [], pace: 0, aim: end };
    g.yaw = g.torch = Math.atan2(end.x - g.x, end.z - g.z);
    for (const o of hunt.guards) if (o !== g && hunt.where(o) > length - 70) hunt.away30(o, end);
    this.part('knocks');
    return true;
  }

  private alarm(): void {
    const { hunt, her, say } = this.on;
    const now = this.now!;
    const g = this.men[0];
    if (g.mind !== 'beat') return this.stop();
    // The first of the night, and those in front of her are looking this way for the noise and not for her.
    if (now.of === 'alarm') hunt.dull = 0.35;
    if (now.part === 'found') {
      if (now.t > 0.7 && !this.said) {
        this.said = true;
        say(
          now.of === 'track'
            ? 'Here! Her boots, in the mud!'
            : this.heat
              ? 'She was in the house! Out the back, quick!'
              : 'The door is open! She’s gone!',
          g,
        );
        g.shouted = 0;
      }
      // Round comes the light, over her head and past her.
      const a = Math.atan2(her.x - g.x, her.z - g.z);
      const round = a + 1.7 - 2.5 * clamp((now.t - 0.8) / 2.6);
      g.order!.aim = { x: g.x + Math.sin(round) * 12, z: g.z + Math.cos(round) * 12 };
      this.tip = now.t > 1.2 ? (now.of === 'track' ? 'track' : 'behind') : null;
      if (now.t > 3.4) {
        this.part('after');
        g.order = {
          path: hunt.stretch(hunt.where(g), Math.min(hunt.length, hunt.along + (now.of === 'track' ? 70 : 30)), 0),
          pace: now.of === 'track' ? 4.9 : 2.7,
          aim: null,
        };
      }
      return;
    }
    if (now.t > (now.of === 'track' ? 8 : 5)) this.tip = null;
    // Quicker than somebody lying down, slower than somebody walking.
    if (now.of === 'track') {
      // He keeps his eyes on the ground as long as there are marks to follow, and they do not go into the grass.
      hunt.dull = far(g, her) < 7 ? 1 : 0.3;
    } else if (far(g, her) < 17) g.order!.pace = 1.4;
    if (now.t > 13) this.stop();
  }

  private track(): void {
    this.alarm();
  }

  private line(): void {
    const { hunt, her } = this.on;
    const now = this.now!;
    if (this.men.some((m) => m.mind !== 'beat')) return this.stop();
    const near = Math.min(...this.men.map((m) => far(m, her)));
    const behind = (m: Guard) => hunt.where(m) < hunt.along - 2;
    const past = this.men.every(behind) || (now.part === 'over' && now.t > 13);
    // A wall or a bank in his lane, and he is left standing: he comes round by the road.
    if (now.part === 'over' && now.t > 6)
      for (const m of this.men)
        if (m.order!.pace < 3 && !behind(m))
          m.order = { path: hunt.stretch(hunt.where(m), Math.max(0, hunt.along - 26)), pace: 3.2, aim: null };
    this.tip = past ? 'go' : near < 14 && hunt.hidden ? 'still' : 'line';
    hunt.dull = past ? 0.4 : near < 12 ? 0.8 : 0.4;
    if (now.part === 'comes' && near < 11 && hunt.hidden) this.part('over');
    // Low in the grass with her while they walk over her.
    this.over =
      now.part === 'over' && hunt.hidden && !past && now.t < 6 ? this.men.reduce((a, m) => (far(m, her) < far(a, her) ? m : a)) : null;
    if (past && (near > 20 || now.t > 12)) this.leave();
  }

  private pass(): void {
    const { hunt, her, say } = this.on;
    const now = this.now!;
    const [g, other] = this.men;
    if (this.men.some((m) => m.mind !== 'beat')) {
      // He has caught a glimpse of something. From here on it is between him and her.
      return this.stop();
    }
    const d = far(g, her);
    if (now.part === 'comes') {
      if (hunt.hidden) this.tip = d < 24 ? 'still' : 'grass';
      else this.tip = 'grass';
      hunt.dull = d < 12 ? 1 : 0.4;
      const past = hunt.where(g) < hunt.along;
      if (hunt.hidden && d < 16 && (d < 5 || past)) {
        for (const m of this.men) m.order!.pace = 0;
        this.part('stops');
      } else if (past && d > 14) this.leave();
      return;
    }
    if (now.part === 'stops') {
      // Two steps on, and then he stops. Something. He does not know what.
      this.tip = 'still';
      const m = other ?? g;
      if (now.t > 0.5) {
        const a = Math.atan2(her.x - m.x, her.z - m.z);
        const wander = 0.9 * (1 - clamp((now.t - 0.5) / 0.9)) + 0.07 * Math.sin(now.t * 2.3);
        m.order!.aim = { x: m.x + Math.sin(a + wander) * 8, z: m.z + Math.cos(a + wander) * 8 };
      }
      // A few steps in off the road, for a better look.
      const nearer = now.t > 0.6 && now.t < 3 && far(m, her) > 5;
      Object.assign(m.order!, nearer ? { path: [{ x: her.x, z: her.z }], pace: 1.7 } : { pace: 0 });
      if (now.t > 0.9 && !this.over) {
        this.over = m;
        say(other ? 'Did you hear that?' : 'Is somebody there?', m);
      }
      if (!hunt.hidden && now.t > 0.6) hunt.dull = 1.5;
      if (now.t > 1.4 + HOLD) {
        say(other ? 'A hedgehog. Come on, he’s waiting.' : 'A fox. Only a fox.', other ? g : m);
        for (const k of this.men)
          k.order = { path: hunt.stretch(hunt.where(k), Math.max(0, hunt.along - 34), k === g ? 0 : 1.5), pace: 2.3, aim: null };
        this.over = null;
        this.part('goes');
      }
      return;
    }
    // Off down the road with him, the way she has come.
    hunt.dull = 0.35;
    this.tip = d > 11 ? 'go' : 'still';
    if (d > 25 || now.t > 13) this.leave();
  }

  /** She trots off until she has forgotten why. */
  private graze(dt: number): void {
    const { ewe, now } = this;
    const { hunt, her, life } = this.on;
    if (!ewe.on) return;
    if (ewe.speed > 0) {
      ewe.t += dt;
      const want = ewe.t > 9 ? 0 : ewe.t > 5 ? 1.6 : 6;
      if (ewe.t > 1.1 && ewe.t < 4) ewe.yaw = dampAngle(ewe.yaw, ewe.off, 1.6, dt);
      ewe.speed = damp(ewe.speed, want, 3, dt);
      for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
        const a = ewe.yaw + turn;
        const x = ewe.x + Math.sin(a) * ewe.speed * dt;
        const z = ewe.z + Math.cos(a) * ewe.speed * dt;
        if (!hunt.open(x + Math.sin(a) * 1.2, z + Math.cos(a) * 1.2)) continue;
        Object.assign(ewe, { x, z, yaw: a });
        break;
      }
    }
    life.flock?.set(0, ewe.x, ewe.z, ewe.yaw, ewe.speed, ewe.speed > 0.3 ? 0 : 1);
    if (!now && far(ewe, her) > 60) {
      life.flock?.clear();
      ewe.on = false;
    }
  }
  private sheep(): void {
    const { ewe } = this;
    const now = this.now!;
    const { hunt, her, say, ctx } = this.on;
    if (now.part === 'lies') {
      if (far(ewe, her) < 6.5) {
        // Out over the road in front of her, where she cannot miss it, and then away across the field on the other side.
        const on = hunt.at(hunt.along + 6);
        const ahead = Math.atan2(on.x - her.x, on.z - her.z);
        const side = Math.sign(Math.sin(Math.atan2(ewe.x - her.x, ewe.z - her.z) - ahead)) || 1;
        ewe.yaw = ahead - side * 0.4;
        ewe.off = ahead - side * 1.45;
        ewe.speed = 3.5;
        ctx.events.emit('wildlife:call', { kind: 'sheep', position: new THREE.Vector3(ewe.x, her.y + 0.8, ewe.z) });
        const s = Math.min(hunt.length - 2, hunt.along + 34);
        const g = this.men[0] ?? this.pick(s);
        if (!hunt.guards.some((o) => far(o, her) < 40)) this.stand(g, s);
        this.men = [hunt.guards.reduce((a, o) => (far(o, her) < far(a, her) ? o : a))];
        // He has a good look at where it came from, and that is where she is.
        hunt.dull = 0.35;
        this.men[0].order = { path: [], pace: 0, aim: ewe.from };
        this.tip = 'sheep';
        this.part('up');
      } else if (now.all > 30) this.stop();
      return;
    }
    const g = this.men[0];
    if (now.part === 'up') {
      if (now.t > 0.5 && !this.said) {
        this.said = true;
        say('What was that?', g);
      }
      hunt.dull = now.t < 2.2 ? 0.35 : 0.8;
      if (now.t > 3.6) {
        say('It’s a sheep. Would you look at her go.', g);
        hunt.distract(ewe);
        g.order = null;
        this.tip = 'slip';
        this.part('drawn');
      }
      return;
    }
    // Every light there is goes after her, across the field.
    hunt.bark.x = ewe.x;
    hunt.bark.z = ewe.z;
    for (const m of hunt.guards) if (m.mind === 'dog') m.to = { x: ewe.x + Math.sin(m.n * 1.9) * 5, z: ewe.z + Math.cos(m.n * 1.9) * 5 };
    if (now.t > 6) this.tip = null;
    hunt.dull = 0.6;
    if (now.t > 9) this.stop();
  }

  private hare(): void {
    const now = this.now!;
    const { on } = this;
    if (now.part === 'off' && now.t > 2.4) this.part('barks');
    if (this.tip === 'call' && now.all > 8) this.tip = 'go';
    if (!on.dogOut() && now.all > 1) {
      if (now.part !== 'in') {
        this.part('in');
        this.tip = now.all < 9.4 ? 'called' : null;
      } else if (now.t > 5) this.stop();
    }
  }

  private door(): void {
    const { hunt, her, say } = this.on;
    const now = this.now!;
    const g = this.men[0];
    if (g.mind !== 'beat') return this.stop();
    const d = hunt.length - hunt.along;
    if (now.part === 'knocks') {
      this.tip = d < 48 ? 'door' : null;
      if (now.t > 1 && !this.said) {
        this.said = true;
        say('Ingrid! Are you up?', g);
      }
      g.order!.aim = hunt.at(hunt.length);
      // He gives it up by himself in the end, and sooner if she is lying there waiting.
      if (now.t > (hunt.hidden ? 8 : 11)) {
        say('Asleep. I’ll try the pier.', g);
        g.order = { path: hunt.stretch(hunt.length - 5, Math.max(0, hunt.length - 60), 11), pace: 2.6, aim: null };
        this.part('leaves');
        hunt.dull = 0.6;
      }
      return;
    }
    this.tip = far(g, her) > 15 && now.t > 2 ? 'go' : 'door';
    if (now.t > 14) this.stop();
  }
}
