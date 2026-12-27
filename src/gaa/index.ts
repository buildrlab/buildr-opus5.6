/** The Lightkeepers' Field: Gaelic football and hurling practice. The core hands over the player and the camera while `active`. */
import { even } from '../game/form';
import { Kind, Still } from '../pastime/kind';
import { across, keepIn, nearer } from '../pastime/small';
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, lerp, smooth } from '../core/math';
import type { Rng } from '../core/rng';
import type { Collider, Ctx, Gaa, GameEvents, GameState, Life, World } from '../core/types';
import { Supporters, type Hush, type Taker } from './crowd';
import { CALM, GOAL as GREAT, SCORED, buzz } from '../pastime/feel';
import { Finish, type Ending } from '../pastime/finish';
import { DRILLS, MATCH, ROAMING, SHOOT_OUT, THREES, type Drill } from './drills';
import { Games } from './games';
import { Dive, Duel, RUN_UP, plan, type Shot } from './duel';
import { Ball, Flight, GOAL, MAKES, fly, type BallKind, type Touch } from './flight';
import { shareLink } from '../game/seed';
import { Hud } from './hud';
import { DOTS, Look } from './look';
import { pointer } from './astray';
import { Fresh, JOG } from './jog';
import { Banter, FINGERTIP, KEEP, NEARLY, Reach, SHOTS } from './keep';
import { FullMatch, HALF } from './full';
import { LENGTH, OUT, Match } from './match';
import { Pitch } from './pitch';
import { LEAD, LIFT_AT, MEET, type Play, type Sport } from './play';
import { Tape, lowCamera, type Pose } from './replay';
import { Moment } from '../pastime/after';
import type { Rival } from '../alley/rival';
import { LEADER, Squad } from './squad';
import { shareText, todayKey, TODAY, todaysBalls, type TodayBall } from './today';
import { add, best, keepMatch, lastMatch, record, worth, type Result, type Tally } from './score';
import { Way } from './way';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  /** The element the on-screen score goes in. */
  screen: HTMLElement;
}

/** game is three-a-side, which looks after itself. face and shot are an islander's: coming in to the ball, and the ball on its way to her. */
type Phase = 'ready' | 'load' | 'run' | 'flight' | 'after' | 'rest' | 'face' | 'shot' | 'game';

/** Seconds from an empty meter to a full one. */
const FILL = 1.05;
/** How far a full kick wanders to each side while it is held, radians. The ring on the goal wanders with it. */
const SWAY = 0.038;
/** Held this long past full, the leg starts to shake. */
const STEADY = 0.45;
const REACT = { football: 0.2, sliotar: 0.17 };
/** 0 before a, 1 after b, gently between. */
const ease = (a: number, b: number, t: number) => smooth(clamp((t - a) / (b - a)));
const DEG = Math.PI / 180;
/** Time runs this much slower while a ball is on its way to her, so there is time to see it. */
const SLOW = 0.62;
/** The meter is this many strengths across, and what each of them would do. */
const BINS = 24;
const PAINT: Record<Result, string> = { goal: '#21a85a', point: '#ffc83d', two: '#f58a2a', wide: 'transparent', short: 'transparent', saved: 'transparent', post: 'transparent' };
const HARDER = `linear-gradient(90deg, transparent 22%, ${PAINT.goal} 60%)`;
/** For each level: how much of the wind and the sway she gets, how often Bosun goes the wrong way for a penalty, and how hard they shoot at her. */
const WIND = [0.3, 0.7, 1, 1.3];
const WANDER = [0.35, 0.7, 1, 3.8];
/** A hurley strike goes further for the same turn, and a cut further still, so the most sway is less for them. */
const STILL: Partial<Record<string, number>> = { lift: 0.9, swing: 0.9, cut: 0.7 };
const FOOLED = [0.7, 0.58, 0.5, 0.4];
/** Her own side, on the board. */
const HOME = 'Inishfan';
/** Nobody here says the name of the next island. */
const AWAY = 'Visitors';
const HARD = [0.8, 0.9, 1, 1.07];
/** At the strike everything all but stops for an instant, so that it lands. Seconds at full power, and how slow. */
const JOLT = 0.07;
const HELD = 0.1;
/** The arrow keys and the thumb stick move the ring this fast across the goal, metres a second: at first, and once held. */
const CREEP = [1.3, 4.6];

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const eye = new THREE.Vector3();
const t1 = new THREE.Vector3();
const t2 = new THREE.Vector3();
const t3 = new THREE.Vector3();
const t4 = new THREE.Vector3();
const t5 = new THREE.Vector3();
const t6 = new THREE.Vector3();
const t7 = new THREE.Vector3();

export function create(ctx: Ctx, deps: Deps): Gaa {
  return new Practice(ctx, deps);
}

class Practice implements Gaa {
  readonly object = new THREE.Group();
  readonly colliders: Collider[];
  active = false;

