/**
 * The tide race, on Wednesday evening. She is out in Sorcha's new boat when the tide turns and an oar breaks: she keeps the bow to the waves,
 * bails, and catches the rope that Manus Friel has rowed out by himself to throw to them. The words are in src/story/perils.ts.
 * Nobody can be lost in it. Each part goes against her a few times at most, and then it is made to come right, whatever she does.
 * The core hands over the controls and the camera while `active`.
 */
import * as THREE from 'three';
import { Lamps } from '../callout/lamps';
import { findWaters, type Waters } from '../callout/waters';
import type { Input } from '../core/input';
import { angleTo, clamp, damp, dampAngle, lerp, smooth, smoothstep } from '../core/math';
import type { Player } from '../core/player';
import { Director, tween, type Scene } from '../core/script';
import { race, ROLLERS, swellAt, type Swell } from '../core/swell';
import type { Ctx, GameState, Life, Sport, StoryLine, World } from '../core/types';
import { LENGTH, section, STERN, type Currach } from '../game/currach';
import type { AnyId } from '../story/people';
import type { adrift } from '../story/perils';
import { Hud } from './hud';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  screen: HTMLElement;
  player: Player;
  boat: Currach;
  pier: { position: THREE.Vector3; yaw: number };
  weather: { day: number; stormOverride: number | null };
  /** A second boat, for Manus. */
  spare(): Currach;
  /** 0..1 of the way to black. */
  veil(k: number): void;
  jolt(amount: number): void;
  say(lines: StoryLine[]): void;
}

type Words = typeof adrift;
type Beat = 'out' | 'turn' | 'oar' | 'wave' | 'slip' | 'bail' | 'light' | 'whistle' | 'throw' | 'tow' | 'home';
/** Who has the boat: the story, her, the sea while they bail, or the rope. */
type Mode = 'still' | 'pull' | 'hold' | 'bail' | 'lie' | 'tow';

const DUSK = 0.755;
const DARK = 0.845;
const RACE = 0.88;
/** Waves she has to meet well. */
const ENOUGH = 5;
/** How far off the bow may be as one comes under her, and how far if she is pulling. */
const TRUE = 0.6;
const LEANT = 0.9;
const SCOOP = 0.62;
/** Seconds the rope is in the air, and from when a hand put out will meet it. */
const FLIGHT = 1.5;
const REACH = 0.3;
const LINKS = 26;
const ROLLER = ROLLERS[0];
const NUMBER = 6.2832 / ROLLER.length;
const BEAT = Math.sqrt(9.8 * NUMBER) * 0.82;
/** The way her bow should point: at what is coming. */
const INTO = Math.atan2(-ROLLER.x, -ROLLER.z);
const WARM = new THREE.Color(1, 0.62, 0.22);

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();
const one = new THREE.Vector3(1, 1, 1);
const swell: Swell = { height: 0, slopeX: 0, slopeZ: 0 };
const read = (l: StoryLine) => l.hold ?? 1.7 + l.text.length * 0.052;
const WHO: Record<string, AnyId> = { Sorcha: 'sorcha', Manus: 'manus', 'Nóra': 'nora' };

export class TideRace implements Sport {
  readonly object = new THREE.Group();
  readonly colliders = [];
  active = false;
  goal: string | null = null;
  turn = 0;

  private hud: Hud;
  private lamps: Lamps;
  private director = new Director();
  private clock = { dt: 0 };
  private input: Input | null = null;
  private mode: Mode = 'still';
  private manus: Currach | null = null;
  private spot: Waters | null = null;
  /** From the pier out to where it happens. */
  private out = 0;
  private held = false;
  private press = false;
  /** The way the sea is trying to turn her, in radians a second. */
  private eddy = 0;
  private side = 1;
  private help = 0;
  /** Counts the big ones. */
  private passed = 0;
  private level = 0;
  private scoop = 1;
  private bilge: THREE.Mesh;
  private tin: THREE.Mesh;
  private oar: THREE.Mesh;
  private half: THREE.Mesh;
  private adriftAt = new THREE.Vector3();
  private rope: THREE.InstancedMesh;
  /** Where he is making for, how hard, and which way he lies when he is there. */
  private his = { x: 0, z: 0, yaw: 0, go: 0 };
  private thrown = -1;
  private caught = 0;
  private lantern: THREE.Group;
  private yaw = 0;
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fresh = true;
  private shot: ((position: THREE.Vector3, target: THREE.Vector3) => number) | null = null;

