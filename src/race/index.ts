/** The strand race: four ponies up and down the sand, round two flags. The core hands over the player and the camera while `active`. */
import * as THREE from 'three';
import { upTo, worth } from '../game/shells';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, lerp, smooth } from '../core/math';
import type { Player } from '../core/player';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import { Chase, gapText } from './chase';
import { findCourse, type Course, type Mark } from './course';
import { clock, Hud } from './hud';
import { dress, GATE } from './look';
import { pick, Throng, type Seat } from '../gaa/throng';
import { insideCollider } from '../life/nav';
import { Form } from '../game/form';
import { Kind, Still } from '../pastime/kind';
import { CALM, GOAL, SCORED, buzz } from '../pastime/feel';
import { nearer } from '../pastime/small';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  screen: HTMLElement;
  player: Player;
  say(lines: StoryLine[]): void;
  words?: { ready: StoryLine[]; won: StoryLine[]; lost: StoryLine[] };
}

const KEY = 'skerrylight:race:';
const RIVALS = 3;
/** Where each lines up, across from the racing line. Hers is the last. */
const STALLS = [-5.6, -3, 2.4, -0.3];
/** Seconds of flat gallop in a fresh pony, and how long a canter takes to give them back. */
const WIND = 9.5;
const REST = 8;
const COUNT = 3.4;

const galloper = (device: Input['device']) => (device === 'touch' ? 'the button' : device === 'gamepad' ? 'A' : 'Space');

interface Rival { s: number; side: number; speed: number; class: number; kick: number; time: number; yaw: number }

/** The last stretch of a close one starts this far out, and is seen slowly from beside the line for the last few metres. */
const STRETCH = 90;
const LINE = 8;
const RATE = 0.32;
/** What they would say in the bar that it was won by, in metres. */
const by = (gap: number): string => (gap < 0.25 ? 'a nose' : gap < 0.6 ? 'a head' : gap < 1.1 ? 'a neck' : gap < 1.9 ? 'half a length' : gap < 3 ? 'a length' : '');

type Phase = 'line' | 'race' | 'home' | 'over';

/** How far to her right the next pony comes, in metres. */
const BESIDE = 0.98;

/** The race as something to take up, or null on an island with no strand long enough. */
export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const course = findCourse(deps.world, deps.world.colliders);
  if (!course) return null;
  const start: Mark = course.at(-5, 1, { x: 0, z: 0, yaw: 0 });
  const line: Mark = course.at(0, 0, { x: 0, z: 0, yaw: 0 });
  return {
    id: 'race', label: 'the strand race', chart: 'The strand race', sport: new Race(ctx, deps, course),
    position: new THREE.Vector3(line.x, deps.world.heightAt(line.x, line.z), line.z), radius: 13,
    start: { ...start }, hour: 0.38, mounted: true,
  };
}

/** How the sand rides, by its height over the tide: 1 is as grass. */
const going = (dry: number): number => (dry > 0.15 && dry < 0.95 ? 1.06 : 1 - 0.13 * smooth(clamp((dry - 1.2) / 1.4)));

class Race implements Sport {
  readonly object: THREE.Group;
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private wisp: Chase;
  private phase: Phase = 'line';
  private t = 0;
  /** The last number called at the line. */
  private counted = 4;
  private time = 0;
  private s = 0;
  private wind = 1;
  /** 0 to 1: how well in behind another pony she is, and whether she has the way of it yet. */
  private tuck = 0;
  private tuckFor = 0;
  private tuckedIn = false;
  private held = false;
  /** For a word of advice at the end: seconds blown and on soft sand, and whether she got a good start. */
  private puffed = 0;
  private soft = 0;
  private flew = false;
  private device: Input['device'] = 'keyboard';
  /** Seconds left of a good start. */
  private flying = 0;
  private blown = false;
  private yaw = 0;
  private wide = 0;
  private finished = 0;
  private lost = 0;
  /** How far she leaves the way to the pony: 1 after half a second without steering. */
  private trust = 1;
  /** Metres from the line, as she last was. */
  private wideOf = 0;
  private steered = 0;
  private galloped = 0;
  /** Just put back on the sand, after wandering off. */
  private found = -99;
  private rivals: Rival[] = Array.from({ length: RIVALS }, (_, i) => ({ s: 0, side: STALLS[i], speed: 0, class: 0, kick: 0, time: 0, yaw: 0 }));
  private along = new Array<number>(RIVALS + 1).fill(0);
  private mark: Mark = { x: 0, z: 0, yaw: 0 };
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fresh = true;
  private random;
  private form = new Form(`${KEY}form`);
  private owed = new Kind(`${KEY}form`);
  private still = new Still();
  /** Seconds spent off the course altogether. */
  private strayed = 0;
  /** With another pony beside her on the way home: how near the line, 0 to 1, or 0 for a race that is won or lost already. */
  private close = 0;
  /** Seconds left of the look at the line, once she is all but on it. */
  private photo = 0;
  /** Whoever comes up beside her at the end of it, and how long they have been there. */
  private friend = -1;
  private beside = 0;
  private hand = new THREE.Vector3();
  /** They have caught their breath for the finish. */
  private gasped = false;

