/** The Lightkeepers' Field: Gaelic football and hurling practice. The core hands over the player and the camera while `active`. */
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, lerp, smooth } from '../core/math';
import type { Rng } from '../core/rng';
import type { Collider, Ctx, Gaa, GameState, Life, World } from '../core/types';
import { Supporters, type Hush } from './crowd';
import { DRILLS, type Drill } from './drills';
import { Ball, Flight, GOAL, MAKES, fly, type BallKind, type Touch } from './flight';
import { shareLink } from '../game/seed';
import { Hud } from './hud';
import { DOTS, Look } from './look';
import { Pitch } from './pitch';
import { LEAD, LIFT_AT, MEET, type Play, type Sport } from './play';
import { shareText, TODAY, todaysBalls, type TodayBall } from './today';
import { add, best, record, worth, type Result, type Tally } from './score';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  /** The element the on-screen score goes in. */
  screen: HTMLElement;
}

type Phase = 'ready' | 'load' | 'run' | 'flight' | 'after' | 'rest';

/** Seconds from an empty meter to a full one. */
const FILL = 1.05;
/** How far a full kick wanders to each side while it is held, radians. */
const SWAY = 0.05;
/** Held this long past full, the leg starts to shake. */
const STEADY = 0.45;
const REACT = { football: 0.2, sliotar: 0.17 };
/** 0 before a, 1 after b, gently between. */
const ease = (a: number, b: number, t: number) => smooth(clamp((t - a) / (b - a)));
const DEG = Math.PI / 180;

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const eye = new THREE.Vector3();

export function create(ctx: Ctx, deps: Deps): Gaa {
  return new Practice(ctx, deps);
}

class Practice implements Gaa {
  readonly object = new THREE.Group();
  readonly colliders: Collider[];
  active = false;

  private pitch: Pitch;
  private crowd: Supporters;
  private bodies: Collider[];
  private look: Look;
  private hud: Hud;
  private flight: Flight;
  private scout: Flight;
  private scoutBall = new Ball('football');
  private scoutLine: { x: number; y: number } | null = null;
  private pool = Array.from({ length: 10 }, () => new Ball('football'));
  private ball: Ball;
  private rng: Rng;
  private halfL: number;
  private halfW: number;
  private yaw: number;

  /** The sport on the menu, and the one being played: only today's ten makes them differ. */
  private side: Sport = 'football';
  private sport: Sport = 'football';
  private today: TodayBall[] | null = null;
  private pick: Record<Sport, number> = { football: 0, hurling: 0 };
  private drill: Drill = DRILLS.football[0];
  private phase: Phase = 'ready';
  /** Seconds in this phase. */
  private since = 0;
  private shot = 0;
  private results: Result[] = [];
  private tally: Tally = { goals: 0, points: 0 };
  private streak = 0;
  private outcome: Result | null = null;
  private grazed = false;
  /** Where the ball was struck from, and if that was beyond the arc. */
  private from = new THREE.Vector3();
  private far = false;

  /** Which way, in the field's frame: 0 is straight down it towards the main goal. */
  private aim = 0;
  private loft = 0.6;
  /** A held kick wanders a little, more the harder it is, so letting go is a matter of timing. */
  private sway = 0;
  private swayFrom = 0;
  private curl = 0;
  private power = 0;
  private over = 0;
  private playing: Play;
  private stand = new THREE.Vector3();
  private plant = new THREE.Vector3();
  private speed = new THREE.Vector3();
  private stride = 0;
  private breeze = 0;
  private veer = 0;
  /** The ball Bosun has gone after, and if he has it in his mouth yet. */
  private idle = false;
  private errand: { ball: Ball; at: THREE.Vector3; to: THREE.Vector3; got: boolean } | null = null;
  private save: { x: number; y: number; z: number } | null = null;
  private ballWorld = new THREE.Vector3();
  private device: Input['device'] | null = null;
  private wasHeld = true;

  private camAt = new THREE.Vector3();
  private camTo = new THREE.Vector3();
  private camFov = 52;
  private camNew = true;

  constructor(private ctx: Ctx, private deps: Deps) {
    const site = deps.world.sites.pitch!;
    this.halfL = site.length / 2;
    this.halfW = site.width / 2;
    this.yaw = site.yaw;
    this.object.name = 'gaa';
    this.object.position.copy(site.position);
    this.object.rotation.y = site.yaw;
    this.object.updateMatrixWorld();
    this.rng = ctx.rng('gaa');

    const fine = ctx.quality !== 'low';
    this.pitch = new Pitch(site, ctx.uniforms, fine);
    this.look = new Look(this.pool, fine, fine);
    this.crowd = new Supporters(ctx, site, deps.world, (l, out) => this.toWorld(l, out));
    this.object.add(this.pitch.object, this.look.object, this.crowd.object);
    this.hud = new Hud(deps.screen);
    this.bodies = Supporters.solids(site, !fine).map((c) => this.placed(c));
    this.colliders = [...this.pitch.solids.map((c) => this.placed(c)), ...this.bodies];
    this.crowded(false);

    const field = { halfLength: this.halfL, halfWidth: this.halfW, ground: (x: number, z: number) => this.ground(x, z) };
    this.flight = new Flight(field, (b, t) => this.touched(b, t));
    this.scout = new Flight(field, (_, t) => {
      if (t.what === 'line' && !this.scoutLine) this.scoutLine = t;
    });
    this.scoutBall.live = true;
    this.ball = this.pool[0];
    ctx.events.on('dog:pickup', () => this.errand && (this.errand.got = true));
    ctx.events.on('dog:drop', () => this.dropped());
    this.playing = { sport: 'football', move: 'address', t: 0, load: 0, power: 0, ball: new THREE.Vector3(), hold: new THREE.Vector3() };
    this.pitch.chalk(this.tally, 'Páirc an Phobail');
    void Promise.all([document.fonts?.load('italic 34px Fell'), document.fonts?.load("500 112px 'Alegreya Sans'")]).then(() => this.pitch.chalk(this.tally, 'Páirc an Phobail'), () => {});
  }

