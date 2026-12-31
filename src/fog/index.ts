/**
 * Up the hill in the fog after an old man, by his whistle. It runs beside the core, as the chase does: she walks as she always does, and this
 * closes the fog in, has him whistle, and has Bosun take her by the coat before she can step off the cliff. There is no falling and no
 * starting again.
 *
 *   fog.start(words)   under a dark screen: finds the edge, sits him at it, and puts her down where she sets out from
 *   fog.state          'running', then 'there' when she can see him
 *   fog.lift(seconds)  lets it thin out and blow away
 *   fog.stop()         at once, or when it has lifted
 *
 * The whole of the scene, with the talking, is in scene.ts.
 */
import { Still } from '../pastime/kind';
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { damp } from '../core/math';
import { wrapAngle } from '../life/rig';
import type { Post } from '../core/post';
import type { Ctx, GameState, Life, StoryLine, World } from '../core/types';
import type { fog as Words } from '../story/perils';
import { Hud } from './hud';
import { findPlace, lip, nearest, straight, type Place } from './place';
import { Veil } from './veil';

export interface FogDeps {
  world: World;
  life: Life;
  state: GameState;
  input: Input;
  colliders: ColliderIndex;
  post: Post;
  parent: HTMLElement;
  enable(on: boolean): void;
  place(at: THREE.Vector3, yaw: number): void;
  say(lines: StoryLine[]): void;
  speaking(): boolean;
  /** The camera, back behind her at once. */
  behind(): void;
  free(): boolean;
  offer(o: Call): void;
  withdraw(o: Call): void;
}
/** Calling out, wherever she is. */
export interface Call {
  position: THREE.Vector3;
  radius: number;
  rank: number;
  label: () => string | null;
  act: () => void;
}

/** Nobody runs when they cannot see their feet. Metres a second. */
const PACE = 2.7;
/** How far off she can make him out, how near an edge Bosun sits down, and how near he takes a hold of her. */
const SEEN = 8.5;
const WARN = 5.2;
const HOLD = 1.5;
/** Seconds from one whistle to the next, and how soon he answers her. */
const EVERY = 6.5;
const ANSWER = 1.3;
/** Seconds after which it ends by itself. */
const LONGEST = 180;

const v = new THREE.Vector3();

export class Fog {
  state: 'idle' | 'running' | 'there' = 'idle';
  private still = new Still();
  /** How often Bosun has had to hold her, and how often she called. */
  held = 0;
  called = 0;
  time = 0;
  where: Place | null = null;
  private words: typeof Words | null = null;
  private veil: Veil | null = null;
  private hud: Hud | null = null;
  private him = new THREE.Vector3();
  private next = 0;
  private stirred = 9;
  private rest = 0;
  private said = 0;
  private near = 9e9;
  private slow = 0;
  private warned = false;
  private leading = false;
  private pull: {
    t: number;
    from: THREE.Vector3;
    to: THREE.Vector3;
    /** Too far to be pulled: he brings her round to here, and nobody sees how. */ round: THREE.Vector3 | null;
  } | null = null;
  private safe = new THREE.Vector3();
  private look = 0;
  private edge = { far: Infinity, way: 0 };
  private thin = 0;
  private lifting = 0;
  private readonly hear: Call;

  constructor(
    private ctx: Ctx,
    private deps: FogDeps,
  ) {
    this.hear = {
      position: deps.state.player.position,
      radius: 5,
      rank: 8,
      label: () => (this.state === 'running' && !this.pull && this.rest <= 0 ? 'Call out to Packie' : null),
      act: () => this.call(),
    };
  }

  /** For somebody who would sooner not look for him: he is found. */
  pass(): void {
    if (this.state === 'running') this.time = LONGEST + 1;
  }

  private heightAt = (x: number, z: number) => this.deps.world.heightAt(x, z);

  /** False when there is no cliff to be had, and nothing has been started. */
  start(words: typeof Words, pen: THREE.Vector3): boolean {
    this.stop();
    this.still.reset();
    const { world, life, state, colliders, post, deps } = { ...this.deps, deps: this.deps };
    const where = (this.where = findPlace(world, life, pen, state.tide, this.clear));
    if (!where) return false;
    this.words = words;
    this.him.set(where.him.x, this.heightAt(where.him.x, where.him.z), where.him.z);
    Object.assign(this, {
      held: 0,
      called: 0,
      time: 0,
      next: 2.5,
      stirred: 9,
      rest: 3,
      said: 0,
      near: 9e9,
      slow: 0,
      warned: false,
      leading: false,
      pull: null,
      lifting: 0,
      thin: 1,
    });
    const { x, z } = where.from;
    v.set(x, this.heightAt(x, z), z);
    where.way.along(x, z, 14, this.safe);
    deps.place(v, Math.atan2(this.safe.x - x, this.safe.z - z));
    this.safe.copy(v);
    const { yaw } = state.player;
    v.set(x + Math.cos(yaw) * 1.3 + Math.sin(yaw) * 0.8, 0, z - Math.sin(yaw) * 1.3 + Math.cos(yaw) * 0.8).setY(this.heightAt(v.x, v.z));
    life.placeDog(v.clone(), yaw);
    life.command({ do: 'follow' });
    this.veil = new Veil(this.ctx.quality);
    post.relight = this.veil.material;
    this.hud = new Hud(deps.parent, words.find.goal);
    deps.offer(this.hear);
    state.player.pace = PACE;
    this.state = 'running';
    this.beat('start');
    return true;
  }

