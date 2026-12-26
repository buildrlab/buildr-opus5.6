/** The Púca: a black horse that waits on a hill at night, and one wild ride round the island on its back. */
import type { Look as Sky } from '../world/looks';
import * as THREE from 'three';
import { upTo, worth } from '../game/shells';
import type { ColliderIndex } from '../core/colliders';
import { Kind, Still } from '../pastime/kind';
import { nearer } from '../pastime/small';
import { wayTo } from '../pastime/nudge';
import type { Input } from '../core/input';
import { angleTo, clamp, damp, dampAngle, lerp, smooth } from '../core/math';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import type { Puca as Horse } from '../life/wild/puca';
import { Gallop, type News } from './gallop';
import { Hud, clock } from './hud';
import { Look } from './look';
import { findRun, type Hazard, type Mark, type Run } from './run';
import { WORDS } from './words';

export interface Deps {
  state: GameState;
  world: World;
  life: Life & { puca: Horse };
  colliders: ColliderIndex;
  screen: HTMLElement;
  say(lines: StoryLine[]): void;
  /** The island's clock, 0..1. It is made night while she rides. */
  weather?: { day: number };
}

const KEY = 'skerrylight:puca:';
const NIGHT = 0.925;
const LIT = 3;
/** Falls before it has had enough of her. */
const FALLS = 3;
/** Seconds from taking hold until it bolts. */
const TAKE = 3;
/** How deep she stands in bog. */
const SUNK = 0.62;

type Phase = 'take' | 'run' | 'thrown' | 'home' | 'bow' | 'over';

const v = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Null on an island with no way round it. */
export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const { heightAt, sites, colliders, object } = deps.world;
  const groves = (object?.userData.groves ?? []) as { x: number; z: number; r: number }[];
  const run = findRun({ heightAt, sites, colliders, groves }, ctx.rng('puca'));
  if (!run) return null;
  const m = run.at(0, 0, { x: 0, z: 0, yaw: 0 });
  const start = run.at(-6, -3.2, { x: 0, z: 0, yaw: 0 });
  return {
    id: 'puca',
    label: 'the Púca’s ride',
    sport: new Ride(ctx, deps, run),
    position: new THREE.Vector3(m.x, deps.world.heightAt(m.x, m.z), m.z),
    radius: 7,
    start,
    hour: 0.9,
    lit: LIT,
  };
}

class Ride implements Sport {
  readonly object: THREE.Group;
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private look: Look;
  private gallop: Gallop;
  private horse: Horse;
  private phase: Phase = 'take';
  private t = 0;
  private time = 0;
  private falls = 0;
  private owed = new Kind(KEY);
  private still = new Still();
  private best = Infinity;
  private record = false;
  /** Where it waits. */
  private hill: Mark = { x: 0, z: 0, yaw: 0 };
  private waiting = false;
  /** Asked for from the title or the menu, whatever the hour. */
  private called = false;
  private said: Partial<Record<keyof typeof WORDS, number>> = {};
  /** The hour it was before the ride, and how the sky is getting there or back. */
  /** The sky she was under before, given back to her afterwards. */
  private under: Sky | null = null;
  private sky: { was: number; from: number; to: number; k: number; back: boolean } | null = null;
  private fell = { at: new THREE.Vector3(), v: new THREE.Vector3(), down: false, wet: false, s: 0, next: 0 };
  private horseYaw = 0;
  private horseAt = new THREE.Vector3();
  private leap: { hazard: Hazard | null; far: number } = { hazard: null, far: Infinity };
  private leaps = 0;
  private reins = { steer: 0, leap: false, held: false };
  private mark: Mark = { x: 0, z: 0, yaw: 0 };

  private eye = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private camYaw = 0;
  private camY = 0;
  private dip = 0;
  private dipV = 0;
  private roll = 0;
  private wide = 0;
  private fresh = true;

  constructor(
    private ctx: Ctx,
    private deps: Deps,
    private run: Run,
  ) {
    this.horse = deps.life.puca;
    this.look = new Look(ctx, deps.world, run);
    this.object = this.look.object;
    this.hud = new Hud(deps.screen, run.lights.length);
    this.gallop = this.saddle();
    run.at(0, 0, this.hill);
    try {
      this.best = Number(localStorage.getItem(KEY + ctx.seed)) || Infinity;
    } catch {
      /* Private windows keep nothing. */
    }
  }