  constructor(private ctx: Ctx, private deps: Deps, private course: Course) {
    this.random = ctx.rng('race');
    this.object = dress(ctx, deps.world, course);
    this.hud = new Hud(deps.screen);
    this.wisp = new Chase(ctx, `${KEY}run:${ctx.seed}`);
    this.object.add(this.wisp.object);
    for (const side of GATE) {
      const { x, z } = course.at(0, side, this.mark);
      const y = deps.world.heightAt(x, z);
      this.colliders.push({ kind: 'cylinder', x, z, r: 0.12, y0: y - 1, y1: y + 4.4 });
    }
    for (const { x, z } of course.flags) {
      const y = deps.world.heightAt(x, z);
      this.colliders.push({ kind: 'cylinder', x, z, r: 0.12, y0: y - 1, y1: y + 4.9 });
    }
  }

  prompt(): string | null {
    const { state } = this.deps;
    return state.lit >= 1 && state.storm < 0.45 ? 'Race the strand' : null;
  }
  use(): void {
    this.begin();
  }

  begin(): void {
    const { player, life, state, words, say } = this.deps;
    this.toLine();
    if (!player.ride) {
      const pony = life.ponies.near(state.player.position, Infinity);
      if (!pony) return;
      const { x, z, yaw } = this.course.at(0, STALLS[RIVALS], this.mark);
      pony.position.set(x, this.deps.world.heightAt(x, z), z);
      pony.yaw = yaw;
      player.mount(life.ponies.mount(pony));
    }
    this.active = true;
    this.hud.show(true);
    this.gather();
    this.lineUp();
    if (words) say(words.ready);
  }

  private throng: Throng | null = null;
  /** The middle of them, and whether she was among them, and over the line, a moment ago. */
  private heart: THREE.Vector3 | null = null;
  private wasNear = false;
  private wasOver = false;
  /** The island comes down to the strand for it, and stands along the straight on either side of the line. */
  private gather(): void {
    if (!this.throng) {
      const { ctx, course, deps: { world } } = this;
      const seats: (Seat & { worth: number })[] = [];
      const [here, middle]: Mark[] = [{ x: 0, z: 0, yaw: 0 }, { x: 0, z: 0, yaw: 0 }];
      for (let i = 0; i < 520; i++) {
        // Beside the line, with the way round the front of it left open, or across from it beyond the way back:
        // whichever of the two is dry.
        const off = (i % 2 ? 1 : -1) * pick(i, 21) ** 1.4;
        const s = i % 3 ? course.lap / 2 + off * 60 : Math.sign(off) * 13 + off * 55;
        course.at(s, 5.7 + 3.4 * pick(i, 22) ** 1.6, here);
        course.at(s, 0, middle);
        const y = world.heightAt(here.x, here.z);
        if (y < 0.5 || y > 6 || seats.some(({ at }) => Math.hypot(at.x - here.x, at.z - here.z) < 0.55)) continue;
        if (world.colliders.some((c) => insideCollider(c, here.x, here.z, 0.5))) continue;
        seats.push({ at: new THREE.Vector3(here.x, y, here.z), yaw: Math.atan2(middle.x - here.x, middle.z - here.z) + (pick(i, 23) - 0.5) * 0.7, worth: pick(i, 24) });
      }
      seats.sort((a, b) => a.worth - b.worth);
      const some = seats.slice(0, { low: 50, medium: 120, high: 210 }[ctx.quality]);
      this.throng = new Throng(ctx, some);
      this.stood = some.map(({ at }) => at);
      if (some.length) this.heart = some.reduce((v, { at }) => v.add(at), new THREE.Vector3()).divideScalar(some.length);
      this.object.add(this.throng.object);
    }
    this.throng.fill(1);
    this.throng.object.visible = true;
  }

