/**
 * The call-out. A red flare off the point on a wild night: three people in the water, and she has the only boat near them. She finds them by
 * their whistles, by the flares they have left, and by their jackets, which flash whenever one of the five lamps sweeps over them. That is what
 * the lamps are for. Nobody is lost: anyone she doesn't reach in time is picked up by the lifeboat from the mainland.
 * Between the rowing there are four moments of its own: each of them has to be taken by the hand and held, one great sea comes when only one is
 * still out there, that one is far off with his light going, and then it blows itself out and they are let go home.
 * The core hands over the player and the camera while `active`.
 */
import * as THREE from 'three';
import { day as inTheDay } from '../pastime/finish';
import { upTo, worth } from '../game/shells';
import type { Input } from '../core/input';
import { angleTo, clamp, damp, dampAngle, lerp, smooth, smoothstep } from '../core/math';
import type { Player } from '../core/player';
import { great, ROLLERS, swellAt, type Swell } from '../core/swell';
import { LIGHT_IDS, type Borrowed, type Collider, type Ctx, type GameState, type Life, type Pastime, type Sport, type StoryLine, type World } from '../core/types';
import { bilge } from '../adrift';
import type { Currach } from '../game/currach';
import { Figure, Hold } from '../life/player/figure';
import type { PersonId } from '../story/people';
import { clock } from '../race/hud';
import { Hud, type Fate } from './hud';
import { Lamps } from './lamps';
import { even, Form } from '../game/form';
import { Kind, Still } from '../pastime/kind';
import { across, nearer } from '../pastime/small';
import { wayTo } from '../pastime/nudge';
import { findWaters, SPREAD, type Waters } from './waters';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  screen: HTMLElement;
  player: Player;
  boat: Currach;
  pier: { position: THREE.Vector3; yaw: number };
  weather: { day: number; stormOverride: number | null };
  /** A second boat, for turning over. */
  spare(): Currach;
  /** 0..1 of the way to black. */
  veil(k: number): void;
  /** Shakes the picture. */
  jolt(amount: number): void;
  say(lines: StoryLine[]): void;
}

/** Who was in the boat, and where each of them ends up in hers: across, up, along, and which way they sit. */
const LOST: { id: PersonId; name: string; his: string; seat: [number, number, number]; yaw: number }[] = [
  { id: 'colm', name: 'Colm', seat: [0.24, 0.02, -1.36], his: 'his', yaw: 0 },
  { id: 'ingrid', name: 'Ingrid', his: 'her', seat: [-0.24, 0.02, -1.36], yaw: 0 },
  { id: 'packie', name: 'Packie', his: 'his', seat: [0, 0.02, 1.32], yaw: Math.PI },
];
const NIGHT = 0.925;
const DAWN = 0.262;
const GALE = 0.8;
/** Seconds they can last, more or less. */
const COLD = 165;
/** How near the boat has to be, and how slow. */
const NEAR = 4.4;
const SLOW = 2.6;
const HOME = 13;
const HAUL = 1.15;
/** Seconds to get to somebody's hand, and to hold on to it: longer for the first. */
const REACH = 1.25;
const HOLD = [2.7, 1.9, 2.3];
/** Holding nothing for this long, she loses them. */
const LOOSE = 1.5;
/** The great sea: how far off it is seen, how fast it comes, how high it stands, and how near to head on will do. */
const SEEN = 92;
const RUNS = 9.6;
const TALL = 7.6;
const TRUE = 0.8;
/** Which way to look, to look at it. */
const INTO = Math.atan2(-ROLLERS[0].x, -ROLLERS[0].z);
/** One tin over the side, in seconds. */
const SCOOP = 0.8;
/** How far off the last of them is when it has gone by. */
const APART = 50;
/** On the way home, seconds of watching them before it is the pier. */
const EASY = 8;
const KEY = 'skerrylight:callout:';
const BEST = `${KEY}2:`;

const RED = new THREE.Color(1, 0.13, 0.07);
const TAPE = new THREE.Color(0.85, 0.95, 1);
const WARM = new THREE.Color(1, 0.62, 0.22);

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const about = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const hips = new THREE.Vector3();
const ankle = new THREE.Vector3();
const knee = new THREE.Vector3(0, 0.3, 1);
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();
const flat = new THREE.Euler();
const hands = [new Hold(), new Hold()];
const swell: Swell = { height: 0, slopeX: 0, slopeZ: 0 };

interface Soul {
  name: string;
  fate: Fate;
  at: THREE.Vector3;
  left: number;
  last: number;
  /** Seconds since she got hold of them, or -1. */
  haul: number;
  flash: number;
  whistle: number;
  who: Borrowed | null;
  figure: Figure | null;
  jacket: THREE.Mesh | null;
  yaw: number;
}
type Scene = 'haul' | 'sea' | 'bail' | null;
type Phase = 'black' | 'call' | 'out' | 'home' | 'morning' | 'over';

export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const waters = findWaters(deps.world, deps.world.colliders, deps.boat.mooring.position);
  if (!waters.length || !deps.life.people?.borrow) return null;
  const { step } = deps.boat;
  // By the root of the pier, clear of the boat's own prompt and of the race's.
  const back = { x: step.position.x - Math.sin(deps.pier.yaw) * 17, z: step.position.z - Math.cos(deps.pier.yaw) * 17 };
  return {
    id: 'callout', label: 'the call-out', sport: new CallOut(ctx, deps, waters),
    position: new THREE.Vector3(back.x, deps.world.heightAt(back.x, back.z), back.z), radius: 3.6,
    start: { ...back, yaw: deps.pier.yaw }, hour: NIGHT, lit: 5,
  };
}