  beat(beat: 'start' | 'whistle' | 'call' | 'edge' | 'found' | 'home', position?: THREE.Vector3): void {
    this.ctx.events.emit('peril:beat', { id: 'fog', beat, ...(position ? { position: position.clone() } : {}) });
  }

  /** It thins and goes, over this long. */
  lift(seconds: number): void {
    this.lifting = 1 / Math.max(0.1, seconds);
  }

  stop(): void {
    if (!this.veil) return;
    this.settle();
    if (this.deps.post.relight === this.veil.material) this.deps.post.relight = null;
    this.veil.dispose();
    this.veil = null;
    this.state = 'idle';
  }

  /** She has her feet and her dog back. The fog stays. */
  private settle(): void {
    const { deps } = this;
    this.hud?.dispose();
    this.hud = null;
    deps.withdraw(this.hear);
    if (this.pull) {
      deps.enable(true);
      if (this.pull.round) deps.post.fade = 0;
    }
    this.pull = null;
    if (this.state === 'running' || this.state === 'there') deps.life.command({ do: 'follow' });
    delete deps.state.player.pace;
  }

  private get left(): number {
    const p = this.deps.state.player.position;
    return Math.hypot(this.him.x - p.x, this.him.z - p.z);
  }

  private call(): void {
    const { words, deps } = this;
    if (!words) return;
    const lines = words.find.calls;
    deps.say([lines[this.called++ % lines.length]]);
    deps.life.say?.(lines[0].text);
    this.beat('call');
    this.rest = 4;
    this.next = Math.min(this.next, ANSWER);
  }

  private whistle(): void {
    const { deps } = this;
    const p = deps.state.player.position;
    this.next = Math.max(3.4, EVERY - this.slow * 0.8);
    this.stirred = 0;
    this.beat('whistle', v.copy(this.him).setY(this.him.y + 1.2));
    // His ears go round to it before she knows she has heard it.
    deps.life.hark?.(v);
    this.hud?.whistle(this.turn(p));
  }
  private turn(p: THREE.Vector3): number {
    this.ctx.camera.getWorldDirection(v);
    return wrapAngle(Math.atan2(v.x, v.z) - Math.atan2(this.him.x - p.x, this.him.z - p.z));
  }

  /** Before the core, so that there is no jumping off anything. */
  update(dt: number): void {
    if (!this.veil) return;
    this.time += dt;
    if (this.lifting) {
      this.thin -= dt * this.lifting;
      if (this.thin <= 0) return this.stop();
    }
    if (this.state !== 'running') return;
    const { deps, words } = this;
    const { player } = deps.state;
    const p = player.position;
    if (this.pull) return this.drag(dt);
    if (!deps.free()) return;
    deps.input.take('jump');
    this.rest -= dt;
    this.still.update(dt, deps.input);

    // The edge, in good time: Bosun goes between her and it, and sits down.
    if ((this.look -= dt) < 0) {
      this.look = 0.1;
      this.edge = nearest(this.heightAt, p.x, p.z, WARN + 3);
      const near = this.edge.far < WARN;
      if (near && !this.warned) {
        const { way, far } = this.edge;
        const out = Math.max(0.9, far - 0.9);
        v.set(p.x + Math.sin(way) * out, 0, p.z + Math.cos(way) * out).setY(this.heightAt(v.x, v.z));
        deps.life.command({ do: 'sit', at: v.clone(), yaw: way + Math.PI });
      } else if (this.warned && this.edge.far > WARN + 1.6) {
        this.leading = false;
        deps.life.command({ do: 'follow' });
      }
      if (near || this.edge.far > WARN + 1.6) this.warned = near;
      if (this.edge.far > 3.4) this.safe.copy(p);
    }
    // Which way she is going counts for more than which way it is.
    const pace = Math.hypot(player.velocity.x, player.velocity.z);
    const on = pace > 0.3 ? lip(this.heightAt, p.x, p.z, Math.atan2(player.velocity.x, player.velocity.z), HOLD + 0.8) : Infinity;
    if (on < HOLD + pace * 0.12 || nearest(this.heightAt, p.x, p.z, HOLD * 0.7).far < HOLD * 0.7) return this.grab();

    const { left } = this;
    // Whoever is getting no nearer is whistled to more often, and in the end shown.
    // Gone the wrong way altogether: he brings her back to where she began.
    if (left > this.where!.long + 30) {
      const { x, z } = this.where!.from;
      deps.enable(false);
      player.velocity.set(0, 0, 0);
      this.pull = { t: 1.2, from: p.clone(), to: p.clone(), round: new THREE.Vector3(x, this.heightAt(x, z), z) };
      return;
    }
    if (left < this.near - 6) [this.near, this.slow] = [left, Math.max(0, this.slow - 1)];
    else this.slow += dt / 14;
    if (!this.warned && !this.leading && (this.slow > 3 || this.held >= 3)) {
      const { him } = this.where!;
      this.leading = true;
      v.set(him.x - Math.sin(him.out) * 4.5, 0, him.z - Math.cos(him.out) * 4.5).setY(this.heightAt(him.x, him.z));
      deps.life.command({ do: 'lead', to: v.clone() });
    }
    if ((this.next -= dt) < 0) this.whistle();
    this.tell(words!, left);
    // Whoever stands where she is for long enough is come upon by the two of them all the same.
    if (left < SEEN || this.time > LONGEST) {
      this.state = 'there';
      this.hud?.show(false);
      this.beat('found', this.him);
    }
  }

