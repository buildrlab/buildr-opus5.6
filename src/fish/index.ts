/** Fishing off the rocks. The core hands over the player and the camera while `active`. */
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import { insideCollider } from '../life/nav';
import { Kind as Kindness, Still } from '../pastime/kind';
import { even } from '../game/form';
import { across, nearer } from '../pastime/small';
import type { Input } from '../core/input';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Rng } from '../core/rng';
import { swellAt, type Swell } from '../core/swell';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import type { Play } from '../gaa/play';
import { Fight } from './fight';
import { Hud } from './hud';
import { FISH, fishGeometry, type FishId, type Kind } from './kinds';
import { ROD, rodAt } from './rod';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  screen: HTMLElement;
  say(lines: StoryLine[]): void;
}

type Phase = 'aim' | 'load' | 'cast' | 'wait' | 'bite' | 'fight' | 'wind' | 'show' | 'away';

const BEST = 'skerrylight:fish';
const FILL = 1.05;
const NEAR = 12;
const FAR = 38;
const TURN = 0.75;
const RINGS = 12;
const SIDES = 6;
const KNOTS = 28;
const RIPPLES = 9;

const read = (): Partial<Record<FishId, number>> => {
  try {
    return JSON.parse(localStorage.getItem(BEST) ?? '{}') as Partial<Record<FishId, number>>;
  } catch {
    return {};
  }
};

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const e = new THREE.Vector3();

interface Stand { position: THREE.Vector3; yaw: number }

const CELL = 4;
const GRID = 400;

/** Every place, on a coarse grid, that can be walked to from a path without a climb. */
function walkable(world: World): number[] {
  const half = (GRID * CELL) / 2;
  const high = new Float32Array(GRID * GRID).fill(NaN);
  const seen = new Uint8Array(GRID * GRID);
  const at = (i: number) => (Number.isNaN(high[i]) ? (high[i] = world.heightAt((i % GRID) * CELL - half, Math.floor(i / GRID) * CELL - half)) : high[i]);
  const found: number[] = [];
  const visit = (i: number) => {
    seen[i] = 1;
    found.push(i);
  };
  // The road over the seabed is under water for most of the game.
  for (const path of world.sites.paths) {
    if (path.to === 'tide') continue;
    for (const p of path.points) {
      const i = Math.round((p.x + half) / CELL) + GRID * Math.round((p.z + half) / CELL);
      if (!seen[i]) visit(i);
    }
  }
  for (let n = 0; n < found.length; n++) {
    const i = found[n];
    for (const j of [i + 1, i - 1, i + GRID, i - GRID]) {
      if (j < 0 || j >= seen.length || seen[j]) continue;
      if (at(j) > 0.8 && Math.abs(at(j) - at(i)) < CELL * 0.5) visit(j);
    }
  }
  return found.filter((i) => at(i) > 1 && at(i) < 5);
}

/** A flat place by the sea that she can walk to, with deep water in front of it. */
function findStand(world: World): Stand | null {
  const h = (x: number, z: number) => world.heightAt(x, z);
  const half = (GRID * CELL) / 2;
  let least = Infinity;
  let found: Stand | null = null;
  for (const i of walkable(world)) {
    const cx = (i % GRID) * CELL - half;
    const cz = Math.floor(i / GRID) * CELL - half;
    for (const [ox, oz] of [[0, 0], [1.5, 1], [-1.5, -1], [1, -1.5], [-1, 1.5]]) {
      const x = cx + ox;
      const z = cz + oz;
      const y = h(x, z);
      if (y < 1 || y > 3.8) continue;
      let deep = 0;
      let yaw = 0;
      for (let j = 0; j < 24; j++) {
        const t = (j / 24) * Math.PI * 2;
        const at = (d: number) => Math.max(-8, h(x + Math.sin(t) * d, z + Math.cos(t) * d));
        if (at(11) > -2.2 || at(20) > -4.5) continue;
        // A view of the sunset is worth a metre or two.
        const m = (at(8) + at(13) + at(20) + at(36)) / 4 - 1.2 * Math.max(0, -Math.sin(t));
        if (m < deep) [deep, yaw] = [m, t];
      }
      if (!deep) continue;
      let rough = 0;
      for (let j = 0; j < 8; j++) rough = Math.max(rough, Math.abs(h(x + Math.sin(j * 0.785) * 0.9, z + Math.cos(j * 0.785) * 0.9) - y));
      if (world.colliders.some((k) => Math.hypot(k.x - x, k.z - z) < 2.2 && k.y1 > y)) continue;
      const cost = deep + rough * 3.5 + y * 0.35;
      if (cost < least) [least, found] = [cost, { position: new THREE.Vector3(x, y, z), yaw }];
    }
  }
  return found;
}