class CallOut implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private lamps: Lamps;
  private bell: THREE.Group;
  private wreck: Currach | null = null;
  private souls: Soul[] = LOST.map(({ name }) => ({
    name, fate: 'water', at: new THREE.Vector3(), left: 1, last: COLD, haul: -1, flash: 0, whistle: 0, who: null, figure: null, jacket: null, yaw: 0,
  }));
  private keeper: { who: Borrowed; figure: Figure } | null = null;
  private phase: Phase = 'black';
  private t = 0;
  private time = 0;
  private dark = 0;
  private spot: Waters;
  private calls = 0;
  private still = new Still();
  private owed = new Kind(KEY);
  private was: { day: number; storm: number | null } | null = null;
  private flare = { at: new THREE.Vector3(), v: new THREE.Vector3(), left: 0, wait: 0 };
  private held = false;
  private saidNear = false;
  /** Seconds since she last had a hold of anyone or was close to them. */
  private astray = 0;
  /** 0..1 how near she is to one of them. */
  private close = 0;
  private scene: Scene = null;
  /** Whoever she has by the hand, or is about to. `far` is how far along the holding is. */
  private grip: { soul: Soul; t: number; far: number; loose: number; slips: number; side: 1 | -1; from: THREE.Vector3; at: THREE.Vector3 } | null = null;
  private sea: 'none' | 'due' | 'done' = 'none';
  private wait = 0;
  private met = false;
  /** 0..1 how much of it is in the boat. */
  private level = 0;
  private scoop = 1;
  private idle = 0;
  private wet: THREE.Mesh;
  private tin: THREE.Mesh;
  /** Seconds since there was only one of them left, or since there was nobody left to look for; -1 before. */
  private last = -1;
  private relief = -1;
  /** How hard the boat pulls: more with a crew in her. */
  private strength = 1;
  /** While this lasts, the whistle that has just been blown is being pointed at. */
  private heard = 0;
  private yaw = 0;
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fresh = true;
  private random;

  constructor(private ctx: Ctx, private deps: Deps, private waters: Waters[]) {
    this.random = ctx.rng('callout');
    this.spot = waters[0];
    this.hud = new Hud(deps.screen, LOST.map((l) => l.name));
    // Three jackets, the flare, and the pier.
    this.lamps = new Lamps(ctx.uniforms, LOST.length + 2);
    this.lamps.object.visible = false;
    this.bell = makeBell(ctx.quality !== 'low');
    const { step } = deps.boat;
    const s = Math.sin(deps.pier.yaw);
    const c = Math.cos(deps.pier.yaw);
    const x = step.position.x - s * 17 + c * 1.5;
    const z = step.position.z - c * 17 - s * 1.5;
    const y = deps.world.heightAt(x, z);
    this.bell.position.set(x, y, z);
    this.bell.rotation.y = deps.pier.yaw + Math.PI;
    this.colliders.push({ kind: 'cylinder', x, z, r: 0.16, y0: y - 1, y1: y + 2.3 });
    this.object.add(this.bell, this.lamps.object);
    this.wet = new THREE.Mesh(bilge(), new THREE.MeshStandardMaterial({ color: 0x1c3a41, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.86 }));
    this.wet.renderOrder = 8;
    this.tin = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.17, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xb9bdb6, roughness: 0.4, metalness: 0.7, side: THREE.DoubleSide }));
    this.wet.visible = this.tin.visible = false;
  }

  prompt(): string | null {
    const { state, boat } = this.deps;
    // Not on the night of the gale: that rescue is in the story, and comes when it comes.
    if (state.week && state.weekDay === 6) return null;
    return state.lit >= 5 && Math.abs(state.tide) < 0.5 && !boat.manned && !state.player.riding ? 'Ring the bell: go out on a call' : null;
  }
  use(): void {
    this.ctx.events.emit('callout:bell', { position: this.bell.position });
    this.start(0.9);
  }
  begin(): void {
    this.start(0);
  }

  private start(fade: number): void {
    const { weather } = this.deps;
    this.strength = this.deps.boat.vigour;
    this.was ??= { day: weather.day, storm: weather.stormOverride };
    this.active = true;
    this.dark = fade;
    this.phase = 'black';
    this.t = 0;
    this.hud.show(true);
    if (!fade) this.goOut();
  }

  /** In the dark: the night comes down, and everybody is put where they were when the boat went over. */
  private goOut(): void {
    const { deps, souls, spot: before } = this;
    const { boat, player, state, weather, life } = deps;
    weather.day = NIGHT;
    weather.stormOverride = state.storm = GALE;
    const others = this.waters.filter((s) => s !== before || this.calls === 0);
    this.spot = others.length ? others[Math.floor(this.random() * others.length)] : before;
    this.calls++;
    try {
      this.brought = !!localStorage.getItem(BEST + this.ctx.seed);
    } catch { /* storage is off: it stays gentle */ }
    this.time = this.t = this.close = 0;
    this.phase = 'call';
    this.saidNear = false;
    this.astray = 0;
    this.still.reset();
    this.fresh = true;

    this.settle();
    boat.hull.add(this.wet, this.tin);
    boat.moor();
    boat.afloat.yaw = boat.mooring.yaw;
    boat.manned = true;
    player.boat = boat;
    state.player.boat = boat.afloat;
    state.player.position.copy(boat.afloat.position);
    state.player.gesture = 'none';
    this.yaw = state.player.yaw = boat.afloat.yaw;
    life.command({ do: 'follow' });

    this.wreck ??= deps.spare();
    if (!this.wreck.object.parent) this.object.add(this.wreck.object);
    this.wreck.object.visible = true;
    this.wreck.afloat.position.set(this.spot.x, 0, this.spot.z);
    this.wreck.afloat.yaw = this.random() * 6;

    const first = this.random() * Math.PI * 2;
    souls.forEach((s, i) => {
      const a = first + (i / souls.length) * Math.PI * 2 + (this.random() - 0.5) * 0.7;
      const r = lerp(13, (SPREAD - 6) * (1 - 0.22 * this.owed.help), (i + this.random() * 0.6) / souls.length);
      s.at.set(this.spot.x + Math.sin(a) * r, 0, this.spot.z + Math.cos(a) * r);
      s.last = COLD * (1 + 0.15 * this.gentle - 0.4 * this.form.level) * (0.94 + 0.12 * this.random());
      Object.assign(s, { fate: 'water', left: 1, haul: -1, flash: 0, whistle: 1.5 + i * 2.3, yaw: a });
    });
    this.lamps.clear();
    this.lamps.object.visible = true;
    const pierLamp = this.lamps.list[LOST.length + 1];
    pierLamp.at.copy(boat.step.position).setY(boat.step.position.y + 1.75);
    pierLamp.color.copy(WARM);
    pierLamp.size = 5;
    pierLamp.strength = 1;
    this.flare.left = 0;
    this.flare.wait = 0.9;
    this.hud.over(false);
    this.hud.tip('');
    this.hud.shout('');
    deps.say(this.calls === 1
      ? [{ text: 'Ingrid wanted a picture of a storm petrel. Colm had the boat. Packie said he knew the rocks.', hold: 5.4 }]
      : [{ text: ['Another flare. The same three. Colm says it was the wind.', 'They went back out for the camera.', 'Packie says this time it was the rocks that moved.'][this.calls % 3], hold: 4.4 }]);
  }

  play(dt: number, input: Input): void {
    const { deps, hud } = this;
    const { state } = deps;
    this.t += dt;
    const asked = hud.ask(input);
    if (asked === 'leave') return this.stop();
    if (asked === 'again') {
      this.dark = 0.9;
      this.phase = 'black';
      this.t = 0;
      hud.over(false);
    }
    if (this.phase === 'black') {
      deps.veil(smooth(clamp(this.t / this.dark)));
      if (this.t < this.dark) return;
      this.goOut();
    }
    if (this.phase === 'call') deps.veil(1 - smooth(clamp(this.t / 1.1)));
    // The boat has a lamp of its own.
    state.player.flame = 1;

    const { move } = input;
    const down = input.useHeld || input.jumpHeld || hud.holding;
    const pressed = (down && !this.held) || hud.pressed || input.take('use') || input.take('confirm');
    this.held = down;
    hud.pressed = false;
    input.take('jump');

    if (this.phase === 'call' || this.phase === 'out' || this.phase === 'home') this.rowing(dt, input, move);
    if (this.phase === 'call' && this.t > 6.2) {
      this.phase = 'out';
      this.t = 0;
    }
    if (this.phase === 'out') this.search(dt, input, pressed, down);
    if (this.phase === 'home') {
      deps.veil(smooth(clamp((this.t - 1.6) / 1)));
      if (this.t > 2.6) this.morning();
    } else if (this.phase === 'morning') {
      deps.veil(1 - smooth(clamp(this.t / 1.6)));
      if (this.t > 5.5) {
        this.phase = 'over';
        hud.over(true);
      }
    }
    this.people(dt);
    this.lights(dt);
  }

  /** How gently it goes with her: until she has brought all three home once, and after a bad night of it. */
  private get gentle(): number {
    return even.on ? 0 : Math.max(this.owed.help, this.brought ? 0 : 1);
  }
  private brought = false;
  /** Seconds somebody has been within reach. */
  private beside = 0;
  /** Every night that goes well, the next one is colder and blows harder. */
  private form = new Form(`${KEY}form`);
  /** Whoever is nearest in the water. */
  private nearest(): { soul: Soul; far: number } | null {
    const { position } = this.deps.boat.afloat;
    let best: { soul: Soul; far: number } | null = null;
    for (const soul of this.souls) {
      if (soul.fate !== 'water') continue;
      const far = Math.hypot(soul.at.x - position.x, soul.at.z - position.z);
      if (!best || far < best.far) best = { soul, far };
    }
    return best;
  }

  private rowing(dt: number, input: Input, move: { x: number; y: number }): void {
    const { deps } = this;
    const { boat, player, state } = deps;
    const { afloat } = boat;
    const { scene, relief } = this;
    if (scene === 'sea') {
      // The picture looks at the sea that is coming, so forward is into it.
      input.run = true;
      player.enabled = true;
      player.update(dt, input, INTO);
      this.yaw = dampAngle(this.yaw, INTO, 2.2, dt);
      return;
    }
    const free = this.phase === 'out' && !scene;
    const back = move.y < -0.3;
    let go = free && !back ? Math.max(move.y, Math.abs(move.x) * 0.45) : 0;
    let want = afloat.yaw - clamp(move.x, -1, 1) * 1.25;
    // She is on her way out while the story is told: straight off the pier's end, then round towards the flare.
    if (this.phase === 'call') {
      go = 1;
      want = this.t < 3.4 ? boat.mooring.yaw : Math.atan2(this.spot.x - afloat.position.x, this.spot.z - afloat.position.z);
    } else if (relief >= 0 && !scene) {
      // They all have an oar now, and she knows the way.
      const { position } = boat.mooring;
      go = Math.max(go, 0.62);
      if (Math.abs(move.x) < 0.3) want = Math.atan2(position.x - afloat.position.x, position.z - afloat.position.z);
    } else if (scene === 'haul') afloat.speed *= Math.exp(-2.4 * dt);
    else if (back) afloat.speed *= Math.exp(-1.7 * dt);
    else if (go > 0) {
      // A late hand turns too far, and goes round and round somebody. The bow stops at them, and for a beginner she eases off beside them.
      const near = this.nearest();
      if (near) {
        const { at } = near.soul;
        const off = angleTo(afloat.yaw, Math.atan2(at.x - afloat.position.x, at.z - afloat.position.z));
        const asked = angleTo(afloat.yaw, want);
        if (Math.abs(asked) < 0.35 ? this.gentle && Math.abs(off) < 0.8 : asked * off > 0 && Math.abs(off) < Math.abs(asked)) want = afloat.yaw + off;
        if (this.gentle && near.far < 12 && Math.abs(off) < 0.9) {
          go = near.far < NEAR ? 0 : Math.min(go, 0.4);
          if (afloat.speed > SLOW * 0.8) afloat.speed *= Math.exp(-1.7 * dt);
        }
      }
    }
    move.x = 0;
    move.y = go > 0.08 ? Math.max(0.35, go) : 0;
    input.run = true;
    player.enabled = true;
    player.update(dt, input, want);
    // The wind has a say in it.
    if (this.phase === 'out' && !scene && relief < 0) {
      const by = (0.42 + 0.7 * this.form.level) * dt;
      afloat.position.x += state.wind.x * by;
      afloat.position.z += state.wind.z * by;
    }
    this.yaw = dampAngle(this.yaw, afloat.yaw, 2.2, dt);
    state.player.velocity.set(Math.sin(afloat.yaw) * afloat.speed, 0, Math.cos(afloat.yaw) * afloat.speed);
  }

  private search(dt: number, input: Input, pressed: boolean, down: boolean): void {
    const { hud, souls, ctx, deps } = this;
    const { afloat, mooring } = deps.boat;
    this.still.update(dt, input);
    const touch = input.device === 'touch';
    this.weather(dt);
    if (this.scene) {
      // Nobody gets any colder while there is only one thing to be done, and the clock waits as well.
      this.still.reset();
      const key = touch ? '' : `<kbd>${input.device === 'gamepad' ? 'X' : 'E'}</kbd> `;
      hud.nudge.show(this.scene === 'sea' && !this.met && Math.abs(angleTo(afloat.yaw, INTO)) > 0.3 ? 'up' : '', input.device);
      if (this.scene === 'haul') this.hauling(dt, down, key);
      else if (this.scene === 'sea') this.wave(dt, touch ? 'Drag up' : input.device === 'gamepad' ? 'Push the stick up' : 'Hold <kbd>W</kbd>');
      else this.bailing(dt, pressed, down, key);
      souls.forEach((s, i) => hud.person(i, s.fate, s.left));
      return;
    }
    if (great.high > 0 && (great.high -= dt * 1.5) <= 0) great.high = 0;
    if (this.sea === 'due' && (this.wait -= dt) <= 0) return this.rise();
    if (this.relief >= 0) return this.homeward(dt);
    this.time += dt;
    hud.time(this.time);
    if (this.last >= 0) this.last += dt;
    this.heard -= dt;
    let near: Soul | null = null;
    let far = Infinity;
    for (const s of souls) {
      if (s.fate !== 'water') continue;
      if (this.last < 0 || this.last > 9) s.left = Math.max(0, s.left - dt / s.last);
      if (s.left <= 0) {
        s.fate = 'gone';
        ctx.events.emit('callout:gone', { position: s.at, who: LOST[souls.indexOf(s)].id });
        deps.say([{ text: `The Arranmore lifeboat has ${s.name}. I can see her lights.`, hold: 3.6 }]);
        continue;
      }
      const d = Math.hypot(s.at.x - afloat.position.x, s.at.z - afloat.position.z);
      if (d < far) [near, far] = [s, d];
      // The swell sets towards the boat, for a beginner.
      if (this.gentle && d > 3) {
        const by = ((this.time > 35 && souls.every((o) => o.fate !== 'aboard') ? 1.4 : 0.3 * this.gentle) * dt) / d;
        s.at.x += (afloat.position.x - s.at.x) * by;
        s.at.z += (afloat.position.z - s.at.z) * by;
      }
    }
    this.close = damp(this.close, clamp((19 - far) / 8), 2, dt);
    const reach = !!near && far < NEAR * (1 + 0.2 * this.owed.help);
    const slow = Math.abs(afloat.speed) < SLOW * (1 + 0.35 * this.owed.help);
    hud.reach(reach && slow ? `${touch ? '' : `<kbd>${input.device === 'gamepad' ? 'X' : 'E'}</kbd> `}Haul ${near!.name} in` : null);
    // Left beside her long enough, they get a hand to the side by themselves.
    this.beside = reach && slow && this.gentle ? this.beside + dt : 0;
    if (reach && slow && (pressed || this.beside > 3.5)) {
      this.beside = 0;
      return this.take(near!);
    }
    const wet = souls.filter((s) => s.fate === 'water').length;
    const aboard = souls.filter((s) => s.fate === 'aboard').length;
    if (!this.saidNear && far < 55) {
      this.saidNear = true;
      deps.say([{ text: 'I hear a whistle. Keep blowing!', hold: 3 }]);
    }
    this.astray = far < 32 ? 12 : this.astray + dt;
    const steer = touch ? 'Drag to row' : input.device === 'gamepad' ? 'Row with the stick' : 'Row with <kbd>W</kbd> <kbd>A</kbd> <kbd>D</kbd>';
    hud.tip(
      reach && !slow ? `Too fast. ${touch ? 'Let go' : input.device === 'gamepad' ? 'Pull back' : 'Hold <kbd>S</kbd>'} to slow her`
      : this.time < 7 ? `${steer}. Head for the flare`
      : this.time < 15 ? 'Watch the water: their jackets flash when a lamp sweeps over them'
      : this.still.wondering ? `${steer}${near ? `. A whistle, ${this.toward(near.at)}` : ''}`
      : this.last >= 0 && near && far > 9 && (this.heard > 0 || this.last > 30) ? `A whistle, ${this.toward(near.at)}`
      : near && this.astray > 26 - 6 * this.owed.help ? `A whistle, ${this.toward(near.at)}`
      : '',
    );
    // The oars, drawn, for whoever has not found them yet or has let them go.
    const to = near?.at;
    const lost = !(reach && slow) && to && far > 12 && (this.time < 7 || this.still.wondering || this.gentle > 0);
    hud.nudge.show(lost ? wayTo(angleTo(this.yaw, Math.atan2(to.x - afloat.position.x, to.z - afloat.position.z)), 0.3) : '', input.device);
    souls.forEach((s, i) => hud.person(i, s.fate, s.left));
    // Nobody at the oars: the others will see to it.
    if (this.still.gone) return this.finish(aboard);
    if (wet === 0) {
      if (!aboard) return this.finish(0);
      this.relief = 0;
      this.astray = 0;
      hud.reach(null);
      hud.tip('');
      hud.nudge.show('', input.device);
      hud.scene('relief');
      ctx.events.emit('callout:beat', { what: 'relief', position: afloat.position });
    }
  }

  /** It blows hard until there is only one left, quieter then so that he can be heard, and goes down altogether on the way home. */
  private weather(dt: number): void {
    const { weather, state } = this.deps;
    const to = this.relief >= 0 ? 0.24 : this.last >= 0 ? 0.62 : GALE;
    weather.stormOverride = state.storm = damp(state.storm, to, this.relief >= 0 ? 0.32 : 0.5, dt);
  }

  /** Alongside: she puts out her hand. */
  private take(soul: Soul): void {
    const { deps, ctx, hud } = this;
    const { afloat } = deps.boat;
    // On whichever side of her he is.
    const side = Math.sin(angleTo(afloat.yaw, Math.atan2(soul.at.x - afloat.position.x, soul.at.z - afloat.position.z))) > 0 ? 1 : -1;
    this.grip = { soul, t: 0, far: 0, loose: 0, slips: 0, side, from: soul.at.clone(), at: new THREE.Vector3() };
    this.scene = 'haul';
    deps.boat.shipped = true;
    hud.scene('haul');
    hud.tip('');
    this.fresh = true;
    ctx.events.emit('boat:pot', { position: soul.at, index: -1, found: false });
    ctx.events.emit('callout:beat', { what: 'haul', position: soul.at, side, who: LOST[this.souls.indexOf(soul)].id });
  }

  /** The boat goes away from him and comes back, and all she has to do is not let go. After a slip or two somebody has her by the coat and it can't be lost. */
  private hauling(dt: number, down: boolean, key: string): void {
    const { hud, deps, ctx, souls } = this;
    const g = this.grip!;
    const { soul, side } = g;
    const { boat } = deps;
    const { afloat } = boat;
    g.t += dt;
    const on = clamp((g.t - 0.35) / 0.8);
    // Between the two of them, over the rail, and further out as the boat lifts away.
    const away = soul.haul >= 0 ? 0 : Math.sin(Math.PI * clamp(g.far * 1.45));
    g.at.set(side * (0.74 - 0.02 * away), 0.5 + 0.02 * away, 0.1);
    const pull = soul.haul >= 0 ? 1 - 0.6 * smooth(clamp(soul.haul / HAUL)) : 1;
    const w = smooth(on) * pull;
    if (afloat.reach) {
      afloat.reach.at.copy(g.at);
      afloat.reach.w = w;
    } else afloat.reach = { at: g.at.clone(), side, w };
    if (soul.haul >= 0) {
      boat.list = damp(boat.list, 0, 1.6, dt);
      hud.reach(null);
      hud.tip(soul.haul < HAUL ? `${soul.name} is coming in over the side` : '');
      if (soul.haul < HAUL) return;
      // Out of the picture and back to the oars.
      this.scene = this.grip = null;
      this.fresh = true;
      afloat.reach = undefined;
      boat.shipped = false;
      boat.list = 0;
      hud.scene('');
      ctx.events.emit('callout:beat', { what: 'in', position: afloat.position, side, who: LOST[souls.indexOf(soul)].id });
      const left = souls.filter((s) => s.fate === 'water').length;
      if (left === 1 && this.sea === 'none') {
        this.sea = 'due';
        // What is said about whoever that was is let finish.
        this.wait = this.crewed ? 6 : 4;
      }
      return;
    }
    const sure = g.slips > 1 - Math.min(1, this.owed.help);
    const holding = down || (sure && g.t > REACH + 0.8);
    hud.reach(g.t > 0.4 ? `${key}Hold on` : null, g.far);
    if (g.t < REACH) {
      hud.tip(g.slips ? (sure && this.crewed ? 'They have you by the coat' : 'Slipped. Again') : '');
      boat.list = damp(boat.list, -side * 0.1, 3, dt);
      return;
    }
    hud.tip(down ? '' : 'Hold it down');
    if (holding) {
      g.loose = Math.max(0, g.loose - dt * 2);
      g.far += dt / HOLD[Math.min(2, souls.filter((s) => s.fate === 'aboard').length)] * (down ? 1 : 0.7);
    } else if ((g.loose += dt) > LOOSE) {
      Object.assign(g, { t: 0, far: 0, loose: 0, slips: g.slips + 1 });
      ctx.events.emit('callout:beat', { what: 'slip', position: soul.at, side });
      return;
    }
    // Away from him, and then down to him.
    boat.list = damp(boat.list, side * (0.13 * away - 0.16 * smoothstep(0.72, 1, g.far)), 5, dt);
    if (g.far >= 1) {
      soul.haul = 0;
      hud.reach(null);
      hud.tip('');
      deps.jolt(0.25);
      ctx.events.emit('player:splash', { position: soul.at.clone() });
    }
  }

  /** In the week there are three more at the oars. From the title she is on her own. */
  private get crewed(): boolean {
    return inTheDay.on && !this.keeper;
  }

  /** Far out, higher than anything behind it. */
  private rise(): void {
    const { deps, hud, ctx } = this;
    const { position } = deps.boat.afloat;
    const [{ x, z }] = ROLLERS;
    this.sea = 'done';
    this.scene = 'sea';
    this.met = false;
    this.fresh = true;
    great.at = position.x * x + position.z * z - SEEN;
    great.high = 0.01;
    hud.reach(null);
    hud.scene('sea');
    const text = 'Big one! Put her nose into it!';
    deps.say([this.crewed ? { text, hold: 3.2, who: 'Sorcha' } : { text: 'Oh, that is a big one. Put her nose into it.', hold: 3.4 }]);
    ctx.events.emit('callout:beat', { what: 'sea', position });
  }

  private wave(dt: number, how: string): void {
    const { deps, hud, ctx } = this;
    const { boat } = deps;
    const { position, yaw } = boat.afloat;
    const [{ x, z }] = ROLLERS;
    great.at += RUNS * dt;
    const to = position.x * x + position.z * z - great.at;
    if (!this.met) great.high = TALL * smooth(clamp((SEEN + 4 - to) / 34));
    const off = Math.abs(angleTo(yaw, INTO));
    const well = off < TRUE + 0.12 * this.owed.help;
    if (!this.met) hud.tip(well ? 'Hold her there' : `${how} to turn her into it`);
    if (!this.met && to < 4) {
      this.met = true;
      hud.tip('');
      hud.nudge.show('', 'keyboard');
      deps.jolt(well ? 0.5 : 1.3);
      this.level = well ? 0 : 0.64;
      ctx.events.emit('callout:beat', { what: well ? 'over' : 'filled', position });
      for (const s of well ? [1.6] : [0.7, 0, -0.7]) ctx.events.emit('player:splash', { position: v.set(well ? 0 : 0.7, 0.5, s).applyMatrix4(boat.hull.matrixWorld).clone() });
      deps.say([{ text: well ? 'Up. Up. And over.' : 'Half of it came in. Bail!', hold: 2.6 }]);
    }
    if (this.met) {
      // Knocked over on her side by it, if it was not met.
      boat.list = this.level > 0 ? 0.42 * Math.exp(-((to + 1) * (to + 1)) / 30) * Math.sign(Math.sin(angleTo(yaw, INTO)) || 1) : 0;
      if (to < (this.level > 0 ? -12 : -20)) this.passed();
    }
  }

  private passed(): void {
    const { hud, deps } = this;
    deps.boat.list = 0;
    this.fresh = true;
    if (this.level > 0) {
      this.scene = 'bail';
      this.scoop = 1;
      this.idle = 0;
      hud.scene('bail');
      return;
    }
    this.scene = null;
    hud.scene('');
    this.alone();
  }

  private bailing(dt: number, pressed: boolean, down: boolean, key: string): void {
    const { hud, deps, ctx } = this;
    const { boat } = deps;
    const { afloat } = boat;
    afloat.bail = 1;
    this.idle += dt;
    if (great.high > 0) great.high = Math.max(0, great.high - dt * 2);
    afloat.speed *= Math.exp(-1.2 * dt);
    if (this.scoop < 1) {
      this.scoop = Math.min(1, this.scoop + dt / SCOOP);
      if (this.scoop >= 1) {
        this.level -= 0.14;
        ctx.events.emit('player:splash', { position: v.set(-1.1, 0.7, 0.2).applyMatrix4(boat.hull.matrixWorld).clone() });
      }
    } else if (pressed || down) {
      this.scoop = 0;
      this.idle = 0;
      ctx.events.emit('callout:beat', { what: 'bail', position: afloat.position });
    } else if (this.idle > 3) this.level -= 0.09 * dt; // The others have hats.
    afloat.scoop = this.scoop;
    hud.reach(`${key}Scoop`);
    hud.tip(this.idle > 1 ? 'Throw it back out' : '');
    hud.bail(Math.max(0, this.level));
    if (this.level > 0.06) return;
    this.level = 0;
    afloat.bail = 0;
    this.scene = null;
    this.fresh = true;
    hud.bail(null);
    hud.reach(null);
    hud.scene('');
    ctx.events.emit('callout:beat', { what: 'dry', position: afloat.position });
    this.alone();
  }

  /** It has carried the last of them off somewhere, out of sight, with his light nearly done. */
  private alone(): void {
    const { souls, spot, deps, ctx } = this;
    const { position } = deps.boat.afloat;
    const i = souls.findIndex((s) => s.fate === 'water');
    if (i < 0) return;
    const s = souls[i];
    let best = Infinity;
    const far = APART - 5 * this.owed.help;
    for (let k = 0; k < 48; k++) {
      const a = (k / 24) * Math.PI * 2;
      const r = k < 24 ? SPREAD - 4 : SPREAD * 0.55;
      const x = spot.x + Math.sin(a) * r;
      const z = spot.z + Math.cos(a) * r;
      const by = Math.abs(Math.hypot(x - position.x, z - position.z) - far) + 0.12 * Math.hypot(x - s.at.x, z - s.at.z);
      if (by < best) [best, v.x, v.z] = [by, x, z];
    }
    s.at.set(v.x, 0, v.z);
    s.left = Math.max(s.left, 0.3);
    s.whistle = 1.6;
    this.last = 0;
    this.heard = 0;
    const { name, his } = LOST[i];
    deps.say([
      { text: `Where is ${name}? I can't see ${his} light.`, hold: 3 },
      { text: 'Whisht. Listen.', hold: 2.4 },
    ]);
    ctx.events.emit('callout:beat', { what: 'quiet', position: s.at, who: LOST[i].id });
  }

  /** Nothing left to find. A while of looking at them all, and then the lamp on the pier. */
  private homeward(dt: number): void {
    const { deps, hud, spot, relief: was } = this;
    const { boat } = deps;
    const { afloat, mooring } = boat;
    this.relief += dt;
    boat.vigour = this.strength + 0.3;
    const t = this.relief;
    if (t < EASY + 0.9) deps.veil(smooth(clamp((t - EASY) / 0.8)));
    else {
      if (was < EASY + 0.9) {
        // The most of the way is let go by.
        const a = Math.atan2(spot.x - mooring.position.x, spot.z - mooring.position.z);
        const far = Math.min(52, Math.hypot(afloat.position.x - mooring.position.x, afloat.position.z - mooring.position.z));
        afloat.position.x = mooring.position.x + Math.sin(a) * far;
        afloat.position.z = mooring.position.z + Math.cos(a) * far;
        this.yaw = afloat.yaw = a + Math.PI;
        this.fresh = true;
        hud.scene('');
      }
      deps.veil(1 - smooth(clamp((t - EASY - 1) / 0.9)));
      hud.tip('Home, to the light on the pier');
      if (Math.hypot(afloat.position.x - mooring.position.x, afloat.position.z - mooring.position.z) < HOME) this.finish(this.souls.filter((s) => s.fate === 'aboard').length);
    }
  }

  /** The boat and the sea as they were before any of it. */
  private settle(): void {
    const { boat } = this.deps;
    great.high = 0;
    boat.list = 0;
    boat.vigour = this.strength;
    boat.shipped = false;
    boat.afloat.bail = 0;
    boat.afloat.reach = undefined;
    this.scene = this.grip = null;
    this.sea = 'none';
    this.last = this.relief = -1;
    this.level = this.heard = 0;
    this.hud.bail(null);
    this.hud.scene('');
  }

  /** The water in her, and the tin. */
  private flooded(): void {
    const { wet, tin, level, deps } = this;
    const { hull, afloat } = deps.boat;
    wet.visible = level > 0.02;
    if (wet.visible) {
      wet.position.y = -0.1 + 0.3 * level;
      wet.scale.set(0.62 + 0.38 * level, 1, 0.78 + 0.22 * level);
      // It runs to whichever end is down.
      v.set(0, 1, 0).applyQuaternion(q.copy(hull.quaternion).invert());
      wet.quaternion.setFromUnitVectors(Y, w.copy(Y).lerp(v, 0.45).normalize());
    }
    const { bail = 0, scoop = 0 } = afloat;
    tin.visible = !!bail;
    if (!bail) return;
    // Where her hand is: she sits the other way round from the boat.
    const up = smoothstep(0.28, 0.62, scoop) * (1 - smoothstep(0.78, 1, scoop));
    tin.position.set(-lerp(0.12, 0.74, up) * bail, lerp(0.13, 0.7, up) + 0.12 * Math.sin(Math.PI * clamp((scoop - 0.3) / 0.4)), -lerp(0.5, 0.3, up));
    tin.rotation.set(0.35, 0, 1.9 * bail * smoothstep(0.42, 0.62, scoop) * (1 - smoothstep(0.8, 1, scoop)));
  }

  /** Where somebody is, as she would say it from the bow. */
  private toward(at: THREE.Vector3): string {
    const { position } = this.deps.boat.afloat;
    const off = angleTo(this.yaw, Math.atan2(at.x - position.x, at.z - position.z));
    const wide = Math.abs(off);
    return wide < 0.35 ? 'straight ahead' : wide > 2.4 ? 'behind you' : `${wide < 1 ? 'ahead and ' : ''}to the ${off > 0 ? 'left' : 'right'}`;
  }

  private finish(aboard: number): void {
    const { hud, ctx, time } = this;
    this.phase = 'home';
    this.t = 0;
    this.scene = null;
    hud.reach(null);
    hud.nudge.show('', 'keyboard');
    hud.tip('');
    const many = ['None', 'One', 'Two', 'All three'][aboard];
    hud.shout(aboard === 3 ? 'All three home' : aboard ? `${many} home` : 'The lifeboat got there first');
    let best = Infinity;
    try {
      best = Number(localStorage.getItem(BEST + ctx.seed)) || Infinity;
      if (aboard === 3 && time < best) localStorage.setItem(BEST + ctx.seed, time.toFixed(2));
    } catch { /* Private windows keep nothing. */ }
    this.told = aboard < 3
      ? 'The Arranmore lifeboat has the rest. Everybody is accounted for.'
      : time < best ? (best < Infinity ? `${clock(time)}. Your quickest yet, by ${(best - time).toFixed(1)} seconds.` : `${clock(time)}, and nobody the worse for it.`)
      : `${clock(time)}. Your quickest is ${clock(best)}.`;
    const cold = Math.min(...this.souls.map((s) => s.left));
    const score = upTo('callout', [5, 45, 70, 100][aboard], this.form.level > 0.3 && cold >= 0.45 && !this.owed.help);
    if (!this.owed.help || aboard < 2) this.form.raced(aboard === 3 ? 1 : aboard < 2 ? 3 : 2, 3);
    this.owed.went(aboard > 2 ? 'well' : aboard < 2 ? 'badly' : 'so-so');
    hud.ending = {
      title: aboard === 3 ? 'All three home' : aboard ? `${many} home` : 'The lifeboat got there first', result: aboard ? clock(time) : 'Nobody lost',
      shells: worth('callout', score),
      best: aboard === 3 ? (time < best ? (best < Infinity ? `Your quickest yet, by ${(best - time).toFixed(1)} seconds` : undefined) : `Your quickest is ${clock(best)}`) : undefined,
      hint: aboard === 3 && score < 100 && !this.deps.state.week ? this.form.level > 0.3 ? 'For the third shell, bring all three home again with nobody\'s bar under half. The nights are getting colder.' : 'The next night is colder, and blows harder. Bring all three home from it.'
        : aboard === 3 ? 'The bars over their names say who is coldest. Going to them first saves the most time.'
        : aboard === 0 ? 'Row for the nearest white flash, and let her slow down beside it. Then you can haul them in.'
        : 'Stop and watch: a jacket flashes when the lamp sweeps over it. Go first to whoever has the shortest bar.',
      again: 'Another call',
    };
    ctx.events.emit('callout:home', { position: this.deps.boat.step.position, saved: aboard });
    ctx.events.emit('sport:result', { id: 'callout', score, note: aboard ? `${many} home, in ${clock(time)}` : 'The lifeboat got there first' });
  }
  private told = '';

  /** The storm blown out, and all of them on the pier. */
  private morning(): void {
    const { deps, hud, souls } = this;
    const { weather, state, boat, player, life } = deps;
    this.phase = 'morning';
    this.t = 0;
    this.fresh = true;
    this.settle();
    weather.day = DAWN;
    weather.stormOverride = state.storm = 0.06;
    this.lamps.object.visible = false;
    if (this.wreck) this.wreck.object.visible = false;
    boat.moor();
    boat.manned = false;
    player.boat = null;
    state.player.boat = null;
    const out = this.along(0, 0, v);
    player.place(out, deps.pier.yaw + Math.PI + 0.25);
    life.placeDog(this.along(0.9, 0.85, w), deps.pier.yaw + Math.PI - 0.2);
    life.command({ do: 'sit', at: this.along(0.9, 0.85, w).clone(), yaw: deps.pier.yaw + Math.PI - 0.2 });
    state.player.velocity.set(0, 0, 0);
    hud.shout('');
    hud.tip(this.told);
    const saved = souls.some((s) => s.fate === 'aboard');
    deps.say(saved
      ? [{ text: ['Sixty years dark, and the first thing they did was find somebody.', 'Packie says he was never in the water at all.', 'Ingrid got her picture. It is mostly wave.'][inTheDay.on ? 2 : (this.calls - 1) % 3], hold: 5 }]
      : [{ text: 'Everybody is home and dry. Everybody but me.', hold: 4 }]);
  }

  /** A place on the pier: metres to her left as she looks out to sea, and metres back from its end. */
  private along(left: number, back: number, out: THREE.Vector3): THREE.Vector3 {
    const { yaw, position } = this.deps.pier;
    const { step } = this.deps.boat;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    // In the middle of the pier, level with the boat.
    const far = (step.position.x - position.x) * s + (step.position.z - position.z) * c - 1.5 - back;
    out.set(position.x + s * far + c * left, 0, position.z + c * far - s * left);
    out.y = this.deps.world.heightAt(out.x, out.z);
    return out;
  }

  /** One at a time: they are made when first wanted, and may still be on their way over from the mainland. */
  private lend(): void {
    const { people } = this.deps.life;
    const i = this.souls.findIndex((s) => !s.who);
    const who = people!.borrow!(i < 0 ? 'sorcha' : LOST[i].id);
    if (!who) return;
    const { rig } = who;
    if (i < 0) {
      this.keeper = { who, figure: new Figure(rig) };
      return;
    }
    const s = this.souls[i];
    s.who = who;
    s.figure = new Figure(rig);
    // On Saturday they come dressed for it, with their own.
    const chest = rig.get('chest');
    s.jacket = (chest.getObjectByName('kapok') as THREE.Mesh | undefined) ?? null;
    if (s.jacket) return;
    s.jacket = makeJacket();
    s.jacket.position.copy(rig.rest[rig.id('chest')]).negate();
    chest.add(s.jacket);
  }

  /** Every frame: where the three of them and Sorcha are, and how they hold themselves. */
  private people(dt: number): void {
    const { souls, deps, ctx } = this;
    const { state, boat, world } = deps;
    const { time } = state;
    const dawn = this.phase === 'morning' || this.phase === 'over';
    if (!this.keeper) this.lend();
    souls.forEach((s, i) => {
      const { who, figure } = s;
      const root = who?.rig.bones[0].parent;
      if (dawn) {
        if (!root || !figure) return;
        root.visible = true;
        const at = this.along([-0.75, 0.1, 0.95][i], [1.5, 2.0, 1.75][i], w);
        who.stand(at, deps.pier.yaw + [0.35, 0, -0.3][i], dt);
        stood(figure, time + i * 3, i);
        s.jacket!.visible = s.fate === 'aboard';
        return;
      }
      if (s.fate === 'gone') {
        s.at.y -= dt * 0.4;
        if (who && root) {
          who.stand(v.copy(s.at).setY(s.at.y - 3), 0, dt);
          root.visible = false;
        }
        return;
      }
      if (s.fate === 'water') {
        const g = this.grip?.soul === s ? this.grip : null;
        if (g) {
          // In to the side of the boat, and out again if she loses him.
          v.set(g.side * (g.slips && g.t < 0.5 ? lerp(1.5, 1.12, g.t * 2) : 1.12), 0, 0.1).applyAxisAngle(Y, boat.afloat.yaw).add(boat.afloat.position);
          s.at.lerpVectors(g.from, v, g.slips ? 1 : smooth(clamp(g.t / 1.05)));
        } else {
          // Down wind, slowly.
          s.at.x += state.wind.x * 0.2 * dt;
          s.at.z += state.wind.z * 0.2 * dt;
        }
        swellAt(s.at.x, s.at.z, state.tide - world.heightAt(s.at.x, s.at.z), state, swell);
        s.at.y = state.tide + swell.height;
        // Half out of it, as the boat lifts.
        if (g && boat.afloat.reach) {
          const up = w.copy(boat.afloat.reach.at).applyQuaternion(boat.afloat.quaternion).y + boat.afloat.position.y - 0.42;
          s.at.y = lerp(s.at.y, clamp(up, s.at.y - 0.05, s.at.y + 1.1), boat.afloat.reach.w);
        }
        s.yaw = dampAngle(s.yaw, Math.atan2(boat.afloat.position.x - s.at.x, boat.afloat.position.z - s.at.z), 1.5, dt);
        if (this.phase === 'out' && !this.scene && (s.whistle -= dt) <= 0) {
          s.whistle = this.last >= 0 ? 3.6 : 5.5 + (i + this.random()) * 1.6;
          this.heard = 2.6;
          ctx.events.emit('callout:whistle', { position: s.at });
        }
      }
      if (s.haul >= 0) {
        const before = s.haul;
        s.haul += dt;
        if (before < HAUL && s.haul >= HAUL) {
          s.fate = 'aboard';
          ctx.events.emit('callout:saved', { position: boat.afloat.position, who: LOST[i].id });
          deps.say([{ text: SAID[i][(this.calls - 1) % SAID[i].length], hold: 3.6 }]);
        }
      }
      if (!root || !figure) return;
      s.jacket!.visible = true;
      const k = s.haul < 0 ? 0 : smooth(clamp(s.haul / HAUL));
      // In the water by the shoulders; in the boat by where they sit.
      v.set(s.at.x, s.at.y - 1.3 * who.tall, s.at.z);
      q.setFromAxisAngle(Y, s.yaw);
      if (k > 0) {
        const [x, y, z] = LOST[i].seat;
        const over = this.grip?.soul === s ? this.grip.side : 0;
        turn.copy(boat.afloat.quaternion);
        if (over) {
          // In over the rail on his front, hips last.
          const hip = 0.94 * who.tall;
          v.y += hip;
          w.set(over * 0.6, 0.62, 0).applyQuaternion(turn).add(boat.afloat.position);
          v.lerp(w, k);
          v.y += 0.12 * Math.sin(k * Math.PI);
          q.multiply(about.setFromAxisAngle(X, 1.25 * k));
          v.sub(w.set(0, hip, 0).applyQuaternion(q));
        } else {
          v.copy(w.set(x, y, z).applyQuaternion(turn).add(boat.afloat.position));
          q.copy(turn).multiply(about.setFromAxisAngle(Y, LOST[i].yaw));
        }
      }
      root.visible = true;
      who.stand(v, 0, dt);
      root.quaternion.copy(q);
      if (k < 1 || this.grip?.soul === s) {
        floated(figure, time + i * 1.7, s.left);
        const { reach } = boat.afloat;
        if (this.grip?.soul === s && reach) this.clasped(figure, who, reach);
      }
      else {
        seated(figure, time + i);
        // Packie sits behind her, and has her by the coat for the next of them.
        if (i === 2 && this.grip && this.grip.soul !== s) grabbing(figure);
      }
    });
    if (this.keeper) {
      const { who, figure } = this.keeper;
      const at = this.along(dawn ? -1.55 : 0, dawn ? 0.9 : 0.2, w);
      who.stand(at, deps.pier.yaw + (dawn ? Math.PI * 0.62 : 0), dt);
      if (dawn) stood(figure, time, 3);
      else beckoning(figure, time);
    }
    this.overturned(dt);
    this.flooded();
  }

  /** His hand comes up out of the water into hers. */
  private clasped(figure: Figure, who: Borrowed, reach: { at: THREE.Vector3; w: number }): void {
    const root = who.rig.bones[0].parent!;
    const { boat } = this.deps;
    const [h] = hands;
    // Wrist to wrist: his a little under hers, and nearer to him.
    v.copy(reach.at);
    v.x += Math.sign(v.x) * 0.05;
    v.y -= 0.07;
    v.applyQuaternion(boat.afloat.quaternion).add(boat.afloat.position).sub(root.position).applyQuaternion(q.copy(root.quaternion).invert()).divideScalar(who.tall);
    h.at.lerp(v, reach.w);
    h.fingers.lerp(w.set(-0.1, 0.55, 0.85), reach.w);
    h.palm.lerp(w.set(-0.6, 0.6, -0.3), reach.w);
    h.pole.set(0.8, -0.5, 0);
    figure.hand(1, h);
  }

  /** Keel up, and rolling. */
  private overturned(dt: number): void {
    const { wreck } = this;
    if (!wreck?.object.visible) return;
    wreck.object.position.set(0, 0, 0);
    wreck.object.quaternion.identity();
    wreck.update(dt);
    const { position: p, quaternion } = wreck.afloat;
    v.copy(Z).applyQuaternion(quaternion);
    q.setFromAxisAngle(v, Math.PI + 0.35 + 0.09 * Math.sin(this.time * 1.1));
    w.copy(p).applyQuaternion(q);
    wreck.object.quaternion.copy(q);
    wreck.object.position.copy(p).sub(w);
    wreck.object.position.y += 0.22;
  }

  private lights(dt: number): void {
    const { souls, lamps, flare, deps, ctx } = this;
    const { state, world, boat } = deps;
    const n = LOST.length;
    souls.forEach((s, i) => {
      const l = lamps.list[i];
      let hit = 0;
      const dying = this.last >= 0 && s.fate === 'water' ? 0.1 + 0.3 * Math.max(0, Math.sin(state.time * 7) * Math.sin(state.time * 2.3)) : 1;
      if (s.fate === 'water' && s.haul < 0) {
        LIGHT_IDS.forEach((id, j) => {
          const beam = state.lights[id];
          if (beam.lit < 0.5) return;
          const from = world.sites.lighthouses[j].lamp;
          const off = Math.abs(angleTo(beam.yaw, Math.atan2(s.at.x - from.x, s.at.z - from.z)));
          hit = Math.max(hit, 1 - off / 0.075);
        });
      }
      s.flash = Math.max(hit > 0 ? Math.min(1, hit * 1.6) : 0, s.flash - dt * 0.9);
      l.at.set(s.at.x, s.at.y + 0.42, s.at.z);
      l.color.copy(TAPE);
      l.size = 3.2;
      // Always just enough to find them by close to, and blazing under a lamp.
      const near = Math.hypot(s.at.x - boat.afloat.position.x, s.at.z - boat.afloat.position.z);
      l.strength = s.fate === 'water' ? s.flash * 1.6 + 0.28 * clamp(1.4 - near / 45) * (0.6 + 0.4 * Math.sin(state.time * 5 + i)) : 0;
      l.strength *= lerp(dying, 1, clamp(1.4 - near / 10));
      // From across the water it has to carry. Seen close, it is a small lamp on a jacket, and there is a face beside it.
      const eye = clamp(l.at.distanceTo(ctx.camera.position) / 16);
      l.size *= lerp(0.2, 1, eye);
      l.strength *= lerp(0.45, 1, eye);
    });

    const l = lamps.list[n];
    if (flare.left > 0) {
      flare.left -= dt;
      flare.v.y = Math.max(-1.1, flare.v.y - 9.8 * dt * (flare.v.y > 0 ? 1 : 0.3));
      flare.v.x = damp(flare.v.x, state.wind.x * 2.4, 0.5, dt);
      flare.v.z = damp(flare.v.z, state.wind.z * 2.4, 0.5, dt);
      flare.at.addScaledVector(flare.v, dt);
      const up = flare.v.y > 4;
      if (Math.random() < dt * (up ? 60 : 16)) lamps.spark(flare.at, up ? 1.2 : 2.4, up ? 0.7 : 1.5, up ? 0.8 : 1.1);
      l.at.copy(flare.at);
      l.color.copy(RED);
      l.size = up ? 7 : 24;
      l.strength = Math.min(1, flare.left / 2) * (0.9 + 0.22 * Math.sin(state.time * 23) * Math.sin(state.time * 13));
    } else {
      l.strength = 0;
      if ((this.phase === 'call' || (this.phase === 'out' && this.last < 0 && this.relief < 0 && !this.scene)) && (flare.wait -= dt) <= 0) {
        // The first goes up from the boat. After that it is whoever is furthest from being found.
        const next = souls.filter((s) => s.fate === 'water' && s.haul < 0).sort((a, b) => b.at.distanceTo(boat.afloat.position) - a.at.distanceTo(boat.afloat.position))[0];
        if (next || this.phase === 'call') {
          if (this.phase === 'call' || !next) flare.at.set(this.spot.x, 1, this.spot.z);
          else flare.at.copy(next.at).setY(next.at.y + 0.8);
          flare.v.set((this.random() - 0.5) * 2, 31, (this.random() - 0.5) * 2);
          flare.left = 13;
          flare.wait = 11;
          ctx.events.emit('callout:flare', { position: flare.at });
        }
      }
    }
    lamps.update(dt, ctx.renderer.domElement.height, state.wind);
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { state, world, boat } = this.deps;
    const p = boat.afloat.position;
    if (this.phase === 'morning' || this.phase === 'over') {
      // From just off the end of the pier, with the island behind them.
      const k = smooth(clamp(this.t / 6)) + (this.phase === 'over' ? 1 + this.t * 0.01 : 0);
      this.along(lerp(2.6, 1.2, Math.min(1, k)), lerp(-4.6, -3.7, Math.min(1, k)), position);
      this.along(-0.1, 1.2, target);
      target.y += 1.22;
      position.y = Math.max(state.tide + 1.3, target.y + 0.35);
      return this.ctx.camera.aspect < 1 ? 62 : 44;
    }
    const lens = this.shot(dt, position, target);
    if (lens) return lens;
    let { yaw } = this;
    let back = 8.2;
    let up = 3.4;
    let wide = 58;
    this.look.set(p.x + Math.sin(yaw) * 5, state.tide + 1.5 + (p.y - state.tide) * 0.55, p.z + Math.cos(yaw) * 5);
    if (this.phase === 'call') {
      // Over her shoulder, up at the flare.
      const k = 1 - smooth(clamp((this.t - 4) / 2.2));
      // An upright phone is too narrow for the boat and the flare that far apart.
      const slim = this.ctx.camera.aspect < 1;
      yaw += (slim ? 0.13 : 0.42) * k;
      back -= 1.2 * k;
      up -= 1.5 * k;
      wide -= 10 * k;
      this.look.lerp(w.set(this.spot.x, clamp(this.flare.at.y * 0.4, 6, 22), this.spot.z), 0.75 * k);
    }
    // On its side a phone has no sky to spare: up a little, while the flare is all there is to go by.
    if (this.ctx.camera.aspect > 1.9 && this.phase === 'out') this.look.y += 1.1 * (1 - smooth(clamp((this.time - 6) / 2)));
    // Close to somebody it looks down past the bow, so that she can see them.
    up += 2.6 * this.close;
    back -= 0.8 * this.close;
    if (this.ctx.camera.aspect < 1) back *= 1.2;
    position.set(p.x - Math.sin(yaw) * back, 0, p.z - Math.cos(yaw) * back);
    // It rides the sea a little behind the boat, and never goes under a crest.
    position.y = Math.max(state.tide + up + (p.y - state.tide) * 0.6, world.heightAt(position.x, position.z) + 1.2);
    this.eye.lerp(position, this.fresh ? 1 : 1 - Math.exp(-5 * dt));
    this.fresh = false;
    const { x, z } = this.eye;
    this.eye.y = Math.max(this.eye.y, state.tide + swellAt(x, z, state.tide - world.heightAt(x, z), state, swell).height + 1.1);
    position.copy(this.eye);
    target.copy(this.look);
    return nearer(wide, 0.22);
  }

  /** The pictures of the big moments. 0 when it is only rowing. */
  private shot(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { state, world, boat } = this.deps;
    const { position: p, yaw } = boat.afloat;
    const tall = this.ctx.camera.aspect < 1;
    const put = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, 0, z).applyAxisAngle(Y, yaw).add(p).setY(p.y + y);
    let lens = 0;
    let quick = 6;
    if (this.scene === 'haul') {
      // Low, at the side of her, with the two of them across the rail from each other.
      const { side } = this.grip!;
      const k = smooth(clamp(this.grip!.t / 5));
      put(side * (tall ? 2.0 : 1.95), 0.72, tall ? -2.45 : -1.95 + 0.25 * k, position);
      put(side * 0.72, tall ? 0.5 : 0.56, 0.12, this.look);
      lens = tall ? 56 : 46;
    } else if (this.scene === 'sea') {
      // From behind her, looking up at it.
      const to = p.x * ROLLERS[0].x + p.z * ROLLERS[0].z - great.at;
      const near = smooth(clamp(1 - to / 60));
      position.set(p.x - Math.sin(INTO) * (tall ? 14 : 11.5), 0, p.z - Math.cos(INTO) * (tall ? 14 : 11.5));
      position.y = state.tide + 1.9 + (p.y - state.tide) * 0.5;
      this.look.set(p.x + Math.sin(INTO) * 14, state.tide + 2 + 3.6 * near, p.z + Math.cos(INTO) * 14);
      lens = tall ? 48 : 38;
    } else if (this.scene === 'bail') {
      put(1.7, 1.75, -2.9, position);
      put(0, 0.45, 0.2, this.look);
      lens = tall ? 58 : 48;
    } else if (this.relief >= 0 && this.relief < EASY + 0.9) {
      // Ahead of the bow, going home with them, and the sky opening behind.
      const k = this.relief / EASY;
      put(2.7 - 0.6 * k, 2.1 + 0.2 * k, (tall ? 4.8 : 3.5) + 0.5 * k, position);
      put(0, 0.5, -0.1, this.look);
      lens = tall ? 52 : 44;
      quick = 9;
    }
    if (!lens) return 0;
    this.eye.lerp(position, this.fresh ? 1 : 1 - Math.exp(-quick * dt));
    if (this.fresh) this.gaze.copy(this.look);
    this.gaze.lerp(this.look, 1 - Math.exp(-quick * dt));
    this.fresh = false;
    const { x, z } = this.eye;
    this.eye.y = Math.max(this.eye.y, state.tide + swellAt(x, z, state.tide - world.heightAt(x, z), state, swell).height + 0.42);
    // Nor may a crest between it and the boat hide everybody.
    for (let f = 0.25; f < 0.8; f += 0.25) {
      const ax = lerp(x, p.x, f);
      const az = lerp(z, p.z, f);
      const top = state.tide + swellAt(ax, az, state.tide - world.heightAt(ax, az), state, swell).height + 0.25;
      this.eye.y = Math.max(this.eye.y, Math.min(state.tide + 9, (top - f * (p.y + 0.9)) / (1 - f)));
    }
    position.copy(this.eye);
    target.copy(this.gaze);
    return lens;
  }
  private gaze = new THREE.Vector3();

  /** Names whoever she has come within sight of, while they are only a few pixels tall. */
  private name(s: Soul, i: number): void {
    const cam = this.ctx.camera;
    const { position } = this.deps.boat.afloat;
    const near = Math.hypot(s.at.x - position.x, s.at.z - position.z);
    v.copy(s.at).y += 1.3;
    const tall = 0.5 / across(1, cam.fov) / v.distanceTo(cam.position);
    v.project(cam);
    const on = this.phase === 'out' && !this.scene && s.fate === 'water' && near < (this.last >= 0 ? 15 : 34) && tall < 18 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.8 && v.z < 1;
    this.hud.tag(i, on, (v.x * 0.5 + 0.5) * innerWidth, (0.5 - v.y * 0.5) * innerHeight);
  }

  update(): void {
    if (this.active) this.souls.forEach((s, i) => this.name(s, i));
    this.bell.visible = this.ctx.camera.position.distanceTo(this.bell.position) < 160;
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    const { boat, player, state, life, weather, veil } = this.deps;
    this.settle();
    this.wet.removeFromParent();
    this.tin.removeFromParent();
    if (this.was) {
      weather.day = this.was.day;
      weather.stormOverride = this.was.storm;
      this.was = null;
    }
    boat.moor();
    boat.manned = false;
    player.boat = null;
    state.player.boat = null;
    player.place(boat.step.position, boat.step.yaw + Math.PI);
    for (const s of this.souls) {
      if (s.jacket && s.jacket.name !== 'kapok') s.jacket.removeFromParent();
      const root = s.who?.rig.bones[0].parent;
      if (root) {
        root.visible = true;
        root.rotation.set(0, 0, 0);
      }
      s.who?.back();
      s.who = s.figure = s.jacket = null;
    }
    this.keeper?.who.back();
    this.keeper = null;
    if (this.wreck) this.wreck.object.visible = false;
    this.lamps.clear();
    this.lamps.object.visible = false;
    life.command({ do: 'follow' });
    this.hud.show(false);
    veil(0);
  }

  dispose(): void {
    for (const { geometry, material } of [this.wet, this.tin]) {
      geometry.dispose();
      (material as THREE.Material).dispose();
    }
    this.hud.dispose();
    this.lamps.dispose();
  }
}

