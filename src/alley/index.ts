/**
 * Handball, the other game: the open hand, a small hard ball and an old alley with no roof, against one of the islanders.
 * She runs to the ball by herself; the player times the blow and says where it goes. The core hands over the player and the
 * camera while `active`. Everything about the ball is in the alley's own frame (see ball.ts): x is to the left.
 */
import { bigWord } from '../pastime/word';
import { CALM, GOAL, SCORED, buzz } from '../pastime/feel';
import { Kind, Still } from '../pastime/kind';
import { hands } from '../pastime/hands';
import { across, nearer } from '../pastime/small';
import { even } from '../game/form';
import { upTo } from '../game/shells';
import * as THREE from 'three';
import type { Input } from '../core/input';
import { Finish, day, reward, type Ending } from '../pastime/finish';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import type { Play } from '../gaa/play';
import { pick, Throng, type Seat } from '../gaa/throng';
import { insideCollider } from '../life/nav';
import type { PersonId } from '../story/people';
import { BACK, BUTT, DEEP, EACH, FRONT, HALF, R, STEP, foresee, low, makePath, place, step, type Path, type V3 } from './ball';
import { Court, SLAB } from './court';
import { Hud } from './hud';
import { REACH, WIND } from './palm';
import { Moment } from '../pastime/after';
import { Rival } from './rival';
import { HERS, TALK, WHO } from './words';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  screen: HTMLElement;
  say(lines: StoryLine[]): void;
}

const KEY = 'skerrylight:alley';
/** Seconds either side of the ball: struck clean, struck well, and struck at all. */
const CLEAN = 0.075;
const FAIR = 0.17;
/** And for the butt, from a good low ball near the wall down to a high one far from it. */
const FINE = [0.065, 0.032];
const EARLY = 0.42;
const LATE = 0.18;
/** From the hand starting to come through until it is there. */
const WHIP = 0.05;
/** Metres a second along the floor, and what every blow adds to that. */
const PACE = 11.6;
const GROW = 0.035;
const MOST = 1.55;

type Who = 'her' | 'him';
type Phase = 'wait' | 'serve' | 'rally' | 'point' | 'over';

interface Kept {
  /** 0..1, how good the other one has had to become. */
  level: number;
  rally: number;
  won: number;
  lost: number;
}

/** One of the two on the floor. */
interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  side: 1 | -1;
  /** Seconds since they last struck it, or negative before. */
  t: number;
  power: number;
  /** Where it is being met. */
  hit: V3;
  /** Before this they have not read the ball yet. */
  blind: number;
}

const body = (): Body => ({ x: 0, z: 0, vx: 0, vz: 0, yaw: 0, side: -1, t: 9, power: 0.5, hit: { x: 0, y: 1, z: 0 }, blind: 0 });
const near = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const v = new THREE.Vector3();
const w = new THREE.Vector3();

export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const site = deps.world.sites.alley;
  if (!site) return null;
  const { position: p, yaw } = site;
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  const at = (x: number, z: number) => ({ x: p.x + x * c + z * s, z: p.z - x * s + z * c });
  const mouth = at(0, BACK - 1.2);
  return {
    id: 'alley',
    label: 'the handball alley',
    chart: 'Ball alley',
    sport: new Alley(ctx, deps, p, yaw),
    position: new THREE.Vector3(mouth.x, p.y, mouth.z),
    radius: 5.5,
    rank: 1,
    start: { ...at(0.4, BACK - 3.4), yaw },
    hour: 0.5,
    lit: 2,
  };
}