  /* ---------------------------------------------------------------- frames of reference */

  private placed(c: Collider): Collider {
    const p = v1.set(c.x, 0, c.z).applyMatrix4(this.object.matrixWorld);
    const y = this.object.position.y;
    return c.kind === 'box'
      ? { ...c, x: p.x, z: p.z, yaw: c.yaw + this.yaw, y0: c.y0 + y, y1: c.y1 + y }
      : { ...c, x: p.x, z: p.z, y0: c.y0 + y, y1: c.y1 + y };
  }
  private toWorld(l: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(l).applyMatrix4(this.object.matrixWorld);
  }
  private toField(w: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const x = w.x - this.object.position.x;
    const z = w.z - this.object.position.z;
    return out.set(x * c - z * s, w.y - this.object.position.y, x * s + z * c);
  }
  private ground(x: number, z: number): number {
    // Level inside; outside, whatever the island does.
    if (Math.abs(x) < this.halfW && Math.abs(z) < this.halfL) return 0;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const o = this.object.position;
    return this.deps.world.heightAt(o.x + x * c + z * s, o.z - x * s + z * c) - o.y;
  }

  /* ---------------------------------------------------------------- starting and stopping */

  prompt(position: THREE.Vector3): string | null {
    const p = this.toField(position, v1);
    if (Math.abs(p.x) > this.halfW + 4 || Math.abs(p.z) > this.halfL + 4) return null;
    return this.side === 'football' ? 'Kick a football' : 'Take up the hurley';
  }

  use(): void {
    this.enter(this.side, this.pick[this.side]);
  }
  begin(): void {
    this.enter('football', 0);
  }

  private enter(sport: Sport, drill: number): void {
    this.active = true;
    this.crowd.come();
    this.crowded(true);
    this.camNew = true;
    this.wasHeld = true;
    this.device = null;
    this.deps.state.player.flame = Math.min(this.deps.state.player.flame, 1);
    this.hud.show(true);
    this.choose(sport, drill);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.hud.show(false);
    this.look.show(0);
    this.look.endTrail();
    const p = this.deps.state.player;
    p.play = null;
    p.velocity.set(0, 0, 0);
    this.putAway();
    this.go('rest');
    this.errand = null;
    this.deps.life.command({ do: 'follow' });
  }

  /** Nobody bumps into people who are not there. */
  private crowded(yes: boolean): void {
    const y = this.object.position.y;
    for (const c of this.bodies) c.y1 = yes ? y + 1.7 : y - 1;
  }

  /** A ball that was never struck is put away. */
  private putAway(): void {
    if (this.phase === 'ready' || this.phase === 'load' || this.phase === 'run') this.ball.live = false;
  }

  private choose(sport: Sport, drill: number): void {
    this.putAway();
    const list = DRILLS[sport];
    this.side = this.sport = sport;
    this.pick[sport] = drill;
    this.today = drill >= list.length ? todaysBalls() : null;
    this.drill = this.today ? this.today[0].drill : list[drill];
    this.newRound();
    this.hud.tip('');
    this.device = null;
    this.guard();
    this.nextBall();
    this.hud.say(this.today ? TODAY : this.drill.name, 'note', 1.5);
  }

  private newRound(): void {
    this.hud.share(null);
    this.shot = 0;
    this.streak = 0;
    this.results = [];
    this.tally = { goals: 0, points: 0 };
    this.showScore();
  }

  private showScore(): void {
    const { spots } = this.drill;
    const top = best(this.drill.id);
    this.hud.score(top && spots.length ? `${this.drill.name} \u00b7 best ${top}` : this.drill.name, this.tally, this.results, spots.length);
    this.pitch.chalk(this.tally, this.drill.name);
  }

  /** Metres a ball is beyond the lines. */
  private beyond(b: Ball): number {
    return Math.max(Math.abs(b.position.x) - this.halfW, Math.abs(b.position.z) - this.halfL);
  }

  /** Sends Bosun for a ball that is lying about. */
  private fetch(b: Ball): void {
    // Not over the wall.
    if (this.errand || this.beyond(b) > 6) return;
    const p = this.deps.state.player;
    this.errand = { ball: b, at: this.toWorld(b.position, new THREE.Vector3()), to: p.position, got: false };
    this.deps.life.command({ do: 'fetch', ball: this.errand.at, to: this.errand.to });
  }
  private dropped(): void {
    if (!this.errand) return;
    const b = this.errand.ball;
    b.resting = false;
    b.velocity.set((this.rng() - 0.5) * 1.2, 0.6, (this.rng() - 0.5) * 1.2);
    this.errand = null;
    if (this.active) this.guard();
  }

