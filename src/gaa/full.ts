/**
 * The match: the parish against the next island, three a side and a goalkeeper each, two short halves and both goals.
 *
 * Everything is in the field's own frame: x to the left, z up the field, with a goal at each end `line` away from the middle.
 * Her side always plays towards +z, which is up the screen. Bodies are 0 her, 1 and 2 her team-mates, 3 Gráinne in
 * goal, 4 to 6 the visitors and 7 their goalkeeper, who is Gráinne's father.
 */
import { even } from '../game/form';
import * as THREE from 'three';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, lerp } from '../core/math';
import type { CueState } from '../pastime/cue';
import type { Runner } from './crowd';
import { fly, MAKES, type Ball } from './flight';
import type { Host } from './match';
import { LEAD, MEET } from './play';
import { holdHer, ONWARD, trail } from './astray';
import { Fresh, jog } from './jog';
import { add, worth, type Result, type Tally } from './score';

/** What the ground lends the match, over what it lends a game on one goal. */
export interface Ground extends Pick<
  Host,
  'line' | 'half' | 'rng' | 'playing' | 'ball' | 'put' | 'held' | 'foresee' | 'ring' | 'trail' | 'emit' | 'shout' | 'step' | 'knocked'
> {
  /** As in a three-a-side, but at either end. */
  solve(from: THREE.Vector3, speed: number, x: number, y: number, end: 1 | -1, v: THREE.Vector3, spin: THREE.Vector3): void;
  /** Where the ball now in the air crosses a goal line, and in how many seconds. */
  crossing(): { t: number; x: number; y: number; end: 1 | -1 } | null;
  /** She has struck it: the jolt that goes with that. */
  thump(power: number): void;
  flag(result: Result, end: 1 | -1): void;
}

export type Role = 'back' | 'mid' | 'forward' | 'keeper';
export interface Player extends Runner {
  /** 0 is hers. */
  team: 0 | 1;
  role: Role;
  /** Which side of the field they lean to, 1 for the left as her side sees it. */
  wing: number;
  vx: number;
  vz: number;
  /** Where to, and how fast. */
  tx: number;
  tz: number;
  pace: number;
  think: number;
  cool: number;
  since: number;
  /** Aimed at, once a kick has begun. */
  goalX: number;
  goalY: number;
  power: number;
  tried: boolean;
}

/** Seconds of play in each half. The clock stops with the ball. */
export const HALF = 82;
/** The last of it, in seconds, when there is no more than a goal between them. */
const CLOSE = 30;
const FULL_STEPS = 4;
const STEP = 2.3;
const FILL = 0.95;
/** Nobody shoots from further out than this. */
const RANGE = 36;
/** A pass longer than this goes off the boot. */
const FISTED = 17;
const LONGEST = 40;
/** The throw-in: where it leaves the referee's hands, how fast it goes up, and how high she can reach. */
const TOSS = { y: 1.9, up: 8.6, reach: 2.75 };
/** Before it: seconds of the two threes lined out, of the wall, and of the walk back to the goal. Then low down for the throw-in. */
const PARADE = [3.3, 3, 3] as const;
/** After it: seconds of those who won, and of those who did not. */
const AFTER = [3, 2.9] as const;
const PLACES: [Role, number][] = [
  ['mid', 0],
  ['back', 0],
  ['forward', 0],
  ['keeper', 0],
];

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const p1 = new THREE.Vector3();
const spin = new THREE.Vector3();
const from = new THREE.Vector3();
const at = new THREE.Vector3();
const turn = new THREE.Quaternion();
const AHEAD = new THREE.Vector3(1, 0, 0);

const player = (team: 0 | 1, role: Role, wing: number): Player => ({
  team,
  role,
  wing,
  x: 0,
  z: 0,
  yaw: 0,
  speed: 0,
  ash: false,
  move: 'run',
  t: 0,
  carrying: false,
  solo: -1,
  lean: 0,
  eyes: new THREE.Vector3(),
  vx: 0,
  vz: 0,
  tx: 0,
  tz: 0,
  pace: 5,
  think: 0,
  cool: 0,
  since: 0,
  goalX: 0,
  goalY: 5,
  power: 0,
  tried: false,
});