export function create(ctx: Ctx, deps: Deps): Pastime | null {
  const stand = findStand(deps.world);
  if (!stand) return null;
  const { position, yaw } = stand;
  return {
    id: 'fish', label: 'the fishing rocks', chart: 'Fishing rocks', sport: new Angler(ctx, deps, stand), position, radius: 3.6, rank: 2,
    start: { x: position.x - Math.sin(yaw) * 1.2, z: position.z - Math.cos(yaw) * 1.2, yaw }, hour: 0.71, lit: 3,
  };
}

class Angler implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private random: Rng;
  /** Fish that got away since she sat down to it. */
  private lost = 0;
  private trash: { dispose(): void }[] = [];
  private phase: Phase = 'aim';
  private t = 0;
  private aim = 0;
  private power = 0;
  /** How hard the last cast was. */
  private thrown = 0;
  private wasHeld = false;
  /** The rod: how far it has swung, how far over it leans, and how hard it is pulled. */
  private swing = 0.62;
  private lean = 0;
  private pull = 0;
  private play_: Play;
  /** The float, or the fish once there is one: how far out, and how far round. */
  private out = 0;
  private round = 0;
  private at = new THREE.Vector3();
  private from = new THREE.Vector3();
  private dip = 0;
  private waitFor = 5;
  private nibbles = 0;
  private nibble = 0;
  private twitched = 0;
  private fight: Fight | null = null;
  private kind: Kind = FISH[0];
  private kg = 1;
  private leap = 0;
  private scale = 1;
  private leapAt = new THREE.Vector3();
  private best = read();
  private casts = 0;
  private toldBite = false;
  private grip = new THREE.Vector3();
  private along = new THREE.Vector3();
  private tip = new THREE.Vector3();
  private bend = new THREE.Vector3();
  private rod: THREE.Mesh;
  private reel: THREE.Mesh;
  private line: THREE.Line;
  private bob = new THREE.Group();
  private ripples: { mesh: THREE.Mesh; age: number; size: number }[] = [];
  private fish: THREE.Mesh;
  private shapes = new Map<FishId, THREE.BufferGeometry>();
  private sea: Swell = { height: 0, slopeX: 0, slopeZ: 0 };
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private cut = true;
  private input: Input | null = null;
  private reeled = 0;
  private still = new Still();
  private owed = new Kindness(BEST);
  /** Bites let go by, one after another. */
  private slept = 0;
  private landed = 0;

  constructor(private ctx: Ctx, private deps: Deps, private stand: Stand) {
    this.random = ctx.rng('fish');
    this.hud = new Hud(deps.screen);
    this.play_ = { sport: 'football', move: 'fish', t: 0, load: 0, power: 0.62, ball: new THREE.Vector3(), hold: new THREE.Vector3() };
    const own = <T extends { dispose(): void }>(x: T): T => (this.trash.push(x), x);

    const rod = own(new THREE.BufferGeometry());
    rod.setAttribute('position', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    rod.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(RINGS * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const paint: number[] = [];
    const index: number[] = [];
    for (let i = 0; i < RINGS; i++) {
      // Cork at the grip, then cane, with a red whipping every so often.
      const color = new THREE.Color(i < 3 ? 0xb58a55 : i % 3 === 0 ? 0xa8321f : 0x5d3d1f);
      for (let j = 0; j < SIDES; j++) {
        paint.push(color.r, color.g, color.b);
        if (i) index.push((i - 1) * SIDES + j, i * SIDES + j, (i - 1) * SIDES + ((j + 1) % SIDES), (i - 1) * SIDES + ((j + 1) % SIDES), i * SIDES + j, i * SIDES + ((j + 1) % SIDES));
      }
    }
    rod.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
    rod.setIndex(index);
    this.rod = new THREE.Mesh(rod, own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })));
    this.reel = new THREE.Mesh(own(new THREE.CylinderGeometry(0.05, 0.05, 0.045, 14).rotateZ(Math.PI / 2)), own(new THREE.MeshStandardMaterial({ color: 0x9a7a3a, metalness: 0.7, roughness: 0.35 })));
    this.rod.castShadow = this.reel.castShadow = true;

    const line = own(new THREE.BufferGeometry());
    line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(KNOTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.line = new THREE.Line(line, own(new THREE.LineBasicMaterial({ color: 0xf4f0e2, transparent: true, opacity: 0.75 })));

    const red = own(new THREE.MeshStandardMaterial({ color: 0xe2371c, emissive: 0x7a1408, roughness: 0.4 }));
    const white = own(new THREE.MeshStandardMaterial({ color: 0xf6f2e8, emissive: 0x3a3834, roughness: 0.4 }));
    const ball = own(new THREE.SphereGeometry(0.1, 16, 12));
    const cap = new THREE.Mesh(ball, red);
    cap.position.y = 0.03;
    const belly = new THREE.Mesh(ball, white);
    belly.scale.setScalar(0.985);
    belly.position.y = -0.02;
    const mast = new THREE.Mesh(own(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6)), red);
    mast.position.y = 0.24;
    this.bob.add(cap, belly, mast);

    const ring = own(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2));
    for (let i = 0; i < RIPPLES; i++) {
      const mesh = new THREE.Mesh(ring, own(new THREE.MeshBasicMaterial({ color: 0xe6f0ee, transparent: true, opacity: 0, depthWrite: false })));
      mesh.renderOrder = 13;
      mesh.visible = false;
      this.ripples.push({ mesh, age: 9, size: 1 });
      this.object.add(mesh);
    }
    this.fish = new THREE.Mesh(this.shape('mackerel'), own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.25, side: THREE.DoubleSide })));
    this.fish.castShadow = true;
    for (const o of [this.rod, this.reel, this.line, this.bob, this.fish]) {
      o.visible = false;
      o.traverse((m) => (m.frustumCulled = false));
      this.object.add(o);
    }
    // After the sea.
    this.bob.traverse((m) => (m.renderOrder = 13));
    this.line.renderOrder = 14;
  }

  private shape(id: FishId): THREE.BufferGeometry {
    let g = this.shapes.get(id);
    if (!g) {
      g = fishGeometry(id);
      this.shapes.set(id, g);
      this.trash.push(g);
    }
    return g;
  }

  prompt(): string | null {
    const { state } = this.deps;
    // Not while the tide is drawn out from under the float.
    const deep = state.tide - this.deps.world.heightAt(this.stand.position.x + Math.sin(this.stand.yaw) * 14, this.stand.position.z + Math.cos(this.stand.yaw) * 14);
    return deep > 1.6 && state.lit >= 1 && state.storm < 0.6 && !state.player.riding && state.player.gesture === 'none' ? 'Fish off the rocks' : null;
  }

  use(): void {
    this.begin();
  }

  begin(): void {
    if (this.active) return;
    this.active = true;
    this.lost = this.slept = 0;
    this.still.reset();
    const { state, life, world } = this.deps;
    const p = state.player;
    p.position.copy(this.stand.position);
    p.velocity.set(0, 0, 0);
    p.mode = 'walk';
    p.gesture = 'none';
    p.play = this.play_;
    this.best = read();
    this.hud.show(true);
    this.hud.log(this.best);
    const { yaw, position } = this.stand;
    // Beside her and a step back from the edge.
    a.set(position.x + Math.cos(yaw) * 1.5 - Math.sin(yaw) * 0.5, 0, position.z - Math.sin(yaw) * 1.5 - Math.cos(yaw) * 0.5);
    a.y = world.heightAt(a.x, a.z);
    life.placeDog(a, yaw);
    life.command({ do: 'sit', at: a.clone(), yaw });
    this.cut = true;
    this.ready();
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  private ready(): void {
    this.fight = null;
    this.hud.card(null);
    this.hud.out(null);
    this.hud.line(null);
    this.play_.move = 'fish';
    this.fish.visible = false;
    this.rod.visible = this.reel.visible = this.line.visible = this.bob.visible = true;
    this.out = 0;
    this.go('aim');
  }

  /** How high the water stands at a place. */
  private water(x: number, z: number): number {
    const { state, world } = this.deps;
    return state.tide + swellAt(x, z, state.tide - world.heightAt(x, z), state, this.sea).height;
  }

  private ripple(at: THREE.Vector3, size: number): void {
    const r = this.ripples.reduce((x, y) => (y.age > x.age ? y : x));
    r.age = 0;
    r.size = size;
    r.mesh.position.copy(at);
    r.mesh.visible = true;
  }

  play(dt: number, input: Input): void {
    const { hud, play_, stand } = this;
    const p = this.deps.state.player;
    this.input = input;
    this.t += dt;
    hud.update(dt);
    const asked = hud.ask(input, (this.phase === 'show' && this.t > 1.2) || (this.phase === 'away' && this.t > 0.6));
    if (asked === 'leave') return this.stop();
    if (asked === 'again' && (this.phase === 'show' || this.phase === 'away')) this.ready();
    if (this.phase === 'show' || this.phase === 'away') this.still.reset();
    else this.still.update(dt, input);
    if (this.still.gone) {
      hud.line(null);
      hud.out(null);
      hud.card('The fish will wait', '', 'Whenever you are ready.');
      this.fight = null;
      this.leap = this.dip = 0;
      this.go('away');
    }
    const held = input.useHeld || input.jumpHeld;
    const press = held && !this.wasHeld;
    this.wasHeld = held;
    input.take('use');
    input.take('confirm');
    input.take('jump');
    p.position.copy(stand.position);
    p.velocity.set(0, 0, 0);
    p.grounded = true;
    p.play = play_;

    let swing = 0.62;
    hud.prod(this.phase === 'aim' && (this.casts < 2 || this.still.wondering));
    let pull = 0;
    let lean = 0;
    switch (this.phase) {
      case 'aim':
      case 'load': {
        this.aim = clamp(this.aim + input.look.x * 0.5 - input.move.x * 0.5 * dt, -TURN, TURN);
        if (this.phase === 'aim') {
          hud.line(null);
          if (press && this.t > 0.3) this.go('load');
          break;
        }
        const k = this.t / FILL;
        this.power = k < 1 ? k : Math.max(0.3, 1 - Math.max(0, k - 1.12) * 0.6);
        hud.line(this.power, true);
        swing = lerp(0.5, 0, smooth(this.power));
        if (!held) {
          this.power = Math.max(0.05, this.power);
          this.go('cast');
          hud.line(null);
          this.casts++;
          this.out = lerp(NEAR, FAR, this.power);
          this.round = 0;
          this.thrown = this.power;
          this.ctx.events.emit('fish:cast', { position: p.position, power: this.power });
        }
        break;
      }
      case 'cast':
        this.flying();
        swing = this.t < 0.16 ? 0.95 : 0.74;
        break;
      case 'wait':
      case 'bite':
        this.waiting(dt, press);
        swing = 0.72 - 0.16 * this.twitched;
        pull = 0.1 + 0.2 * this.twitched + (this.nibble > 0 ? 0.12 : 0) + (this.phase === 'bite' ? 0.35 : 0);
        break;
      case 'wind':
        // Nothing on it: bring the float home.
        this.out = Math.max(3, this.out - 17 * dt);
        swing = 0.55;
        pull = 0.16;
        if (this.out <= 3.1) this.ready();
        break;
      case 'fight': {
        lean = clamp(-input.move.x + input.look.x * 14, -1, 1);
        this.fighting(dt, held, lean);
        pull = this.fight ? 0.25 + 0.8 * this.fight.tension : 0;
        swing = this.fight ? lerp(0.5, 0.24, clamp(this.fight.tension)) + (held ? 0 : 0.12) : 0.5;
        break;
      }
      case 'show':
        this.showing();
        break;
    }
    const quick = this.phase === 'cast' ? 22 : this.phase === 'load' ? 9 : 5;
    this.swing = damp(this.swing, swing, quick, dt);
    this.lean = damp(this.lean, lean, 5, dt);
    this.pull = damp(this.pull, pull, 9, dt);
    this.twitched = damp(this.twitched, 0, 4, dt);
    // She turns with the fish.
    p.yaw = this.phase === 'show' ? stand.yaw + 0.5 : stand.yaw + this.aim + this.round * 0.8;
    if (play_.move === 'fish') {
      play_.power = this.swing;
      play_.t = this.lean;
      play_.load = clamp(this.pull);
    }
    hud.keys(input.device);
    this.tips(input.device);
  }

  /** Puts the end of the line `out` metres off, on the water. */
  private place(): void {
    const { stand } = this;
    const yaw = stand.yaw + this.aim + this.round;
    this.at.set(stand.position.x + Math.sin(yaw) * this.out, 0, stand.position.z + Math.cos(yaw) * this.out);
    this.at.y = this.water(this.at.x, this.at.z) - this.dip;
  }

  private flying(): void {
    if (this.t < 0.14) {
      this.from.copy(this.tip);
      return;
    }
    const long = 0.75 + this.out * 0.022;
    const k = clamp((this.t - 0.14) / long);
    this.dip = 0;
    this.place();
    this.at.lerpVectors(this.from, this.at, k);
    this.at.y += Math.sin(k * Math.PI) * this.out * 0.17;
    if (k < 1) return;
    this.place();
    this.ripple(this.at, 1.5);
    this.ctx.events.emit('fish:plop', { position: this.at, size: 0.3 });
    this.again();
    this.go('wait');
  }

  private again(): void {
    // The first one is kind: nobody should learn this by staring at a float.
    this.waitFor = this.casts === 1 ? 2.6 : this.random.range(3, 8);
    this.nibbles = this.casts === 1 ? 1 : this.random.int(0, 3);
    this.nibble = 0;
  }

  private waiting(dt: number, press: boolean): void {
    const { hud } = this;
    if (this.phase === 'bite') {
      this.dip = damp(this.dip, 0.42, 16, dt);
      this.place();
      if (press) return this.strike();
      if (this.t > (this.toldBite ? Math.min(1.8, 0.95 + 0.2 * this.owed.help + 0.25 * this.slept) : 1.8)) {
        this.slept++;
        hud.shout('Too late');
        this.dip = 0;
        this.again();
        this.go('wait');
      }
      return;
    }
    this.nibble = Math.max(0, this.nibble - dt);
    this.dip = damp(this.dip, this.nibble > 0.12 ? 0.13 : 0, 18, dt);
    this.place();
    if (press) {
      if (this.nibble > 0) {
        // Struck at a nibble, and it felt that.
        hud.shout('Too soon');
        this.waitFor = Math.max(this.waitFor, this.random.range(3, 5));
        this.nibbles = this.random.int(0, 2);
      } else if (this.twitched < 0.3) {
        // A twitch looks alive, and brings them sooner.
        this.out = Math.max(NEAR - 4, this.out - 0.9);
        this.waitFor -= 1.1;
        this.ripple(this.at, 0.6);
      }
      this.twitched = 1;
      if (this.out <= NEAR - 3.9) return this.go('wind');
    }
    this.waitFor -= dt;
    if (this.waitFor > 0 || this.nibble > 0) return;
    if (this.nibbles > 0) {
      this.nibbles--;
      this.nibble = 0.34;
      this.waitFor = this.random.range(0.6, 1.8);
      this.ripple(this.at, 0.5);
      this.ctx.events.emit('fish:nibble', { position: this.at });
      return;
    }
    this.go('bite');
    this.ripple(this.at, 1.3);
    this.ctx.events.emit('fish:bite', { position: this.at });
    if (!this.toldBite) hud.shout('Now!', 1.6);
  }

  private strike(): void {
    this.toldBite = true;
    this.slept = 0;
    const { random } = this;
    const far = clamp((this.out - NEAR) / (FAR - NEAR));
    const { dayTime } = this.deps.state;
    const dark = dayTime < 0.23 || dayTime > 0.78 ? 1 : 0;
    const odds = FISH.map((f) => (this.casts === 1 && f.id !== 'mackerel' && f.id !== 'pollack' ? 0 : lerp(f.near, f.far, far) * (dark ? f.night : 1)));
    let n = random() * odds.reduce((x, y) => x + y, 0);
    let i = 0;
    while (i < odds.length - 1 && (n -= odds[i]) > 0) i++;
    this.kind = FISH[i];
    // Small ones are common.
    const size = random() ** 1.6;
    this.kg = lerp(...this.kind.kg, size);
    this.fight = new Fight(this.kind, size, this.out, random, this.help);
    this.fish.geometry = this.shape(this.kind.id);
    const scale = this.kind.long * (this.kg / this.kind.kg[1]) ** (1 / 3);
    this.fish.scale.setScalar(scale);
    // Drawn larger while it is far off, so that a leap can be seen for what it is.
    this.scale = scale;
    this.leap = 0;
    this.hud.shout('Got one!', 1.1);
    this.ripple(this.at, 2);
    this.ctx.events.emit('fish:hook', { position: this.at });
    this.go('fight');
  }

  private fighting(dt: number, held: boolean, lean: number): void {
    const { fight, hud } = this;
    if (!fight) return;
    const end = fight.step(dt, held, lean);
    this.out = fight.out;
    this.round = fight.round;
    this.dip = damp(this.dip, fight.running ? 0.5 : 0.22, 4, dt);
    this.place();
    hud.line(fight.tension);
    hud.out(fight.out);
    // The reel only clicks when line is going one way or the other.
    if (held || fight.running) this.reeled += dt * (fight.running && !held ? 2 : 1);
    if (this.reeled > 0.12) {
      this.reeled = 0;
      this.ctx.events.emit('fish:reel', { position: this.stand.position, out: fight.running && !held, tension: fight.tension });
    }
    if (fight.leapt && this.leap <= 0 && fight.out > 7) {
      this.leap = 1;
      this.leapAt.copy(this.at);
      this.ctx.events.emit('player:splash', { position: this.leapAt });
    }
    if (this.leap > 0) {
      const was = this.leap;
      this.leap -= dt / 0.85;
      if (this.leap <= 0 && was > 0) {
        this.ctx.events.emit('player:splash', { position: this.at });
        this.ripple(this.at, 2.4);
      }
    } else if (Math.random() < dt * (fight.running ? 7 : 3)) this.ripple(this.at, fight.running ? 1.7 : 1.1);
    if (!end) return;
    hud.line(null);
    hud.out(null);
    if (end !== 'landed') {
      this.owed.went('badly');
      this.landed = 0;
      this.fight = null;
      this.leap = 0;
      this.fish.visible = false;
      this.dip = 0;
      hud.shout(end === 'snapped' ? 'The line’s gone' : 'Slipped the hook', 2.2);
      this.why = end === 'snapped' ? 'Let go while it runs, and wind while it rests.' : 'Keep winding once it tires, or the hook works loose.';
      this.ctx.events.emit('fish:lost', { position: this.at, snapped: end === 'snapped' });
      if (++this.lost === 3) this.ctx.events.emit('sport:result', { id: 'fish', score: 0, note: 'Three got away' });
      return this.go('wind');
    }
    this.land();
  }

  private why = '';
  /** Nobody loses their first ever for not knowing how. */
  private get help(): number {
    return even.on ? 0 : Math.max(this.owed.help, Object.keys(this.best).length ? 0 : 1);
  }
  private land(): void {
    const { kind, hud, best, kg } = this;
    // The next one pulls as it should again, once two running have come in.
    if (++this.landed > 1 || !this.owed.help) this.owed.went('well');
    this.why = '';
    this.fight = null;
    this.leap = 0;
    const was = best[kind.id] ?? 0;
    const record = kg > was;
    if (record) {
      best[kind.id] = Number(kg.toFixed(2));
      try {
        localStorage.setItem(BEST, JSON.stringify(best));
      } catch { /* storage is off: it was still a fish */ }
    }
    this.rod.visible = this.reel.visible = this.line.visible = this.bob.visible = false;
    this.play_.move = 'show';
    this.play_.t = 0;
    this.play_.load = clamp(this.scale);
    const said = this.pick(kind.said);
    const note = kind.id === 'boot' ? '' : !was ? 'Your first. ' : record ? 'Your best yet. ' : `Your best is ${was.toFixed(1)} kg. `;
    const { dayTime } = this.deps.state;
    const try_ = kg >= 3 || kind.id === 'boot' ? ''
      : this.thrown < 0.75 ? ' The big ones are further out: let go when the bar is full.'
      : dayTime > 0.23 && dayTime < 0.78 ? ' The biggest of them feed after dark.' : '';
    hud.card(kind.name, `${kg.toFixed(1)} kg`, note + said + try_);
    hud.log(best);
    this.ctx.events.emit('fish:land', { position: this.stand.position, kind: kind.id, kg, record: record && kind.id !== 'boot' });
    // A mackerel is a third of the marks, and a big conger or the Bailiff all of them.
    const worth = kind.id === 'boot' ? 5 : Math.min(100, 25 + 60 * (1 - Math.exp(-kg / 3)) + kg);
    this.ctx.events.emit('sport:result', { id: 'fish', score: worth, note: `${kind.name}, ${kg.toFixed(1)} kg` });
    this.cut = true;
    this.go('show');
  }

  private pick<T>(of: readonly T[]): T {
    return of[Math.floor(this.random() * of.length)];
  }

  private showing(): void {
    this.play_.t = this.t;
    const { fish, stand } = this;
    const yaw = stand.yaw + 0.5;
    const up = smooth(clamp(this.t / 0.5));
    fish.scale.setScalar(this.scale);
    const flap = Math.max(0, 1 - this.t / 3.2) * Math.sin(this.t * 17) * (this.kind.id === 'boot' ? 0 : 0.16);
    fish.visible = true;
    fish.position.set(stand.position.x + Math.sin(yaw) * 0.41, stand.position.y + lerp(0.86, 1.2, up), stand.position.z + Math.cos(yaw) * 0.41);
    // Nose to her right, side on to whoever is looking.
    fish.rotation.set(0.05 + flap * 0.3, yaw - Math.PI / 2 + flap, flap * 0.5, 'YXZ');
  }

  private tips(device: Input['device']): void {
    const { hud } = this;
    const word = { aim: 'Cast', load: 'Cast', wait: 'Strike', bite: 'Strike', fight: 'Wind' }[this.phase as string] ?? '';
    hud.word(word, word === 'Strike' ? '' : word && 'hold');
    const use = device === 'touch' ? `<b>${word}</b>` : device === 'gamepad' ? '<kbd>A</kbd>' : '<kbd>Space</kbd>';
    switch (this.phase) {
      case 'aim':
      case 'load':
        return hud.tip(this.why && !this.still.wondering ? this.why : `Hold ${use}, and let go to cast.${this.casts < 2 ? ' The further out, the bigger they are.' : ''}`);
      case 'cast':
        this.why = '';
        return hud.tip('');
      case 'wind':
        return hud.tip(this.why);
      case 'away':
        return hud.tip('');
      case 'wait':
        return hud.tip(this.casts < 3 ? 'Wait for the float to go right under. Never mind the nibbles.' : `Tap ${use} to twitch it, and strike when it goes right under.`);
      case 'bite':
        return hud.tip(`Strike! Press ${use}.`);
      case 'fight': {
        const { fight } = this;
        if (!fight) return;
        const side = fight.side > 0 ? 'left' : 'right';
        const away = fight.side > 0 ? 'right' : 'left';
        return hud.tip(
          fight.tension > 0.8 ? 'Let go! Give it line.'
          : fight.running ? `It’s running ${side}. Lean <b>${away}</b>, and let it run.`
          : `Now wind. Hold ${use}.`,
        );
      }
      case 'show':
        return hud.tip('');
    }
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { stand, eye, look } = this;
    const tall = innerHeight > innerWidth;
    const { x, y, z } = stand.position;
    let fov = tall ? 62 : 50;
    let ease = 3.2;
    if (this.phase === 'show') {
      // From out over the water, with the island behind her.
      const t = stand.yaw + 0.5 - 0.35 + 0.1 * Math.sin(this.t * 0.3);
      const r = tall ? 2.9 : 2.35;
      a.set(x + Math.sin(t) * r, y + 1.32, z + Math.cos(t) * r);
      // She stands to the right, to leave the left of the screen for its name.
      const aside = tall ? 0 : 0.5;
      b.set(x + Math.cos(t) * -aside * -1, y + (tall ? 1.02 : 1.12), z - Math.sin(t) * -aside * -1);
      fov = tall ? 52 : 44;
      ease = 60;
    } else {
      const yaw = stand.yaw + this.aim + this.round * 0.75;
      const fight = this.phase === 'fight' ? 1 : 0;
      // Further round to the side in a fight, where the bend in the rod can be seen.
      let r = (tall ? 4.3 : 3.5) + fight * (tall ? 0.5 : -0.7);
      // An upright phone has not the width to go far round without losing her and the rod.
      const off = tall ? 0.55 + fight * 0.2 : 1.05 + fight * 0.8;
      // Behind her, over the right shoulder, and closer in where the land rises at her back.
      const high = y + 2.25 - fight * 0.35;
      for (; ; r -= 0.35) {
        a.set(x - Math.sin(yaw) * r - Math.cos(yaw) * off, high, z - Math.cos(yaw) * r + Math.sin(yaw) * off);
        const ground = this.deps.world.heightAt(a.x, a.z) + 0.55;
        if (ground < high || r < 2.2) {
          a.y = Math.max(high, ground);
          break;
        }
      }
      const d = tall ? 13 : 11;
      b.set(x + Math.sin(yaw) * d, lerp(y, this.deps.state.tide, 0.7) + (tall ? -0.6 : 0.5), z + Math.cos(yaw) * d);
      if (this.phase === 'bite' || fight) fov -= 4;
      if (this.phase !== 'aim' && this.phase !== 'load') fov = nearer(fov);
    }
    if (this.cut) {
      eye.copy(a);
      look.copy(b);
      this.cut = false;
    } else {
      const k = 1 - Math.exp(-ease * dt);
      eye.lerp(a, k);
      look.lerp(b, k);
    }
    position.copy(eye);
    target.copy(look);
    return fov;
  }

  update(dt: number): void {
    for (const r of this.ripples) {
      if (!r.mesh.visible) continue;
      r.age += dt / 1.6;
      if (r.age >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const { x, z } = r.mesh.position;
      r.mesh.position.y = this.water(x, z) + 0.03;
      r.mesh.scale.setScalar(0.12 + r.size * Math.sqrt(r.age));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - r.age) ** 1.4;
    }
    if (!this.active || !this.rod.visible) return;
    this.drawRod();
    this.drawEnd(dt);
    this.drawLine();
  }

  private drawRod(): void {
    const p = this.deps.state.player;
    const { grip, along, bend, tip } = this;
    rodAt(this.swing, this.lean, a, b);
    const sin = Math.sin(p.yaw);
    const cos = Math.cos(p.yaw);
    // From her frame, where x is to the left, to the world's.
    grip.set(p.position.x + cos * a.x + sin * a.z, p.position.y + a.y, p.position.z - sin * a.x + cos * a.z);
    along.set(cos * b.x + sin * b.z, b.y, -sin * b.x + cos * b.z);
    // It bends towards whatever is on the other end, but only across itself.
    c.copy(this.at).sub(tip.copy(grip).addScaledVector(along, ROD)).normalize();
    const load = this.phase === 'load' ? -0.12 * this.power : this.phase === 'cast' && this.t < 0.3 ? 0.34 : this.pull;
    bend.copy(c).addScaledVector(along, -c.dot(along)).multiplyScalar(load * 1.7);
    const pos = this.rod.geometry.attributes.position as THREE.BufferAttribute;
    const nor = this.rod.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < RINGS; i++) {
      const s = i === 1 ? 0.075 : i === 2 ? 0.078 : i / (RINGS - 1);
      const at = i === 0 ? -0.03 : s;
      a.copy(grip).addScaledVector(along, (at - 0.04) * ROD * (1 - 0.18 * Math.abs(load) * at * at)).addScaledVector(bend, at * at * at * ROD * 0.42 * (at > 0 ? 1 : 0));
      const wide = i < 2 ? 0.02 : lerp(0.015, 0.0045, s);
      // Any two directions across it will do, as long as they turn slowly along its length.
      b.set(cos, 0, -sin);
      c.crossVectors(along, b).normalize();
      for (let j = 0; j < SIDES; j++) {
        const t = (j / SIDES) * Math.PI * 2;
        e.copy(b).multiplyScalar(Math.cos(t)).addScaledVector(c, Math.sin(t));
        nor.setXYZ(i * SIDES + j, e.x, e.y, e.z);
        pos.setXYZ(i * SIDES + j, a.x + e.x * wide, a.y + e.y * wide, a.z + e.z * wide);
      }
      if (i === RINGS - 1) tip.copy(a);
    }
    pos.needsUpdate = nor.needsUpdate = true;
    this.reel.position.copy(grip).addScaledVector(along, 0.16).addScaledVector(c.crossVectors(along, b.set(cos, 0, -sin)), 0.055);
    this.reel.rotation.y = p.yaw;
  }

  private drawEnd(_dt: number): void {
    const { bob, at, phase, tip, fish } = this;
    if (phase === 'aim' || phase === 'load' || (phase === 'cast' && this.t < 0.14)) {
      // Hanging from the tip, swinging a little.
      const t = this.ctx.uniforms.uTime.value;
      at.set(tip.x + Math.sin(t * 1.7) * 0.07, tip.y - 0.75, tip.z + Math.cos(t * 1.3) * 0.07);
    }
    bob.position.copy(at);
    // Never too small to see once it is out on the water. On the rod beside her it is the size a float is.
    const far = this.ctx.camera.position.distanceTo(at);
    const near = clamp((at.distanceTo(tip) - 1) / 5);
    bob.scale.setScalar(lerp(0.42, Math.max(1, far / 11, (far * across(18, this.ctx.camera.fov)) / 0.3), near));
    bob.rotation.set(phase === 'cast' ? this.t * 9 : this.sea.slopeZ * 0.8 + this.nibble * Math.sin(this.t * 40), 0, -this.sea.slopeX * 0.8);
    bob.visible = phase !== 'fight';
    const up = phase === 'fight' && this.leap > 0;
    if (phase !== 'show') fish.visible = up;
    fish.scale.setScalar(this.scale * (up ? 1 + clamp((this.out - 8) / 14) : 1));
    if (!up) return;
    const k = 1 - this.leap;
    const yaw = this.stand.yaw + this.aim + this.round + (this.fight?.side ?? 1) * 1.3;
    fish.position.copy(at).addScaledVector(e.set(Math.sin(yaw), 0, Math.cos(yaw)), k * 1.6 - 0.8);
    fish.position.y = this.water(at.x, at.z) - 0.35 + Math.sin(k * Math.PI) * 1.35;
    fish.rotation.set(-Math.cos(k * Math.PI) * 1.1, yaw + Math.sin(k * 26) * 0.25, k * 2.4, 'YXZ');
  }

  private drawLine(): void {
    const pos = this.line.geometry.attributes.position as THREE.BufferAttribute;
    const { tip, at, phase, fight } = this;
    const end = this.fish.visible ? this.fish.position : at;
    const sag = phase === 'fight' ? 1.1 * (1 - clamp((fight?.tension ?? 1) * 1.6)) : phase === 'wait' ? 1.3 : phase === 'cast' ? 0.6 : 0.02;
    for (let i = 0; i < KNOTS; i++) {
      const k = i / (KNOTS - 1);
      a.lerpVectors(tip, end, k);
      a.y -= Math.sin(k * Math.PI) * sag;
      if (phase !== 'aim' && phase !== 'load' && k > 0.5) a.y = Math.max(a.y, Math.min(end.y, this.deps.state.tide));
      pos.setXYZ(i, a.x, a.y, a.z);
    }
    pos.needsUpdate = true;
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.hud.word('');
    const { state, life } = this.deps;
    state.player.play = null;
    // Turned round to the land, and a step or two up it: straight ahead is the sea.
    const { stand } = this;
    state.player.yaw = stand.yaw + Math.PI;
    for (const back of [2.4, 1.6, 0.8]) {
      const x = stand.position.x - Math.sin(stand.yaw) * back;
      const z = stand.position.z - Math.cos(stand.yaw) * back;
      const y = this.deps.world.heightAt(x, z);
      if (Math.abs(y - stand.position.y) > 0.7 || this.deps.world.colliders.some((c) => insideCollider(c, x, z, 0.5))) continue;
      state.player.position.set(x, y, z);
      break;
    }
    this.fight = null;
    this.leap = 0;
    for (const o of [this.rod, this.reel, this.line, this.bob, this.fish]) o.visible = false;
    life.command({ do: 'follow' });
    this.hud.prod(false);
    this.hud.show(false);
    this.hud.card(null);
    if (this.input) this.wasHeld = true;
  }

  dispose(): void {
    this.stop();
    this.hud.dispose();
    for (const t of this.trash) t.dispose();
  }
}