  private saddle(): Gallop {
    const { world, colliders, state } = this.deps;
    return new Gallop(this.run, {
      heightAt: world.heightAt,
      near: (x, z) => colliders.near(x, z),
      get tide() {
        return state.tide;
      },
    });
  }

  /** It is out after three lights, on a clear evening or at night, while she is near enough to see it. */
  private abroad(): boolean {
    const { state } = this.deps;
    if (state.title || state.inside) return false;
    if (this.called) return true;
    const dusk = state.dayTime > 0.715 || state.dayTime < 0.2;
    return state.lit >= LIT && state.storm < 0.35 && dusk && state.finale === 0;
  }

  prompt(position: THREE.Vector3): string | null {
    return this.waiting && Math.hypot(position.x - this.hill.x, position.z - this.hill.z) < 3.8 ? 'Take hold of the black horse' : null;
  }
  use(): void {
    this.begin();
  }

  begin(): void {
    this.active = this.called = true;
    this.waiting = false;
    this.hud.show(true);
    this.look.show(true);
    this.start();
  }

  private start(): void {
    const { state, life, world, weather } = this.deps;
    this.gallop = this.saddle();
    this.gallop.help = this.owed.help;
    this.still.reset();
    this.phase = 'take';
    this.t = this.time = this.falls = this.leaps = this.leaned = 0;
    this.record = false;
    this.fresh = true;
    this.look.reset();
    this.hud.reset(this.best);
    this.hud.tip('');
    this.camYaw = this.hill.yaw;
    if (weather && !this.sky?.back && !this.sky) {
      const day = ((weather.day % 1) + 1) % 1;
      const dark = day > 0.88 || day < 0.1;
      // Her own moon, so the ground can be seen coming.
      this.under = this.deps.world.look?.('lantern', 2.6) ?? null;
      this.sky = { was: weather.day, from: weather.day, to: dark ? weather.day : weather.day + ((NIGHT - day + 1) % 1), k: 0, back: false };
    } else if (weather && this.sky?.back)
      Object.assign(this.sky, { from: weather.day, to: weather.day + ((NIGHT - weather.day + 1) % 1), k: 0, back: false });
    const { horse } = this;
    horse.out = horse.ridden = true;
    horse.eye = null;
    horse.fire = horse.laugh = horse.bow = 0;
    this.follow();
    // Bosun will have none of it.
    this.run.at(-3, 4.6, this.mark);
    v.set(this.mark.x, world.heightAt(this.mark.x, this.mark.z), this.mark.z);
    if (state.dog.position.distanceTo(v) > 14) life.placeDog(v, this.hill.yaw);
    life.command({ do: 'sit', at: v.clone(), yaw: this.hill.yaw });
    this.ctx.events.emit('puca:take', { position: horse.at });
    this.speak('ready');
  }

  private speak(k: keyof typeof WORDS): void {
    const n = this.said[k] ?? 0;
    this.said[k] = n + 1;
    this.deps.say(WORDS[k][n % WORDS[k].length]);
  }

  /** Puts the horse where the gallop is, and her on it. */
  private follow(): void {
    const { gallop: g, horse, deps } = this;
    horse.at.set(g.x, g.y, g.z);
    horse.yaw = g.yaw;
    horse.speed = g.speed;
    horse.flying = !g.grounded;
    horse.rise = g.vy;
    horse.lean = g.lean;
    horse.fire = g.fire;
    const p = deps.state.player;
    p.position.copy(horse.at);
    p.yaw = g.yaw;
    p.roll = 0;
    p.mode = 'walk';
    p.gesture = 'none';
    p.grounded = p.riding = true;
    p.velocity.set(Math.sin(g.yaw) * g.speed, g.vy, Math.cos(g.yaw) * g.speed);
  }

  play(dt: number, input: Input): void {
    const { hud, reins } = this;
    this.t += dt;
    const asked = hud.ask(input);
    if (asked === 'leave') return this.stop();
    if (asked === 'again') return this.start();
    const pressed = input.take('jump');
    reins.leap = input.take('use') || pressed;
    reins.held = input.jumpHeld || input.useHeld;
    reins.steer = clamp(input.move.x, -1, 1);
    input.take('whistle');
    if (this.phase === 'take') this.taking();
    else if (this.phase === 'run') this.running(dt, input);
    else if (this.phase === 'thrown') this.falling(dt);
    else if (this.phase === 'home') this.homing(dt);
    else if (this.phase === 'bow') this.bowing();
  }