  constructor(private ctx: Ctx, private deps: Deps, private words: Words) {
    this.hud = new Hud(deps.screen);
    this.lamps = new Lamps(ctx.uniforms, 2);
    const shadows = ctx.quality !== 'low';
    const wood = new THREE.MeshStandardMaterial({ color: 0xb08d5c, roughness: 0.75 });
    // Off its own middle, so that it turns about the stern: from her hand to the rail, and from the rail to the water.
    this.oar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.026, 1.62, 8), wood);
    this.oar.position.set(0.28, 0.58, -1.72);
    this.oar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.set(-0.12, 0.17, 1).normalize());
    this.half = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.05, 1.9, 8).scale(1, 1, 0.7), wood);
    this.bilge = new THREE.Mesh(bilge(), new THREE.MeshStandardMaterial({ color: 0x1c3a41, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.86 }));
    this.bilge.renderOrder = 8;
    this.tin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.17, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xb9bdb6, roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide }));
    this.rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 6).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc4ab7a, roughness: 0.9 }), LINKS);
    this.rope.frustumCulled = false;
    this.lantern = makeLantern();
    for (const o of [this.oar, this.half, this.rope]) o.castShadow = shadows;
    this.object.add(this.half, this.rope, this.lantern, this.lamps.object);
    this.object.visible = false;
  }

  /** Out on the water, in the dark of a fade. False if there is nowhere for it on this island. */
  begin(): boolean {
    const { deps } = this;
    const { boat, player, state, life } = deps;
    this.spot ??= findWaters(deps.world, deps.world.colliders, boat.mooring.position)[0] ?? null;
    if (!this.spot) return false;
    const { position: home } = boat.mooring;
    this.out = Math.atan2(this.spot.x - home.x, this.spot.z - home.z);
    this.manus ??= deps.spare();
    if (!this.manus.object.parent) this.object.add(this.manus.object);
    this.manus.object.visible = false;
    boat.moor();
    boat.manned = true;
    boat.afloat.position.set(this.spot.x, 0, this.spot.z);
    boat.afloat.yaw = this.out;
    player.boat = boat;
    state.player.boat = boat.afloat;
    state.player.gesture = 'none';
    state.player.position.copy(boat.afloat.position);
    this.yaw = state.player.yaw = this.out;
    boat.hull.add(this.oar, this.bilge, this.tin);
    boat.hull.updateMatrixWorld(true);
    life.people?.aboard?.('sorcha', boat.hull, SEAT, 'oar');
    life.command({ do: 'follow' });
    this.half.visible = this.rope.visible = this.lantern.visible = false;
    this.object.visible = true;
    this.lamps.clear();
    this.level = this.caught = this.help = this.passed = 0;
    this.thrown = -1;
    this.scoop = 1;
    this.mode = 'still';
    this.goal = null;
    this.shot = null;
    this.fresh = true;
    this.active = true;
    this.hud.show(true);
    this.director.stopAll();
    this.director.run(this.story());
    return true;
  }
  prompt(): null {
    return null;
  }
  use(): void {}

  private beat(beat: Beat, position?: THREE.Vector3): void {
    this.ctx.events.emit('peril:beat', { id: 'adrift', beat, position });
  }

  /** One line after another, each from whoever says it. */
  private *tell(lines: readonly StoryLine[], between?: (i: number) => void): Scene {
    const { deps, input } = this;
    for (let i = 0; i < lines.length; i++) {
      between?.(i);
      const hold = Math.max(2, read(lines[i]));
      this.voice(lines[i], hold);
      this.press = false;
      let left = hold + 0.2;
      yield () => (left -= this.clock.dt) <= 0 || (left < hold - 0.7 && this.taken(input!));
    }
    deps.say([]);
  }
  private voice(l: StoryLine, hold = read(l)): void {
    const { life, say } = this.deps;
    say([{ ...l, hold }]);
    const id = l.who ? WHO[l.who] : undefined;
    if (l.mood) id ? life.people?.feel?.(id, l.mood) : life.feel?.(l.mood);
    if (!id) return void life.say?.(l.text);
    life.people?.speak(id, hold - 0.3);
    const body = [...(life.people?.list ?? []), ...(life.people?.guests ?? [])].find((p) => p.id === id);
    if (body) this.ctx.events.emit('folk:say', { who: id, text: l.text, position: body.position });
  }
  /** While she is busy: said over the top of it, and nothing waits. */
  private aside(lines: readonly StoryLine[]): void {
    this.director.run(this.tellOver(lines));
  }
  private talking = 0;
  private *tellOver(lines: readonly StoryLine[]): Scene {
    const mine = ++this.talking;
    for (const l of lines) {
      if (mine !== this.talking) return;
      this.voice(l);
      yield read(l) + 0.15;
    }
  }
  /** The big button, E, space, or a tap. */
  private taken(input: Input): boolean {
    const got = this.press || input.take('confirm');
    this.press = false;
    return got;
  }

  private *story(): Scene {
    const { words, deps, clock } = this;
    const { weather, state, boat } = deps;
    const fade = (to: number, seconds: number) => {
      const from = 1 - to;
      return tween(seconds, clock, (k) => deps.veil(lerp(from, to, k)));
    };
    const sky = (day: number, storm: number, seconds: number, high = 1) => {
      const from = [weather.day, weather.stormOverride ?? state.storm, race.high];
      this.director.run(tween(seconds, clock, (k) => {
        weather.day = lerp(from[0], day, k);
        weather.stormOverride = lerp(from[1], storm, k);
        race.high = lerp(from[2], high, k);
      }));
    };

    // Flat water, and the island all in one piece behind them.
    weather.day = DUSK;
    weather.stormOverride = state.storm = 0.03;
    this.beat('out');
    this.shot = this.looking;
    yield 0.3;
    yield* fade(0, 1.6);
    yield* this.tell(words.out);

    sky(0.79, 0.62, 15);
    this.beat('turn');
    yield* this.tell(words.turn, (i) => {
      if (i === 1) {
        this.shot = null;
        this.mode = 'pull';
      }
      if (i === 2) this.snap();
    });

    // Bow to the waves.
    sky(0.815, RACE, 7, 1.9);
    this.mode = 'hold';
    this.goal = words.hold.goal;
    this.hud.busy(true);
    this.aside(words.hold.start);
    yield* this.waves();
    this.goal = null;
    this.mode = 'bail';
    sky(0.822, RACE, 6, 1.35);
    this.hud.tip('');
    yield* this.tell(words.hold.done);

    this.goal = words.bail.goal;
    this.aside(words.bail.start);
    yield* this.bailing();
    this.goal = null;
    this.hud.show(true);
    this.hud.busy(false);
    this.mode = 'lie';
    yield* this.tell(words.bail.done);

    // Somebody has come out after them.
    sky(DARK, 0.7, 10);
    this.beat('light');
    this.launch();
    this.shot = this.beholding;
    yield* this.tell(words.light, (i) => {
      if (i === 3) this.beat('whistle', this.manus!.afloat.position);
    });
    let waited = 0;
    yield () => this.near < 13 || (waited += clock.dt) > 14;
    this.shot = this.alongside;
    this.goal = words.rope.goal;
    this.hud.busy(true);
    yield* this.casting();
    this.goal = null;
    this.hud.busy(false);
    yield* this.tell(words.rope.done);

    this.mode = 'tow';
    boat.shipped = true;
    this.beat('tow');
    this.shot = this.towing;
    sky(DARK, 0.42, 9);
    yield* this.tell(words.tow.slice(0, 3));
    yield* fade(1, 0.7);
    this.shelter();
    yield* fade(0, 0.8);
    yield* this.tell(words.tow.slice(3));
    yield* fade(1, 0.9);
    this.ashore();
    this.beat('home');
    yield 0.6;
    yield* fade(0, 1.2);
    yield* this.tell(words.home);
    yield* fade(1, 0.9);
    this.stop();
  }

  /** Half of it goes away behind them. */
  private snap(): void {
    const { boat } = this.deps;
    this.beat('oar');
    this.deps.jolt(0.8);
    this.half.visible = true;
    boat.hull.updateMatrixWorld(true);
    this.adriftAt.set(0.6, 0, -3.4).applyMatrix4(boat.hull.matrixWorld);
    this.half.rotation.set(0, 0, 0);
  }

  /** Radians until the next crest is under her. */
  private toCrest(): number {
    const { position } = this.deps.boat.afloat;
    const at = (ROLLER.x * position.x + ROLLER.z * position.z) * NUMBER - BEAT * this.deps.state.time + ROLLER.start;
    return (((at - Math.PI / 2) % 6.2832) + 6.2832) % 6.2832;
  }

  private *waves(): Scene {
    const { words: { hold }, deps } = this;
    const { afloat } = deps.boat;
    let good = 0;
    let slips = 0;
    this.eddy = 0;
    // One goes under before it counts, so that she has felt what they do.
    let first = true;
    while (good < ENOUGH) {
      // Between them it has her: round to one side, and a little harder each time.
      yield () => this.toCrest() < 5.3 && this.toCrest() > 3;
      this.side = this.ctx.rng(`wave${this.passed}`)() < 0.5 ? -1 : 1;
      this.eddy = first ? 0.12 : Math.min(0.42, 0.24 + 0.035 * this.passed) * (1 - this.help);
      yield () => this.toCrest() < 1.9;
      if (this.talking === 0 || !first) {
        this.talking++;
        this.voice(hold.calls[this.passed % hold.calls.length], 1.4);
      }
      yield () => this.toCrest() < 0.35 || this.toCrest() > 5.8;
      const off = Math.abs(angleTo(afloat.yaw, INTO));
      const pulling = afloat.effort > 0.3;
      this.passed++;
      this.beat('wave', afloat.position);
      deps.jolt(0.35);
      if (first) first = false;
      else if (off < (pulling ? LEANT : TRUE)) {
        good++;
        this.level = Math.min(0.55, this.level + 0.035);
      } else {
        this.beat('slip', afloat.position);
        deps.jolt(1.3);
        this.level = Math.min(0.75, this.level + 0.14);
        afloat.speed *= 0.2;
        this.aside(hold.slips[Math.min(slips, hold.slips.length - 1)]);
        if (++slips >= hold.slips.length) this.help = 1;
      }
      this.eddy = 0;
      yield 0.8;
    }
    this.help = 0;
  }

  private *bailing(): Scene {
    const { words: { bail }, clock, hud, input } = this;
    this.level = Math.max(this.level, 0.72);
    let slips = 0;
    let since = 0;
    let more = 0;
    this.hud.reach('');
    const touch = input!.device === 'touch';
    const key = touch ? '' : `<kbd>${input!.device === 'gamepad' ? 'X' : 'E'}</kbd> `;
    hud.reach(`${key}Scoop`);
    hud.tip(bail.how);
    this.press = false;
    yield () => {
      const { dt } = clock;
      since += dt;
      // A long lazy lift that brings a little over every time.
      const rush = 0.075 + 0.06 * Math.max(0, Math.sin(this.toCrest()));
      this.level = clamp(this.level + (slips >= bail.slips.length ? -0.075 : rush) * dt, 0, 1);
      const again = this.held && this.scoop > 0.999 && (more += dt) > 0.12;
      if (this.scoop < 1) this.press = this.press && this.scoop > 0.7;
      else if (this.taken(input!) || again) {
        more = 0;
        this.scoop = 0;
        this.director.run(this.throwOut());
      }
      if (since > 11 && slips < bail.slips.length) {
        since = 0;
        this.aside(bail.slips[slips++]);
        this.beat('slip');
      }
      hud.bail(this.level);
      return this.level < 0.12;
    };
    this.scoop = 1;
  }
  private *throwOut(): Scene {
    this.beat('bail');
    yield* tween(SCOOP, this.clock, (k) => (this.scoop = k));
    this.level = Math.max(0, this.level - 0.1);
    v.set(-1.1 * this.lee, 0.7, 0.2).applyMatrix4(this.deps.boat.hull.matrixWorld);
    this.ctx.events.emit('player:splash', { position: v.clone() });
  }
  /** The side the wind is blowing off. */
  private get lee(): 1 | -1 {
    const { wind } = this.deps.state;
    const { yaw } = this.deps.boat.afloat;
    return wind.x * Math.cos(yaw) - wind.z * Math.sin(yaw) > 0 ? 1 : -1;
  }

  /** From the pier side, and not seen until his lamp is. */
  private launch(): void {
    const { deps, manus, his } = this;
    const { position: p, yaw } = deps.boat.afloat;
    // Over whichever side of her is nearer the island.
    const to = Math.atan2(deps.boat.mooring.position.x - p.x, deps.boat.mooring.position.z - p.z);
    his.yaw = to;
    this.side = angleTo(yaw, to) > 0 ? 1 : -1;
    const from = yaw + this.side * 1.15;
    manus!.afloat.position.set(p.x + Math.sin(from) * 96, 0, p.z + Math.cos(from) * 96);
    manus!.afloat.yaw = from + Math.PI;
    manus!.afloat.speed = 3;
    manus!.manned = true;
    manus!.object.visible = true;
    his.go = 1;
    deps.life.crews?.set('manus', manus!.afloat);
  }
  private get near(): number {
    const { afloat: a } = this.deps.boat;
    const { position: b } = this.manus!.afloat;
    return Math.hypot(b.x - a.position.x, b.z - a.position.z);
  }

  private *casting(): Scene {
    const { words: { rope }, hud, clock, input } = this;
    const touch = input!.device === 'touch';
    const key = touch ? '' : `<kbd>${input!.device === 'gamepad' ? 'X' : 'E'}</kbd> `;
    hud.tip(rope.how);
    hud.reach(`${key}Catch it`);
    let misses = 0;
    for (;;) {
      this.voice((misses ? rope.slips[misses - 1] : rope.start).at(-1)!);
      const wait = 1.4 + this.ctx.rng(`rope${misses}`)() * 1.6;
      yield wait;
      this.press = false;
      input!.take('confirm');
      this.rope.visible = true;
      this.beat('throw', this.manus!.afloat.position);
      let got = false;
      let early = 0;
      this.thrown = 0;
      yield () => {
        this.thrown += clock.dt / FLIGHT;
        early -= clock.dt;
        if (this.taken(input!)) {
          // Hands put out before there is anything to catch have to come back first.
          if (this.thrown < REACH) early = 0.35;
          else if (early <= 0) got = true;
        }
        return got || this.thrown >= 1.12;
      };
      // Sorcha has the end of the third one, whatever she does.
      if (got || misses === rope.slips.length - 1) break;
      this.thrown = 2;
      misses++;
      if (misses > 1) this.voice(rope.slips[misses - 1][0]);
      yield 1.9;
      this.rope.visible = false;
      this.thrown = -1;
    }
    hud.reach(null);
    hud.tip('');
    this.deps.jolt(0.5);
    if (misses === rope.slips.length - 1) this.aside(rope.slips[misses]);
    yield* tween(0.5, clock, (k) => (this.caught = k));
    yield misses === rope.slips.length - 1 ? 2.6 : 0.8;
  }

  /** Close in under the island, with the two boats side by side. */
  private shelter(): void {
    const { deps, manus } = this;
    const { boat, weather, state } = deps;
    this.mode = 'lie';
    this.rope.visible = false;
    this.half.visible = false;
    const { position: home } = boat.mooring;
    const far = 34;
    boat.afloat.position.set(home.x + Math.sin(this.out) * far, 0, home.z + Math.cos(this.out) * far);
    boat.afloat.yaw = this.out + Math.PI;
    boat.afloat.speed = 0;
    const a = boat.afloat.yaw;
    // He is level with her, on her left hand as she sits, which is the boat's right.
    manus!.afloat.position.set(boat.afloat.position.x - Math.cos(a) * 3.1, 0, boat.afloat.position.z + Math.sin(a) * 3.1);
    manus!.afloat.yaw = a;
    manus!.afloat.speed = 0;
    this.his.go = 0;
    this.his.yaw = a;
    weather.stormOverride = state.storm = 0.14;
    weather.day = DARK;
    this.shot = this.beside;
    this.fresh = true;
  }

  private slip = new THREE.Vector3();
  /** Nóra, on the slip, with a lantern on a stone. */
  private ashore(): void {
    const { deps } = this;
    const { boat, player, state, life, pier, world } = deps;
    const { step } = boat;
    life.people?.aboard?.('sorcha', null);
    life.crews?.clear();
    boat.moor();
    boat.manned = false;
    player.boat = null;
    state.player.boat = null;
    if (this.manus) this.manus.object.visible = false;
    const [s, c] = [Math.sin(pier.yaw), Math.cos(pier.yaw)];
    const at = (back: number, left: number) => {
      const out = new THREE.Vector3(step.position.x - s * back + c * left, 0, step.position.z - c * back - s * left);
      out.y = world.heightAt(out.x, out.z);
      return out;
    };
    this.slip.copy(at(7, 0));
    player.place(at(2.4, 0.35), pier.yaw + Math.PI);
    life.people?.gather?.([
      { id: 'nora', at: this.slip, yaw: pier.yaw, pose: 'sit' },
      { id: 'sorcha', at: at(1.5, -0.7), yaw: pier.yaw + Math.PI, pose: 'stand' },
      { id: 'manus', at: at(0.7, 0.5), yaw: pier.yaw + Math.PI, pose: 'stand' },
    ]);
    this.lantern.visible = true;
    this.lantern.position.copy(at(6.6, 0.85));
    this.mode = 'still';
    this.shot = this.waiting;
    this.fresh = true;
  }

  play(dt: number, input: Input): void {
    this.clock.dt = dt;
    this.input = input;
    const down = input.useHeld || input.jumpHeld;
    if ((down && !this.held) || this.hud.pressed || input.take('use')) this.press = true;
    this.held = down;
    this.hud.pressed = false;
    input.take('jump');
    this.sailing(dt, input);
    this.director.update(dt);
    if (this.active) this.show(dt);
  }

  /** Who is moving the boat, and where. */
  private sailing(dt: number, input: Input): void {
    const { deps, mode, spot } = this;
    const { boat, player, state } = deps;
    const { afloat } = boat;
    if (!player.boat) return;
    const { move } = input;
    const { x, y } = move;
    afloat.bail = mode === 'bail' && this.goal ? this.lee : 0;
    afloat.scoop = this.scoop;
    const off = angleTo(afloat.yaw, INTO);
    let go = 0;
    let want = afloat.yaw;
    if (mode === 'pull') {
      // She does as she is told, for all the good it does them.
      go = 1;
      want = this.out + Math.PI;
    } else if (mode === 'hold') {
      go = Math.max(y, Math.abs(x) * 0.5, this.help);
      want = afloat.yaw - clamp(x, -1, 1) * 1.35;
      if (this.help) want = INTO;
      afloat.yaw += this.side * this.eddy * dt;
      // On screen it says which way, and that is all that anybody new needs.
      const touch = input.device === 'touch';
      const wide = Math.abs(off);
      const [left, right] = touch ? ['Drag left', 'Drag right'] : input.device === 'gamepad' ? ['Stick left', 'Stick right'] : ['Hold <kbd>A</kbd>', 'Hold <kbd>D</kbd>'];
      this.hud.tip(
        wide > 0.38 ? `${off > 0 ? left : right} to turn her into the waves`
        : this.toCrest() < 1.9 ? `${touch ? 'Drag up' : input.device === 'gamepad' ? 'Push up' : '<kbd>W</kbd>'} to pull, over the top of it`
        : this.passed < 2 ? this.words.hold.how
        : 'Bow to the waves. Hold her there',
      );
      this.turn = -angleTo(this.yaw, INTO);
    } else if (mode === 'bail' || mode === 'lie') {
      // The sea leaves her more or less alone, and she lies to it.
      if (deps.weather.stormOverride! > 0.3) afloat.yaw += clamp(off, -0.4, 0.4) * dt * 0.8;
      this.turn = 0;
    }
    if (mode === 'tow') this.follow(dt);
    else {
      move.x = 0;
      move.y = go > 0.08 ? Math.max(0.35, go) : 0;
      input.run = true;
      player.enabled = true;
      player.update(dt, input, want);
      [move.x, move.y] = [x, y];
      // It is going out as fast as she can pull, so they stay where they are.
      if (spot && (mode === 'pull' || mode === 'hold' || mode === 'bail')) {
        const k = 1 - Math.exp(-0.5 * dt);
        afloat.position.x += (spot.x - afloat.position.x) * k;
        afloat.position.z += (spot.z - afloat.position.z) * k;
      }
    }
    this.other(dt);
    this.yaw = dampAngle(this.yaw, afloat.yaw, mode === 'hold' ? 1.5 : 2.2, dt);
  }

  /** At the end of his rope. */
  private follow(dt: number): void {
    const { boat, state } = this.deps;
    const a = boat.afloat;
    const b = this.manus!.afloat;
    const dx = b.position.x - Math.sin(b.yaw) * 2.6 - a.position.x;
    const dz = b.position.z - Math.cos(b.yaw) * 2.6 - a.position.z;
    const far = Math.hypot(dx, dz);
    a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 0.9, dt);
    const pull = Math.max(0, far - 7.2);
    a.speed = damp(a.speed, pull > 0 ? Math.min(3, 0.7 + pull * 1.6) : 0.5, 2, dt);
    a.position.x += Math.sin(a.yaw) * a.speed * dt;
    a.position.z += Math.cos(a.yaw) * a.speed * dt;
    a.effort = damp(a.effort, 0, 3, dt);
    a.phase = 0.45;
    state.player.position.copy(a.position);
    state.player.yaw = a.yaw;
    state.player.velocity.set(Math.sin(a.yaw) * a.speed, 0, Math.cos(a.yaw) * a.speed);
  }

  /** Manus in the other boat: out to them, round to lie off her side, and home. */
  private other(dt: number): void {
    const { manus, his, mode } = this;
    if (!manus?.object.visible) return;
    const a = manus.afloat;
    const her = this.deps.boat.afloat;
    let go = 0;
    let want = a.yaw;
    if (his.go) {
      if (mode === 'tow') {
        want = this.out + Math.PI;
        go = this.near > 10.5 ? 0.12 : 0.5;
      } else {
        // Abreast of her and a boat's length off.
        const at = her.yaw + this.side * (Math.PI / 2);
        his.x = her.position.x + Math.sin(at) * 6.4;
        his.z = her.position.z + Math.cos(at) * 6.4;
        const far = Math.hypot(his.x - a.position.x, his.z - a.position.z);
        want = far > 4 ? Math.atan2(his.x - a.position.x, his.z - a.position.z) : her.yaw;
        go = far > 9 ? 1 : far > 2.2 ? 0.45 : 0;
        if (far < 9) {
          // The last of it is him easing her in, a stroke at a time.
          const k = 1 - Math.exp(-0.75 * dt);
          a.position.x += (his.x - a.position.x) * k;
          a.position.z += (his.z - a.position.z) * k;
          a.speed *= Math.exp(-1.6 * dt);
          a.yaw = dampAngle(a.yaw, her.yaw, 0.9, dt);
        }
      }
    }
    manus.vigour = 0.85;
    manus.row(dt, 0, go, go > 0.6, want);
    if (mode === 'lie' && !his.go) a.yaw = his.yaw;
    manus.update(dt);
  }

  /** Everything that is only to be looked at. */
  private show(dt: number): void {
    const { deps, half, bilge: water, level, lamps, manus, ctx } = this;
    const { state, world, boat } = deps;
    water.visible = level > 0.02;
    water.position.y = -0.1 + 0.3 * level;
    water.scale.set(0.62 + 0.38 * level, 1, 0.78 + 0.22 * level);
    // It runs to whichever end is down.
    v.set(0, 1, 0).applyQuaternion(q.copy(boat.hull.quaternion).invert());
    water.quaternion.setFromUnitVectors(Y, w.copy(Y).lerp(v, 0.45).normalize());
    const { bail = 0, scoop = 0 } = boat.afloat;
    this.tin.visible = !!bail;
    if (bail) {
      // Where her hand is: she sits the other way round from the boat.
      const up = smoothstep(0.28, 0.62, scoop) * (1 - smoothstep(0.78, 1, scoop));
      this.tin.position.set(-lerp(0.12, 0.74, up) * bail, lerp(0.13, 0.7, up) + 0.12 * Math.sin(Math.PI * clamp((scoop - 0.3) / 0.4)), -lerp(0.5, 0.3, up));
      this.tin.rotation.set(0.35, 0, 1.9 * bail * smoothstep(0.42, 0.62, scoop) * (1 - smoothstep(0.8, 1, scoop)));
    }
    if (half.visible) {
      const p = this.adriftAt;
      p.x += (ROLLER.x * 0.7 + state.wind.x * 0.1) * dt;
      p.z += (ROLLER.z * 0.7 + state.wind.z * 0.1) * dt;
      swellAt(p.x, p.z, state.tide - world.heightAt(p.x, p.z), state, swell);
      half.position.set(p.x, state.tide + swell.height, p.z);
      half.rotation.set(Math.PI / 2 - 0.1, 0, state.time * 0.12);
    }
    const [his, slip] = lamps.list;
    his.strength = 0;
    if (manus?.object.visible) {
      v.set(0, 0.62, -2.42).applyQuaternion(manus.afloat.quaternion).add(manus.afloat.position);
      his.at.copy(v);
      his.color.copy(WARM);
      const far = v.distanceTo(ctx.camera.position);
      his.size = lerp(1.6, 7, smoothstep(6, 50, far));
      his.strength = 0.95 + 0.05 * Math.sin(state.time * 11);
      this.lantern.visible = true;
      this.lantern.position.copy(v).y -= 0.16;
      this.lantern.quaternion.copy(manus.afloat.quaternion);
    } else if (this.lantern.visible) this.lantern.quaternion.identity();
    slip.strength = 0;
    if (this.shot === this.waiting) {
      slip.at.copy(this.lantern.position).y += 0.16;
      slip.color.copy(WARM);
      slip.size = 2.2;
      slip.strength = 0.9 + 0.08 * Math.sin(state.time * 9);
    }
    lamps.update(dt, ctx.renderer.domElement.height, state.wind);
    if (this.rope.visible) this.line();
  }

  /** The rope: in a heap in the air, then in her hands, then from her bow to his stern with the weight of the boat on it. */
  private line(): void {
    const { rope, manus, thrown, caught, mode } = this;
    const { boat } = this.deps;
    const his = manus!.afloat;
    const from = w.set(mode === 'tow' ? 0 : -0.3 * this.side, mode === 'tow' ? 0.5 : 0.95, mode === 'tow' ? -2.6 : -0.6).applyQuaternion(his.quaternion).add(his.position);
    const to = v.set(mode === 'tow' ? 0 : 0.42 * this.side, mode === 'tow' ? 0.85 : 0.85, mode === 'tow' ? 3.1 : 0.1).applyQuaternion(boat.afloat.quaternion).add(boat.afloat.position);
    const k = mode === 'tow' || caught ? 1 : clamp(thrown);
    // Missed, it lies on the water between them, and he draws it in.
    const lost = mode !== 'tow' && !caught && thrown > 1;
    const sea = this.deps.state.tide;
    const end = { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) + 1.9 * Math.sin(Math.PI * k), z: lerp(from.z, to.z, k) };
    if (lost) end.y = sea + 0.1;
    const sag = mode === 'tow' ? 0.28 : lost ? 0.5 : caught ? 0.55 : 0.35 * k;
    const at = (i: number, out: THREE.Vector3) => {
      const u = i / LINKS;
      const loops = (1 - k) * 0.22 * Math.sin(u * 26);
      return out.set(lerp(from.x, end.x, u) + loops, Math.max(lerp(from.y, end.y, u) - sag * Math.sin(Math.PI * u) + (caught || lost ? 0 : 0.8 * Math.sin(Math.PI * k) * Math.sin(Math.PI * u)), lost ? sea - 0.4 : -1e3), lerp(from.z, end.z, u) + loops * 0.6);
    };
    const [a, b] = [ends[0], ends[1]];
    at(0, a);
    for (let i = 0; i < LINKS; i++) {
      at(i + 1, b);
      step.subVectors(b, a);
      const long = step.length();
      q.setFromUnitVectors(X, step.divideScalar(long || 1));
      middle.addVectors(a, b).multiplyScalar(0.5);
      rope.setMatrixAt(i, m.compose(middle, q, one.set(long * 1.04, 1, 1)));
      a.copy(b);
    }
    rope.instanceMatrix.needsUpdate = true;
  }

  /* ------------------------------------------------------------ where it is seen from */

  /** Around the boat: metres ahead, to its left, and up from the water. */
  private from(ahead: number, left: number, up: number, out: THREE.Vector3, yaw = this.deps.boat.afloat.yaw): THREE.Vector3 {
    const { position: p } = this.deps.boat.afloat;
    const { state } = this.deps;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    return out.set(p.x + s * ahead + c * left, state.tide + up + (p.y - state.tide) * 0.75, p.z + c * ahead - s * left);
  }
  /** From out past the bow: the two of them, and the island behind. */
  private looking = (position: THREE.Vector3, target: THREE.Vector3): number => {
    this.from(5.6, 2.3, 1.75, position, this.out);
    this.from(-2.4, -0.4, 1.35, target, this.out);
    return 47;
  };
  /** Low down in the boat with them, towards his light. */
  private beholding = (position: THREE.Vector3, target: THREE.Vector3): number => {
    const { afloat } = this.manus!;
    this.from(0.4, -3.4 * this.side, 2.1, position);
    this.from(0, 3 * this.side, 1.15, target);
    target.lerp(v.copy(afloat.position).setY(afloat.position.y + 0.9), 0.55);
    return 46;
  };
  private alongside = (position: THREE.Vector3, target: THREE.Vector3): number => {
    this.from(-3.6, -3.3 * this.side, 2.5, position);
    this.from(0.2, 3.4 * this.side, 0.95, target);
    return 54;
  };
  private towing = (position: THREE.Vector3, target: THREE.Vector3): number => {
    this.from(-3.9, 2.9, 2.35, position);
    this.from(5, -0.7, 0.95, target);
    return 50;
  };
  /** Past her shoulder at him. */
  private beside = (position: THREE.Vector3, target: THREE.Vector3): number => {
    this.from(1.3, 1.25, 1.5, position);
    this.from(0.15, -2.9, 1.0, target);
    return 34;
  };
  private waiting = (position: THREE.Vector3, target: THREE.Vector3): number => {
    const { pier, state } = this.deps;
    const [s, c] = [Math.sin(pier.yaw), Math.cos(pier.yaw)];
    // From the water's end of the pier, low, past the three of them.
    const { x, y, z } = this.slip;
    position.set(x + s * 3.9 + c * 1.5, Math.max(y + 1.25, state.tide + 1.2), z + c * 3.9 - s * 1.5);
    target.set(x + c * 0.1, y + 0.85, z - s * 0.1);
    return 36;
  };

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { state, world } = this.deps;
    const narrow = this.ctx.camera.aspect < 1;
    let wide = 58;
    let quick = 5;
    if (this.shot) {
      wide = this.shot(position, target);
      quick = 7;
    } else {
      const { yaw } = this;
      this.from(-(narrow ? 8.8 : 7), 0, 2.15, position, yaw);
      this.from(7, 0, 1.75, target, yaw);
      wide = 62;
      if (this.mode === 'bail') {
        this.from(-3.5, 2.3 * this.lee, 2.6, position);
        this.from(0.5, -0.35 * this.lee, 0.55, target);
        wide = 52;
      }
    }
    // Another place altogether is a cut, not a flight across it.
    const was = this.cut !== (this.shot ?? this.mode);
    this.cut = this.shot ?? this.mode;
    const jump = this.fresh || (was && this.shot !== null);
    this.fresh = false;
    this.eye.lerp(position, jump ? 1 : 1 - Math.exp(-quick * dt));
    this.look.lerp(target, jump ? 1 : 1 - Math.exp(-(quick + 2) * dt));
    if (this.shot !== this.waiting) {
      const { x, z } = this.eye;
      this.eye.y = Math.max(this.eye.y, state.tide + swellAt(x, z, state.tide - world.heightAt(x, z), state, swell).height + (this.shot ? 0.75 : 1.1));
    }
    position.copy(this.eye);
    target.copy(this.look);
    return narrow ? Math.min(78, wide * 1.35) : wide;
  }
  private cut: unknown = null;

  update(): void {}

  stop(): void {
    this.deps.life.feel?.('calm');
    for (const id of ['sorcha', 'manus', 'nora'] as const) this.deps.life.people?.feel?.(id, 'calm');
    if (!this.active) return;
    this.active = false;
    this.director.stopAll();
    this.talking++;
    const { boat, player, state, life } = this.deps;
    life.people?.aboard?.('sorcha', null);
    life.crews?.clear();
    boat.afloat.bail = 0;
    boat.moor();
    boat.manned = false;
    player.boat = null;
    state.player.boat = null;
    this.oar.removeFromParent();
    this.bilge.removeFromParent();
    this.tin.removeFromParent();
    boat.shipped = false;
    if (this.manus) this.manus.object.visible = false;
    this.object.visible = false;
    race.high = 1;
    this.goal = null;
    this.hud.show(false);
  }

  dispose(): void {
    this.hud.dispose();
    this.lamps.dispose();
  }
}