  /** Where they all stand. */
  private stood: THREE.Vector3[] = [];
  /** How high to be at a place to look over the heads of whoever is about it. */
  private overHeads(x: number, z: number): number {
    let y = -Infinity;
    for (const at of this.stood) {
      const d = Math.hypot(at.x - x, at.z - z);
      if (d < 4.5) y = Math.max(y, at.y + 2.5 - 1.6 * smooth(clamp((d - 2) / 2.5)));
    }
    return y;
  }

  /** Everybody back behind the rope. */
  private lineUp(): void {
    const { player, world, life } = this.deps;
    this.toLine();
    const ride = player.ride;
    if (!ride) return;
    const { x, z, yaw } = this.course.at(0, STALLS[RIVALS], this.mark);
    ride.position.set(x, world.heightAt(x, z), z);
    ride.yaw = yaw;
    ride.speed = 0;
    this.yaw = yaw;
    this.fresh = true;
    life.command({ do: 'follow' });
    this.hud.over(false);
    this.hud.tip('');
    this.hud.wisp(null);
    this.wisp.begin();
  }

  chase(run: string | null): void {
    this.wisp.dared = run;
  }

  private toLine(): void {
    this.phase = 'line';
    this.counted = 4;
    this.t = this.time = this.s = this.finished = this.lost = this.wideOf = this.puffed = this.soft = this.tuckFor = 0;
    this.flew = false;
    this.close = this.photo = this.beside = 0;
    this.friend = -1;
    this.deps.life.racers?.reach?.(0, null, 'clap');
    this.gasped = false;
    this.deps.state.slow = undefined;
    this.strayed = 0;
    this.still.reset();
    this.trust = 1;
    this.found = -99;
    this.galloped = 0;
    this.wind = 1;
    this.tuck = this.flying = 0;
    this.held = true;
    this.blown = false;
    const first = Math.floor(this.random() * RIVALS);
    // No strand is as quick as the next, and going round it twice is more turning. The others feel that as she does.
    const { course, mark, deps } = this;
    let ground = 0;
    for (let i = 0; i < 60; i++) {
      course.at((i / 60) * course.lap, 0, mark);
      ground += going(deps.world.heightAt(mark.x, mark.z) - deps.state.tide) / 60;
    }
    const fair = (ground / 1.017) * (course.laps > 1 ? 0.93 : 1);
    this.rivals.forEach((r, i) => {
      // One of them is good, one fair and one there for the day out, and it is not always the same one.
      Object.assign(r, { s: 0, side: STALLS[i], speed: 0, time: 0, class: (10.3 + ((i + first) % RIVALS) * 0.5 + this.random() * 0.4 + this.form.level * 0.7 - this.owed.help * 0.55) * fair, kick: 40 + this.random() * 60 });
    });
  }