  private taking(): void {
    const { horse, t } = this;
    this.follow();
    horse.rear = t > 0.95 && t < 2.35 ? 1 : 0;
    if (t > TAKE) {
      horse.rear = 0;
      this.phase = 'run';
      this.t = 0;
      this.hud.shout('Hold on!');
    }
  }

  private running(dt: number, input: Input): void {
    const { gallop, reins, hud } = this;
    this.time += dt;
    this.still.update(dt, input);
    hud.time(this.time);
    // It bolts: full stretch in a second and a half.
    gallop.update(dt, reins, clamp(0.55 + this.t * 0.45));
    this.follow();
    for (const n of gallop.news.splice(0)) this.hear(n);
    if (this.phase !== 'run') return;
    hud.making(gallop.light ? this.run.lights.indexOf(gallop.light) : -1);

    gallop.ahead(this.leap);
    const { hazard, far } = this.leap;
    const eta = far / Math.max(8, gallop.speed);
    const must = hazard && hazard.kind !== 'hollow';
    hud.leap(!hazard || !gallop.grounded || far < 0 || eta > 1.1 || (this.leaps > 4 && !must) ? 0 : eta < 0.42 ? 2 : 1, input.device);
    this.point(dt, input.device);
    const keys =
      input.device === 'touch'
        ? 'Lean with the stick. Press to leap, and hold for longer.'
        : 'Lean left and right through the lights. Hold the leap to go further.';
    hud.tip(this.time < 7 || this.still.wondering ? keys : gallop.missed === 1 && gallop.taken < 5 ? 'Clean through the middle makes it faster' : '');
  }

  /** Which way the next light is, drawn for whoever has not found the reins yet, or has let go of them. */
  private point(dt: number, device: Input['device']): void {
    const { gallop, reins, hud } = this;
    this.leaned = Math.min(1.5, this.leaned + Math.abs(reins.steer) * dt);
    const { light } = gallop;
    const lost = this.still.wondering || (this.leaned < 0.6 && this.time < 20);
    const off = light && lost ? angleTo(gallop.yaw, Math.atan2(light.x - this.horse.at.x, light.z - this.horse.at.z)) : 0;
    hud.nudge.show(light && lost && Math.abs(off) > 0.05 && Math.abs(off) < 1.6 ? wayTo(off, 0) : '', device);
  }
  private leaned = 0;

  private hear(n: News): void {
    const { gallop, horse, ctx, look, hud, run } = this;
    const position = horse.at;
    switch (n.kind) {
      case 'leap':
        this.leaps++;
        ctx.events.emit('pony:jump', { position });
        break;
      case 'land':
        this.dipV -= 1.6 + n.fall * 0.28;
        horse.pound(n.fall);
        ctx.events.emit('player:land', {
          position,
          surface: this.deps.world.surfaceAt(position.x, position.z),
          speed: Math.min(14, n.fall),
        });
        break;
      case 'light': {
        const { x, y, z } = run.lights[n.index];
        look.take(n.index, n.clean);
        hud.light(n.index, n.clean ? 'clean' : 'got');
        this.ctx.events.emit('puca:light', { position: v.set(x, y, z).clone(), index: n.index, clean: n.clean, streak: gallop.streak });
        if (gallop.streak === 4) hud.shout('It likes you');
        if (gallop.streak === 8) hud.shout('Like the wind!');
        if (gallop.streak === run.lights.length) hud.shout('Every one!');
        break;
      }
      case 'miss':
        look.miss(n.index);
        hud.light(n.index, 'lost');
        this.ctx.events.emit('puca:miss', { position });
        break;
      case 'stumble':
        this.dipV -= 4;
        horse.sparks(position, 40, 4);
        hud.shout('Mind the wall!', 0.9);
        ctx.events.emit('player:land', { position, surface: 'rock', speed: 9 });
        break;
      case 'through':
        this.dipV -= 2;
        horse.cloud();
        ctx.events.emit('player:land', { position, surface: 'rock', speed: 5 });
        break;
      case 'thrown':
        this.thrown(n.wet);
        break;
      case 'home':
        this.phase = 'home';
        this.t = 0;
        hud.leap(0, 'keyboard');
        hud.nudge.show('', 'keyboard');
        hud.tip('');
        break;
    }
  }

