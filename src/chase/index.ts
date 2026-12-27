/**
 * Over the island in the dark with the guards after her. It runs beside the core: she walks, runs, rides and whistles
 * as she always does, and this puts four men with torches in her way, long grass to lie in, and Bosun to draw them off.
 *
 *   chase.start({ to, heat, radius })   under a dark screen, with her already standing where she sets out from
 *   chase.state                         'running', then 'caught' or 'there'
 *   chase.again()                       after 'caught', under a dark screen: sets her back a little way and goes on
 *   chase.stop()                        after 'there', or to call it off
 */
import { Still } from '../pastime/kind';
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle } from '../core/math';
import type { Post } from '../core/post';
import type { Ctx, GameState, Life, StoryLine, World } from '../core/types';
import { Beats, voice } from './beats';
import { Hud, type Look } from './hud';
import type { Scene } from '../core/script';
import type { Stage } from '../nollaig/midnight';
import type { Ui } from '../ui/ui';
import { HALF, Hunt, NOBODY, type Ground, type Guard, type Point, type Quarry } from './hunt';
import { Reeds, clumps } from './reeds';
import { Squad } from './squad';
import { SLICES, Torchlight } from './torch';
import { ledOff, seen, sitDown, type Night } from './turns';
import { FieldWall } from './wall';

export interface ChaseDeps {
  world: World;
  life: Life;
  state: GameState;
  input: Input;
  colliders: ColliderIndex;
  post: Post;
  parent: HTMLElement;
  /** The player's own hands on her, or not. */
  enable(on: boolean): void;
  place(at: THREE.Vector3, yaw: number): void;
  whistle(): void;
  /** Nothing else is going on: no scene, no page to read. */
  free(): boolean;
  /** Words are up, where the tips go. */
  speaking(): boolean;
  say(lines: StoryLine[]): void;
}

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const DOG_REST = 20;
/** Metres from the end at which they all see her, on the second night. */
const RACE = 112;

export class Chase {
  state: 'idle' | 'running' | 'caught' | 'there' = 'idle';
  /** How often she has been caught and shouted at this time. */
  caught = 0;
  shouts = 0;
  hunt: Hunt | null = null;
  private to = new THREE.Vector3();
  /** Where the way ends: at `to`, or by it. */
  private end = new THREE.Vector3();
  private radius = 5;
  private way: ReturnType<NonNullable<Life['way']>> | null = null;
  /** A moment is due that has to be staged: whoever runs the scenes then runs `scene`. */
  turn: 'sit' | 'race' | 'away' | null = null;
  private done = { sit: false, race: false, away: false };
  private act: ((dt: number) => void) | null = null;
  /** What happens along the way. */
  beats: Beats | null = null;
  private wall: FieldWall | null = null;
  private soft = (_x: number, _z: number): boolean => true;
  private squad: Squad | null = null;
  private light: Torchlight | null = null;
  private reeds: Reeds | null = null;
  private hud: Hud | null = null;
  private readonly ground: Ground;
  private still = new Still();
  /** The nearest she has come to the door, seconds since it was bettered, and how long that may go on. */
  private gain = { best: Infinity, t: 0, most: 60 };
  /** Seconds into a short dip to dark, or -1. */
  private dip = -1;
  private readonly down = { on: false, held: false, t: 0 };
  private readonly her: Quarry = { x: 0, y: 0, z: 0, vx: 0, vz: 0, crouch: 0, riding: false };
  private holding: Guard | null = null;
  private time = 0;
  private since = 0;
  private stray = 0;
  private told = 0;
  private lookFor = 0;
  private look: Look = 'clear';
  /** Bosun: until he may bark again, and what he is at. */
  private dog = { rest: 0, t: -1, astray: false, at: new THREE.Vector3(), eye: new THREE.Vector3(), barks: 0, used: 0, drew: 0 };
  /** What she has shown that she knows. */
  private knows = { hide: 0, whistle: false };
  private rng: () => number;

  constructor(
    private ctx: Ctx,
    private deps: ChaseDeps,
  ) {
    const { world, colliders, state } = deps;
    this.rng = ctx.rng('chase');
    this.ground = {
      heightAt: (x, z) => world.heightAt(x, z),
      solid: (x, y, z) => colliders.blocks(x, y, z, 0),
      roof: (x, z) => colliders.roofAt(x, z),
      push: (p) => colliders.resolve(p, 0.35, 1.7, 0.5),
      cover: (x, z) => world.coverAt?.(x, z) ?? 0,
      get sea() {
        return state.tide;
      },
    };
  }

  /** Metres to where she is going, as the crow flies. */
  private get left(): number {
    const { to, end, her } = this;
    return Math.min(Math.hypot(to.x - her.x, to.z - her.z), Math.hypot(end.x - her.x, end.z - her.z));
  }
  get running(): boolean {
    return this.state === 'running';
  }
  /** 0..100, for the words after it. */
  get score(): number {
    return clamp(100 - this.caught * 22 - this.shouts * 4, 10, 100);
  }