  play(dt: number, input: Input): void {
    const { player, state, words, say } = this.deps;
    const { course, hud } = this;
    const ride = player.ride;
    if (!ride) return this.stop();
    if (this.photo > 0) {
      this.photo -= dt;
      if (this.photo <= 0) this.fresh = true;
      else dt *= RATE;
    }
    state.slow = this.photo > 0 ? RATE : undefined;
    this.t += dt;
    const asked = hud.ask(input);
    if (asked === 'leave') return this.stop();
    if (asked === 'again') this.lineUp();

    this.device = input.device;
    // Before the pony has its say in where she is steering.
    if (this.phase === 'race') this.still.update(dt, input);
    const still = this.phase === 'line';
    // It runs of its own accord. They steer, hold it back, or let it go.
    const { move } = input;
    const back = move.y < -0.35;
    const held = input.run || input.useHeld || input.jumpHeld;
    const running = this.phase === 'race' && held && !this.blown && !back;
    move.x = still ? 0 : clamp(move.x, -1, 1) * 0.95 * (1 - 0.2 * this.owed.help);
    move.y = still ? 0 : back ? 0.2 + 0.2 * this.owed.help : 0.9;
    if (this.phase === 'race') {
      // It has raced here before: with nobody steering it keeps its own lane round the flags.
      const steering = Math.abs(move.x) > 0.12;
      if (steering) this.steered += dt;
      this.trust = steering ? 0 : Math.min(1, this.trust + dt * 2);
      if (!steering) {
        const ahead = course.at(this.s + 6 + ride.speed * 0.6, clamp(this.sideOf(), -5.5, 2.5), this.mark);
        move.x = clamp(-1.6 * Math.sin(Math.atan2(ahead.x - ride.position.x, ahead.z - ride.position.z) - this.yaw), -0.95, 0.95) * this.trust;
      } else if (this.wideOf > 7) {
        // Off the sand it has a mind of its own, and bends back towards the others.
        const ahead = course.at(this.s + 8, 0, this.mark);
        const home = clamp(-1.6 * Math.sin(Math.atan2(ahead.x - ride.position.x, ahead.z - ride.position.z) - this.yaw), -0.95, 0.95);
        move.x = lerp(move.x, home, 0.85 * clamp((this.wideOf - 7) / 5));
      }
    }
    if (this.phase === 'home' || this.phase === 'over') {
      // Home: ease down along the sand.
      const ahead = course.at(this.s + 14, -1, this.mark);
      const want = Math.atan2(ahead.x - ride.position.x, ahead.z - ride.position.z) - this.yaw;
      move.x = -Math.sin(want);
      move.y = Math.cos(want);
      if (this.t > (this.friend < 0 ? 2.4 : 1.6) || this.phase === 'over') move.x = move.y = 0;
    }
    input.run = running;
    // One button does it all in every game, so here it gallops.
    input.take('jump');
    input.jumpHeld = false;

    // Close in behind another pony there is hardly any wind to push against, and hers keeps its own for longer.
    const lane = this.sideOf();
    const tucked = this.phase === 'race' && this.rivals.some((r) => r.s - this.s > 2 && r.s - this.s < 10 && Math.abs(r.side - lane) < 1.5);
    this.tuck = damp(this.tuck, tucked ? 1 : 0, tucked ? 5 : 1.1, dt);
    const cost = running && ride.speed > 9 ? (-1 / WIND) * (1 - 0.72 * this.tuck) : (1 + 0.6 * this.tuck) / REST;
    this.wind = clamp(this.wind + (still ? 0 : cost * dt));
    if (this.wind <= 0) this.blown = true;
    else if (this.wind > 0.35) this.blown = false;
    // Let go on the word and it leaps away. Leaning on it before the word does nothing.
    if (this.phase === 'race' && held && !this.held && this.time < 0.45) {
      this.flying = 2.2;
      this.flew = true;
      hud.shout('A flying start!', true);
    }
    this.held = held;
    this.flying = Math.max(0, this.flying - dt);
    const sprint = this.phase === 'race' && running && course.length - this.s < 90;

    // Hard, wet sand is quick. Soft sand higher up is slow.
    const dry = ride.position.y - state.tide;
    player.pace = (this.blown ? 0.84 : 1) * going(dry)
      * (1 + 0.035 * this.tuck + (this.flying ? 0.07 : 0) + (sprint ? 0.05 : 0));
    player.enabled = true;
    player.update(dt, input, this.yaw);
    this.yaw = dampAngle(this.yaw, ride.yaw, 3.4, dt);

    if (still) {
      const count = Math.ceil(COUNT - this.t);
      hud.shout(this.t < 0.5 ? '' : count > 0 ? String(Math.min(3, count)) : 'Go!');
      if (count < this.counted) {
        this.counted = count;
        this.ctx.events.emit('sport:count', { position: ride.position, left: Math.max(0, count) });
      }
      if (this.t >= COUNT) {
        this.phase = 'race';
        this.t = 0;
      }
    }
    if (this.phase === 'race') {
      this.time += dt;
      if (this.blown) this.puffed += dt;
      if (running) this.galloped += dt;
      if (dry > 1.5) this.soft += dt;
      if (this.t > 1.2) hud.shout('');
      const near = course.nearest(ride.position.x, ride.position.z, this.s - 4, this.s + 16);
      this.s = Math.max(this.s, near.s);
      this.wideOf = near.off;
      if (near.off > 9) this.strayed += dt;
      this.lost = near.off > 17 ? this.lost + dt : 0;
      if (this.lost > 4.5) {
        // Far out in the water or up among the rocks: back on the sand, no further on than she had got.
        const { x, z, yaw } = course.at(this.s, 0, this.mark);
        ride.position.set(x, this.deps.world.heightAt(x, z), z);
        ride.yaw = this.yaw = yaw;
        ride.speed = 3;
        this.fresh = true;
        this.lost = this.wideOf = 0;
        this.trust = 1;
        this.found = this.time;
      }
      const touch = input.device === 'touch';
      const run = touch ? 'Hold the button' : `Hold <kbd>${input.device === 'gamepad' ? 'A' : 'Space'}</kbd>`;
      hud.prod((this.time < 7 || this.still.wondering) && !running && !this.blown);
      hud.tip(
        this.time - this.found < 2.5 ? 'Back on the sand. Go on!'
        : this.lost > 1.2 ? 'Back between the flags'
        : this.time < 5 ? `${run} to gallop. Ease off before its wind is gone.`
        : this.still.wondering && !running && !this.blown ? `${run} to gallop`
        : this.blown ? 'Blown. Give it a moment.'
        : this.time > 5 && this.time < 9 && this.wisp.on ? `The blue flame is ${this.wisp.dared ? 'your friend, riding it' : 'you, on your best day'}`
        : tucked && !this.tuckedIn ? 'Tucked in behind: its wind lasts far longer here'
        : course.length - this.s < 110 && this.wind > 0.2 ? `Home straight. ${running ? 'Everything it has!' : `${run}!`}`
        : this.time > 7 && this.time < 13 ? 'The wet sand by the water is quicker'
        : !this.tuckedIn && this.time > 13 && this.time < 19 ? 'Get in close behind another pony, out of the wind'
        : this.steered < 0.5 && this.time > 20 && this.time < 26 ? 'It knows the way. Steer to pass the others'
        : course.bend(this.s + 32) < 14 && this.s < course.lap ? 'Round the red flag. Ease off to turn'
        : '',
      );
      if (this.tuck > 0.9 && this.time > 4) this.tuckFor += dt;
      if (this.tuckFor > 3) this.tuckedIn = true;
      this.wisp.track(this.time, this.s);
      this.tighten();
      if (this.s >= course.length - 2) this.home();
    }
    if (this.phase === 'home' || this.phase === 'over') {
      this.s = Math.max(this.s, course.nearest(ride.position.x, ride.position.z, this.s - 4, this.s + 16).s);
      this.friendly(dt);
    }
    const pressed = [input.take('use'), input.take('confirm')].some(Boolean);
    if (this.phase === 'home' && ((this.t > 3.4 && (this.friend < 0 || this.beside > 2.1)) || this.t > 6 || (pressed && this.t > 0.6))) {
      this.phase = 'over';
      hud.over(true);
    }

    this.runRivals(dt, still);
    const place = this.finished ? this.finished - 1 : this.rivals.filter((r) => r.time || r.s > this.s).length;
    for (let i = 0; i < RIVALS; i++) this.along[i] = this.rivals[i].s / course.length;
    this.along[RIVALS] = this.s / course.length;
    hud.race(place, course.laps > 1 ? `Lap ${Math.min(course.laps, 1 + Math.floor(Math.max(0, this.s) / course.lap))} of ${course.laps}` : '', this.time, this.along, this.wind, this.blown, this.tuck > 0.4 && this.phase === 'race');
    this.follow();
    if (this.phase === 'home' && this.t === 0 && words) say(place === 0 ? words.won : words.lost);
  }