  private thrown(wet: boolean): void {
    const { gallop, horse, deps, fell } = this;
    this.phase = 'thrown';
    this.t = 0;
    this.falls++;
    this.hud.leap(0, 'keyboard');
    this.hud.nudge.show('', 'keyboard');
    this.hud.tip('');
    fell.wet = wet;
    fell.down = false;
    fell.s = gallop.s;
    // Where she will get up again, past what threw her, and the lights that is too late for.
    fell.next = fell.s + 6;
    for (const h of this.run.hazards) if (Math.abs(h.s - fell.s) < h.long / 2 + 4) fell.next = h.s + h.long / 2 + 5;
    gallop.pass(fell.next);
    this.run.lights.forEach((l, i) => {
      if (l.s > fell.next + 4 || gallop.gone[i]) return;
      this.look.miss(i);
      this.hud.light(i, 'lost');
    });
    this.hud.making(-1);
    fell.at.copy(horse.at).y += 1.5;
    const s = Math.sin(gallop.yaw);
    const c = Math.cos(gallop.yaw);
    // Over its head, not far, into the soft of it.
    const pool = this.run.hazards.find((h) => h.kind === 'pool' && Math.abs(h.s - gallop.s) < h.long);
    const reach = pool ? clamp(pool.s + pool.long / 2 - 2.4 - gallop.s, 0.5, 6) : 4;
    fell.v.set((s * reach) / 0.95, 4.6, (c * reach) / 0.95);
    horse.ridden = false;
    horse.rear = 0;
    horse.fire = gallop.fire = 0;
    horse.flying = false;
    this.horseYaw = gallop.yaw;
    this.horseAt.copy(horse.at);
    const p = deps.state.player;
    p.riding = p.grounded = false;
    horse.splash(horse.at, 26, 4);
    this.ctx.events.emit('puca:thrown', { position: horse.at, wet });
  }

  private falling(dt: number): void {
    const { fell, deps, horse, t, run, hud } = this;
    const { state, world } = deps;
    const p = state.player;
    if (!fell.down) {
      fell.v.y -= 12 * dt;
      fell.at.addScaledVector(fell.v, dt);
      const g = world.heightAt(fell.at.x, fell.at.z);
      const floor = Math.max(g - (fell.wet ? 0 : SUNK), state.tide - 1.15);
      if (fell.at.y <= floor + 0.3 && fell.v.y < 0) {
        fell.at.y = floor;
        fell.down = true;
        this.ctx.events.emit('player:splash', { position: fell.at });
        horse.splash(v.copy(fell.at).setY(Math.max(g, state.tide) + 0.2), 44, 5);
        this.dipV -= 3;
      }
    } else p.yaw = dampAngle(p.yaw, Math.atan2(horse.at.x - fell.at.x, horse.at.z - fell.at.z), 5, dt);
    p.position.copy(fell.at);
    p.velocity.copy(fell.down ? v.set(0, 0, 0) : fell.v);
    p.mode = fell.down && fell.wet ? 'swim' : 'walk';
    p.grounded = fell.down;

    // It trots clear, comes about, and laughs at her.
    const slow = clamp(1.5 - t, 0, 1);
    const away = run.at(fell.s + 11, 4, this.mark);
    horse.speed = damp(horse.speed, slow > 0 ? 9 : 0, 3, dt);
    const to = Math.hypot(away.x - this.horseAt.x, away.z - this.horseAt.z);
    if (to < 2.2) horse.speed = damp(horse.speed, 0, 9, dt);
    const want =
      to > 2.2 && t < 2
        ? Math.atan2(away.x - this.horseAt.x, away.z - this.horseAt.z)
        : Math.atan2(fell.at.x - this.horseAt.x, fell.at.z - this.horseAt.z);
    this.horseYaw += clamp(angleTo(this.horseYaw, want) * 4, -4.5, 4.5) * dt;
    this.horseAt.x += Math.sin(this.horseYaw) * horse.speed * dt;
    this.horseAt.z += Math.cos(this.horseYaw) * horse.speed * dt;
    this.horseAt.y = Math.max(world.heightAt(this.horseAt.x, this.horseAt.z), state.tide - 1);
    horse.at.copy(this.horseAt);
    horse.yaw = this.horseYaw;
    horse.eye = fell.at;
    horse.laugh = damp(horse.laugh, t > 1.5 && t < 3.6 ? 1 : 0, 6, dt);
    if (t > 1.1 && t - dt <= 1.1) this.speak(this.falls < FALLS ? 'thrown' : 'enough');

    if (this.falls < FALLS) {
      this.time += dt;
      hud.time(this.time);
      if (t > 3.7) this.up();
    } else if (t > 4.2) {
      horse.cloud();
      horse.hide();
      this.enough();
      this.finish();
    }
  }