  start({ to, heat, radius }: { to: THREE.Vector3; heat: 0 | 1; radius: number }): void {
    this.stop();
    this.clear();
    this.still.reset();
    this.gain = { best: Infinity, t: 0, most: 60 };
    this.shut = 0;
    this.blocked = false;
    this.dip = -1;
    const { life, state, post } = this.deps;
    this.to.copy(to);
    this.radius = radius;
    this.dry.copy(state.player.position);
    this.nearest.copy(state.player.position);
    this.moved.t = 0;
    this.returned = 0;
    Object.assign(this, { caught: 0, shouts: 0, time: 0, since: 0, stray: 0, told: 0, look: 'clear', lookFor: 0, holding: null });
    Object.assign(this.dog, { rest: 4, t: -1, barks: 0, used: 0, drew: 0 });
    this.hunt = new Hunt(this.ground, this.rng, heat);
    this.findWay();
    this.hunt.setRoute(this.trace());
    const soft = (this.soft = (x: number, z: number) => {
      const s = this.deps.world.surfaceAt(x, z);
      // Marram on the sand, above where the tide comes.
      return s === 'grass' || s === 'heather' || (s === 'sand' && this.deps.world.heightAt(x, z) > this.deps.state.tide + 1.3);
    });
    this.hunt.clumps = clumps(this.hunt.route, this.ground, this.rng, soft);
    this.deps.world.object!.userData.clumps = this.hunt.clumps;
    this.reeds = new Reeds(this.hunt.clumps, this.ground, this.rng, this.ctx.quality === 'low');
    this.turn = this.act = null;
    this.done = { sit: heat !== 0, race: heat !== 1, away: false };
    if (heat === 0) {
      const rng = this.ctx.rng('chase/wall');
      this.wall = new FieldWall(rng, this.ctx.quality === 'low');
      this.wall.stand(this.hunt, this.ground, this.hunt.length * 0.5, soft);
      this.ctx.scene.add(this.wall.mesh);
    }
    this.squad = new Squad(life, (x, z) => this.deps.world.heightAt(x, z));
    this.light = new Torchlight(this.ctx.quality, HALF);
    this.ctx.scene.add(this.reeds.object, this.squad.object);
    post.relight = this.light.material;
    this.hud = new Hud(this.deps.parent);
    this.hunt.begin();
    const { hunt } = this;
    this.beats = new Beats(
      {
        ctx: this.ctx,
        life,
        hunt,
        her: this.her,
        say: (text, g) => this.speak(text, g),
        bark: () => this.bolt(),
        dogOut: () => this.dog.t >= 0,
      },
      heat,
    );
    state.player.crouch = 0;
    state.player.flame = 0;
    this.state = 'running';
    this.deps.state.hunted = true;
  }

  private speak(text: string, g: Guard): void {
    const position = new THREE.Vector3(g.x, g.y + 1.6, g.z);
    this.deps.say([
      { text, who: 'A guard', hold: Math.max(1.7, 1 + text.length * 0.045), shown: () => this.ctx.events.emit('folk:say', { who: voice(g), text, position }) },
    ]); // prettier-ignore
  }

  /** The way there, or as near to there as a path goes: a house may stand on a rock with nothing but steps up to it. */
  private findWay(): void {
    const { life, world } = this.deps;
    this.end.copy(this.to);
    for (let go = 0; go < 2; go++) {
      const way = (this.way = life.way?.(this.end) ?? null);
      while (way && !way.finished) way.grow(20000);
      if (!way || this.setOut(v)) return;
      let least = Infinity;
      for (const { points } of world.sites.paths)
        for (const q of points) {
          const d = Math.hypot(q.x - this.to.x, q.z - this.to.z);
          if (d < least) {
            least = d;
            this.end.copy(q);
          }
        }
    }
  }
  /** The nearest place to her that the way can be told from. */
  private setOut(out: THREE.Vector3): boolean {
    const p = this.deps.state.player.position;
    for (let r = 0; r < 80; r += 5)
      for (let a = 0; a < (r ? 12 : 1); a++) {
        const x = p.x + Math.sin(a * 0.5236) * r;
        const z = p.z + Math.cos(a * 0.5236) * r;
        if (this.way!.from(x, z) === Infinity || this.ground.heightAt(x, z) < this.ground.sea) continue;
        out.set(x, 0, z);
        return true;
      }
    return false;
  }

  /** For the arrow in the corner: the next bit of the way, and how far it is by it. */
  readonly guide = (): { next: THREE.Vector3; left: number } | null => {
    const { hunt } = this;
    if (this.state !== 'running' || !hunt) return null;
    const p = hunt.at(Math.min(hunt.length, hunt.along + 16));
    this.next.set(p.x, 0, p.z);
    return { next: this.next, left: hunt.length - hunt.along };
  };
  private next = new THREE.Vector3();