  /** Metres to the nearest of the others, ahead or behind. */
  private gap(): number {
    return this.rivals.reduce((d, r) => Math.min(d, Math.abs(r.s - this.s)), 99);
  }
  /** The home straight, when there is somebody to beat to the end of it. */
  private tighten(): void {
    const left = this.course.length - this.s;
    const gap = this.gap();
    const on = left < STRETCH && gap < (this.close ? 11 : 7);
    this.close = on ? lerp(0.25, 1, 1 - clamp(left / STRETCH)) : 0;
    this.hud.left(on ? Math.max(0, Math.ceil(left / 5) * 5) : null);
    if (on && this.heart) {
      this.ctx.events.emit('crowd:tense', { position: this.heart, size: 0.5, level: this.close });
      // Over the last few strides nobody breathes.
      if (!this.gasped && left < 0.7 * (this.deps.player.ride?.speed ?? 12) + 2) {
        this.gasped = true;
        this.ctx.events.emit('crowd:breath', { position: this.heart, size: 0.5 });
      }
    }
    if (on && left < LINE && gap < 3 && !this.photo) {
      this.photo = 2.1;
      this.fresh = true;
    }
  }

  /** Whoever was nearest rides in on her right, claps the neck of a pony that beat theirs, and lifts a cap to one that did not. */
  private friendly(dt: number): void {
    const { rivals, deps, hand } = this;
    const ride = deps.player.ride!;
    if (this.friend < 0) {
      if (this.t > 1) return;
      const apart = rivals.map((r) => Math.abs(r.s - this.s));
      const near = Math.min(...apart);
      if (near > 14) return;
      this.friend = apart.indexOf(near);
    }
    const r = rivals[this.friend];
    const { position: p, yaw } = ride;
    const right = this.sideOf();
    if (Math.abs(r.s - this.s) < 0.6 && Math.abs(r.side - right - BESIDE) < 0.35 && ride.speed < 5) this.beside += dt;
    if (!this.beside) return;
    const how = this.finished === 1 ? 'clap' : 'cap';
    // High on the neck, just off the mane.
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    hand.set(p.x + s * 0.66 - c * 0.1, p.y + 1.36, p.z + c * 0.66 + s * 0.1);
    deps.life.racers?.reach?.(this.friend, hand, how);
  }