/** What each of them says when they are in the boat: Colm, Ingrid, Packie. */
const SAID = [
  ['Colm says the letters are dry. He held them up.', 'Colm says he has nothing to declare.', 'Colm says it is still a better round than the hill.'],
  ['Ingrid says it was definitely a petrel.', 'Ingrid still has the camera. She will not say where the lens is.', 'Ingrid says there were two of them.'],
  ['Packie says he was only testing the water.', 'Packie would like it known that he knows the rocks. He has now met them.', 'Packie has not let go of his cap.'],
];

/* How they hold themselves. All in the body's own space, feet at 0, facing +Z, left at +X. */

function legs(f: Figure, at: (side: 1 | -1, out: THREE.Vector3) => void): void {
  for (const s of [1, -1] as const) {
    at(s, ankle);
    f.foot(s, ankle, knee, flat);
  }
}
function floated(f: Figure, t: number, left: number): void {
  // The colder, the lower the arm.
  const wave = 0.35 + 0.65 * smooth(clamp(left * 2.2));
  f.trunk(hips.set(0, 0.94, -0.05), e1.set(-0.22 + 0.06 * Math.sin(t * 1.3), 0, 0.05 * Math.sin(t)), e2.set(0.1, 0, 0), e3.set(0.12, 0, 0));
  knee.set(0, 0.2, 1);
  legs(f, (s, o) => o.set(0.11 * s, 0.24, -0.12 + 0.16 * Math.sin(t * 2.4 + s * 1.5)));
  const [up, by] = hands;
  up.at.set(0.38 + 0.2 * Math.sin(t * 5.2), lerp(1.45, 2.02, wave), 0.22);
  up.fingers.set(0.12, 1, 0.1);
  up.palm.set(0, 0, 1);
  up.pole.set(1, 0.1, 0.2);
  by.at.set(-0.34, 1.33 + 0.03 * Math.sin(t * 3), 0.34);
  by.fingers.set(-0.5, 0, 1);
  by.palm.set(0, -1, 0);
  by.pole.set(0.8, -0.6, -0.2);
  f.hand(1, up);
  f.hand(-1, by);
}
function seated(f: Figure, t: number): void {
  // Hunched, arms wrapped round themselves, shivering.
  const cold = 0.006 * Math.sin(t * 38);
  f.trunk(hips.set(cold, 0.38, 0), e1.set(0.12, 0, 0), e2.set(0.2, 0, 0), e3.set(0.16, 0, cold));
  knee.set(0, 1, 0.5);
  legs(f, (s, o) => o.set(0.1 * s, 0.1, 0.42));
  hands.forEach((h, i) => {
    const s = i ? -1 : 1;
    h.at.set(-0.09 * s + cold, 0.8 + i * 0.05, 0.36);
    h.fingers.set(-s, 0.25, 0);
    h.palm.set(0, 0, -1);
    h.pole.set(0.7, -0.7, -0.1);
  });
  f.hand(1, hands[0]);
  f.hand(-1, hands[1]);
}
function grabbing(f: Figure): void {
  f.trunk(hips.set(0, 0.38, 0.06), e1.set(0.34, 0, 0), e2.set(0.24, 0, 0), e3.set(0.1, 0, 0));
  hands.forEach((h, i) => {
    const s = i ? -1 : 1;
    h.at.set(0.09 * s, 0.86, 0.66);
    h.fingers.set(-0.25 * s, 0.1, 1);
    h.palm.set(-0.5 * s, -0.8, 0);
    h.pole.set(0.9, -0.4, -0.3);
  });
  f.hand(1, hands[0]);
  f.hand(-1, hands[1]);
}
function stood(f: Figure, t: number, i: number): void {
  const sway = 0.012 * Math.sin(t * 0.9);
  f.trunk(hips.set(sway, 0.94, 0), e1.set(0, 0, 0), e2.set(0.04, 0, 0), e3.set(0.05, 0.08 * Math.sin(t * 0.5), 0));
  knee.set(0, 0.2, 1);
  legs(f, (s, o) => o.set(0.11 * s, 0.09, 0.02 * s));
  const waving = i === 1;
  hands.forEach((h, k) => {
    const s = k ? -1 : 1;
    if (waving && s < 0) {
      h.at.set(-0.42 - 0.1 * Math.sin(t * 6), 1.72, 0.16);
      h.fingers.set(0, 1, 0);
      h.palm.set(0, 0, 1);
      h.pole.set(1, -0.2, -0.1);
      return;
    }
    // Round a mug, or tucked in out of the cold.
    h.at.set(0.07 * s, 1.16, 0.3);
    h.fingers.set(-s * 0.7, 0.2, 0.5);
    h.palm.set(-s, 0, -0.3);
    h.pole.set(0.8, -0.8, -0.3);
  });
  f.hand(1, hands[0]);
  f.hand(-1, hands[1]);
}
function beckoning(f: Figure, t: number): void {
  stood(f, t, 0);
  const [, h] = hands;
  h.at.set(-0.3 - 0.32 * Math.sin(t * 2.6), 1.86, 0.1);
  h.fingers.set(0, 1, 0);
  h.palm.set(0, 0, 1);
  h.pole.set(1, 0, 0);
  f.hand(-1, h);
}

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  out.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const a = new Float32Array(out.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) c.toArray(a, i);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const all = parts.map((p) => p.attributes[name].array as Float32Array);
    const a = new Float32Array(all.reduce((n, x) => n + x.length, 0));
    let i = 0;
    for (const x of all) {
      a.set(x, i);
      i += x.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(a, 3));
  }
  return out;
}

