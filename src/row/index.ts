/** The currach race: out round the buoy and home against two other boats. She pulls when the ring closes. The core hands over the player and the camera while `active`. */
import * as THREE from 'three';
import { upTo, worth } from '../game/shells';
import type { ColliderIndex } from '../core/colliders';
import { even, Form } from '../game/form';
import type { Input } from '../core/input';
import { angleTo, clamp, damp, dampAngle, lerp, smooth } from '../core/math';
import type { Player } from '../core/player';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import { Currach } from '../game/currach';
import { pick, Throng, type Seat } from '../gaa/throng';
import { insideCollider } from '../life/nav';
import { hands } from '../pastime/hands';
import { Kind, Still } from '../pastime/kind';
import { nearer } from '../pastime/small';
import { wayTo } from '../pastime/nudge';
import { Chase, gapText } from '../race/chase';
import { findCourse, type Course, type Mark } from './course';
import { clock, Hud } from './hud';
import { Buoys } from './look';
import { Round } from './round';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  screen: HTMLElement;
  player: Player;
  /** Her own boat, tied up at the pier. */
  boat: Currach;
  pier: { position: THREE.Vector3; yaw: number };
  say(lines: StoryLine[]): void;
}

const KEY = 'skerrylight:row:';
/** The other two boats, the same colours as their marks on the way round (see BOATS in hud.ts). */
const PAINT = [0x1f7a45, 0xa82a25];
/** Lanes, outwards from the middle. The last is hers. */
const LANES = [-3.6, 4.6, 0.5];
/** Seconds a whole stroke takes at full effort: see Currach.row. */
const STROKE = 1.45;
/** Seconds either side of the catch: dead on, near enough, and a crab. */
const CLEAN = 0.085;
const FAIR = 0.21;
const CRAB = 0.36;
const COUNT = 3.6;

interface Rival { boat: Currach; s: number; class: number; time: number; beat: number }
type Phase = 'line' | 'race' | 'home' | 'over';

export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const course = findCourse(deps.world, deps.world.colliders, deps.boat.mooring.position);
  if (!course) return null;
  const { step } = deps.boat;
  // A few steps back from the boat itself, whose own prompt is for rowing where she likes.
  const back = { x: step.position.x + Math.sin(deps.pier.yaw) * -9, z: step.position.z + Math.cos(deps.pier.yaw) * -9 };
  return {
    id: 'row', label: 'the currach race', sport: new Rowing(ctx, deps, course),
    position: new THREE.Vector3(back.x, deps.world.heightAt(back.x, back.z), back.z), radius: 3.6,
    start: { ...back, yaw: deps.pier.yaw }, hour: 0.4,
  };
}

