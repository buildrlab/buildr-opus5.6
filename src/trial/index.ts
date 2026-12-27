/** The sheepdog trial: Bosun, five sheep, two gates and a pen. The core hands over the player and the camera while `active`. */
import { Kind, Still } from '../pastime/kind';
import * as THREE from 'three';
import type { Input } from '../core/input';
import { clamp, damp, lerp } from '../core/math';
import { even, Form } from '../game/form';
import { ASKS, upTo, worthOf } from '../game/shells';
import type { Borrowed, Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import { GATES, HOLD, PEN, pen, penGate } from './course';
import { Field, Frame, findField } from './field';
import { Flock, Work, advice, type Dog, type Order } from './flock';
import type { Ending } from '../pastime/finish';
import { Moment, Pat } from '../pastime/after';
import { Rival } from '../alley/rival';
import { Hud, type Ask } from './hud';
import { FULL, Judge, PARTS, best, keepBest, type Part } from './score';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  /** The element the on-screen score goes in. */
  screen: HTMLElement;
  /** Her own words when they are penned, and when the time runs out. */
  say?: (lines: StoryLine[]) => void;
  words?: { penned: StoryLine[]; late: StoryLine[] };
}
const TIPS: Record<Part, string> = {
  outrun: 'Send Bosun round behind the sheep, left or right.',
  lift: 'Now walk him up, and they will come to you.',
  fetch: 'Sheep go away from the dog. Swing him left to turn them right.',
  drive: 'Now turn them, and out through the second gate.',
  pen: 'Last, the pen. Quietly.',
  time: '',
};

/** What cost the most points in each part, and what to do about it. */
const WHY: Record<Part, string> = {
  outrun: 'Leave him run wide. Close to them, he frightens them early.',
  lift: 'Lie him down the moment they start to run.',
  fetch: 'Points go when they stray off the straight line to the first gate.',
  drive: 'Points go when they stray on the way to the second gate. Swing him early.',
  pen: 'At the pen, lie him down often and let them walk in.',
  time: 'Home inside 70 seconds keeps all ten points for time.',
};
/** Seconds without an order before the next one is pointed out to somebody who knows the job. */
const STUCK = 7;
/** Against the last time she penned them. */
const BETTER = ['Better than the last time. Bosun is pretending he never noticed.', 'Tidier than the last one. I hope somebody was looking.'];
const SAME = ['The same five sheep, and they had thought about it since.', 'As good as the last one. We could do this for a living.'];
const WORSE = ['They had more in them that time. The last lot were half asleep.', 'In at the end, by the scenic road.'];
/** Seconds between the end and the card. */
const PAUSE = 2.2;

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const aim = { x: 0, z: 0 };

/** Null when the island has no field fit for it. */
export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const frame = findField(deps.world);
  if (!frame || !deps.life.flock) return null;
  const sport = new Trials(ctx, deps, frame);
  const { x, z } = sport.post;
  return { id: 'trial', label: 'the sheepdog trial', sport, position: sport.post, radius: 5, start: { x, z, yaw: frame.yaw }, hour: 0.36 };
}

class Trials implements Sport {
  readonly object: THREE.Group;
  readonly colliders: Collider[];
  /** Where she stands: the prompt is here too. */
  readonly post: THREE.Vector3;
  active = false;

  private field: Field;
  private hud: Hud;
  private flock: Flock;
  private work = new Work();
  private judge = new Judge();
  private rng: () => number;
  private phase: 'ready' | 'run' | 'shut' | 'over' = 'ready';
  private since = 0;
  private dog: Dog = { x: 0, z: 0, vx: 0, vz: 0 };
  private dogWas = new THREE.Vector3();
  private her = { x: 0, z: 0 };
  private cmd = { do: 'herd' as const, at: new THREE.Vector3(), eye: new THREE.Vector3(), pace: 0 };
  private left: Order = 'come by';
  private right: Order = 'away';
  private blow = 0;
  private warned = 0;
  private camAt = new THREE.Vector3();
  private camTo = new THREE.Vector3();
  private camFov = 45;
  private camNew = true;
  private near = false;
  /** Seconds since the last order. */
  private idle = 0;
  private still = new Still();
  private owed = new Kind('skerrylight:trial');
  private told = false;
  private asking = false;
  private wondered = 0;
  private ending: Ending | null = null;