class Alley implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[];
  active = false;

  private hud: Hud;
  private finished: Finish;
  private card: Ending | null = null;
  /** Said once for each ball that she let go by. */
  private scolded = false;
  private missed = false;
  private court: Court;
  private rng: () => number;
  private phase: Phase = 'wait';
  private t = 0;
  private ball: V3 = { x: 0, y: 1, z: 0 };
  private speed: V3 = { x: 0, y: 0, z: 0 };
  private flying = false;
  private owed = 0;
  private bounces = 0;
  private path: Path = makePath();
  /** Seconds since `path` was drawn. */
  private since = 0;
  private her = body();
  private him = body();
  private turn: Who = 'her';
  private server: Who = 'her';
  /** Seconds until whoever's turn it is meets the ball, and whether they can. */
  private due = 9;
  /** The same, along `path`. */
  private meetAt = 99;
  private could = true;
  /** How late or early she was, once she has gone for it. */
  private pressed: number | null = null;
  /** Where she was aiming when she went for it, whatever the thumb does after. */
  private meant: [number, number] = [0, 0];
  private rally = 0;
  private own = 0;
  private other = 0;
  private to = 7;
  private winner: Who = 'her';
  private butted = false;
  private rival: Rival | null = null;
  /** What passes between the two of them when it is over. */
  private after: Moment;
  private who: PersonId = 'colm';
  private playing: Play;
  private wasHeld = false;
  private jolt = 0;
  private device: Input['device'] = 'keyboard';
  private slow = 0;
  /** The last point of a close one is watched to the end before anybody is told the score. */
  private closing = false;
  /** How far up the alley from the ball it is watched from. */
  private beyond = 0;
  private throng: Throng | null = null;
  /** How often it had bounced a moment ago, and the last point they made a noise about. */
  private bounced = 0;
  private cheered = 0;
  private kick = 0;
  private kept: Kept;
  private lines = 0;
  private points = 0;
  /** Points lost one after another, while she is finding her hands. */
  private dry = 0;
  private butts = 0;
  private learnt = 0;
  private still = new Still();
  private mercy = new Kind(KEY);
  private faults = { soon: 0, late: 0 };
  private aimX = 0;
  private aimY = 0;
  private planned = 0;
  private shot: V3 = { x: 0, y: 0, z: 0 };
  private spot: V3 = { x: 0, y: 0, z: 0 };
  private eye = new THREE.Vector3();
  private at = new THREE.Vector3();
  private cut = true;
  private sin: number;
  private cos: number;

  constructor(
    private ctx: Ctx,
    private deps: Deps,
    private home: THREE.Vector3,
    private yaw: number,
  ) {
    this.sin = Math.sin(yaw);
    this.cos = Math.cos(yaw);
    this.rng = ctx.rng('alley/play');
    this.court = new Court(home, yaw, ctx.rng('alley'), ctx.quality !== 'low', ctx.uniforms);
    this.colliders = this.court.colliders;
    this.object.add(this.court.object);
    this.hud = new Hud(deps.screen);
    this.finished = new Finish(this.hud.root);
    const { world } = deps;
    this.after = new Moment(deps.state, world, deps.life, () => this.home.y + SLAB);
    this.playing = { sport: 'football', move: 'palm', t: -9, load: -1, power: 0, ball: new THREE.Vector3(), hold: new THREE.Vector3() };
    this.kept = this.read();
  }

  private read(): Kept {
    const none: Kept = { level: 0.22, rally: 0, won: 0, lost: 0 };
    try {
      return { ...none, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept>) };
    } catch {
      return none;
    }
  }
  private write(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.kept));
    } catch {
      /* storage is off: they will have forgotten how good she is */
    }
  }

  private toWorld(p: V3, out: THREE.Vector3): THREE.Vector3 {
    const { home, sin, cos } = this;
    return out.set(home.x + p.x * cos + p.z * sin, home.y + SLAB + p.y, home.z - p.x * sin + p.z * cos);
  }

  prompt(): string | null {
    const { state } = this.deps;
    return state.lit >= 2 && state.storm < 0.45 && !state.player.riding ? 'Play handball' : null;
  }

  use(): void {
    this.begin();
  }

  begin(how?: string): void {
    if (this.active) return;
    this.to = how === 'three' ? 3 : 7;
    this.active = true;
    this.hud.show(true);
    this.court.playing(true);
    const p = this.deps.state.player;
    p.riding = false;
    p.gesture = 'none';
    p.mode = 'walk';
    this.kept = this.read();
    this.afresh();
  }

  private afresh(): void {
    this.after.end();
    this.played = false;
    this.finished.show(null);
    this.card = null;
    this.closing = false;
    this.own = this.other = this.points = this.butts = 0;
    this.server = 'her';
    this.cut = true;
    // The signs come back for somebody who was well beaten.
    this.learnt = this.kept.won + this.kept.lost > 0 && !this.mercy.help ? 9 : 0;
    this.dry = 0;
    this.lost = false;
    this.faults = { soon: 0, late: 0 };
    this.still.reset();
    this.stand();
    this.gather();
    const { life } = this.deps;
    // Bosun by the bench, where he can see it all and be hit by none of it.
    this.toWorld({ x: HALF + 0.75, y: 0, z: BACK - 0.35 }, v);
    v.y = this.deps.world.heightAt(v.x, v.z);
    life.placeDog(v, this.yaw - 0.5);
    life.command({ do: 'sit', at: v.clone(), yaw: this.yaw - 0.5 });
    this.go(this.find() ? 'serve' : 'wait');
    if (this.rival) this.hear('ready', false);
  }

  /** Whoever was passing stops to look. */
  private gather(): void {
    if (!this.throng) {
      const { ctx, yaw, deps: { world } } = this;
      const seats: Seat[] = [];
      const want = ctx.quality === 'low' ? 10 : 18;
      for (let i = 0; i < 90 && seats.length < want; i++) {
        const side = i % 2 ? 1 : -1;
        // Half of them by the walls, and half well back from the mouth of it, where the view never goes while there is play.
        const by = i % 4 < 2;
        const at = this.toWorld(
          by
            ? { x: side * (HALF + 1 + 1.7 * pick(i, 31)), y: 0, z: BACK + 3.4 - 6.4 * pick(i, 32) }
            : { x: side * 4.6 * pick(i, 31), y: 0, z: BACK - 9.6 - 3 * pick(i, 32) },
          new THREE.Vector3(),
        );
        at.y = world.heightAt(at.x, at.z);
        if (Math.abs(at.y - this.home.y) > 1.8 || seats.some((s) => Math.hypot(s.at.x - at.x, s.at.z - at.z) < 0.7)) continue;
        if ([...world.colliders, ...this.colliders].some((c) => insideCollider(c, at.x, at.z, 0.4))) continue;
        seats.push({ at, yaw: by ? yaw - side * (0.75 + 0.5 * pick(i, 33)) : yaw - side * 0.2 * pick(i, 33) });
      }
      if (!seats.length) return;
      this.throng = new Throng(ctx, seats);
      this.object.add(this.throng.object);
    }
    this.throng.fill(1);
    this.throng.object.visible = true;
  }
  /** What they make of it: up on their toes at the end of a close one. */
  private watch(dt: number): void {
    const { throng, phase, own, other, to } = this;
    if (!throng?.object.visible) return;
    if (!this.active) {
      throng.object.visible = false;
      return;
    }
    const close = phase !== 'over' && Math.max(own, other) >= to - 1 && Math.abs(own - other) < 3;
    throng.rouse = close ? 0.35 : 0;
    const hers = this.winner === 'her';
    const { events } = this.ctx;
    const position = this.toWorld({ x: 0, y: 1.5, z: BACK - 1 }, v).clone();
    // It goes up with every shot of a long rally, and one that has bounced has to be got to.
    if (close && phase === 'rally') {
      events.emit('crowd:tense', { position, size: 0.06, level: clamp(0.4 + 0.05 * this.rally) });
      if (this.bounces === 1 && this.bounced !== 1) events.emit('crowd:breath', { position, size: 0.06 });
    }
    this.bounced = this.bounces;
    if (this.cheered !== this.points) {
      if (this.points > this.cheered) events.emit('crowd:roar', { position, size: Math.max(own, other) >= to ? 0.2 : 0.06, mood: hers ? 'joy' : 'woe' });
      this.cheered = this.points;
    }
    const joy = this.closing ? 0 : phase === 'over' && this.points && this.t < 6 ? (hers ? 1 : 0.4) : phase === 'point' && this.t < 1.4 ? (hers ? 0.6 : 0.3) : 0;
    throng.update(dt, joy, 0, undefined, this.toWorld(this.ball, v));
  }

  /** Beaten, they sit down, and somebody else fancies their chances. */
  private another(): void {
    if (this.winner !== 'her' || !this.played || even.on || day.on) return;
    const from = WHO.indexOf(this.who);
    for (let i = 1; i < WHO.length; i++) {
      const id = WHO[(from + i) % WHO.length]!;
      const who = this.deps.life.people?.borrow?.(id);
      if (!who) continue;
      this.after.end();
      this.rival?.back();
      this.rival = new Rival(who);
      this.who = id;
      return;
    }
  }

  /** Somebody to play against. */
  private find(): boolean {
    if (this.rival) return true;
    for (const id of WHO) {
      const who = this.deps.life.people?.borrow?.(id);
      if (!who) continue;
      this.rival = new Rival(who);
      this.who = id;
      return true;
    }
    return false;
  }

  private get name(): string {
    return this.who[0].toUpperCase() + this.who.slice(1);
  }

  private hear(what: 'ready' | 'butt' | 'long' | 'won' | 'lost', often = true): void {
    const lines = TALK[this.who]?.[what];
    if (!this.rival || !lines || (often && this.rng() < 0.4)) return;
    const { at } = this.rival;
    const { who, name } = this;
    this.deps.say(
      lines[this.lines++ % lines.length].map((l) => ({
        ...l,
        who: name,
        shown: () => this.ctx.events.emit('folk:say', { who, text: l.text, position: at }),
      })),
    );
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  /** The two of them where a rally starts. */
  private stand(): void {
    const { her, him, server } = this;
    const [a, b] = server === 'her' ? [her, him] : [him, her];
    Object.assign(a, { x: 0.35, z: 0.75, vx: 0, vz: 0, yaw: 0, t: 9, side: -1 });
    Object.assign(b, { x: -0.95, z: -3.1, vx: 0, vz: 0, yaw: 0, t: 9, side: -1 });
    this.turn = server;
    this.rally = 0;
    this.flying = false;
    this.pressed = null;
    this.butted = false;
    this.court.clearTrail();
    this.court.hint(null);
  }

  /** How good the other one is: as good as she has made them, but the same for everybody on Pattern Day. */
  private get skill(): number {
    return this.to < 7 ? 0.45 : this.kept.level;
  }

  /** How hard the ball is going by now. */
  private get pace(): number {
    const level = this.skill;
    return PACE * lerp(0.92, 1.12, level) * Math.min(MOST, 1 + GROW * this.rally);
  }

  /* ---------------------------------------------------------------- striking it */

  /** The moment is a little longer for somebody who is only finding their hands. */
  private get kind(): number {
    return lerp(1.5, 1, clamp(this.skill * 4)) + 0.42 * this.mercy.help;
  }

  /** Low into the corner takes forward and a side together. */
  private get forButt(): boolean {
    return this.aimY > 0.45 && Math.abs(this.aimX) > 0.3;
  }

  /** How near to the moment it has to be, from there, to find the butt. */
  private fine(from: V3): number {
    return lerp(FINE[0], FINE[1], clamp((from.y - 0.7) / 0.9) * 0.6 + clamp((1 - from.z) / 7) * 0.4);
  }

  /** The way she would send it from `from`, struck as well as can be. */
  private send(from: V3, x: number, y: number, quality: number, out: V3): void {
    const pace = this.pace * lerp(0.82, 1.04, quality);
    if (y > 0.45) {
      const butt = Math.abs(x) > 0.3;
      low(from, butt ? Math.sign(x) * (HALF - 0.5) : 0.9 * x, butt && quality > 0.9 ? 0.09 : 0.42, pace * 1.18, out);
    } else if (y < -0.45) place(from, x * 1.9, -5.1, Math.min(pace * 0.78, 10.6), out, 4.2);
    else place(from, x * 2.45, -3.1, pace, out, lerp(2.9, 2, quality));
  }

  /** Off the hand, from `from`, at `out`. */
  private release(who: Who, from: V3, out: V3, power: number, clean: boolean): void {
    Object.assign(this.ball, { x: from.x, y: from.y, z: from.z });
    Object.assign(this.speed, { x: out.x, y: out.y, z: out.z });
    this.flying = true;
    this.owed = 0;
    this.bounces = -1;
    this.rally++;
    this.turn = who === 'her' ? 'him' : 'her';
    const next = this.turn === 'her' ? this.her : this.him;
    const level = this.skill;
    next.blind = this.turn === 'her' ? 0.12 : lerp(0.44, 0.14, level);
    if (this.turn === 'him') {
      // A clean one is harder to read, and one sent back the way they came from is the hardest.
      const { him } = this;
      if (clean) him.blind += 0.1;
      if (Math.abs(him.vx) > 0.7 && him.vx * (this.meant[0] * 2.3 - him.x) < 0) him.blind += lerp(0.26, 0.14, level);
    }
    this.pressed = null;
    this.scolded = this.missed = false;
    foresee(this.ball, this.speed, -1, this.path);
    this.since = 0;
    this.meet();
    const position = this.toWorld(from, v).clone();
    this.ctx.events.emit('alley:hit', { position, power, clean });
    this.court.strike(from, 0, 0, 1, 5 + 8 * power);
    if (CALM) return;
    this.jolt = who === 'her' ? 0.028 + 0.034 * power : 0.012;
    if (who === 'her') this.kick = 0.4 + 0.6 * power;
  }

  /** Looks along the path for the best place to meet it, for whoever's turn it is. */
  private meet(): void {
    const { path, turn } = this;
    const b = turn === 'her' ? this.her : this.him;
    const quick = turn === 'her' ? 5.6 : lerp(3.5, 5.7, this.skill);
    let best = 1e9;
    this.could = false;
    this.due = 9;
    for (let i = Math.floor(this.since / EACH) + 2; i < path.n; i += 2) {
      const [x, y, z, n] = path.at.subarray(i * 4, i * 4 + 4);
      if (n < 0 || y < 0.16 || y > 1.95 || z > FRONT - 0.75 || z < DEEP + 0.8) continue;
      const left = i * EACH - this.since;
      // Whichever hand suits, unless a wall is in the way.
      const inside = HALF - 0.36;
      let side: 1 | -1 = Math.abs(x - REACH.x - b.x) + 0.12 < Math.abs(x + REACH.x - b.x) ? 1 : -1;
      if (side < 0 && x + REACH.x > inside) side = 1;
      else if (side > 0 && x - REACH.x < -inside) side = -1;
      const tx = clamp(x - side * REACH.x, -inside, inside);
      const tz = z - REACH.z;
      const need = Math.max(0, Math.hypot(tx - b.x, tz - b.z) - 0.22) / quick + 0.1 + Math.max(0, b.blind);
      const short = Math.max(0, need - left);
      const cost = Math.abs(y - 0.92) * 1.15 + (n ? 0 : 0.5) + left * 0.35 + short * 7 + (left < 0.5 ? 0.6 : 0);
      if (cost >= best) continue;
      best = cost;
      this.due = left;
      this.could = short < 0.13;
      b.side = side;
      Object.assign(b.hit, { x, y, z });
    }
    this.meetAt = this.since + this.due;
  }

  /** Where the ball is that is on its way, `ahead` seconds from now. */
  private then(ahead: number, out: V3): boolean {
    const { path } = this;
    const i = Math.round((this.since + ahead) / EACH);
    if (i < 0 || i >= path.n) return false;
    [out.x, out.y, out.z] = path.at.subarray(i * 4, i * 4 + 3);
    return true;
  }

  /** She goes for it. `off` is how far from the right moment that was, positive when late. */
  private swing(off: number): void {
    const { her } = this;
    this.pressed = off;
    this.meant = [this.aimX, this.aimY];
    if (this.due >= WHIP) return;
    // A late one is met wherever it has got to, or as far back as her arm goes.
    const p = { x: 0, y: 0, z: 0 };
    const soon = 0.02;
    if (this.then(soon, p)) {
      const [x, z] = [her.x + her.side * REACH.x, her.z + REACH.z];
      const far = Math.hypot(p.x - x, p.z - z);
      const k = far > 0.8 ? 0.8 / far : 1;
      Object.assign(her.hit, { x: x + (p.x - x) * k, y: p.y, z: z + (p.z - z) * k });
    }
    this.due = soon;
    this.meetAt = this.since + soon;
  }

  private strikeHers(): void {
    const { her, hud } = this;
    const off = Math.abs(this.pressed ?? 1) / this.kind;
    const [x, y] = this.meant;
    const from = her.hit;
    const clean = off <= CLEAN;
    const tried = y > 0.45 && Math.abs(x) > 0.3;
    const butt = tried && off <= this.fine(from);
    const quality = butt ? 1 : clean ? 0.88 : off <= FAIR ? 0.6 : 0.15;
    const late = (this.pressed ?? 0) > 0;
    if (tried && off > FAIR) {
      // It was a hard one to try, and it shows.
      low(from, x * 1.6, -0.3, this.pace, this.shot);
      hud.call(late ? 'Late, and into the ground' : 'Early, and into the ground', 'poor');
    } else if (off > FAIR) {
      // Anywhere, up and soft, for the other one to do as they like with.
      place(from, x * 0.8 + (this.rng() - 0.5) * 1.2, -2.4, this.pace * 0.8, this.shot, 3.8);
      hud.call(late ? 'Late' : 'Early', 'poor');
    } else {
      this.send(from, x, y, quality, this.shot);
      hud.call(
        clean ? (butt ? 'The butt!' : tried ? 'Just above the butt' : 'Clean') : late ? 'A bit late' : 'A bit early',
        clean ? 'good' : 'fair',
      );
    }
    her.t = 0;
    her.power = lerp(0.35, 1, quality);
    this.learnt++;
    buzz(this.device, clean ? 34 : 18, 0.3 + 0.6 * quality);
    this.release('her', from, this.shot, her.power, clean);
  }

  /** What the other one makes of it. */
  private strikeHis(): void {
    const { him, her, rng } = this;
    const level = this.skill;
    const from = him.hit;
    const hurried = this.rush;
    const hard = clamp((this.rally - 5) / 16);
    const fault = lerp(0.07, 0.02, level) + 0.16 * hurried + 0.2 * hard + (from.y < 0.35 ? 0.12 : 0);
    const roll = rng();
    him.t = 0;
    him.power = 0.75;
    let clean = false;
    if (this.server !== 'him' || this.rally) {
      if (roll < fault + 0.15 * this.mercy.help) low(from, (rng() - 0.5) * 4, -0.25, this.pace, this.shot);
      else if (roll > 1 - lerp(0.01, 0.13, level) * (1 - hurried) * (this.rally > 2 ? 1 : 0)) {
        this.send(from, her.x > 0 ? -1 : 1, 1, 1, this.shot);
        clean = true;
      } else {
        // Away from her, the better they are.
        const wise = rng() < lerp(0.25, 0.85, level);
        const x = wise ? (her.x > 0 ? -1 : 1) * lerp(0.45, 1, rng() * level + 0.2) : (rng() - 0.5) * 1.2;
        const deep = rng();
        const y = wise && her.z < -2.6 && deep < 0.5 * level ? 1 : wise && her.z > -0.6 && deep < 0.5 ? -1 : 0;
        this.send(from, y > 0 ? x * 0.25 : x, y, lerp(0.35, 0.85, level) * (1 - 0.6 * hurried), this.shot);
      }
    } else place(from, lerp(-1.9, 1.9, rng()), -2.7, PACE * lerp(0.9, 1.08, level), this.shot);
    this.release('him', from, this.shot, him.power, clean);
  }
  /** 0..1 how much of a scramble it was to get there. */
  private get rush(): number {
    const { him } = this;
    return clamp((Math.hypot(him.x + him.side * REACH.x - him.hit.x, him.z + REACH.z - him.hit.z) - 0.2) / 0.5);
  }

  /* ---------------------------------------------------------------- the rally */

  private fly(dt: number): void {
    const { ball, speed, court, ctx } = this;
    this.since += dt;
    this.owed += dt;
    while (this.owed >= STEP && this.flying) {
      this.owed -= STEP;
      const was = Math.hypot(speed.x, speed.y, speed.z);
      const [y, down, vx] = [ball.y, -speed.y, speed.x];
      const hit = step(ball, speed);
      if (!hit) {
        if (ball.z < DEEP) this.lose(this.bounces > 0 || this.phase !== 'rally' ? this.turn : this.rest(this.turn), 'past');
        continue;
      }
      const position = this.toWorld(ball, v);
      if (hit === 'over') {
        this.lose(this.rest(this.turn), 'out');
        break;
      }
      if (hit === 'front') {
        court.strike(ball, 0, 0, -1, was);
        ctx.events.emit('alley:wall', { position: position.clone(), speed: was });
        this.kick = Math.max(this.kick, 0.25);
        if (this.bounces < 0) this.bounces = 0;
        if (y < BUTT && this.phase === 'rally') {
          this.butted = true;
          this.lose(this.turn, 'butt');
        }
      } else if (hit === 'side') {
        court.strike(ball, -Math.sign(vx), 0, 0, Math.abs(vx) * 1.4);
        ctx.events.emit('alley:wall', { position: position.clone(), speed: Math.abs(vx) });
      } else {
        if (down > 0.8) {
          court.strike(ball, 0, 1, 0, down);
          ctx.events.emit('alley:floor', { position: position.clone(), speed: down });
        }
        if (this.phase !== 'rally') continue;
        if (this.bounces < 0) this.lose(this.rest(this.turn), 'ground');
        else if (++this.bounces === 1) {
          if (ball.z < BACK - 0.1) this.lose(this.rest(this.turn), 'long');
        } else this.lose(this.turn, 'twice');
      }
    }
  }
  private rest(who: Who): Who {
    return who === 'her' ? 'him' : 'her';
  }

  /** The rally is over, and this is who lost it. */
  private lose(who: Who, how: 'past' | 'out' | 'ground' | 'long' | 'twice' | 'butt'): void {
    if (this.phase !== 'rally') return;
    const { hud, kept, to } = this;
    this.winner = this.rest(who);
    const hers = this.winner === 'her';
    if (hers) this.own++;
    else this.other++;
    this.points++;
    this.dry = hers ? 0 : this.dry + 1;
    this.lost ||= this.dry > 1;
    this.server = this.winner;
    const long = this.rally;
    const record = long > kept.rally;
    if (record) kept.rally = long;
    this.court.hint(null);
    this.court.aim(null);
    const { name } = this;
    const why = {
      past: `It got past ${hers ? name : 'you'}`,
      out: `${hers ? name : 'You'} put it over the wall`,
      ground: `${hers ? name : 'You'} hit the ground before the wall`,
      long: `${hers ? name : 'You'} sent it too long`,
      twice: `Two bounces before ${hers ? name : 'you'} got there`,
      butt: 'Low into the wall, and it rolled out dead',
    }[how];
    const done = this.own >= to || this.other >= to;
    if (!done) {
      hud.shout(
        `${how === 'butt' ? (hers ? 'The butt!' : `${name} finds the butt`) : hers ? 'Your point' : `${name}'s point`}\n${why}`,
        1.9,
      );
      if (how === 'butt') this.hear('butt', false);
      else if (long > 11) this.hear('long');
    }
    if (how === 'butt' && !CALM) this.slow = 1.1;
    // Matched to her as the game goes, and not only from one to the next.
    if (to === 7) kept.level = clamp(kept.level + (hers ? 0.022 : -0.026), 0, 1);
    if (hers) buzz(this.device, how === 'butt' || done ? GOAL : SCORED);
    if (hers && how === 'butt') this.butts++;
    this.rng();
    this.ctx.events.emit('gaa:whistle', { position: this.toWorld(this.ball, v).clone() });
    if (!done) this.ctx.events.emit('sport:mark', { position: this.toWorld(this.ball, v).clone(), good: hers });
    this.go('point');
    if (!done) return;
    if (Math.abs(this.own - this.other) < 3) {
      this.closing = this.cut = true;
      // From beyond the ball, whichever way it is going, so that the two of them are seen watching it.
      const past = this.ball.z < Math.max(this.her.z, this.him.z);
      this.beyond = past || FRONT - this.ball.z < 3.6 ? -3.6 : 3.6;
      this.slow = 1.3;
    } else this.finish(hers);
  }

  /** There was a game, and not only somebody standing there. */
  private played = false;
  /** On the floor of it, up from the wall, with room for the view on one side of them. */
  private shake(rival: Rival): void {
    const side = this.her.x > 0 ? 1 : -1;
    const at = this.toWorld({ x: 1.1 * side, y: 0, z: clamp(this.her.z, -2.5, 0.5) }, new THREE.Vector3());
    this.after.begin(rival, this.winner === 'him' ? 'shoulder' : this.who === 'colm' ? 'spit' : 'shake', at, this.yaw + Math.PI, side);
    this.cut = true;
    // Forgotten about, over by the wall.
    this.flying = false;
    Object.assign(this.ball, { x: -2.4 * side, y: R, z: 2.2 });
  }

  private finish(won: boolean): void {
    this.played = true;
    const { own, other, to, kept, hud, name } = this;
    if (won) kept.won++;
    else kept.lost++;
    if (to === 7) kept.level = clamp(kept.level + (won ? 0.05 : -0.05), 0, 1);
    this.write();
    const eased = this.mercy.help > 0;
    if (to === 7) this.mercy.went(won ? 'well' : own < 3 ? 'badly' : 'so-so');
    const margin = Math.abs(own - other);
    const score = upTo('alley', Math.round(won ? 64 + (27 * margin) / to + Math.min(9, 3 * this.butts) : (62 * own) / to), kept.won > 1 && !eased);
    hud.shout(`${won ? `You win ${own}\u2013${other}` : `${name} wins ${other}\u2013${own}`}`, 1.3);
    this.card = {
      title: 'Handball',
      result: `${won ? 'You win' : `${name} wins`}, ${Math.max(own, other)}\u2013${Math.min(own, other)}`,
      best: `Longest rally ${kept.rally} hits. ${kept.won} won, ${kept.lost} lost so far`,
      ...reward('alley', score, `All three shells. ${name} will be better the next time.`),
    };
    const { soon, late } = this.faults;
    if (won && this.card.shells === 2 && kept.won > 1 && !eased)
      this.card.hint = 'Next shell: win by six, or finish a point with the butt, low into the corner.';
    if (!won && soon + late > 2)
      this.card.hint =
        soon > late ? 'Wait for the ring. Press when it has closed right down on the ball.' : 'Press a little sooner, just as the ring closes on the ball.';
    else if (!won) this.card.hint = `Aim away from ${name}: send it to the side they have just left.`;
    this.ctx.events.emit('sport:result', { id: 'alley', score, note: `${won ? 'Won' : 'Lost'} ${own}\u2013${other}` });
    if (won) this.ctx.events.emit('gaa:score', { position: this.toWorld({ x: 0, y: 1, z: 0 }, v).clone(), kind: 'goal' });
    if (this.rival) this.hear(won ? 'lost' : 'won', false);
    else this.deps.say((won ? HERS.won : HERS.lost)[0]);
    this.go('over');
  }

  play(dt: number, input: Input): void {
    const { hud, her, him, court } = this;
    const { state } = this.deps;
    const real = dt;
    this.device = input.device;
    hud.update(real);
    this.kick *= Math.exp(-9 * real);
    if (this.slow > 0) {
      this.slow -= real;
      dt *= 0.3;
    }
    if (this.jolt > 0) {
      this.jolt -= real;
      dt *= 0.08;
    }
    state.slow = dt < real ? dt / real : undefined;
    this.t += dt;
    if (this.finished.open) {
      const choice = this.finished.ask(input);
      if (choice === 'leave') return this.stop();
      if (choice === 'again') {
        this.another();
        this.afresh();
        this.wasHeld = true;
      }
    } else if (hud.ask() === 'leave') return this.stop();

    if (this.phase === 'serve' && this.server === 'her' && this.due > 8) this.still.update(real, input);
    else this.still.reset();
    if (this.still.gone) {
      this.card = { title: 'Handball', result: 'Whenever you are ready', hint: 'Press to serve. Then press each time the ring closes on the ball.' };
      this.t = 9;
      this.phase = 'over';
      this.played = false;
    }
    const held = input.useHeld;
    // Any of them will do: there is only the one thing to press.
    const taps = [input.take('use'), input.take('jump'), input.take('confirm')];
    const press = (held && !this.wasHeld) || taps.includes(true);
    this.wasHeld = held;
    const ease = 1 - Math.exp(-22 * real);
    this.aimX += (clamp(-input.move.x * 1.15, -1, 1) - this.aimX) * ease;
    this.aimY += (clamp(input.move.y * 1.15, -1, 1) - this.aimY) * ease;

    her.t += dt;
    him.t += dt;
    switch (this.phase) {
      case 'wait':
        if (this.find()) {
          this.hear('ready', false);
          this.go('serve');
        } else if (this.t > 5) {
          this.deps.say([{ text: 'Nobody about to play against. Another time.', hold: 3 }]);
          return this.stop();
        }
        break;
      case 'serve':
        this.serve(dt, press);
        break;
      case 'rally':
        // By the ball's own clock, so that hand and ball are never out of step.
        this.due = this.meetAt - this.since;
        her.blind -= dt;
        him.blind -= dt;
        if (this.turn === 'her') this.hers(press);
        else if (this.due <= 0 && this.could) {
          if (Math.hypot(him.x + him.side * REACH.x - him.hit.x, him.z + REACH.z - him.hit.z) < lerp(0.38, 0.55, this.skill))
            this.strikeHis();
          else this.could = false;
        }
        break;
      case 'point':
        if (this.closing) {
          if (this.t > 0.7 || (press && this.t > 0.2)) {
            this.closing = false;
            this.slow = 0;
            this.finish(this.winner === 'her');
          }
        } else if (this.t > (this.butted ? 1.5 : 1.9) || (press && this.t > 0.7)) {
          this.stand();
          this.cut = true;
          this.go('serve');
        }
        break;
      case 'over':
        if (this.card && this.played && this.rival && !this.after.on && this.t > 1.3) this.shake(this.rival);
        if (this.card && (this.t > 2.4 && this.after.told || (press && this.t > 0.35))) {
          this.finished.show(this.card);
          this.card = null;
        }
        break;
    }
    if (this.flying) this.fly(dt);
    this.move(her, 'her', dt);
    this.move(him, 'him', dt);
    this.part();
    this.point();
    this.body(real);
    court.update(dt, this.ball, this.flying ? Math.hypot(this.speed.x, this.speed.y, this.speed.z) : 0, this.ctx.camera.position, Math.max(0.0068, across(13, this.ctx.camera.fov) / 2));
    hud.score(this.own, this.other, this.name, this.to, this.server);
    hud.rally(this.phase === 'rally' || this.phase === 'point' ? this.rally : 0, this.kept.rally);
    this.tips(input.device);
  }

  /** Dropped, and struck as it comes up. */
  private serve(dt: number, press: boolean): void {
    const { server, ball, court } = this;
    const b = server === 'her' ? this.her : this.him;
    const hand = { x: b.x - 0.36, y: 1.02, z: b.z + 0.42 };
    const meet = { x: b.x - REACH.x + 0.08, y: 0.86, z: b.z + REACH.z };
    if (this.due > 8) {
      Object.assign(ball, hand);
      // A bounce or two on the spot, while they think about it.
      const k = (this.t * 1.5) % 1;
      if (this.t > 0.3) ball.y = lerp(R, 1.02, 1 - 4 * k * (1 - k));
      if (this.t > 0.3 && Math.abs(k - 0.5) < 0.5 * 1.5 * dt) {
        this.ctx.events.emit('alley:floor', { position: this.toWorld(ball, v).clone(), speed: 3.5 });
        court.strike(ball, 0, 1, 0, 3);
      }
      b.t = -9;
      const now = server === 'her' ? press && this.t > 0.25 : this.t > 1.5;
      if (now) {
        this.due = 0.62;
        this.meant = [this.aimX, 0];
      }
      return;
    }
    this.due -= dt;
    // There is still time to think again on the way.
    if (Math.abs(this.aimX) > Math.abs(this.meant[0]) || this.aimX * this.meant[0] < -0.2) this.meant[0] = this.aimX;
    b.t = -Math.max(0, this.due);
    b.hit = meet;
    const k = clamp(1 - this.due / 0.62);
    ball.x = lerp(hand.x, meet.x, k);
    ball.z = lerp(hand.z, meet.z, k);
    ball.y = k < 0.52 ? lerp(1.02, R, (k / 0.52) ** 2) : lerp(R, meet.y, 1 - (1 - (k - 0.52) / 0.48) ** 2);
    if (this.due > 0) return;
    this.go('rally');
    if (server === 'him') return this.strikeHis();
    this.pressed = 0;
    const [x] = this.meant;
    place(meet, x * 2.2, -2.8, PACE * lerp(0.95, 1.1, this.skill), this.shot);
    this.her.t = 0;
    this.her.power = 0.8;
    this.release('her', meet, this.shot, 0.8, true);
  }

  /** Her turn: the ring, the press, and the blow. */
  private hers(press: boolean): void {
    const { her, court, due } = this;
    const reach = Math.hypot(her.x + her.side * REACH.x - her.hit.x, her.z + REACH.z - her.hit.z);
    // Too far off to try again.
    if (due < -5) return;
    if (this.pressed === null) {
      // The first few she plays by herself, on the moment, for the look of it.
      const shown = this.easy && due <= 0;
      if (shown && this.learnt >= 3) this.dry = 0;
      if (shown || (press && due < EARLY && due > -LATE * this.kind)) {
        if (!shown && this.lit) hands.pressed(-due);
        this.swing(shown ? 0 : -due);
      }
      else if (press && due < 8 && this.could && !this.scolded) {
        this.faults.soon++;
        this.hud.call('Too soon. Wait for the ring', 'poor');
      }
      her.t = Math.max(-due, -9);
      // Drawn back, and waiting for the word.
      if (her.t > -0.12) her.t = -0.12;
      if (due < -LATE * this.kind) {
        court.hint(null);
        her.t = 9;
        if (this.could && !this.scolded) {
          this.faults.late++;
          this.hud.call('Press as the ring closes', 'poor');
        }
        // Too late for this one, but it says how much sooner she needs telling.
        if (press && !this.missed && this.lit) {
          this.missed = true;
          hands.pressed(-due);
        }
        this.scolded = true;
        return;
      }
    } else {
      her.t = -Math.max(0, this.due);
      if (this.due <= 0) {
        court.hint(null);
        court.aim(null);
        if (reach < 0.95) this.strikeHers();
        else {
          this.hud.call('Out of reach', 'poor');
          this.meetAt = this.due = -9;
          her.t = 0;
        }
        return;
      }
    }
    if (this.due > 8 || !this.could) return court.hint(null);
    court.hint(
      her.hit,
      this.pressed === null ? due : 0,
      this.pressed !== null ? (Math.abs(this.pressed) <= CLEAN * this.kind ? 1 : 0) : Math.abs(due) <= CLEAN * this.kind ? 1 : 0,
    );
  }

  /** Shows on the wall where she is aiming. */
  private point(): void {
    const { court, her } = this;
    const mine =
      this.phase === 'serve'
        ? this.server === 'her'
        : this.phase === 'rally' && this.turn === 'her' && this.could && this.due < 1.1 && this.due > -LATE;
    if (!mine) {
      court.aim(null);
      return;
    }
    if (++this.planned % 3) return;
    const from = this.phase === 'serve' ? { x: her.x - REACH.x + 0.08, y: 0.86, z: her.z + REACH.z } : her.hit;
    if (this.phase === 'serve') place(from, this.aimX * 2.2, -2.8, PACE, w1);
    else this.send(from, this.aimX, this.aimY, 1, w1);
    foresee(from, w1, -1, GUESS);
    for (let i = 1; i < GUESS.n; i++)
      if (GUESS.at[i * 4 + 3] >= 0) {
        [this.spot.x, this.spot.y] = GUESS.at.subarray(i * 4 - 4, i * 4 - 2);
        break;
      }
    court.aim(this.spot, this.phase === 'rally' && this.forButt);
  }

  /** Runs one of them to where they ought to be. */
  private move(b: Body, who: Who, dt: number): void {
    const level = this.skill;
    const quick = who === 'her' ? 5.6 : lerp(3.5, 5.7, level);
    const mine = this.phase === 'rally' && this.turn === who && this.due < 8;
    let [tx, tz] = [b.x, b.z];
    let pace = quick;
    if (mine && b.blind <= 0 && (this.could || who === 'her' || this.due > 0)) {
      tx = b.hit.x - b.side * REACH.x;
      tz = b.hit.z - REACH.z;
    } else if (this.phase === 'rally' && this.turn !== who) {
      // Back to the middle, and off the line of the ball.
      tx = 0;
      tz = -2.1;
      pace = quick * (who === 'her' ? 0.72 : lerp(0.5, 0.72, level));
      const { path } = this;
      for (let i = Math.floor(this.since / EACH); i < path.n; i += 4) {
        const [x, , z, n] = path.at.subarray(i * 4, i * 4 + 4);
        if (n < 0 || Math.abs(z - tz) > 0.3) continue;
        if (Math.abs(x - tx) < 0.9) tx = x + (x > 0 ? -0.95 : 0.95);
        break;
      }
      // Give the other one room to strike it.
      const o = who === 'her' ? this.him : this.her;
      const gap = o.hit.x - o.side * REACH.x - tx;
      if (this.due < 8 && Math.abs(gap) < 1.1 && Math.abs(o.hit.z - REACH.z - tz) < 1.1) tx -= Math.sign(gap || 1) * (1.1 - Math.abs(gap));
    }
    tx = clamp(tx, 0.36 - HALF, HALF - 0.36);
    tz = clamp(tz, DEEP, FRONT - 0.6);
    const [dx, dz] = [tx - b.x, tz - b.z];
    const far = Math.hypot(dx, dz);
    // Slows into the place, but not while the ball is nearly there.
    const want = Math.min(pace, far * 7);
    const settled = b.t > 0 && b.t < 0.16 ? 0.35 : 1;
    const grip = 1 - Math.exp(-11 * dt);
    b.vx += ((far > 0.01 ? (dx / far) * want * settled : 0) - b.vx) * grip;
    b.vz += ((far > 0.01 ? (dz / far) * want * settled : 0) - b.vz) * grip;
    b.x = clamp(b.x + b.vx * dt, 0.36 - HALF, HALF - 0.36);
    b.z += b.vz * dt;
    // Faces the way they run, and square to the wall to strike.
    const go = Math.hypot(b.vx, b.vz);
    const run = smooth(clamp((go - 2) / 1.6)) * (b.t > -0.34 && b.t < 0.3 ? 0 : 1);
    const face = lerp(0, near(Math.atan2(b.vx, b.vz)), run);
    b.yaw += near(face - b.yaw) * (1 - Math.exp(-(b.t > -0.4 && b.t < 0.2 ? 20 : 11) * dt));
  }

  /** Neither walks through the other. */
  private part(): void {
    const { her, him } = this;
    const [dx, dz] = [him.x - her.x, him.z - her.z];
    const d = Math.hypot(dx, dz) || 0.01;
    if (d > 0.72) return;
    const push = (0.72 - d) / 2 / d;
    // Whoever is playing the ball holds their ground.
    const k = this.phase !== 'rally' ? 1 : this.turn === 'her' ? 0.15 : 1.85;
    her.x = clamp(her.x - dx * push * k, 0.36 - HALF, HALF - 0.36);
    her.z -= dz * push * k;
    him.x = clamp(him.x + dx * push * (2 - k), 0.36 - HALF, HALF - 0.36);
    him.z += dz * push * (2 - k);
  }

  /** Puts the two bodies where this says they are. */
  private body(dt: number): void {
    if (this.after.on) {
      const { slow = 1 } = this.deps.state;
      this.after.update(dt * slow);
      this.rival?.update(dt * slow);
      return;
    }
    const { her, him, playing, rival, yaw, sin, cos } = this;
    const { state, world } = this.deps;
    const p = state.player;
    const ground = (b: Body, out: THREE.Vector3) => {
      this.toWorld({ x: b.x, y: 0, z: b.z }, out);
      if (b.z < BACK) out.y = Math.max(world.heightAt(out.x, out.z), lerp(out.y, out.y - SLAB, clamp((BACK - b.z) * 4)));
    };
    const slow = state.slow ?? 1;
    ground(her, p.position);
    p.grounded = true;
    p.yaw = yaw + her.yaw;
    p.velocity
      .set(her.vx * cos + her.vz * sin, 0, -her.vx * sin + her.vz * cos)
      .multiplyScalar(this.phase === 'rally' || this.phase === 'point' ? 1 : 0);
    const over = this.phase === 'over' || (this.phase === 'point' && this.t > 0.35);
    if (over && this.winner) {
      playing.move = this.winner === 'her' ? 'cheer' : 'rue';
      playing.t = this.t - (this.phase === 'over' ? 0 : 0.35);
    } else {
      playing.move = 'palm';
      playing.t = her.t > 0.6 || her.t < -WIND - 0.1 ? -9 : her.t;
      playing.load = her.side;
      playing.power = her.power;
      this.toWorld(her.hit, playing.ball);
    }
    p.play = playing;
    if (!rival) return;
    ground(him, rival.at);
    rival.yaw = yaw + him.yaw;
    rival.velocity.set(him.vx * cos + him.vz * sin, 0, -him.vx * sin + him.vz * cos);
    rival.t = him.t;
    // The arm only starts back once there is something to strike.
    if (this.phase === 'rally' && this.turn === 'him') rival.t = this.could ? -Math.max(0, this.due) : him.t;
    if (rival.t > 0.6) rival.t = -9;
    rival.side = him.side;
    rival.power = him.power;
    this.toWorld(him.hit, rival.ball);
    this.toWorld(this.ball, rival.eyes);
    rival.live = this.phase === 'rally' || (this.phase === 'serve' && this.t > 0.5);
    // Between rallies it is her they look at.
    if (!rival.live) rival.eyes.copy(p.position).y += 1.5;
    rival.mood = !over ? 'play' : this.winner === 'him' ? 'glad' : 'sorry';
    if (this.phase === 'over' && this.t > 2.6) rival.mood = 'play';
    rival.update(dt * slow);
  }

  /** The first three hits ever, and one more after three points lost in a row, but not where others are being given the same game. */
  private get easy(): boolean {
    if (this.to !== 7 || even.on) return false;
    const { help } = this.mercy;
    const lost = this.kept.won ? 3 : 2;
    return this.learnt < 3 + 2 * help || this.dry >= Math.max(1, lost - help);
  }

  /** The word comes up as well as the ring until she has won twice, and again for the rest of any game that is going against her. */
  private get lit(): boolean {
    return this.learnt < 9 || (!even.on && (this.kept.won < 2 || this.lost));
  }
  private lost = false;

  private signal(device: Input['device']): void {
    const { phase, due, learnt } = this;
    const coming = phase === 'rally' && this.turn === 'her' && this.could && this.pressed === null && due < 8 && due > -LATE;
    this.hud.cue.show(
      phase === 'serve' && this.server === 'her' && this.due > 8 && (learnt < 6 || this.t > 6)
        ? 'press'
        : coming && this.lit
          ? due < 0.11 + hands.lead
            ? 'now'
            : 'wait'
          : '',
      device,
      'Serve',
    );
  }

  private tips(device: Input['device']): void {
    const { hud, phase, learnt } = this;
    hud.bar(device);
    this.signal(device);
    const serving = phase === 'serve' && this.server === 'her';
    bigWord(hud.root, this.phase === 'over' ? 'Go on' : serving ? 'Serve' : 'Hit');
    if (this.still.wondering) return hud.tip(`${device === 'touch' ? 'Tap <b>Serve</b>' : `Press ${device === 'gamepad' ? '<kbd>X</kbd>' : '<kbd>E</kbd>'}`} to start. She does the running`);
    const touch = device === 'touch';
    const hit = touch ? (serving ? '<b>Serve</b>' : '<b>Hit</b>') : device === 'gamepad' ? '<kbd>X</kbd>' : '<kbd>E</kbd> or <kbd>Space</kbd>';
    const steer = touch || device === 'gamepad' ? 'the stick' : '<kbd>A</kbd><kbd>D</kbd>';
    if (phase === 'serve' && this.server === 'her') {
      const n = this.points;
      if (learnt < 1 || n === 0)
        hud.tip(`Press ${hit}${touch ? '' : ' to serve'}. ${touch || device === 'gamepad' ? 'The stick picks' : `${steer} pick`} the side`);
      else if (n < 3) hud.tip('One bounce is allowed. Two, and the point is gone');
      else
        hud.tip(
          touch || device === 'gamepad'
            ? 'Stick up and to a side, hit clean, is the butt: it cannot be returned'
            : '<kbd>W</kbd> with <kbd>A</kbd> or <kbd>D</kbd>, hit clean, is the butt: it cannot be returned',
        );
    } else if (phase === 'serve') hud.tip(this.points < 4 ? `${this.name} to serve. She runs by herself: you time the hit` : '');
    else if (phase === 'rally' && this.turn === 'her' && learnt < 6)
      hud.tip(
        learnt < 3
          ? `Press ${hit} when the ring closes on the ball`
          : `Aim away from ${this.name} with ${steer}. ${touch || device === 'gamepad' ? 'Down' : '<kbd>S</kbd>'} sends it high and deep`,
      );
    // His turn: nothing to press, and the word about the serve is out of date.
    else hud.tip('');
  }

  /* ---------------------------------------------------------------- the view */

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { eye, at, ball, her, phase, kick } = this;
    const tall = innerHeight > innerWidth;
    let fov = tall ? 56 : 47;
    let quick = 5;
    const follow = her.x * 0.34 + ball.x * 0.1;
    // Above and behind, so that the depth of the floor can be read.
    if (tall) {
      // Upright there is little room at the sides, so it stays in behind them, low, with the front wall over their heads.
      const last = lerp(her.z, Math.min(her.z, this.him.z), 0.8);
      const x = clamp(her.x * 0.65 + ball.x * 0.25, -HALF + 0.6, HALF - 0.6);
      const z = clamp(last, -5, 1) - 5.8;
      this.toWorld({ x, y: 2.8, z }, v);
      this.toWorld({ x: x * 0.9, y: 0.3, z: z + 10 }, w);
    } else {
      // No further off than will keep the two of them, and the wall they play to, in the picture.
      const last = Math.min(her.z, this.him.z);
      const off = clamp(last, -5, 0.5);
      this.toWorld({ x: follow * 1.15, y: 3.7, z: off - 6.4 }, v);
      this.toWorld({ x: follow * 0.8, y: 0.75, z: off + 4.6 }, w);
    }
    if (phase === 'point' && this.closing && !this.butted) {
      this.toWorld({ x: clamp(ball.x * 0.4, -2, 2), y: 1, z: clamp(ball.z + this.beyond, BACK - 8, FRONT - 0.6) }, v);
      this.toWorld({ x: ball.x * 0.7, y: Math.max(0.75, ball.y * 0.8), z: Math.max(ball.z, BACK - 6.4) }, w);
      quick = 8;
      fov = tall ? 62 : 44;
    } else if (phase === 'point' && this.butted) {
      // Down on the floor beside it as it dies.
      this.toWorld({ x: ball.x * 0.35, y: 0.75, z: 0.9 }, v);
      this.toWorld({ x: ball.x, y: 0.25, z: Math.max(ball.z, FRONT - 1.6) }, w);
      quick = 7;
      fov = tall ? 62 : 44;
    } else if (phase === 'over') {
      // Round to the front of them, and no further: from the side there is no room to have both in the picture.
      const a = 0.3 + 0.1 * Math.min(this.t, 3);
      this.toWorld(
        // Between the walls: from outside them there is only concrete to see.
        { x: clamp(her.x + Math.sin(a) * (tall ? 4 : 3.4), 0.6 - HALF, HALF - 0.6), y: 1.9, z: Math.min(her.z + Math.cos(a) * (tall ? 5.2 : 3.6), FRONT - 0.5) },
        v,
      );
      this.toWorld({ x: her.x * 0.7 + this.him.x * 0.3, y: 1.15, z: her.z * 0.7 + this.him.z * 0.3 }, w);
      quick = 3;
    }
    if (this.after.on) {
      fov = this.after.camera(tall, v, w);
      quick = 9;
    }
    if (this.cut) {
      eye.copy(v);
      at.copy(w);
      this.cut = false;
    }
    eye.lerp(v, 1 - Math.exp(-quick * dt));
    at.lerp(w, 1 - Math.exp(-(quick + 1.5) * dt));
    eye.y = Math.max(eye.y, this.deps.world.heightAt(eye.x, eye.z) + 0.6);
    position.copy(eye);
    target.copy(at);
    if (!CALM) position.y -= 0.05 * kick;
    return nearer(fov, 0.1) * (1 - (CALM ? 0 : 0.03) * kick);
  }

  update(dt: number): void {
    this.watch(dt);
    const { player } = this.deps.state;
    this.object.visible = this.active || Math.hypot(player.position.x - this.home.x, player.position.z - this.home.z) < 620;
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.finished.show(null);
    this.after.end();
    this.hud.cue.show('', 'touch');
    const { state, life, world } = this.deps;
    state.slow = undefined;
    this.closing = false;
    this.slow = this.jolt = 0;
    const p = state.player;
    p.play = null;
    p.velocity.set(0, 0, 0);
    this.toWorld({ x: 0, y: 0, z: BACK - 1.6 }, p.position);
    p.position.y = world.heightAt(p.position.x, p.position.z);
    p.yaw = this.yaw + Math.PI;
    this.rival?.back();
    this.rival = null;
    this.flying = false;
    this.due = 9;
    this.write();
    life.command({ do: 'follow' });
    this.court.playing(false);
    this.hud.show(false);
  }

  dispose(): void {
    this.throng?.dispose();
    this.finished.dispose();
    this.hud.dispose();
    this.court.dispose();
  }
}
const w1: V3 = { x: 0, y: 0, z: 0 };
const GUESS = makePath();