  /** Her way from where she stands, a point every few metres. */
  private trace(): Point[] {
    const p = this.deps.state.player.position;
    const out: Point[] = [{ x: p.x, z: p.z }];
    let { x, z } = p;
    // On a pier or among walls there may be no telling: then from the nearest place where there is.
    if (this.way?.from(x, z) === Infinity && this.setOut(v)) {
      ({ x, z } = v);
      out.push({ x, z });
    }
    // Square by square is all corners: take them off.
    const way = this.way?.path(x, z) ?? [];
    for (let i = 0; i < way.length; i++) {
      const a = way[Math.max(0, i - 1)];
      const b = way[i];
      const c = way[Math.min(way.length - 1, i + 1)];
      out.push({ x: (a.x + b.x * 2 + c.x) / 4, z: (a.z + b.z * 2 + c.z) / 4 });
    }
    out.push({ x: this.end.x, z: this.end.z });
    // What stands in the way is gone round: walls, and a boat on its trestles.
    return this.way?.clear(out) ?? out;
  }

  /** Sets her back a little way along the road she has come, with the four of them gone on ahead. */
  again(): void {
    const { hunt } = this;
    if (this.state !== 'caught' || !hunt) return;
    // Whoever is caught over and over gets a bit further on each time, so that it ends for everybody.
    const past = this.caught - 2;
    const s = past > 0 ? Math.min(hunt.length - 24, hunt.along + 0.12 * past * hunt.length) : Math.max(0, hunt.along - 32);
    // In the race the last of it is done for her, sooner than all over again for ever.
    const last = hunt.rush >= 0 && this.caught > 2;
    const at = hunt.at(last ? hunt.length - 3 : s);
    const on = hunt.at(s + 5);
    v.set(at.x, this.ground.heightAt(at.x, at.z), at.z);
    this.deps.place(v, Math.atan2(on.x - at.x, on.z - at.z));
    hunt.scatter(at);
    this.beats?.moved();
    if (hunt.rush >= 0) {
      const { x, y, z } = v;
      hunt.chaseHer({ x, y, z, vx: 0, vz: 0, crouch: 0, riding: false }, 24);
      if (!last) this.ctx.events.emit('chase:turn', { of: 'run', position: v.clone() });
    }
    this.holding = null;
    this.since = 0;
    this.dog.rest = Math.min(this.dog.rest, 3);
    this.deps.state.player.crouch = 0;
    this.deps.enable(true);
    this.state = 'running';
    this.deps.state.hunted = true;
  }

  /** She is there, or it is called off. The four of them walk on for a bit, with nothing more to do with her. */
  stop(): void {
    if (this.state === 'idle') return;
    if (this.state === 'caught') this.deps.enable(true);
    const there = this.state === 'there';
    this.state = 'idle';
    this.deps.state.hunted = false;
    this.beats?.dispose();
    this.beats = null;
    this.turn = this.act = null;
    if (this.dip >= 0) {
      this.dip = -1;
      this.deps.post.fade = 0;
      this.deps.enable(true);
    }
    this.hud?.dispose();
    this.hud = null;
    delete this.deps.state.player.crouch;
    // Unless he is leading all of them off down the strand, which he may finish.
    if (!there || !this.hunt?.away) {
      if (this.dog.t >= 0) this.deps.life.command({ do: 'follow' });
      this.dog.t = -1;
    }
    this.leaving = there ? 12 : 0;
    if (!there) this.clear();
  }
  private leaving = 0;

  private clear(): void {
    this.squad?.dispose();
    this.reeds?.dispose();
    this.light?.dispose();
    this.wall?.dispose();
    this.beats?.dispose();
    this.wall = this.beats = null;
    delete this.deps.world.object!.userData.clumps;
    this.squad = this.reeds = this.light = this.hunt = this.way = null;
    this.deps.post.relight = null;
  }

  /** One press gets her down and the next gets her up. Holding it works too. */
  private stoop(dt: number, live: boolean): void {
    const { down } = this;
    const { input, state } = this.deps;
    const held = live && input.shield;
    if (held && !down.held) {
      down.on = !down.on;
      down.t = 0;
    } else if (held) down.t += dt;
    else if (down.held && down.t > 0.45) down.on = false;
    down.held = held;
    if (!live || state.player.riding) down.on = false;
    // Nobody near enough to hear her: she covers the ground.
    if (live && !down.on && !held && Math.hypot(input.move.x, input.move.y) > 0.8 && !this.beats?.busy) {
      const p = state.player.position;
      if (this.hunt!.guards.every((g) => Math.hypot(g.x - p.x, g.z - p.z) > 27)) input.run = true;
    }
    // With somebody after her she runs without being asked, and nobody runs bent double.
    if (live && this.hunt!.chased && !this.hunt!.hidden && Math.hypot(input.move.x, input.move.y) > 0.4 && !held) {
      input.run = true;
      if (this.hunt!.guards.some((g) => g.mind === 'run' && g.blind < 0.5)) down.on = false;
    }
  }

