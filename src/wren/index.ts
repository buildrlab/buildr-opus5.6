/**
 * Lá an Dreoilín, St Stephen's Day. The islanders are out in straw masks and she carries the bush in front of them, to three doors and then
 * to the pub: one where she follows the tune with it, one where they are statues whenever it stops, and one where she has to say who is who.
 * She walks between the doors as she always does, so this is only `active` at each of them.
 */
import * as THREE from 'three';
import { guestDesk, type GuestDesk, type Sitting } from '../audio/guest';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, lerp } from '../core/math';
import type { Rng } from '../core/rng';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import type { Play } from '../gaa/play';
import { BOYS, HOUSES, PACE, type Wrens } from '../life/wren';
import { smooth } from '../life/rig';
import type { PersonId } from '../story/people';
import { Hud } from './hud';
import { findStage, type Stage, type Step } from './stage';
import { NAMES, TELLS, WORDS } from './words';

export interface Deps {
  state: GameState;
  world: World;
  life: Life & { wrens?: Wrens; people?: { hide?(on: boolean): void } };
  colliders: ColliderIndex;
  screen: HTMLElement;
  /** The clock of the sky, to bring the dark on. */
  weather?: { day: number };
  say(lines: StoryLine[]): void;
  /** They are walking behind her, and the camera has to see past them. */
  led?(on: boolean): void;
}

type Phase = 'off' | 'gather' | 'knock' | 'bush' | 'freeze' | 'guess' | 'join' | 'walk' | 'fade' | 'picture' | 'after';
const BUSH = 25;
const FREEZE = 29;
/** How long they walk about before somebody loses patience. */
const PATIENCE = 15;
/** Seconds to stop in. */
const GRACE = 0.42;
const HOURS = [0.728, 0.742, 0.756, 0.79];
const BEST = 'skerrylight:wren';

const v = new THREE.Vector3();
const w = new THREE.Vector3();

/** From the 26th of December to the 6th of January. */
export function inSeason(state: GameState): boolean {
  if (!state.christmas) return false;
  const asked = typeof location === 'undefined' ? null : /[?&]date=\d{4}-(\d\d)-(\d\d)/.exec(location.search);
  const now = new Date();
  const month = asked ? Number(asked[1]) : now.getMonth() + 1;
  const day = asked ? Number(asked[2]) : now.getDate();
  return state.wrenDay || (month === 12 ? day >= 26 : month === 1 && day <= 6);
}

export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const spots = deps.world.object?.userData.spots as { steps?: Step[]; chores?: Step[] } | undefined;
  const steps = spots?.steps ?? [];
  if (!inSeason(deps.state) || steps.length < 3 || !deps.world.sites.cottage || !deps.life.wrens) return null;
  const [a] = steps;
  const sport = new WrenDay(ctx, deps, steps.slice(0, 3), spots?.chores ?? [], deps.life.wrens);
  return {
    id: 'wren',
    label: 'the Wren',
    sport,
    position: new THREE.Vector3(a.x, a.y, a.z),
    radius: 60,
    rank: 1.2,
    start: { x: a.x + Math.sin(a.yaw) * 4, z: a.z + Math.cos(a.yaw) * 4, yaw: a.yaw + Math.PI },
    hour: HOURS[0],
    lit: 5,
  };
}