/** Sorcha's place in the stern. */
const SEAT = new THREE.Vector3(0, 0.258, -1.3);
const ends = [new THREE.Vector3(), new THREE.Vector3()];
const step = new THREE.Vector3();
const middle = new THREE.Vector3();

/** The water lying in the bottom of her: her own outline, some way up. */
export function bilge(): THREE.BufferGeometry {
  const height = 0.2;
  const n = 22;
  const at: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = 0.02 + (i / n) * 0.84;
    const { wide, rail, keel } = section(t);
    const deep = clamp((rail - height) / Math.max(0.01, rail - keel), 0, 1) ** (1 / 0.72);
    const half = wide * Math.sqrt(1 - deep * deep) ** 0.72 * 0.97;
    at.push(half, 0, STERN + t * LENGTH, -half, 0, STERN + t * LENGTH);
    if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) {
    index.reverse();
    g.setIndex(index);
    g.computeVertexNormals();
  }
  return g;
}

/** A storm lantern: base, glass and hood. */
function makeLantern(): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3f41, roughness: 0.5, metalness: 0.6 });
  const glass = new THREE.MeshBasicMaterial({ color: 0xffc46a });
  const part = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    g.add(mesh);
  };
  part(new THREE.CylinderGeometry(0.075, 0.085, 0.07, 14), iron, 0.035);
  part(new THREE.CylinderGeometry(0.05, 0.055, 0.13, 14), glass, 0.14);
  part(new THREE.CylinderGeometry(0.03, 0.07, 0.06, 14), iron, 0.235);
  part(new THREE.TorusGeometry(0.075, 0.006, 6, 20, Math.PI), iron, 0.24);
  return g;
}