  /** Before the core, so that the whistle is this one's to take. */
  update(dt: number): void {
    const { hunt, deps, her } = this;
    if (!hunt) return;
    if (this.state === 'idle') {
      if ((this.leaving -= dt) < 0) return this.clear();
      // Out of their minds as soon as she is out of their sight.
      hunt.update(dt, NOBODY, () => {});
      this.bark(dt);
      return;
    }
    const p = deps.state.player;
    this.time += dt;
    const live = this.state === 'running' && deps.free();
    this.stoop(dt, live);
    p.crouch = damp(p.crouch ?? 0, live && this.down.on && !p.riding && p.mode === 'walk' && p.grounded ? 1 : 0, 9, dt);
    if (p.crouch < 0.01) p.crouch = 0;
    Object.assign(her, {
      x: p.position.x,
      y: p.position.y,
      z: p.position.z,
      vx: p.velocity.x,
      vz: p.velocity.z,
      crouch: p.crouch,
      riding: p.riding,
    });

    // Off the edge and into the sea: she is back on the way before she has swum anywhere.
    this.wet = live && p.mode === 'swim' ? this.wet + dt : 0;
    if (live && this.dip < 0 && p.mode === 'walk' && p.grounded && hunt.astray < 14 && p.position.y > this.ground.sea + 0.7) this.dry.copy(p.position);
    this.moved.t -= dt;
    if (this.wet > 1.4 && this.dip < 0) this.lift(true);
    if (live && this.dip >= 0) this.carry(dt);
    else if (live) {
      this.still.update(dt, deps.input);
      this.dawdle(dt);
      this.since += dt;
      if (deps.input.take('whistle')) this.whistle();
      hunt.update(dt, her, (e) => {
        if (this.state !== 'running') return;
        if (e.kind === 'shout') {
          this.shouts++;
          this.ctx.events.emit('chase:shout', { position: new THREE.Vector3(e.guard.x, e.guard.y + 1.6, e.guard.z) });
        } else if (e.kind === 'cut') {
          this.speak('Cut her off! Get in front of her!', e.guard);
          const g = hunt.guards[1];
          g.shouted = 0;
          this.ctx.events.emit('chase:beat', { of: 'race:cut', position: new THREE.Vector3(g.x, g.y + 1.4, g.z) });
        } else if (e.kind === 'grab') this.take(e.guard);
      });
      if (this.running) this.beats?.update(dt);
      // A long night of it makes them tired.
      if (this.since > 110 && hunt.mercy < 4) {
        this.since = 60;
        hunt.mercy++;
      }
      if (hunt.astray > 38 && (this.stray += dt) > 4) {
        this.stray = 0;
        hunt.setRoute(this.trace());
        if (hunt.rush < 0) {
          this.beats?.stop();
          hunt.begin();
        }
      } else if (hunt.astray < 30) this.stray = 0;
      if (!this.turn && this.left < this.radius && Math.hypot(her.x - this.end.x, her.z - this.end.z) < this.radius + 14 && (!hunt.chased || hunt.rush >= 0) && !this.barred(dt)) this.arrive();
      else this.due();
    } else if (this.act) this.act(dt);
    this.bark(dt);
    this.told -= dt;
    if (this.told < 0) {
      this.told = 0.2;
      this.ctx.events.emit('chase:alert', { level: this.state === 'running' ? hunt.alert : this.state === 'caught' ? 0.5 : 0 });
    }
    this.reeds!.update(dt, this.time, her.x, her.z, Math.hypot(her.vx, her.vz), this.knows.hide < 3 ? 1 : 0);
  }