  /** Bosun takes his place on the line. */
  private guard(): void {
    this.errand = null;
    this.idle = false;
    const at = this.toWorld(v1.set(0, 0, this.halfL - 0.7), new THREE.Vector3());
    this.deps.life.command({ do: 'guard', at, yaw: this.yaw + Math.PI, ball: this.ballWorld });
  }

  /* ---------------------------------------------------------------- one ball */

  private go(phase: Phase): void {
    this.phase = phase;
    this.since = 0;
  }

  private nextBall(): void {
    const set = this.today?.[this.shot];
    if (set) {
      this.sport = set.sport;
      this.drill = set.drill;
      this.showScore();
    }
    this.playing.sport = this.sport;
    const kind: BallKind = this.sport === 'football' ? 'football' : 'sliotar';
    // The oldest one lying about is picked up again.
    let next = (this.pool.indexOf(this.ball) + 1) % this.pool.length;
    if (this.pool[next] === this.errand?.ball) next = (next + 1) % this.pool.length;
    this.ball = this.pool[next];
    const b = this.ball;
    b.kind = kind;
    b.live = true;
    b.resting = true;
    b.netted = false;
    b.velocity.set(0, 0, 0);
    b.spin.set(0, 0, 0);
    b.turn.setFromEuler(new THREE.Euler(0.4, this.rng() * 6, 0.2));
    this.outcome = null;
    this.save = null;
    this.grazed = false;
    this.power = this.over = this.curl = 0;
    this.loft = this.drill.loft * DEG;
    const { spots } = this.drill;
    const p = this.deps.state.player;
    p.velocity.set(0, 0, 0);
    this.speed.set(0, 0, 0);
    if (spots.length) {
      const [x, out] = spots[this.shot % spots.length];
      b.position.set(Math.abs(x) === 1 && this.drill.strike === 'cut' ? x * (this.halfW - 0.1) : x, MAKES[kind].r, this.halfL - out);
      this.aim = Math.atan2(-b.position.x, out);
      this.footing();
      this.toWorld(this.stand, p.position);
      p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
      p.yaw = this.yaw + this.facing(0);
      this.playing.move = 'address';
      // A little more wind as the round goes on.
      this.breeze = this.drill.penalty ? 0 : (0.8 + this.rng() * 6.4) * (0.3 + 0.7 * Math.min(1, this.shot / 6));
    } else {
      this.toField(p.position, v1);
      if (Math.abs(v1.x) > this.halfW - 1 || v1.z > this.halfL - 9 || v1.z < -this.halfL + 2 || this.shot === 0) {
        p.position.copy(this.toWorld(v2.set(clamp(v1.x, -this.halfW + 6, this.halfW - 6), 0, clamp(v1.z, 0, this.halfL - 26)), v3));
        p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
      }
      this.toField(p.position, v1);
      this.aim = Math.atan2(-v1.x, this.halfL - v1.z);
      p.yaw = this.yaw + this.aim;
      this.playing.move = 'carry';
      this.breeze = this.rng() * 1.6;
    }
    this.veer = (this.rng() - 0.5) * 2.4;
    if (this.idle) this.guard();
    this.playing.t = 0;
    this.playing.load = 0;
    p.play = this.playing;
    p.grounded = true;
    p.mode = 'walk';
    p.riding = false;
    p.gesture = 'none';
    this.camNew ||= this.camAt.distanceTo(this.toWorld(b.position, v1)) > 30;
    this.look.endTrail();
    if (this.drill.penalty) this.ctx.events.emit('gaa:whistle', { position: this.toWorld(v1.set(3, 1.6, b.position.z + 2), v3) });
    this.go('ready');
  }

  /** Which way the body faces against the aim: square on to kick, side on to strike. */
  private facing(turned: number): number {
    if (this.sport === 'football') return this.aim - 0.3 * (1 - turned);
    return this.aim - (this.drill.strike === 'swing' ? 1.25 * turned : 1.3);
  }

  /** Where she waits, and where she is standing when she meets the ball. */
  private footing(): void {
    const b = this.ball.position;
    const [mx, , mz] = MEET[this.drill.strike];
    const yaw = this.facing(1);
    // Left is (cos, -sin) and forward (sin, cos) of the way she faces.
    this.plant.set(b.x - mx * Math.cos(yaw) - mz * Math.sin(yaw), 0, b.z + mx * Math.sin(yaw) - mz * Math.cos(yaw));
    if (this.drill.strike === 'kick') {
      this.stand.copy(this.plant);
      this.stand.x += -Math.sin(this.aim) * 1.75 + Math.cos(this.aim) * 0.75;
      this.stand.z += -Math.cos(this.aim) * 1.75 - Math.sin(this.aim) * 0.75;
    } else this.stand.copy(this.plant);
  }