  constructor(
    private ctx: Ctx,
    private deps: Deps,
    private frame: Frame,
  ) {
    this.rng = ctx.rng('trial');
    this.flock = new Flock(this.rng);
    this.field = new Field(deps.world, frame, ctx.rng('trial-wood'), ctx.quality !== 'low');
    this.object = this.field.object;
    this.colliders = this.field.colliders;
    this.hud = new Hud(deps.screen);
    this.pat = new Pat(ctx, deps.state, deps.world, deps.life);
    this.after = new Moment(deps.state, deps.world, deps.life);
    this.post = this.field.ground(0, 0, new THREE.Vector3());
  }

  prompt(position: THREE.Vector3): string | null {
    return position.distanceTo(this.post) < 4.5 ? 'Run the sheepdog trial' : null;
  }
  use(): void {
    this.enter();
  }
  begin(): void {
    this.enter();
  }

  private enter(): void {
    this.active = true;
    this.hud.show(true);
    this.reset();
  }

  /** Up a step for each good run since her first, and down one for a bad one. */
  private form = new Form('skerrylight:trial:form');
  /** Quiet sheep until she has penned some, and then a little wilder each time. */
  private get nerve(): number {
    const was = best();
    return even.on ? 1 : was < ASKS.trial.at[1] ? 0.35 - 0.09 * this.owed.help : 0.8 + this.form.level;
  }

  private reset(): void {
    this.apart();
    this.tried = false;
    this.flock = new Flock(this.rng, this.nerve);
    this.idle = 0;
    this.still.reset();
    this.told = this.asking = false;
    this.wondered = 0;
    this.fuss = 0;
    this.own = this.wild = false;
    this.ending = null;
    this.work = new Work();
    this.judge = new Judge();
    this.phase = 'ready';
    this.since = 0;
    this.warned = 0;
    this.camNew = true;
    this.her.x = this.her.z = 0;
    const p = this.deps.state.player;
    p.position.copy(this.post);
    p.velocity.set(0, 0, 0);
    p.yaw = this.frame.yaw;
    p.gesture = 'none';
    // Bosun beside her, down and waiting.
    this.field.ground(-1.5, 0.9, v);
    if (this.deps.state.dog.position.distanceTo(v) > 9) this.deps.life.placeDog(v, this.frame.yaw);
    this.field.swing(1);
    this.field.next(0);
    this.hud.card(null);
    this.hud.tip(TIPS.outrun);
    this.see();
    this.cmd.at.copy(v);
    this.cmd.pace = 0;
    this.deps.life.command(this.cmd);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.apart();
    this.hud.show(false);
    const p = this.deps.state.player;
    p.velocity.set(0, 0, 0);
    p.gesture = 'none';
    this.field.next(-1);
    this.whistle('home');
    this.deps.life.command({ do: 'follow' });
  }

  private whistle(command: Order | 'home'): void {
    this.ctx.events.emit('trial:whistle', { command, position: this.deps.state.player.position });
    this.blow = 0.75;
  }

  private order(o: Order): void {
    this.work.give(o, this.judge.part === 'outrun');
    this.whistle(o);
    if (this.phase === 'ready') this.phase = 'run';
  }

  /** Bosun as he really is, in the field's frame. */
  private see(dt = 0): void {
    const p = this.deps.state.dog.position;
    this.frame.local(p, this.dog);
    if (dt > 0) {
      const k = 1 - Math.exp(-10 * dt);
      const vx = this.dog.vx;
      const vz = this.dog.vz;
      this.frame.turn(clamp((p.x - this.dogWas.x) / dt, -14, 14), clamp((p.z - this.dogWas.z) / dt, -14, 14), this.dog);
      this.dog.vx = lerp(vx, this.dog.vx, k);
      this.dog.vz = lerp(vz, this.dog.vz, k);
    } else this.dog.vx = this.dog.vz = 0;
    this.dogWas.copy(p);
  }