class WrenDay implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  active = false;
  private phase: Phase = 'off';
  private t = 0;
  private door = 0;
  private hud: Hud;
  private random: Rng;
  private marks: number[] = [];
  private input: Input | null = null;
  private pad: boolean[] = [];
  private look = { x: 0, y: 0 };
  private trail: THREE.Vector3[] = [];
  private set: Sitting | null = null;
  private pulse = 0;
  private heard: number | null | undefined = null;
  private stuck = 0;
  private play_: Play;
  // Door one
  private line: number[] = [];
  private high = 0.3;
  private rise = 0;
  private won = 0;
  private of = 0;
  private warm = 0;
  private was = -9;
  // Door two
  private stops: { at: number; long: number; kept: boolean | null }[] = [];
  private hushed = false;
  // Door three
  private asked: PersonId[] = [];
  private three: PersonId[] = [];
  private round = 0;
  private roundT = 0;
  private chosen = 1;
  private answer: 'none' | 'right' | 'wrong' = 'none';
  private found: (boolean | null)[] = [];
  private seen = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private tapped = false;
  private yard: { x: number; y: number; z: number; yaw: number };
  private shutter = 0;
  private sent = false;
  /** Out of the open door, on whoever is in front of it. */
  private glow = new THREE.PointLight(0xffb066, 0, 17, 1.5);

  constructor(
    private ctx: Ctx,
    private deps: Deps,
    private steps: Step[],
    private beds: Step[],
    private wrens: Wrens,
  ) {
    this.random = ctx.rng('wren');
    this.glow.visible = false;
    this.object.add(this.glow);
    this.hud = new Hud(deps.screen);
    const { cottage } = deps.world.sites;
    this.yard = { x: cottage!.position.x, y: cottage!.position.y, z: cottage!.position.z, yaw: cottage!.yaw };
    this.play_ = { sport: 'football', move: 'dance', t: 9, load: 0, power: 0, ball: new THREE.Vector3(), hold: new THREE.Vector3() };
    wrens.solid = (p) => void deps.colliders.resolve(p, 0.26, 1.5, 0.35);
  }

  private found_: Stage[] | null = null;
  /** Looked for when first wanted, once everything that will stand on the island is standing. */
  private get doors(): Stage[] {
    return (this.found_ ??= this.steps.map((s) => findStage(this.deps.world, this.deps.colliders, s, this.beds)));
  }
  private get desk(): GuestDesk | undefined {
    return guestDesk(this.ctx.events);
  }
  private emit(name: string, payload: object): void {
    (this.ctx.events.emit as (n: string, p: object) => void)(name, payload);
  }

  /* ---- taking it up ---- */

  prompt(at: THREE.Vector3): string | null {
    const { state } = this.deps;
    if (state.player.gesture !== 'none' || state.lit < 5 || state.week) return null;
    if (this.phase === 'off') return Math.hypot(at.x - this.steps[0].x, at.z - this.steps[0].z) < 9 ? 'Go out with the wren' : null;
    if (this.phase !== 'walk') return null;
    const d = this.doors[this.door];
    return Math.min(Math.hypot(at.x - d.x, at.z - d.z), Math.hypot(at.x - d.step.x, at.z - d.step.z)) < 4.2 ? 'Knock at the door' : null;
  }
  use(): void {
    if (this.phase === 'off') this.begin();
    else if (this.phase === 'walk') this.knock();
  }
  begin(): void {
    if (this.phase !== 'off') this.finish();
    this.marks = [];
    this.door = 0;
    this.sent = false;
    this.deps.life.people?.hide?.(true);
    this.wrens.call();
    this.glow.visible = true;
    this.deps.state.player.flame = 1;
    this.hud.show(true);
    this.hud.title("The Wren, St Stephen's Day");
    this.hud.dots([null, null, null]);
    this.take();
    this.enter('gather');
  }
  /** She is ours from here until the door is done. */
  private take(): void {
    const { player } = this.deps.state;
    this.active = true;
    this.look.x = this.look.y = 0;
    player.velocity.set(0, 0, 0);
    player.gesture = 'none';
    this.hud.busy(true);
    this.hud.point(null);
  }
  private enter(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  /** A place on the ground before the door: `side` to the right of somebody facing it, `near` towards it. */
  private spot(d: { x: number; z: number; yaw: number }, side: number, near: number, out = v): THREE.Vector3 {
    const s = Math.sin(d.yaw);
    const c = Math.cos(d.yaw);
    out.set(d.x - c * side + s * near, 0, d.z + s * side + c * near);
    out.y = this.deps.world.heightAt(out.x, out.z);
    return out;
  }
  private stand(d: { x: number; z: number; yaw: number }, side: number, near: number, yaw = d.yaw): void {
    const { player } = this.deps.state;
    player.position.copy(this.spot(d, side, near));
    player.velocity.set(0, 0, 0);
    player.yaw = yaw;
  }
  private get outside(): PersonId[] {
    return [...HOUSES.slice(0, this.marks.length), ...BOYS];
  }

  private away(d: Stage): number {
    return Math.hypot(d.step.x - d.x, d.step.z - d.z);
  }
  private knock(): void {
    const d = this.doors[this.door];
    this.take();
    this.stand(d, 0, 0);
    this.arrange(d, false);
    const beside = this.spot(d, 1.5, 0.5, w).clone();
    this.deps.life.command({ do: 'sit', at: beside, yaw: d.yaw });
    this.hud.dots(this.dots());
    this.hud.title(WORDS.doors[this.door]);
    this.wrens.high = 0.3;
    this.wrens.planted = null;
    const host = this.wrens.get(HOUSES[this.door]);
    // At the door itself, or come out to meet them when there is no room to dance close by it.
    if (this.away(d) < 7) host.place(d.step.x - Math.sin(d.step.yaw) * 0.75, d.step.z - Math.cos(d.step.yaw) * 0.75, d.step.yaw);
    else {
      const out = this.spot(d, -0.9, 4.6);
      host.place(out.x, out.z, d.yaw + Math.PI);
    }
    host.looking = true;
    host.doing = 'stand';
    this.emit('wren:knock', { position: new THREE.Vector3(d.step.x, d.step.y + 1, d.step.z) });
    this.enter('knock');
  }
  private dots(): (boolean | null)[] {
    return [0, 1, 2].map((i) => (i < this.marks.length ? this.marks[i] >= 0.5 : null));
  }

  /** In an arc behind her. */
  private arrange(d: Stage, now: boolean): void {
    const all = this.outside;
    all.forEach((id, i) => {
      const one = this.wrens.get(id);
      const row = i % 2;
      const k = all.length > 1 ? i / (all.length - 1) - 0.5 : 0;
      const at = this.spot(d, k * 5.6, -1.25 - row * 0.85 + Math.abs(k) * 1.1);
      one.doing = 'stand';
      one.looking = false;
      one.lift = 0;
      if (now || Math.hypot(one.at.x - at.x, one.at.z - at.z) > 14) one.place(at.x, at.z, d.yaw);
      else one.walkTo(at.x, at.z, d.yaw, 2.4);
    });
    // Whoever is still indoors is out of sight until their own door opens.
    for (const id of HOUSES) this.wrens.get(id).body.folk.root.visible = this.outside.includes(id) || HOUSES[this.door] === id;
  }

  /* ---- every frame while a door has her ---- */

  play(dt: number, input: Input): void {
    this.input = input;
    const { hud } = this;
    if (input.captureMouse) {
      input.captureMouse = false;
      input.releaseMouse();
    }
    this.look.x = clamp(this.look.x + input.look.x * 0.4, -0.5, 0.5);
    this.look.y = clamp(this.look.y + input.look.y * 0.4, -0.2, 0.3);
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const now = pad?.buttons.map((b) => b.pressed) ?? [];
    const pressed = (n: number) => !!now[n] && !this.pad[n];
    if (pressed(1)) return this.stop();
    const left = pressed(14);
    const right = pressed(15);
    this.pad = now;
    let pick = -1;
    for (let ask = hud.ask(); ask; ask = hud.ask()) {
      if (ask === 'leave') return this.stop();
      pick = Number(ask) - 1;
    }
    const holding = input.useHeld || input.jumpHeld || hud.held;
    const tap = input.take('use') || input.take('confirm') || input.take('jump');
    const push = left ? -1 : right ? 1 : Math.abs(input.move.x) > 0.5 ? Math.sign(input.move.x) : 0;
    const turn = left || right || !this.tapped ? push : 0;
    this.tapped = push !== 0;
    input.clear();
    hud.bar(input.device);
    const { player } = this.deps.state;
    player.velocity.set(0, 0, 0);
    this.beat(dt);
    this.t += dt;
    const d = this.doors[this.door];
    if (this.phase === 'gather') this.gather(d);
    else if (this.phase === 'knock') this.greet();
    else if (this.phase === 'bush') this.follow(dt, d, holding);
    else if (this.phase === 'freeze') this.statues(dt, holding);
    else if (this.phase === 'guess') this.guess(dt, d, turn, tap, pick);
    else if (this.phase === 'join') this.join(d);
    else if (this.phase === 'fade') this.toPub(dt);
    else if (this.phase === 'picture') this.picture(dt);
    hud.update(dt);
  }

  /** Keeps the dancers' feet on the tune, or on a count of their own if there is no sound. */
  private beat(dt: number): void {
    const units = this.set ? this.desk?.clock() : null;
    if (this.hushed) return;
    // A phone that has shut its sound off leaves the band stopped in mid note, and the dancers cannot wait for it.
    if (units !== this.heard) this.stuck = 0;
    else this.stuck += dt;
    this.heard = units;
    if (this.set && units !== null && units !== undefined && this.stuck < 1) this.pulse = Math.max(0, (units - this.set.from) / (this.set.width / 2));
    else this.pulse += dt * 1.9;
    this.wrens.beat = this.pulse % 1;
    this.wrens.bar = Math.floor(this.pulse);
  }

  private gather(d: Stage): void {
    const { hud, wrens } = this;
    hud.veil(smooth(0, 0.35, this.t));
    this.stand(d, 0, 0);
    if (!wrens.ready || this.t < 0.5) return;
    this.arrange(d, true);
    wrens.high = 0.3;
    this.knock();
    hud.word(WORDS.start, '', 3.6);
  }

  private greet(): void {
    const { hud } = this;
    hud.veil(1 - smooth(0, 0.8, this.t));
    const host = this.wrens.get(HOUSES[this.door]);
    host.look.copy(this.deps.state.player.position).y += 1.5;
    if (this.t < (this.door ? 2 : 3.8)) return;
    hud.word(null);
    if (this.door === 0) this.startBush();
    else if (this.door === 1) this.startFreeze();
    else this.startGuess();
  }
  private how(words: string[]): string {
    const device = this.input?.device ?? 'keyboard';
    const key =
      device === 'keyboard' ? 'Hold <kbd>Space</kbd> or the mouse' : device === 'gamepad' ? 'Hold <kbd>A</kbd>' : 'Hold the button';
    return `<b>${words[0]}</b> ${key} ${words[1]}`;
  }

  /* ---- one: the bush goes up and down with the tune ---- */

  private startBush(): void {
    this.set = this.desk?.play('jig', 'door') ?? null;
    const heard = this.set?.line;
    const { set, random } = this;
    // Four points a second, never steeper than a hand can follow.
    const count = Math.ceil(BUSH * 4) + 20;
    this.line = [];
    if (set && heard && heard.length > 8) {
      let k = 0;
      for (let i = 0; i < count; i++) {
        const unit = set.from + (i / 4 - 1) / set.second;
        while (k < heard.length - 2 && heard[k + 1].unit < unit) k++;
        const a = heard[k];
        const b = heard[k + 1];
        this.line.push(clamp(lerp(a.high, b.high, clamp((unit - a.unit) / Math.max(0.01, b.unit - a.unit)))));
      }
    } else {
      let at = 0.3;
      let to = 0.75;
      let left = 5;
      for (let i = 0; i < count; i++) {
        this.line.push(at);
        if (--left <= 0) {
          to = to > 0.5 ? 0.08 + random() * 0.34 : 0.6 + random() * 0.36;
          left = 4 + Math.floor(random() * 5);
        }
        at += clamp(to - at, -0.15, 0.15);
      }
    }
    const lead = this.line.slice();
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let k = -2; k <= 2; k++) sum += lead[clamp(i + k, 0, count - 1)];
      this.line[i] = i < 4 ? 0.3 : sum / 5;
      if (i) this.line[i] = this.line[i - 1] + clamp(this.line[i] - this.line[i - 1], -0.16, 0.16);
    }
    this.high = 0.3;
    this.rise = this.won = this.of = this.warm = 0;
    this.was = -9;
    this.enter('bush');
    this.hud.hold('Hold to lift');
  }
  private readonly tune = (t: number): number => {
    const i = clamp(t * 4, 0, this.line.length - 1.001);
    const a = Math.floor(i);
    const k = i - a;
    return lerp(this.line[a], this.line[a + 1], k * k * (3 - 2 * k));
  };

  /** Seconds into the line. The band counts itself in first, so it starts before nought. */
  private get along(): number {
    const { set } = this;
    if (!set) return this.t - 1.5;
    const units = this.desk?.clock() ?? null;
    return units === null || this.stuck >= 1 ? this.t - 4.5 : (units - set.from) * set.second + 1;
  }

  private follow(dt: number, d: Stage, holding: boolean): void {
    const { hud, wrens, desk } = this;
    const at = Math.max(this.was, this.along);
    this.was = at;
    this.rise = damp(this.rise, holding ? 0.95 : -0.95, 6.5, dt);
    this.high = clamp(this.high + this.rise * dt);
    if (this.high <= 0 || this.high >= 1) this.rise *= 0.5;
    wrens.high = this.high;
    const off = Math.abs(this.high - this.tune(at));
    const share = 1 - smooth(0.12, 0.27, off);
    if (at > 1.2) {
      this.won += share * dt;
      this.of += dt;
    }
    this.warm = damp(this.warm, share, 1.2, dt);
    if (desk) desk.drive = this.warm;
    hud.lane(this.tune, at, this.high, share > 0.5, BUSH);
    hud.tip(at < 6 ? this.how(WORDS.bush) : '');
    // The better it goes, the more of them are dancing.
    BOYS.forEach(
      (id, i) => (wrens.get(id).doing = id === 'packie' || id === 'sorcha' ? 'play' : this.warm > 0.24 + i * 0.12 ? 'dance' : 'stand'),
    );
    wrens.get(HOUSES[0]).doing = this.warm > 0.8 ? 'cheer' : 'stand';
    this.stand(d, 0, 0);
    // A tune that never comes round, or was lost with the sound, does not keep her here.
    if (at < BUSH && this.t < BUSH + 9) return;
    hud.lane(null, 0, 0, false);
    this.close(clamp((this.won / Math.max(1, this.of)) * 1.12), WORDS.bushEnd);
  }

  /* ---- two: statues ---- */

  private startFreeze(): void {
    this.set = this.desk?.play('polka', 'door') ?? null;
    if (this.desk) this.desk.drive = 0.8;
    this.pulse = 0;
    this.stops = [];
    let at = this.set ? 7 : 4.6;
    for (let i = 0; i < 5; i++) {
      const long = 1.7 + this.random() * 0.9;
      this.stops.push({ at, long, kept: null });
      // Closer together, and never when she has got used to it.
      at += long + 2.2 + this.random() * (3 - i * 0.35);
    }
    this.won = this.of = 0;
    this.hushed = false;
    const d = this.doors[this.door];
    this.wrens.planted = this.spot(d, -1.15, 0.35).clone();
    this.enter('freeze');
    this.hud.hold('Hold to dance');
  }
  private hush(on: boolean): void {
    if (this.hushed === on) return;
    this.hushed = on;
    this.wrens.still = on;
    this.emit('wren:hush', { on });
  }

  private statues(dt: number, holding: boolean): void {
    const { hud, wrens, play_ } = this;
    const { player } = this.deps.state;
    const d = this.doors[this.door];
    const n = this.stops.findIndex((s) => this.t < s.at + s.long);
    const s = this.stops[n];
    const last = this.stops[this.stops.length - 1];
    const still = !!s && this.t >= s.at;
    this.hush(still);
    hud.dots(this.stops.map((x) => x.kept));
    this.stand(d, 0, 0, d.yaw);
    if (still) {
      const into = this.t - s.at;
      if (into < dt * 1.5) hud.word(WORDS.stop[n % WORDS.stop.length], '', s.long);
      if (s.kept === null && holding && into > GRACE) {
        s.kept = false;
        hud.word(WORDS.caught[Math.floor(this.random() * WORDS.caught.length)], '', 1.6);
        this.emit('wren:caught', { position: this.spot(d, 0, 2).clone() });
      }
      if (s.kept === null && into > s.long - dt * 1.5) s.kept = true;
      // She stays as the last note left her, unless she goes on dancing.
      if (holding) {
        play_.power = (play_.power + dt * 1.9) % 1;
        play_.t += dt;
        if (play_.t > 0.5) this.foot();
      }
    } else {
      if (this.pulse > 0) this.of += dt;
      if (holding) {
        if (this.pulse > 0) this.won += dt;
        const was = play_.power;
        play_.power = this.pulse % 1;
        play_.t += dt;
        if (play_.power < was) this.foot();
      }
      player.play = holding ? play_ : null;
      for (const id of this.outside) {
        const one = wrens.get(id);
        one.doing = id === 'packie' || id === 'sorcha' ? 'play' : 'dance';
      }
      hud.tip(this.t < 10 ? this.how(WORDS.freeze) : '');
    }
    if (still && !player.play && holding) player.play = play_;
    if (this.t < Math.min(FREEZE + 8, last.at + last.long + 1.6)) return;
    this.hush(false);
    player.play = null;
    const kept = this.stops.filter((x) => x.kept).length / this.stops.length;
    this.close(
      clamp(0.45 * clamp((this.won / Math.max(1, this.of)) * 1.2) + 0.55 * kept * smooth(0, 0.3, this.won / Math.max(1, this.of))),
      WORDS.freezeEnd,
    );
  }
  private foot(): void {
    this.play_.load = this.play_.load === 1 ? 2 : 1;
    this.play_.t = 0;
  }

  /* ---- three: who is under there ---- */

  private startGuess(): void {
    const { random } = this;
    const swap = random() < 0.5;
    // A small one first, to show how it goes.
    this.asked = ['tadhg', swap ? 'colm' : 'grainne', random() < 0.5 ? 'packie' : 'sorcha'];
    this.found = [null, null, null];
    this.round = -1;
    this.wrens.planted = this.spot(this.ring, innerHeight > innerWidth ? 1.35 : 2.3, -2.6).clone();
    this.wrens.bare = true;
    this.enter('guess');
    this.hud.hold(null);
    this.hud.title('');
    this.nextRound();
  }
  private nextRound(): void {
    const { random, wrens } = this;
    this.round++;
    this.roundT = 0;
    this.answer = 'none';
    this.chosen = 1;
    this.hud.dots(this.found);
    this.hud.word(null);
    if (this.round >= 3) return this.close(this.found.filter(Boolean).length / 3, null);
    const ask = this.asked[this.round];
    const others = BOYS.filter((id) => id !== ask && (this.round > 0 ? id !== 'tadhg' : true));
    for (let i = others.length - 1; i > 0; i--) {
      const k = Math.floor(random() * (i + 1));
      [others[i], others[k]] = [others[k], others[i]];
    }
    this.three = [ask, others[0], others[1]];
    for (let i = 2; i > 0; i--) {
      const k = Math.floor(random() * (i + 1));
      [this.three[i], this.three[k]] = [this.three[k], this.three[i]];
    }
    const d = this.doors[this.door];
    BOYS.forEach((id, i) => {
      const one = wrens.get(id);
      one.lift = 0;
      one.looking = false;
      one.doing = 'stand';
      if (this.three.includes(id)) return this.lane(id, this.three.indexOf(id) === 1 ? -1 : 1);
      const at = this.spot(this.ring, i % 2 ? 3.4 : -3.4, -3.1 - (i % 3) * 0.5);
      one.walkTo(at.x, at.z, d.yaw, 2.6);
    });
    const tall = innerHeight > innerWidth;
    HOUSES.slice(0, 2).forEach((id, i) => {
      const at = this.spot(this.ring, (i ? -1 : 1) * (tall ? 1.6 : 4.4), -3.9);
      wrens.get(id).walkTo(at.x, at.z, d.yaw, 1.8);
      wrens.get(id).doing = 'stand';
    });
    this.hud.tip(`${TELLS[ask]} ${WORDS.guess}`);
  }
  /** The ground before the third door as it is looked at, rather than as the house stands. */
  private get ring(): { x: number; z: number; yaw: number } {
    const d = this.doors[2];
    return { x: d.x, z: d.z, yaw: Math.atan2(d.eye.x - d.x, d.eye.z - d.z) };
  }
  /** Up and down side by side, each on their own line and a little across the view, so that every walk shows. */
  private lane(id: PersonId, way: number): void {
    const one = this.wrens.get(id);
    const i = this.three.indexOf(id);
    const wide = innerHeight > innerWidth ? 0.95 : 1.55;
    // Seen from the front, the first is on the left.
    const at = this.spot(this.ring, (1 - i) * wide + 0.2 * wide * way, way > 0 ? 1.1 : -2.5);
    one.walkTo(at.x, at.z, one.yaw, PACE[id]);
    one.way = way;
    this.since[i] = 0;
  }
  private since = [0, 0, 0];

  private guess(dt: number, d: Stage, turn: number, tap: boolean, pick: number): void {
    const { hud, wrens, ctx } = this;
    this.roundT += dt;
    const { ring } = this;
    const tall = innerHeight > innerWidth;
    this.stand(ring, tall ? 1.7 : 2.75, tall ? -2.9 : -0.5, ring.yaw + 0.5);
    const ones = this.three.map((id) => wrens.get(id));
    ones.forEach((o, i) => {
      // Or round again, if a wall is in the way.
      this.since[i] += dt;
      if (this.answer === 'none' && (o.there || this.since[i] > 5.5)) this.lane(o.id, -(o.way || 1));
      this.seen[i].set(o.at.x, o.at.y + o.body.scale * 1.72 + 0.62, o.at.z).project(ctx.camera);
    });
    if (this.answer !== 'none') {
      hud.marks(null);
      if (this.roundT > 3.1) this.nextRound();
      return;
    }
    if (turn) {
      // Left and right as they are seen now, which changes as they pass each other.
      const order = [0, 1, 2].sort((a, b) => this.seen[a].x - this.seen[b].x);
      this.chosen = order[clamp(order.indexOf(this.chosen) + turn, 0, 2)];
    }
    hud.marks(this.seen, this.chosen);
    const ready = this.roundT > 1.2;
    const n = pick >= 0 ? pick : tap && ready ? this.chosen : -1;
    if (n < 0 && this.roundT < PATIENCE) return;
    const ask = this.asked[this.round];
    const right = n >= 0 && this.three[n] === ask;
    this.answer = right ? 'right' : 'wrong';
    this.found[this.round] = right;
    this.roundT = 0;
    hud.dots(this.found);
    hud.tip('');
    hud.word(
      right ? WORDS.right[this.round % 3] : n < 0 ? WORDS.late : WORDS.wrong,
      right ? `${NAMES[ask]}, sure enough.` : `That was ${NAMES[ask]}.`,
    );
    this.emit(right ? 'wren:cheer' : 'wren:caught', { position: wrens.get(ask).at.clone(), size: 0.6 });
    for (const o of ones) {
      o.goal.copy(o.at);
      o.there = true;
      o.face = Math.atan2(d.eye.x - o.at.x, d.eye.z - o.at.z);
      const it = o.id === ask;
      o.lift = it || (!right && n >= 0 && o.id === this.three[n]) ? 1 : 0;
      o.doing = it ? 'cheer' : 'stand';
      o.looking = true;
      o.look.set(d.eye.x, o.at.y + 1.7, d.eye.z);
    }
  }

  /* ---- between doors ---- */

  /** How that went, and then whoever lives there gets a mask of their own. */
  private close(share: number, words: string[] | null): void {
    this.wrens.bare = false;
    this.marks.push(share);
    this.deps.state.player.play = null;
    this.hud.hold(null);
    this.hud.tip('');
    this.hud.marks(null);
    this.hud.dots(this.dots());
    if (words) this.hud.word(words[share > 0.78 ? 2 : share > 0.45 ? 1 : 0], WORDS.join[this.door]);
    else this.hud.word(WORDS.join[this.door]);
    const d = this.doors[this.door];
    this.desk?.whoop(0.4 + share * 0.6);
    this.emit('wren:cheer', { position: new THREE.Vector3(d.x, d.y, d.z), size: 0.4 + share * 0.6 });
    for (const id of BOYS) {
      const one = this.wrens.get(id);
      one.lift = 0;
      one.doing = share > 0.3 ? 'cheer' : 'stand';
    }
    this.wrens.get(HOUSES[this.door]).doing = 'cheer';
    this.enter('join');
  }
  private join(d: Stage): void {
    const host = this.wrens.get(HOUSES[this.door]);
    if (this.t > 1.5 && !host.masked) {
      host.masked = true;
      host.lifted = 1;
      host.lift = 0;
      host.looking = false;
      const at = this.spot(d, 1.4, 0.4);
      host.doing = 'stand';
      host.walkTo(at.x, at.z, d.yaw, 1.6);
    }
    if (this.t < 3.4) return;
    this.hud.word(null);
    this.door++;
    this.desk?.stop();
    this.set = null;
    if (this.door > 2) {
      this.hud.busy(true);
      return this.enter('fade');
    }
    this.wrens.planted = null;
    this.wrens.high = 0.3;
    this.stand(d, 0, 0, Math.atan2(this.doors[this.door].x - d.x, this.doors[this.door].z - d.z));
    for (const id of this.outside) this.wrens.get(id).doing = 'stand';
    this.trail = [];
    this.active = false;
    this.hud.busy(false);
    this.hud.title('');
    this.deps.life.command({ do: 'follow' });
    if (this.input) this.input.captureMouse = !this.deps.state.cinematic;
    this.deps.say([{ text: WORDS.next[this.door - 1], hold: 4 }]);
    this.enter('walk');
  }

  /** Two by two behind her, over the ground she has just walked herself. */
  private process(dt: number, state: GameState): void {
    const { position } = state.player;
    const { trail, hud } = this;
    const next = this.doors[this.door];
    this.t += dt;
    const far = Math.hypot(position.x - next.x, position.z - next.z);
    if (far > 90 || state.player.riding || state.player.mode === 'glide' || this.t > 240) return this.finish();
    if (!trail.length || trail[trail.length - 1].distanceToSquared(position) > 0.09) {
      trail.push(position.clone());
      if (trail.length > 90) trail.shift();
    }
    const moving = Math.hypot(state.player.velocity.x, state.player.velocity.z);
    this.outside.forEach((id, i) => {
      const one = this.wrens.get(id);
      const back = 4 + Math.floor(i / 2) * 4;
      const n = trail.length - 1 - back;
      if (n < 1) return;
      const a = trail[n];
      const b = trail[n - 1];
      const l = Math.hypot(a.x - b.x, a.z - b.z) || 1;
      const side = (i % 2 ? 0.95 : -0.95) * (1 + 0.15 * Math.sin(i * 5));
      const x = a.x + ((a.z - b.z) / l) * side;
      const z = a.z - ((a.x - b.x) / l) * side;
      const gap = Math.hypot(one.at.x - x, one.at.z - z);
      if (gap > 0.35 || moving > 0.5) one.walkTo(x, z, Math.atan2(position.x - x, position.z - z), clamp(moving * 0.8 + gap * 1.1, 0.8, 7));
      one.own = one.pace < 2.8 ? 1 : 0;
    });
    this.beat(dt);
    v.set(next.step.x, next.step.y + 2.4, next.step.z).project(this.ctx.camera);
    hud.point(state.cinematic || far < 4 ? null : v);
    hud.update(dt);
    for (let ask = hud.ask(); ask; ask = hud.ask()) if (ask === 'leave') return this.finish();
    hud.bar(this.input?.device ?? 'keyboard');
  }

  /* ---- the pub ---- */

  private toPub(dt: number): void {
    const { hud, wrens, yard } = this;
    const { state, life } = this.deps;
    hud.veil(smooth(0, 0.6, this.t));
    if (this.t < 0.75) return;
    void dt;
    // Everybody in front of the door, with whoever is playing tonight sitting before them.
    const at = { x: yard.x, z: yard.z, yaw: yard.yaw };
    const row: [PersonId, number, number][] = [
      ['packie', 1.15, -2.35],
      ['grainne', -1.2, -2.35],
      ['sorcha', 2.35, -2.1],
      ['colm', -2.4, -2.1],
      ['tadhg', 0.55, -1.75],
      ['nora', 3.4, -1.55],
      ['ingrid', -3.45, -1.55],
      ['delia', -0.55, -3.1],
    ];
    for (const [id, side, near] of row) {
      const one = wrens.get(id);
      const p = this.spot(at, -side, near);
      one.body.folk.root.visible = true;
      one.masked = true;
      one.own = 1;
      one.place(p.x, p.z, yard.yaw);
      one.doing = 'cheer';
      one.looking = false;
      one.lift = 0;
    }
    this.stand(at, 0.85, -0.75, yard.yaw);
    wrens.planted = null;
    wrens.high = 0.95;
    state.player.grounded = true;
    life.placeDog(this.spot(at, 1.0, 0.45, w).clone(), yard.yaw);
    life.command({ do: 'sit', at: w.clone(), yaw: yard.yaw });
    this.sky(1, HOURS[3]);
    this.shutter = 0;
    this.enter('picture');
    hud.title('');
    hud.dots([]);
  }

  private picture(dt: number): void {
    const { hud, wrens } = this;
    hud.veil(1 - smooth(0.2, 1.2, this.t));
    this.stand(this.yard, 0.85, -0.75, this.yard.yaw);
    // Masks up for the picture, all at once.
    const up = this.t > 2.1;
    for (const o of wrens.list) o.lift = up ? 1 : 0;
    if (this.t > 3.7 && !this.sent) {
      this.sent = true;
      this.shutter = 1;
      this.result();
    }
    this.shutter = Math.max(0, this.shutter - dt * 1.6);
    hud.flash(this.shutter ** 2);
    if (this.t > 11.5) this.stop();
  }
  private result(): void {
    const [a, b, c] = this.marks;
    const score = Math.round(30 * a + 30 * b + 40 * c);
    let best = 0;
    try {
      best = Number(localStorage.getItem(BEST)) || 0;
      if (score > best) localStorage.setItem(BEST, String(score));
    } catch {
      /* storage is off */
    }
    const more = score > best ? (best ? ' Your best yet.' : '') : ` Your best is ${best}.`;
    this.hud.word(WORDS.end[score > 82 ? 2 : score > 50 ? 1 : 0], `${score} out of 100.${more}`);
    const { yard } = this;
    this.emit('wren:cheer', { position: new THREE.Vector3(yard.x, yard.y, yard.z), size: 1 });
    this.desk?.whoop(1);
    this.ctx.events.emit('sport:result', { id: 'wren', score, note: `${this.found.filter(Boolean).length} of 3 known by their walk` });
  }

  /* ---- seen from ---- */

  camera(_dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { world } = this.deps;
    const tall = innerHeight > innerWidth;
    if (this.phase === 'picture') {
      const { yard } = this;
      const far = (tall ? 9.2 : 6.6) - 0.5 * smooth(0, 4, this.t);
      this.spot(yard, 0.5 + this.look.x * 2, far, position);
      position.y = Math.max(position.y, yard.y) + 1.55;
      this.spot(yard, 0, -2.2, target);
      target.y = yard.y + (tall ? 1.5 : 1.45);
      return tall ? 58 : 46;
    }
    const d = this.doors[Math.min(this.door, 2)];
    const eye = Math.atan2(d.eye.x - d.x, d.eye.z - d.z) + this.look.x;
    const far = (this.phase === 'guess' ? 5.8 : 4.4) * (tall ? 1.28 : 1);
    // Never through the wall of the house.
    const reach = this.away(d) > 8 ? far : Math.min(far, Math.hypot(d.eye.x - d.x, d.eye.z - d.z) + 0.9);
    if (this.phase === 'gather' || (this.phase === 'knock' && this.t < (this.door ? 1.1 : 2.1))) {
      // Over their shoulders at the door first.
      this.spot(d, 1.5, -3.6, position);
      position.y = Math.max(position.y, d.y) + 2.5;
      target.set(d.step.x, d.step.y + 1.2, d.step.z);
      return tall ? 62 : 50;
    }
    position.set(d.x + Math.sin(eye) * reach, 0, d.z + Math.cos(eye) * reach);
    const high = this.phase === 'guess' ? 2.35 : 1.55;
    position.y = Math.max(world.heightAt(position.x, position.z), d.y - 0.3) + high - this.look.y * 1.5;
    const raise = this.phase === 'bush' ? 0.35 : 0;
    target.set(d.x, d.y + (this.phase === 'guess' ? 1.42 : 1.12 + raise) + (tall ? -0.25 : -0.12), d.z);
    return (tall ? 66 : 54) - (this.phase === 'guess' ? 7 : 0) + (far - reach) * 5;
  }

  private sky(k: number, to: number): void {
    const { weather } = this.deps;
    if (!weather) return;
    const day = ((weather.day % 1) + 1) % 1;
    if (day < to && day > 0.4) weather.day += (to - day) * k;
  }

  update(dt: number, state: GameState): void {
    if (this.phase === 'off') return;
    if (state.cinematic && !this.active && this.phase === 'walk') return this.finish();
    this.sky(1 - Math.exp(-0.25 * dt), HOURS[Math.min(this.door, 3)]);
    const { glow } = this;
    // Her lantern is turned down where it would drown the people beside her. It would come up again by itself.
    if (this.active) state.player.flame = this.phase === 'picture' ? 0.1 : this.phase === 'guess' ? 0.35 : 0.8;
    const pub = this.phase === 'picture';
    if (pub) this.spot(this.yard, -1.6, 3.4, glow.position).y += 2.6;
    else {
      const d = this.doors[Math.min(this.door, 2)];
      // From the door, or no further off than a door would be.
      const k = 0.55 + 0.45 * smooth(6, 9, this.away(d));
      glow.position.set(lerp(d.step.x, d.eye.x, k), d.y + 2.2, lerp(d.step.z, d.eye.z, k));
    }
    glow.intensity = (pub ? 19 : this.phase === 'guess' ? 11 : 12) * (0.96 + 0.04 * Math.sin(state.time * 9) * Math.sin(state.time * 5.3));
    if (this.phase === 'walk') this.process(dt, state);
    this.deps.led?.(this.phase === 'walk');
  }

  /** Leaves a door, and the day with it. */
  stop(): void {
    if (this.phase === 'off') return;
    this.finish();
  }
  private finish(): void {
    const { state, life } = this.deps;
    if (this.phase === 'off') return;
    const was = this.active;
    this.deps.led?.(false);
    this.phase = 'off';
    this.active = false;
    this.hush(false);
    this.set = null;
    this.desk?.stop();
    this.wrens.planted = null;
    this.wrens.away();
    this.glow.visible = false;
    this.hud.flash(0);
    this.hud.show(false);
    life.people?.hide?.(false);
    state.player.play = null;
    state.player.flame = 1;
    if (!was) return;
    life.command({ do: 'follow' });
    if (this.input) this.input.captureMouse = !state.cinematic;
  }
  dispose(): void {
    this.finish();
    this.hud.dispose();
  }
}