  /** Speeds the ball leaves at, for the aim, loft and curl as they stand. */
  private launch(power: number, wander: number, outV: THREE.Vector3, outSpin: THREE.Vector3): void {
    const [slow, fast] = this.drill.speed;
    const s = lerp(slow, fast, power);
    const a = this.aim + this.sway + wander;
    const l = this.loft;
    outV.set(Math.sin(a) * Math.cos(l), Math.sin(l), Math.cos(a) * Math.cos(l)).multiplyScalar(s);
    const back = this.sport === 'football' ? 9 : 14;
    outSpin.set(-Math.cos(a) * back, -this.curl * (this.sport === 'football' ? 26 : 46), Math.sin(a) * back);
  }

  private strike(): void {
    const b = this.ball;
    const p = this.deps.state.player;
    const shaky = clamp((this.over - STEADY) / 1.2);
    const wander = (this.rng() - 0.5) * 2 * shaky * 0.13;
    if (!this.drill.spots.length) {
      // From wherever the hands or the hurley let it go.
      const [mx, my, mz] = MEET[this.drill.strike];
      this.toField(p.position, v1);
      const yaw = p.yaw - this.yaw;
      b.position.set(v1.x + mx * Math.cos(yaw) + mz * Math.sin(yaw), my, v1.z - mx * Math.sin(yaw) + mz * Math.cos(yaw));
    }
    this.launch(this.power, wander, b.velocity, b.spin);
    b.live = true;
    b.resting = false;
    this.from.copy(b.position);
    this.far = Math.hypot(b.position.x, this.halfL - b.position.z) >= 40;
    this.look.startTrail(b.position);
    this.toWorld(b.position, this.ballWorld);
    const { events } = this.ctx;
    if (this.sport === 'football') events.emit('gaa:kick', { position: this.ballWorld, power: this.power, from: this.drill.strike === 'kick' ? 'ground' : 'hands' });
    else events.emit('gaa:puck', { position: this.ballWorld, power: this.power });
    this.sendBosun();
    this.go('flight');
  }

  /** Works out where this one crosses the line, and sends Bosun after it if it is one he might reach. */
  private sendBosun(): void {
    if (this.errand) return;
    const s = this.scoutBall;
    s.kind = this.ball.kind;
    s.position.copy(this.ball.position);
    s.velocity.copy(this.ball.velocity);
    s.spin.copy(this.ball.spin);
    s.resting = s.netted = false;
    this.scout.wind.copy(this.flight.wind);
    this.scoutLine = null;
    let t = 0;
    const dt = 1 / 60;
    while (t < 4 && !this.scoutLine && !s.resting) {
      this.scout.update(s, dt);
      t += dt;
    }
    // A widened copy, since that is changed inside the callback.
    const line = this.scoutLine as { x: number; y: number } | null;
    if (!line || s.position.z < 0 || Math.abs(line.x) > GOAL.half + 0.8 || line.y > GOAL.bar + 0.4) return;
    const reach = 0.6 + Math.max(0, t - REACT[this.ball.kind]) * (this.ball.kind === 'football' ? 6.2 : 4.2);
    // From the spot he has to guess, and he is a dog.
    const fooled = this.drill.penalty && Math.abs(line.x) > 0.9 && this.rng() < 0.38;
    const x = clamp(fooled ? -line.x : line.x, -Math.min(reach, 2.7), Math.min(reach, 2.7));
    const y = clamp(line.y, 0.3, 1.55);
    const at = this.toWorld(v1.set(x, y, this.halfL - 0.45), new THREE.Vector3());
    this.deps.life.command({ do: 'dive', at, seconds: Math.max(0.18, t - 0.03) });
    if (!fooled && Math.hypot(x - line.x, y - line.y) < 0.37) this.save = { x: line.x, y: line.y, z: this.halfL - 0.5 };
  }

  private touched(b: Ball, t: Touch): void {
    const { events } = this.ctx;
    const position = this.toWorld(b.position, v3);
    if (t.what === 'bounce') events.emit('gaa:bounce', { position, speed: t.speed, ball: b.kind });
    else if (t.what === 'post') {
      events.emit('gaa:post', { position, speed: t.speed });
      if (b === this.ball) this.grazed = true;
    } else if (t.what === 'net') {
      events.emit('gaa:net', { position, speed: t.speed });
      this.pitch.hitNet(b.position.x, b.position.y, b.position.z, t.speed);
    } else if (t.what === 'line' && b === this.ball && this.phase === 'flight') {
      const between = Math.abs(t.x) < GOAL.half;
      const result: Result = !between ? 'wide' : t.y < GOAL.bar ? 'goal' : this.sport === 'football' && this.far ? 'two' : 'point';
      this.settle(result, t.end);
    }
  }

  private settle(result: Result, end: 1 | -1 = 1): void {
    this.outcome = result;
    const scored = worth(result) > 0;
    add(this.tally, result);
    this.results.push(result);
    this.streak = scored ? this.streak + 1 : 0;
    this.showScore();
    this.hud.shout(result, this.streak >= 3 && result !== 'goal' ? `${result === 'two' ? 'Two points' : 'Over the bar'}, ${this.streak} in a row` : undefined);
    if (scored) this.pitch.raise(result === 'goal' ? 'green' : result === 'two' ? 'orange' : 'white', end);
    this.toWorld(this.ball.position, v3);
    this.ctx.events.emit('gaa:score', { position: v3, kind: result === 'short' || result === 'post' ? 'wide' : result });
    this.playing.move = scored ? 'cheer' : 'rue';
    this.playing.t = 0;
    this.look.endTrail();
    this.go('after');
  }