  play(dt: number, input: Input): void {
    this.since += dt;
    this.idle += dt;
    const over = this.phase === 'over';
    const press = [input.take('use'), input.take('confirm')].some(Boolean);
    if (over && this.ending && this.tried && !this.pat.on && !this.after.on && this.since > 0.7) this.together();
    if (over && this.ending && ((this.since > PAUSE && this.pat.told && this.after.told) || (press && this.since > 0.4))) {
      this.hud.card(this.ending);
      this.ending = null;
    }
    const choice = over && this.hud.finish.open ? this.hud.choose(input) : null;
    if (choice === 'leave') return this.stop();
    if (choice) this.reset();
    const ask = this.hud.finish.open || choice ? null : this.hud.ask(input);
    input.take('whistle');
    if (ask === 'leave') return this.stop();
    this.wonder(dt, input);
    this.flanks();
    if (this.phase === 'ready' || this.phase === 'run') this.obey(ask);
    this.babble(dt);

    if (this.phase === 'run') this.running(dt);
    if (this.phase === 'shut') this.shutting();
    if (this.pat.on) this.pat.update(dt);
    else if (this.after.on) {
      this.after.update(dt);
      this.neighbour!.update(dt);
    } else this.stand(dt);
    this.hud.state(this.judge.part, this.judge.left, this.judge.total, this.flock.fear);
    this.hud.orders(this.work.order, this.left, this.right, this.arrow(this.left), this.arrow(this.right), this.next());
  }

  /** For somebody standing there with no notion what to press. */
  private wonder(dt: number, input: Input): void {
    const { still, phase, hud } = this;
    if (phase !== 'ready' && phase !== 'run') return still.reset();
    still.update(dt, input);
    if (phase === 'ready' && still.gone) {
      this.phase = 'over';
      this.since = 0;
      this.tried = false;
      this.ending = { title: 'The sheepdog trial', result: 'Whenever you are ready', hint: 'Press left or right, and Bosun goes round behind the sheep.' };
      hud.tip('');
      return;
    }
    if (still.wondering === this.told) return;
    this.told = still.wondering;
    hud.tip(this.told ? 'Press the button that is lit. Bosun does the rest.' : TIPS[this.judge.part]);
  }

  /** The order to point out: every one, until she has penned them well, and then only when she is stuck. */
  private next(): Order | null {
    const { phase, work, judge } = this;
    if (phase === 'ready') return this.right;
    if (phase !== 'run' || work.casting) return null;
    // Two good runs, and she knows it. Lost for what to do twice in the one run, and she does not, and it stays.
    if (this.idle >= STUCK && !this.asking) {
      this.asking = true;
      this.wondered++;
    } else if (this.idle < STUCK) this.asking = false;
    if ((even.on || (best() >= ASKS.trial.at[1] && this.form.level > 0)) && !this.asking && (even.on || this.wondered < 2)) return null;
    return this.wise();
  }
  /** What Bosun would do himself, if it were left to him. */
  private wise(): Order | null {
    const { work, judge } = this;
    const { part } = judge;
    const g = part === 'pen' ? PEN : part === 'drive' ? GATES[1] : GATES[0];
    // A little past the opening, so that they are lined up with it before they get there.
    const near = Math.hypot(this.flock.x - g.x, this.flock.z - g.z);
    const reach = near < 4 ? 2.5 : -Math.min(5, near * 0.35);
    aim.x = g.x + g.nx * reach;
    aim.z = g.z + g.nz * reach;
    return advice(this.dog, this.flock, aim, work.order);
  }

  private obey(ask: Ask | null): void {
    const o: Order | null =
      ask === 'left' ? this.left : ask === 'right' ? this.right : ask === 'up' ? 'walk up' : ask === 'down' ? 'lie down' : null;
    if (!o) return;
    this.fuss += 1;
    if (this.own) return;
    // Straight at them from the post is no way to begin.
    if (this.phase === 'ready' && o === 'walk up') this.hud.say('Round them first', false, 1.4);
    // The big button is for stopping him, but there is only one thing to start with, and it is lit.
    else this.order(this.phase === 'ready' && o === 'lie down' ? this.right : o);
    this.idle = 0;
  }