  /** What she says to herself on the way, and what to do. */
  private tell(words: typeof Words, left: number): void {
    const { deps, hud } = this;
    const { way } = words.find;
    if (!deps.speaking()) {
      const long = this.where!.long;
      const due = [this.stirred < 5 && this.time > 4, this.edge.far < 9 || left < long * 0.45, left < 24];
      if (this.said < 3 && due[this.said]) deps.say(way[this.said++]);
    }
    if (this.warned) hud?.say('Bosun has sat down. Stop, and turn away from the edge', true);
    else if (deps.speaking()) hud?.say('');
    else if (this.still.wondering) hud?.say('Walk towards the whistle. The mark on the screen shows which side it is on');
    else if (this.leading) hud?.say('Bosun knows the way. Go with him');
    else if (this.time < 26) hud?.say(words.find.how);
    else hud?.say('');
  }

  /** He has her by the coat. */
  private grab(): void {
    const { deps, words } = this;
    const { player } = deps.state;
    const p = player.position;
    this.held++;
    deps.enable(false);
    player.velocity.set(0, 0, 0);
    const { way } = nearest(this.heightAt, p.x, p.z, 4);
    // Back the way she came, or straight in from the edge if that is no better.
    const to = this.safe.clone();
    if (Math.hypot(to.x - p.x, to.z - p.z) > 5 || Math.hypot(to.x - p.x, to.z - p.z) < 1)
      to.set(p.x - Math.sin(way) * 3, 0, p.z - Math.cos(way) * 3);
    // The second time and after, it is on round towards the old man, so that nobody goes at the same bit of cliff for ever.
    if (this.held > 1) {
      for (const on of [6, 9, 4]) {
        if (!this.where!.way.along(p.x, p.z, on, v) || Math.hypot(v.x - p.x, v.z - p.z) > 11) continue;
        const a = Math.atan2(v.x - p.x, v.z - p.z);
        if (nearest(this.heightAt, v.x, v.z, 2.4).far < 2.4 || lip(this.heightAt, p.x, p.z, a, on) < on) continue;
        to.copy(v);
        break;
      }
    }
    to.y = this.heightAt(to.x, to.z);
    this.pull = { t: 0, from: p.clone(), to, round: this.held > 2 ? this.further(p) : null };
    player.yaw = way;
    // Behind her, with the tail of it in his teeth.
    const back = Math.atan2(to.x - p.x, to.z - p.z);
    v.set(p.x + Math.sin(back) * 0.95, 0, p.z + Math.cos(back) * 0.95).setY(this.heightAt(v.x, v.z));
    deps.life.placeDog(v.clone(), back + Math.PI);
    v.copy(to).x += Math.sin(back) * 1.05;
    v.z += Math.cos(back) * 1.05;
    deps.life.command({ do: 'sit', at: v.clone().setY(this.heightAt(v.x, v.z)), yaw: back + Math.PI });
    this.beat('edge', p);
    const lines = words!.find.edge;
    deps.say(lines[Math.min(this.held, lines.length) - 1]);
    this.hud?.say('');
  }
  /** Along the safe way from here, the first place from which she can walk straight at the sound of him. */
  private further(p: THREE.Vector3): THREE.Vector3 | null {
    const { way, him } = this.where!;
    let gone = 0;
    let [x, z] = [p.x, p.z];
    for (const q of way.path(p.x, p.z)) {
      gone += Math.hypot(q.x - x, q.z - z);
      ({ x, z } = q);
      if (gone > 10 && Math.hypot(him.x - x, him.z - z) > 14 && straight(this.heightAt, this.clear, x, z, him, this.deps.state.tide))
        return new THREE.Vector3(x, this.heightAt(x, z), z);
    }
    return null;
  }
  private clear = (x: number, z: number, r: number) => {
    const y = this.heightAt(x, z);
    return !this.deps.colliders.blocks(x, y + 0.6, z, r) && !this.deps.colliders.blocks(x, y + 1.4, z, r);
  };
  private drag(dt: number): void {
    const pull = this.pull!;
    const { deps } = this;
    const { player } = deps.state;
    const t = (pull.t += dt);
    // A jerk, a stop, and then back a step at a time.
    const long = Math.max(1.35, pull.from.distanceTo(pull.to) / 2.6);
    const k = Math.min(1, Math.max(0, t - 0.25) / long);
    const s = k * k * (3 - 2 * k);
    player.position.lerpVectors(pull.from, pull.to, s);
    player.position.y = this.heightAt(player.position.x, player.position.z);
    const speed = k > 0 && k < 1 ? (6 * k * (1 - k) * pull.from.distanceTo(pull.to)) / long : 0;
    const back = Math.atan2(pull.to.x - pull.from.x, pull.to.z - pull.from.z);
    player.velocity.set(Math.sin(back) * speed, 0, Math.cos(back) * speed);
    const { round } = pull;
    if (round) {
      const { post, life } = deps;
      const dark = (a: number) => Math.min(1, Math.max(0, a / 0.5));
      if (t < 1.9) post.fade = dark(t - 1.2);
      else {
        if (pull.to !== round) {
          pull.from = pull.to = round;
          const yaw = Math.atan2(this.him.x - round.x, this.him.z - round.z);
          deps.place(round.clone(), yaw);
          deps.behind();
          v.set(round.x + Math.sin(yaw) * 1.6, 0, round.z + Math.cos(yaw) * 1.6).setY(this.heightAt(v.x, v.z));
          life.placeDog(v.clone(), yaw);
          life.command({ do: 'follow' });
          this.edge.far = Infinity;
        }
        post.fade = 1 - dark(t - 2.1);
      }
      if (t < 2.7) return;
      post.fade = 0;
    } else if (t < long + 0.85) return;
    player.velocity.set(0, 0, 0);
    this.pull = null;
    this.warned = !round;
    this.safe.copy(player.position);
    this.next = Math.min(this.next, 1);
    deps.enable(true);
  }