export class FullMatch {
  readonly object = new THREE.Group();
  readonly bodies: Player[] = [0, 1].flatMap((t) => PLACES.map(([role, wing]) => player(t as 0 | 1, role, t ? -wing : wing)));
  /** Keeps up with play and out of its way. */
  readonly referee = player(0, 'mid', 0);
  readonly score: [Tally, Tally] = [
    { goals: 0, points: 0 },
    { goals: 0, points: 0 },
  ];
  /** Seconds each side has had it, and how many shots. */
  readonly had: [number, number] = [0, 0];
  readonly shots: [number, number] = [0, 0];
  half: 1 | 2 = 1;
  clock = HALF;
  state: 'parade' | 'toss' | 'play' | 'dead' | 'half' | 'over' = 'toss';
  /** Which picture it is, of those before the throw-in or after the last whistle, and seconds into it. */
  private frame = { n: 0, t: 0 };
  /** The throw-in that follows the parade, seen from the grass. */
  private low = false;
  /** Where the winners and the losers have gathered. */
  private camps = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];
  /** For the wall: what just happened as they see it, and how long ago. */
  mood: Result | null = null;
  since = 0;
  cut = true;
  tip = '';
  cue: CueState = '';
  cueWord = '';
  steps = 0;
  power = 0;
  over = 0;
  /** 0 to 3: how good the visitors are. */
  level = 0;
  /** The last goal was hers, or one of her own side's. */
  ours = false;

  /** A point worth seeing again: it drew hers level, or put them in front, with next to no time left. */
  telling = false;
  private warned = false;
  private extra = 0;
  private time = 0;
  private holder: Player | null = null;
  /** The one a pass is meant for, and where and when it comes down. */
  private to: Player | null = null;
  private drops = { x: 0, z: 0, t: 0 };
  private last: Player | null = null;
  private shot: Player | null = null;
  private save: { by: Player; x: number; y: number; t: number; good: boolean; end: 1 | -1; gone: boolean } | null = null;
  private air = 0;
  private charge = false;
  private pressT = -1;
  private wasHeld = true;
  /** Seconds that her other button has been down. A tap of it is a solo, but somebody holding it means to shoot. */
  private other = 0;
  private byOther = false;
  private want = { x: 0, y: 5 };
  private lean = { x: 0, y: 0 };
  readonly push = { x: 0, y: 0 };
  private pick: { by: Player; t: number } | null = null;
  private pass: { by: Player; to: Player; long: boolean } | null = null;
  private next: { by: 'out'; team: 0 | 1 } | { by: 'line'; team: 0 | 1; x: number; z: number } = { by: 'out', team: 0 };
  private deadFor = 2;
  /** Who the camera goes to after a score. */
  private star: Player | null = null;
  /** The throw-in: 0 while it is still in the referee's hands, and what she did about it. */
  private toss: { t: number; mine: 'yes' | 'no' | null } = { t: 0, mine: null };
  private restless = 0;
  private drop = new THREE.Vector3();
  private sight = { x: 0, z: 0, gap: 0 };
  /** The view has been elsewhere, or she has: it starts from where she is, and does not glide there. */
  private snap = true;
  private rings: THREE.InstancedMesh;

  /** `parade`: with everybody lined out first, and not straight to the throw-in. */
  constructor(
    private host: Ground,
    parade: boolean,
  ) {
    const g = new THREE.RingGeometry(0.42, 0.56, 28).rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(
      g,
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -12,
      }),
      // One each, and one more for where a long ball will come down.
      this.bodies.length + 1,
    );
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 3;
    this.object.add(this.rings);
    if (parade) this.parade(0);
    else this.throwIn();
  }

  get her(): Player {
    return this.bodies[0];
  }
  /** Everybody but her, and the referee last. */
  readonly runners: Player[] = [...this.bodies.slice(1), this.referee];
  get inFlight(): boolean {
    return this.shot !== null || this.to !== null || this.bodies.some((b) => b.move === 'punt' && b.t < 0);
  }
  /** The last score was her own. */
  get hers(): boolean {
    return this.ours && this.star === this.her;
  }
  get mine(): boolean {
    return this.holder === this.her;
  }
  /** Close enough to have a shot. */
  get near(): boolean {
    return this.mine && this.out(this.her) < RANGE;
  }
  /** What she could be doing about it just now. */
  get plight(): 'mine' | 'ours' | 'theirs' | 'loose' | null {
    const { holder } = this;
    if (!holder) return this.shot || this.to?.team === 0 ? null : 'loose';
    if (holder.role === 'keeper') return holder.team ? null : 'ours';
    return holder === this.her ? 'mine' : holder.team ? 'theirs' : 'ours';
  }
  get aiming(): boolean {
    return this.charge || (this.her.move === 'punt' && this.her.t < 0 && !this.pass);
  }
  total(team: 0 | 1): number {
    return this.score[team].goals * 3 + this.score[team].points;
  }

  /** Which way a side is playing. */
  private way(b: { team: 0 | 1 }): 1 | -1 {
    return b.team ? -1 : 1;
  }
  /** How far from the goal they are playing towards. */
  private out(b: Player): number {
    return Math.hypot(b.x, this.host.line - b.z * this.way(b));
  }

  /* ---------------------------------------------------------------- starts and stops */

  /** Everybody to their places, for a ball at `z`, with this side attacking. */
  private lineUp(z: number, team: 0 | 1 | null): void {
    for (const b of this.bodies) {
      this.home(b, z, team === null ? 0 : b.team === team ? 4 : -4);
      b.x = b.tx;
      b.z = b.tz;
      b.vx = b.vz = b.speed = 0;
      b.yaw = this.way(b) > 0 ? 0 : Math.PI;
      b.move = 'run';
      b.t = b.cool = 0;
      b.lean = 0;
      b.solo = -1;
      b.carrying = false;
      b.think = 0.3 + this.host.rng() * 0.5;
    }
    this.charge = false;
    this.pressT = -1;
    this.power = this.over = this.steps = 0;
    this.pick = this.pass = this.save = null;
    this.to = this.shot = this.last = this.holder = null;
    this.host.trail(null);
    this.since = 0;
    this.mood = null;
    this.star = null;
    this.cut = this.snap = true;
  }

  /** The pictures before the throw-in: `n` counts them. */
  private parade(n: number): void {
    const { host, bodies, referee } = this;
    if (n >= PARADE.length) {
      this.low = true;
      this.throwIn();
      // A moment for everybody to settle, and the referee to look at both of them.
      this.toss.t = -1;
      return;
    }
    if (!n) this.lineUp(0, null);
    this.state = 'parade';
    this.frame = { n, t: 0 };
    this.cut = true;
    if (n === 0) {
      // Face to face across the halfway line, with the goalkeepers at the end of the row.
      bodies.forEach((b, i) => {
        const k = i % 4;
        b.x = [0.1, 1.45, -1.3, -2.7][k];
        b.z = b.team ? 1.15 : -1.15;
        b.yaw = b.team ? Math.PI : 0;
      });
      Object.assign(referee, { x: -4.4, z: 0, yaw: Math.PI / 2, move: 'run', vx: 0, vz: 0, speed: 0 });
    } else if (n === 1) {
      this.mood = 'goal';
      this.since = 0;
      host.emit('gaa:score', { position: v.set(0, 1.5, host.line + 5), kind: 'point' });
      host.shout('Everybody is here', 'note', 2.4);
    } else {
      this.mood = null;
      const dad = this.keeper(1);
      Object.assign(dad, { x: 0.9, z: host.line - 9.2, yaw: 0 });
      // The rest are out where they belong by now.
      for (const b of bodies)
        if (b !== dad) {
          this.home(b, 0, 0);
          b.x = b.tx;
          b.z = b.tz;
        }
      host.shout("Gráinne's father\nis in the other goal", 'note', 2.7);
    }
  }
  private march(dt: number, on: boolean): void {
    const { frame, bodies, host } = this;
    frame.t += dt;
    for (const b of this.runners) b.t += dt;
    if (frame.n === 2) {
      const dad = this.keeper(1);
      dad.vz = 1.35;
      dad.z = Math.min(host.line - 1, dad.z + dad.vz * dt);
      dad.speed = 1.35;
    }
    for (const b of bodies) if (frame.n !== 2 || b !== this.keeper(1)) b.vx = b.vz = b.speed = 0;
    if (on && (frame.n || frame.t > 0.4)) this.parade(PARADE.length);
    else if (frame.t > PARADE[frame.n]) this.parade(frame.n + 1);
  }
  /** The pictures at the end are done, and the card may come. */
  get told(): boolean {
    return this.state === 'over' && this.frame.n > 1;
  }
  /** The picture of her and whoever leads the others, between that of the winners and the card. */
  get meeting(): boolean {
    return this.state === 'over' && this.frame.n === 1;
  }
  /** Something a tap would hurry along. */
  get idle(): boolean {
    return this.state === 'parade' || (this.state === 'over' && !this.told);
  }

  /** The start of a half: the referee throws it up between two from each side. */
  private throwIn(): void {
    this.lineUp(0, null);
    const { her, bodies, referee } = this;
    this.state = 'toss';
    this.toss = { t: 0, mine: null };
    const rival = bodies.find((b) => b.team === 1 && b.role === 'mid')!;
    her.x = 0.25;
    her.z = -0.85;
    her.yaw = 0;
    rival.x = -0.25;
    rival.z = 0.85;
    rival.yaw = Math.PI;
    referee.x = 2.1;
    referee.z = 0.1;
    referee.yaw = -Math.PI / 2;
    referee.move = 'run';
    referee.vx = referee.vz = 0;
    this.host.emit('gaa:whistle', { position: v.set(2, 1.6, 0) });
    this.host.shout(this.half === 1 ? 'Throw-in' : 'Second half', 'note', 1.6);
  }

  private restart(): void {
    const { next, host } = this;
    if (next.by === 'out') {
      const end = next.team ? 1 : -1;
      this.lineUp(end * (host.line - 22), next.team);
      const keeper = this.keeper(next.team);
      keeper.x = 0;
      keeper.z = end * (host.line - 6);
      this.state = 'play';
      this.give(keeper);
      keeper.think = 0.9;
      return;
    }
    const { team, x, z } = next;
    this.lineUp(z, team);
    // Whoever is nearest takes it, and she does if it is near her at all.
    const near = (b: Player) => Math.hypot(b.x - x, b.z - z) - (b === this.her ? 14 : 0);
    const by = this.bodies.filter((b) => b.team === team && b.role !== 'keeper').sort((a, b) => near(a) - near(b))[0];
    by.x = Math.sign(x) * (host.half - 0.6);
    by.z = clamp(z, -host.line + 6, host.line - 6);
    for (const b of this.bodies)
      if (b.team !== team) {
        // They have to stand back from it.
        const [dx, dz] = [b.x - by.x, b.z - by.z];
        const d = Math.hypot(dx, dz) || 1;
        if (d < 6) {
          b.x = clamp(by.x + (dx / d) * 6, -host.half, host.half);
          b.z = by.z + (dz / d) * 6;
        }
      }
    by.yaw = Math.atan2(-by.x, this.way(by) * 6);
    this.state = 'play';
    this.give(by);
    by.think = 0.7;
  }

  private keeper(team: 0 | 1): Player {
    return this.bodies[team * 4 + 3];
  }

  private give(b: Player): void {
    const { host } = this;
    if (this.holder) this.holder.carrying = false;
    this.holder = this.last = b;
    this.to = this.shot = this.pick = this.pass = this.save = null;
    b.carrying = true;
    b.solo = -1;
    b.since = 0;
    b.think = 0.35;
    this.steps = 0;
    const ball = host.ball();
    ball.live = ball.resting = true;
    ball.netted = false;
    ball.velocity.set(0, 0, 0);
    ball.spin.set(0, 0, 0);
    host.trail(null);
    if (b === this.her) {
      this.charge = false;
      this.pressT = -1;
    }
  }

  private free(by: Player, vel: THREE.Vector3): void {
    const ball = this.host.ball();
    if (this.holder) this.holder.carrying = false;
    this.holder = this.to = null;
    this.last = by;
    this.air = 0;
    ball.live = true;
    ball.resting = ball.netted = false;
    ball.velocity.copy(vel);
    for (const b of this.bodies) b.tried = b === by;
  }

  private dead(next: FullMatch['next'], mood: Result | null, wait: number): void {
    this.state = 'dead';
    this.since = 0;
    this.next = next;
    this.mood = mood;
    this.deadFor = wait;
    this.strolled = false;
    this.fresh.begin();
    this.charge = false;
    if (this.holder) this.holder.carrying = false;
    this.holder = this.to = this.shot = this.save = null;
  }

  /** 0, or how near the end of a close one it is, up to 1. */
  get tight(): number {
    if (this.half === 1 || this.clock > CLOSE || (this.state !== 'play' && this.state !== 'dead')) return 0;
    return Math.abs(this.total(0) - this.total(1)) > 3 ? 0 : lerp(0.35, 1, 1 - this.clock / CLOSE);
  }
  /** Said once, as soon as it is so, and while there is still time to do something about it. */
  private warn(): void {
    if (this.warned || !this.tight || this.clock < 5) return;
    this.warned = true;
    const d = this.total(0) - this.total(1);
    const s = Math.ceil(this.clock);
    this.host.shout(`${s} seconds left\n${d ? `${d > 0 ? 'You lead' : 'They lead'} by ${Math.abs(d)}` : 'Level'}`, 'note', 1.8);
  }

  /** The ball has gone over an end line. */
  settled(result: Result, end: 1 | -1): void {
    if (this.state !== 'play') return;
    const { host } = this;
    const team = end > 0 ? 0 : 1;
    const good = worth(result) > 0;
    host.emit('gaa:score', {
      position: host.ball().position,
      kind: good ? (result as 'goal' | 'point') : 'wide',
      theirs: team === 1,
    });
    const by = this.shot?.team === team ? this.shot : null;
    const behind = this.total(1) - this.total(0);
    const tight = this.tight > 0;
    this.telling = false;
    if (good) {
      add(this.score[team], result);
      host.flag(result, end);
      this.ours = team === 0;
      this.telling = this.ours && tight && behind >= 0 && behind <= worth(result);
      host.shout(
        team
          ? result === 'goal'
            ? 'Goal for them\n3 points'
            : 'A point for them'
          : `${result === 'goal' ? 'Goal!' : 'Over the bar'}\n${by && by !== this.her ? 'Your team-mate scores' : result === 'goal' ? '3 points' : '1 point'}`,
        team ? 'wide' : result,
        1.9,
      );
    } else host.shout(team ? 'They kick it wide' : 'Wide', team ? 'saved' : 'wide', 1.4);
    const mood: Result = good ? (team ? 'wide' : result) : team ? 'saved' : 'wide';
    this.dead({ by: 'out', team: team ? 0 : 1 }, mood, result === 'goal' ? 3 : good ? 2.2 : 1.6);
    this.star = by;
    for (const b of this.bodies) {
      if (b.team !== team && !good) continue;
      // Full stretch, and beaten: first there is the ground to come down on.
      if (b.move === 'dive' && b.t < 1.2) continue;
      b.move = b.team === team && good ? 'cheer' : 'rue';
      b.t = 0;
      b.solo = -1;
      b.lean = 0;
    }
  }

  /** Half time or full time. */
  private whistle(): void {
    const { host } = this;
    host.emit('gaa:whistle', { position: v.set(this.referee.x, 1.6, this.referee.z) });
    if (this.holder) this.holder.carrying = false;
    this.holder = this.to = this.shot = this.save = null;
    this.charge = false;
    host.ball().live = false;
    host.ring(0);
    this.since = 0;
    const d = this.total(0) - this.total(1);
    if (this.half === 1) {
      this.state = 'half';
      this.mood = null;
      host.shout(`Half time\n${this.word()}`, 'note', 4.6);
      this.picture(0);
      return;
    }
    this.state = 'over';
    this.frame = { n: 0, t: 0 };
    this.mood = d >= 0 ? 'goal' : 'wide';
    host.shout(d > 0 ? 'Full time\nYou win' : d < 0 ? 'Full time\nThey win' : 'Full time\nA draw', 'note', 2.6);
    this.picture(d);
  }

  /** What anybody on the bank would say about the first half. */
  private word(): string {
    const { shots, had } = this;
    const d = this.total(0) - this.total(1);
    const lead = d > 0 ? `You lead by ${d}. ` : d < 0 ? `You are ${-d} behind. ` : 'Level. ';
    const share = Math.round((100 * had[0]) / Math.max(1, had[0] + had[1]));
    const scores = this.score[0].goals + this.score[0].points;
    if (shots[0] - scores > 2) return `${lead}${shots[0] - scores} shots missed. Get closer in`;
    if (share < 42) return `${lead}They have had most of the ball`;
    if (shots[0] < 3) return `${lead}Shoot more: hold the button near goal`;
    return `${lead}You have had ${share}% of the ball`;
  }

  /** Each side gathered, for half time and for the end. `d` is what hers won by. */
  private picture(d: number): void {
    const { her, bodies, state, camps } = this;
    const over = state === 'over';
    her.x = clamp(her.x, -9, 9);
    her.z = clamp(her.z, -8, 14);
    camps[0] = { x: her.x, z: her.z };
    camps[1] = over ? { x: her.x + (her.x > 0 ? -13 : 13), z: her.z - 4 } : { x: her.x + 5.4, z: her.z - 10 };
    const spots = [
      [0, 0],
      [1.0, -0.45],
      [-0.95, -0.25],
      [1.75, -1.0],
    ];
    bodies.forEach((b, i) => {
      const { x, z } = camps[b.team];
      b.x = x + spots[i % 4][0];
      b.z = z + spots[i % 4][1];
      b.yaw = b === her ? 0 : -Math.sign(b.x - x) * (over ? 0.5 : 0.3);
      if (b.team && !over) b.yaw = 2.6;
      b.vx = b.vz = b.speed = b.lean = 0;
      // Not all up in the air together.
      b.t = over ? -0.17 * (i % 4) : 0;
      b.solo = -1;
      const by = b.team ? -d : d;
      // Not everybody takes losing with their head in their hands.
      b.move = !over || !by || (by < 0 && i % 2 === 0) ? 'run' : by > 0 ? 'cheer' : 'rue';
    });
    this.referee.x = her.x - 6;
    this.referee.z = her.z - 7;
    this.cut = true;
  }
  /** Whose picture it is after the last whistle. */
  private get shown(): 0 | 1 {
    const won = this.total(0) >= this.total(1) ? 0 : 1;
    return this.frame.n === 1 ? (won ? 0 : 1) : won;
  }

  /** On with the game after a stoppage. */
  resume(): void {
    if (this.state === 'half') {
      this.half = 2;
      this.clock = HALF;
      this.extra = 0;
      this.throwIn();
    } else if (this.clock <= 0) this.whistle();
    else this.restart();
  }

  /* ---------------------------------------------------------------- every frame */

  play(dt: number, input: Input, tapped: boolean): void {
    const { host, bodies, her } = this;
    this.time += dt;
    this.since += dt;
    this.push.x = input.move.x;
    this.push.y = input.move.y;
    const held = input.useHeld;
    const press = held && !this.wasHeld;
    const release = !held && this.wasHeld;
    this.wasHeld = held;
    this.cue = '';
    this.cueWord = '';
    this.tip = '';
    const ball = host.ball();

    if (this.state === 'parade') this.march(dt, press || tapped);
    else if (this.state === 'toss') this.throwUp(dt, press || tapped, input);
    else if (this.state === 'play') {
      this.clock = Math.max(0, this.clock - dt);
      if (this.holder) this.had[this.holder.team] += dt;
      this.warn();
      this.steer(dt, input, press, release, tapped);
      for (const b of bodies) if (b !== her) this.mind(b, dt);
      for (const b of bodies) this.moveOn(b, dt);
      this.apart();
      this.contest(dt);
      this.extra = this.clock > 0 ? 0 : this.extra + dt;
      if (this.state === 'play' && ((this.clock <= 0 && this.holder && !this.aiming && this.holder.move !== 'punt') || this.extra > 8))
        this.whistle();
    } else {
      this.stroll(dt);
      for (const b of bodies) if (b !== her || !this.strolling) this.drift(b, dt);
      const { frame } = this;
      if (this.state === 'over' && frame.n < 2) {
        frame.t += dt;
        // A press goes straight to the card, but not one that was meant for the ball as the whistle went.
        const on = frame.t > (frame.n ? 0.35 : 0.9) && (press || tapped);
        if (on || frame.t > AFTER[frame.n]) {
          // Back to those who won for the card, whoever they are.
          frame.n = on ? 2 : frame.n + 1;
          frame.t = 0;
          this.cut = true;
        }
      }
      if (this.state === 'dead' && this.since > this.deadFor) this.resume();
      else if (this.state === 'half' && (this.since > 5.5 || (this.since > 1.2 && (press || tapped)))) this.resume();
    }

    const h = this.holder;
    for (const b of this.runners) {
      b.eyes.copy(ball.live ? ball.position : v.set(her.x, 1.5, her.z));
      if (this.state === 'parade') this.face(b);
      else if (this.state === 'over') {
        const lost = this.total(b.team) < this.total(b.team ? 0 : 1);
        // Down at the grass, or up at the wall.
        const far = lost ? 1.6 : 3;
        b.eyes.set(b.x + Math.sin(b.yaw) * far, lost ? 0.5 : 1.7, b.z + Math.cos(b.yaw) * far);
      }
      if (h === b) b.eyes.set(b.x + Math.sin(b.yaw) * 9, 1.4, b.z + Math.cos(b.yaw) * 9);
    }
    if (h) this.carry(h, ball);
    this.follow(dt);
    this.show();
    this.dress();
  }

  /** Where they look while they wait: at whoever is opposite. */
  private face(b: Player): void {
    const { frame, bodies, host } = this;
    if (frame.n === 2 && b === this.keeper(1)) b.eyes.set(b.x + 1.5, 1.7, host.line + 5);
    else if (b === this.referee) b.eyes.set(0, 1.6, 0);
    else {
      const o = bodies[(bodies.indexOf(b) + 4) % 8];
      b.eyes.set(o.x, 1.62, o.z);
    }
  }

  /** The ball goes up, and whoever times it best comes down with it. */
  private throwUp(dt: number, press: boolean, input: Input): void {
    const { toss, her, host, bodies } = this;
    const ball = host.ball();
    toss.t += dt;
    for (const b of bodies) {
      b.t += dt;
      if (b.move !== 'run' && b.t > 0.7) b.move = 'run';
      if (b === her) continue;
      b.vx = b.vz = b.speed = 0;
    }
    // She can shuffle about under it, so that a push on the stick is never met with nothing.
    her.vx = damp(her.vx, -input.move.x * 2.2, 9, dt);
    her.vz = damp(her.vz, input.move.y * 2.2, 9, dt);
    const [x0, z0] = [her.x, her.z];
    her.x = clamp(her.x + her.vx * dt, 0.1, 1.5);
    her.z = clamp(her.z + her.vz * dt, -2, -0.75);
    her.speed = dt > 0 ? Math.hypot(her.x - x0, her.z - z0) / dt : 0;
    const t = toss.t - 1.1;
    ball.live = ball.resting = true;
    ball.netted = false;
    const y = TOSS.y + (t > 0 ? TOSS.up * t - 4.9 * t * t : 0);
    const over = clamp(t / 0.6);
    ball.position.set(lerp(1.55, 0, over), y, lerp(0.1, 0, over));
    this.referee.move = t > -0.4 && t < 0.5 ? 'block' : 'run';
    this.referee.t = t + 0.4;
    const fall = t > 1.0;
    const now = fall && y < TOSS.reach && y > 1.35;
    this.cue = this.level > 1 ? '' : now ? 'now' : toss.mine ? '' : 'wait';
    this.tip = t < 1.2 && !toss.mine ? 'Press as it drops, and jump for it' : '';
    // At the easiest level she goes up for it by herself, in case nobody has seen what the button is for.
    if ((press || (this.level === 0 && now && y < TOSS.reach - 0.1)) && !toss.mine && t > 0) {
      her.move = 'block';
      her.t = 0;
      // A shade early is as good as on time: she is still in the air.
      if (now || (fall && y < TOSS.reach + 0.9)) toss.mine = 'yes';
      else {
        toss.mine = 'no';
        host.shout('Too early', 'note', 0.8);
      }
    }
    const rival = bodies.find((b) => b.z > 0.5 && b.z < 1.2 && b.team === 1)!;
    if (now && rival.move === 'run' && toss.mine !== 'yes') {
      rival.move = 'block';
      rival.t = 0;
    }
    if (toss.mine === 'yes' && y < TOSS.reach - 0.2) {
      host.emit('gaa:catch', { position: ball.position });
      host.shout('You won it!', 'note', 0.9);
      this.begin(her);
    } else if (fall && y < 1.5) {
      // She let it go. It is theirs more often than not.
      if (host.rng() < 0.55) {
        host.emit('gaa:catch', { position: ball.position });
        this.begin(rival);
      } else {
        this.begin(null);
        ball.position.set(0, y, 0);
        this.free(rival, v.set((host.rng() - 0.5) * 5, 1.5, (host.rng() - 0.5) * 5));
      }
    }
  }
  private begin(b: Player | null): void {
    this.low = false;
    this.state = 'play';
    this.since = 0;
    if (b) this.give(b);
    for (const o of this.bodies) if (o !== b && o.team === 1) o.cool = 0.9;
  }

  /** While the ball is out she can be run about all the same, and leaves off cheering for it. */
  private stroll(dt: number): void {
    const { her, push, fresh, host } = this;
    this.strolling = this.state === 'dead' && fresh.ask(Math.hypot(push.x, push.y), dt) && this.since > 0.3 && her.move !== 'dive';
    if (!this.strolling) return;
    this.strolled = true;
    if (her.move !== 'run') {
      her.move = 'run';
      her.t = 0;
    }
    her.solo = -1;
    jog(her, push, host.half, host.line, dt);
  }
  private strolling = false;
  /** Since the ball went out. */
  private strolled = false;
  private fresh = new Fresh();

  private drift(b: Player, dt: number): void {
    b.t += dt;
    if (b.move === 'dive' && b.t > 1.25) {
      b.move = 'rue';
      b.t = b.lean = 0;
    }
    b.vx = damp(b.vx, 0, 4, dt);
    b.vz = damp(b.vz, 0, 4, dt);
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.speed = Math.hypot(b.vx, b.vz);
    b.solo = -1;
  }

  /** The referee trots after it, off to one side. */
  private follow(dt: number): void {
    const { referee: r, host, state } = this;
    if (state !== 'play' && state !== 'dead') {
      r.t += dt;
      r.speed = 0;
      return;
    }
    if (r.move !== 'run') r.move = 'run';
    const b = host.ball().position;
    const [x, z] = [clamp(b.x > 4 ? b.x - 9 : b.x + 9, -host.half, host.half), clamp(b.z * 0.85 - 5, -host.line + 12, host.line - 12)];
    const [dx, dz] = [x - r.x, z - r.z];
    const d = Math.hypot(dx, dz) || 1;
    const s = d > 2.5 ? Math.min(5.4, d * 0.8) : 0;
    r.vx = damp(r.vx, (dx / d) * s, 3, dt);
    r.vz = damp(r.vz, (dz / d) * s, 3, dt);
    r.x += r.vx * dt;
    r.z += r.vz * dt;
    r.speed = Math.hypot(r.vx, r.vz);
    r.yaw = dampAngle(r.yaw, r.speed > 1.2 ? Math.atan2(r.vx, r.vz) : Math.atan2(b.x - r.x, b.z - r.z), 6, dt);
  }

  /** Where the ball sits when somebody has it. */
  private carry(b: Player, ball: Ball): void {
    if (b.move === 'punt' && b.t > -0.2) {
      const k = clamp((b.t + 0.2) / 0.2);
      this.boot(b, at);
      ball.position.lerpVectors(this.drop, at, k);
      ball.position.y += 0.2 * k * (1 - k);
      return;
    }
    if (b === this.her && b.move !== 'pass') {
      this.host.held(ball.position);
      this.drop.copy(ball.position);
      return;
    }
    if (b.move === 'dive' && b.t < 1.1) {
      // At the end of both arms, whichever way they went.
      const a = (b.lean ?? 0) * 1.42 * clamp((1.1 - b.t) / 0.4);
      const [x, z] = [-Math.sin(a) * 1.7, 0.25];
      ball.position.set(
        b.x + x * Math.cos(b.yaw) + z * Math.sin(b.yaw),
        Math.max(0.16, Math.cos(a) * 1.6 + 0.1),
        b.z - x * Math.sin(b.yaw) + z * Math.cos(b.yaw),
      );
      this.drop.copy(ball.position);
      return;
    }
    const s = b.solo >= 0 ? Math.sin(Math.PI * clamp(b.solo)) : 0;
    const on = 0.4 + 0.22 * s;
    ball.position.set(b.x + on * Math.sin(b.yaw), lerp(1.12, 0.6, s), b.z + on * Math.cos(b.yaw));
    this.drop.copy(ball.position);
    if (b.speed > 1) ball.turn.premultiply(turn.setFromAxisAngle(AHEAD, b.speed * 0.004));
  }
  /** Where a ball meets the boot. */
  private boot(b: Player, out: THREE.Vector3): THREE.Vector3 {
    const [mx, my, mz] = MEET.punt;
    const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    return out.set(b.x + mx * c + mz * s, my, b.z - mx * s + mz * c);
  }

  /* ---------------------------------------------------------------- her */

  private steer(dt: number, input: Input, press: boolean, release: boolean, tapped: boolean): void {
    const { her, host, holder } = this;
    const { x: mx, y: my } = input.move;
    const kicking = her.move === 'punt';
    const busy = her.move !== 'run';
    let pace = input.run ? 7 : 6;
    if (this.mine) {
      const out = this.out(her);
      if (press && !busy) this.pressT = 0;
      if (this.pressT >= 0 && input.useHeld) this.pressT += dt;
      this.other = input.jumpHeld ? this.other + dt : 0;
      if (this.pressT > 0.2 && !this.charge && !busy) {
        if (out < RANGE + 4) this.windUp();
        else this.tip = 'Too far out to shoot. Tap to pass, or run on';
      }
      if (this.other > 0.25 && !this.charge && !busy && out < RANGE + 4) {
        this.windUp();
        this.byOther = true;
      }
      if (this.charge) {
        this.power = Math.min(1, this.power + dt / FILL);
        this.over = this.power >= 1 ? this.over + dt : 0;
        // Easing off the way she was running costs nothing. Any other push steers.
        const { lean } = this;
        lean.x = lean.x > 0 ? clamp(mx, 0, lean.x) : clamp(mx, lean.x, 0);
        lean.y = lean.y > 0 ? clamp(my, 0, lean.y) : clamp(my, lean.y, 0);
        this.want.x = clamp(this.want.x + input.look.x * 9 - (mx - lean.x) * 5.2 * dt, -5, 5);
        this.want.y = clamp(this.want.y + input.look.y * 9 + (my - lean.y) * 5 * dt, 0.4, 8.5);
        her.yaw = dampAngle(her.yaw, Math.atan2(this.want.x - her.x, host.line - her.z), 10, dt);
        pace = 1.8;
        if (this.byOther ? !input.jumpHeld : release) {
          her.move = 'punt';
          her.t = -LEAD.punt;
          her.goalX = this.want.x + this.waver();
          her.goalY = this.want.y;
          her.power = this.power;
          this.charge = false;
        }
      } else if (release && this.pressT >= 0 && !busy && (this.pressT < 0.35 || out < RANGE + 4)) {
        const to = this.choose(mx, my);
        if (to) this.handOff(her, to);
        else host.shout('Nobody near enough', 'note', 0.8);
      }
      if (!input.useHeld) this.pressT = -1;
      if (this.level === 0 && this.steps > FULL_STEPS - 1.2) tapped = true;
      if (tapped && her.solo < 0 && !this.charge && !busy) {
        her.solo = 0;
        host.playing.taps = (host.playing.taps ?? 0) + 1;
        this.steps = 0;
      }
      if (!kicking) {
        this.steps += (her.speed * dt) / STEP + dt * 0.12;
        if (this.steps > FULL_STEPS + 1) {
          this.foul();
          return;
        }
        if (this.steps > FULL_STEPS - 1) this.tip = 'tap';
      }
      pace = Math.min(pace, input.run ? 6.3 : 5.6);
      if (!this.charge && !busy && out < 27 && Math.abs(her.x) < 4 + out * 0.6) {
        this.cue = 'press';
        this.cueWord = 'Hold to shoot';
      }
    } else {
      this.charge = false;
      this.pressT = -1;
      if ((press || tapped) && !busy && her.cool <= 0) {
        if (holder?.team === 0) this.call(holder);
        else this.challenge(her);
      }
      if (holder?.team === 1 && Math.hypot(holder.x - her.x, holder.z - her.z) < 1.9 && her.cool <= 0) {
        this.cue = holder.solo >= 0 || holder.move === 'punt' ? 'now' : 'press';
        this.cueWord = 'Tackle';
      }
    }
    if (kicking && her.t < 0) pace = 1.4;
    const amount = Math.min(1, Math.hypot(mx, my));
    const [wx, wz] = this.charge || (kicking && !this.pass) ? [0, 0.5] : [-mx, my];
    // A push that roughly follows a loose ball or a pass takes her all the way to it.
    let [ax, az] = [wx, wz];
    if (!holder && !this.shot && amount > 0.3) {
      const ball = host.ball().position;
      const [gx, gz] = this.to ? [this.drops.x, this.drops.z] : [ball.x, ball.z];
      const [dx, dz] = [gx - her.x, gz - her.z];
      const d = Math.hypot(dx, dz);
      if (d < 9 && d > 0.2 && (dx * wx + dz * wz) / d / amount > 0.4) {
        const k = 0.65;
        ax = lerp(wx, (dx / d) * amount, k);
        az = lerp(wz, (dz / d) * amount, k);
      }
    }
    her.vx = damp(her.vx, ax * pace, 9, dt);
    her.vz = damp(her.vz, az * pace, 9, dt);
    if (!this.charge && !kicking && amount > 0.1) her.yaw = dampAngle(her.yaw, Math.atan2(ax, az), 12, dt);
    else if (!this.mine && amount < 0.1) {
      const b = host.ball().position;
      her.yaw = dampAngle(her.yaw, Math.atan2(b.x - her.x, b.z - her.z), 5, dt);
    }
  }

  /** She shouts for it. She gets it if there is any sense in giving it to her. */
  private call(holder: Player): void {
    const { her, host } = this;
    her.cool = 0.8;
    const d = Math.hypot(holder.x - her.x, holder.z - her.z);
    if (holder.move !== 'run' || d > LONGEST) return;
    if (d < 3) host.shout('Give them room\nRun into space first', 'note', 1);
    else if (this.nearest(her, 1) < 1.5 || this.blocked(holder, her) > 0.85) host.shout('You are marked\nFind some space', 'note', 1);
    else {
      host.shout('Here!', 'note', 0.7);
      this.handOff(holder, her);
    }
  }

  private windUp(): void {
    const { her, want } = this;
    this.charge = true;
    this.byOther = false;
    this.power = this.over = 0;
    this.lean.x = this.push.x;
    this.lean.y = this.push.y;
    want.x = 0;
    want.y = this.out(her) < 13 ? 1.1 : 5;
    her.solo = -1;
  }

  /** The ring shakes more with somebody on top of her. */
  private waver(): number {
    const crowded = clamp((3 - this.nearest(this.her, 1)) / 2);
    return (0.12 + 0.75 * crowded) * Math.sin(this.time * 4.2) + clamp((this.over - 0.4) / 1) * 0.9 * Math.sin(this.time * 13);
  }
  private pow(power: number): number {
    return lerp(13, 28, power);
  }

  private show(): void {
    const { host, her } = this;
    if (this.state !== 'play') {
      host.ring(0);
      return;
    }
    if (this.charge) {
      this.boot(her, from);
      host.solve(from, this.pow(this.power), this.want.x + this.waver(), this.want.y, 1, v, spin);
      host.foresee(from, v, spin);
      host.ring(1);
    } else host.ring(this.shot === her || (her.move === 'punt' && her.t < 0 && !this.pass) ? 0.75 : 0);
  }

  /** Which team-mate a pass would go to: the one she is pushing towards, or else whoever is best placed. */
  private choose(mx: number, my: number): Player | null {
    const { her } = this;
    let best: Player | null = null;
    let top = -1e9;
    for (const b of this.bodies) {
      if (b.team || b === her || b.role === 'keeper') continue;
      const [dx, dz] = [b.x - her.x, b.z - her.z];
      const d = Math.hypot(dx, dz) || 1;
      if (d > LONGEST) continue;
      const push = Math.hypot(mx, my) > 0.3 ? ((-mx * dx + my * dz) / d) * 7 : dz * 0.06;
      const s = push + Math.min(5, this.nearest(b, 1)) - this.blocked(her, b) * 3 - Math.max(0, d - 20) * 0.08;
      if (s > top) {
        top = s;
        best = b;
      }
    }
    return best;
  }

  private foul(): void {
    const { her, host } = this;
    host.emit('gaa:whistle', { position: v.set(her.x, 1.6, her.z) });
    host.shout('Too many steps\nFour, then tap it on your toe', 'wide', 1.5);
    this.dead({ by: 'line', team: 1, x: her.x || 1, z: her.z }, null, 1.4);
  }

  /** How sharp the visitors are: they ease off when well ahead and dig in when behind. */
  private get grit(): number {
    const ahead = (this.total(0) - this.total(1)) / 7;
    return clamp([-0.5, -0.1, 0.45, 1.1][this.level] + ahead, [-1.1, -0.7, -0.3, 0.2][this.level], [0.6, 1, 1.4, 1.9][this.level]);
  }

  /** 0..1, for one of her first matches when it is getting away from her: their shots stray, her own two win more ball, and she is not robbed so often. */
  private get kindly(): number {
    return this.level < 2 && !even.on ? clamp((this.total(1) - this.total(0) - this.level) / 3) * (1 - 0.4 * this.level) : 0;
  }

  private challenge(b: Player): void {
    const { holder, host } = this;
    b.cool = 0.6;
    b.t = 0;
    b.move = 'tackle';
    if (!holder || holder.team === b.team) return;
    const d = Math.hypot(holder.x - b.x, holder.z - b.z);
    if (holder.role === 'keeper') {
      if (b === this.her) host.shout("You can't tackle the goalkeeper", 'note', 1);
      return;
    }
    if (holder.move === 'punt' && holder.t < 0.02) {
      b.move = 'block';
      if (d < 2.4) this.spill(b, 'Blocked!');
      return;
    }
    if (d > 2) {
      if (b === this.her) host.shout('Too far away\nRun in close, then tackle', 'note', 1);
      return;
    }
    b.yaw = Math.atan2(holder.x - b.x, holder.z - b.z);
    const chance = holder.solo >= 0 ? 0.85 : this.level === 0 ? 0.55 : 0.28;
    if (host.rng() < chance) this.spill(b, b === this.her ? 'Turned over!' : '');
    else if (b === this.her) host.shout('Held on to it\nGo again', 'note', 0.7);
  }

  private spill(by: Player, word: string): void {
    const { host, holder } = this;
    if (!holder) return;
    if (word) host.shout(word, 'note', 0.9);
    holder.cool = 0.9;
    if (holder.move === 'punt' || holder.move === 'pass') {
      holder.move = 'run';
      holder.t = 0;
    }
    this.pass = null;
    host.emit('gaa:catch', { position: host.ball().position });
    if (by === this.her || holder === this.her) host.knocked(by === this.her);
    if (by.move !== 'block' && host.rng() < (by === this.her ? 0.75 : 0.5)) {
      this.give(by);
      return;
    }
    const a = host.rng() * Math.PI * 2;
    this.free(holder, v.set(Math.sin(a) * 3.2, 2.4, Math.cos(a) * 3.2));
    holder.tried = true;
  }

  /* ---------------------------------------------------------------- everybody else */

  private nearest(b: Player, team: 0 | 1): number {
    let d = 99;
    for (const o of this.bodies) if (o.team === team && o !== b) d = Math.min(d, Math.hypot(o.x - b.x, o.z - b.z));
    return d;
  }
  /** 0..1 how much somebody on the other side stands in the way of a pass from a to b. A long one goes over most of them. */
  private blocked(a: Player, b: Player): number {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const l = Math.hypot(dx, dz) || 1;
    let worst = 0;
    for (const o of this.bodies) {
      if (o.team === a.team) continue;
      const along = ((o.x - a.x) * dx + (o.z - a.z) * dz) / l;
      if (along < 0.6 || along > l + 1) continue;
      if (l > FISTED && along > 5 && along < l - 5) continue;
      const off = Math.abs((o.x - a.x) * dz - (o.z - a.z) * dx) / l;
      worst = Math.max(worst, clamp((2.2 - off) / 1.6));
    }
    return worst;
  }

  /** Sends them to their own part of the field, for a ball at `z`, and `on` further up it. */
  private home(b: Player, z: number, on: number): void {
    const { line, half } = this.host;
    const d = this.way(b);
    const u = z * d;
    if (b.role === 'keeper') {
      b.tx = 0;
      b.tz = -d * (line - 0.8);
      return;
    }
    const to = b.role === 'back' ? u * 0.55 - 15 : b.role === 'forward' ? u * 0.55 + 17 : u * 0.8;
    b.tx = b.wing * half * 0.42;
    b.tz = d * clamp(to + on, -line + 11, line - 11);
  }

  private mind(b: Player, dt: number): void {
    const { host, holder } = this;
    b.think -= dt;
    if (b.move === 'dive' || b.move === 'punt' || (b.move === 'pass' && b.t < 0)) return;
    if (b.role === 'keeper') {
      this.guard(b);
      return;
    }
    if (b === holder) {
      this.attack(b);
      return;
    }
    const ball = host.ball();
    if (!holder) {
      if (this.to === b) {
        [b.tx, b.tz] = [this.drops.x, this.drops.z];
        b.pace = 6.2;
        return;
      }
      const goingTo = (o: Player) =>
        this.to ? Math.hypot(o.x - this.drops.x, o.z - this.drops.z) : Math.hypot(o.x - ball.position.x, o.z - ball.position.z);
      const mates = this.bodies
        .filter((o) => o.team === b.team && o !== this.her && o.role !== 'keeper')
        .sort((p, q) => goingTo(p) - goingTo(q));
      const chase = mates[0] === b && (!this.to || this.to.team !== b.team);
      if (chase && !this.shot) {
        const ahead = ball.position.y > 1 ? 0.45 : 0.25;
        b.tx = this.to ? this.drops.x : ball.position.x + ball.velocity.x * ahead;
        b.tz = this.to ? this.drops.z : ball.position.z + ball.velocity.z * ahead;
        b.pace = this.to ? 5.4 : b.team ? 5.7 + 0.3 * this.grit : 5.9;
        return;
      }
      if (this.shot) return;
    }
    if ((holder ?? this.last)?.team === b.team) this.support(b);
    else this.defend(b);
  }

  /** The keepers: on the line between ball and goal, and out for anything loose in front of them. */
  private guard(b: Player): void {
    const { host, holder } = this;
    const { line } = host;
    const d = this.way(b);
    const ball = host.ball().position;
    if (b === holder) {
      b.tx = 0;
      b.tz = -d * (line - 7);
      b.pace = 2;
      if (b.think > 0) return;
      let best: Player | null = null;
      let top = -1e9;
      for (const o of this.bodies) {
        if (o.team !== b.team || o === b) continue;
        const far = Math.hypot(o.x - b.x, o.z - b.z);
        if (far < 6 || far > LONGEST) continue;
        const s = Math.min(7, this.nearest(o, b.team ? 0 : 1)) + (o === this.her ? 1.5 : 0) + far * 0.05 + host.rng() * 2;
        if (s > top) {
          top = s;
          best = o;
        }
      }
      if (best) this.handOff(b, best);
      return;
    }
    const near = Math.hypot(ball.x - b.x, ball.z - b.z);
    if (!holder && !this.shot && !this.to && near < 9 && ball.z * -d > line - 11) {
      b.tx = ball.x;
      b.tz = clamp(ball.z, -line + 0.7, line - 0.7);
      b.pace = 5.6;
      return;
    }
    const out = Math.max(2, line + ball.z * d);
    b.tx = clamp((ball.x / out) * 2.2, -2.4, 2.4);
    b.tz = -d * (line - (out < 26 ? 1.3 : 2.2));
    b.pace = 3.2;
  }

  /** On the ball. */
  private attack(b: Player): void {
    const { host } = this;
    const { rng, line } = host;
    const d = this.way(b);
    const out = this.out(b);
    const other = b.team ? 0 : 1;
    const near = this.nearest(b, other);
    b.tx = b.x * 0.5;
    b.tz = d * (line - 7);
    // Round a marker, not through one.
    let block: Player | null = null;
    for (const o of this.bodies)
      if (o.team !== b.team && o.role !== 'keeper' && Math.hypot(o.x - b.x, o.z - b.z) < 3.4 && (o.z - b.z) * d > 0) block = o;
    if (block) b.tx = b.x + Math.sign(b.x - block.x || rng() - 0.5) * 5;
    b.pace = (near < 2.5 ? 5.4 : 4.9) * (b.team ? 1 + 0.06 * this.grit : 1);
    if (b.solo < 0 && b.since > 1.3) {
      b.solo = 0;
      b.since = 0;
      host.emit('gaa:solo', { position: v.set(b.x, 0.6, b.z) });
    }
    if (b.solo >= 0 || b.think > 0) return;
    b.think = 0.3 + rng() * 0.2;
    if (out < 31 && Math.abs(b.x) < 6 + out * 0.6) {
      const keen = (out < 13 ? 0.95 : out < 23 ? 0.6 : 0.2) + (b.team ? 0 : 0.4 * this.kindly);
      if (near > (out < 13 ? 0.9 : 1.3) && rng() < keen) {
        this.shoot(b, out);
        return;
      }
    }
    const pressed = near < 2.4;
    if (!(pressed ? rng() < 0.6 : rng() < 0.16)) return;
    let best: Player | null = null;
    let top = pressed ? 1.4 : 3;
    for (const m of this.bodies) {
      if (m.team !== b.team || m === b || m.role === 'keeper') continue;
      const far = Math.hypot(m.x - b.x, m.z - b.z);
      if (far < 4 || far > 34) continue;
      // They like to give it to her.
      const s =
        Math.min(6, this.nearest(m, other)) -
        this.blocked(b, m) * 4 +
        (m === this.her ? 1.8 * (1 - this.kindly) : 0) +
        (m.z - b.z) * d * 0.09 -
        far * 0.03;
      if (s > top) {
        top = s;
        best = m;
      }
    }
    if (best) this.handOff(b, best);
  }

  private shoot(b: Player, out: number): void {
    const { rng } = this.host;
    b.move = 'punt';
    b.t = -LEAD.punt;
    b.solo = -1;
    const goal = out < 14 && rng() < 0.55;
    const off =
      (rng() + rng() - 1) * (goal ? 2.2 : 0.9 + out * 0.13) * (b.team ? 1 - 0.32 * this.grit + 1.6 * this.kindly : 1.1 - 0.3 * this.kindly);
    b.goalX = off + (goal ? (rng() < 0.5 ? -1.7 : 1.7) : 0);
    b.goalY = goal ? 0.4 + rng() * 1.4 : 4 + rng() * 3;
    b.power = clamp((14.5 + out * 0.42 - 13) / 15);
    b.yaw = Math.atan2(b.goalX - b.x, this.way(b) * this.host.line - b.z);
  }

  /** Without it, but on the side that has it: somewhere open, in their own part of the field. */
  private support(b: Player): void {
    if (b.think > 0) return;
    const { host } = this;
    const { rng, line, half } = host;
    b.think = 0.7 + rng() * 0.6;
    const d = this.way(b);
    const h = this.holder ?? this.last!;
    this.home(b, h.z, 5);
    const [hx, hz] = [b.tx, b.tz];
    let top = -1e9;
    for (let i = 0; i < 9; i++) {
      const x = clamp(hx + (rng() * 2 - 1) * 11, -half + 2, half - 2);
      const z = clamp(hz + (rng() * 2 - 1) * 9, -line + 8, line - 8);
      let room = 9;
      for (const o of this.bodies) {
        const far = Math.hypot(o.x - x, o.z - z);
        if (o.team !== b.team) room = Math.min(room, far);
        else if (o !== b) room = Math.min(room, far * 0.8);
      }
      const travel = Math.hypot(x - b.x, z - b.z);
      const reach = Math.hypot(x - h.x, z - h.z);
      const s = room - travel * 0.14 - Math.max(0, reach - 30) * 0.4 - Math.max(0, 7 - reach) * 0.6 + z * d * 0.05;
      if (s > top) {
        top = s;
        b.tx = x;
        b.tz = z;
      }
    }
    b.pace = 4.8 + rng() * 1.1;
  }

  /** Goal side of somebody, always a moment behind. */
  private defend(b: Player): void {
    const { host, holder } = this;
    const own = -this.way(b) * host.line;
    if (b.think <= 0) {
      b.think = 0.2 + host.rng() * 0.22;
      const role: Role = b.role === 'back' ? 'forward' : b.role === 'forward' ? 'back' : 'mid';
      let man = this.bodies.find((o) => o.team !== b.team && o.role === role)!;
      if (holder && holder !== man && holder.role !== 'keeper') {
        const d = Math.hypot(b.x - holder.x, b.z - holder.z);
        const next = !this.bodies.some(
          (o) => o !== b && o !== this.her && o.team === b.team && o.role !== 'keeper' && Math.hypot(o.x - holder.x, o.z - holder.z) < d,
        );
        if (next && d < 14) man = holder;
      }
      const on = man === holder;
      const gap = on ? 0.95 : 2.4;
      const [gx, gz] = [-man.x, own - man.z];
      const l = Math.hypot(gx, gz) || 1;
      b.tx = man.x + (gx / l) * gap + man.vx * 0.2;
      b.tz = man.z + (gz / l) * gap + man.vz * 0.2;
      if (!on) {
        // Not so tight that they forget where they are supposed to be.
        const [x, z] = [b.tx, b.tz];
        this.home(b, host.ball().position.z, -5);
        b.tx = lerp(b.tx, x, 0.7);
        b.tz = lerp(b.tz, z, 0.7);
      }
      b.pace = (on ? 5.45 : 5) * (b.team ? 1 + 0.1 * this.grit : 1);
    }
    if (!holder || holder.role === 'keeper' || b.cool > 0 || b.move !== 'run') return;
    if (Math.hypot(holder.x - b.x, holder.z - b.z) > 1.45) return;
    b.cool = 1.1 + host.rng() * 0.8;
    b.t = 0;
    b.yaw = Math.atan2(holder.x - b.x, holder.z - b.z);
    if (holder === this.her && this.aiming) {
      b.move = 'block';
      if (Math.abs(own - b.z) < Math.abs(own - holder.z) - 0.3 && host.rng() < (0.3 + 0.28 * this.grit) * (1 - 0.7 * this.kindly))
        this.spill(b, 'Blocked down');
      return;
    }
    b.move = 'tackle';
    if (
      host.rng() <
      (holder.solo >= 0 ? 0.42 : 0.12) *
        (b.team ? 1 + 0.6 * this.grit : 1.15 + 1.4 * this.kindly) *
        (holder === this.her ? 1 - 0.6 * this.kindly : 1)
    )
      this.spill(b, holder === this.her ? 'Dispossessed' : '');
  }

  /* ---------------------------------------------------------------- ball and bodies */

  private handOff(b: Player, to: Player): void {
    const long = Math.hypot(to.x - b.x, to.z - b.z) > FISTED;
    b.move = long ? 'punt' : 'pass';
    b.t = long ? -LEAD.punt : -0.16;
    b.solo = -1;
    b.yaw = Math.atan2(to.x - b.x, to.z - b.z);
    this.pass = { by: b, to, long };
  }

  /** The speed that puts a ball at `to` in `t` seconds, chest high, through the air that is there. */
  private lob(start: THREE.Vector3, x: number, z: number, t: number, out: THREE.Vector3): void {
    const [y] = [1.35];
    out.set((x - start.x) / t, (y - start.y) / t + 4.9 * t, (z - start.z) / t);
    for (let go = 0; go < 4; go++) {
      p1.copy(start);
      w.copy(out);
      spin.set(0, 0, 0);
      const n = Math.ceil(t * 60);
      for (let i = 0; i < n; i++) fly(p1, w, spin, MAKES.football, null, t / n);
      out.x += (x - p1.x) / t;
      out.y += (y - p1.y) / t;
      out.z += (z - p1.z) / t;
    }
  }

  /** The ball leaves the fist or the boot, on its way to somebody. */
  private send(b: Player, to: Player, long: boolean): void {
    const { host, her } = this;
    const { rng, half, line } = host;
    const ball = host.ball();
    if (long) this.boot(b, from);
    else from.set(b.x + Math.sin(b.yaw) * 0.5, 1.2, b.z + Math.cos(b.yaw) * 0.5);
    ball.position.copy(from);
    const pace = long ? 17.5 : 13;
    let t = 0.4;
    // Led by a good deal less than they are running, since they will have to look for it.
    for (let i = 0; i < 3; i++) t = Math.max(0.3, Math.hypot(to.x + to.vx * t * 0.7 - from.x, to.z + to.vz * t * 0.7 - from.z) / pace);
    if (long) t = Math.max(t, 1);
    const err = (b === her ? 0.3 : b.team ? 1 - 0.3 * this.grit : 0.8) * (long ? 2 : 1);
    const x = clamp(to.x + to.vx * t * 0.7 + (rng() - 0.5) * err, -half + 1.2, half - 1.2);
    const z = clamp(to.z + to.vz * t * 0.7 + (rng() - 0.5) * err, -line + 3, line - 3);
    this.lob(from, x, z, t, v);
    this.free(b, v);
    this.to = to;
    this.drops = { x, z, t };
    ball.spin.set(long ? -6 : 4, 0, 0);
    if (long) host.emit('gaa:kick', { position: ball.position, power: 0.45, from: 'hands' });
    else host.emit('gaa:solo', { position: ball.position });
    if (b === her && long) host.thump(0.4);
  }

  private moveOn(b: Player, dt: number): void {
    const { host, her } = this;
    b.cool -= dt;
    b.since += dt;
    if (b.solo >= 0) {
      b.solo += dt / 0.56;
      if (b.solo >= 1) b.solo = -1;
    }
    const was = b.t;
    b.t += dt;
    if ((b.move === 'pass' || b.move === 'punt') && was < 0 && b.t >= 0 && this.holder === b) {
      const { pass } = this;
      this.pass = null;
      if (pass?.by === b) this.send(b, pass.to, pass.long);
      else if (b.move === 'punt') this.strike(b);
    }
    if (b.move !== 'run' && b.t > (b.move === 'dive' ? 1.25 : b.move === 'punt' ? 0.6 : 0.42)) {
      b.move = 'run';
      b.t = 0;
    }
    if (b !== her) {
      const [dx, dz] = [b.tx - b.x, b.tz - b.z];
      const d = Math.hypot(dx, dz);
      const slow = b.move === 'dive' ? 0 : b.move === 'punt' ? 0.3 : b.move === 'run' || b.move === 'pass' ? 1 : 0.55;
      const s = Math.min(b.pace, d * 2.4) * slow;
      const l = d || 1;
      b.vx = damp(b.vx, (dx / l) * s, 5, dt);
      b.vz = damp(b.vz, (dz / l) * s, 5, dt);
      if (b.move === 'run') {
        const ball = host.ball().position;
        const fast = Math.hypot(b.vx, b.vz) > (b.role === 'keeper' && b !== this.holder ? 4 : 1.2);
        b.yaw = dampAngle(b.yaw, fast ? Math.atan2(b.vx, b.vz) : Math.atan2(ball.x - b.x, ball.z - b.z), 9, dt);
      }
    }
    b.x = clamp(b.x + b.vx * dt, -host.half - 0.5, host.half + 0.5);
    const end = host.line - (b.role === 'keeper' ? 0.6 : 1.8);
    b.z = clamp(b.z + b.vz * dt, -end, end);
    b.speed = Math.hypot(b.vx, b.vz);
    if (b === her) host.step(dt);
  }

  private strike(b: Player): void {
    const { host } = this;
    const ball = host.ball();
    const end = this.way(b);
    this.boot(b, from);
    ball.position.copy(from);
    host.solve(from, this.pow(b.power), b.goalX, b.goalY, end, v, spin);
    this.free(b, v);
    ball.spin.copy(spin);
    this.shot = b;
    this.shots[b.team] += 1;
    for (const o of this.bodies) o.tried = true;
    host.trail(from);
    host.emit('gaa:kick', { position: ball.position, power: b.power, from: 'hands' });
    if (this.tight) host.emit('crowd:breath', { position: new THREE.Vector3(0, 1.5, host.line + 5), size: 0.5 });
    if (b === this.her) host.thump(b.power);
    this.reach(this.keeper(b.team ? 0 : 1), end);
  }

  /** Works out if the goalkeeper gets to this one. */
  private reach(k: Player, end: 1 | -1): void {
    const { host, grit } = this;
    this.save = null;
    const c = host.crossing();
    if (!c || c.end !== end || c.y > 2.7 || Math.abs(c.x) > 3.9) return;
    const gap = Math.abs(c.x - k.x);
    const can = 0.75 + Math.max(0, c.t - 0.26) * 4.6 > gap + Math.max(0, c.y - 1.9) * 0.8;
    const sure = k.team ? 0.72 + 0.12 * grit : 0.72 - 0.1 * grit;
    this.save = { by: k, x: c.x, y: c.y, t: c.t, good: can && host.rng() < sure, end, gone: false };
  }

  /** The dive, and the ball if it is got to. */
  private keep(dt: number): void {
    const { save, host } = this;
    if (!save || !this.shot) return;
    const { by: k } = save;
    save.t -= dt;
    const gap = save.x - k.x;
    k.vx = damp(k.vx, clamp(gap * 3, -2.4, 2.4), 8, dt);
    k.tx = save.x;
    if (!save.gone && save.t < 0.34) {
      save.gone = true;
      if (Math.abs(gap) > 0.45) {
        k.move = 'dive';
        k.t = 0;
        k.yaw = save.end > 0 ? Math.PI : 0;
        // Over to their own left is one way for one of them and the other for the other.
        k.lean = -Math.sign(gap) * (save.end > 0 ? -1 : 1) * clamp(Math.abs(gap) / 1.4, 0.55, 1) * (save.y > 1.5 ? 0.7 : 1);
        k.x += clamp(Math.abs(gap) - 1.5, 0, 0.5) * Math.sign(gap);
      } else {
        k.move = save.y > 1.7 ? 'block' : 'catch';
        k.t = 0;
      }
    }
    const ball = host.ball();
    if (!save.good || ball.position.z * save.end < host.line - 0.75) return;
    const { shot } = this;
    host.emit('gaa:score', { position: ball.position, kind: 'saved', theirs: k.team === 0 });
    host.shout(k.team ? 'Saved!\nGr\u00e1inne\u2019s father' : 'Great save!\nGr\u00e1inne', k.team ? 'wide' : 'saved', 1.3);
    this.mood = k.team ? null : 'saved';
    this.since = 0;
    this.shot = this.save = null;
    host.trail(null);
    if (Math.abs(gap) < 0.9 || host.rng() < 0.4) {
      this.give(k);
      k.think = 1.5;
      return;
    }
    ball.position.z = save.end * (host.line - 0.9);
    this.free(shot, v.set(Math.sign(gap) * (2 + host.rng() * 3), 2.6, -save.end * (4 + host.rng() * 3)));
    for (const o of this.bodies) o.tried = false;
    this.last = k;
  }

  /** Nobody stands in anybody else. */
  private apart(): void {
    const { bodies } = this;
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++) {
        const [a, b] = [bodies[i], bodies[j]];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz);
        if (d > 0.75 || d < 1e-4) continue;
        const k = (0.75 - d) / d / 2;
        a.x -= dx * k;
        a.z -= dz * k;
        b.x += dx * k;
        b.z += dz * k;
      }
  }

  /** A ball in nobody's hands: caught, picked up, saved or gone. */
  private contest(dt: number): void {
    const { host, holder } = this;
    const ball = host.ball();
    const p = ball.position;
    if (holder) {
      // Carried out over the line.
      if (Math.abs(holder.x) > host.half + 0.35) this.sideline(holder.team ? 0 : 1, holder.x, holder.z);
      this.restless = 0;
      return;
    }
    this.air += dt;
    this.drops.t -= dt;
    this.keep(dt);
    if (this.state !== 'play' || this.holder) return;
    if (Math.abs(p.x) > host.half + 0.2) {
      this.sideline(this.last?.team === 0 ? 1 : 0, p.x, p.z);
      return;
    }
    if (this.pick) {
      this.pick.t += dt;
      if (this.pick.t > 0.18) {
        host.emit('gaa:catch', { position: p });
        this.give(this.pick.by);
      }
      return;
    }
    // A shot that has dropped short is anybody's, and so is a pass that has gone by.
    if (this.shot && (this.air > 1.4 || ball.velocity.length() < 6) && p.y < 2.4) {
      this.shot = this.save = null;
      host.trail(null);
      for (const b of this.bodies) b.tried = false;
    }
    if (this.to && this.drops.t < -0.7) this.to = null;
    // Nobody has got to it for an age.
    this.restless += dt;
    if (this.restless > 7) {
      this.restless = 0;
      this.sideline(this.last?.team === 0 ? 1 : 0, p.x, p.z);
      return;
    }
    if (this.shot || this.air < 0.1) return;
    let best: Player | null = null;
    let near = 1.35;
    for (const b of this.bodies) {
      if (b.tried && this.air < 0.7) continue;
      if (b.cool > 0.4 && b !== this.to) continue;
      const reach = b === this.her ? 1.35 : b === this.to || b.role === 'keeper' ? 1.15 : 0.9;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d > reach || p.y > (b === this.her ? 2.5 : 2.35) || d > near) continue;
      near = d;
      best = b;
    }
    if (!best) return;
    if (p.y > 0.55) {
      const { to } = this;
      const sharp = best.team ? 0.12 * this.grit : 0;
      const sure =
        best === this.her
          ? best === to || !to
            ? 1
            : 0.8
          : best.role === 'keeper'
            ? 0.97
            : best === to
              ? 0.92 + sharp / 3
              : to
                ? 0.36 + sharp
                : 0.8;
      best.move = p.y > 1.7 ? 'block' : 'catch';
      best.t = 0;
      if (host.rng() > sure) {
        best.tried = true;
        best.cool = 0.5;
        if (best === to) {
          ball.velocity.multiplyScalar(0.25);
          this.to = null;
        }
        return;
      }
      host.emit('gaa:catch', { position: p });
      const cut = to && best.team !== to.team;
      this.give(best);
      if (cut && best === this.her) host.shout('Cut out!', 'note', 0.8);
      return;
    }
    if (ball.velocity.length() > 9) return;
    best.move = 'pick';
    best.t = 0;
    this.pick = { by: best, t: 0 };
  }

  private sideline(team: 0 | 1, x: number, z: number): void {
    this.host.shout(team ? 'Their sideline ball' : 'Your sideline ball', 'note', 1.2);
    this.dead({ by: 'line', team, x, z }, null, 1.2);
  }

  /* ---------------------------------------------------------------- what is seen */

  private m4 = new THREE.Matrix4();
  private hue = new THREE.Color();
  /** Tells her body what to do, and paints a ring under everybody. */
  private dress(): void {
    const { host, her, rings, m4, hue } = this;
    const { playing } = host;
    playing.taps ??= 0;
    if (this.mine && (her.move === 'run' || this.charge)) playing.move = 'carry';
    else playing.move = her.move === 'run' || her.move === 'catch' ? 'free' : (her.move as typeof playing.move);
    playing.t = her.t;
    playing.load = this.charge ? 0.35 + this.power * 0.4 : 0;
    playing.power = her.power;
    host.put(her.x, her.z, her.yaw, her.vx, her.vz);

    const live = this.state === 'play' || (this.state === 'toss' && !(this.low && this.toss.t < 0.75));
    const target = this.mine && !this.charge ? this.choose(this.push.x, this.push.y) : null;
    this.bodies.forEach((b, i) => {
      const pulse = !live ? 0 : b === target ? 1.45 + 0.14 * Math.sin(this.time * 9) : b === this.holder ? 1.25 : b === her ? 1.15 : 1;
      rings.setMatrixAt(i, m4.makeScale(pulse, 1, pulse).setPosition(b.x, 0.035, b.z));
      rings.setColorAt(
        i,
        hue.setHex(
          b === her
            ? this.mine && this.steps > FULL_STEPS - 1
              ? 0xff9a3c
              : 0xffffff
            : b.team
              ? 0xe0405a
              : b === target
                ? 0xfff0a0
                : 0xffc62e,
        ),
      );
    });
    // Where a ball in the air will come down.
    const n = this.bodies.length;
    const fall = live && this.to && this.drops.t > 0 ? 1.6 + this.drops.t * 1.6 : 0;
    rings.setMatrixAt(n, m4.makeScale(fall, 1, fall).setPosition(this.drops.x, 0.036, this.drops.z));
    rings.setColorAt(n, hue.setHex(this.to?.team ? 0xe0405a : 0xfff0a0));
    rings.instanceMatrix.needsUpdate = true;
    if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
  }

  camera(tall: boolean, eye: THREE.Vector3, target: THREE.Vector3, dt: number, aspect: number): number {
    const { snap } = this;
    this.snap = true;
    const { her, host, state } = this;
    const b = host.ball().position;
    if (state === 'parade') {
      const { n, t } = this.frame;
      if (n === 0) {
        // Down the gap between them.
        const x = (tall ? 6.4 : 5.2) - t * 0.35;
        eye.set(x, 1.5, 0.25);
        // Room above their heads for the words, when there is not much height.
        target.set(-3, tall ? 1.3 : 2.1, 0);
        return tall ? 62 : 46;
      }
      if (n === 1) {
        // Along the wall, from this side of it.
        eye.set(-8.6 + t * 0.9, 1.75, host.line + 1.9);
        target.set((tall ? -5.4 : -2.6) + t * 1.1, tall ? 1.35 : 1.75, host.line + 5.5);
        return tall ? 60 : 46;
      }
      const dad = this.keeper(1);
      eye.set(dad.x - 1.7, 1.45, host.line - 1.6);
      // Off to one side when the screen is wide, so that the words are not across his face.
      target.set(dad.x + (tall ? -0.1 : 1.25), 1.3, dad.z);
      return tall ? 56 : 42;
    }
    if (state === 'over') {
      const c = this.camps[this.shown];
      eye.set(c.x + 1.1, 1.5, c.z + (tall ? 8.2 : 5) - this.frame.t * 0.18);
      target.set(c.x + 0.45, tall ? 1.3 : 1.75, c.z - 0.4);
      return tall ? 54 : 44;
    }
    if (state === 'half') {
      eye.set(her.x + 1.4, 1.75, her.z + (tall ? 8.5 : 7));
      target.set(her.x, 1.2, her.z);
      return tall ? 58 : 42;
    }
    if (state === 'dead' && this.star && this.star !== her && this.since > 0.5 && !this.strolled) {
      const s = this.star;
      const d = this.way(s);
      eye.set(s.x * 0.9 + 1.5, 1.9, s.z + d * (tall ? 7 : 5.6));
      target.set(s.x, 1.25, s.z);
      return tall ? 54 : 44;
    }
    if (this.aiming || (this.shot === her && this.air < 0.5)) {
      const a = Math.atan2(this.want.x * 0.5 - her.x, host.line - her.z);
      const back = tall ? 7.5 : 6.6;
      eye.set(her.x - Math.sin(a) * back - Math.cos(a) * 1.1, 3.5, her.z - Math.cos(a) * back + Math.sin(a) * 1.1);
      target.set(her.x + Math.sin(a) * 12, 2.2, her.z + Math.cos(a) * 12);
      return tall ? 58 : 48;
    }
    if (state === 'toss' && this.low && this.toss.t < 0.75) {
      eye.set(tall ? -2.5 : -1.9, 0.38, tall ? -2.9 : -2.1);
      target.set(tall ? 0.45 : 0.5, tall ? 1.35 : 1.3, 0);
      return tall ? 66 : 58;
    }
    if (state === 'toss') {
      eye.set(her.x - 1.6, 2.7, her.z - (tall ? 7.5 : 6));
      target.set(0, 2.1, 1);
      return tall ? 56 : 48;
    }
    // From behind and above, far enough back to hold both her and the ball.
    const [bx, bz] = this.to ? [lerp(b.x, this.drops.x, 0.5), lerp(b.z, this.drops.z, 0.5)] : [b.x, b.z];
    const low = her.z - trail(her.z - bz);
    const high = Math.min(Math.max(her.z, bz), her.z + ONWARD);
    const share = state === 'dead' ? 0 : 0.45;
    const { sight } = this;
    const k = snap ? 1 : 1 - Math.exp(-3 * dt);
    this.snap = false;
    sight.x += (lerp(her.x, clamp(bx, her.x - 16, her.x + 16), share) - sight.x) * k;
    sight.z += (Math.min(low, host.line - 9) - sight.z) * k;
    sight.gap += (Math.min(tall ? 32 : 24, high - low + Math.min(16, Math.abs(bx - her.x)) * 0.5) - sight.gap) * k;
    const { gap } = sight;
    const [back, up] = tall ? [12.5 + gap * 0.3, 10.5 + gap * 0.42] : [10.5 + gap * 0.28, 7 + gap * 0.36];
    eye.set(sight.x * 0.94, up, Math.max(sight.z - back, -host.line - 11));
    target.set(sight.x * 0.92, 0.4, sight.z + 5 + gap * 0.42);
    const fov = tall ? 56 : 46;
    holdHer(eye, target, her.x, her.z, fov, aspect);
    return fov;
  }

  /** Takes no notice of a button that is down already. */
  deaf(): void {
    this.wasHeld = true;
  }

  marks(on: boolean): void {
    this.object.visible = on;
  }

  dispose(): void {
    this.rings.geometry.dispose();
    (this.rings.material as THREE.Material).dispose();
    this.rings.dispose();
    this.object.removeFromParent();
  }
}