  /** Orders as fast as a child can hit the buttons are no orders at all. He goes by his own sense until it stops. */
  private fuss = 0;
  private own = false;
  private ownFor = 0;
  private wild = false;
  private babble(dt: number): void {
    this.fuss *= Math.exp(-dt / 1.4);
    if (even.on || this.phase !== 'run') return void (this.own = false);
    const was = this.own;
    this.own = this.fuss > (was ? 1 : 3);
    if (!this.own) return;
    if (!was) {
      this.ownFor = 0;
      if (!this.wild) this.hud.say('One at a time! Bosun is going by himself', false, 2);
      this.wild = true;
    }
    this.idle = 0;
    if ((this.ownFor -= dt) > 0 || this.work.casting) return;
    this.ownFor = 0.6;
    const o = this.wise();
    if (o && o !== this.work.order) this.work.give(o, this.judge.part === 'outrun');
  }

  /** Left and right are as she sees them, so which order each one is depends on where he stands. */
  private flanks(): void {
    const c = Math.cos(Math.atan2(this.dog.x - this.flock.x, this.dog.z - this.flock.z));
    const turning = this.work.order === 'come by' || this.work.order === 'away';
    if (Math.abs(c) < (turning ? 0.35 : 0.1)) return;
    this.left = c < 0 ? 'come by' : 'away';
    this.right = c < 0 ? 'away' : 'come by';
  }
  /** Which way an order would take him, on the screen, from straight up. */
  private arrow(o: Order): number {
    const at = Math.atan2(this.dog.x - this.flock.x, this.dog.z - this.flock.z);
    const s = o === 'come by' ? 1 : -1;
    return Math.atan2(Math.cos(at) * s, Math.sin(at) * s);
  }

  private running(dt: number): void {
    const { judge, flock } = this;
    const news = judge.watch(dt, flock, this.dog, this.behind);
    this.behind = false;
    if (news) {
      if (news !== 'penned') this.ctx.events.emit('sport:mark', { position: this.deps.state.player.position, good: news !== 'missed' });
      const got = (p: Part) => `. ${judge.points[p]} of ${FULL[p]}`;
      if (news === 'behind') this.hud.say(`Behind them${got('outrun')}`);
      if (news === 'gate') this.hud.say(`Through the gate${got(judge.part === 'drive' ? 'fetch' : 'drive')}`);
      if (news === 'missed') this.hud.say(`Past the gate${got(judge.part === 'drive' ? 'fetch' : 'drive')}`, false);
      if (news === 'lifted') this.hud.say('Here they come');
      this.hud.tip(TIPS[judge.part]);
      this.field.next(judge.part === 'drive' ? 1 : judge.part === 'pen' ? 2 : 0);
    }
    this.warned = Math.max(0, this.warned - dt);
    if (flock.fear > 0.62 && this.warned === 0 && judge.part !== 'time') {
      this.warned = 6;
      this.hud.say('Steady! Lie him down', false, 1.5);
    }
    if (news === 'penned') {
      this.phase = 'shut';
      this.since = 0;
      this.field.next(-1);
      this.hud.tip('');
      this.work.give('lie down', false);
    } else if (judge.left <= 0) {
      this.hud.say('Time', false, 2);
      this.ctx.events.emit('gaa:whistle', { position: this.deps.state.player.position });
      this.work.give('lie down', false);
      this.speak('late');
      this.finish();
    }
  }
  private behind = false;

  private shutting(): void {
    this.flock.gate = 1 - clamp((this.since - 0.3) / 1.7);
    this.field.swing(this.flock.gate);
    if (this.since > 2.2) {
      this.hud.say('Penned!', true, 1.6);
      this.whistle('home');
      this.deps.life.command({ do: 'follow' });
      this.speak('penned');
      this.finish();
    }
  }

  private last: number | null = null;
  private lines = 0;
  private speak(k: 'penned' | 'late'): void {
    const { say, words } = this.deps;
    if (!say || !words) return;
    const { total } = this.judge;
    const { last } = this;
    this.last = total;
    // The first time is the story's. After that she has the last one to go by.
    if (k === 'late' || last === null) return say(words[k]);
    const text = total > last + 1 ? BETTER[this.lines++ % BETTER.length]! : total < last - 5 ? WORSE[this.lines++ % WORSE.length]! : SAME[this.lines++ % SAME.length]!;
    say([{ text, hold: 2 + text.length * 0.045 }]);
  }