  /* ---------------------------------------------------------------- every frame, while playing */

  play(dt: number, input: Input): void {
    const p = this.deps.state.player;
    if (input.device !== this.device) {
      this.device = input.device;
      this.hud.drills(this.side, [...DRILLS[this.side].map((d) => d.name), TODAY], this.pick[this.side], input.device);
    }
    const ask = this.hud.ask(input);
    if (ask === 'leave') {
      this.stop();
      return;
    }
    if (ask === 'swap') {
      const other = this.side === 'football' ? 'hurling' : 'football';
      this.choose(other, this.pick[other]);
    } else if (ask) this.choose(this.side, ask.drill < 0 ? (this.pick[this.side] + 1) % (DRILLS[this.side].length + 1) : ask.drill);

    this.since += dt;
    const held = input.useHeld;
    const press = held && !this.wasHeld;
    this.wasHeld = held;
    input.take('use');
    input.take('confirm');
    const roaming = !this.drill.spots.length;
    const { playing } = this;

    // Aim is free until boot meets ball.
    if (this.phase === 'ready' || this.phase === 'load') {
      const fineness = this.phase === 'load' || !roaming ? 0.55 : 1;
      this.aim += input.look.x * fineness;
      this.loft = clamp(this.loft + input.look.y * 0.6, 1 * DEG, 62 * DEG);
      if (!roaming) {
        // Side to side bends it, up and down lifts it.
        this.curl = damp(this.curl, input.move.x, 6, dt);
        this.loft = clamp(this.loft + input.move.y * 0.5 * dt, 1 * DEG, 62 * DEG);
        this.footing();
        this.toWorld(this.stand, p.position);
        p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
        p.yaw = this.yaw + this.facing(0);
      } else this.curl = this.phase === 'load' ? damp(this.curl, input.move.x, 6, dt) : 0;
    }
    if (roaming) this.run(dt, input);

    switch (this.phase) {
      case 'ready':
        playing.load = damp(playing.load, 0, 8, dt);
        playing.t += dt;
        this.sway = 0;
        if (press) {
          this.swayFrom = this.rng() * 6.28;
          this.go('load');
        }
        break;
      case 'load':
        this.power = Math.min(1, this.since / FILL);
        this.over = Math.max(0, this.since - FILL);
        playing.load = damp(playing.load, 1, 7, dt);
        this.sway = SWAY * (this.drill.penalty ? 0.6 : 1) * this.power * Math.sin(this.swayFrom + this.since * 4.4);
        playing.t += dt;
        if (!held) {
          this.power = Math.max(0.08, this.power);
          playing.move = this.drill.strike;
          playing.power = this.power;
          playing.t = -LEAD[this.drill.strike];
          this.go('run');
        }
        break;
      case 'run':
        playing.t += dt;
        this.approach(dt, playing.t);
        if (playing.t >= 0) this.strike();
        break;
      case 'flight':
        playing.t += dt;
        this.follow(dt);
        this.watch();
        break;
      case 'after':
        playing.t += dt;
        this.follow(dt);
        // A keen player can have the next one at once.
        if (this.outcome === 'goal' && this.since > 0.9 && !this.idle) {
          // Beaten, and he wants the whole island to know.
          this.idle = true;
          this.deps.life.command({ do: 'howl' });
        }
        if (this.since > (this.outcome === 'goal' ? 3.6 : 2.2) || (press && this.since > 0.7)) this.moveOn();
        break;
      case 'rest':
        if ((this.since > 5 && !this.today) || (press && this.since > 0.8)) {
          this.newRound();
          this.guard();
          this.nextBall();
        }
        break;
    }
    this.guide();
    this.tips();
    this.hud.clear(this.phase !== 'ready' && this.phase !== 'rest');
    this.hud.power(this.phase === 'load' ? this.power : 0, this.over > STEADY);
    this.hud.wind(Math.hypot(this.flight.wind.x, this.flight.wind.z), this.aim - Math.atan2(this.flight.wind.x, this.flight.wind.z));
  }

  private moveOn(): void {
    this.shot += 1;
    const { spots, id } = this.drill;
    if (spots.length && this.shot >= spots.length) {
      const total = this.tally.goals * 3 + this.tally.points;
      const good = this.results.filter((r) => worth(r) > 0).length;
      const beaten = record(id, total);
      this.hud.say(`${good} from ${spots.length}${beaten ? ', your best yet' : ''}`, 'note', 4.6);
      this.showScore();
      this.hud.share(this.today ? shareText(this.results, this.tally, shareLink(this.ctx.seed)) : null);
      this.playing.move = good * 2 >= spots.length ? 'cheer' : 'rue';
      this.playing.t = 0;
      this.go('rest');
      this.fetch(this.ball);
      return;
    }
    const last = this.ball;
    this.nextBall();
    // Running about there is no hurry, so he brings it back.
    if (!spots.length && this.outcome === null && last.live) this.fetch(last);
  }

