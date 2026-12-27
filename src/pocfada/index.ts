/**
 * The Poc Fada, the long puck: a hurley, a sliotar, and the fewest strikes over the open moor from flag to flag.
 * The core hands over the player and the camera while `active`.
 */
import { CALM, buzz } from '../pastime/feel';
import { Kind, Still } from '../pastime/kind';
import { across, keepIn, nearer } from '../pastime/small';
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { even } from '../game/form';
import { Finish, reward, type Ending } from '../pastime/finish';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import { Onlooker } from '../gaa/crowd';
import { Rival } from '../alley/rival';
import { Moment } from '../pastime/after';
import { bigWord } from '../pastime/word';
import { Ball } from '../gaa/flight';
import { DOTS, Look } from '../gaa/look';
import { LEAD, LIFT_AT, MEET, type Play } from '../gaa/play';
import type { Result } from '../gaa/score';
import { GROUND, R, Sliotar, lieAt, type Lie } from './ball';
import { findCourse, type Course } from './course';
import { Flags } from './flags';
import { Hud } from './hud';
import { HERS, PACKIE } from './words';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  screen: HTMLElement;
  say(lines: StoryLine[]): void;
}

const KEY = 'skerrylight:pocfada';
const DEG = Math.PI / 180;
/** Seconds of holding the button to the hardest strike. */
const FILL = 1.15;
/** And how long it stays there before her arms begin to tire. */
const STEADY = 0.3;
/** The part of the bar that is struck clean. */
const SWEET: [number, number] = [0.9, 1];
/** Metres a second, softest and hardest, and what a clean one adds. */
const SPEED = [12, 37];
const CLEAN = 2.4;
const LOFT = [6 * DEG, 66 * DEG];
/** How near a flag counts as reaching it, and how wide of it she can go by. */
const REACHED = 24;
const WIDE = 60;
/** The last one is a line to be crossed. */
const HOME = 9;
/** Nobody is out here all night. */
const MOST = 20;
/** Metres a strike over the whole course, for the mark to beat. */
const EACH = 81;
/** Pattern Day's short game: three pucks, and full marks for this many metres apiece. */
const THREE_PUCKS = 3;
const GREAT = 88;
const LIES: Record<Lie, string> = {
  grass: 'Good lie, on grass',
  heather: 'In the heather. It takes a little off',
  soft: 'In soft bog. It takes a lot off',
  rock: 'On rock',
};

type Phase = 'aim' | 'load' | 'run' | 'fly' | 'rest' | 'over';

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const u = new THREE.Vector3();
const near = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The course as something to take up, or null on an island with no room for one. */
export function create(ctx: Ctx, deps: Deps): (Pastime & { par: number }) | null {
  const course = findCourse(deps.world);
  if (!course) return null;
  const [from, to] = course.flags;
  const yaw = Math.atan2(to.x - from.x, to.z - from.z);
  return {
    id: 'pocfada',
    label: 'the long puck',
    chart: 'Poc Fada',
    sport: new PocFada(ctx, deps, course),
    position: new THREE.Vector3(from.x, from.y, from.z),
    radius: 6.5,
    rank: 1,
    start: { x: from.x - Math.sin(yaw) * 3 + Math.cos(yaw) * 1.4, z: from.z - Math.cos(yaw) * 3 - Math.sin(yaw) * 1.4, yaw },
    hour: 0.42,
    lit: 2,
    par: parOf(course),
  };
}

const parOf = (course: Course): number => Math.ceil(course.length / EACH);