  /** Lost, or stood there too long: after a while the night moves on by itself, so that it ends for everybody. */
  private dawdle(dt: number): void {
    const { gain } = this;
    // Twelve metres on buys twelve seconds: anybody walking keeps well ahead of that, somebody going in circles doesn't.
    // A careful run is over inside five minutes. From there on it moves her along every so often whatever she does.
    const late = this.time > 300;
    if (late) gain.most = Math.min(gain.most, 20);
    if (this.left < gain.best - 12) {
      [gain.best, gain.t] = [this.left, Math.max(0, gain.t - (late ? 0 : 12))];
      this.nearest.copy(this.dry);
    } else if (!this.hunt!.chased) gain.t += dt;
    if (gain.t < gain.most) return;
    // Gone off, or running the wrong way, she is only put back at the nearest she has been. If that is no help she is taken on.
    const wrong = this.left > gain.best + 30;
    if (wrong) this.dry.copy(this.nearest);
    this.lift((wrong || this.hunt!.astray > 20) && this.returned++ < 4);
  }
  private wet = 0;
  private returned = 0;
  /** The last of the way that she stood on. */
  private dry = new THREE.Vector3();
  /** Where she was when she had the least left to go. */
  private nearest = new THREE.Vector3();
  /** What has been done with her, in words, and for how much longer it is said. */
  private moved = { said: '', t: 0 };
  /** Out of the sea, or from far off it, she is only put back where she left the way. */
  private back = false;
  private lift(back: boolean): void {
    this.back = back;
    this.dip = 0;
    this.deps.enable(false);
    this.deps.state.player.velocity.set(0, 0, 0);
  }
  /** A dip to dark, and she is further along the way. */
  private carry(dt: number): void {
    const { hunt, gain, deps } = this;
    const was = this.dip;
    this.dip += dt;
    if (was < 0.8 && this.dip >= 0.8) {
      // As far as the last of it, and from there to the door itself.
      const last = hunt!.length - 24;
      const at = this.back ? { x: this.dry.x, z: this.dry.z } : hunt!.at( hunt!.along > last - 12 ? hunt!.length - 2 : Math.min(last, hunt!.along + Math.max(70, 0.2 * hunt!.length)));
      const { x, z } = at;
      const on = this.back ? hunt!.at(hunt!.where({ x, z }) + 6) : hunt!.at(hunt!.along + 5);
      v.set(x, this.ground.heightAt(x, z), z);
      this.moved = { said: !this.back ? 'You were a long time there, so you are farther on. Go the way the arrow points.' : deps.state.player.mode === 'swim' ? 'The sea is no way to go. You are back on the path.' : 'You had gone astray. You are back on the path.', t: 7 };
      deps.place(v, Math.atan2(on.x - x, on.z - z));
      hunt!.scatter({ x, z });
      this.beats?.moved();
      Object.assign(gain, { best: Infinity, t: 0, most: Math.max(this.back ? 40 : 18, gain.most * 0.5) });
    }
    if (this.dip >= 1.7) {
      this.dip = -1;
      deps.post.fade = 0;
      deps.enable(true);
    } else deps.post.fade = clamp(this.dip < 0.8 ? this.dip / 0.6 : (1.7 - this.dip) / 0.7);
  }

  /** After the core and its camera have moved: bodies, light and signs. */
  draw(dt: number): void {
    const { hunt, light, squad } = this;
    if (!hunt || !light || !squad) return;
    const { camera } = this.ctx;
    if (this.state === 'caught' && this.holding) {
      // Round to face him, and the light.
      const p = this.deps.state.player;
      p.yaw = dampAngle(p.yaw, Math.atan2(this.holding.x - p.position.x, this.holding.z - p.position.z), 7, dt);
    }
    squad.update(dt, hunt.guards, this.her, light, this.holding, hunt.rush >= 0 && !this.act);
    hunt.guards.forEach((g, i) => {
      light.on[i] = damp(light.on[i], this.state === 'idle' && this.leaving < 3 ? 0 : 1, 4, dt) * Math.min(1, g.lit);
      this.stops(g, i);
    });
    const grip = this.state === 'caught' ? this.holding : null;
    light.bounce.w = damp(light.bounce.w, grip ? 0.55 : 0, 5, dt);
    if (grip) {
      const p = this.deps.state.player.position;
      light.bounce.x = p.x + (grip.x - p.x) * 0.45;
      light.bounce.y = p.y + 1.25;
      light.bounce.z = p.z + (grip.z - p.z) * 0.45;
    }
    this.beside(camera);
    light.look(camera, hunt.range);
    if (!this.act) this.signs(dt);
  }

  /** While his light is on her the picture comes down into the grass beside her, and looks up at him. */
  private beside(camera: THREE.PerspectiveCamera): void {
    const { hunt, her, beats } = this;
    const k = beats && !this.act ? beats.close : 0;
    if (beats?.over) this.star = beats.over;
    const { star } = this;
    if (k < 0.01 || !star) return;
    const upright = innerWidth < innerHeight;
    const d = Math.max(1, Math.hypot(star.x - her.x, star.z - her.z));
    const [s, c] = [(star.x - her.x) / d, (star.z - her.z) / d];
    // Behind her from where he is, and a little to one side, so that he stands over her shoulder.
    const back = upright ? 2.7 : 2.3;
    v.set(her.x - s * back + c * 0.75, 0, her.z - c * back - s * 0.75);
    v.y = Math.max(her.y + 1.35, hunt!.height(v.x, v.z) + 1.25);
    const e = k * k * (3 - 2 * k);
    camera
      .getWorldDirection(w)
      .multiplyScalar(d + 3)
      .add(camera.position);
    camera.position.lerp(v, e);
    w.lerp(v.set(her.x + s * d * 0.75, her.y + 0.4 + (star.y - her.y + 1.0) * 0.75, her.z + c * d * 0.75), e);
    camera.lookAt(w);
    camera.fov += ((upright ? 56 : 42) - camera.fov) * e;
    camera.updateProjectionMatrix();
  }
  private star: Guard | null = null;