  /** Short, deep misses, blocks and balls that never come down. */
  private watch(): void {
    const b = this.ball;
    if (this.save && b.position.z >= this.save.z - 0.25) {
      this.save = null;
      // Off his chest and away to the side.
      b.velocity.z *= -0.32;
      b.velocity.x = b.velocity.x * 0.3 + (b.position.x >= 0 ? 1 : -1) * (1.5 + this.rng() * 2);
      b.velocity.y = 1.5 + this.rng() * 1.5;
      this.toWorld(b.position, v3);
      this.ctx.events.emit('gaa:catch', { position: v3 });
      this.settle('saved');
      return;
    }
    if (this.beyond(b) > 14) {
      this.settle('wide');
      return;
    }
    const spent = b.resting || (b.position.y < 0.3 && b.velocity.length() < 1.2);
    if (spent || this.since > 8) this.settle(this.grazed ? 'post' : 'short');
  }

  /** The last steps in to the ball. */
  private approach(dt: number, t: number): void {
    const p = this.deps.state.player;
    const { strike } = this.drill;
    if (strike !== 'kick') {
      if (this.drill.spots.length) p.velocity.set(0, 0, 0);
      p.yaw = dampAngle(p.yaw, this.yaw + this.facing(1), 12, dt);
      return;
    }
    const lead = LEAD.kick;
    // Gathering pace, then steadying into the plant of the foot.
    const at = (u: number, out: THREE.Vector3) => out.lerpVectors(this.stand, this.plant, u * (0.25 + u * (1.68 - u * 0.93)));
    at(clamp((t + lead) / lead), v1);
    at(clamp((t + lead - dt) / lead), v2);
    this.speed.subVectors(v1, v2).divideScalar(Math.max(dt, 1e-3));
    this.toWorld(v1, p.position);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
    p.velocity.copy(this.speed).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw);
    p.yaw = this.yaw + this.facing(smooth((t + lead) / lead));
    this.steps(dt);
  }

  /** Carried on by the kick, then standing to watch it. */
  private follow(dt: number): void {
    if (!this.drill.spots.length) return;
    const p = this.deps.state.player;
    const k = Math.exp(-dt * (this.drill.strike === 'kick' ? 5.5 : 20));
    p.velocity.multiplyScalar(k);
    p.position.addScaledVector(p.velocity, dt);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
    this.steps(dt);
    if (this.sport === 'hurling' && this.playing.move !== this.drill.strike) p.yaw = dampAngle(p.yaw, this.yaw + this.aim - 0.35, 3, dt);
  }

  /** Running with the ball. */
  private run(dt: number, input: Input): void {
    const p = this.deps.state.player;
    const { x: mx, y: my } = input.move;
    const free = this.phase === 'ready';
    const amount = Math.min(1, Math.hypot(mx, my));
    const a = this.yaw + this.aim;
    const s = Math.sin(a);
    const c = Math.cos(a);
    const wx = s * my - c * mx;
    const wz = c * my + s * mx;
    const loading = this.phase === 'load';
    const pace = free ? (input.run ? 6.9 : 4.7) : loading ? 2.6 : this.phase === 'run' ? 1.7 : this.phase === 'after' ? 3 : 1.2;
    p.velocity.x = damp(p.velocity.x, wx * pace, 8, dt);
    p.velocity.z = damp(p.velocity.z, wz * pace, 8, dt);
    if (loading) p.yaw = dampAngle(p.yaw, this.yaw + this.facing(0.35), 9, dt);
    else if (this.phase !== 'run' && this.phase !== 'flight' && amount > 0.08) p.yaw = dampAngle(p.yaw, Math.atan2(wx, wz), 10, dt);
    p.position.addScaledVector(p.velocity, dt);
    this.deps.colliders.resolve(p.position, 0.36, 1.7, 0.55);
    this.toField(p.position, v1);
    v1.x = clamp(v1.x, -this.halfW - 1.5, this.halfW + 1.5);
    v1.z = clamp(v1.z, -this.halfL + 1, this.halfL - 4);
    v1.y = 0;
    this.toWorld(v1, p.position);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
    this.steps(dt);
  }

  private steps(dt: number): void {
    const p = this.deps.state.player;
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    if (speed < 0.6) {
      this.stride = 0.6;
      return;
    }
    this.stride += (speed * dt) / (1.15 + speed * 0.13);
    if (this.stride < 1) return;
    this.stride -= 1;
    this.ctx.events.emit('player:step', { position: p.position, surface: 'grass', speed });
  }

  /** Dots along the first part of the flight. The wind is left out: judging that is the player's job. */
  private guide(): void {
    const on = this.phase === 'load' || (this.phase === 'ready' && this.drill.spots.length > 0);
    if (!on) {
      this.look.show(0);
      return;
    }
    const power = this.phase === 'load' ? this.power : this.drill.par;
    const p = v1;
    const v = v2;
    if (this.drill.spots.length) p.copy(this.ball.position);
    else {
      this.toField(this.deps.state.player.position, p);
      p.set(p.x + Math.sin(this.aim) * 0.5, MEET[this.drill.strike][1], p.z + Math.cos(this.aim) * 0.5);
    }
    this.launch(power, 0, v, v3);
    const make = MAKES[this.sport === 'football' ? 'football' : 'sliotar'];
    const path = this.look.path;
    const dt = this.drill.penalty ? 0.0065 : 0.0125;
    for (let i = 0; i < DOTS; i++) {
      path.setXYZ(i, p.x, Math.max(0.04, p.y), p.z);
      for (let k = 0; k < 3; k++) fly(p, v, v3, make, null, dt);
    }
    this.look.show(this.phase === 'load' ? 1 : 0.5);
  }

  private tips(): void {
    const key = this.device === 'touch' ? '' : this.device === 'gamepad' ? '<kbd>X</kbd> ' : '<kbd>E</kbd> or the mouse button, ';
    let text = '';
    if (this.phase === 'ready' && this.results.length < 2) {
      if (this.device === 'touch') text = this.results.length ? 'Drag right to aim, left to bend it' : 'Hold the round button, then let go';
      else if (this.results.length) text = this.drill.spots.length ? 'Look to aim. <kbd>A</kbd><kbd>D</kbd> bend the ball' : this.drill.tip;
      else text = `Hold ${key}then let go`;
      if (!this.results.length) text = `${this.drill.tip} ${text}`;
    }
    this.hud.tip(text);
  }

  /* ---------------------------------------------------------------- every frame, playing or not */

  private quiet = 0;
  update(dt: number, state: GameState): void {
    const { player } = state;
    // A goal is worth lingering over.
    if (this.outcome === 'goal' && this.phase === 'after' && this.active) dt *= lerp(0.24, 1, ease(0.45, 1.0, this.since));
    const away = Math.hypot(player.position.x - this.object.position.x, player.position.z - this.object.position.z);
    this.object.visible = this.active || away < 900;
    if (!this.object.visible) return;
    this.hud.update(dt);

    // The island's own wind, and a little of the field's.
    const w = state.wind;
    const base = Math.hypot(w.x, w.z);
    const set = this.active ? this.today?.[this.shot] : undefined;
    const way = set ? set.way : (base > 0.01 ? Math.atan2(w.x, w.z) : 2) - this.yaw + this.veer;
    const speed = set ? set.wind : Math.min(8, base * 3.2 + this.breeze) * (0.85 + 0.3 * state.gust);
    this.flight.wind.set(Math.sin(way) * speed, 0, Math.cos(way) * speed);

    const b = this.ball;
    if (this.active) {
      const { playing } = this;
      const roaming = !this.drill.spots.length;
      if (this.phase === 'ready' || this.phase === 'load' || this.phase === 'run') this.held(playing, b, roaming);
      this.toWorld(b.position, this.ballWorld);
      playing.ball.copy(this.ballWorld);
    }
    const { errand } = this;
    if (errand) {
      if (errand.got) {
        this.deps.life.dogMouth?.(errand.at);
        this.toField(errand.at, errand.ball.position);
        errand.ball.velocity.set(0, 0, 0);
        errand.ball.resting = true;
      } else if (this.beyond(errand.ball) > 6.4) this.guard();
      else this.toWorld(errand.ball.position, errand.at);
    }
    // Others may still be rolling.
    let rolling = false;
    for (const o of this.pool) {
      if (!o.live || o.resting) continue;
      this.flight.update(o, dt);
      // Over the wall and away down the hill.
      if (this.beyond(o) > 34 && o !== b) o.live = false;
      rolling = true;
    }
    this.quiet = rolling || this.active ? 0 : this.quiet + dt;
    this.pitch.update(dt, away < 420);
    const hush: Hush = !this.active ? 'easy' : this.phase === 'run' || (this.phase === 'load' && this.power > 0.15) ? 'still' : this.phase === 'flight' || this.phase === 'after' ? 'watch' : 'easy';
    // Between games they watch her, wherever she goes.
    if (!this.active) this.toField(player.position, v2);
    this.crowd.update(dt, away, this.active, hush, this.active && this.phase === 'after' ? this.outcome : null, this.since, this.active ? b.position : v2);
    if (!this.crowd.here) this.crowded(false);
    if (this.quiet > 3) return;
    this.toField(this.ctx.camera.position, eye);
    this.boots();
    this.look.update(dt, this.active || rolling ? b : null, eye, this.ctx.renderer.domElement.height, this.ground(b.position.x, b.position.z));
  }

  private toes: THREE.Object3D[] | null = null;
  /** Shade under each boot. */
  private boots(): void {
    this.toes ??= ['toeL', 'toeR'].map((n) => this.deps.life.object?.getObjectByName(n)).filter((o) => o !== undefined);
    this.toes.forEach((toe, i) => {
      this.toField(toe.getWorldPosition(v1), v2);
      const h = Math.max(0, v2.y - 0.04);
      const s = Math.sin(this.deps.state.player.yaw - this.yaw) * 0.05;
      const c = Math.cos(this.deps.state.player.yaw - this.yaw) * 0.05;
      this.look.shade(i + 1, v2.x - s, 0, v2.z - c, 0.17 + h * 0.2, this.active ? 0.6 * Math.exp(-h * 7) : 0);
    });
  }

  /** The ball before it is struck: at her feet, in her hands, on the hurley, or in the air on its way to being hit. */
  private held(playing: Play, b: Ball, roaming: boolean): void {
    const { strike } = this.drill;
    const t = playing.t;
    const p = this.deps.state.player;
    if (roaming && this.phase !== 'run') {
      this.toField(playing.hold, b.position);
      if (playing.hold.lengthSq() === 0) this.toField(p.position, b.position).y += 1.1;
      this.from.copy(b.position);
      const v = Math.hypot(p.velocity.x, p.velocity.z);
      b.spin.set(0, 0, 0);
      if (v > 1) b.turn.premultiply(DQ.setFromAxisAngle(v1.set(1, 0, 0), v * 0.004));
      return;
    }
    if (this.phase !== 'run') return;
    const [mx, my, mz] = MEET[strike];
    if (strike === 'punt' || strike === 'swing') {
      // Dropped to the boot, or tossed up for the hurley: a falling body that arrives exactly when it is met.
      const yaw = p.yaw - this.yaw;
      this.toField(p.position, v1);
      v2.set(v1.x + mx * Math.cos(yaw) + mz * Math.sin(yaw), my, v1.z - mx * Math.sin(yaw) + mz * Math.cos(yaw));
      const air = strike === 'punt' ? 0.2 : 0.4;
      if (t < -air) {
        this.toField(playing.hold, b.position);
        this.from.copy(b.position);
        return;
      }
      const k = (t + air) / air;
      b.position.lerpVectors(this.from, v2, k);
      const rise = strike === 'punt' ? 0.25 : 0.5;
      b.position.y = this.from.y + (v2.y - this.from.y) * k + rise * 4 * air * k * (1 - k);
    } else if (strike === 'lift') {
      if (t < -LIFT_AT) return;
      const k = (t + LIFT_AT) / LIFT_AT;
      const r = MAKES[b.kind].r;
      b.position.y = r + (my - r) * k + 0.5 * GRAVITY_LIFT * LIFT_AT * LIFT_AT * k * (1 - k);
      b.spin.set(-6, 0, 0);
    }
  }

  /* ---------------------------------------------------------------- the view */

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const b = this.ball.position;
    const s = Math.sin(this.aim);
    const c = Math.cos(this.aim);
    const at = v1;
    const to = v2;
    let fov = 50;
    let quick = 7;
    const p = this.toField(this.deps.state.player.position, v3);
    const narrow = this.ctx.camera.aspect < 1 ? 1.25 : 1;
    const roaming = !this.drill.spots.length;
    const watching = this.phase === 'flight' || this.phase === 'after';
    if (!watching) {
      const back = (roaming ? 4.9 : this.drill.strike === 'kick' ? 7.1 : 6.2) * narrow;
      const o = roaming || this.phase === 'rest' ? p : b;
      const right = roaming ? 0.75 : this.sport === 'football' ? 0.35 : 0.9;
      const up = this.drill.penalty ? 2.0 : 2.4;
      at.set(o.x - s * back - c * right, up, o.z - c * back + s * right);
      const look = 0.75 + Math.sin(this.loft) * 2.1;
      to.set(o.x + s * 13 - c * right * 0.4, look, o.z + c * 13 + s * right * 0.4);
      fov = this.phase === 'load' ? 46 : 51;
      quick = roaming ? 12 : 8;
      if (this.phase === 'rest') quick = 3;
    } else if (this.outcome === 'goal') {
      // In close behind the goalkeeper's shoulder to see the net jump, then back for the flag.
      const near = 1 - ease(1.3, 2.2, this.since);
      const side = b.x > 0 ? -1 : 1;
      at.set(b.x * 0.5 + side * lerp(1, 2.6, near), lerp(2.6, 1.25, near), this.halfL - lerp(17, 6.2, near));
      to.set(b.x * lerp(0.2, 0.85, near), lerp(2.2, 1.1, near), this.halfL + 0.8);
      fov = lerp(44, 46, near);
      quick = near > 0.5 ? 9 : 3;
    } else {
      // Behind the ball at first, then going with it part of the way.
      const f = this.from;
      const gone = clamp(Math.hypot(b.x - f.x, b.z - f.z) / 60);
      const back = 5.2 * narrow - gone * 17;
      at.set(f.x - s * back - c * 0.6, 2.2 + gone * 2.2, f.z - c * back + s * 0.6);
      const goal = this.halfL * (b.z > f.z - 1 ? 1 : -1);
      at.z = Math.min(at.z, this.halfL - 9);
      if (this.outcome && worth(this.outcome) > 0) to.set(0, 2.7, goal);
      else if (this.outcome === 'saved') to.set(b.x * 0.6, 1.1, this.halfL - 1);
      else to.copy(b).setY(Math.max(0.8, b.y));
      const d = at.distanceTo(to);
      fov = clamp((2 * Math.atan(7.5 / Math.max(6, d))) / DEG, 24, 50) + (this.outcome ? 0 : 6);
      quick = 4.5;
    }
    const k = this.camNew ? 1 : 1 - Math.exp(-quick * dt);
    this.camNew = false;
    this.toWorld(at, position);
    this.camAt.lerp(position, k);
    this.toWorld(to, target);
    this.camTo.lerp(target, watching ? 1 - Math.exp(-11 * dt) : k);
    this.camFov += (fov - this.camFov) * (1 - Math.exp(-4 * dt));
    position.copy(this.camAt);
    target.copy(this.camTo);
    return this.camFov;
  }

  dispose(): void {
    this.hud.dispose();
    this.look.dispose();
    this.pitch.dispose();
    this.crowd.dispose();
    this.object.removeFromParent();
  }
}

const DQ = new THREE.Quaternion();
const GRAVITY_LIFT = 9.81;