  /** There was a run, and not only somebody standing there. */
  private tried = false;
  private pat: Pat;
  private after: Moment;
  private neighbour: Rival | null = null;
  /** All five in: it was he that did it, and he hears so. Out of time: Packie has had days like it. */
  private together(): void {
    const { player } = this.deps.state;
    const penned = this.judge.part === 'time';
    const out = this.frame.yaw + Math.PI;
    if (!penned) {
      const who = this.deps.life.people?.borrow?.('packie');
      if (who) {
        this.lent = who;
        this.neighbour = new Rival(who);
        this.after.begin(this.neighbour, 'shoulder', player.position, out + 0.6, 1);
        this.camNew = true;
        return;
      }
    }
    this.pat.begin(player.position, out + (penned ? 0.4 : 0), 1);
    this.camNew = true;
  }
  private lent: Borrowed | null = null;
  private apart(): void {
    this.pat.end();
    this.after.end();
    this.lent?.back();
    this.lent = this.neighbour = null;
  }

  private finish(): void {
    this.tried = true;
    this.phase = 'over';
    this.since = 0;
    const { judge } = this;
    const was = best();
    // What Bosun did by himself is a grand day out, but it is not her best.
    const points = this.wild ? Math.min(judge.total, ASKS.trial.at[1] - 1) : judge.total;
    const record = keepBest(points);
    const total = upTo('trial', points, was >= ASKS.trial.at[1] && !this.wild);
    // Pattern Day adds these up.
    this.ctx.events.emit('sport:result', { id: 'trial', score: total, note: judge.part === 'time' ? 'All five in the pen' : 'Out of time' });
    this.hud.tip('');
    const penned = judge.part === 'time';
    if (was >= ASKS.trial.at[1] && !this.wild) this.form.raced(judge.total >= ASKS.trial.at[1] ? 1 : 2, judge.total >= 40 ? 3 : 2);
    this.owed.went(points >= ASKS.trial.at[1] ? 'well' : penned ? 'so-so' : 'badly');
    // The worst of what she got through, or the part she was at when the clock ran out.
    const lost = (p: Part) => FULL[p] - judge.points[p];
    const worst = penned ? PARTS.reduce((a, b) => (lost(b) > lost(a) ? b : a)) : judge.part;
    const { shells, next } = worthOf('trial', total);
    this.ending = {
      title: penned ? 'All five in the pen' : `Out of time, with ${this.flock.penned || 'none'} in the pen`,
      result: `${points} points`,
      shells,
      best: `${was === 0 ? '' : record ? 'Your best yet. ' : `Your best is ${was}. `}${next ? `Next shell at ${ASKS.trial.at[shells]}${total < points ? ', with livelier sheep' : ''}` : ''}`,
      hint: (!penned && judge.total < 30) || this.wild ? 'Press only the button that is lit, and give him time to do it before the next.' : lost(worst) > 0 || !penned ? WHY[worst] : 'Not a point dropped. Even Bosun is quiet.',
      again: 'Run it again',
    };
  }

  /** At the post until they are ready to pen, then over to the gate, and shut it after them. */
  private stand(dt: number): void {
    const p = this.deps.state.player;
    const penning = this.judge.part === 'pen' || this.phase === 'shut' || (this.phase === 'over' && this.judge.part === 'time');
    let tx = 0;
    let tz = 0;
    if (penning) {
      const g = penGate(this.flock.gate);
      const k = this.flock.gate;
      const ox = g.x2 - g.x1;
      const oz = g.z2 - g.z1;
      const l = Math.hypot(ox, oz) || 1;
      // Behind the gate's free end, on the side away from the sheep.
      tx = k === 1 ? HOLD.x : g.x2 - (oz / l) * 0.6 - (ox / l) * 0.3;
      tz = k === 1 ? HOLD.z : g.z2 + (ox / l) * 0.6 - (oz / l) * 0.3;
    }
    const dx = tx - this.her.x;
    const dz = tz - this.her.z;
    const d = Math.hypot(dx, dz);
    const pace = Math.min(2.4, d * 3);
    const mx = d > 0.02 ? (dx / d) * pace : 0;
    const mz = d > 0.02 ? (dz / d) * pace : 0;
    this.her.x += mx * dt;
    this.her.z += mz * dt;
    this.field.ground(this.her.x, this.her.z, p.position);
    v.set(0, 0, 0);
    this.frame.world(mx, mz, v);
    p.velocity.set(v.x - this.frame.x, 0, v.z - this.frame.z);
    this.frame.world(this.flock.x, this.flock.z, v);
    const face = pace > 0.5 ? Math.atan2(p.velocity.x, p.velocity.z) : Math.atan2(v.x - p.position.x, v.z - p.position.z);
    p.yaw += Math.atan2(Math.sin(face - p.yaw), Math.cos(face - p.yaw)) * (1 - Math.exp(-6 * dt));
    this.blow = Math.max(0, this.blow - dt);
    p.gesture = this.blow > 0 && pace < 0.5 ? 'whistle' : 'none';
  }