  /** How far each slice of his beam gets before a wall. A few of them each time. */
  private slice = 0;
  private stops(g: Guard, i: number): void {
    const { light, ground, hunt } = this;
    for (let n = 0; n < 3; n++) {
      const j = (this.slice + n * 3) % SLICES;
      const a = g.torch + (j / (SLICES - 1) - 0.5) * 2 * HALF * 1.25;
      const slope = Math.tan(g.tilt);
      let d = 0.6;
      for (; d < hunt!.range * 1.5; d += 0.45) {
        const x = g.x + Math.sin(a) * d;
        const z = g.z + Math.cos(a) * d;
        if (ground.solid(x, Math.max(g.y + 1.2 + slope * d, ground.heightAt(x, z) + 0.5), z)) break;
      }
      light!.stop[i * SLICES + j] = d + 0.25;
    }
    if (i === 3) this.slice = (this.slice + 1) % SLICES;
  }

  /** Whether it is time for the moment this night has in it. */
  private due(): void {
    const { hunt, wall, done, turn, dog, her } = this;
    if (turn || !hunt || this.dip >= 0) return;
    if (
      !done.sit &&
      wall &&
      hunt.along > wall.along - 7 &&
      !hunt.chased &&
      dog.t < 0 &&
      !her.riding &&
      hunt.astray < 24 &&
      !this.beats?.busy
    )
      this.turn = 'sit';
    if (!done.race && hunt.length - hunt.along < RACE) this.turn = 'race';
  }
  /** Runs what `turn` says is due, under whatever tells the story. */
  *scene(stage: Stage, ui: Ui, clock: { dt: number }): Scene {
    const { hunt, hud, turn, deps, ctx, wall } = this;
    if (!turn || !hunt || !hud) return;
    const me = this;
    this.beats?.stop();
    const night: Night = {
      ctx,
      hunt,
      hud,
      life: deps.life,
      state: deps.state,
      input: deps.input,
      get act() {
        return me.act;
      },
      set act(f) {
        me.act = f;
      },
    };
    this.down.on = false;
    try {
      if (turn === 'away') yield* ledOff(night, this.dog.at, stage, ui);
      else if (turn === 'race') {
        yield* seen(night, stage, ui);
      } else if (wall) {
        // Gone past it with somebody after her: then it is a wall further on.
        if (Math.abs(hunt.along - wall.along) > 26) wall.stand(hunt, this.ground, hunt.along + 8, this.soft);
        yield* sitDown(night, wall, stage, ui, clock);
      }
    } finally {
      this.done[turn] = true;
      this.turn = null;
      Object.assign(this.gain, { t: 0 });
      this.dog.rest = Math.max(this.dog.rest, 3);
      if (turn === 'away') this.arrive();
    }
  }

  private take(g: Guard): void {
    const p = this.deps.state.player;
    this.caught++;
    this.holding = g;
    g.speed = 0;
    this.state = 'caught';
    this.deps.enable(false);
    p.velocity.set(0, 0, 0);
    this.beats?.stop();
    this.ctx.events.emit('chase:held', { position: new THREE.Vector3(g.x, g.y + 1.3, g.z) });
    this.ctx.events.emit('chase:shout', { position: new THREE.Vector3(g.x, g.y + 1.6, g.z) });
  }

  /** Whoever has his hand on her. */
  get held(): { x: number; y: number; z: number } | null {
    return this.holding;
  }

  /** One of them stands between her and the way in, or could put a hand on her. He is given a while to go, or to see her. */
  private barred(dt: number): boolean {
    const near = this.beats?.barred || this.hunt!.guards.some((g) => Math.hypot(g.x - this.her.x, g.z - this.her.z) < 11);
    if (this.hunt!.rush >= 0) return false;
    return (this.blocked = near && (this.shut += dt) < 20);
  }
  private shut = 0;
  private blocked = false;

  private arrive(): void {
    if (this.hunt!.rush >= 0) {
      this.leadOff();
      this.turn = 'away';
      return;
    }
    this.state = 'there';
    this.hud?.show(false);
    for (const g of this.hunt!.guards) if (g.mind !== 'beat') g.sure = 0;
  }

  /* ------------------------------------------------------------ Bosun */