  /** Over the line. */
  private home(): void {
    const { hud, time } = this;
    this.finished = this.rivals.filter((r) => r.s > this.s).length + 1;
    const score = upTo('race', [100, 75, 55, 40][this.finished - 1], this.form.level > 0.3 && !this.owed.help);
    this.phase = 'home';
    this.t = 0;
    // To the best of the others if she won, and otherwise to whoever was next in front of her.
    const others = this.rivals.map((r) => r.s - this.s);
    const gap = this.photo ? by(this.finished === 1 ? -Math.max(...others) : Math.min(...others.filter((d) => d > 0))) : '';
    this.close = 0;
    hud.left(null);
    buzz(this.device, this.finished === 1 ? GOAL : SCORED);
    this.ctx.events.emit('race:finish', { position: this.deps.state.player.position, won: this.finished === 1 });
    let best = Infinity;
    try {
      best = Number(localStorage.getItem(KEY + this.ctx.seed)) || Infinity;
      if (time < best) localStorage.setItem(KEY + this.ctx.seed, time.toFixed(2));
    } catch { /* Private windows keep nothing. */ }
    const run = this.wisp.end(time < best);
    this.ctx.events.emit('sport:result', { id: 'race', score: score, note: `${['First', 'Second', 'Third', 'Last'][this.finished - 1]}, in ${clock(time)}`, run });
    // Beating them when they were going easy on her says nothing about the next time.
    const harder = this.owed.help ? false : this.form.raced(this.finished, RIVALS + 1);
    this.owed.went(this.finished > RIVALS ? 'badly' : this.finished === 1 ? 'well' : 'so-so');
    hud.shout(gap ? (this.finished === 1 ? `First, by ${gap}!` : `Beaten by ${gap}`) : ['First home!', 'Second', 'Third', 'Last, but home'][this.finished - 1]);
    const button = galloper(this.device);
    hud.ending = {
      title: gap ? (this.finished === 1 ? `First home, by ${gap}` : `${['', 'Second', 'Third', 'Last'][this.finished - 1]}, beaten by ${gap}`) : ['First home', 'Second', 'Third', 'Last, but home'][this.finished - 1], result: clock(time),
      shells: worth('race', score),
      best: time < best ? (best < Infinity ? (best - time < 0.05 ? 'As quick as your best, to the blink' : `Your best yet, by ${(best - time).toFixed(1)} seconds`) : undefined) : `Your best is ${clock(best)}`,
      hint: this.finished === 1 && harder ? (score < 100 ? 'They will ride harder for it next time. Beat them then for the third shell.' : 'They will ride harder for it next time.')
        : this.galloped < 6 ? `Hold ${button} to gallop, and let go before the bar runs out.`
        : this.strayed > 5 ? 'The long way round, off the sand. Let go of the steering and the pony finds the way itself.'
        : this.puffed > 1.5 ? `Your pony was blown for ${Math.round(this.puffed)} seconds. Let it breathe before the bar runs out.`
        : !this.flew ? `Let go of ${button} at the line, and press it just as you hear “Go!” for a flying start.`
        : this.tuckFor < 5 ? 'Get in close behind another pony. Yours tires far more slowly there.'
        : this.soft > time * 0.35 ? 'Keep nearer the water. The wet sand is quicker.'
        : 'Save some wind for the home straight, then give it everything.',
      again: 'Race again',
    };
    hud.tip(`${clock(time)}. ${time < best ? (best < Infinity ? (best - time < 0.05 ? 'As quick as your best.' : `Your best yet, by ${(best - time).toFixed(1)} seconds.`) : 'That is the time to beat.') : `Your best is ${clock(best)}.`}${harder ? ' They will ride harder for it next time.' : ''}`);
  }