class PocFada implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[];
  active = false;

  private hud: Hud;
  private flags: Flags;
  private look: Look;
  /** For drawing: `look` works in metres from the ball's last lie. */
  private shown = new Ball('sliotar');
  private origin = new THREE.Vector3();
  private ball: Sliotar;
  private scout: Sliotar;
  private wind = new THREE.Vector3();
  private playing: Play;
  private phase: Phase = 'aim';
  private t = 0;
  private wasHeld = false;
  private early = false;
  private still = new Still();
  private owed = new Kind(KEY);
  /** What has gone wrong this time out, and whether the last one did. */
  private faults = { soon: 0, hard: 0, long: 0, wet: 0 };
  private poor = false;
  private carried = 0;
  /** Soft ones by a flag that went wrong, or would have. */
  private fumbles = 0;
  /** She stood so long over this one that the signs came back for it. */
  private asked = false;
  /** Fewer for somebody who has never got home: it is a long walk. */
  private most = MOST;
  private finish: Finish;
  private card: Ending | null = null;
  /** Pucks she has ever struck, and how many times she has beaten Packie lately: 0 to 3. */
  private kept = { struck: 0, form: 0 };
  /** Why the last one was not all it might have been. */
  private why = '';
  /** Good strengths for this one. */
  private zone: [number, number] = [SWEET[0], 1];
  private pucks = 0;
  private rests: number[] = [];
  /** The flag she is making for. */
  private next = 1;
  /** Which way she is striking, how high, and how hard. */
  private aim = 0;
  private loft = 40 * DEG;
  private power = 0;
  private tired = 0;
  private lie: Lie = 'grass';
  private tee = new THREE.Vector3();
  private meet = new THREE.Vector3();
  private velocity = new THREE.Vector3();
  private mark = new THREE.Vector3();
  private path = new Float32Array(1400 * 3);
  private wet = false;
  private jolt = 0;
  private punch = 0;
  private device: Input['device'] = 'keyboard';
  private walls = false;
  private met = false;
  private short = false;
  private told = 0;
  private lines = 0;
  private outcome: Result | null = null;
  private since = 9;
  private packie: Onlooker | null = null;
  /** Himself again, on his own two feet, for what passes between them at the end. */
  private walker: Rival | null = null;
  private after: Moment;
  private eye = new THREE.Vector3();
  private at = new THREE.Vector3();
  private heading = 0;
  private cut = true;
  private rng: () => number;
  private sat = new THREE.Vector3();

  constructor(
    private ctx: Ctx,
    private deps: Deps,
    private course: Course,
  ) {
    const { world, colliders, state } = deps;
    this.hud = new Hud(
      deps.screen,
      course.along.slice(1).map((a) => a / course.length),
    );
    this.finish = new Finish(this.hud.root);
    this.after = new Moment(deps.state, deps.world, deps.life);
    try {
      this.kept = { ...this.kept, ...JSON.parse(localStorage.getItem(`${KEY}:way`) ?? '{}') };
    } catch {
      /* storage is off, or somebody has been at it */
    }
    const tide = () => state.tide;
    this.ball = new Sliotar(world, colliders, this.wind, tide);
    this.scout = new Sliotar(world, colliders, this.wind, tide);
    this.rng = ctx.rng('pocfada');
    this.playing = { sport: 'hurling', move: 'lift', t: -2, load: 0, power: 0, ball: this.ball.position, hold: new THREE.Vector3() };
    this.look = new Look([this.shown], ctx.quality !== 'low', ctx.quality !== 'low');
    this.flags = new Flags(course, world, ctx.uniforms);
    this.colliders = this.flags.colliders;
    this.object.add(this.flags.object, this.look.object);
    this.look.object.visible = false;
  }

  private get best(): number {
    try {
      return Number(localStorage.getItem(`${KEY}:${this.ctx.seed}`)) || 0;
    } catch {
      return 0;
    }
  }

  prompt(): string | null {
    const { state } = this.deps;
    return state.lit >= 2 && state.storm < 0.45 && !state.player.riding ? 'Play the long puck' : null;
  }

  use(): void {
    this.begin();
  }

  begin(how?: string): void {
    if (this.active) return;
    this.short = how === 'three';
    this.active = true;
    this.hud.show(true);
    this.afresh();
    this.deps.say(HERS.ready[this.told % HERS.ready.length]);
    if (this.packie) this.hear(PACKIE.ready, false);
    this.told++;
  }

  /** One of Packie's, in his own voice, or nothing at all if he is not here. */
  private hear(lines: StoryLine[][], often = true): void {
    if (!this.packie || (often && this.pucks > 2 && this.rng() < 0.35)) return;
    const { at } = this.packie;
    this.deps.say(
      lines[this.lines++ % lines.length].map((l) => ({
        ...l,
        who: 'Packie',
        shown: () => this.ctx.events.emit('folk:say', { who: 'packie', text: l.text, position: at }),
      })),
    );
  }

  private keep(): void {
    try {
      localStorage.setItem(`${KEY}:way`, JSON.stringify(this.kept));
    } catch {
      /* storage is off */
    }
  }

  private afresh(): void {
    this.faults = { soon: 0, hard: 0, long: 0, wet: 0 };
    this.poor = false;
    this.carried = this.fumbles = 0;
    this.most = this.new ? 14 : MOST;
    this.still.reset();
    this.after.end();
    bigWord(this.hud.root, 'Puck', 'hold');
    this.finish.show(null);
    this.card = null;
    this.why = '';
    this.pucks = 0;
    this.rests.length = 0;
    this.next = 1;
    this.outcome = null;
    this.lost = 0;
    this.since = 9;
    this.hud.rests(this.rests);
    this.flags.next = 1;
    const [from] = this.course.flags;
    this.ball.position.set(from.x, from.y + R, from.z);
    this.toBall();
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  /** Metres still to go from a place, by way of the flags that are left. */
  private left(p: { x: number; z: number }): number {
    const { flags, along, length } = this.course;
    const f = flags[this.next];
    return f ? Math.hypot(f.x - p.x, f.z - p.z) + length - along[this.next] : 0;
  }

  /* ---------------------------------------------------------------- the strike */

  /** She is standing over it, and he is sitting by. */
  private toBall(): void {
    const { ball, playing, deps } = this;
    const { world, life, state } = deps;
    const b = ball.position;
    b.y = world.heightAt(b.x, b.z) + R;
    this.tee.copy(b);
    this.origin.set(b.x, b.y - R, b.z);
    this.look.object.position.copy(this.origin);
    this.look.object.visible = true;
    this.look.endTrail();
    this.lie = lieAt(world, b.x, b.z);
    const f = this.course.flags[this.next];
    this.aim = Math.atan2(f.x - b.x, f.z - b.z);
    this.heading = this.aim;
    this.loft = 40 * DEG;
    this.power = this.tired = 0;
    this.pucks++;
    playing.move = 'lift';
    playing.t = -2;
    playing.load = 0;
    const p = state.player;
    p.velocity.set(0, 0, 0);
    p.mode = 'walk';
    p.gesture = 'none';
    p.riding = false;
    p.play = playing;
    this.stand();
    this.cut = true;
    this.go('aim');
    // Bosun ahead of her and to the side, where he can see it go. Packie well out of the way of the hurley.
    this.gauged = 0;
    this.beside(3.6, 3.2, this.sat);
    life.placeDog(this.sat, this.aim + 0.5);
    life.command({ do: 'sit', at: this.sat, yaw: this.aim + 0.5 });
    // He may only now have come over the hill.
    if (!this.packie) {
      const who = life.people?.borrow?.('packie');
      if (who) this.packie = new Onlooker(who);
    }
    if (this.packie) {
      if (innerHeight > innerWidth) this.beside(-2.4, 5.5, this.packie.at);
      else this.beside(-4.2, 3.4, this.packie.at);
      this.packie.yaw = this.aim + 0.9;
    }
  }

  /** A place `ahead` of the ball and `side` to the left of it, on the ground and out of the walls. */
  private beside(side: number, ahead: number, out: THREE.Vector3): void {
    const { tee, aim, deps } = this;
    out.set(tee.x + Math.cos(aim) * side + Math.sin(aim) * ahead, 0, tee.z - Math.sin(aim) * side + Math.cos(aim) * ahead);
    out.y = deps.world.heightAt(out.x, out.z);
    deps.colliders.resolve(out, 0.45, 1.6, 0.3);
    out.y = deps.world.heightAt(out.x, out.z);
  }

  /** Side on to it, with her feet where the hurley will come round to meet the ball. */
  private stand(): void {
    const { tee, aim, meet } = this;
    const { world, state } = this.deps;
    const [mx, my, mz] = MEET.lift;
    const yaw = aim - 1.3;
    const p = state.player;
    p.position.set(tee.x - mx * Math.cos(yaw) - mz * Math.sin(yaw), 0, tee.z + mx * Math.sin(yaw) - mz * Math.cos(yaw));
    p.position.y = world.heightAt(p.position.x, p.position.z);
    p.yaw = yaw;
    p.grounded = true;
    meet.set(tee.x, Math.max(p.position.y + my, tee.y + 0.2), tee.z);
  }

  /** How it will leave the hurley, for the aim as it is and `power`. */
  private launch(power: number, out: THREE.Vector3): THREE.Vector3 {
    const clean = smooth(clamp((power - SWEET[0] + 0.05) / 0.05));
    const speed = (lerp(SPEED[0], SPEED[1], power) + CLEAN * clean) * GROUND[this.lie].strike;
    const flat = Math.cos(this.loft) * speed;
    return out.set(Math.sin(this.aim) * flat, Math.sin(this.loft) * speed, Math.cos(this.aim) * flat);
  }

  /** Runs this one before it is struck, and marks where it will come down. */
  private foresee(power: number): void {
    const { scout, path, mark } = this;
    const n = scout.scout(this.meet, this.launch(power, u), (p, i) => p.toArray(path, i * 3));
    mark.copy(scout.position);
    this.wet = scout.drowned;
    const { look, origin } = this;
    const at = look.path;
    for (let i = 0; i < DOTS; i++) {
      const j = Math.min(n - 1, Math.floor(((i + 1) / (DOTS + 1)) * n)) * 3;
      at.setXYZ(i, path[j] - origin.x, path[j + 1] - origin.y, path[j + 2] - origin.z);
    }
    look.show(1);
    look.ring(
      {
        x: mark.x - origin.x,
        y: mark.y - origin.y + 0.2,
        z: mark.z - origin.z,
        result: this.wet ? 'wide' : this.reaches(mark) ? 'goal' : 'point',
      },
      1,
    );
  }

  /** How hard to strike it to come down by the next flag, when a full one would go past it. */
  private notch: number | null = null;
  private gauged = 0;
  private gauge(): void {
    this.gauged = 0.2;
    const { scout, tee, course, meet } = this;
    const f = course.flags[this.next];
    // It runs on a little after it lands.
    const want = Math.max(6, Math.hypot(f.x - tee.x, f.z - tee.z) - 5);
    const carry = (power: number): number => {
      scout.scout(meet, this.launch(power, u), NOTHING);
      return Math.hypot(scout.position.x - tee.x, scout.position.z - tee.z);
    };
    this.notch = null;
    if (carry(1) > want + 8) {
      let [low, high] = [0, 1];
      for (let i = 0; i < 7; i++) {
        const mid = (low + high) / 2;
        if (carry(mid) < want) low = mid;
        else high = mid;
      }
      this.notch = Math.max(0.03, high);
    }
    const [under, over] = this.new ? [0.07, 0.1] : [0.035, 0.045];
    this.zone = this.notch === null ? [SWEET[0], 1] : [Math.max(0.02, this.notch - under), Math.min(1, this.notch + over)];
    this.hud.zone(this.zone);
  }

  /** Whether a ball lying there has got to the next flag, or gone by it. */
  private reaches(p: { x: number; z: number }): boolean {
    const { flags } = this.course;
    const f = flags[this.next];
    const from = flags[this.next - 1];
    if (!f) return false;
    const last = this.next === flags.length - 1;
    const long = Math.hypot(f.x - from.x, f.z - from.z);
    const [dx, dz] = [(f.x - from.x) / long, (f.z - from.z) / long];
    const [x, z] = [p.x - f.x, p.z - f.z];
    if (Math.hypot(x, z) < (last ? HOME : REACHED)) return true;
    return x * dx + z * dz > 0 && Math.abs(x * dz - z * dx) < WIDE;
  }

  private steer(dt: number, input: Input): void {
    const { look, move } = input;
    const fine = (input.device === 'touch' ? 0.42 : 0.7) * (this.phase === 'load' ? 0.6 : 1);
    this.aim = near(this.aim + look.x * fine - move.x * 0.6 * fine * dt);
    this.loft = clamp(this.loft + look.y * 0.6 * fine + move.y * 0.55 * fine * dt, LOFT[0], LOFT[1]);
  }

  play(dt: number, input: Input): void {
    const { hud, playing, ball } = this;
    const p = this.deps.state.player;
    this.device = input.device;
    // Everything holds for a beat as it is struck.
    if (this.jolt > 0) {
      this.jolt -= dt;
      dt *= 0.1;
    }
    this.t += dt;
    this.since += dt;
    this.punch *= Math.exp(-8 * dt);
    hud.update(dt);
    if (this.finish.open) {
      hud.cue.show('', input.device);
      const choice = this.finish.ask(input);
      if (choice === 'leave') return this.stop();
      if (choice === 'again') {
        this.round();
        this.afresh();
        this.wasHeld = true;
      } else playing.t += dt;
      return;
    }
    if (hud.ask() === 'leave') return this.stop();
    if (this.phase === 'aim' || this.phase === 'load') this.still.update(dt, input);
    else this.still.reset();
    if (this.still.gone) {
      hud.tip('');
      return this.end({ title: 'Poc Fada', result: 'Whenever you are ready', hint: 'Hold the button, and let go in the green. It goes to the ring.' });
    }
    // The jump button does as well: there is nothing else here for it to do.
    const held = input.useHeld || input.jumpHeld;
    const press = held && !this.wasHeld;
    this.wasHeld = held;
    // Pressed before she is ready, and still held: it counts as soon as she is.
    this.early = held && (press || this.early);
    input.take('use');
    input.take('confirm');
    input.take('jump');

    if (this.phase === 'aim' || this.phase === 'load') {
      this.breeze();
      this.steer(dt, input);
    }
    switch (this.phase) {
      case 'aim':
        this.stand();
        if (this.gauged <= 0) this.gauge();
        this.gauged -= dt;
        this.foresee(this.notch ?? 1);
        playing.t = -2;
        playing.load = damp(playing.load, 0, 8, dt);
        hud.power(0);
        if (this.early && this.t > 0.2) {
          this.early = false;
          this.gauge();
          this.go('load');
        }
        break;
      case 'load': {
        this.tired = Math.max(0, this.t - FILL - STEADY);
        this.power = clamp(this.t / FILL - this.tired * 0.4, 0.45 * Math.min(1, this.t / FILL), 1);
        // The first few wait for her at the right strength.
        if (this.easy && this.power > this.notchOr) {
          this.power = this.notchOr;
          this.tired = 0;
        }
        // Held too long, the hurley wanders, and the ring goes with it for all to see.
        this.aim += Math.cos(this.t * 2.6) * Math.min(1, this.tired) * 0.16 * dt;
        playing.load = damp(playing.load, 1, 7, dt);
        this.stand();
        this.foresee(this.power);
        hud.power(this.power);
        if (!held) {
          // Counted where it would have gone wrong without the help, so that nobody is taken for better than they are.
          const filled = this.t / FILL;
          const wrong = filled < this.zone[0] - 0.02 || filled > this.zone[1] + (this.notch === null ? 0.5 : 0.03);
          if (this.easy && wrong) this.carried++;
          if (this.notch !== null && wrong) this.fumbles++;
          // And letting go too soon still gets it there.
          if (this.easy || (this.new && this.power >= this.zone[0] && this.power <= this.zone[1])) this.power = this.notchOr;
          this.why =
            this.tired > 0.3
              ? 'Held too long, and her arms shook. Let go as soon as it is in the green'
              : this.power < this.zone[0] - 0.02
                ? 'Let go too soon. Wait until the marker is in the green'
                : this.power > this.zone[1] + 0.03 && this.notch !== null
                  ? 'A bit too hard. Let go inside the green'
                  : '';
          this.poor = !!this.why;
          if (this.tired > 0.3) this.faults.long++;
          else if (this.why) this.faults[this.power < this.zone[0] ? 'soon' : 'hard']++;
          if (this.wet) this.faults.wet++;
          if (this.kept.struck < 9) {
            this.kept.struck++;
            this.keep();
          }
          playing.power = this.power;
          playing.t = -LEAD.lift;
          this.launch(this.power, this.velocity);
          hud.power(null);
          hud.tip('');
          this.go('run');
        }
        break;
      }
      case 'run':
        playing.t += dt;
        this.lift(playing.t);
        if (playing.t >= 0) this.strike();
        break;
      case 'fly':
        playing.t += dt;
        if (playing.t > 1.1 && p.play) p.play = null;
        this.fly(dt);
        break;
      case 'rest':
        if (this.t > 2 || (press && this.t > 0.35)) this.toBall();
        break;
      case 'over':
        if (this.card && this.packie && this.pucks && !this.after.on && this.t > 1.5) this.meetPackie(this.packie);
        this.after.update(dt);
        if (this.card && ((this.t > 1.8 && this.after.told) || (press && this.t > 0.4))) {
          this.finish.show(this.card);
          this.card = null;
        }
        playing.t += dt;
        break;
    }
    const { best, course } = this;
    const par = parOf(course);
    const left = this.short ? 0 : this.phase === 'over' && this.pucks < this.most ? 0 : this.left(ball.position);
    hud.state(
      this.pucks,
      this.short ? `${Math.max(0, THREE_PUCKS - this.pucks)} left after this` : best ? `Your best is ${best}` : `Packie's best is ${par}`,
      left,
      1 - (this.short ? this.left(ball.position) : left) / course.length,
    );
    this.tips(input.device);
  }

  /** Another go is another day on the hill: the wind has gone round, and Packie remembers the last one. */
  private round(): void {
    if (even.on) return;
    this.veer += (0.7 + 0.9 * this.rng()) * (this.rng() < 0.5 ? -1 : 1);
    if (this.said) this.hear([PACKIE.again[this.said]], false);
    this.said = null;
  }
  private veer = 0;
  private said: 'record' | 'long' | 'near' | null = null;

  /** The island's own wind, and a little of the hill's. It holds from the moment she lets go, so that the ring keeps its word. */
  private breeze(): void {
    const { state } = this.deps;
    const base = Math.hypot(state.wind.x, state.wind.z);
    const way = (base > 0.01 ? Math.atan2(state.wind.x, state.wind.z) : 2) + (even.on ? 0 : this.veer);
    // It gets up a little each time she beats him, and lies down for somebody new.
    const { form, struck } = this.kept;
    const more = even.on ? 1 : struck < 5 ? 0.5 : 0.8 + form * 0.25;
    const speed = Math.min(8, base * 3.4 + 1.6) * (0.9 + 0.2 * state.gust) * more;
    this.wind.set(Math.sin(way) * speed, 0, Math.cos(way) * speed);
  }

  /** Up off the ground on the hurley, to arrive exactly when it is met. */
  private lift(t: number): void {
    if (t < -LIFT_AT) return;
    const k = clamp((t + LIFT_AT) / LIFT_AT);
    this.ball.position.y = lerp(this.tee.y, this.meet.y, k) + 0.5 * 9.81 * LIFT_AT * LIFT_AT * k * (1 - k);
  }

  private strike(): void {
    const { ball, look, power, velocity, shown, origin } = this;
    ball.release(this.meet, velocity);
    this.walls = this.met = false;
    this.jolt = 0.03 + 0.045 * power;
    this.punch = CALM ? 0 : 0.35 + 0.65 * power;
    shown.position.copy(ball.position).sub(origin);
    look.startTrail(shown.position);
    if (this.lie !== 'rock') look.tear(shown.position, velocity.x, velocity.z, 0.35 + 0.65 * power, this.rng);
    look.show(0);
    buzz(this.device, 20 + 30 * power, 0.35 + 0.6 * power);
    this.ctx.events.emit('gaa:puck', { position: ball.position, power });
    if (power >= SWEET[0] && this.lie !== 'soft') this.hud.shout('Clean!', 0.8);
    this.heading = Math.atan2(velocity.x, velocity.z);
    this.go('fly');
  }

  private fly(dt: number): void {
    const { ball, deps, hud } = this;
    const { state, world, life } = deps;
    const b = ball.position;
    ball.update(dt);
    const { x, z } = ball.velocity;
    if (Math.hypot(x, z) > 2) this.heading += near(Math.atan2(x, z) - this.heading) * (1 - Math.exp(-3 * dt));
    if (ball.knock > 1.2) {
      this.ctx.events.emit('gaa:bounce', {
        position: b,
        speed: ball.knock * (GROUND[lieAt(world, b.x, b.z)].bounce + 0.4),
        ball: 'sliotar',
      });
      if (!ball.touches) this.walls = true;
    }
    ball.knock = 0;
    if (ball.touches && !this.met) {
      this.met = true;
      this.look.ring({ x: 0, y: 0, z: 0, result: 'point' }, 0);
      // She has been walking after it all this time, and is not far behind by now.
      const back = this.camBack + 7;
      state.player.play = null;
      state.player.velocity.set(0, 0, 0);
      state.player.position.set(b.x - Math.sin(this.heading) * back, 0, b.z - Math.cos(this.heading) * back);
      state.player.position.y = world.heightAt(state.player.position.x, state.player.position.z);
      state.player.yaw = this.heading;
      if (ball.drowned) life.command({ do: 'follow' });
      else {
        const a = this.heading;
        v.set(b.x - Math.sin(a) * 5 + Math.cos(a) * 4.5, 0, b.z - Math.cos(a) * 5 - Math.sin(a) * 4.5);
        v.y = world.heightAt(v.x, v.z);
        life.placeDog(v, a);
        life.command({ do: 'fetch', ball: b, to: b });
      }
    }
    if (b.y < state.tide - 0.5) ball.drowned = !(ball.moving = false);
    if (ball.moving && this.t < 15) return;
    ball.moving = false;
    this.settle();
  }

  /** Down and still, or down and gone. */
  private settle(): void {
    const { ball, hud, tee, course, deps } = this;
    const { world, life } = deps;
    const b = ball.position;
    const n = this.pucks;
    const gone = Math.round(Math.hypot(b.x - tee.x, b.z - tee.z));
    this.since = 0;
    if (ball.drowned || !this.playable(b)) {
      const wet = ball.drowned;
      this.outcome = 'wide';
      ball.position.copy(tee);
      this.pucks++;
      // Twice from the one place is enough for anybody: it is thrown out on the far side of the trouble.
      const over = ++this.lost > 1 && this.throwOut();
      hud.shout(
        `${wet ? 'In the water' : 'Gone for good'}\nOne more puck on the count, and ${over ? 'a free throw out past the trouble' : 'strike again from the same place'}`,
        2.4,
      );
      if (wet) this.hear(PACKIE.wet, false);
      this.went = null;
      this.cut = true;
      return this.finishOr(false);
    }
    this.lost = 0;
    const lie = lieAt(world, b.x, b.z);
    const reached = this.reaches(b);
    const home = !this.short && reached && this.next === course.flags.length - 1;
    this.outcome = gone > 78 || reached ? 'two' : gone < 40 ? 'short' : null;
    this.went = b.clone();
    if (reached) {
      while (this.next < course.flags.length - 1 && this.reaches(b)) this.next++;
      this.flags.next = this.next;
    }
    const all = course.length;
    this.rests.push(clamp(1 - (home ? 0 : this.left(b)) / all));
    hud.rests(this.rests);
    const a = this.heading;
    v.set(b.x + Math.cos(a) * 0.75, 0, b.z - Math.sin(a) * 0.75);
    v.y = world.heightAt(v.x, v.z);
    life.command({ do: 'sit', at: v, yaw: a - Math.PI * 0.7 });
    if (home) return this.home(b);
    const where = this.walls
      ? 'Off the wall'
      : lie === 'soft'
        ? 'In the bog'
        : lie === 'heather'
          ? 'In the heather'
          : lie === 'rock'
            ? 'On the rocks'
            : 'On the grass';
    hud.shout(`${gone} metres\n${reached ? `Flag ${this.rounded} reached. ${where}` : where}`, 2);
    if (reached) {
      this.ctx.events.emit('gaa:whistle', { position: b });
      this.hear(PACKIE.flag);
    } else if (this.walls) this.hear(PACKIE.wall, false);
    else if (lie === 'soft') this.hear(PACKIE.soft);
    else if (gone > 84) this.hear(PACKIE.far);
    else if (gone < 45 && n > 1) this.hear(PACKIE.poor);
    else if (lie === 'heather' && n % 3 === 0) this.hear(PACKIE.heather);
    else if (lie === 'rock') this.hear(PACKIE.rock);
    this.finishOr(true);
  }
  private went: THREE.Vector3 | null = null;
  private lost = 0;
  /** Puts the ball down somewhere decent farther along towards the next flag. False if there is nowhere. */
  private throwOut(): boolean {
    const { ball, tee, course } = this;
    const f = course.flags[this.next];
    const far = Math.hypot(f.x - tee.x, f.z - tee.z);
    for (let d = Math.min(45, far); d < far + 5; d += 9) {
      const k = Math.min(1, d / far);
      v.set(lerp(tee.x, f.x, k), 0, lerp(tee.z, f.z, k));
      v.y = this.deps.world.heightAt(v.x, v.z);
      if (this.playable(v) && lieAt(this.deps.world, v.x, v.z) !== 'soft') {
        ball.position.copy(v);
        this.lost = 0;
        return true;
      }
    }
    return false;
  }
  private get rounded(): number {
    return this.next - 1;
  }

  /** Somewhere she can get at it: not down a cliff, and shoved clear of any wall it has run up against. */
  private playable(b: THREE.Vector3): boolean {
    const { world, colliders, state } = this.deps;
    for (let i = 0; i < 4 && colliders.resolve(b, 1.25, 1.8, 0); i++);
    b.y = world.heightAt(b.x, b.z) + R;
    if (b.y < state.tide + 0.25 || world.surfaceAt(b.x, b.z) === 'water') return false;
    const steep =
      Math.hypot(
        world.heightAt(b.x + 1.5, b.z) - world.heightAt(b.x - 1.5, b.z),
        world.heightAt(b.x, b.z + 1.5) - world.heightAt(b.x, b.z - 1.5),
      ) / 3;
    return steep < 1.1;
  }

  private finishOr(moved: boolean): void {
    const metres = Math.max(0, Math.round(this.course.length - this.left(this.ball.position)));
    if (this.short && this.pucks >= THREE_PUCKS) {
      this.hud.shout(`${metres} metres\nin three pucks`, 5);
      this.ctx.events.emit('sport:result', {
        id: 'pocfada',
        score: 100 * clamp(metres / (THREE_PUCKS * GREAT)),
        note: `${metres} metres in three pucks`,
      });
      const score = 100 * clamp(metres / (THREE_PUCKS * GREAT));
      return this.end({ title: 'Three long pucks', result: `${metres} metres`, ...reward('pocfada', score) });
    }
    if (this.pucks >= this.most) {
      this.hud.shout(`Home for the tea\n${this.pucks} pucks, and ${Math.ceil(this.left(this.ball.position))} m still to go`, 5);
      this.deps.say(HERS.dark);
      this.ctx.events.emit('sport:result', {
        id: 'pocfada',
        score: Math.round(40 * clamp(metres / this.course.length)),
        note: `${metres} metres, and the light went`,
      });
      this.owed.went('badly');
      return this.end({
        title: 'Poc Fada',
        result: `${metres} of ${Math.round(this.course.length)} metres, and home for the tea`,
        shells: 0,
        hint: this.fault() ?? 'Follow the flags, and keep the ring out ahead of you.',
      });
    }
    this.go('rest');
    if (!moved) this.look.endTrail();
  }

  /** What went wrong most often, and what to do about it, if anything went wrong more than once. */
  private fault(): string | null {
    const { soon, hard, long, wet } = this.faults;
    const worst = Math.max(soon, hard, long, wet);
    if (worst < 2) return null;
    if (worst === wet) return 'When the ring is red it is over water. Aim to one side of it.';
    if (worst === soon) return 'Hold a little longer. Let go when the marker is in the green.';
    if (worst === long) return 'Let go as soon as the marker is in the green. Her arms tire.';
    return 'Let go a little sooner, while the marker is still in the green.';
  }

  private end(card: Ending): void {
    this.card = card;
    this.go('over');
  }

  private home(b: THREE.Vector3): void {
    const { pucks, best, course, hud } = this;
    const par = parOf(course);
    const record = !best || pucks < best;
    try {
      if (record) localStorage.setItem(`${KEY}:${this.ctx.seed}`, String(pucks));
    } catch {
      /* storage is off: it was still a good walk */
    }
    this.outcome = 'goal';
    this.next = course.flags.length;
    this.flags.next = this.next;
    hud.shout(
      `Home in ${pucks}\n${pucks < par ? "Better than Packie's best" : pucks === par ? "Level with Packie's best" : `Packie's best is ${par}`}`,
      1.4,
    );
    this.ctx.events.emit('gaa:score', { position: b, kind: 'goal' });
    // More help than not is worth two shells at the most.
    const helped = this.carried * 2 > pucks || (this.carried > 0 && this.fumbles > 1);
    const score = Math.round(clamp(100 - (pucks - par + 1) * 9, 25, helped ? 70 : 100));
    this.ctx.events.emit('sport:result', { id: 'pocfada', score, note: `${course.length.toFixed(0)} metres in ${pucks}` });
    if (this.packie) this.hear(pucks < par ? PACKIE.record : PACKIE.done, false);
    else this.deps.say(HERS.done[this.told % HERS.done.length]);
    this.gather(b);
    this.owed.went(helped ? 'so-so' : pucks <= par + 1 ? 'well' : pucks > par + 5 ? 'badly' : 'so-so');
    if (!even.on) {
      this.kept.form = Math.max(0, Math.min(3, this.kept.form + (helped ? 0 : pucks <= par ? 1 : pucks > par + 3 ? -1 : 0)));
      this.keep();
    }
    const { shells, hint } = reward('pocfada', score, 'All three shells. There will be more wind the next time.');
    this.said = pucks < par ? 'record' : pucks > par + 3 ? 'long' : 'near';
    this.end({
      title: 'Poc Fada',
      result: `Home in ${pucks} pucks`,
      best: `${record ? 'Your best yet' : `Your best is ${best}`}. Packie's is ${par}`,
      shells,
      hint: (pucks > par && this.fault()) || (pucks < par && shells! < 3 ? "Next shell: beat Packie's best again, now that he is watching." : hint),
    });
  }

  /** He has walked every yard of it with her: his hand if she did it in par, and one on her shoulder if not. */
  private meetPackie(packie: Onlooker): void {
    const { heading } = this;
    const { player } = this.deps.state;
    const b = this.ball.position;
    const good = this.outcome === 'goal' && this.pucks <= parOf(this.course);
    this.walker ??= new Rival(packie.who);
    // Clear of the ball and the flag, with the light on her face from the side she came by.
    v.set(b.x - Math.sin(heading) * 1.4 - Math.cos(heading) * 0.9, 0, b.z - Math.cos(heading) * 1.4 + Math.sin(heading) * 0.9);
    this.deps.colliders.resolve(v, 0.9, 1.6, 0.3);
    player.play = null;
    this.after.begin(this.walker, good ? 'shake' : 'shoulder', v, heading + Math.PI + 0.5, 1);
    this.cut = true;
    bigWord(this.hud.root, 'Go on');
  }

  /** The two of them beside the ball at the finish, for the picture. */
  private gather(b: THREE.Vector3): void {
    const { world, state } = this.deps;
    const { heading, playing, packie } = this;
    const p = state.player;
    const to = (side: number, ahead: number, out: THREE.Vector3) => {
      out.set(b.x + Math.cos(heading) * side + Math.sin(heading) * ahead, 0, b.z - Math.sin(heading) * side + Math.cos(heading) * ahead);
      out.y = world.heightAt(out.x, out.z);
    };
    to(0.2, 1.7, p.position);
    p.velocity.set(0, 0, 0);
    p.yaw = heading + Math.PI + 0.3;
    playing.move = 'cheer';
    playing.t = 0;
    p.play = playing;
    if (!packie) return;
    to(-1.6, 2, packie.at);
    packie.yaw = heading + Math.PI + 0.1;
    this.went = null;
  }

  /** The first few ever, but not where others are being given the same. */
  private get easy(): boolean {
    if (even.on) return false;
    if (this.kept.struck < 3 || this.pucks <= 3 * this.owed.help) return true;
    // Never missed twice running, nor by the flag, until she has got round in par.
    return this.notch !== null ? this.new || this.fumbles > 1 : this.new && this.poor;
  }
  /** Has not got round in par yet: the green is wider, anywhere in it is right, and the signs stay up. */
  private get new(): boolean {
    return this.kept.form < 1 && !even.on;
  }
  private get notchOr(): number {
    return this.notch ?? 0.97;
  }

  private signal(device: Input['device']): void {
    const { phase, kept } = this;
    if (phase === 'aim') this.asked = this.t > 8;
    const learning = kept.struck < 6 || this.new || this.asked;
    this.hud.cue.show(
      phase === 'aim' && (learning || this.t > 8)
        ? 'press'
        : phase === 'load' && learning
          ? this.power >= this.zone[0]
            ? 'go'
            : 'hold'
          : '',
      device,
    );
  }

  private tips(device: Input['device']): void {
    this.signal(device);
    const { hud } = this;
    const touch = device === 'touch';
    hud.bar(device);
    if (this.still.wondering)
      return hud.tip(`Hold down ${touch ? '<b>Puck</b>' : device === 'gamepad' ? '<kbd>X</kbd>' : '<kbd>E</kbd>'}, watch the marker, and let go in the green`);
    const use = touch ? '<b>Puck</b>' : device === 'gamepad' ? '<kbd>X</kbd>' : '<kbd>E</kbd> or the mouse button';
    if (this.phase === 'aim') {
      const turn = touch
        ? 'Drag to aim'
        : device === 'gamepad'
          ? 'Stick to aim'
          : 'Look, or <kbd>A</kbd><kbd>D</kbd><kbd>W</kbd><kbd>S</kbd>, to aim';
      if (this.pucks === 1) hud.tip(`Hold ${use}, and let go in the green`);
      else if (this.pucks === 2 && !this.wet) hud.tip(`${turn}. The ring is where it will land`);
      else if (this.wet) hud.tip('The ring is red: that one is in the water');
      else if (this.notch !== null) hud.tip('The flag is near, so the green has moved. Let go in it');
      else if (this.lie === 'soft') hud.tip(LIES.soft);
      else hud.tip(this.pucks === 3 ? 'Aim higher to clear a wall, lower to run on' : LIES[this.lie]);
    } else if (this.phase === 'load') hud.tip(this.tired > 0 ? 'Her arms are tiring. Let go!' : '');
    else hud.tip(this.phase === 'rest' ? this.why : '');
  }

  /* ---------------------------------------------------------------- the view */

  private camBack = 9;

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { eye, at, ball, tee, mark, phase } = this;
    const { world, state } = this.deps;
    const b = ball.position;
    const tall = innerHeight > innerWidth;
    let fov = 50;
    let quick = 6;
    if (phase === 'aim' || phase === 'load' || phase === 'run') {
      const a = this.aim;
      const back = tall ? 7.4 : 6.2;
      // Behind her and above, so that the ground between here and the ring can be read.
      const right = tall ? 0.35 : 1.3;
      v.set(tee.x - Math.sin(a) * back - Math.cos(a) * right, tee.y + 3.3, tee.z - Math.cos(a) * back + Math.sin(a) * right);
      const far = Math.max(12, Math.hypot(mark.x - tee.x, mark.z - tee.z));
      const lift = (mark.y - tee.y) * Math.min(1, 30 / far);
      w.set(tee.x + Math.sin(a) * 30, tee.y + clamp(lift, -9, 4.5) - 2.6 + Math.sin(this.loft) * 2.4, tee.z + Math.cos(a) * 30);
      quick = 9;
    } else if (phase === 'fly') {
      const k = smooth(clamp((this.t - 0.1) / 0.9));
      const a = this.heading;
      const back = (this.camBack = lerp(7.5, this.met ? 5 : 7, k));
      const high = this.met ? 1.9 : 2.1;
      v.set(b.x - Math.sin(a) * back, b.y + high, b.z - Math.cos(a) * back);
      w.set(b.x + Math.sin(a) * 4 * k, b.y - (this.met ? 0 : 1.1 * k), b.z + Math.cos(a) * 4 * k);
      quick = this.t < 0.4 ? 5 : 8;
      fov = nearer(56);
    } else {
      const { went } = this;
      const c = went ?? b;
      const back = phase === 'over' ? 6.4 : 4.4;
      const a = this.heading + this.clear(c, back) + Math.min(this.t, 9) * 0.13;
      v.set(c.x - Math.sin(a) * back, c.y + (phase === 'over' ? 2.1 : 1.7), c.z - Math.cos(a) * back);
      w.set(c.x, c.y + 0.4, c.z);
      quick = 4;
      fov = 48;
    }
    v.y = Math.max(v.y, Math.max(world.heightAt(v.x, v.z), state.tide) + 1.1);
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
    at.lerp(w, 1 - Math.exp(-(quick + 3) * dt));
    eye.y = Math.max(eye.y, Math.max(world.heightAt(eye.x, eye.z), state.tide) + 0.6);
    position.copy(eye);
    target.copy(at);
    const wide = (tall && !this.after.on ? fov + 14 : fov) * (1 - 0.05 * this.punch);
    if (phase === 'aim' || phase === 'load') keepIn(position, target, b, wide);
    return wide;
  }

  /** Where to begin going round the ball so that no flag and its heap of stones comes between, the whole way: near 0.4 if that will do. */
  private clear(c: { x: number; z: number }, back: number): number {
    const { flags } = this.course;
    const free = (a: number) =>
      flags.every((f) => {
        const dx = f.x - c.x;
        const dz = f.z - c.z;
        const along = -(dx * Math.sin(a) + dz * Math.cos(a));
        return along < 0.3 || along > back + 2 || Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) > 1.5;
      });
    for (const o of [0.4, 0, -0.5, 0.9, -1, 1.5, -1.6, 2.2]) if ([0, 0.3, 0.6].every((k) => free(this.heading + o + k))) return o;
    return 0.4;
  }

  /** The name and distance over the next flag, held to the edge of the screen when it is off it. */
  private pointer(): void {
    const { hud, phase } = this;
    const f = this.course.flags[this.next];
    if (!f || (phase !== 'aim' && phase !== 'load')) return hud.flag(null);
    const { camera } = this.ctx;
    v.set(f.x, f.y + 6.2, f.z).project(camera);
    const last = this.next === this.course.flags.length - 1;
    const metres = Math.round(Math.hypot(f.x - this.tee.x, f.z - this.tee.z));
    const behind = v.z > 1;
    const x = behind ? (v.x > 0 ? -1 : 1) : clamp(v.x, -1, 1);
    hud.flag(
      clamp(x * 0.5 + 0.5, 0.14, 0.86),
      clamp(0.5 - v.y * 0.5, 0.24, 0.6),
      `${last ? 'Last flag' : `Flag ${this.next}`} \u00b7 ${metres} m`,
    );
  }

  update(dt: number): void {
    const { state } = this.deps;
    const { player } = state;
    const f = this.course.flags[0];
    this.object.visible = this.active || Math.hypot(player.position.x - f.x, player.position.z - f.z) < 900;
    if (!this.object.visible) return;
    this.flags.update(this.active, this.phase === 'fly' || this.phase === 'rest' ? null : this.ctx.camera.position);
    if (!this.active) return;
    const { ball, shown, origin, look } = this;
    const b = ball.position;
    shown.live = !this.after.on;
    v.copy(b).sub(origin);
    // It turns over as it goes.
    const go = v.distanceTo(shown.position);
    if (go > 1e-4 && go < 5)
      shown.turn.premultiply(
        TURN.setFromAxisAngle(w.set(v.z - shown.position.z, 0, shown.position.x - v.x).normalize(), Math.min(0.6, go / R / 6)),
      );
    shown.position.copy(v);
    // A sliotar is no bigger than an egg, and this is the part to watch.
    look.least = damp(look.least, this.phase === 'fly' ? Math.max(0.0115, across(13, this.ctx.camera.fov) / 2) : across(this.phase === 'rest' ? 13 : 7, this.ctx.camera.fov) / 2, 4, dt);
    look.update(
      dt,
      shown,
      u.copy(this.ctx.camera.position).sub(origin),
      this.ctx.renderer.domElement.height,
      this.deps.world.heightAt(b.x, b.z) - origin.y,
    );
    if (this.after.on) this.walker?.update(dt);
    else
      this.packie?.update(
      dt,
      this.phase === 'run' || this.phase === 'load' ? 'still' : this.phase === 'fly' ? 'watch' : 'easy',
      this.outcome,
      this.since,
      b,
    );
    if (this.packie && this.phase === 'rest') this.walkUp();
    const wind = Math.atan2(this.wind.x, this.wind.z);
    this.hud.wind(Math.hypot(this.wind.x, this.wind.z), near(this.aim - wind));
    this.pointer();
  }

  /** He turns up beside wherever it stopped, out of shot. */
  private walkUp(): void {
    const { packie, went, heading } = this;
    if (!packie || !went) return;
    const { world } = this.deps;
    packie.at.set(went.x - Math.sin(heading) * 13, 0, went.z - Math.cos(heading) * 13);
    packie.at.y = world.heightAt(packie.at.x, packie.at.z);
  }

  stop(): void {
    if (!this.active) return;
    this.after.end();
    this.walker = null;
    this.finish.show(null);
    this.hud.cue.show('', 'touch');
    this.active = false;
    const { state, life, world, colliders } = this.deps;
    const p = state.player;
    p.play = null;
    p.velocity.set(0, 0, 0);
    // She walks on from where the ball is, or from where she struck it.
    const from = this.phase === 'rest' || this.phase === 'over' ? this.ball.position : this.tee;
    p.position.set(from.x - Math.sin(this.heading) * 1.2, 0, from.z - Math.cos(this.heading) * 1.2);
    p.position.y = world.heightAt(p.position.x, p.position.z);
    colliders.resolve(p.position, 0.4, 1.6, 0.3);
    p.position.y = world.heightAt(p.position.x, p.position.z);
    p.yaw = this.heading;
    this.packie?.back();
    this.packie = null;
    life.command({ do: 'follow' });
    this.look.object.visible = false;
    this.flags.next = 1;
    this.hud.power(null);
    this.hud.flag(null);
    this.hud.show(false);
  }

  dispose(): void {
    this.finish.dispose();
    this.hud.dispose();
    this.look.dispose();
    this.flags.dispose();
  }
}
const TURN = new THREE.Quaternion();
const NOTHING = (): void => {};