let jacketShape: THREE.BufferGeometry | null = null;
let jacketCloth: THREE.Material | null = null;
/** Two fat orange slabs and a collar, with tape on them. Drawn where they sit on somebody standing at rest. */
function makeJacket(): THREE.Mesh {
  const orange = 0xf2641c;
  jacketShape ??= merged([
    paint(new THREE.CapsuleGeometry(0.075, 0.2, 4, 10).scale(1, 1, 0.8).translate(0.095, 1.24, 0.155), orange),
    paint(new THREE.CapsuleGeometry(0.075, 0.2, 4, 10).scale(1, 1, 0.8).translate(-0.095, 1.24, 0.155), orange),
    paint(new THREE.TorusGeometry(0.125, 0.052, 8, 18).rotateX(Math.PI / 2 - 0.35).translate(0, 1.44, 0.0), orange),
    paint(new THREE.BoxGeometry(0.34, 0.035, 0.02).translate(0, 1.26, 0.214), 0xf4f7f2),
    paint(new THREE.CylinderGeometry(0.185, 0.185, 0.035, 18, 1, true).scale(1, 1, 0.86).translate(0, 1.12, 0), 0x2a2f33),
  ]);
  jacketCloth ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xf2641c, emissiveIntensity: 0.07 });
  return new THREE.Mesh(jacketShape, jacketCloth);
}