  /** Three times is as often as it will have her back. */
  private enough(): void {
    const { gallop, run, hud } = this;
    const lights = `${gallop.taken} of ${run.lights.length} lights`;
    const score = (67 * gallop.taken) / run.lights.length;
    hud.shout('');
    hud.ending = {
      title: 'Thrown three times', result: lights, shells: worth('puca', score),
      best: this.best < Infinity ? `Your best is ${clock(this.best)}` : undefined,
      hint: 'It has had its fun. Leap as the word comes up at the edge of the bog, and hold on to go further.',
      again: 'Ride again',
    };
    this.owed.went('badly');
    this.ctx.events.emit('sport:result', { id: 'puca', score, note: `${lights}, and thrown three times` });
  }

  /** On its back again, past what threw her. */
  private up(): void {
    const { gallop, horse, run, deps } = this;
    const s = this.fell.next;
    run.at(s, 0, this.mark);
    horse.cloud();
    Object.assign(gallop, {
      x: this.mark.x,
      z: this.mark.z,
      y: deps.world.heightAt(this.mark.x, this.mark.z),
      yaw: this.mark.yaw,
      speed: 3,
      vy: 0,
      grounded: true,
      side: 0,
    });
    gallop.s = s;
    horse.ridden = true;
    horse.eye = null;
    horse.laugh = 0;
    this.phase = 'run';
    this.t = 0.2;
    this.follow();
    this.horse.cloud();
  }

  /** Down to a walk over the last of it, and stands where it stood. */
  private homing(dt: number): void {
    const { gallop, run, horse } = this;
    if (this.t - dt <= 0) this.land();
    const left = run.length - gallop.s;
    this.reins.steer = clamp(-gallop.side * 0.3, -1, 1);
    this.reins.leap = false;
    gallop.update(dt, this.reins, clamp(left / 34, 0.06, 1) * 0.5);
    gallop.speed = Math.min(gallop.speed, 1.2 + left * 0.75);
    gallop.news.length = 0;
    gallop.fire = damp(gallop.fire, 0.25, 0.8, dt);
    this.follow();
    if (left > 1.2 && this.t < 7) return;
    this.phase = 'bow';
    this.t = 0;
    gallop.speed = horse.speed = 0;
    horse.ridden = false;
    horse.lean = 0;
    // Off on the near side, and round to face it.
    const p = this.deps.state.player;
    run.at(1.5, -2.5, this.mark);
    p.riding = false;
    p.position.set(this.mark.x, this.deps.world.heightAt(this.mark.x, this.mark.z), this.mark.z);
    p.velocity.set(0, 0, 0);
    p.yaw = Math.atan2(horse.at.x - p.position.x, horse.at.z - p.position.z);
    horse.eye = p.position;
    this.fresh = true;
    this.deps.life.command({ do: 'follow' });
    this.ctx.events.emit('pony:dismount', { position: horse.at });
    this.ctx.events.emit('puca:home', { position: horse.at, best: this.record });
  }

  /** The clock stops as it comes over the last rise. */
  private land(): void {
    const { hud, time, best, gallop, run } = this;
    this.record = time < best;
    if (this.record) {
      this.best = time;
      try {
        localStorage.setItem(KEY + this.ctx.seed, time.toFixed(2));
      } catch {
        /* Private windows keep nothing. */
      }
    }
    hud.shout(clock(time), 60);
    const lights = `${gallop.taken} of ${run.lights.length} lights`;
    // Two thirds for the lights, the rest for the clock.
    const quick = clamp((105 - time) / 35);
    const score = upTo('puca', (67 * gallop.taken) / run.lights.length + 33 * quick, !gallop.help);
    const left = run.lights.length - gallop.taken;
    const share = gallop.taken / run.lights.length;
    this.owed.went(share < 0.4 ? 'badly' : share > 0.8 && !gallop.help ? 'well' : 'so-so');
    hud.ending = {
      title: left ? lights : 'Every light', result: clock(time), shells: worth('puca', score),
      best: this.record ? (best < Infinity ? `Your best yet, by ${(best - time).toFixed(1)} seconds` : undefined) : `Your best is ${clock(best)}`,
      hint: left > 2 ? 'Start leaning for the next light as soon as you have this one, and hold the leap to go further.'
        : left ? `${left === 1 ? 'One light' : 'Two lights'} got away. Clean through the middle of the others makes it faster.`
        : quick < 0.46 ? 'Now for the clock: get home inside a minute and a half.'
        : 'Nobody has ever stayed on it as well as that.',
      again: 'Ride again',
    };
    this.ctx.events.emit('sport:result', {
      id: 'puca',
      score,
      note: `${lights}, in ${clock(time)}`,
    });
    hud.tip(
      `${lights}. ${this.record ? (best < Infinity ? `Your best yet, by ${(best - time).toFixed(1)} seconds.` : 'That is the time to beat.') : `Your best is ${clock(best)}.`}`,
    );
  }