  /** The wisp goes round as she did, at the height of a rider. */
  private follow(): void {
    const { wisp, course, mark, hud, deps } = this;
    if (!wisp.on || this.phase === 'line') return;
    const s = wisp.at(this.phase === 'race' ? this.time : this.time + this.t);
    if (s > course.length + 20) return wisp.hide();
    const { position } = deps.state.player;
    course.at(s, STALLS[RIVALS], mark);
    wisp.show(mark.x, deps.world.heightAt(mark.x, mark.z) + 1.35 + 0.15 * Math.sin(this.time * 1.9), mark.z, Math.hypot(mark.x - position.x, mark.z - position.z));
    if (this.phase === 'race') hud.wisp(s / course.length, this.time > 4 ? gapText(wisp.gap(this.time, this.s), !!wisp.dared) : '');
  }

  private runRivals(dt: number, still: boolean): void {
    const { deps, course, mark, rivals } = this;
    rivals.forEach((r, i) => {
      let want = 0;
      if (!still && r.s < course.length + 22) {
        // They wait for nobody, but they do not vanish over the horizon either.
        const gap = this.finished ? 0 : r.s - this.s;
        want = r.class * (1 - 0.05 * clamp(gap / 30, -1, 1)) + Math.sin(this.time * 0.35 + i * 2) * 0.45;
        if (course.length - r.s < r.kick) want += 1.3;
        if (course.bend(r.s) < 16) want = Math.min(want, 8.6);
      }
      if (i !== this.friend) r.speed = damp(r.speed, want, want > r.speed ? 1.05 : 0.9, dt);
      else r.speed = damp(r.speed, clamp(deps.player.ride!.speed + (this.s - 0.1 - r.s) * 1.7, 0, 13), 16, dt);
      const before = r.s;
      r.s += r.speed * dt;
      if (!r.time && before < course.length && r.s >= course.length) r.time = this.time || 0.01;

      // Room for one another, and for her.
      let push = 0;
      for (let j = 0; j <= RIVALS; j++) {
        if (j === i) continue;
        const other = j < RIVALS ? rivals[j] : null;
        const ds = (other ? other.s : this.s) - r.s;
        const side = other ? other.side : this.sideOf();
        const d = side - r.side;
        if (Math.abs(ds) < 6 && Math.abs(d) < 2) push -= Math.sign(d || j - i) * (2 - Math.abs(d)) * (1 - Math.abs(ds) / 6);
      }
      const lane = still ? STALLS[i] : STALLS[i] * 0.55 - 0.6 + Math.sin(r.s * 0.02 + i * 2.1) * 0.7;
      if (i === this.friend) r.side += clamp((this.sideOf() + BESIDE - r.side) * 2.2, -2.6, 2.6) * dt;
      else r.side = clamp(r.side + ((lane - r.side) * 0.45 + push * 2.2) * dt * clamp(r.speed / 5), -6, 3);
      course.at(r.s, r.side, mark);
      r.yaw = dampAngle(r.yaw, mark.yaw, still ? 60 : 6, dt);
      deps.life.racers?.set(i, mark.x, mark.z, r.yaw, r.speed);
    });
  }

  /** How far she is to the right of the racing line. */
  private sideOf(): number {
    const { position } = this.deps.player.ride!;
    const { x, z, yaw } = this.course.at(this.s, 0, this.mark);
    return -(position.x - x) * Math.cos(yaw) + (position.z - z) * Math.sin(yaw);
  }

