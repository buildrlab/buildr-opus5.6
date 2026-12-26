/** Down Glengesh Pass on the postman's bicycle, with the letters in the bag on the front. The core hands over the player and the camera while `active`. */
import { Kind, Still } from '../pastime/kind';
import { nearer } from '../pastime/small';
import * as THREE from 'three';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, lerp, smooth } from '../core/math';
import type { Player } from '../core/player';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import { even, Form } from '../game/form';
import { upTo } from '../game/shells';
import { reward } from '../pastime/finish';
import { GLEN, TAR, VERGE } from '../world/mainland/road';
import { Bicycle } from './bicycle';
import { clock, Hud } from './hud';
import { LANE, LETTERS, par, Ride, score, type Mishap } from './ride';
import { Road, type Mark } from './road';
import { Things } from './things';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  screen: HTMLElement;
  player: Player;
  say(lines: StoryLine[]): void;
}

const KEY = 'skerrylight:bike';
const COUNT = 3;
/** Metres from the end where the clock stops, so that there is road left to pull up on. */
const HOME = 15;

const WORDS = {
  first: [
    { text: 'It has two brakes. One of them is a rumour.', hold: 3.4 },
    { text: 'Down to the letterbox at the bridge, with as many letters as I started with.', hold: 4.4 },
  ],
  clean: [
    [{ text: 'Every letter. Colm will want to know what I did wrong.', hold: 4 }],
    [{ text: 'All of them. I looked twice.', hold: 3.2 }],
  ],
  most: [[{ text: 'Nearly all of them. The rest were bills.', hold: 3.6 }], [{ text: 'If anybody asks, it was windy.', hold: 3.2 }]],
  few: [
    [{ text: 'The sheep are very well informed now.', hold: 3.6 }],
    [{ text: 'I have delivered most of the post to Glengesh.', hold: 3.6 }],
  ],
};
const SHOUT: Record<Mishap, string> = { hole: 'Pothole!', sheep: 'Sorry, missus!', tractor: 'Keep left!', ditch: 'Into the ditch!' };
const WHY: Record<Mishap, string> = {
  hole: 'Steer round the painted rings, or take them slowly. Potholes shake the letters out.',
  sheep: 'Ring the bell well before the sheep, and brake until they have made up their minds.',
  tractor: 'Keep to the left when something is coming up.',
  ditch: 'Brake before the bend, not in it. Let go once you are leaning.',
};

type Phase = 'ready' | 'ride' | 'home' | 'over';

/** The ride as something to take up, or null where there is no way over to the glen. */
export function create(ctx: Ctx, deps: Deps): Pastime | null {
  if (!deps.world.travel) return null;
  const road = new Road(GLEN, TAR, VERGE);
  const { x, z, yaw } = road.at(3, LANE - 1.6, { x: 0, y: 0, z: 0, yaw: 0 });
  return {
    id: 'bike',
    label: 'Glengesh Pass',
    abroad: true,
    sport: new BikeRide(ctx, deps, road),
    position: new THREE.Vector3(x, road.at(3, 0, mark).y, z),
    radius: 5,
    start: { x: x - Math.sin(yaw) * 3, z: z - Math.cos(yaw) * 3, yaw },
    hour: 0.4,
  };
}