  private bowing(): void {
    const { horse, t } = this;
    horse.speed = 0;
    horse.at.set(this.gallop.x, this.gallop.y, this.gallop.z);
    horse.bow = t > 0.9 && t < 3.9 ? 1 : 0;
    if (t > 1.5) this.deps.state.player.gesture = 'none';
    if (t > 4.3) {
      this.speak(this.record && this.best < Infinity ? 'best' : 'home');
      this.finish();
    }
  }

  private finish(): void {
    this.phase = 'over';
    this.t = 0;
    this.hud.over(true);
  }

  stop(): void {
    if (!this.active) return;
    this.active = this.called = false;
    const { horse, deps, ctx } = this;
    const p = deps.state.player;
    if (horse.out) horse.cloud();
    horse.hide();
    horse.bow = horse.rear = horse.laugh = 0;
    p.riding = false;
    p.mode = 'walk';
    p.grounded = true;
    p.velocity.set(0, 0, 0);
    p.position.y = Math.max(deps.world.heightAt(p.position.x, p.position.z), deps.state.tide - 1.1);
    ctx.camera.up.copy(UP);
    this.look.show(false);
    this.hud.show(false);
    deps.life.command({ do: 'follow' });
    deps.world.look?.(this.under, 2.6);
    if (this.sky && deps.weather) Object.assign(this.sky, { from: deps.weather.day, to: this.sky.was, k: 0, back: true });
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { gallop: g, horse, eye, aim, deps, ctx } = this;
    const { world, state } = deps;
    const quick = clamp((g.speed - 12) / 13);
    const running = this.phase === 'run' || this.phase === 'home';
    this.wide = damp(this.wide, running ? quick : 0, 2.2, dt);
    // Her weight and its own coming down.
    this.dipV += (-this.dip * 130 - this.dipV * 13) * dt;
    this.dip = clamp(this.dip + this.dipV * dt, -0.7, 0.5);
    this.roll = damp(this.roll, running ? g.lean * 0.17 * (0.5 + 0.5 * quick) : 0, 4, dt);
    let fov = lerp(60, 82, this.wide);
    const floor = (x: number, z: number) => Math.max(world.heightAt(x, z), state.tide);
    let ease = 1;

    if (running) {
      this.camYaw = this.fresh ? g.yaw : dampAngle(this.camYaw, g.yaw, 5.5, dt);
      const back = lerp(5.2, 3.9, this.wide);
      // Low, and slow to follow it up, so that a leap goes up the screen and the ground drops away under it.
      const y = g.y;
      this.camY = this.fresh ? y : damp(this.camY, y, g.grounded ? 9 : y > this.camY ? 3.2 : 7, dt);
      const s = Math.sin(this.camYaw);
      const c = Math.cos(this.camYaw);
      // Off its quarter, so that the neck and ears show past the rider.
      const aside = lerp(1.8, 2.1, this.wide) * clamp(ctx.camera.aspect, 0.55, 1) - g.lean * 0.6 * this.wide;
      eye.set(g.x - s * back - c * aside, 0, g.z - c * back + s * aside);
      eye.y = Math.max(this.camY + lerp(2.45, 2.1, this.wide), floor(eye.x, eye.z) + 0.75) + this.dip;
      const on = lerp(3, 7.5, this.wide);
      aim.set(g.x + s * on, lerp(g.y, this.run.height(g.s + on), 0.6) + 1.75 + this.dip * 0.6, g.z + c * on);
      if (!g.grounded) aim.y = Math.max(aim.y, lerp(this.camY, g.y, 0.5) + 1.7);
      // The beat of it.
      eye.y += Math.sin(state.time * 24) * 0.022 * this.wide;
      fov += this.wide * g.fire * 5;
    } else if (this.phase === 'take') {
      // From low in front as it goes up, then round behind as it comes down.
      const k = smooth(clamp((this.t - 2.05) / 0.95));
      const a = this.hill.yaw + lerp(0.75, Math.PI, k);
      const back = lerp(4.9, 5.4, k);
      eye.set(g.x + Math.sin(a) * back, 0, g.z + Math.cos(a) * back);
      eye.y = Math.max(g.y + lerp(0.75, 2.35, k), floor(eye.x, eye.z) + 0.45);
      aim.set(g.x + Math.sin(this.hill.yaw) * 3 * k, g.y + lerp(1.75, 1.75, k), g.z + Math.cos(this.hill.yaw) * 3 * k);
      fov = lerp(52, 60, k);
      this.camYaw = this.hill.yaw;
      this.camY = g.y;
    } else if (this.phase === 'thrown' || (this.phase === 'over' && !horse.out)) {
      const { at } = this.fell;
      const a = Math.atan2(horse.at.x - at.x, horse.at.z - at.z);
      const h = Math.max(floor(at.x, at.z), at.y);
      const o = a + Math.PI - 0.5;
      eye.set(at.x + Math.sin(o) * 3.6, 0, at.z + Math.cos(o) * 3.6);
      eye.y = Math.max(h + 1.5, floor(eye.x, eye.z) + 0.6);
      aim.set(at.x + Math.sin(a) * 1.6, h + 1.05, at.z + Math.cos(a) * 1.6);
      fov = 52;
      ease = 1 - Math.exp(-5 * dt);
    } else {
      // The bow: the two of them, side on, against the sky.
      const a = this.hill.yaw - 0.95 + Math.min(this.phase === 'bow' ? this.t : this.t + 4, 14) * 0.03;
      eye.set(g.x + Math.sin(a) * 5.2, 0, g.z + Math.cos(a) * 5.2);
      eye.y = Math.max(g.y + 1.05, floor(eye.x, eye.z) + 0.5);
      aim.set(g.x + Math.sin(this.hill.yaw) * 0.7, g.y + 1.05, g.z + Math.cos(this.hill.yaw) * 0.7);
      fov = 50;
    }
    if (this.fresh || ease === 1) {
      this.near.copy(eye);
      this.at.copy(aim);
    } else {
      this.near.lerp(eye, ease);
      this.at.lerp(aim, ease);
    }
    this.fresh = false;
    position.copy(this.near);
    target.copy(this.at);
    ctx.camera.up.copy(UP).applyAxisAngle(v.subVectors(target, position).normalize(), this.roll);
    return nearer(fov, 0.12);
  }
  private near = new THREE.Vector3();
  private at = new THREE.Vector3();