  private stand = 0;
  /** How far back from the line there is to stand with a clear view of it. */
  private post(): number {
    if (this.stand) return this.stand;
    const { course, mark, deps: { world, state } } = this;
    const high = (off: number) => {
      course.at(course.length - 0.8, -off, mark);
      return Math.max(world.heightAt(mark.x, mark.z), state.tide);
    };
    const line = high(0);
    for (const off of [24, 20, 16, 13]) {
      const eye = high(off) + 1.7 + off * 0.11;
      let clear = eye - line < 8;
      for (let d = 1; d < off && clear; d++) clear = high(d) + 0.4 < lerp(line + 0.6, eye, d / off);
      if (clear) return (this.stand = off);
    }
    return (this.stand = 11);
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { player, world, state } = this.deps;
    const ride = player.ride;
    if (!ride) return 55;
    const { eye, look } = this;
    const p = ride.position;
    if (this.photo > 0) {
      // Square on to the line and through a long lens, so that whoever looks to be in front is.
      const { course, mark } = this;
      const line = course.length - 0.8;
      const off = this.post();
      course.at(line, -off, mark);
      position.set(mark.x, Math.max(world.heightAt(mark.x, mark.z), state.tide) + 1.7 + off * 0.11, mark.z);
      course.at(clamp(this.s, line - 4, line), 0, mark);
      target.set(mark.x, world.heightAt(mark.x, mark.z) + 1.3, mark.z);
      return (Math.atan((innerHeight > innerWidth ? 5.8 : 3.4) / off) * 360) / Math.PI;
    }
    const quick = clamp((ride.speed - 7) / 7);
    this.wide = damp(this.wide, quick, 2.5, dt);
    let yaw = this.yaw;
    let back = lerp(6.2, 5.3, this.wide);
    let up = lerp(2.7, 2.15, this.wide);
    let aside = 0;
    if (this.phase === 'line') {
      // Along the front of the line, then round behind her as the count runs down.
      const k = smooth(clamp(this.t / (COUNT - 0.5)));
      yaw += (1 - k) * 2.5;
      back += (1 - k) * 4.5;
      up -= (1 - k) * 1;
    } else if (this.phase !== 'race') {
      // Round to the front of her. If somebody is coming up on her right, by the left and in close, for both faces and the hand between them.
      const pair = this.friend < 0 ? 0 : smooth(clamp(this.t / 2.2));
      yaw += pair ? -2.72 * pair : smooth(clamp(this.t / 2.6)) * 2.3 + (this.phase === 'over' ? this.t * 0.03 : 0);
      back += 0.8 - 1.9 * pair;
      up -= 0.4 - 0.25 * pair;
      aside = 0.45 * pair;
    }
    look.set(p.x + Math.sin(this.yaw) * 2.6 * this.wide - Math.cos(this.yaw) * aside, p.y + 1.75, p.z + Math.cos(this.yaw) * 2.6 * this.wide + Math.sin(this.yaw) * aside);
    eye.set(p.x - Math.sin(yaw) * back, 0, p.z - Math.cos(yaw) * back);
    eye.y = Math.max(p.y + up, Math.max(world.heightAt(eye.x, eye.z), state.tide) + 0.7);
    if (this.finished) eye.y = Math.max(eye.y, this.overHeads(eye.x, eye.z));
    const k = this.fresh ? 1 : 1 - Math.exp(-14 * dt);
    this.fresh = false;
    this.near.lerp(eye, k);
    position.copy(this.near);
    // A little shake in the saddle at full stretch.
    position.y += Math.sin(this.time * 21) * 0.02 * this.wide;
    target.copy(look);
    return nearer(lerp(54, 70, this.wide), 0.16);
  }
  private near = new THREE.Vector3();

  update(dt: number): void {
    // Nobody has raised a flag on the strand until the first light is lit.
    this.object.visible = this.active || (this.deps.state.lit > 0 && !this.deps.state.grave);
    if (!this.throng?.object.visible) return;
    const { position } = this.deps.state.player;
    const { x, z } = this.course.at(0, 0, this.mark);
    if (!this.active && Math.hypot(position.x - x, position.z - z) > 160) this.throng.object.visible = false;
    const home = this.phase === 'home' || this.phase === 'over';
    // It goes up as she comes to them, and again at the line.
    const near = this.active && !!this.heart && Math.hypot(position.x - this.heart.x, position.z - this.heart.z) < 38;
    const over = home && this.finished === 1;
    if ((near && !this.wasNear && this.phase === 'race' && this.time > 4 && !this.close) || (over && !this.wasOver)) {
      this.ctx.events.emit('crowd:roar', { position: this.heart!.clone(), size: over ? 0.8 : 0.4, mood: 'joy' });
    }
    this.wasNear = near;
    this.wasOver = over;
    this.throng.update(dt, this.active && home && this.t < 6 ? [1, 0.7, 0.5, 0.45][this.finished - 1] : this.active ? 0.6 * this.close : 0, 0, position);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.deps.player.pace = 1;
    this.deps.state.slow = undefined;
    this.photo = this.close = 0;
    this.hud.left(null);
    this.deps.life.racers?.clear();
    this.hud.prod(false);
    this.hud.show(false);
    this.wisp.hide();
  }

  dispose(): void {
    this.throng?.dispose();
    this.hud.dispose();
    this.wisp.dispose();
  }
}