class Rowing implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private buoys: Buoys;
  private wisp: Chase;
  private round: Round;
  private rivals: Rival[] = [];
  private phase: Phase = 'line';
  private t = 0;
  /** The last number called at the line. */
  private counted = 4;
  private time = 0;
  private s = 0;
  private finished = 0;
  private lost = 0;
  /** How well she has been pulling lately, and how many clean ones in a row. */
  private vigour = 1;
  private streak = 0;
  /** For a word of advice at the end. */
  private crabs = 0;
  private early = 0;
  private late = 0;
  private idle = 0;
  /** She has pressed since the last ring, in time or not. */
  private tried = false;
  private most = 0;
  /** Strokes begun, and the one last pressed for. */
  private stroke = 0;
  private answered = -1;
  private wasPhase = 0;
  private held = false;
  private yaw = 0;
  private wide = 0;
  /** How much further off the camera is on an upright phone. */
  private stand = 1.25;
  private near = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fresh = true;
  private along = [0, 0, 0];
  private mark: Mark = { x: 0, z: 0, yaw: 0 };
  private form = new Form(`${KEY}form`);
  private owed = new Kind(`${KEY}form`);
  private still = new Still();
  private random;

  constructor(private ctx: Ctx, private deps: Deps, private course: Course) {
    this.random = ctx.rng('row');
    this.hud = new Hud(deps.screen);
    this.buoys = new Buoys(ctx, deps.world, deps.state, course);
    this.wisp = new Chase(ctx, `${KEY}run:${ctx.seed}`);
    this.object.add(this.buoys.object, this.wisp.object);
    const { state, world, life, boat, say } = deps;
    this.round = new Round({ ctx, state, world, life, course, rivals: this.rivals, her: boat, say, shore: this.heart.copy(deps.pier.position) });
  }

  prompt(): string | null {
    const { state, boat } = this.deps;
    return state.lit >= 1 && state.storm < 0.45 && Math.abs(state.tide) < 0.5 && !boat.manned ? 'Race the currachs' : null;
  }
  use(): void {
    this.begin();
  }

  begin(): void {
    const { deps } = this;
    const { boat, player, state, pier } = deps;
    if (!this.rivals.length) {
      for (let i = 0; i < 2; i++) {
        const other = new Currach(this.ctx, deps.world, deps.colliders, state, pier, true, PAINT[i]);
        other.manned = true;
        this.object.add(other.object);
        this.rivals.push({ boat: other, s: 0, class: 1, time: 0, beat: 0 });
      }
    }
    this.rivals.forEach((r) => (r.boat.object.visible = true));
    this.gather();
    boat.manned = true;
    player.boat = boat;
    state.player.boat = boat.afloat;
    this.active = true;
    this.hud.show(true);
    this.lineUp();
    deps.say([
      state.week
        ? { text: 'Out round the buoy and home. Their boats came out of a shop. Yours is hardly dry.', hold: 4 }
        : { text: 'Out round the buoy and home. Sorcha built all three boats, so nobody can blame the boat.', hold: 4 },
    ]);
  }

  private throng: Throng | null = null;
  private heart = new THREE.Vector3();
  private wasHome = false;
  /** Anybody who isn't in a boat comes down to the water's edge, as near the line as they can keep their feet dry. */
  private gather(): void {
    if (!this.throng) {
      const { ctx, course, deps: { world } } = this;
      const line = course.at(course.length, 0, { x: 0, z: 0, yaw: 0 });
      const seats: (Seat & { worth: number })[] = [];
      for (let i = 0; i < 4200; i++) {
        const a = Math.PI * 2 * pick(i, 31);
        const d = 120 * Math.sqrt(pick(i, 32));
        const x = line.x + Math.sin(a) * d;
        const z = line.z + Math.cos(a) * d;
        const y = world.heightAt(x, z);
        if (y < 0.75 || y > 4.5) continue;
        if (world.colliders.some((c) => insideCollider(c, x, z, 0.5))) continue;
        seats.push({ at: new THREE.Vector3(x, y, z), yaw: Math.atan2(line.x - x, line.z - z) + (pick(i, 33) - 0.5) * 0.6, worth: d + y * 9 + 14 * pick(i, 34) });
      }
      seats.sort((p, q) => p.worth - q.worth);
      const some: Seat[] = [];
      const most = { low: 45, medium: 100, high: 180 }[ctx.quality];
      for (const s of seats) {
        if (some.length >= most) break;
        if (!some.some(({ at }) => Math.hypot(at.x - s.at.x, at.z - s.at.z) < 0.6)) some.push(s);
      }
      if (!some.length) return;
      some.reduce((v, { at }) => v.add(at), this.heart.set(0, 0, 0)).divideScalar(some.length);
      this.throng = new Throng(ctx, some);
      this.object.add(this.throng.object);
    }
    // In the week it is only who came out from the mainland with the two.
    this.throng.fill(this.deps.state.week ? 0.4 : 1);
    this.throng.object.visible = true;
  }

  private cheer(dt: number): void {
    if (!this.throng?.object.visible) return;
    const { position } = this.deps.state.player;
    if (!this.active && Math.hypot(position.x - this.heart.x, position.z - this.heart.z) > 170) this.throng.object.visible = false;
    const home = this.active && this.finished > 0;
    if (home && !this.wasHome) this.ctx.events.emit('crowd:roar', { position: this.heart.clone(), size: this.finished === 1 ? 0.7 : 0.35, mood: 'joy' });
    this.wasHome = home;
    // Up for the start, and for the last of the way in.
    const near = this.phase === 'race' && this.course.length - this.s < 95;
    this.throng.update(dt, home && this.t < 6 ? [1, 0.7, 0.5][this.finished - 1] : near ? 0.6 : 0, 0);
  }

  /** Everybody back to the line, bows level. */
  private lineUp(): void {
    const { boat, state, life } = this.deps;
    this.round.begin();
    this.phase = 'line';
    this.counted = 4;
    this.t = this.time = this.s = this.finished = this.lost = this.streak = this.most = this.stroke = this.crabs = this.early = this.late = this.idle = 0;
    this.vigour = 1;
    this.still.reset();
    this.answered = -1;
    this.fresh = true;
    const first = this.random() < 0.5 ? 0 : 1;
    this.rivals.forEach((r, i) => {
      this.moorAt(r.boat, LANES[i]);
      Object.assign(r, { s: 0, time: 0, beat: 0, class: (i === first ? 1.075 : 0.98) + this.random() * 0.03 + this.form.level * 0.05 - this.owed.help * 0.035 });
      // In the week it is two from the mainland, and otherwise Sorcha and Colm.
      life.crews?.set(state.week ? (i ? 'rower2' : 'rower1') : (i as 0 | 1), r.boat.afloat);
    });
    this.moorAt(boat, LANES[2]);
    this.yaw = boat.afloat.yaw;
    state.player.position.copy(boat.afloat.position);
    state.player.yaw = boat.afloat.yaw;
    life.command({ do: 'follow' });
    this.hud.over(false);
    this.hud.tip('');
    this.hud.wisp(null);
    this.wisp.begin();
  }

  chase(run: string | null): void {
    this.wisp.dared = run;
  }

  private moorAt(boat: Currach, side: number): void {
    const { x, z, yaw } = this.course.at(-2, side, this.mark);
    const { afloat } = boat;
    afloat.position.set(x, this.deps.state.tide, z);
    afloat.yaw = yaw;
    afloat.speed = 0;
    afloat.effort = 0;
    afloat.phase = 0.6;
    boat.vigour = 1;
  }

  play(dt: number, input: Input): void {
    const { deps, course, hud } = this;
    const { boat, player, state } = deps;
    const { afloat } = boat;
    this.t += dt;
    const asked = hud.ask(input);
    if (asked === 'leave') return this.stop();
    if (asked === 'again') this.lineUp();

    const still = this.phase === 'line';
    const racing = this.phase === 'race';
    if (racing) this.still.update(dt, input);
    const down = input.useHeld || input.jumpHeld;
    const pressed = (down && !this.held) || hud.pressed || input.take('confirm');
    this.held = down;
    hud.pressed = false;
    input.take('use');
    input.take('jump');

    // She keeps to the course by herself, and leans on one oar when she is asked to.
    const ahead = course.at(this.s + 13, LANES[2], this.mark);
    // A long way behind them all, the tide is with her, and the bow is not so easily led astray.
    const tow = racing && !even.on ? clamp((Math.max(...this.rivals.map((r) => r.s)) - this.s - 40) / 40) : 0;
    const want = Math.atan2(ahead.x - afloat.position.x, ahead.z - afloat.position.z) - input.move.x * 0.75 * (1 - 0.7 * tow);
    const go = !still && (racing || this.t < 2.2);
    input.move.x = 0;
    input.move.y = go ? 1 : 0;
    input.run = racing;
    boat.vigour = Math.max(this.vigour, 1.3 * tow);
    if (still) afloat.phase = 0.6 + 0.399 * smooth(clamp((this.t - COUNT + 0.7) / 0.7));
    player.enabled = true;
    player.update(dt, input, want);
    this.yaw = dampAngle(this.yaw, afloat.yaw, 2.6, dt);

    if (still) {
      const count = Math.ceil(COUNT - this.t);
      hud.shout(this.t < 0.6 ? '' : count > 0 ? String(Math.min(3, count)) : 'Pull!');
      if (count < this.counted) {
        this.counted = count;
        this.ctx.events.emit('sport:count', { position: afloat.position, left: Math.max(0, count) });
      }
      if (this.t >= COUNT) {
        this.phase = 'race';
        this.t = 0;
        this.wasPhase = afloat.phase;
      }
    }
    if (racing) {
      this.time += dt;
      if (this.t > 1) hud.shout('');
      this.pull(pressed);
      const near = course.nearest(afloat.position.x, afloat.position.z, this.s - 4, this.s + 12);
      this.s = Math.max(this.s, near.s);
      this.lost = near.off > 16 ? this.lost + dt : 0;
      const key = input.device === 'touch' ? 'Tap the ring' : input.device === 'gamepad' ? 'Press <kbd>A</kbd>' : 'Press <kbd>Space</kbd>';
      hud.tip(
        this.lost > 1.5 ? 'Back towards the buoy'
        : this.time < 7 || this.still.wondering ? `${key} as ${input.device === 'touch' ? 'it' : 'the ring'} closes`
        : this.time < 11 && this.wisp.on ? `The blue flame is ${this.wisp.dared ? 'your friend, rowing it' : 'you, on your best day'}`
        : this.streak > 5 && this.streak % 8 < 3 ? `${this.streak} clean strokes`
        : this.time > 11 && this.time < 16 ? 'In time is faster than hard'
        : '',
      );
      hud.nudge.show(this.lost > 1.5 ? wayTo(angleTo(afloat.yaw, Math.atan2(ahead.x - afloat.position.x, ahead.z - afloat.position.z))) : '', input.device);
      this.wisp.track(this.time, this.s);
      this.round.update(dt, this.s, !this.rivals.some((r) => r.s > this.s));
      if (this.s >= course.length - 1) this.home();
    }
    if (this.phase === 'home' && this.t > 3.6) {
      this.phase = 'over';
      hud.over(true);
    }
    const wait = this.wasPhase * STROKE;
    // It closes that bit sooner for a hand that comes down late.
    hud.ring(dt, clamp((STROKE - wait - hands.lead) / STROKE), this.phase === 'race');

    this.runRivals(dt, still);
    const place = this.finished ? this.finished - 1 : this.rivals.filter((r) => r.time || r.s > this.s).length;
    this.rivals.forEach((r, i) => (this.along[i] = r.s / course.length));
    this.along[2] = this.s / course.length;
    hud.race(place, this.time, this.along);
    this.follow();
    state.player.velocity.set(Math.sin(afloat.yaw) * afloat.speed, 0, Math.cos(afloat.yaw) * afloat.speed);
  }

  /** Judges a press against the nearest catch, and counts the strokes she let go by. */
  private pull(pressed: boolean): void {
    const { hud, ctx } = this;
    const { afloat } = this.deps.boat;
    const { phase, position } = afloat;
    if (phase < this.wasPhase - 0.5) this.stroke++;
    // One that nobody answered is a soft one.
    if (phase > 0.25 && this.wasPhase <= 0.25 && this.answered < this.stroke) {
      this.answered = this.stroke;
      this.streak = 0;
      if (!this.tried) this.idle++;
      this.tried = false;
      this.vigour = Math.max(0.74, this.vigour - 0.09);
    }
    this.wasPhase = phase;
    if (!pressed) return;
    this.tried = true;
    const early = phase > 0.5;
    const which = early ? this.stroke + 1 : this.stroke;
    const off = early ? (phase - 1) * STROKE : phase * STROKE;
    if (which <= this.answered) return;
    // Long before the time is no attempt at it at all.
    if (off < -0.62) return;
    this.answered = which;
    hands.pressed(off);
    // Wider for a while, for hands that are still learning it.
    const easy = 1 + 0.25 * this.owed.help;
    if (Math.abs(off) > CRAB * easy) {
      this.streak = 0;
      this.vigour = 0.62;
      afloat.speed *= 0.72;
      this.crabs++;
      this[off < 0 ? 'early' : 'late']++;
      hud.stroke(off < 0 ? 'Too soon!' : 'Too late!', 'crab');
      ctx.events.emit('row:crab', { position });
      return;
    }
    const quality = 1 - clamp((Math.abs(off) / easy - CLEAN) / (CRAB - CLEAN));
    const clean = quality === 1;
    if (!clean) this[off < 0 ? 'early' : 'late']++;
    this.streak = clean ? this.streak + 1 : 0;
    this.most = Math.max(this.most, this.streak);
    this.vigour = lerp(this.vigour, 0.86 + 0.24 * quality + Math.min(0.07, this.streak * 0.01), 0.75);
    hud.stroke(clean ? 'Clean' : Math.abs(off) < FAIR ? (off < 0 ? 'A bit soon' : 'A bit late') : off < 0 ? 'Soon' : 'Late', clean ? 'clean' : 'fair');
    ctx.events.emit('row:catch', { position, quality });
  }

  private home(): void {
    const { hud, time } = this;
    hud.nudge.show('', 'keyboard');
    const { state, say } = this.deps;
    this.finished = this.rivals.filter((r) => r.time > 0).length + 1;
    const score = upTo('row', [100, 70, 45][this.finished - 1], this.form.level > 0.3 && !this.owed.help);
    this.phase = 'home';
    this.t = 0;
    const won = this.finished === 1;
    const harder = this.owed.help ? false : this.form.raced(this.finished, 3);
    this.owed.went(won ? 'well' : this.finished === 3 ? 'badly' : 'so-so');
    this.ctx.events.emit('row:finish', { position: state.player.position, won });
    let best = Infinity;
    try {
      best = Number(localStorage.getItem(KEY + this.ctx.seed)) || Infinity;
      if (time < best) localStorage.setItem(KEY + this.ctx.seed, time.toFixed(2));
    } catch { /* Private windows keep nothing. */ }
    const run = this.wisp.end(time < best);
    this.ctx.events.emit('sport:result', { id: 'row', score: score, note: `${['First', 'Second', 'Third'][this.finished - 1]}, in ${clock(time)}`, run });
    hud.shout(['First home!', 'Second', 'Third, but home'][this.finished - 1]);
    const { crabs, late, early, idle } = this;
    hud.ending = {
      title: ['First home', 'Second', 'Third, but home'][this.finished - 1], result: clock(time),
      shells: worth('row', score),
      best: time < best ? (best < Infinity ? (best - time < 0.05 ? 'As quick as your best, to the blink' : `Your best yet, by ${(best - time).toFixed(1)} seconds`) : undefined) : `Your best is ${clock(best)}`,
      hint: won && harder ? (score < 100 ? 'They will pull harder next time. Beat them then for the third shell.' : 'They will pull harder next time.')
        : idle > 5 ? `${idle} strokes went by with nobody pulling. Press once for every ring.`
        : early > late + 3 ? 'You were mostly pulling too soon. Wait until the ring meets the circle.'
        : late > early + 3 ? 'You were mostly pulling late. Press as the ring meets the circle, not after.'
        : crabs > 2 ? `You caught ${crabs} crabs. Watch the ring, not the others: in time is faster than hard.`
        : `Your longest run was ${this.most} clean strokes together. The longer it is, the faster she goes.`,
      again: 'Row again',
    };
    hud.tip(`${clock(time)}, with ${this.most} clean strokes together. ${time < best ? (best - time < 0.05 ? 'As near your best as makes no difference.' : best < Infinity ? `Your best yet, by ${(best - time).toFixed(1)} seconds.` : 'That is the time to beat.') : `Your best is ${clock(best)}.`}${harder ? ' They will pull harder next time.' : ''}`);
    say([won
      ? { text: `${state.week ? 'The big one is looking at his' : 'Sorcha is looking at her own'} oars as if they said something.`, hold: 4 }
      : { text: 'Your hands are in ribbons. You would do it again this minute.', hold: 4 }]);
  }

  /** The wisp goes round as she did, low over the water and a little to the outside. */
  private follow(): void {
    const { wisp, course, mark, hud } = this;
    if (!wisp.on || this.phase === 'line') return;
    const s = this.phase === 'race' ? wisp.at(this.time) : wisp.at(this.time + this.t);
    if (s > course.length + 12) return wisp.hide();
    const { position } = this.deps.boat.afloat;
    course.at(s, LANES[2] - 0.4, mark);
    wisp.show(mark.x, this.deps.state.tide + 0.75 + 0.12 * Math.sin(this.time * 1.9), mark.z, Math.hypot(mark.x - position.x, mark.z - position.z));
    if (this.phase === 'race') hud.wisp(s / course.length, this.time > 4 ? gapText(wisp.gap(this.time, this.s), !!wisp.dared) : '');
  }

  private runRivals(dt: number, still: boolean): void {
    const { course, mark } = this;
    this.rivals.forEach((r, i) => {
      const a = r.boat.afloat;
      if (!still) {
        const near = course.nearest(a.position.x, a.position.z, r.s - 4, r.s + 12);
        r.s = Math.max(r.s, near.s);
        if (!r.time && r.s >= course.length - 1) r.time = this.time || 0.01;
      }
      // Nobody is ever out of the race, and nobody waits.
      const gap = this.finished ? 0 : clamp((r.s - this.s) / 26, -1, 1);
      r.beat += dt;
      r.boat.vigour = r.class * (1 - 0.055 * gap) + Math.sin(r.beat * 0.4 + i * 3) * 0.02;
      // One crew pulls long and slow, the other short and quick, and neither is a machine.
      r.boat.tempo = (i ? 1.09 : 0.92) + 0.025 * Math.sin(r.beat * 0.7 + i * 2);
      if (still) a.phase = 0.6 + 0.399 * smooth(clamp((this.t - COUNT + 0.7) / 0.7));
      course.at(r.s + 13, LANES[i] + (still ? 0 : this.apart(i) + (i ? this.round.swing(r.s) : 0)), mark);
      const want = Math.atan2(mark.x - a.position.x, mark.z - a.position.z);
      const on = !still && r.s < course.length + 4;
      r.boat.row(dt, 0, on ? 1 : 0, true, want);
      r.boat.update(dt);
    });
  }

  /** Oars need room: how far to stand off from the other two. */
  private apart(i: number): number {
    const mine = this.rivals[i].boat.afloat.position;
    const { yaw } = this.rivals[i].boat.afloat;
    let push = 0;
    for (let j = 0; j < 3; j++) {
      if (j === i) continue;
      const other = j < 2 ? this.rivals[j].boat.afloat.position : this.deps.boat.afloat.position;
      const dx = other.x - mine.x;
      const dz = other.z - mine.z;
      const far = Math.hypot(dx, dz);
      if (far > 9) continue;
      const right = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
      push += Math.sign(right || i - j) * (9 - far) * 0.6;
    }
    return push;
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { state, world, boat } = this.deps;
    const { afloat } = boat;
    const p = afloat.position;
    const quick = clamp((afloat.speed - 3) / 4);
    this.wide = damp(this.wide, quick, 1.6, dt);
    let yaw = this.yaw;
    let back = lerp(8.4, 7.4, this.wide);
    let up = lerp(3.3, 2.7, this.wide);
    if (this.phase === 'line') {
      const k = smooth(clamp(this.t / (COUNT - 0.4)));
      yaw += (1 - k) * 2.2;
      back += (1 - k) * 3;
      up -= (1 - k) * 1.2;
    } else if (this.phase !== 'race') {
      // Round to where the people on the shore are behind her.
      const shore = Math.atan2(this.heart.x - p.x, this.heart.z - p.z) + 0.2 - yaw;
      const turn = this.throng ? Math.atan2(Math.sin(shore), Math.cos(shore)) : 2.5;
      yaw += smooth(clamp(this.t / 3)) * turn + (this.phase === 'over' ? 0.35 * Math.sin(this.t * 0.09) : 0);
      up -= 0.9;
    }
    // Upright on a phone, stand back so that the boats beside her still show.
    if (this.ctx.camera.aspect < 1) {
      const more = this.phase === 'race' ? 1.7 : 1.25;
      this.stand = this.fresh ? more : damp(this.stand, more, 1.2, dt);
      back *= this.stand;
      up *= 1 + (this.stand - 1.25) * 1.5;
    }
    this.look.set(p.x + Math.sin(this.yaw) * 2.4, state.tide + 0.95, p.z + Math.cos(this.yaw) * 2.4);
    position.set(p.x - Math.sin(yaw) * back, 0, p.z - Math.cos(yaw) * back);
    position.y = Math.max(state.tide + up, world.heightAt(position.x, position.z) + 1);
    this.near.lerp(position, this.fresh ? 1 : 1 - Math.exp(-7 * dt));
    this.fresh = false;
    position.copy(this.near);
    target.copy(this.look);
    return nearer(lerp(54, 63, this.wide), 0.16);
  }

  update(dt: number): void {
    this.cheer(dt);
    this.buoys.update(this.ctx.camera.position);
    // Nobody is racing while there is a murder to be answered for.
    // They are taken in before a gale, out of the way of the boat that has to go out in it.
    if (this.deps.state.grave || this.deps.state.storm > 0.4) this.buoys.object.visible = false;
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    const { boat, player, state, life } = this.deps;
    boat.vigour = 1;
    boat.moor();
    boat.manned = false;
    player.boat = null;
    state.player.boat = null;
    player.place(boat.step.position, boat.step.yaw + Math.PI);
    life.crews?.clear();
    life.command({ do: 'follow' });
    this.rivals.forEach((r) => (r.boat.object.visible = false));
    this.hud.show(false);
    this.wisp.hide();
  }

  dispose(): void {
    this.throng?.dispose();
    this.hud.dispose();
    this.wisp.dispose();
  }
}