/** The lifeboat bell, on its post. */
function makeBell(shadow: boolean): THREE.Group {
  const g = new THREE.Group();
  const wood = 0xe9e4d6;
  const brass = 0xc79a3c;
  const profile = [[0, 0.3], [0.07, 0.3], [0.1, 0.25], [0.115, 0.14], [0.14, 0.05], [0.18, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const body = merged([
    paint(new THREE.CylinderGeometry(0.075, 0.095, 2.3, 10).translate(0, 1.15, 0), wood),
    paint(new THREE.CylinderGeometry(0.1, 0.11, 0.34, 10).translate(0, 0.17, 0), 0xc23a2c),
    paint(new THREE.BoxGeometry(0.09, 0.09, 0.62).translate(0, 2.18, 0.24), wood),
    paint(new THREE.ConeGeometry(0.12, 0.14, 10).translate(0, 2.37, 0), 0xc23a2c),
    paint(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6).translate(0, 1.66, 0.44), 0x6b5a3c),
  ]);
  const metal = merged([paint(new THREE.LatheGeometry(profile, 20).translate(0, 1.82, 0.44), brass), paint(new THREE.SphereGeometry(0.035, 10, 8).translate(0, 1.82, 0.44), brass)]);
  const parts = [
    new THREE.Mesh(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })),
    new THREE.Mesh(metal, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.75, side: THREE.DoubleSide })),
  ];
  for (const m of parts) m.castShadow = m.receiveShadow = shadow;
  g.add(...parts);
  return g;
}