class BikeRide implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private bicycle: Bicycle;
  private things: Things | null = null;
  private ride: Ride | null = null;
  private form = new Form(`${KEY}:form`);
  private still = new Still();
  private owed = new Kind(KEY);
  private phase: Phase = 'ready';
  private t = 0;
  private counted = 9;
  private rides = 0;
  private par = 1;
  private random: () => number;
  private y = 0;
  private pitch = 0;
  private wobble = 0;
  private yaw = 0;
  private wide = 0;
  private cut = true;
  private near = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private bag = new THREE.Vector3();
  private along = new THREE.Vector3();
  /** Kept on screen until this time. */
  private shoutTo = 0;
  private slowing = false;
  /** Seconds she has braked, steered and rung, to know what she has yet to be shown. */
  private used = { brake: 0, steer: 0, bell: 0 };

  constructor(
    private ctx: Ctx,
    private deps: Deps,
    private road: Road,
  ) {
    this.random = ctx.rng('bike');
    this.hud = new Hud(deps.screen);
    this.bicycle = new Bicycle(ctx.quality !== 'low');
    this.object.add(this.bicycle.object, this.bicycle.under);
    this.park();
  }

  prompt(): string | null {
    const { world, state } = this.deps;
    return world.where === 'mainland' && state.storm < 0.6 ? 'Get on the bicycle' : null;
  }
  use(): void {
    this.begin();
  }

  /** On its stand at the head of the glen. */
  private park(): void {
    this.road.at(3, LANE - 1.6, mark);
    this.stand(mark, mark.yaw);
  }

  readonly prop = { stand: (at: { x: number; z: number }, yaw: number) => this.stand(at, yaw), stow: () => this.stow() };
  /** Leaves it standing at a place, for the story. `yaw` is the way its front wheel points. It stays until she rides it or it is stowed. */
  private stand(at: { x: number; z: number }, yaw: number): void {
    if (this.active) return;
    const { bicycle, deps } = this;
    const { world } = deps;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const front = world.heightAt(at.x + sin * 0.62, at.z + cos * 0.62);
    const back = world.heightAt(at.x - sin * 0.55, at.z - cos * 0.55);
    const pitch = Math.atan2(back - front, 1.17);
    bicycle.object.position.set(at.x, (front + back) / 2, at.z);
    bicycle.object.quaternion.setFromEuler(e.set(pitch, yaw, 0.09, 'YXZ'));
    bicycle.under.position.copy(bicycle.object.position);
    bicycle.under.quaternion.setFromEuler(e.set(pitch, yaw, 0, 'YXZ'));
    bicycle.move(0, 0, 0.35);
    bicycle.letters = LETTERS;
  }
  /** Back to the top of the glen, where the ride starts. */
  private stow(): void {
    if (!this.active) this.park();
  }

  begin(): void {
    const { deps, ctx, bicycle } = this;
    this.things ??= new Things(this.road, (x, z) => deps.world.heightAt(x, z), deps.life, ctx.quality !== 'low');
    this.object.add(this.things.object);
    this.active = true;
    deps.state.player.bike = bicycle.pose;
    this.hud.show(true);
    this.line();
    // In the week the story has its own words for it.
    if (!this.rides && !this.told()) deps.say(WORDS.first);
  }

  private told(): boolean {
    return !!this.deps.screen.closest('#ui')?.classList.contains('week');
  }

  /** Back at the top with a full bag. */
  private line(): void {
    const { road, form, hud, bicycle, deps } = this;
    // The same road for everybody on Pattern Day, and a new one each time otherwise.
    const ride = (this.ride = new Ride(road, form.level, even.on ? this.ctx.rng('bike-pattern') : this.random, this.owed.help));
    this.par = par(road.length - HOME, form.level);
    this.things!.lay(ride);
    deps.life.flock?.clear();
    this.phase = 'ready';
    this.t = 0;
    this.counted = 9;
    this.slowing = false;
    this.cut = true;
    this.y = NaN;
    this.yaw = ride.yaw;
    this.wobble = 0;
    this.shoutTo = 0;
    bicycle.letters = LETTERS;
    bicycle.pose.foot = 1;
    hud.over(false);
    hud.shout('');
    this.draw(0);
    // Beside the road, and first away.
    road.at(8, -road.half - 0.7, mark);
    v.set(mark.x, deps.world.heightAt(mark.x, mark.z), mark.z);
    deps.life.placeDog(v, mark.yaw);
  }

  play(dt: number, input: Input): void {
    const { hud, ride } = this;
    if (!ride) return this.stop();
    this.t += dt;
    const asked = hud.ask(input);
    if (asked === 'leave') return this.stop();
    if (asked === 'again') return this.line();

    this.still.update(dt, input);
    const steer = clamp(input.move.x, -1, 1);
    const wish = {
      steer: Math.sign(steer) * Math.abs(steer) ** 1.3,
      brake: input.useHeld ? 1 : clamp((-input.move.y - 0.45) * 2.2),
      pedal: clamp((input.move.y - 0.35) * 2),
      bell: [input.take('jump'), input.take('whistle')].some(Boolean),
    };
    input.take('use');
    if (this.phase === 'ready') this.count(wish.brake > 0.5);
    else if (this.phase === 'ride') {
      if (wish.brake) this.used.brake += dt;
      if (wish.steer) this.used.steer += dt;
      if (wish.bell) this.used.bell++;
      ride.step(dt, wish);
      if (ride.s >= this.road.length - HOME) {
        hud.nudge.show('', 'keyboard');
        this.home();
      } else this.tell(input, wish.brake > 0.3);
    } else {
      // In to the left and pull up at the letterbox.
      const left = this.road.length - 3.6 - ride.s;
      const v = ride.speed;
      if (left > 0.2 && v > 0.05)
        ride.step(dt, {
          steer: clamp((-1.35 - ride.side) * 0.8, -1, 1),
          brake: clamp((v * v) / (2 * 3.3 * Math.max(0.3, left)) - 0.25 + (left < 1 ? 1 : 0)),
          pedal: 0,
          bell: false,
        });
      else ride.speed = 0;
      if (this.phase === 'home' && this.t > 3) {
        this.phase = 'over';
        hud.over(true);
      }
    }
    this.report();
    hud.ride(
      ride.letters,
      LETTERS,
      Math.min(ride.time, this.phase === 'home' || this.phase === 'over' ? this.took : Infinity),
      this.par,
      clamp(ride.s / this.road.length),
      clamp((ride.time / this.par) * (1 - HOME / this.road.length)),
    );
    this.draw(dt);
  }
  private took = 0;

  private count(braking: boolean): void {
    const { hud, ctx, deps } = this;
    const left = Math.ceil(COUNT - this.t);
    if (left < this.counted) {
      this.counted = left;
      ctx.events.emit('sport:count', { position: deps.state.player.position, left: Math.max(0, left) });
      hud.shout(left > 0 ? String(left) : 'Away!');
    }
    hud.tip(braking ? 'That is the brake' : 'Every letter, down to the green letterbox');
    if (left > 0) return;
    this.phase = 'ride';
    this.t = 0;
    this.shoutTo = 0.9;
  }

  /** What to do next, before it is too late to do it. */
  private tell(input: Input, braking: boolean): void {
    const { hud, ride, used } = this;
    const { device } = input;
    const r = ride!;
    const over = r.hurry();
    if (over > 0.15) this.slowing = true;
    else if (over <= 0 && (!braking || r.speed < 5.5)) this.slowing = false;
    const up = r.down > 0;
    hud.sign(up ? '' : over > 0.15 ? (braking ? 'hold' : 'press') : this.slowing && braking ? 'go' : '', device);

    const ewe = r.ewes.find((w) => !w.moved && w.s - r.s > 3 && w.s - r.s < 42 && Math.abs(w.side) < this.road.half);
    this.ring(!!ewe && !up);
    const hole = r.level < 0.5 && r.holes.some((w) => w.s - r.s > 2.5 && w.s - r.s < 17 && Math.abs(w.side - r.side) < w.r + 0.25);
    const { tractor } = r;
    const coming = !!tractor && !tractor.met && tractor.s - r.s < 75;
    // The bars, drawn: either way will do until she has found them.
    hud.nudge.show(!up && over <= 0.15 && (this.still.wondering || (r.time < 7 && used.steer < 0.4)) ? 'sides' : '', device);
    const key = (k: string, pad: string) => `<kbd>${device === 'gamepad' ? pad : k}</kbd>`;
    const touch = device === 'touch';
    hud.tip(
      up
        ? ''
        : ewe
          ? touch
            ? 'Ring the bell for the sheep'
            : `${key('Space', 'A')} Ring the bell for the sheep`
          : coming && r.side > -0.5
            ? 'Tractor coming. Keep left!'
            : coming
              ? 'Tractor coming. Stay in on the left'
              : hole
                ? 'Pothole. Steer round the paint'
                : r.slide > 0.4
                  ? 'Too fast for this bend'
                  : r.grass
                    ? 'Back on to the road'
                    : this.still.wondering
                      ? touch
                        ? 'Slide your left thumb to steer, and hold the big button to brake'
                        : device === 'gamepad'
                          ? 'Left stick to steer, and hold <kbd>X</kbd> to brake'
                          : 'Steer with <kbd>A</kbd> <kbd>D</kbd> or the arrows, and hold <kbd>E</kbd> to brake'
                      : r.time < 7 && used.steer < 0.4
                        ? touch
                          ? 'Left thumb steers'
                          : device === 'gamepad'
                            ? 'Left stick steers'
                            : `${key('A', '')} ${key('D', '')} to steer`
                        : r.time < 16 && !used.brake
                          ? touch
                            ? 'Brake with the big button, before each bend'
                            : `Hold ${key('E', 'X')} to brake, before each bend`
                          : r.wet
                            ? 'Wet. Go easy on it'
                            : r.time > 24 && r.time < 30 && r.time / this.par > r.s / this.road.length
                              ? touch
                                ? 'Push the stick up to pedal'
                                : `${key('W', 'Up')} to pedal, and catch Colm`
                              : '',
    );
    if (this.shoutTo && this.t > this.shoutTo) {
      this.shoutTo = 0;
      hud.shout('');
    }
  }
  private ringing = false;
  private ring(on: boolean): void {
    if (on === this.ringing) return;
    this.ringing = on;
    this.deps.screen.querySelector('.bike')?.classList.toggle('bell', on);
  }

  /** Whatever has happened to her on the way, seen and heard. */
  private report(): void {
    const { ride, hud, ctx, bicycle, things } = this;
    const { events } = ctx;
    const position = this.deps.state.player.position;
    for (const n of ride!.news) {
      if (n.what === 'bell') events.emit('bike:bell', { position });
      else if (n.what === 'skid') events.emit('bike:skid', { position, force: clamp(ride!.speed / 9) });
      else if (n.what === 'hole' || n.what === 'sheep' || n.what === 'tractor' || n.what === 'ditch') {
        events.emit('bike:knock', { position, force: n.what === 'hole' ? clamp(0.35 + ride!.speed / 14) : 1 });
        this.wobble = n.what === 'hole' ? 0.7 : 1;
        const { lost } = n;
        hud.shout(
          lost ? `${SHOUT[n.what]} ${lost} letter${lost > 1 ? 's' : ''} gone` : n.what === 'hole' ? 'Gently over it' : SHOUT[n.what],
          true,
        );
        this.shoutTo = this.t + 1.9;
        if (lost) {
          this.bag.set(0, 1, 0.66).applyQuaternion(bicycle.object.quaternion).add(bicycle.object.position);
          this.along.set(Math.sin(ride!.yaw), 0, Math.cos(ride!.yaw)).multiplyScalar(ride!.speed);
          things!.scatter(this.bag, this.along, lost);
          bicycle.letters = ride!.letters;
          events.emit('bike:letters', { position, count: lost });
        }
      }
    }
    ride!.news.length = 0;
  }

  /** The clock stops. */
  private home(): void {
    const { ride, hud, ctx, deps, form } = this;
    const { letters, time, count } = ride!;
    this.took = time;
    this.rides++;
    this.phase = 'home';
    this.t = 0;
    const points = upTo('bike', score(letters, time, this.par), !this.owed.help && !ride!.mercy);
    ctx.events.emit('sport:result', { id: 'bike', score: points, note: `${letters} of ${LETTERS} letters, in ${clock(time)}` });
    this.owed.went(points >= 65 ? 'well' : points < 45 ? 'badly' : 'so-so');
    const harder = form.raced(points >= 86 ? 1 : points >= 45 ? 2 : 3, 3);
    let best = 0;
    try {
      best = Number(localStorage.getItem(KEY)) || 0;
      if (points > best) localStorage.setItem(KEY, String(points));
    } catch {
      /* Private windows keep nothing. */
    }
    const lost = LETTERS - letters;
    const worst =
      (['ditch', 'tractor', 'sheep', 'hole'] as const).find((k) => count[k] > (k === 'hole' ? 1 : 0)) ?? (count.hole ? 'hole' : null);
    const { shells, hint } = reward('bike', points);
    const all = !lost ? 'Every letter' : `${letters} of ${LETTERS} letters`;
    hud.sign('', 'keyboard');
    hud.tip('');
    this.ring(false);
    hud.shout(all);
    hud.ending = {
      title: 'At the letterbox',
      result: `${all}, in ${clock(time)}`,
      shells,
      best: `${points} out of 100. ${points > best ? (best ? `Your best yet, by ${points - best}.` : 'That is the one to beat.') : `Your best is ${best}.`}`,
      hint: harder
        ? 'There will be more on the road the next time.'
        : worst
          ? WHY[worst]
          : time > this.par
            ? 'Push up to pedal on the straights, and let the brakes off sooner.'
            : hint,
      again: 'Ride it again',
    };
    const lines = letters === LETTERS ? WORDS.clean : letters >= LETTERS * 0.6 ? WORDS.most : WORDS.few;
    if (!this.told()) deps.say(lines[this.rides % lines.length]);
  }

  /** The bicycle, and her on it, where the ride has got to. */
  private draw(dt: number): void {
    const { ride, bicycle, deps, ctx } = this;
    const r = ride!;
    const { world, state } = deps;
    const { pose, object } = bicycle;
    const [sin, cos] = [Math.sin(r.yaw), Math.cos(r.yaw)];
    const front = world.heightAt(r.x + sin * 0.62, r.z + cos * 0.62);
    const back = world.heightAt(r.x - sin * 0.55, r.z - cos * 0.55);
    const y = (front + back) / 2;
    const pitch = Math.atan2(back - front, 1.17);
    const first = Number.isNaN(this.y);
    // Tyres and springs take the edge off it.
    this.y = first ? y : damp(this.y, y, 28, dt);
    this.pitch = first ? pitch : damp(this.pitch, pitch, 12, dt);
    this.wobble = damp(this.wobble, 0, 2.2, dt);
    const rough = (r.grass ? 0.02 : 0.004 + 0.006 * clamp((r.speed - 6) / 5)) * clamp(r.speed / 5);
    const shake = this.wobble * Math.sin(this.t * 17) * 0.09;
    const still = this.phase === 'ready' || r.down > 0 || r.speed < 0.7;
    pose.foot = damp(pose.foot, still ? 1 : 0, still ? 7 : 5, dt);
    object.position.set(r.x, this.y + rough * (Math.sin(r.s * 5.1) + Math.sin(r.s * 3.3)) * 0.5, r.z);
    object.quaternion.setFromEuler(e.set(this.pitch, r.yaw, r.lean + shake - pose.foot * 0.1, 'YXZ'));
    bicycle.under.position.set(r.x, y, r.z);
    bicycle.under.quaternion.setFromEuler(e.set(pitch, r.yaw, 0, 'YXZ'));
    pose.yaw = r.yaw;
    pose.speed = r.speed;
    pose.lean = r.lean + shake;
    const ahead = this.road.heading(r.s + 5 + r.speed * 0.9);
    pose.look = damp(pose.look, clamp(Math.atan2(Math.sin(ahead - r.yaw), Math.cos(ahead - r.yaw)) * 0.75, -0.9, 0.9), 5, dt);
    pose.effort = r.pedalling;
    pose.brake = damp(pose.brake, this.phase === 'ready' ? 0 : r.braking, 8, dt);
    pose.jolt = Math.max(r.jolt, r.grass ? 0.2 * clamp(r.speed / 6) : 0);
    // Turning the pedals, or standing on them level.
    let round = (r.pedalling * r.speed * dt) / (0.355 * 2.3);
    if (r.pedalling < 0.05) {
      const level = Math.round((bicycle.round - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
      round = (level - bicycle.round) * (1 - Math.exp(-5 * dt));
    }
    bicycle.move(r.speed * dt, round, clamp((1.17 * r.rate * 1.5) / Math.max(1.5, r.speed) + shake * 1.6, -0.6, 0.6));

    const { player } = state;
    player.position.copy(object.position);
    player.yaw = r.yaw;
    player.velocity.set(sin * r.speed, 0, cos * r.speed);
    player.grounded = true;
    player.mode = 'walk';
    this.bosun();
    this.sheep();
    this.things!.update(dt, r, state.wind);
    ctx.events.emit('bike:roll', {
      position: player.position,
      speed: r.speed,
      brake: r.braking,
      grass: r.grass ? 1 : 0,
      pedal: r.pedalling,
      on: true,
      tractor: this.things!.tractorAt,
    });
  }

  /** He goes in front on the grass, and has never once been caught. */
  private bosun(): void {
    const { road, dog } = this;
    const { s, speed } = this.ride!;
    const on = this.phase === 'ready' ? 5 : 6 + speed * 0.75;
    road.at(Math.min(s + on, road.length - 1), -road.half - 0.55, mark);
    dog.at.set(mark.x, this.deps.world.heightAt(mark.x, mark.z), mark.z);
    road.at(s + on + 12, -road.half, mark);
    dog.eye.set(mark.x, mark.y, mark.z);
    dog.pace = this.phase === 'ready' ? 0 : Math.max(2.5, speed * 1.25);
    this.deps.life.command(dog);
  }
  private dog = { do: 'herd' as const, at: new THREE.Vector3(), eye: new THREE.Vector3(), pace: 0 };

  /** There are five of them, and they are always the next five. */
  private sheep(): void {
    const { life } = this.deps;
    const { ewes, s } = this.ride!;
    if (!life.flock) return;
    let from = ewes.findIndex((w) => w.s > s - 9);
    if (from < 0) from = ewes.length;
    from = Math.max(0, Math.min(from, ewes.length - 5));
    for (let i = from; i < Math.min(ewes.length, from + 5); i++) {
      const w = ewes[i];
      this.road.at(w.s, w.side, mark);
      life.flock.set(i % 5, mark.x, mark.z, w.yaw, w.speed, w.moved ? 0 : 0.75);
    }
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { ride, eye, look, near, road, deps } = this;
    const r = ride!;
    const p = this.bicycle.object.position;
    const quick = clamp((r.speed - 3) / 7.5);
    this.wide = damp(this.wide, quick, 2.2, dt);
    this.yaw = this.cut ? r.yaw : dampAngle(this.yaw, r.yaw, 4.2, dt);
    let { yaw } = this;
    let back = lerp(3.5, 4.0, this.wide);
    let up = lerp(2.2, 2.5, this.wide);
    // Off to the right of her, so that the road ahead of her wheel can be seen.
    const slim = clamp((1.2 - innerWidth / innerHeight) / 0.7);
    const over = 0.55 - 0.4 * slim;
    back += 1.3 * slim;
    // An upright phone has room for the road over her head: from higher up it is seen going round the bend.
    up += 1.25 * slim;
    const start = this.phase === 'ready' ? 1 - smooth(clamp(this.t / (COUNT - 0.3))) : 0;
    if (start) {
      yaw += start * 2.4;
      back += start * 0.8;
      up -= start * 0.75;
    } else if (this.phase === 'home' || this.phase === 'over') {
      const k = smooth(clamp((this.t - 0.4) / 3));
      yaw += k * (this.phase === 'over' ? 2.5 : 2.5);
      up -= 0.6 * k;
      back -= 0.3 * k;
    }
    // Look into the bend she is coming to.
    const on = this.phase === 'ride' ? 1 : this.phase === 'ready' ? 1 - start : 0;
    road.at(r.s + 7 + r.speed * 0.8, r.side * 0.6, mark);
    look.set(p.x - Math.cos(yaw) * over * on, p.y + 1.1, p.z + Math.sin(yaw) * over * on);
    v.set(mark.x, mark.y + 0.9, mark.z)
      .sub(look)
      .clampLength(0, 14);
    look.addScaledVector(v, lerp(0.34, 0.6, slim) * on * on * on);
    eye.set(p.x - Math.sin(yaw) * back - Math.cos(yaw) * over * on, 0, p.z - Math.cos(yaw) * back + Math.sin(yaw) * over * on);
    eye.y = Math.max(p.y + up, deps.world.heightAt(eye.x, eye.z) + 0.9);
    near.lerp(eye, this.cut ? 1 : 1 - Math.exp(-13 * dt));
    this.cut = false;
    position.copy(near);
    // The road comes up through it once it is running.
    const buzz = 0.006 * clamp((r.speed - 7) / 4);
    position.y += this.bicycle.pose.jolt * 0.03 * Math.sin(this.t * 41) + buzz * Math.sin(this.t * 53) * Math.sin(this.t * 17);
    target.copy(look);
    return nearer(lerp(52, 76, this.wide), 0.16);
  }

  update(): void {
    const { world, player } = this.deps;
    // Only over there. The island has a road of its own, and no hills worth the name.
    this.object.visible = this.active || world.where === 'mainland';
    void player;
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    const { player, state, life, world } = this.deps;
    const r = this.ride!;
    state.player.bike = null;
    this.road.at(clamp(r.s, 2, this.road.length - 2), LANE - 1.4, mark);
    v.set(mark.x, world.heightAt(mark.x, mark.z), mark.z);
    player.place(v, mark.yaw);
    life.flock?.clear();
    life.command({ do: 'follow' });
    this.ring(false);
    this.hud.sign('', 'keyboard');
    this.hud.show(false);
    this.things!.object.removeFromParent();
    this.ctx.events.emit('bike:roll', { position: v, speed: 0, brake: 0, grass: 0, pedal: 0, on: false });
    // It is wanted again at the top.
    this.park();
  }

  dispose(): void {
    this.things?.dispose();
    this.bicycle.dispose();
    this.hud.dispose();
  }
}
const mark: Mark = { x: 0, y: 0, z: 0, yaw: 0 };
const v = new THREE.Vector3();
const e = new THREE.Euler();