  private whistle(): void {
    const { dog, hunt, deps, her } = this;
    deps.whistle();
    if (hunt && hunt.rush >= 0) return;
    if (dog.astray && dog.t >= 0 && hunt) {
      // Back he comes, and there is nothing over there for them to go to.
      dog.t = -1;
      dog.astray = false;
      dog.rest = 5;
      hunt.bark.left = Math.min(hunt.bark.left, 1.5);
      deps.life.command({ do: 'follow' });
      return;
    }
    if (dog.rest > 0 || dog.t >= 0 || !hunt) return;
    this.knows.whistle = true;
    // Off to one side of her way, where nobody going to him would walk on her.
    if (!this.pick([36, 27])) return;
    this.send();
  }
  /** At the end of the race: away down the strand with him, barking, and all four of them after him. */
  private leadOff(): void {
    const { hunt, dog } = this;
    hunt!.rush = -1;
    hunt!.away = true;
    if (!this.pick([62, 48, 34])) dog.at.set(hunt!.guards[3].x, hunt!.guards[3].y, hunt!.guards[3].z);
    this.send();
    dog.t = 2.1;
    for (const g of hunt!.guards) [g.mind, g.sure] = ['search', 0];
    hunt!.distract(dog.at);
    this.ctx.events.emit('chase:turn', { of: 'away', position: dog.at.clone() });
  }
  /** After a hare, whatever anybody says: not far off, and not quietly. */
  private bolt(): boolean {
    if (this.dog.t >= 0 || !this.pick([15, 12, 18])) return false;
    this.send();
    this.dog.used--;
    this.dog.astray = true;
    return true;
  }
  private send(): void {
    const { dog, deps } = this;
    dog.eye.copy(dog.at).y += 0.6;
    dog.t = 0;
    dog.barks = 0;
    dog.used++;
    deps.life.command({ do: 'herd', at: dog.at, eye: dog.eye, pace: 9.5 });
  }
  /** Somewhere for him to bark, this far off. */
  private pick(fars: number[]): boolean {
    const { hunt, her, dog } = this;
    if (!hunt) return false;
    const on = hunt.at(hunt.along + 10);
    const ahead = Math.atan2(on.x - her.x, on.z - her.z);
    let best = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = ahead + (i / 16) * Math.PI * 2;
      for (const far of fars) {
        const x = her.x + Math.sin(a) * far;
        const z = her.z + Math.cos(a) * far;
        const h = this.ground.heightAt(x, z);
        if (h < this.ground.sea + 0.3 || this.ground.roof(x, z) > h + 0.5 || Math.abs(h - her.y) > 13) continue;
        let good = -Math.abs(Math.cos(a - ahead)) * 12 - Math.max(0, Math.cos(a - ahead)) * 14 + far * 0.2;
        for (const g of hunt.guards) {
          const d = Math.hypot(g.x - her.x, g.z - her.z);
          if (d > 80) continue;
          // How near to her the straight road from him to the dog would pass.
          const dx = x - g.x;
          const dz = z - g.z;
          const k = clamp(((her.x - g.x) * dx + (her.z - g.z) * dz) / (dx * dx + dz * dz));
          good -= Math.max(0, 14 - Math.hypot(g.x + dx * k - her.x, g.z + dz * k - her.z)) * 2.4;
          if (Math.hypot(dx, dz) < 9) good -= 14;
        }
        if (good > best) {
          best = good;
          dog.at.set(x, h, z);
        }
      }
    }
    return best > -Infinity;
  }

  private bark(dt: number): void {
    const { dog, hunt } = this;
    dog.rest -= dt;
    if (dog.t < 0 || !hunt) return;
    dog.t += dt;
    if (dog.t > 2.4 + dog.barks * 0.75 && dog.barks < 7) {
      if (dog.barks === 0) dog.drew = hunt.distract(dog.at);
      if (dog.barks++ % 4 !== 3) this.ctx.events.emit('dog:bark', { position: dog.at, kind: 'alert' });
    }
    if (dog.t > 9.5) {
      dog.t = -1;
      dog.astray = false;
      dog.rest = DOG_REST * 0.85 ** hunt.mercy;
      this.deps.life.command({ do: 'follow' });
    }
  }

  /* ------------------------------------------------------------ signs */

  private signs(dt: number): void {
    const { hud, hunt, her, dog } = this;
    if (!hud || !hunt) return;
    const { camera } = this.ctx;
    const { input } = this.deps;
    hud.show(this.state === 'running');
    if (this.state !== 'running') return;
    let sure = 0;
    let near = Infinity;
    let seeking = false;
    let looking = false;
    camera.getWorldDirection(w);
    const facing = Math.atan2(w.x, w.z);
    hunt.guards.forEach((g, i) => {
      const d = Math.hypot(g.x - her.x, g.z - her.z);
      near = Math.min(near, d);
      sure = Math.max(sure, g.mind === 'run' ? 1 : g.sure);
      seeking ||= g.mind === 'search' && g.t < 6;
      looking ||= g.sees || (g.mind === 'look' && d < 30);
      const mind = g.mind === 'run' ? 'after' : g.mind === 'beat' ? 'calm' : 'curious';
      const at = d < 62 || mind === 'after' ? v.set(g.x, g.y + 2.35, g.z) : null;
      hud.mark(i, at, d, g.mind === 'run' ? 1 : g.sure, mind, facing - Math.atan2(g.x - her.x, g.z - her.z), camera);
    });
    const now: Look = hunt.chased
      ? 'seen'
      : hunt.hidden
        ? 'hidden'
        : looking
          ? 'looking'
          : seeking && this.shouts
            ? 'lost'
            : near < 13
              ? 'near'
              : 'clear';
    // A word stays long enough to be read, unless it is bad news.
    this.lookFor -= dt;
    if (now !== this.look && (now === 'seen' || now === 'looking' || this.lookFor < 0)) {
      this.look = now;
      this.lookFor = 0.6;
      if (now === 'hidden') this.knows.hide++;
    }
    hud.look(this.look, sure);
    hud.low(this.down.on);
    if (hunt.rush >= 0) {
      hud.spot('grass', null, camera);
      hud.spot('dog', null, camera);
      hud.say(hunt.rush < 9 || her.vx ** 2 + her.vz ** 2 < 9 ? 'Run! The way the arrow points.' : '');
      return;
    }

    const k = hud.keys(input.device);
    // The nearest long grass, while she is still learning what it is for, and whenever somebody is after her.
    let grass: Point | null = null;
    let least = 24;
    for (const c of hunt.clumps) {
      const d = Math.hypot(c.x - her.x, c.z - her.z);
      if (d < least) [grass, least] = [c, d];
    }
    const beat = this.beats?.tip ?? null;
    if ((beat === 'grass' || beat === 'line') && this.beats!.grass) {
      grass = this.beats!.grass;
      least = Math.hypot(grass.x - her.x, grass.z - her.z);
    }
    const wants =
      grass &&
      !hunt.hidden &&
      !her.riding &&
      (this.knows.hide < 3 ||
        beat === 'grass' ||
        beat === 'line' ||
        beat === 'track' ||
        hunt.chased ||
        this.look === 'looking' ||
        this.look === 'near');
    hud.spot(
      'grass',
      wants ? v.set(grass!.x, this.ground.heightAt(grass!.x, grass!.z) + 1.7, grass!.z) : null,
      camera,
      least < 2.6 ? `${k.hide} Get down` : 'Hide here',
    );
    hud.spot('dog', dog.t > 2.2 ? v.copy(dog.at).setY(dog.at.y + 1.3) : null, camera);

    const ready = dog.rest <= 0 && dog.t < 0;
    const ahead = hunt.guards.some((g) => g.mind !== 'run' && Math.hypot(g.x - her.x, g.z - her.z) < 34);
    const there = this.left < this.radius + 14;
    hud.say(
      this.deps.speaking() && !hunt.chased
        ? ''
        : this.moved.t > 0 && !hunt.chased
          ? this.moved.said
          : hunt.chased && there
          ? 'Not to the door with them behind you. Lose them first.'
          : hunt.chased
            ? 'Run for the long grass, out of their light, and get down in it.'
            : this.blocked && there && beat !== 'door'
              ? 'There is a guard beside you. Not in at the door till he goes.'
              : beat
                ? {
                    line: hunt.hidden
                      ? 'Stay where you are till they are past.'
                      : 'Three of them in a line! Into the long grass, or round the end.',
                    track: hunt.hidden ? 'Let him go by.' : 'He has found your boot marks. Run, or hide off the road!',
                    behind: 'One of them is behind you. Go on, the way the arrow points.',
                    grass: hunt.hidden
                      ? 'He is coming down the road. Stay where you are.'
                      : least < 2.6
                        ? `Press ${k.hide} and get down in the grass.`
                        : 'A light is coming down the road. Into the long grass!',
                    still: hunt.hidden ? 'Do not move.' : `He is on top of you. ${k.hide} Get down!`,
                    go: 'Now. Up, and go on.',
                    sheep: 'The sheep has given you away. Get out of his light!',
                    slip: 'They are all watching the sheep. Go now!',
                    call: `Bosun is after a hare! ${k.whistle} Whistle him in.`,
                    called: 'Good dog. Get away from here before they come.',
                    door:
                      this.dog.rest <= 0
                        ? `One at the door. ${k.whistle} Whistle, or wait in the dark till he goes.`
                        : 'One at the door. Wait in the dark till he goes.',
                  }[beat]
                : dog.t >= 0
                  ? dog.t > 2.4
                    ? dog.drew
                      ? 'They are going to see what he is barking at. Go now.'
                      : 'Nobody was near enough to hear him.'
                    : 'Bosun is off to make a noise.'
                  : this.still.wondering && !(hunt.hidden && near < 20)
                    ? 'Go the way the arrow points. Stay out of the lights.'
                    : hunt.hidden && near < 16
                      ? `Stay down till he goes by. Then ${k.hide} to get up.`
                      : ready && ahead && (!this.knows.whistle || (this.look === 'looking' && dog.used < 3))
                        ? `${k.whistle} Whistle, and Bosun will draw them off.`
                        : this.knows.hide === 0 && grass && least < 18
                          ? `Press ${k.hide} in the long grass to hide.`
                          : '',
    );
  }
}