  update(dt: number, st: GameState): void {
    this.hud.update(dt);
    this.turnSky(dt);
    const { horse, hill, gallop, run } = this;
    const { position } = st.player;
    this.look.update(dt, gallop.s, gallop.light ? run.lights.indexOf(gallop.light) : -1, position);
    if (this.active) return;
    const far = Math.hypot(position.x - hill.x, position.z - hill.z);
    // It is there when she looks up and gone when she looks again.
    if (!this.waiting && far > 28 && far < 230 && this.abroad()) {
      this.waiting = horse.out = true;
      horse.ridden = false;
      horse.speed = horse.lean = horse.fire = horse.bow = 0;
      horse.flying = false;
      horse.at.set(hill.x, this.deps.world.heightAt(hill.x, hill.z), hill.z);
      horse.yaw = hill.yaw;
    } else if (this.waiting && (far > 260 || !this.abroad())) {
      this.waiting = false;
      horse.cloud();
      horse.hide();
    }
    if (this.waiting) horse.eye = position;
  }

  private turnSky(dt: number): void {
    const { sky } = this;
    const { weather } = this.deps;
    if (!sky || !weather || sky.k >= 1) return;
    sky.k = Math.min(1, sky.k + dt / 2.6);
    weather.day = lerp(sky.from, sky.to, smooth(sky.k));
    if (sky.k < 1) return;
    if (sky.back) this.sky = null;
    else weather.day %= 1;
  }

  dispose(): void {
    this.hud.dispose();
    this.look.dispose();
  }
}