  private pitch: Pitch;
  private crowd: Supporters;
  /** What the wall was last heard to be doing. */
  private heard: Hush | null = null;
  private bodies: Collider[];
  private look: Look;
  private hud: Hud;
  private flight: Flight;
  private scout: Flight;
  private scoutBall = new Ball('football');
  private scoutLine: { x: number; y: number } | null = null;
  private scoutPost = false;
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
  /** For a penalty: the spot in the goal she has picked, metres left of the middle and up from the grass. */
  private want = { x: 0, y: 0.9 };
  /** Where the ball will go if it is struck now, and what that would be worth. Drawn as a ring. */
  private mark = { x: 0, y: 0, z: 0, result: 'short' as Result };
  private hands = { x: 0, y: 0, z: 0, result: 'point' as Result };
  private keyed = 0;
  private lookIdle = 9;
  private turnTo: number | null = null;
  /** The sides of her last penalties, which Bosun remembers. */
  private sides: number[] = [];
  /** A held kick wanders a little, more the harder it is, so letting go is a matter of timing. */
  private sway = 0;
  private swayFrom = 0;
  private curl = 0;
  private power = 0;
  private over = 0;
  private playing: Play;
  private way = new Way();
  private games: Games;
  private finish: Finish;
  /** How hard this round is, 0 to 3. */
  private level = 0;
  /** What will be on the card at the end, once there has been a moment to look round. */
  private card: Ending | null = null;
  /** What each strength on the meter would do from here, which is being looked at now, and the stretch of it that is good. */
  private bins: Result[] = Array<Result>(BINS).fill('wide');
  private bin = 0;
  private good = { from: 0, to: 0 };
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
  /** The shoot-out, if there is one on. */
  private duel: Duel | null = null;
  /** Three-a-side, if that is on. */
  private match: Match | null = null;
  /** The match against the next island, and the people in it. */
  private full: FullMatch | null = null;
  private squad: Squad | null = null;
  /** Her and the leader of the others, when it is over. */
  private after: Moment;
  private leader: Rival | null = null;
  /** Whichever of the two is on. */
  private get game(): Match | FullMatch | null {
    return this.full ?? this.match;
  }
  private jolt = 0;
  /** How far the view is still jarred by a strike, 0..1. */
  private punch = 0;
  private tape = new Tape();
  /** A goal being shown again: where in the tape, and what happens afterwards. */
  private show: (NonNullable<ReturnType<Tape['cue']>> & { at: number; rate: number; flagged: boolean; netted: boolean; kickSeen: boolean; kicked: THREE.Vector3; cross: THREE.Vector3; over: boolean; then: () => void }) | null = null;
  private shown = 0;
  private pose: Pose = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0 };
  private shotAt: Shot | null = null;
  private dive = new Dive();
  private taker: Taker = { t: -9, spot: new THREE.Vector3(), glance: 0, hips: 0, ash: false, after: null, glad: false };
  /** Keep goal: where her hands will go, whether the last save was only just, and what Gráinne says. */
  private reach = new Reach();
  private tipped = false;
  private verdict = '';
  private dives = 0;
  private banter = new Banter();
  private firstUp = 0;
  private swipe = 0;
  private ballWorld = new THREE.Vector3();
  private device: Input['device'] | null = null;
  private wasHeld = true;
  private eager = false;
  private still = new Still();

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
    this.crowd = new Supporters(ctx, site, deps.world, (l, out) => this.toWorld(l, out), site.yaw);
    this.object.add(this.pitch.object, this.look.object, this.crowd.object);
    this.hud = new Hud(deps.screen);
    this.games = new Games(this.hud.root, this.way);
    this.finish = new Finish(this.hud.root);
    this.after = new Moment(deps.state, deps.world, deps.life);
    this.bodies = Supporters.solids(site, !fine).map((c) => this.placed(c));
    this.colliders = [...this.pitch.solids.map((c) => this.placed(c)), ...this.bodies];
    this.crowded(false);

    const field = { halfLength: this.halfL, halfWidth: this.halfW, ground: (x: number, z: number) => this.ground(x, z) };
    this.flight = new Flight(field, (b, t) => this.touched(b, t));
    this.scout = new Flight(field, (_, t) => {
      if (t.what === 'line' && !this.scoutLine) this.scoutLine = t;
      else if (t.what === 'post') this.scoutPost = true;
    });
    this.scoutBall.live = true;
    this.ball = this.pool[0];
    ctx.events.on('dog:pickup', () => this.errand && (this.errand.got = true));
    ctx.events.on('dog:drop', () => this.dropped());
    this.playing = { sport: 'football', move: 'address', t: 0, load: 0, power: 0, ball: new THREE.Vector3(), hold: new THREE.Vector3() };
    this.idleBoard();
    void Promise.all([document.fonts?.load('italic 34px Fell'), document.fonts?.load("500 112px 'Alegreya Sans'")]).then(() => this.idleBoard(), () => {});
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
  get manual(): string {
    return this.game ? 'match' : 'pitch';
  }

  begin(how?: string): void {
    this.enter('football', how === 'ten' ? DRILLS.football.length : how === MATCH ? DRILLS.football.findIndex((d) => d.id === MATCH) : 0);
  }

  private enter(sport: Sport, drill: number): void {
    this.active = true;
    this.crowd.come();
    this.crowded(true);
    this.camNew = true;
    this.paraded = false;
    this.wasHeld = true;
    this.device = null;
    this.deps.state.player.flame = Math.min(this.deps.state.player.flame, 1);
    this.hud.show(true);
    this.choose(sport, drill);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.jolt = this.punch = 0;
    this.deps.state.slow = undefined;
    this.endShow();
    this.hud.show(false);
    this.hud.cue.show('', 'touch');
    this.hud.point(0);
    this.games.show(null);
    this.look.show(0);
    this.look.ring(this.mark, 0);
    this.pitch.veil(false);
    this.look.endTrail();
    const p = this.deps.state.player;
    p.play = null;
    this.playing.lean = 0;
    this.duel = null;
    this.endMatch();
    this.crowd.callBack();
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
    if (this.phase === 'ready' || this.phase === 'load' || this.phase === 'run' || (this.phase === 'game' && this.ball.resting)) this.ball.live = false;
  }

  private choose(sport: Sport, drill: number): void {
    this.putAway();
    const list = DRILLS[sport];
    this.side = this.sport = sport;
    this.pick[sport] = drill;
    this.today = drill >= list.length ? todaysBalls() : null;
    this.drill = this.today ? this.today[0].drill : list[drill];
    this.hud.tip('');
    this.startRound();
    this.hud.say(this.today ? `${TODAY}\nThe same for everyone` : `${this.drill.name}\n${this.drill.brief}`, 'note', 2.4);
  }

  /** The same again, from the first ball. */
  private startRound(): void {
    this.newRound();
    if (this.drill.id.endsWith(THREES)) this.startMatch();
    else if (this.drill.id === MATCH) this.startFull();
    else {
      this.guard();
      this.nextBall();
    }
  }

  /** What this round is kept under. */
  private get id(): string {
    return this.today ? 'ten' : this.drill.id;
  }
  /** Balls in the round. */
  private get balls(): number {
    return this.drill.spots.length || ROAMING;
  }

  /** The card at the end. `score` is what its shells go by, unless they are given. */
  private conclude(e: Omit<Ending, 'shells' | 'next'>, score: number, earned = this.way.earned(this.id, score), proper?: { score: number; note: string }): void {
    const { way, id } = this;
    way.done(id, earned);
    // Today's ten is out of a hundred, for Pattern Day and for friends. The rest are only for the shells.
    if (proper) this.ctx.events.emit('sport:result', { id: 'pitch', ...proper });
    else if (!this.today) this.ctx.events.emit('sport:done', { id: 'pitch', score: [0, 34, 67, 100][earned] });
    const list = DRILLS[this.side];
    const next = way.next(id, list.map((d) => d.id));
    this.card = { ...e, shells: earned, next: list.find((d) => d.id === next)!.name };
  }

  /** The most useful thing to say about how it went. */
  private advice(score: number): string {
    const { results } = this;
    const n = (r: Result) => results.filter((q) => q === r).length;
    const aims = this.way.aims(this.id);
    const next = aims?.find((a) => a > score);
    const worst = Math.max(n('short'), n('wide') + n('post'), n('saved'));
    if (worst > results.length * 0.3) {
      if (worst === n('saved')) return this.drill.penalty ? 'Pick a corner, low and hard, and not the same one twice.' : 'Bosun saves the low ones. Let go in the gold and it goes over him.';
      if (worst === n('short')) return 'A lot fell short. Hold it longer, until the marker is in the colour.';
      return 'A lot went wide. Aim into the wind until the ring is between the posts.';
    }
    if (next) return `${next} points gets the next shell.${this.level > 1 ? '' : ' Green goals are worth 3.'}`;
    return 'Three shells. Next time there will be more wind.';
  }

  /** Owed to her after going badly at this one, 0 to 3. */
  private get help(): number {
    return even.on || this.today ? 0 : this.way.help(this.id);
  }
  /** Five at her, one after another. */
  private get minding(): boolean {
    return this.drill.id.endsWith(KEEP);
  }
  /** Somebody else is on the ball and she is between the posts. */
  private get inGoal(): boolean {
    return this.duel ? this.duel.away : this.minding;
  }

  private newRound(): void {
    this.level = this.today ? 2 : this.way.level(this.drill.id);
    this.card = null;
    this.finish.show(null);
    this.endShow();
    this.shown = 0;
    this.endMatch();
    this.crowd.callBack();
    this.playing.lean = 0;
    this.duel = this.drill.id === SHOOT_OUT ? new Duel() : null;
    if (this.duel || this.minding) this.firstUp = Math.floor(this.rng() * 20);
    this.ending = 0;
    this.dives = 0;
    this.verdict = '';
    this.shot = 0;
    this.streak = 0;
    this.results = [];
    this.tally = { goals: 0, points: 0 };
    this.showScore();
  }

  /** What there is to play for, and how far there is to go. */
  private target(): void {
    const { hud, way } = this;
    if (this.duel) hud.goal(null, 'Score more than the islanders');
    else if (this.drill.id.endsWith(THREES) || this.drill.id === MATCH) hud.goal(null, '');
    else {
      const aims = way.aims(this.id)!;
      const score = this.minding ? this.results.filter((r) => r !== 'goal').length : this.tally.goals * 3 + this.tally.points;
      const next = aims.find((a) => a > score);
      const left = next ? next - score : 0;
      hud.goal(way.earned(this.id, score), !next ? 'All three!' : this.minding ? `${left} more ${left === 1 ? 'save' : 'saves'}` : `${left} more ${left === 1 ? 'point' : 'points'}`);
    }
  }

  private showScore(): void {
    this.target();
    if (this.duel) {
      this.hud.duel(this.duel.hers, this.duel.theirs);
      this.pitch.chalk({ goals: this.duel.score[0], points: 0 }, this.drill.name);
      return;
    }
    const top = best(this.drill.id);
    if (this.minding) {
      this.hud.saves(top ? `${this.drill.name} \u00b7 best ${top}` : this.drill.name, this.results, SHOTS);
      this.pitch.chalk({ goals: 0, points: this.results.filter((r) => r !== 'goal').length }, this.drill.name);
      return;
    }
    this.hud.score(top ? `${this.drill.name} \u00b7 best ${top}` : this.drill.name, this.tally, this.results, this.balls);
    this.pitch.chalk(this.tally, this.drill.name);
  }

  /** Metres a ball is beyond the lines. */
  private beyond(b: Ball): number {
    return Math.max(Math.abs(b.position.x) - this.halfW, Math.abs(b.position.z) - this.halfL);
  }

  /** Sends Bosun for a ball that is lying about. */
  private fetch(b: Ball, to = this.deps.state.player.position): void {
    // Not over the wall.
    if (this.errand || this.beyond(b) > 6) return;
    this.errand = { ball: b, at: this.toWorld(b.position, new THREE.Vector3()), to, got: false };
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
    // Hers to keep while an islander is on the ball: he watches from beside the post.
    const at = this.toWorld(this.inGoal || this.full ? v1.set(5.8, 0, this.halfL - 0.2) : v1.set(0, 0, this.halfL - 0.7), new THREE.Vector3());
    this.deps.life.command({ do: 'guard', at, yaw: this.yaw + Math.PI, ball: this.ballWorld });
  }

  /* ---------------------------------------------------------------- one ball */

  private go(phase: Phase): void {
    this.phase = phase;
    this.since = 0;
    if (phase === 'flight') this.fresh.begin();
    if (phase === 'after') this.onwards.begin();
  }

  private fresh = new Fresh();
  private keen = new Fresh();
  /** Once the ball is dead a new push is as good as a press for going on. */
  private onwards = new Fresh();

  private nextBall(): void {
    if (this.minding) {
      this.theirTurn();
      return;
    }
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
    // Somebody new is given a corner to start from, and finds from that what the ring is for.
    this.want.x = this.level === 0 && this.drill.penalty ? (this.shot % 2 ? -2.2 : 2.2) * (this.sport === 'football' ? 1 : 0.9) : 0;
    this.want.y = 0.9;
    this.keyed = 0;
    this.turnTo = null;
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
      this.breeze = this.drill.penalty ? 0 : (0.8 + this.rng() * 6.4) * (0.3 + 0.7 * Math.min(1, this.shot / 6)) * WIND[this.level] * (1 - 0.25 * this.help);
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
    this.bins.fill('wide');
    this.good.from = this.good.to = 0;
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

  /* ---------------------------------------------------------------- the strike */

  /** Everything that makes a strike feel like one, but for the sound. */
  private thump(power: number, low: boolean): void {
    const b = this.ball;
    const { velocity: v } = b;
    this.jolt = JOLT * (0.35 + 0.65 * power);
    this.punch = CALM ? 0 : 0.35 + 0.65 * power;
    this.look.dent(b);
    if (low) this.look.tear(b.position, v.x, v.z, 0.35 + 0.65 * power, this.rng);
    this.buzz(20 + 30 * power, 0.35 + 0.6 * power);
  }

  /** A tap in the hand, on a phone or a gamepad that can. */
  private buzz(ms: number | number[], strength: number): void {
    if (this.device) buzz(this.device, ms, strength);
  }

  /** The ball knocked out of somebody's hands: by her, or out of hers, which is only a jar. */
  private knocked(hers: boolean): void {
    const { position: p, velocity: v } = this.ball;
    this.jolt = JOLT * (hers ? 0.9 : 0.5);
    this.punch = CALM ? 0 : hers ? 0.8 : 0.4;
    this.look.tear(t4.set(p.x, 0, p.z), v.x, v.z, hers ? 0.7 : 0.4, this.rng);
    this.buzz(hers ? 45 : 25, hers ? 0.8 : 0.4);
  }

  /** What is left of a slice of time once the strike has taken its share. */
  private lag(dt: number): number {
    return this.jolt > 0 ? dt * HELD : dt;
  }

  /* ---------------------------------------------------------------- once more, slowly */

  /** Shows the goal again if there is one on the tape, then carries on. False if there is not. */
  private again(whose: string, then: () => void): boolean {
    const cue = this.tape.cue();
    if (!cue) return false;
    this.shown += 1;
    this.ctx.events.emit('film:roll', {});
    const b = this.ball;
    // Where it goes in, for the lens to wait at.
    this.restage(cue.line);
    const cross = b.position.clone();
    this.show = { ...cue, at: cue.from, rate: this.tape.rate(cue.from), flagged: false, netted: false, kickSeen: false, kicked: this.from.clone(), cross, over: cross.y > GOAL.bar, then };
    b.live = b.resting = true;
    b.velocity.set(0, 0, 0);
    // The streak behind it starts afresh from the boot.
    this.look.startTrail(this.from);
    this.look.ring(this.mark, 0);
    this.look.show(0);
    this.pitch.furl();
    this.hud.again(whose);
    this.deps.state.slow = this.show.rate;
    // They were still at it when the picture went back, and do not stop for that.
    this.ctx.events.emit('crowd:roar', { position: this.toWorld(v1.set(0, 1.5, this.halfL + 5.5), new THREE.Vector3()), size: 0.4, mood: 'joy' });
    // Back on his line, and looking as if he had never seen it before.
    const at = this.toWorld(v1.set(this.full ? 5.8 : 0, 0, this.halfL - 0.7), new THREE.Vector3());
    at.y = this.deps.world.heightAt(at.x, at.z);
    this.deps.life.placeDog(at, this.yaw + Math.PI);
    this.guard();
    this.game?.marks(false);
    // Out of whatever she was at, and into how she stood then, before anybody sees.
    this.restage(cue.from);
    for (let i = 0; i < 36; i++) this.deps.life.update(0.05, this.deps.state);
    this.camNew = true;
    return true;
  }

  private restage(at: number): void {
    const { pose } = this;
    const p = this.deps.state.player;
    this.tape.read(at, pose, this.playing, this.ball, this.game?.runners ?? []);
    this.toWorld(v1.set(pose.x, 0, pose.z), p.position);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z) + pose.y;
    p.yaw = this.yaw + pose.yaw;
    p.velocity.set(pose.vx, 0, pose.vz).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw);
  }

  private endShow(): void {
    if (!this.show) return;
    this.show = null;
    this.look.endTrail();
    this.ctx.events.emit('film:cut', { what: 'goal', label: 'Keep a film of that goal' });
    this.deps.state.slow = undefined;
    this.pitch.veil(false);
    this.hud.again(null);
    this.game?.marks(true);
    // Whatever cut it short was not meant for the ball.
    this.game?.deaf();
    this.camNew = true;
    this.tape.wipe();
  }

  private playShow(dt: number, input: Input, tapped: boolean): void {
    const show = this.show!;
    const press = input.useHeld && !this.wasHeld;
    this.wasHeld = input.useHeld;
    const enough = input.take('use') || input.take('confirm') || tapped || press;
    show.at += dt * show.rate;
    show.rate = this.tape.rate(show.at);
    this.deps.state.slow = show.rate;
    if (enough || show.at >= show.to) {
      const { then } = show;
      this.endShow();
      then();
      return;
    }
    this.restage(show.at);
    if (!show.kickSeen && show.at >= show.struck) {
      show.kickSeen = true;
      if (show.kicked.y < 0.2) this.look.tear(show.kicked, 0, 1, 0.9, this.rng);
    }
    if (show.dive && show.at >= show.dive.when) {
      this.deps.life.command({ do: 'dive', at: show.dive.at, seconds: show.dive.seconds });
      show.dive = null;
    }
    const b = this.ball.position;
    if (!show.flagged && show.at > show.line + 0.06) {
      show.flagged = true;
      this.pitch.raise(show.over ? 'white' : 'green', 1);
    }
    // How far back the net is at that height.
    const back = lerp(GOAL.deep, GOAL.deepTop, clamp(b.y / GOAL.bar));
    if (!show.netted && !show.over && b.z > this.halfL + back - 0.35) {
      show.netted = true;
      this.look.endTrail();
      this.pitch.hitNet(b.x, b.y, this.halfL + back, 21);
      this.ctx.events.emit('gaa:net', { position: this.toWorld(b, new THREE.Vector3()), speed: 7 });
    }
  }

  /** One frame on to the tape. */
  private film(dt: number): void {
    if (!this.active || this.show || this.inGoal) return;
    const p = this.deps.state.player;
    const { pose } = this;
    this.toField(p.position, v1);
    pose.x = v1.x;
    pose.z = v1.z;
    pose.y = 0;
    pose.yaw = p.yaw - this.yaw;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    pose.vx = p.velocity.x * c - p.velocity.z * s;
    pose.vz = p.velocity.x * s + p.velocity.z * c;
    this.tape.push(dt, pose, this.playing, this.ball, this.game?.runners ?? []);
  }

  /* ---------------------------------------------------------------- three-a-side */

  /** The ball in her hands and nothing left over from before. */
  private readyUp(): void {
    const { look, playing } = this;
    const p = this.deps.state.player;
    const b = (this.ball = this.pool[(this.pool.indexOf(this.ball) + 1) % this.pool.length]);
    b.kind = this.sport === 'football' ? 'football' : 'sliotar';
    playing.sport = this.sport;
    playing.taps = 0;
    playing.hold.set(0, 0, 0);
    p.play = playing;
    p.grounded = true;
    p.mode = 'walk';
    p.riding = false;
    p.gesture = 'none';
    this.curl = this.sway = this.breeze = 0;
    this.outcome = null;
    this.save = null;
    this.go('game');
    look.show(0);
  }

  /** Puts her somewhere on the field, moving like that. */
  private place(x: number, z: number, yaw: number, vx: number, vz: number): void {
    const p = this.deps.state.player;
    this.toWorld(v3.set(x, 0, z), p.position);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
    p.yaw = this.yaw + yaw;
    p.velocity.set(vx, 0, vz).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw);
  }
  /** Where the ball is in her hands. */
  private inHand(out: THREE.Vector3): THREE.Vector3 {
    const { hold } = this.playing;
    this.toField(hold.lengthSq() ? hold : this.deps.state.player.position, out);
    if (!hold.lengthSq()) out.y += 1.1;
    return out;
  }
  /** Tells everybody, with the place as it is in the world. */
  private emit<K extends keyof GameEvents>(type: K, data: GameEvents[K]): void {
    const d = data as { position?: THREE.Vector3 };
    this.ctx.events.emit(type, (d.position ? { ...d, position: this.toWorld(d.position, new THREE.Vector3()) } : d) as GameEvents[K]);
  }

  private startMatch(): void {
    const { hud, look, playing } = this;
    this.readyUp();
    this.match = new Match({
      line: this.halfL,
      half: this.halfW,
      rng: this.rng,
      playing,
      ball: () => this.ball,
      put: (x, z, yaw, vx, vz) => this.place(x, z, yaw, vx, vz),
      held: (out) => this.inHand(out),
      solve: (from, speed, x, y, v, spin) => this.solve(from, speed, x, y, v, spin),
      foresee: (from, v, spin) => this.foresee(from, v, spin),
      ring: (strength) => look.ring(this.mark, strength),
      trail: (from) => {
        if (!from) {
          look.endTrail();
          return;
        }
        this.from.copy(from);
        this.far = Math.hypot(from.x, this.halfL - from.z) >= 40;
        this.tape.strike();
        look.startTrail(from);
      },
      bosun: (hers, power) => {
        this.save = null;
        this.sendBosun();
        if (hers) this.thump(power, false);
        else this.look.dent(this.ball);
      },
      saved: () => {
        if (!this.save || this.ball.position.z < this.save.z - 0.25) return false;
        this.parry();
        this.match?.settled('saved');
        return true;
      },
      guard: () => {
        this.save = null;
        this.guard();
      },
      knocked: (hers) => this.knocked(hers),
      flag: (result, hers) => {
        if (hers) this.buzz(result === 'goal' ? GREAT : SCORED, 0.7);
        this.pitch.raise(result === 'goal' ? 'green' : result === 'two' ? 'orange' : 'white', 1);
        if (this.match) this.pitch.chalk(this.match.score[0], this.drill.name);
      },
      emit: (type, data) => this.emit(type, data),
      shout: (text, kind, hold) => hud.say(text, kind, hold),
      step: (dt) => this.steps(dt),
    });
    this.match.level = this.level;
    this.whistled = false;
    this.target();
    this.object.add(this.match.object);
    const names = this.crowd.sendIn(this.match.runners, Match.BIBS);
    this.mates = `${names[0]} and ${names[1]} are with you, in yellow`;
    this.camNew = true;
    this.ctx.events.emit('gaa:whistle', { position: this.toWorld(v1.set(3, 1.6, this.halfL - 30), new THREE.Vector3()) });
  }

  private startFull(): void {
    const { hud, look, playing } = this;
    this.readyUp();
    const { wind } = this.flight;
    const m = (this.full = new FullMatch({
      line: this.halfL,
      half: this.halfW,
      rng: this.rng,
      playing,
      ball: () => this.ball,
      put: (x, z, yaw, vx, vz) => this.place(x, z, yaw, vx, vz),
      held: (out) => this.inHand(out),
      solve: (from, speed, x, y, end, v, spin) => {
        if (end > 0) {
          this.solve(from, speed, x, y, v, spin);
          return;
        }
        // The other goal is this one with everything turned half way round.
        const round = (o: THREE.Vector3) => o.set(-o.x, o.y, -o.z);
        round(wind);
        this.solve(round(t4.copy(from)), speed, -x, y, v, spin);
        round(wind);
        round(v);
        round(spin);
      },
      foresee: (from, v, spin) => this.foresee(from, v, spin),
      crossing: () => {
        const { ball } = this;
        const t = this.tryOut(ball.position, ball.velocity, ball.spin);
        const line = this.scoutLine;
        return t === null || !line ? null : { t, x: line.x, y: line.y, end: this.scoutBall.position.z > 0 ? 1 : -1 };
      },
      ring: (strength) => look.ring(this.mark, strength),
      trail: (from) => {
        if (!from) {
          look.endTrail();
          return;
        }
        this.from.copy(from);
        this.tape.strike();
        look.startTrail(from);
      },
      thump: (power) => this.thump(power, false),
      knocked: (hers) => this.knocked(hers),
      flag: (result, end) => {
        this.pitch.raise(result === 'goal' ? 'green' : 'white', end);
        this.pitch.chalkBoth(m.score[0], m.score[1], HOME, AWAY);
        if (end > 0) {
          this.crowd.gate.tell();
          this.buzz(result === 'goal' ? GREAT : SCORED, 0.7);
        }
      },
      emit: (type, data) => this.emit(type, data),
      shout: (text, kind, hold) => hud.say(text, kind, hold),
      step: (dt) => this.steps(dt),
    }, !this.paraded && !even.on));
    this.paraded = !even.on;
    m.level = this.level;
    this.whistled = false;
    this.target();
    this.pitch.chalkBoth(m.score[0], m.score[1], HOME, AWAY);
    this.object.add(m.object);
    this.squad = new Squad(this.deps.life, (l, out) => this.toWorld(l, out), (x, z) => this.deps.world.heightAt(x, z), this.yaw);
    this.object.add(this.squad.object);
    this.camNew = true;
    // Bosun has to watch this one from beside the post.
    this.deps.life.placeDog(this.toWorld(v1.set(5.8, 0, this.halfL - 0.2), new THREE.Vector3()), this.yaw + Math.PI);
    this.guard();
  }

  private playFull(dt: number, input: Input, tapped: boolean): void {
    const m = this.full!;
    this.wasHeld = input.useHeld;
    input.take('use');
    if (input.take('confirm') && m.state !== 'play') tapped = true;
    // Whoever is trying to run is done with looking at pictures.
    const looking = m.state === 'parade' || m.state === 'half';
    if (!looking) this.keen.begin();
    else if (this.keen.ask(Math.hypot(input.move.x, input.move.y), dt, m.state === 'half' ? 2.6 : 0.9)) tapped = true;
    // Three at most, and the last of those is kept for the one that wins it.
    if (m.state === 'dead' && m.since > 1.5 && this.shown < (m.telling && m.total(0) > m.total(1) ? 3 : 2) && (m.telling || (m.mood === 'goal' && m.hers)) && this.again(`${m.hers ? 'Your' : 'Your team-mate\u2019s'} ${m.mood === 'goal' ? 'goal' : 'point'}`, () => m.resume())) return;
    m.play(dt, input, tapped);
    if (m.cut) {
      m.cut = false;
      this.camNew = true;
    }
    const over = m.state === 'over';
    const { hud } = this;
    this.crowd.gate.rouse = m.state === 'play' ? m.tight : 0;
    hud.tight(m.tight > 0, m.clock);
    if (over && !this.whistled) {
      this.whistled = true;
      this.fullTime(m);
    }
    if (m.meeting !== this.after.on) this.shake(m);
    if (this.after.on) {
      this.after.update(dt);
      this.leader?.update(dt);
    }
    if (m.told) this.finale();
    hud.clear(false);
    hud.second('Solo');
    const on = !over && m.state !== 'parade';
    hud.game(on, m.clock, m.score[0], m.score[1], m.mine && !m.aiming ? m.steps : -1, 'Them', m.half === 1 ? '1st half' : '2nd half');
    // One button does it all without the ball, and says what it does. With it, there is the solo too.
    if (on) hud.first(m.aiming ? 'Shoot' : m.mine ? 'Pass' : m.state === 'toss' ? 'Jump' : m.plight === 'ours' ? 'Call' : m.plight === 'theirs' ? 'Tackle' : '', m.mine && !m.aiming && m.near ? 'hold: shoot' : '', !m.mine || m.aiming);
    else if (over) hud.first('Go on');
    hud.paint(HARDER);
    hud.power(m.power > 0 && m.aiming ? m.power : -1, m.over > STEADY);
    const sure = worth(this.mark.result) > 0 && m.power > 0.45;
    const cue = m.aiming ? (input.useHeld ? (sure ? 'go' : 'hold') : '') : m.cue;
    hud.cue.show(over || (this.level > 1 && m.state === 'play') ? '' : cue, input.device, m.cueWord || undefined);
    this.seek(m, m.plight === 'ours' || m.plight === null);
    // The pointer says what to do.
    hud.tip(m.idle ? this.onward : over ? '' : this.runFirst(dt, m) || (this.astray && m.plight !== 'ours' ? '' : this.fullTip(m)));
  }

  /** The result, for the card, for the shells and for whoever sent her here. */
  private fullTime(m: FullMatch): void {
    const [own, other] = [m.total(0), m.total(1)];
    const by = own - other;
    const line = (t: Tally) => `${t.goals}-${t.points}`;
    const missed = m.shots[0] - m.score[0].goals - m.score[0].points;
    const beaten = record(this.drill.id, own);
    this.conclude(
      {
        title: by > 0 ? 'You win the match' : by < 0 ? 'They win' : 'A draw',
        result: `${line(m.score[0])} to ${line(m.score[1])}`,
        best: beaten ? 'The most you have scored' : undefined,
        hint:
          missed > 3
            ? `${missed} shots missed. Get closer, and let go when the ring turns gold or green.`
            : by <= 0
              ? 'When a team-mate has it, run into space and press to call for it.'
              : by < 5
                ? 'Win by 5 for three shells.'
                : 'Three shells. They will be sharper next time.',
      },
      own,
      by < 0 ? 0 : by === 0 ? 1 : by < 5 ? 2 : 3,
      { score: clamp(by > 0 ? 70 + by * 6 : by === 0 ? 60 : 50 + by * 5, 5, 100), note: `${line(m.score[0])} to ${line(m.score[1])}` },
    );
  }

  /** Out of the crowd of them, the two who marked each other: a hand if she won, and the jersey off the pile if she didn't. */
  private shake(m: FullMatch): void {
    const { squad, after } = this;
    const { player } = this.deps.state;
    if (!m.meeting) {
      after.end();
      squad?.rejoin();
      this.leader = null;
      player.play = this.playing;
      squad?.jersey().removeFromParent();
      return;
    }
    this.leader = squad?.step(LEADER, (w, out) => this.toField(w, out)) ?? null;
    if (!squad || !this.leader) return;
    const lost = m.total(0) < m.total(1);
    this.toWorld(v1.set(m.her.x, 0, m.her.z + 5), v2);
    const jersey = lost ? squad.jersey() : null;
    if (jersey) this.ctx.scene.add(jersey);
    after.begin(this.leader, lost ? 'give' : 'shake', v2, this.yaw + 0.9, -1, jersey);
    this.camNew = true;
  }

  private get onward(): string {
    return this.device === 'touch' ? 'Tap to go on' : `${this.device === 'gamepad' ? '<kbd>A</kbd>' : '<kbd>Space</kbd>'} to go on`;
  }
  /** Everybody has been lined out already since she came in: another match goes straight to the throw-in. */
  private paraded = false;

  /** The ball is out of the picture. */
  private astray = false;
  /** Points to it from her, for as long as it is. */
  private seek(m: Match | FullMatch, ours: boolean): void {
    const { camera } = this.ctx;
    this.astray = m.state === 'play' && !m.mine && !m.aiming && !!this.ball.live && this.outside(this.ball.position, this.astray ? 0.93 : 1);
    if (!this.astray) {
      this.hud.stray(null);
      return;
    }
    const b = this.ball.position;
    this.toWorld(v1.set(m.her.x, 1, m.her.z), v2).project(camera);
    const [w, h] = [innerWidth, innerHeight];
    this.hud.stray(pointer(((v2.x + 1) * w) / 2, ((1 - v2.y) * h) / 2, m.her.x - b.x, m.her.z - b.z, w, h, this.device === 'touch', ours));
  }
  /** Is a place on the field beyond the edges of the picture? */
  private outside(at: THREE.Vector3, edge: number): boolean {
    const { camera } = this.ctx;
    camera.updateMatrixWorld();
    this.toWorld(at, v2).applyMatrix4(camera.matrixWorldInverse);
    if (v2.z > -0.5) return true;
    v2.applyMatrix4(camera.projectionMatrix);
    return Math.abs(v2.x) > edge || Math.abs(v2.y) > edge;
  }

  /** Metres she has been run in games since she came in. */
  private covered = 0;
  /** The first thing to know in a game, until it has been done. */
  private runFirst(dt: number, m: Match | FullMatch): string {
    if (this.way.ran || m.state !== 'play') return '';
    this.covered += m.her.speed * dt;
    if (this.covered > 5) this.way.running();
    return this.device === 'touch' ? '<b>Left thumb</b>: run' : this.device === 'gamepad' ? '<b>Left stick</b>: run' : '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows: run';
  }

  private fullTip(m: FullMatch): string {
    const touch = this.device === 'touch';
    const pad = this.device === 'gamepad';
    const main = pad ? '<kbd>X</kbd>' : '<kbd>E</kbd>';
    const solo = touch ? '<b>Solo</b>' : pad ? '<kbd>A</kbd>' : '<kbd>Space</kbd>';
    if (m.state === 'half') return '';
    if (m.aiming) return m.half === 1 ? 'Steer the ring, and let go' : '';
    if (m.tip === 'tap') return this.level ? `${solo} to take it on your toe` : '';
    if (m.tip) return m.tip;
    if (m.state !== 'play' || m.half > 1 || m.clock < HALF - 60) return '';
    switch (m.plight) {
      case 'mine':
        return touch ? 'Your goal is up the field. Tap <b>Pass</b>, or hold it to shoot' : `Your goal is up the field. Tap ${main} to pass, hold it to shoot`;
      case 'theirs':
        return touch ? 'Get goal side of them, and tap <b>Tackle</b>' : `Get goal side of them, and tap ${main} to tackle`;
      case 'ours':
        return touch ? 'Run into space, and tap <b>Call</b>' : `Run into space, and tap ${main} to call for it`;
      case 'loose':
        return 'Loose ball. Run onto it';
      default:
        return '';
    }
  }

  private mates = '';
  /** The game is over and the card is written. */
  private whistled = false;

  /** What the board says when nobody is playing. */
  private idleBoard(): void {
    const last = lastMatch(this.ctx.seed);
    if (last) this.pitch.chalkBoth(...last, HOME, AWAY);
    else this.pitch.chalk(this.tally, 'P\u00e1irc an Phobail');
  }

  private endMatch(): void {
    if (!this.game) return;
    if (this.after.on) this.after.end();
    this.leader = null;
    this.game.dispose();
    this.squad?.dispose();
    if (this.full) {
      if (this.whistled) keepMatch(this.ctx.seed, ...this.full.score);
      this.idleBoard();
    }
    this.match = this.full = this.squad = null;
    this.crowd.gate.rouse = 0;
    this.hud.tight(false);
    this.playing.taps = undefined;
    this.playing.load = 0;
    this.ball.live = false;
    this.hud.game(false);
  }

  private playMatch(dt: number, input: Input, tapped: boolean): void {
    const m = this.match!;
    this.wasHeld = input.useHeld;
    input.take('use');
    input.take('confirm');
    if (m.state === 'dead' && m.mood === 'goal' && m.since > 1.5 && this.again('Goal', () => m.resume())) return;
    m.play(dt, input, tapped);
    this.boundary(m);
    if (m.cut) {
      m.cut = false;
      this.camNew = true;
    }
    const over = m.state === 'over';
    if (over && !this.whistled) {
      this.whistled = true;
      const sum = (t: Tally) => t.goals * 3 + t.points;
      const [own, other] = [sum(m.score[0]), sum(m.score[1])];
      const by = own - other;
      const beaten = record(this.drill.id, own);
      this.conclude(
        {
          title: `${this.sport === 'football' ? 'Football' : 'Hurling'}, three-a-side`,
          result: by > 0 ? `You win, ${own} to ${other}` : by < 0 ? `They win, ${other} to ${own}` : `A draw, ${own} each`,
          best: beaten ? 'The most you have scored' : undefined,
          hint: by <= 0 ? 'Pass before they get to you, and shoot from in front of the posts.' : by < 4 ? 'Win by 4 for two shells.' : by < 8 ? 'Win by 8 for three shells.' : 'Three shells. They will be sharper next time.',
        },
        own,
        by <= 0 ? 0 : by < 4 ? 1 : by < 8 ? 2 : 3,
      );
      this.pitch.chalk(m.score[0], this.drill.name);
    }
    if (over && m.since > 2.6) this.finale();
    this.hud.clear(false);
    this.hud.second(this.sport === 'football' ? 'Solo' : 'Hop');
    this.hud.game(!over, m.clock, m.score[0], m.score[1], m.mine && !m.aiming ? m.steps : -1);
    if (!over) this.hud.first(m.aiming ? 'Shoot' : m.mine ? 'Pass' : m.theirs ? 'Tackle' : '', m.mine && !m.aiming && m.cleared ? 'hold: shoot' : '', !m.mine || m.aiming);
    // As with a penalty, it goes to the ring: the harder, the less time Bosun has.
    this.hud.paint(HARDER);
    this.hud.power(m.power > 0 && m.aiming ? m.power : -1, m.over > STEADY);
    // In front of goal with nothing between them, somebody new is told when.
    const sure = worth(this.mark.result) > 0 && m.power > 0.45;
    this.hud.cue.show(this.level > 1 || over ? '' : m.aiming ? (input.useHeld ? (sure ? 'go' : 'hold') : '') : m.mine && m.cleared && this.halfL - m.her.z < 27 ? 'press' : '', input.device, 'Hold to shoot');
    this.seek(m, !!m.ours);
    this.hud.tip(over ? '' : this.runFirst(dt, m) || (this.astray ? '' : this.matchTip(m)));
  }

  /** A trail of dots from her feet out to where she is free to attack, for as long as it matters. That line is often behind the camera. */
  private boundary(m: Match): void {
    const on = m.mine && !m.cleared && m.state !== 'over';
    if (on) {
      const { path } = this.look;
      const { x, z } = this.toField(this.deps.state.player.position, v1);
      for (let i = 0; i < DOTS; i++) path.setXYZ(i, x, 0.12, lerp(z - 1, this.halfL - OUT, i / (DOTS - 1)));
    }
    this.look.show(on ? 1 : 0);
  }

  private matchTip(m: Match): string {
    const touch = this.device === 'touch';
    const pad = this.device === 'gamepad';
    const main = touch ? '<b>Tackle</b>' : pad ? '<kbd>X</kbd>' : '<kbd>E</kbd>';
    const solo = touch ? `<b>${this.sport === 'football' ? 'Solo' : 'Hop'}</b>` : pad ? '<kbd>A</kbd>' : '<kbd>Space</kbd>';
    if (m.aiming) return m.clock > LENGTH - 60 ? 'Steer the ring, and let go' : '';
    if (m.mine && m.steps > 3 && this.level) return `${solo} to ${this.sport === 'football' ? 'take it on your toe' : 'hop it on the stick'}`;
    if (m.tip) return m.tip;
    if (m.clock > LENGTH - 5) return `Most points after three minutes wins.<br>${this.mates}`;
    if (m.clock < LENGTH - 45) return '';
    return m.mine ? (touch ? 'Tap <b>Pass</b>, or hold it to shoot' : `Tap ${main} to pass, hold it to shoot`) : m.theirs ? `Tap ${main}${touch ? '' : ' to tackle'}, best when the ball is ${this.sport === 'football' ? 'on the toe' : 'off the stick'}` : m.state === 'play' ? 'Loose ball. Run onto it' : '';
  }

  /* ---------------------------------------------------------------- her in goal */

  /** An islander steps up, and she goes on the line. */
  private theirTurn(): void {
    const { duel } = this;
    if (duel) duel.away = true;
    const round = (duel?.theirs ?? this.results).length;
    const ash = this.sport === 'hurling';
    let next = (this.pool.indexOf(this.ball) + 1) % this.pool.length;
    if (this.pool[next] === this.errand?.ball) next = (next + 1) % this.pool.length;
    const b = (this.ball = this.pool[next]);
    b.kind = ash ? 'sliotar' : 'football';
    b.live = b.resting = true;
    b.netted = false;
    b.velocity.set(0, 0, 0);
    b.spin.set(0, 0, 0);
    b.position.set(0, MAKES[b.kind].r, this.halfL - (ash ? 20.5 : 11));
    this.outcome = null;
    this.save = null;
    this.grazed = false;
    this.curl = this.power = this.over = this.swipe = 0;
    this.dive.reset();
    this.reach.reset();
    this.tipped = false;
    const shot = (this.shotAt = plan(this.rng, round));
    // Gráinne does not miss.
    if (!duel) shot.x = clamp(shot.x, -2.95, 2.95);
    shot.speed *= (1 - 0.07 * this.help) * HARD[this.level] * (ash && this.level === 0 ? 0.78 : 1) * (this.duel && this.level > 2 ? 1.14 : 1);
    // Nor does she try to fool somebody who is only learning.
    if (this.level === 0) shot.glance = shot.hips ? Math.sign(shot.hips) : 0;
    if (ash) shot.speed *= 1.42;
    const { taker } = this;
    taker.t = -shot.wait - RUN_UP;
    taker.spot.copy(b.position);
    taker.glance = shot.glance;
    taker.hips = shot.hips;
    taker.after = null;
    taker.ash = ash;
    if (duel || !this.crowd.visited) {
      const who = duel ? null : this.deps.life.people?.borrow?.('grainne');
      if (who) this.crowd.invite(who, 'Gr\u00e1inne', taker);
      const name = who ? 'Gr\u00e1inne' : this.crowd.sendOut(this.firstUp + (duel ? round : 0), taker);
      this.hud.say(`${name} steps up`, 'note', 1.6);
    }
    const { playing } = this;
    playing.sport = this.sport;
    playing.move = 'keep';
    playing.t = playing.load = 0;
    this.stance();
    // He may still be bringing back the last one.
    if (duel || !this.errand) this.guard();
    this.look.endTrail();
    this.camNew = true;
    this.ctx.events.emit('gaa:whistle', { position: this.toWorld(v1.set(3, 1.6, b.position.z + 2), v3) });
    this.go('face');
  }

  /** Puts her where the dive has got to. */
  private sidle = 0;
  private stance(): void {
    const p = this.deps.state.player;
    const { dive, playing } = this;
    this.toWorld(v1.set(dive.x + this.sidle, 0, this.halfL - 0.4), p.position);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z) + dive.y;
    p.velocity.set(0, 0, 0);
    p.yaw = this.yaw + Math.PI;
    playing.lean = dive.tilt;
  }

  private leap(way: number, before: number, shot: Shot, high?: number): void {
    this.early = this.dive.go(way, before, shot, this.level ? high : undefined);
    if (this.early && this.level && this.rng() < 0.75 && Math.sign(shot.x) === way) {
      shot.x = -shot.x;
      this.taker.hips = -this.taker.hips;
    }
    this.playing.move = 'dive';
    this.playing.t = 0;
  }
  private early = false;

  /** Why it went in, so that the next one might not. */
  private whyNot(): string {
    const { dive } = this;
    const { x, y } = this.save ?? this.ball.position;
    if (!dive.way) return Math.abs(x) < 1 ? 'Straight past you' : 'You stayed on your feet';
    if (this.early) return 'Too soon. They saw you go and changed their mind';
    if (Math.sign(x) !== dive.way) return 'The other way. Watch the hips';
    if (dive.met < 0.33) return 'Right way, a shade too late';
    return y > dive.hand + 0.3 ? 'Right way, but too low' : y < dive.hand - 0.3 ? 'Right way, but too high' : 'So close';
  }

  /** From the wait to the ball being dead. Everything runs on one clock, slowed while the ball is coming. */
  private keepGoal(dt: number, input: Input, press: boolean): void {
    const { dive, taker, playing } = this;
    const shot = this.shotAt!;
    const before = -taker.t;
    // Until the run begins she can go from foot to foot along the line, and she is back in the middle for it.
    const waiting = this.phase === 'face' && before > RUN_UP && !dive.gone;
    // And again when it is over, once she is up.
    const up = this.phase === 'after' && (!dive.way || dive.risen >= 1);
    this.sidle = waiting || up ? clamp(this.sidle + input.move.x * 1.6 * dt, -1.5, 1.5) : damp(this.sidle, 0, 4, dt);
    if (waiting) this.fresh.begin();
    // A push begun since says now. A thumb that was over that way already says where, and she goes as the ball is struck.
    const now = this.fresh.ask(Math.abs(input.move.x), dt, Infinity) || before < 0.1;
    if ((this.phase === 'face' || this.phase === 'shot') && !this.duel) {
      const { reach } = this;
      const go = !dive.gone && (reach.steer(dt, input) || press);
      // Pointing the right way and forgetting to press is near enough, to begin with.
      const late = this.level < 2 && before < -0.08;
      if ((go || late) && reach.way && before < RUN_UP) this.leap(reach.way, before, shot, reach.y);
      if (playing.move === 'keep') playing.load = 1 - ease(0.2, RUN_UP, before);
    } else if (this.phase === 'face' || this.phase === 'shot') {
      // A key, a stick or a swipe: whichever says left or right first.
      this.swipe = this.swipe * Math.exp(-dt * 9) + input.look.x;
      const push = now && Math.abs(input.move.x) > 0.55 ? -Math.sign(input.move.x) : Math.abs(this.swipe) > 0.1 ? Math.sign(this.swipe) : 0;
      // She looks out from the goal, so her left is the field's right. Nothing counts while they are still standing there.
      if (push && !dive.gone && before < RUN_UP) this.leap(-push, before, shot);
      if (playing.move === 'keep') playing.load = 1 - ease(0.2, RUN_UP, before);
    }
    // The first two that she ever faces are pointed out.
    const told = this.level === 0 && (this.duel?.theirs ?? this.results).length < 2 && (this.phase === 'face' || this.phase === 'shot') && before < 0.45;
    this.hud.point(told && !dive.gone && Math.abs(shot.x) > 0.7 ? Math.sign(shot.x) : 0);
    taker.t += dt;
    playing.t += dt;
    // To begin with she stays at full stretch until the ball is there, so that going a little soon is no harm.
    if (this.level > 1 || this.phase !== 'shot' || dive.t < 0.5) dive.update(dt);
    if (this.phase === 'face' && taker.ash && taker.t > -LIFT_AT) this.lifted(this.ball, taker.t);
    if (this.phase === 'face' && taker.t >= 0) {
      const b = this.ball;
      b.position.y = taker.ash ? MEET.lift[1] : MAKES.football.r;
      this.solve(b.position, shot.speed, shot.x, shot.y, b.velocity, b.spin);
      b.resting = false;
      this.from.copy(b.position);
      this.look.startTrail(b.position);
      this.toWorld(b.position, this.ballWorld);
      if (taker.ash) this.ctx.events.emit('gaa:puck', { position: this.ballWorld, power: 0.8 });
      else {
        this.ctx.events.emit('gaa:kick', { position: this.ballWorld, power: 0.8, from: 'ground' });
        this.look.dent(b);
        this.look.tear(b.position, b.velocity.x, b.velocity.z, 0.8, this.rng);
      }
      this.go('shot');
    }
    if (dive.way && playing.move === 'dive') playing.load = smooth(clamp(dive.t / 0.22)) * (1 - 0.85 * dive.risen);
    if (dive.way && !dive.down && this.phase === 'after' && playing.move === 'dive') {
      playing.move = this.outcome === 'goal' ? 'rue' : 'cheer';
      playing.t = 0;
    }
    this.stance();
  }

  /** The ball has come as far as her hands. */
  private meet(): void {
    const b = this.ball;
    if (this.save === null && b.position.z > this.halfL - 0.62 && b.velocity.z > 0) {
      this.save = { x: b.position.x, y: b.position.y, z: b.position.z };
      const { dive } = this;
      const gap = dive.gap(b.position.x, b.position.y);
      dive.met = dive.t;
      const wide = Math.abs(b.position.x);
      if (dive.way && wide > 1.2 && gap > -NEARLY && gap <= (this.duel ? 0 : FINGERTIP) && Math.sign(b.position.x) === dive.way) {
        // The ends of her fingers, and it goes on round the outside of the post.
        const pace = b.velocity.length();
        const on = pace * 0.24;
        b.position.z = this.halfL - 0.64;
        b.velocity.set((dive.way * on * (GOAL.half + 0.55 - wide)) / 0.55, 1.4 + this.rng(), on);
        this.tipped = true;
        this.toWorld(b.position, v3);
        this.ctx.events.emit('gaa:catch', { position: v3 });
        this.jolt = JOLT * 2.2;
        this.punch = CALM ? 0 : 1.3;
        this.buzz(70, 1);
        this.settle('saved');
        return;
      }
      if (gap <= 0) {
        // Pushed out and wide of the post on the side she dived to.
        const way = this.dive.way || (b.position.x >= 0 ? 1 : -1);
        const pace = b.velocity.length();
        b.position.z = this.halfL - 0.64;
        b.velocity.set(way * (1.5 + pace * 0.12), 2 + this.rng() * 1.5, -pace * (this.dive.way ? 0.16 : 0.24));
        this.toWorld(b.position, v3);
        this.ctx.events.emit('gaa:catch', { position: v3 });
        this.jolt = JOLT;
        this.punch = CALM ? 0 : 0.8;
        this.buzz(45, 0.8);
        this.settle('saved');
        return;
      }
    }
    if (this.beyond(b) > 14 || b.resting || this.since > 5) this.settle(this.grazed ? 'post' : 'wide');
  }

  /** Whose turn it is, or how it ended. */
  private turnOver(): void {
    const { duel } = this;
    if (!duel) {
      this.keptOut();
      return;
    }
    const { won } = duel;
    this.crowd.callBack();
    this.playing.lean = 0;
    if (won) {
      const [h, t] = duel.score;
      duel.away = false;
      this.hud.say(won > 0 ? 'You win it' : 'The islanders win', 'note', 2);
      record(this.drill.id, h);
      this.conclude(
        {
          title: this.drill.name,
          result: won > 0 ? `You win, ${h}\u2013${t}` : `They win, ${t}\u2013${h}`,
          hint: won < 0 ? 'In goal, watch the hips as the foot comes down. They point to the corner.' : h - t < 2 ? 'Win by two for another shell.' : h - t < 3 ? 'Win by three for all three shells.' : 'Three shells. They will hit them harder next time.',
        },
        h,
        won < 0 ? 0 : Math.min(3, h - t),
      );
      this.ending = won;
      this.comeOut(won > 0);
      return;
    }
    const even = duel.hers.length === duel.theirs.length;
    if (!even) {
      this.theirTurn();
      return;
    }
    duel.away = false;
    this.camNew = true;
    this.shot = duel.hers.length;
    this.guard();
    this.nextBall();
    if (duel.sudden) this.hud.say('Sudden death', 'note', 1.6);
  }
  private ending: 1 | -1 | 0 = 0;

  /** Out from the goal at the end of it, arms up or head down. */
  private comeOut(glad: boolean): void {
    this.playing.move = glad ? 'cheer' : 'rue';
    this.playing.t = 0;
    const p = this.deps.state.player;
    this.toWorld(v1.set(0, 0, this.halfL - 13), p.position);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
    p.yaw = this.yaw + (glad ? 0 : 0.5);
    this.aim = 0;
    this.camNew = true;
    this.go('rest');
  }

  /** The next of the five at her, or how many she stopped. */
  private keptOut(): void {
    this.playing.lean = 0;
    if (this.results.length < SHOTS) {
      this.theirTurn();
      return;
    }
    this.crowd.callBack();
    const n = this.results.filter((r) => r !== 'goal').length;
    const beaten = record(this.drill.id, n);
    const { verdict } = this;
    this.conclude(
      {
        title: this.drill.name,
        result: `${n} of ${SHOTS} saved`,
        best: this.bested(beaten),
        hint: n > 3 ? 'Three shells. She will hit them harder next time.' : verdict && this.dives < 2 ? 'Pick a corner and dive, just as the ball is struck. Even the wrong one is better than none.' : verdict && !verdict.startsWith('Gr') ? `The last one: ${verdict.charAt(0).toLowerCase()}${verdict.slice(1)}.` : 'Dive as the ball is struck. The hips point to the corner.',
      },
      n,
    );
    this.showScore();
    this.ending = n > 2 ? 1 : 0;
    this.verdict = '';
    this.comeOut(n > 2);
  }

  private bested(yes: boolean): string {
    return yes ? 'Your best yet' : `Your best is ${best(this.today ? todayKey() : this.drill.id)}`;
  }

  /** Puts up the card, once. */
  private finale(): void {
    if (!this.card) return;
    this.browse = false;
    this.finish.show(this.card);
    this.card = null;
    this.wasHeld = true;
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

  /** How far out from the main goal line a ball at z is. */
  private out(z: number): number {
    return Math.max(6, this.halfL - z);
  }

  /** Speeds the ball leaves at from `from`, for the aim, loft and curl as they stand. */
  private launch(from: THREE.Vector3, power: number, outV: THREE.Vector3, outSpin: THREE.Vector3): void {
    const [slow, fast] = this.drill.speed;
    const s = lerp(slow, fast, power);
    if (!this.drill.penalty) {
      this.send(s, this.aim + this.sway, this.loft, outV, outSpin);
      return;
    }
    const far = this.halfL - from.z;
    this.solve(from, s, this.want.x + this.sway * far, this.want.y, outV, outSpin);
  }

  /** A penalty is struck at a spot in the goal, so this works back to the angles that put it there. */
  private solve(from: THREE.Vector3, speed: number, x: number, y: number, outV: THREE.Vector3, outSpin: THREE.Vector3): void {
    const make = MAKES[this.sport === 'football' ? 'football' : 'sliotar'];
    const line = this.halfL + make.r;
    const far = line - from.z;
    let turn = Math.atan2(x - from.x, far);
    let loft = 0.12;
    for (let go = 0; go < 5; go++) {
      this.send(speed, turn, loft, outV, outSpin);
      const p = t1.copy(from);
      const v = t2.copy(outV);
      const spin = t3.copy(outSpin);
      for (let i = 0; i < 260 && p.z < line; i++) {
        t4.copy(p);
        fly(p, v, spin, make, this.flight.wind, 1 / 120);
        spin.multiplyScalar(1 - 0.12 / 120);
      }
      const k = (line - t4.z) / Math.max(1e-6, p.z - t4.z);
      turn += clamp((x - lerp(t4.x, p.x, k)) / far, -0.3, 0.3);
      loft = clamp(loft + (y - lerp(t4.y, p.y, k)) / far, -0.02, 0.7);
    }
    this.send(speed, turn, loft, outV, outSpin);
  }

  private send(speed: number, turn: number, loft: number, outV: THREE.Vector3, outSpin: THREE.Vector3): void {
    outV.set(Math.sin(turn) * Math.cos(loft), Math.sin(loft), Math.cos(turn) * Math.cos(loft)).multiplyScalar(speed);
    const back = this.sport === 'football' ? 9 : 14;
    outSpin.set(-Math.cos(turn) * back, -this.curl * (this.sport === 'football' ? 26 : 46), Math.sin(turn) * back);
  }

  /** Flies the scout from `from` as if struck now. Seconds to the line, or null if it never gets there. */
  private tryOut(from: THREE.Vector3, v: THREE.Vector3, spin: THREE.Vector3): number | null {
    const s = this.scoutBall;
    s.kind = this.ball.kind;
    s.position.copy(from);
    s.velocity.copy(v);
    s.spin.copy(spin);
    s.resting = s.netted = false;
    this.scout.wind.copy(this.flight.wind);
    this.scoutLine = null;
    this.scoutPost = false;
    const dt = 1 / 60;
    let landed = false;
    for (let t = 0; t < 4 && !s.resting; t += dt) {
      this.scout.update(s, dt);
      if (this.scoutLine) return t;
      if (!landed && s.position.y < 0.2 && s.velocity.y > 0 && t > 0.15) {
        landed = true;
        this.land.copy(s.position);
      }
    }
    if (!landed) this.land.copy(s.position);
    return null;
  }
  private land = new THREE.Vector3();

  /** Puts the ring where a ball struck now would go. */
  private foresee(from: THREE.Vector3, v: THREE.Vector3, spin: THREE.Vector3): void {
    const { mark } = this;
    const got = this.tryOut(from, v, spin) !== null;
    const line = this.scoutLine as { x: number; y: number } | null;
    if (!got || !line || this.scoutBall.position.z < 0) {
      mark.x = this.land.x;
      mark.y = Math.max(0.15, this.land.y);
      mark.z = this.land.z;
      mark.result = this.scoutPost ? 'post' : 'short';
      return;
    }
    mark.x = line.x;
    mark.y = line.y;
    mark.z = this.halfL;
    mark.result = this.judge(line.x, line.y, !this.full && Math.hypot(from.x, this.halfL - from.z) >= 40);
  }

  private judge(x: number, y: number, far: boolean): Result {
    if (Math.abs(x) >= GOAL.half) return 'wide';
    return y < GOAL.bar ? 'goal' : this.sport === 'football' && far ? 'two' : 'point';
  }

  private strike(): void {
    const b = this.ball;
    const p = this.deps.state.player;
    const roaming = !this.drill.spots.length;
    if (roaming) {
      // From wherever the hands or the hurley let it go.
      const [mx, my, mz] = MEET[this.drill.strike];
      this.toField(p.position, v1);
      const yaw = p.yaw - this.yaw;
      b.position.set(v1.x + mx * Math.cos(yaw) + mz * Math.sin(yaw), my, v1.z - mx * Math.sin(yaw) + mz * Math.cos(yaw));
    }
    if (this.drill.strike === 'lift') b.position.y = MEET.lift[1];
    this.launch(b.position, this.power, b.velocity, b.spin);
    // She has run on a step or two since the button was let go: still put it where the ring was.
    if (roaming && this.mark.z >= this.halfL) {
      for (let go = 0; go < 3; go++) {
        if (this.tryOut(b.position, b.velocity, b.spin) === null) break;
        this.aim += clamp((this.mark.x - (this.scoutLine as unknown as { x: number }).x) / this.out(b.position.z), -0.2, 0.2);
        this.launch(b.position, this.power, b.velocity, b.spin);
      }
    }
    b.live = true;
    b.resting = false;
    this.from.copy(b.position);
    this.far = Math.hypot(b.position.x, this.halfL - b.position.z) >= 40;
    this.look.startTrail(b.position);
    this.toWorld(b.position, this.ballWorld);
    this.tape.strike();
    const { events } = this.ctx;
    if (this.sport === 'football') events.emit('gaa:kick', { position: this.ballWorld, power: this.power, from: this.drill.strike === 'kick' ? 'ground' : 'hands' });
    else events.emit('gaa:puck', { position: this.ballWorld, power: this.power });
    this.sendBosun();
    this.thump(this.power, this.drill.strike !== 'punt' && this.drill.strike !== 'swing');
    this.go('flight');
  }

  /** Works out where this one crosses the line, and sends Bosun after it if it is one he might reach. */
  private sendBosun(): void {
    if (this.errand) return;
    const { ball } = this;
    const t = this.tryOut(ball.position, ball.velocity, ball.spin) ?? 4;
    // A widened copy, since that is changed inside the callback.
    const line = this.scoutLine as { x: number; y: number } | null;
    if (!line || this.scoutBall.position.z < 0 || Math.abs(line.x) > GOAL.half + 0.8 || line.y > GOAL.bar + 0.4) return;
    const reach = 0.6 + Math.max(0, t - REACT[this.ball.kind]) * (this.ball.kind === 'football' ? 6.2 : 4.2);
    // From the spot he has to guess, and he is a dog. But he remembers where the last ones went.
    const side = Math.abs(line.x) > 0.9 ? Math.sign(line.x) : 0;
    const same = side ? this.sides.filter((q) => q === side).length : 0;
    // In a game he has six pairs of legs to look through.
    const fooled = this.match ? this.rng() < 0.5 : !!this.drill.penalty && side !== 0 && this.rng() < (this.level || this.shot ? 0 : 1) + FOOLED[this.level] + 0.12 * this.help - 0.17 * same;
    if (this.drill.penalty) this.sides = [side, ...this.sides].slice(0, 2);
    const x = clamp(fooled ? -line.x : line.x, -Math.min(reach, 2.7), Math.min(reach, 2.7));
    const y = clamp(line.y, 0.3, 1.55);
    const at = this.toWorld(v1.set(x, y, this.halfL - 0.45), new THREE.Vector3());
    this.deps.life.command({ do: 'dive', at, seconds: Math.max(0.18, t - 0.03) });
    this.tape.leap(at, Math.max(0.18, t - 0.03));
    if (!fooled && Math.hypot(x - line.x, y - line.y) < 0.37) this.save = { x: line.x, y: line.y, z: this.halfL - 0.5 };
  }

  private touched(b: Ball, t: Touch): void {
    const { events } = this.ctx;
    const position = this.toWorld(b.position, v3);
    if (t.what === 'bounce') {
      events.emit('gaa:bounce', { position, speed: t.speed, ball: b.kind });
      if (t.speed > 4.5 && this.active && this.beyond(b) < 0) this.look.tear(b.position, b.velocity.x, b.velocity.z, clamp((t.speed - 4) / 16) * 0.6, this.rng);
    }
    else if (t.what === 'post') {
      events.emit('gaa:post', { position, speed: t.speed });
      if (b === this.ball) {
        this.grazed = true;
        if (this.active) this.buzz(30, 0.5);
      }
    } else if (t.what === 'net') {
      events.emit('gaa:net', { position, speed: t.speed });
      this.pitch.hitNet(b.position.x, b.position.y, b.position.z, t.speed);
    } else if (t.what === 'line' && b === this.ball && this.phase === 'flight') {
      this.tape.cross();
      this.settle(this.judge(t.x, t.y, this.far), t.end);
    } else if (t.what === 'line' && b === this.ball && this.full) {
      this.tape.cross();
      // Two points for a long one came in long after this was played.
      this.full.settled(this.judge(t.x, t.y, false), t.end);
    } else if (t.what === 'line' && b === this.ball && this.match) {
      this.tape.cross();
      this.match.settled(this.judge(t.x, t.y, this.far));
    } else if (t.what === 'line' && b === this.ball && this.phase === 'shot') {
      this.settle(this.judge(t.x, t.y, false), t.end);
    }
  }

  private settle(result: Result, end: 1 | -1 = 1): void {
    if (this.duel) {
      this.settleDuel(this.duel, result, end);
      return;
    }
    if (this.minding) {
      this.settleKept(result, end);
      return;
    }
    this.outcome = result;
    const scored = worth(result) > 0;
    add(this.tally, result);
    this.results.push(result);
    this.streak = scored ? this.streak + 1 : 0;
    if (scored) {
      this.crowd.gate.tell();
      this.buzz(result === 'goal' ? GREAT : SCORED, 0.7);
    }
    this.showScore();
    this.hud.shout(result, this.streak >= 3 && result !== 'goal' ? `${result === 'two' ? 'Two points' : 'Over the bar'}\n${this.streak} in a row` : undefined);
    if (scored) this.pitch.raise(result === 'goal' ? 'green' : result === 'two' ? 'orange' : 'white', end);
    this.toWorld(this.ball.position, v3);
    this.ctx.events.emit('gaa:score', { position: v3, kind: result === 'short' || result === 'post' ? 'wide' : result });
    this.playing.move = scored ? 'cheer' : 'rue';
    this.playing.t = 0;
    this.look.endTrail();
    this.go('after');
  }

  /** One of the five at her is over. */
  private settleKept(struck: Result, end: 1 | -1): void {
    const result: Result = struck === 'point' || struck === 'two' ? 'wide' : struck;
    const goal = result === 'goal';
    this.outcome = result;
    this.results.push(result);
    this.showScore();
    this.taker.after = 0;
    this.taker.glad = goal;
    this.hud.say(goal ? 'Goal' : this.tipped ? 'Fingertips! Round the post' : result === 'saved' ? 'You saved it!' : result === 'post' ? 'Off the post' : 'Wide', goal ? 'wide' : 'goal', 2);
    const said = this.crowd.visited ? `Gr\u00e1inne: <q>${this.banter.pick(goal ? 'goal' : this.tipped ? 'tipped' : 'saved', this.rng)}</q>` : '';
    if (this.dive.way) this.dives++;
    this.verdict = goal ? this.whyNot() : said;
    if (!goal && !this.dive.way) {
      this.playing.move = 'cheer';
      this.playing.t = 0;
    }
    if (goal) this.pitch.raise('green', end);
    this.toWorld(this.ball.position, v3);
    this.ctx.events.emit('gaa:score', { position: v3, kind: result === 'short' || result === 'post' ? 'wide' : result, theirs: true });
    this.look.endTrail();
    // He tidies up, and leaves them beside the post.
    if (!goal) this.fetch(this.ball, this.toWorld(v1.set(4.6, 0, this.halfL - 0.6), new THREE.Vector3()));
    this.go('after');
  }

  /** In a shoot-out only a goal counts. */
  private settleDuel(duel: Duel, struck: Result, end: 1 | -1): void {
    const over = struck === 'point' || struck === 'two';
    const result: Result = over ? 'wide' : struck;
    const theirs = duel.away;
    (theirs ? duel.theirs : duel.hers).push(result);
    this.outcome = result;
    this.showScore();
    if (theirs) {
      this.taker.after = 0;
      this.taker.glad = result === 'goal';
      if (result === 'goal') this.verdict = this.whyNot();
      this.hud.say(result === 'goal' ? 'They score' : this.tipped ? 'Fingertips! Round the post' : result === 'saved' ? 'You saved it!' : over ? 'Over the bar' : result === 'post' ? 'Off the post' : 'They miss', result === 'goal' ? 'wide' : 'goal', 2);
      if (result !== 'goal' && !this.dive.way) {
        this.playing.move = 'cheer';
        this.playing.t = 0;
      }
    } else {
      if (result === 'goal') this.buzz(GREAT, 0.7);
      this.hud.shout(result, over ? 'Over the bar\nOnly goals count here' : result === 'goal' ? 'Goal!' : undefined);
      this.playing.move = result === 'goal' ? 'cheer' : 'rue';
      this.playing.t = 0;
    }
    if (result === 'goal') this.pitch.raise('green', end);
    this.toWorld(this.ball.position, v3);
    this.ctx.events.emit('gaa:score', { position: v3, kind: result === 'short' || result === 'post' ? 'wide' : result, theirs });
    this.look.endTrail();
    this.go('after');
  }

  /* ---------------------------------------------------------------- every frame, while playing */

  play(dt: number, input: Input): void {
    this.jolt = Math.max(0, this.jolt - dt);
    dt = this.lag(dt);
    if (!this.show) this.deps.state.slow = this.jolt > 0 ? HELD : undefined;
    if (this.phase === 'shot') dt *= SLOW;
    const p = this.deps.state.player;
    if (input.device !== this.device) {
      this.device = input.device;
      this.hud.bar(input.device);
    }
    this.hud.whole(!!this.full);
    if (!this.game || this.show) this.astray = false;
    if (!this.astray) this.hud.stray(null);
    if (this.finish.open) {
      this.since += dt;
      this.playing.t += dt;
      this.hud.cue.show('', input.device);
      const choice = this.finish.ask(input);
      if (choice === 'leave') this.stop();
      else if (choice === 'again') this.replay();
      else if (choice === 'next') {
        const list = DRILLS[this.side];
        const next = this.way.next(this.id, list.map((d) => d.id));
        this.wasHeld = true;
        this.choose(this.side, list.findIndex((d) => d.id === next));
      }
      return;
    }
    if (this.games.open) {
      const pick = this.games.ask(input);
      if (!pick) return;
      this.games.show(null);
      this.wasHeld = true;
      if (pick !== 'close') this.choose(pick.sport, pick.drill);
      return;
    }
    // In a game the jump button is hers, and not the way to the next drill.
    const tapped = this.game || this.show ? [this.hud.takeTap(), input.take('jump')].some(Boolean) : false;
    const touched = this.hud.takeTouch();
    // Anything at all sends a replay on its way, and does nothing else.
    const any = this.hud.takeAny();
    const asked = this.hud.ask(input);
    const ask = this.show ? null : asked;
    if (ask === 'leave') {
      this.stop();
      return;
    }
    // The match is the day's own business: there is no swapping it for a drill half way.
    if (ask && !(this.full && this.hud.told)) this.browse = true;
    // Once the ball is dead, or at once if there is a whole game to give up.
    if (this.browse && !this.show && (this.game || this.phase === 'ready' || this.phase === 'after' || (this.phase === 'face' && this.taker.t < -RUN_UP))) {
      this.browse = false;
      const now = { sport: this.side, drill: this.pick[this.side] };
      if (this.game) this.choose(this.side, 0);
      this.hud.cue.show('', input.device);
      this.games.show(now, input.device);
      return;
    }

    this.since += dt;
    if (this.show) {
      this.playShow(dt, input, tapped || touched || any || !!asked);
      return;
    }
    if (this.full) {
      this.playFull(dt, input, tapped || (touched && this.full.idle));
      return;
    }
    if (this.match) {
      this.playMatch(dt, input, tapped);
      return;
    }
    // The jump button does as well: there is nothing else here for it to do.
    const held = input.useHeld || input.jumpHeld;
    const press = held && !this.wasHeld;
    this.wasHeld = held;
    // Pressed while the last one was still going, and still held: it counts as soon as she is ready.
    this.eager = held && !this.inGoal && (press || this.eager);
    input.take('jump');
    input.take('use');
    input.take('confirm');
    this.wonder(dt, input);
    const roaming = !this.drill.spots.length;
    const { playing } = this;

    // Aim is free until boot meets ball.
    if (this.phase === 'ready' || this.phase === 'load') {
      this.steer(dt, input, roaming);
      if (!roaming) {
        this.footing();
        this.toWorld(this.stand, p.position);
        p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
        p.yaw = this.yaw + this.facing(0);
      }
    }
    if (roaming) this.run(dt, input);
    const keeping = this.inGoal && this.phase !== 'rest';
    if (keeping) this.keepGoal(dt, input, press);

    switch (this.phase) {
      case 'ready':
        playing.load = damp(playing.load, 0, 8, dt);
        playing.t += dt;
        this.sway = 0;
        if (press || this.eager) {
          this.eager = false;
          this.swayFrom = this.rng() * 6.28;
          if (roaming) this.square();
          this.go('load');
        }
        break;
      case 'load':
        this.power = Math.min(1, this.since / FILL);
        this.over = Math.max(0, this.since - FILL);
        // The first few wait for her at the right strength.
        if (this.easy && this.good.to && this.power > this.good.to) {
          this.power = this.good.to;
          this.over = 0;
        }
        playing.load = damp(playing.load, 1, 7, dt);
        this.sway = this.waver();
        playing.t += dt;
        if (!held) {
          this.power = Math.max(0.08, this.power);
          // And letting go too soon still gets it there.
          if (this.easy && this.good.to) this.power = clamp(this.power, this.good.from, this.good.to);
          if (!this.today) this.way.struck();
          // One last look, so that the ring shows this strike and not the frame before it.
          this.guide();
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
        this.follow(dt, input);
        this.watch();
        break;
      case 'shot':
        this.meet();
        break;
      case 'after':
        if (keeping) {
          this.taker.after = this.since;
          if (this.since > 3 || ((press || this.onwards.ask(Math.hypot(input.move.x, input.move.y), dt, Infinity)) && this.since > 0.9)) this.turnOver();
          break;
        }
        playing.t += dt;
        this.follow(dt, input);
        // A keen player can have the next one at once.
        if (this.outcome === 'goal' && this.since > 0.9 && !this.idle && !this.worthAgain()) {
          // Beaten, and he wants the whole island to know.
          this.idle = true;
          this.deps.life.command({ do: 'howl' });
        }
        // The picture is of the ball by now, so a push that is meant for her brings the next one.
        if ((press || this.onwards.ask(Math.hypot(input.move.x, input.move.y), dt, 1.2)) && this.since > 0.7) this.moveOn();
        else if (this.outcome === 'goal' && this.worthAgain() && this.since > 1.7) {
          if (!this.again(this.duel ? 'Your winning goal' : 'Your goal', () => this.moveOn())) this.shown += 1;
        } else if (this.since > (this.outcome === 'goal' ? 3.6 : 2.2)) this.moveOn();
        break;
      case 'rest':
        playing.t += this.duel || this.minding ? dt : 0;
        if (this.since > (this.duel ? 2.2 : 1.1)) this.finale();
        break;
    }
    this.guide();
    this.tips();
    this.hud.goalie(this.inGoal);
    this.hud.clear(this.phase !== 'ready' && this.phase !== 'rest');
    this.hud.power(this.phase === 'load' ? this.power : this.phase === 'ready' && !roaming ? 0 : -1, this.over > STEADY);
    this.signal(input.device);
    this.hud.wind(Math.hypot(this.flight.wind.x, this.flight.wind.z), this.aim - Math.atan2(this.flight.wind.x, this.flight.wind.z));
  }

  private browse = false;

  private replay(): void {
    this.wasHeld = true;
    this.startRound();
  }

  /** The first few balls ever, but not when others are being given the same ones. */
  private get easy(): boolean {
    return this.easing && !this.today;
  }
  private easing = false;

  /** When to press, hold and let go: until she has the hang of it, and again if she stands there wondering. */
  private signal(device: Input['device']): void {
    const { phase, way } = this;
    const { good } = this;
    let state: '' | 'press' | 'hold' | 'go' = '';
    if (!this.inGoal) {
      if (phase === 'ready' && (!way.handy || this.since > 7)) state = 'press';
      // Easing off is no good once it is past the best of it, so it still says go.
      if (phase === 'load' && !way.handy) state = this.power >= good.from && good.to && (!this.drill.penalty || this.mark.result === 'goal') ? 'go' : 'hold';
    }
    this.hud.cue.show(state, device);
  }

  /** Works out a few of the strengths each frame, then colours the meter with them. */
  private measure(): void {
    const { phase, drill, bins, good } = this;
    if (phase !== 'load' && phase !== 'ready') return;
    // To begin with, nobody misses twice running for want of timing.
    if (phase === 'ready') this.easing = this.way.fresh || (this.level === 0 && !this.streak && this.shot > 0) || this.shot < 3 * this.help;
    if (drill.penalty) {
      // It goes to the ring however it is struck, but he gets to the slow ones.
      good.from = 0.55;
      good.to = 1;
      this.hud.paint(HARDER);
      return;
    }
    const from = this.origin(t5);
    const { sway } = this;
    this.sway = 0;
    const keep = this.mark;
    this.mark = this.trial;
    for (let i = 0; i < 2; i++) {
      this.bin = (this.bin + 1) % BINS;
      this.launch(from, (this.bin + 0.5) / BINS, t6, t7);
      this.foresee(from, t6, t7);
      bins[this.bin] = this.trial.result;
    }
    this.mark = keep;
    this.sway = sway;
    if (this.bin > 1) return;
    // The longest stretch that goes over: under the bar he has it, more often than not.
    let [at, long] = [0, 0];
    for (let i = 0, run = 0; i < BINS; i++) {
      run = bins[i] === 'point' || bins[i] === 'two' ? run + 1 : 0;
      if (run > long) [at, long] = [i - run + 1, run];
    }
    good.from = long ? (at + Math.min(0.6, long / 2)) / BINS : 0;
    good.to = long ? (at + long - Math.min(0.6, long / 2)) / BINS : 0;
    this.hud.paint(`linear-gradient(90deg, ${bins.map((r, i) => `${PAINT[r]} ${((100 * i) / BINS).toFixed(1)}% ${((100 * (i + 1)) / BINS).toFixed(1)}%`).join(', ')})`);
  }
  private trial = { x: 0, y: 0, z: 0, result: 'short' as Result };

  /** Where a ball struck now would leave from. */
  private origin(p: THREE.Vector3): THREE.Vector3 {
    const { strike } = this.drill;
    if (this.drill.spots.length) {
      p.copy(this.ball.position);
      if (strike === 'lift') p.y = MEET.lift[1];
      return p;
    }
    this.toField(this.deps.state.player.position, p);
    return p.set(p.x + Math.sin(this.aim) * 0.5, MEET[strike][1], p.z + Math.cos(this.aim) * 0.5);
  }

  /** Moves the aim: mouse, drag, right stick, arrow keys and left stick all do the same thing. */
  private steer(dt: number, input: Input, roaming: boolean): void {
    const { look, move } = input;
    const { penalty } = this.drill;
    const loading = this.phase === 'load';
    this.lookIdle = Math.abs(look.x) > 1e-4 ? 0 : this.lookIdle + dt;
    // A thumb on glass is coarser than a mouse.
    const fine = input.device === 'touch' ? 0.36 : 0.62;
    // While she is running about, the same keys run.
    const keys = !roaming || loading;
    const bending = keys && input.run && input.device !== 'touch';
    const x = keys && !bending ? move.x : 0;
    const y = keys && !roaming ? move.y : 0;
    if (bending) this.curl = clamp(this.curl + move.x * 1.8 * dt, -1, 1);
    // A tap nudges it, holding sweeps it.
    this.keyed = Math.abs(x) > 0.05 || Math.abs(y) > 0.05 ? this.keyed + dt : 0;
    const pace = lerp(CREEP[0], CREEP[1], clamp(this.keyed / 0.6)) * dt;
    if (penalty) {
      const far = this.out(this.ball.position.z);
      const { want } = this;
      // The same hand moves the ring the same way across the goal from either spot.
      // It cannot be aimed at nothing until she has scored a few.
      const [wide, high] = this.level ? [4.4, 3.6] : [2.95, 2.2];
      want.x = clamp(want.x + look.x * fine * 14 - x * pace, -wide, wide);
      want.y = clamp(want.y + look.y * fine * 14 + y * pace * 0.7, 0.16, high);
      this.aim = Math.atan2(want.x - this.ball.position.x, far);
      return;
    }
    const from = roaming ? this.toField(this.deps.state.player.position, v1).z : this.ball.position.z;
    this.aim += look.x * (roaming && !loading ? 1 : fine) - (x * pace) / this.out(from);
    this.loft = clamp(this.loft + look.y * 0.6 + y * 0.45 * dt, 1 * DEG, 62 * DEG);
    if (this.turnTo !== null) {
      if (this.lookIdle === 0 || x !== 0) this.turnTo = null;
      else this.aim = dampAngle(this.aim, this.turnTo, 9, dt);
    }
  }

  /** With no mouse in hand there is no way to turn while running, so drawing back the leg brings her round to the goal. */
  private square(): void {
    if (this.lookIdle < 0.8) return;
    const at = this.toField(this.deps.state.player.position, v1);
    const goal = Math.atan2(-at.x, this.halfL - at.z);
    const off = Math.abs(Math.atan2(Math.sin(goal - this.aim), Math.cos(goal - this.aim)));
    if (off > Math.atan2(GOAL.half, this.halfL - at.z)) this.turnTo = goal;
  }

  /** How far off line a held kick has drifted, radians. Always drawn, so it can be waited out. */
  private waver(): number {
    const t = this.since;
    // A penalty stays where she put it. Only holding on too long shakes that.
    const wide = this.drill.penalty || this.easy ? 0 : SWAY * WANDER[this.level] * (this.level > 2 ? STILL[this.drill.strike] ?? 1 : 1) * this.power;
    const shaky = clamp((this.over - STEADY) / 1.2) * (this.drill.penalty ? 0.05 : 0.06);
    return wide * Math.sin(this.swayFrom + t * 3.6) + shaky * (Math.sin(t * 13) + 0.6 * Math.sin(t * 21.7)) * 0.7;
  }

  /** The first goal of a round, or in a shoot-out the one that wins it. Any more would only hold up play. */
  private worthAgain(): boolean {
    return this.shown === 0 && (!this.duel || this.duel.won === 1);
  }

  private moveOn(): void {
    if (this.duel) {
      this.turnOver();
      return;
    }
    this.shot += 1;
    const { spots, id } = this.drill;
    if (this.shot >= this.balls) {
      const total = this.tally.goals * 3 + this.tally.points;
      const good = this.results.filter((r) => worth(r) > 0).length;
      const beaten = record(id, total);
      this.conclude(
        {
          title: this.today ? TODAY : this.drill.name,
          result: `${total} ${total === 1 ? 'point' : 'points'}, ${good} from ${this.balls}`,
          best: this.bested(beaten),
          hint: this.advice(total),
          share: this.today ? shareText(this.results, this.tally, shareLink(this.ctx.seed)) : undefined,
        },
        total,
      );
      if (this.today) this.ctx.events.emit('sport:result', {
        id: 'pitch', score: (100 * good) / this.balls, note: `${good} from ${this.balls}, ${this.tally.goals}-${String(this.tally.points).padStart(2, '0')}`,
      });
      this.showScore();
      this.playing.move = good * 2 >= this.balls ? 'cheer' : 'rue';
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
      this.parry();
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

  /** Off his chest and away to the side. */
  private parry(): void {
    const b = this.ball;
    this.save = null;
    b.velocity.z *= -0.32;
    b.velocity.x = b.velocity.x * 0.3 + (b.position.x >= 0 ? 1 : -1) * (1.5 + this.rng() * 2);
    b.velocity.y = 1.5 + this.rng() * 1.5;
    this.toWorld(b.position, v3);
    this.ctx.events.emit('gaa:catch', { position: v3 });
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
  private follow(dt: number, input: Input): void {
    if (!this.drill.spots.length) return;
    const p = this.deps.state.player;
    const { playing, fresh } = this;
    const { move } = input;
    // Her foot has to come down first. After that she goes where she is pushed.
    if (fresh.ask(Math.hypot(move.x, move.y), dt) && (this.phase === 'after' || playing.t > 0.4)) {
      if (playing.move !== 'free') {
        playing.move = 'free';
        playing.t = 0;
      }
      this.run(dt, input);
      return;
    }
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
    const free = this.phase === 'ready';
    // Drawing back, left and right aim instead.
    const mx = this.phase === 'load' ? 0 : input.move.x;
    const my = input.move.y;
    const amount = Math.min(1, Math.hypot(mx, my));
    const a = this.yaw + this.aim;
    const s = Math.sin(a);
    const c = Math.cos(a);
    const wx = s * my - c * mx;
    const wz = c * my + s * mx;
    const loading = this.phase === 'load';
    const pace = free ? (input.run ? 6.9 : 4.7) : this.drill.spots.length ? JOG : loading ? 2.6 : this.phase === 'run' ? 1.7 : this.phase === 'after' ? 3 : 1.2;
    p.velocity.x = damp(p.velocity.x, wx * pace, 8, dt);
    p.velocity.z = damp(p.velocity.z, wz * pace, 8, dt);
    if (loading) p.yaw = dampAngle(p.yaw, this.yaw + this.facing(0.35), 9, dt);
    else if (this.phase !== 'run' && (this.phase !== 'flight' || this.drill.spots.length) && amount > 0.08) p.yaw = dampAngle(p.yaw, Math.atan2(wx, wz), 10, dt);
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

  /** Dots along the first part of the flight, and a ring where it will end up. What they show is what will happen. */
  private guide(): void {
    const { phase } = this;
    if (!this.inGoal) this.measure();
    if (this.inGoal) {
      this.look.show(0);
      const { hands, reach } = this;
      hands.x = reach.x;
      hands.y = reach.y;
      hands.z = this.halfL - 0.4;
      this.look.ring(hands, !this.duel && (phase === 'face' || phase === 'shot') && !this.dive.gone ? (reach.way ? 1 : 0.4) : 0);
      return;
    }
    if (phase === 'run' || phase === 'flight') {
      this.look.show(0);
      this.look.ring(this.mark, 0.75);
      return;
    }
    if (phase !== 'load' && (phase !== 'ready' || !this.drill.spots.length)) {
      this.look.show(0);
      this.look.ring(this.mark, 0);
      return;
    }
    // Before the press it shows a good strike from here, so that only the aim is to be thought of.
    const { good } = this;
    const power = phase === 'load' ? Math.max(0.08, this.power) : good.to ? clamp(this.drill.par, good.from, good.to) : this.drill.par;
    const p = this.origin(v1);
    const v = v2;
    this.launch(p, power, v, v3);
    this.foresee(p, v, v3);
    const make = MAKES[this.sport === 'football' ? 'football' : 'sliotar'];
    const path = this.look.path;
    const dt = this.drill.penalty ? 0.0065 : 0.0125;
    for (let i = 0; i < DOTS; i++) {
      path.setXYZ(i, p.x, Math.max(0.04, p.y), p.z);
      for (let k = 0; k < 3; k++) fly(p, v, v3, make, this.flight.wind, dt);
    }
    this.look.show(phase === 'load' ? 1 : 0.5);
    this.look.ring(this.mark, 1);
  }

  /** Plain words for somebody who has stopped, and the card for somebody who has gone. */
  private wonder(dt: number, input: Input): void {
    const { still, phase } = this;
    if (phase !== 'ready' && phase !== 'load') return still.reset();
    still.update(dt, input);
    if (!still.gone || this.today) return;
    still.reset();
    this.card = { title: this.drill.name, result: 'Whenever you are ready', hint: 'Hold the button, and let go in the colour. The ball goes to the ring.' };
    this.go('rest');
  }

  private tips(): void {
    const strike = this.sport === 'football' ? 'Kick' : 'Strike';
    // In goal it is a swipe, and there is nothing on the button.
    this.hud.first(this.inGoal || this.duel?.away ? '' : strike, this.inGoal || this.duel?.away ? '' : 'hold');
    if (this.still.wondering && !this.inGoal) {
      const { device } = this;
      this.hud.tip(`Hold down ${device === 'touch' ? `<b>${strike}</b>` : device === 'gamepad' ? '<kbd>X</kbd>' : '<kbd>E</kbd>'}, and let go when the marker is in the colour`);
      return;
    }
    if (this.inGoal && this.phase === 'after') {
      this.hud.tip(this.verdict);
      return;
    }
    if (this.inGoal && !this.duel) {
      const { length } = this.results;
      const how =
        this.device === 'touch'
          ? 'You are in goal. Swipe towards a corner to dive there'
          : this.device === 'gamepad'
            ? 'You are in goal. Point with the stick, then <kbd>X</kbd> to dive'
            : 'You are in goal. Point with <kbd>A</kbd><kbd>D</kbd><kbd>W</kbd><kbd>S</kbd> or the mouse, then <kbd>E</kbd> or click to dive';
      const when = `Wait for the run. Dive just as the ${this.sport === 'football' ? 'foot meets' : 'hurley meets'} the ball`;
      this.hud.tip(this.phase !== 'face' || length > 2 ? '' : length === 0 ? how : length === 1 ? when : this.sport === 'football' ? 'The hips turn towards the corner. The eyes may be lying' : 'A sliotar has further to come. Watch it leave the hurley');
      return;
    }
    if (this.duel?.away) {
      const how = this.device === 'touch' ? 'Swipe left or right to dive' : this.device === 'gamepad' ? 'Left or right to dive' : '<kbd>A</kbd> or <kbd>D</kbd> to dive';
      const { length } = this.duel.theirs;
      this.hud.tip(this.phase !== 'face' || length > 2 ? '' : length ? 'Watch the hips as the foot comes down. Go too soon and they will see it' : `You are in goal. ${how}, or stay where you are`);
      return;
    }
    const { device, results } = this;
    const { penalty, spots } = this.drill;
    const bends = this.level > 0;
    let text = '';
    if (this.phase === 'after' && this.outcome) text = this.lesson(this.outcome);
    if (this.phase === 'ready' && results.length < 3) {
      const hold = device === 'touch' ? `<b>${strike}</b>` : device === 'gamepad' ? '<kbd>X</kbd>' : '<kbd>E</kbd> or the mouse button';
      const aim =
        device === 'touch'
          ? 'Slide either thumb to aim'
          : device === 'gamepad'
            ? 'Aim with either stick'
            : 'Aim with the mouse or <kbd>A</kbd><kbd>D</kbd><kbd>W</kbd><kbd>S</kbd>';
      const colours = 'Gold is over the bar, 1 point. Green is a goal, 3 points';
      if (!spots.length) text = results.length ? (results.length === 1 ? colours : '') : `Run anywhere. Hold ${hold}, and let go in the colour`;
      else if (!results.length) text = penalty ? `${aim} into a corner. Hold ${hold} and let go` : `Hold ${hold}, and let go in the gold`;
      else if (results.length === 1) text = penalty ? 'The ball goes to the ring. Bosun remembers your last corner' : `${aim}. The ring is where it will go`;
      else if (!bends) text = penalty ? '' : colours;
      else if (device !== 'touch') text = `${device === 'gamepad' ? '<kbd>RT</kbd> and left or right bends' : '<kbd>Shift</kbd> with <kbd>A</kbd><kbd>D</kbd> bends'} the ball`;
    }
    // Somebody shoving at her to make her run is told what that does here, and where the running is.
    if (this.phase === 'ready' && spots.length && results.length < 3 && this.keyed > 1) this.shoved = true;
    if (this.phase !== 'ready') this.shoved = false;
    if (this.shoved) text = `That moves the ring, not your feet. For a game where you run, ${device === 'touch' ? 'tap <b>Games</b>' : `press ${device === 'gamepad' ? '<kbd>Y</kbd>' : '<kbd>Q</kbd>'}`}`;
    this.hud.tip(text);
  }
  private shoved = false;

  /** What went wrong, once for each way of missing. */
  private lesson(r: Result): string {
    if (this.taught.has(r) && this.taught.get(r) !== this.results.length) return '';
    const text =
      r === 'saved'
        ? this.drill.penalty
          ? 'He watches where the last one went. Try the other corner'
          : 'Bosun can reach anything under the bar. Over it is safer'
        : r === 'short'
          ? 'Not enough on it. Hold longer, or aim higher'
          : r === 'wide'
            ? 'It has to go between the tall posts. Wait for the ring to leave red'
            : '';
    if (text) this.taught.set(r, this.results.length);
    return text;
  }
  private taught = new Map<Result, number>();

  /* ---------------------------------------------------------------- every frame, playing or not */

  private quiet = 0;
  update(dt: number, state: GameState): void {
    const { player } = state;
    if (this.active) dt = this.lag(dt);
    // A goal is worth lingering over.
    if (this.phase === 'shot' && this.active) dt *= SLOW;
    if (this.outcome === 'goal' && this.phase === 'after' && this.active && !this.inGoal && !this.worthAgain() && !this.show) dt *= lerp(0.24, 1, ease(0.45, 1.0, this.since));
    const away = Math.hypot(player.position.x - this.object.position.x, player.position.z - this.object.position.z);
    this.object.visible = this.active || away < 900;
    if (!this.object.visible) return;
    // When somebody is talking in front of a goal, it is their face that matters.
    if (!this.active) this.pitch.veil(state.cinematic, 0.45);
    this.hud.update(dt);

    // The island's own wind, and a little of the field's.
    const w = state.wind;
    const base = Math.hypot(w.x, w.z);
    const set = this.active ? this.today?.[this.shot] : undefined;
    const way = set ? set.way : (base > 0.01 ? Math.atan2(w.x, w.z) : 2) - this.yaw + this.veer;
    const speed = set ? set.wind : Math.min(8, base * 3.2 + this.breeze) * (0.85 + 0.3 * state.gust);
    // It holds from the moment she lets go, so that the ring keeps its word.
    if (!this.active || (this.phase !== 'run' && this.phase !== 'flight' && this.phase !== 'shot' && !this.game?.inFlight)) this.flight.wind.set(Math.sin(way) * speed, 0, Math.cos(way) * speed);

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
    this.film(dt);
    this.pitch.update(this.show ? dt * this.show.rate : dt, away < 420);
    const hush: Hush = !this.active ? 'easy' : this.phase === 'run' || (this.phase === 'face' && this.taker.t > -RUN_UP) || (this.phase === 'load' && this.power > 0.15) ? 'still' : this.phase === 'flight' || this.phase === 'shot' || this.phase === 'after' || this.phase === 'game' ? 'watch' : 'easy';
    // Between games they watch her, wherever she goes.
    if (!this.active) this.toField(player.position, v2);
    this.crowd.update(dt, away, this.active, hush, this.active ? (this.show ? (this.show.at > this.show.line ? 'goal' : null) : this.game ? this.game.mood : this.mood()) : null, this.show ? (this.show.at - this.show.line) / this.show.rate : this.game ? this.game.since : this.since, this.active ? b.position : v2, this.show ? this.show.rate : 1);
    if (this.full) this.squad?.update(dt, this.show ? this.show.rate : 1, this.full.runners);
    if (!this.crowd.here) this.crowded(false);
    const heard = this.crowd.here ? hush : null;
    if (heard !== this.heard) {
      this.heard = heard;
      this.ctx.events.emit('gaa:crowd', { position: this.toWorld(v1.set(0, 1.5, this.halfL + 5.5), new THREE.Vector3()), hush: heard });
    }
    if (this.quiet > 3) return;
    this.toField(this.ctx.camera.position, eye);
    this.boots();
    // Never too small to follow, once it is off.
    const moving = this.active && (this.phase === 'flight' || this.phase === 'after' || this.phase === 'shot' || !!this.match || !!this.full);
    this.look.least = moving ? across(b.kind === 'football' ? 12 : 9, this.ctx.camera.fov) / 2 : this.active ? across(7, this.ctx.camera.fov) / 2 : 0;
    this.look.update(dt, this.active || rolling ? b : null, eye, this.ctx.renderer.domElement.height, this.ground(b.position.x, b.position.z));
  }

  /** What the wall makes of it. They cheer her saves as loudly as her goals, and one of their own a little less. */
  private mood(): Result | null {
    if (this.phase === 'rest' && this.ending) return this.since < 4 ? 'goal' : null;
    if (this.phase !== 'after') return null;
    if (!this.inGoal) return this.outcome;
    return this.outcome === 'saved' ? 'goal' : this.outcome === 'goal' ? 'point' : this.outcome;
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
      this.lifted(b, t);
    }
  }
  /** Off the grass and up to where the hurley will meet it, `t` seconds from then. */
  private lifted(b: Ball, t: number): void {
    const k = (t + LIFT_AT) / LIFT_AT;
    const r = MAKES[b.kind].r;
    b.position.y = r + (MEET.lift[1] - r) * k + 0.5 * GRAVITY_LIFT * LIFT_AT * LIFT_AT * k * (1 - k);
    b.spin.set(-6, 0, 0);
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
    const within = this.inGoal && this.phase !== 'rest';
    this.pitch.veil(within);
    if (this.show) {
      const { cross, kicked, over } = this.show;
      this.pitch.veil(true, over ? 0.3 : 0.6);
      fov = lowCamera(this.halfL, b, kicked, cross, this.ctx.camera.aspect, over, at, to);
      quick = 60;
    } else if (this.after.on) {
      fov = this.after.camera(narrow > 1, t1, t2);
      this.toField(t1, at);
      this.toField(t2, to);
      quick = 9;
    } else if (this.full) {
      fov = this.full.camera(narrow > 1, at, to, dt, this.ctx.camera.aspect);
      quick = this.full.aiming ? 6 : 5;
    } else if (this.match) {
      fov = this.match.camera(narrow > 1, at, to, this.ctx.camera.aspect);
      quick = this.match.aiming ? 6 : 3.5;
    } else if (within) {
      // From behind the goal, over her shoulder, with the taker between the posts.
      if (this.ctx.camera.aspect < 1) {
        // Held upright, a phone has to stand back over the heads on the wall to get both posts in.
        at.set(0.6, 4.3, this.halfL + 8.6);
        to.set(this.dive.x * 0.15, 0.7, this.halfL - 4);
        fov = 74;
      } else {
        at.set(1.15 + this.dive.x * 0.15, 2.1, this.halfL + 4.4);
        to.set(-0.45 + this.dive.x * 0.15, 0.95, this.halfL - 5);
        fov = 48;
      }
      quick = 5;
    } else if (!watching) {
      const back = (roaming ? 4.9 : this.drill.strike === 'kick' ? 7.1 : 6.2) * narrow;
      const o = roaming || this.phase === 'rest' ? p : b;
      const right = roaming ? 0.75 : this.sport === 'football' || narrow > 1 ? 0.35 : 0.9;
      const up = this.drill.penalty ? 2.0 : 2.4;
      at.set(o.x - s * back - c * right, up, o.z - c * back + s * right);
      const look = this.drill.penalty ? 0.7 + this.want.y * 0.3 : 0.75 + Math.sin(this.loft) * 2.1;
      to.set(o.x + s * 13 - c * right * 0.4, look, o.z + c * 13 + s * right * 0.4);
      fov = this.phase === 'load' ? 46 : 51;
      // In close, to see the corners.
      if (this.drill.penalty) fov -= this.ctx.camera.aspect < 1 ? 4 : this.sport === 'football' ? 10 : 19;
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
      fov = nearer(fov, 0.16);
      quick = 4.5;
    }
    const k = this.camNew ? 1 : 1 - Math.exp(-quick * dt);
    this.camNew = false;
    this.toWorld(at, position);
    this.camAt.lerp(position, k);
    this.toWorld(to, target);
    this.camTo.lerp(target, watching && !this.show ? 1 - Math.exp(-11 * dt) : k);
    this.camFov = this.show ? fov : this.camFov + (fov - this.camFov) * (1 - Math.exp(-(this.phase === 'ready' ? 10 : 4) * dt));
    position.copy(this.camAt);
    target.copy(this.camTo);
    // The view starts forward and settles back.
    this.punch *= Math.exp(-8 * dt);
    const wide = this.camFov * (1 - 0.055 * this.punch);
    if ((this.phase === 'ready' || this.phase === 'load') && !roaming && !this.full && !this.match && !within)
      keepIn(position, target, this.toWorld(b, v3), wide);
    return wide;
  }

  dispose(): void {
    this.finish.dispose();
    this.games.dispose();
    this.hud.dispose();
    this.look.dispose();
    this.pitch.dispose();
    this.crowd.dispose();
    this.object.removeFromParent();
  }
}

const DQ = new THREE.Quaternion();
const GRAVITY_LIFT = 9.81;