  /** At the rail of the pen, on the side its gate does not swing to, looking up the field. */
  onlooker(out: THREE.Vector3): number {
    const by = pen(-PEN.half - 0.75, 1.1);
    this.field.ground(by.x + 4, by.z + 12, v);
    this.field.ground(by.x, by.z, out);
    return Math.atan2(v.x - out.x, v.z - out.z);
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    // From this side of whatever matters now, close enough to read the sheep: them, him, and the opening they are to go through.
    const f = this.flock;
    const { part } = this.judge;
    const small = Math.min(innerWidth, innerHeight) < 500;
    const goal = part === 'lift' || part === 'fetch' ? GATES[0] : part === 'drive' ? GATES[1] : part === 'outrun' ? this.dog : PEN;
    const near = Math.min(f.z, this.dog.z, goal.z);
    const deep = Math.max(f.z, this.dog.z, goal.z) - near;
    const x0 = Math.min(f.x, this.dog.x, goal.x);
    const x1 = Math.max(f.x, this.dog.x, goal.x);
    const tall = clamp(1.5 / this.ctx.camera.aspect, 0.8, 2.6);
    let back = 9.5 + (x1 - x0) * 0.5 * tall + Math.min(deep, 40) * 0.22 + (this.phase === 'ready' && !small ? 4.5 : 0);
    // Never closer than will hold them both from side to side, which an upright phone is short of.
    if (this.phase === 'run') back = Math.max(back, Math.min(72, ((x1 - x0) / 2 + 3) / (Math.tan((this.camFov * Math.PI) / 360) * this.ctx.camera.aspect) - deep * 0.3));
    const mx = (x0 + x1) / 2;
    this.field.ground(mx * (this.ctx.camera.aspect < 1 ? 1 : 0.85), near - back, v);
    v.y += 4.2 + back * 0.17 + Math.min(deep, 40) * 0.05;
    this.field.ground(mx, near + deep * (part === 'lift' || part === 'fetch' ? 0.56 : 0.36) - 2.2, v2);
    v2.y += 0.8;
    // First a look at the sheep, and then back over the field to her.
    if (this.phase === 'ready' && this.since < 2.6) {
      this.field.ground(f.x + 3.2, f.z - 9 - this.since * 0.5, v);
      v.y += 1.9;
      this.field.ground(f.x, f.z, v2);
      v2.y += 0.5;
    }
    // An upright phone has height to spare and no width: from further up, and drawn in until they fill it from side to side.
    const upright = this.ctx.camera.aspect < 1;
    let fit = 0;
    if (upright && (this.phase !== 'ready' || this.since >= 2.6)) {
      v.y += back * 0.16;
      fit = this.fill(v, v2, goal);
    } else if (small && !upright && this.phase === 'run') fit = this.fill(v, v2, goal);
    let wide = 0;
    if (this.pat.on) wide = this.pat.camera(this.ctx.camera.aspect < 1, v, v2);
    else if (this.after.on) wide = this.after.camera(this.ctx.camera.aspect < 1, v, v2);
    const k = this.camNew ? 1 : 1 - Math.exp(-(this.phase === 'ready' ? 2.1 : 1.5) * dt);
    if (wide && this.camNew) this.camFov = wide;
    this.camNew = false;
    this.camAt.lerp(v, k);
    this.camTo.lerp(v2, k);
    this.camFov = damp(this.camFov, wide ? wide : fit ? fit : upright ? 48 : this.phase === 'ready' && this.since > 2.6 && !small ? 44 : 33, 2, dt);
    position.copy(this.camAt);
    target.copy(this.camTo);
    this.tag('sheep', f.x, f.z);
    this.tag('dog', this.dog.x, this.dog.z);
    this.tag('pen', PEN.x, PEN.z);
    return this.camFov;
  }