  /** After the core and its camera have moved. */
  draw(dt: number): void {
    const { veil, ctx, deps } = this;
    if (!veil) return;
    const u = veil.material.uniforms;
    const { sky } = deps.world;
    const { state } = deps;
    // The light is in it from everywhere: some of the sky's own colour, and most of it gone to grey.
    const l = sky.fogColor.r * 0.3 + sky.fogColor.g * 0.6 + sky.fogColor.b * 0.1;
    u.uCol.value
      .copy(sky.fogColor)
      .lerp(v2c.setRGB(l * 0.97, l, l * 1.03), 0.7)
      .multiplyScalar(0.8);
    u.uSun.value.copy(sky.sunDirection);
    u.uSunCol.value.copy(sky.sunColor).multiplyScalar(0.12);
    u.uDrift.value.x -= state.wind.x * dt * 0.05 + dt * 0.35;
    u.uDrift.value.z -= state.wind.z * dt * 0.05 + dt * 0.2;
    u.uDrift.value.y += dt * 0.06;
    u.uThick.value = Math.min(1, this.thin * 1.4);
    u.uSee.value = damp(u.uSee.value, this.lifting ? 9 / Math.max(0.03, this.thin ** 2.2) : 9, 3, dt);
    this.stirred += dt;
    u.uStir.value = this.stirred < 2.4 ? this.stirred / 2.4 : 0;
    u.uCall.value
      .copy(this.him)
      .setY(this.him.y + 0.9)
      .sub(ctx.camera.position)
      .normalize();
    veil.look(ctx.camera, state.player.position);
    if (this.hud) {
      this.hud.show(this.state === 'running' && !state.cinematic);
      if (this.stirred < 2.4) this.hud.aim(this.turn(state.player.position));
    }
  }
}
const v2c = new THREE.Color();