  /** Turns the view to the middle of the sheep, the dog and as much of the way to the goal as there is room for; returns how wide it need be. */
  private fill(from: THREE.Vector3, to: THREE.Vector3, goal: { x: number; z: number }): number {
    const f = this.flock;
    const { dog } = this;
    const { aspect } = this.ctx.camera;
    const part = (to: number, of: number, most: number) => of + clamp(to - of, -most, most);
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    const mid = Math.atan2(to.x - from.x, to.z - from.z);
    const add = (x: number, z: number, up: number) => {
      this.field.ground(x, z, v3);
      const a = Math.atan2(v3.x - from.x, v3.z - from.z) - mid;
      const across = Math.atan2(Math.sin(a), Math.cos(a));
      const down = Math.atan2(v3.y + up - from.y, Math.hypot(v3.x - from.x, v3.z - from.z));
      x0 = Math.min(x0, across);
      x1 = Math.max(x1, across);
      y0 = Math.min(y0, down);
      y1 = Math.max(y1, down);
    };
    for (const s of [-1, 1]) {
      add(f.x + 2.3 * s, f.z, s > 0 ? 1.4 : 0);
      add(dog.x + 1.5 * s, dog.z, s > 0 ? 1.4 : 0);
      add(part(goal.x, f.x, 6.5) + 1.2 * s, part(goal.z, f.z, 13), s > 0 ? 1.4 : 0);
    }
    const yaw = mid + (x0 + x1) / 2;
    // The score and the buttons lie over the top and the foot of it.
    const wide = Math.max(2 * Math.atan(Math.tan((x1 - x0) / 2) / aspect), (y1 - y0) / (aspect < 1 ? 0.56 : 0.42));
    const fov = clamp((wide * 180) / Math.PI, 13, 48);
    const pitch = (y0 + y1) / 2 + ((fov * Math.PI) / 180) * 0.04;
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    to.set(from.x + Math.sin(yaw) * far, from.y + Math.tan(pitch) * far, from.z + Math.cos(yaw) * far);
    return fov;
  }

  /** Names them while they are only a few pixels tall, which on a phone is most of the way down the field. */
  private tag(k: 'sheep' | 'dog' | 'pen', x: number, z: number): void {
    const cam = this.ctx.camera;
    this.field.ground(x, z, v);
    v.y += 1.7;
    const far = v.distanceTo(cam.position);
    const tall = innerHeight / (2 * Math.tan((cam.fov * Math.PI) / 360) * far);
    v.project(cam);
    const on = (k !== 'pen' || this.judge.part === 'pen') && tall < (k === 'dog' ? 32 : 15) && (Math.abs(v.x) < 0.94 || cam.aspect < 1) && Math.abs(v.y) < 0.94 && v.z < 1 && (this.phase === 'run' || (this.phase === 'ready' && this.since > 4));
    this.hud.tag(k, on, (clamp(v.x, -0.86, 0.86) * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight);
  }

  update(dt: number, st: GameState): void {
    this.hud.update(dt);
    const { life } = this.deps;
    const near = this.active || st.player.position.distanceTo(this.post) < 170;
    if (!near) {
      if (this.near) life.flock!.clear();
      this.near = false;
      return;
    }
    this.near = true;
    this.field.update(st.time, st.wind);
    this.see(dt);
    if (this.active && this.phase !== 'ready') {
      if (this.work.update(dt, this.dog, this.flock)) this.behind = true;
    }
    if (!this.active) this.frame.local(st.player.position, this.her);
    this.flock.update(dt, this.dog, this.active ? this.work.calm : 0.5, this.her);
    this.flock.ewes.forEach((e, i) => {
      this.frame.world(e.x, e.z, v);
      life.flock!.set(i, v.x, v.z, e.yaw + this.frame.yaw, e.speed, e.graze);
    });
    if (this.active && this.phase !== 'ready' && !(this.phase === 'over' && this.judge.part === 'time')) {
      this.field.ground(this.work.to.x, this.work.to.z, this.cmd.at);
      this.cmd.pace = this.work.pace;
    }
    this.field.ground(this.flock.x, this.flock.z, this.cmd.eye);
  }

  dispose(): void {
    this.pat.dispose();
    this.hud.dispose();
    this.field.dispose();
    this.deps.life.flock?.clear();
  }
}
