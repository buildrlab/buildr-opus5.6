/**
 * After a lantern, up the hill at night. The chase the other way round: she is the one behind, and he is the one who looks back.
 *
 *   start(to, goal)   in the dark, with her standing where she sets out from; he is already on the road ahead of her
 *   state             'running', then 'there' when his light has gone out at the end of it
 *   turns, near       how often he has stopped to look, and whether she is treading on his heels: for the words
 *   stop()
 *
 * He never gets away and never catches her. If he sees something he covers the light and stands, and goes on when it has kept still.
 */
import * as THREE from 'three';
import { Lamps } from '../callout/lamps';
import { Hud } from '../chase/hud';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, smoothstep } from '../core/math';
import { Stoop } from '../core/stoop';
import type { Borrowed, Ctx, GameState, Life, World } from '../core/types';
import { dancer, type Playing, type Runner } from '../gaa/crowd';
import { Hold } from '../life/player/figure';
import { Knots } from './knots';
import { ladder, LADDER, lantern } from './things';

interface Deps {
  world: World;
  life: Life;
  state: GameState;
  input: Input;
  colliders: ColliderIndex;
  parent: HTMLElement;
  free(): boolean;
  speaking(): boolean;
}

interface Point { x: number; z: number }

const WARM = new THREE.Color(1, 0.62, 0.26);
/** Metres he likes to have between them. */
const GAP = 24;
const FAR = 46;
/** Closer than this he would hear her, crouching or not. */
const HEARD = 8;
/** Nearer than this he makes her out even if she stands as still as a post. */
const NEAR = 14;
/** Nobody gets this close to him. He is off again, whatever he was doing. */
const REACH = 6.5;
/** Seconds of that before he does. */
const HEEL = 4.5;
/** Further off than this she is part of the hill. */
const SEES = 44;
const v = new THREE.Vector3();
const w = new THREE.Vector3();

export class Follow {
  state: 'idle' | 'running' | 'there' = 'idle';
  turns = 0;
  near = false;
  /** How many times he has seen something. */
  seen = 0;
  /** 0..1 along the way. */
  done = 0;
  readonly object = new THREE.Group();
  readonly knots: Knots;
  private hud: Hud | null = null;
  private lamps: Lamps;
  private lantern: THREE.Group;
  /** On the shoulder that is not the bad one, and against the house before that. */
  readonly ladder = ladder();
  private lent: Borrowed | null = null;
  private playing: Playing | null = null;
  private run: Runner = { x: 0, z: 0, yaw: 0, speed: 0, ash: false, move: 'run', t: 0, carrying: false, solo: -1, eyes: new THREE.Vector3() };
  private hand = new Hold();
  private rail = new Hold();
  private way: Point[] = [];
  private at: number[] = [];
  private length = 0;
  private s = 0;
  /** How far along he was the last time his boots were heard. */
  private trod = 0;
  private speed = 0;
  private yaw = 0;
  private position = new THREE.Vector3();
  private mind: 'walk' | 'stop' | 'look' | 'wait' | 'slip' | 'last' = 'walk';
  private t = 0;
  private next = 12;
  private light = 1;
  private still = 0;
  private sure = 0;
  private time = 0;
  private learnt = 0;
  /** Seconds she has been treading on his heels. */
  private heel = 0;
  private readonly stoop = new Stoop();

  constructor(private ctx: Ctx, private deps: Deps) {
    this.lamps = new Lamps(ctx.uniforms, 1);
    this.lantern = lantern();
    this.knots = new Knots(deps.world);
    this.object.add(this.lantern, this.ladder, this.lamps.object);
    this.ladder.rotation.order = 'YXZ';
    this.object.visible = false;
  }

  /** Metres from the start of the way to there. The way is grown the first time it is asked for. */
  plan(from: THREE.Vector3, to: THREE.Vector3): number {
    const { life, world } = this.deps;
    const way = life.way?.(to) ?? null;
    while (way && !way.finished) way.grow(20000);
    let { x, z } = from;
    // Among houses there may be no telling: then from the nearest place where there is.
    for (let r = 0; way && r < 60 && way.from(x, z) === Infinity; r += 3)
      for (let a = 0; a < 12; a++) {
        x = from.x + Math.sin(a * 0.5236) * r;
        z = from.z + Math.cos(a * 0.5236) * r;
        if (way.from(x, z) < Infinity && world.heightAt(x, z) > this.deps.state.tide + 0.4) break;
      }
    const raw = way?.path(x, z) ?? [];
    const round = raw.map((b, i) => {
      const a = raw[Math.max(0, i - 1)];
      const c = raw[Math.min(raw.length - 1, i + 1)];
      return { x: (a.x + b.x * 2 + c.x) / 4, z: (a.z + b.z * 2 + c.z) / 4 };
    });
    const all = [{ x: from.x, z: from.z }, ...round, { x: to.x, z: to.z }];
    this.way = way?.clear(all) ?? all;
    this.at = [0];
    for (let i = 1; i < this.way.length; i++) this.at[i] = this.at[i - 1] + Math.hypot(this.way[i].x - this.way[i - 1].x, this.way[i].z - this.way[i - 1].z);
    this.length = this.at[this.at.length - 1];
    return this.length;
  }

  /** A place on the way, and which way it goes there. */
  point(s: number, out: THREE.Vector3): number {
    const { way, at } = this;
    const d = clamp(s, 0, this.length);
    let i = 1;
    while (i < way.length - 1 && at[i] < d) i++;
    const [a, b] = [way[i - 1], way[i]];
    const k = clamp((d - at[i - 1]) / Math.max(0.01, at[i] - at[i - 1]));
    out.set(a.x + (b.x - a.x) * k, 0, a.z + (b.z - a.z) * k);
    out.y = this.deps.world.heightAt(out.x, out.z);
    return Math.atan2(b.x - a.x, b.z - a.z);
  }

  /** He is `ahead` metres along the way that was planned. */
  start(ahead: number): void {
    const { state, parent } = this.deps;
    this.stop();
    Object.assign(this, { s: ahead, trod: ahead, speed: 0, mind: 'walk', t: 0, next: 9, light: 1, still: 0, sure: 0, time: 0, turns: 0, seen: 0, near: false, done: 0, heel: 0 });
    this.yaw = this.point(ahead, this.position);
    this.borrow();
    this.hud = new Hud(parent);
    this.object.visible = this.lantern.visible = this.ladder.visible = true;
    state.player.crouch = 0;
    state.hiding = true;
    this.state = 'running';
  }

  /** Before all that: up on something, at his work, with his light. The ladder leans from `foot` up to `eave`. */
  perch(at: THREE.Vector3, yaw: number, foot: THREE.Vector3, eave: THREE.Vector3): void {
    this.stop();
    this.position.copy(at);
    this.light = 1;
    this.speed = 0;
    this.mind = 'walk';
    this.yaw = yaw;
    this.borrow();
    this.perched = this.object.visible = true;
    v.subVectors(eave, foot);
    const out = Math.hypot(v.x, v.z);
    this.ladder.position.copy(foot).addScaledVector(v.normalize(), LADDER / 2);
    this.ladder.rotation.set(-Math.atan2(v.y * LADDER, out), Math.atan2(eave.x - foot.x, eave.z - foot.z), Math.PI / 2);
  }
  private borrow(): void {
    this.lent = this.deps.life.people?.borrow?.('manus') ?? null;
    this.playing = this.lent ? dancer(this.lent.rig, this.lent.tall, 47) : null;
  }
  private giveBack(): void {
    this.lent?.back();
    this.lent = this.playing = null;
  }
  private perched = false;

  /** The light he has with him, and where it is: for the ground round about it. */
  get lit(): number {
    return this.state === 'idle' && !this.perched ? 0 : Math.max(0.001, this.light);
  }
  get glow(): THREE.Vector3 {
    return this.lamps.list[0].at;
  }

  /** How far back somebody with sense would stay: a good way, and not another step while he is stopping to look. */
  get back(): number {
    return this.mind === 'walk' ? 20 : Infinity;
  }

  /** Metres along the way he is, and whether he is only walking. */
  get along(): number {
    return this.s;
  }
  get calm(): boolean {
    return this.mind === 'walk' && this.next > 1.5;
  }

  stop(): void {
    if (this.perched) {
      this.perched = this.object.visible = false;
      this.lamps.clear();
      this.giveBack();
    }
    if (this.state === 'idle') return;
    this.state = 'idle';
    this.hud?.dispose();
    this.hud = null;
    this.giveBack();
    this.lamps.clear();
    this.object.visible = false;
    this.deps.state.hiding = false;
    delete this.deps.state.player.crouch;
  }

  /** Where his light is, for the arrow in the corner. */
  get target(): THREE.Vector3 {
    return this.position;
  }

  update(dt: number): void {
    if (this.state === 'idle') return;
    const { deps, position } = this;
    const p = deps.state.player;
    const live = deps.free();
    this.time += dt;
    const low = this.stoop.update(dt, deps.input.shield, live && !p.riding);
    this.hud?.low(low);
    p.crouch = damp(p.crouch ?? 0, low && p.mode === 'walk' && p.grounded ? 1 : 0, 9, dt);
    if (p.crouch < 0.01) p.crouch = 0;
    const dx = p.position.x - position.x;
    const dz = p.position.z - position.z;
    const far = Math.hypot(dx, dz);
    const moving = Math.hypot(p.velocity.x, p.velocity.z);
    const down = p.crouch > 0.5;
    this.near = far < HEARD * 1.5;
    // Boots that close behind him he hears in the end.
    this.heel = live && this.near && this.mind === 'walk' && !down ? this.heel + dt : Math.max(0, this.heel - dt * 2);
    this.t += dt;
    this.next -= dt;
    this.done = clamp(this.s / Math.max(1, this.length));
    let want = 0;
    let face = this.point(this.s, w);
    const back = Math.atan2(dx, dz);
    if (this.mind === 'walk') {
      // As quick as she is, inside reason: he slows for a light step behind him, and hurries from a near one.
      want = far > FAR * 1.3 ? 0 : far > FAR ? 0.6 : far < NEAR ? 3.4 + (NEAR - far) * 0.55 : clamp(2.1 + (GAP - far) * 0.06, 1.5, 3.4);
      const left = this.length - this.s;
      if (left < 1) this.go('last');
      else if (this.heel > HEEL && left > 14) {
        this.heel = 0;
        this.seen++;
        this.ctx.events.emit('peril:beat', { id: 'roof', beat: 'covered', position });
        this.go('slip');
      } else if (this.next < 0 && far < SEES && far > NEAR && left > 14 && live) this.go('stop');
    } else if (this.mind === 'stop') {
      // The light stops swinging before he turns. That is her warning.
      if (this.t > 1.35) {
        this.turns++;
        this.go('look');
      }
    } else if (this.mind === 'look') {
      face = back + Math.sin(this.t * 1.5) * 0.35;
      // It is dark, she is a good way off, and he is holding a light in front of his own eyes. Only something moving, or standing up near him, is anything.
      const open = this.t > 0.7 && far < SEES && !this.behind(p.position) && (far < HEARD || (!down && (moving > 0.6 || far < NEAR)));
      this.sure = clamp(this.sure + (open ? dt * (1.15 - far / 70) : -dt * 0.8));
      if (this.sure > 0.75) {
        this.seen++;
        this.still = 0;
        this.ctx.events.emit('peril:beat', { id: 'roof', beat: 'covered', position });
        this.go('wait');
      } else if (this.t > 3.6) this.go('walk');
    } else if (this.mind === 'wait') {
      face = back;
      this.still = down || moving < 0.3 ? this.still + dt : 0;
      if (this.still > 2.4 && this.t > 3) this.go('walk');
      else if (this.t > 14) this.go('walk');
    } else if (this.mind === 'slip') {
      // He has heard boots. Out goes the light, and he is off ahead in the dark before anybody can come up with him.
      want = far < 30 ? 6.4 : 2;
      if (this.t > 3.4) this.go('walk');
    } else if (this.mind === 'last') {
      // Once it is dark he has gone in and across the field, and there is only the wall.
      if (this.t > 1.5 && this.lent) {
        this.giveBack();
        this.lantern.visible = this.ladder.visible = false;
      }
      if (this.t > 2.6 && far < 34) this.state = 'there';
    }
    if (far < REACH && live && this.mind !== 'walk' && this.mind !== 'slip' && this.mind !== 'last') this.go('walk');
    if (this.mind !== 'look') this.sure = Math.max(0, this.sure - dt * 0.6);
    this.speed = damp(this.speed, live ? want : this.mind === 'walk' ? 1.6 : 0, 4, dt);
    this.s = Math.min(this.length, this.s + this.speed * dt);
    this.point(this.s, position);
    // Two steps of his, to be heard. When they stop, he is about to turn round.
    if (this.mind === 'walk' && this.s - this.trod > 1.5) {
      this.trod = this.s;
      this.ctx.events.emit('peril:beat', { id: 'roof', beat: 'turn', position });
    }
    this.yaw = dampAngle(this.yaw, face, this.mind === 'look' ? 3.4 : 5, dt);
    const lit = this.mind === 'wait' || this.mind === 'slip' ? 0.02 : this.mind === 'last' ? 1 - smoothstep(0.6, 1.3, this.t) : 1;
    this.light = damp(this.light, lit, this.mind === 'wait' || this.mind === 'slip' ? 9 : 3, dt);
  }

  private go(mind: Follow['mind']): void {
    this.mind = mind;
    this.t = 0;
    if (mind === 'walk') this.next = 11 + this.ctx.rng(`follow/${this.turns}`)() * 7;
    if (mind === 'last') this.ctx.events.emit('peril:beat', { id: 'roof', beat: 'out', position: this.position });
  }

  /** From how far along the way his light can be seen from `eyes`, at `from` metres or the next place after it. */
  inSight(eyes: THREE.Vector3, from: number): number {
    for (let s = from; s < Math.min(from + 50, this.length); s += 4) {
      this.point(s, this.position);
      // And not gone again behind something with the next step he takes.
      let clear = !this.behind(eyes);
      for (let on = 3; clear && on <= 12; on += 3) {
        this.point(s + on, this.position);
        clear = !this.behind(eyes);
      }
      if (clear) return s;
    }
    return from;
  }

  /** Something that stands higher than she does is between them. */
  private behind(her: THREE.Vector3): boolean {
    const { colliders, world } = this.deps;
    const { position: him } = this;
    const eye = him.y + 1.6;
    const head = her.y + (this.deps.state.player.crouch ? 0.8 : 1.55);
    for (let k = 0.08; k < 0.96; k += 0.05) {
      const x = him.x + (her.x - him.x) * k;
      const z = him.z + (her.z - him.z) * k;
      const y = eye + (head - eye) * k;
      if (world.heightAt(x, z) > y || colliders.blocks(x, y, z, 0.05)) return true;
    }
    return false;
  }

  /** After the core and the camera. */
  draw(dt: number): void {
    if (this.state === 'idle' && !this.perched) return;
    const { ctx, deps, position, lamps, run, playing, lent, hand } = this;
    const { state } = deps;
    if (this.perched) this.time += dt;
    // Up there he holds it over what he is doing, and has a look at it now and then.
    const raised = this.perched ? 0.45 + 0.3 * Math.sin(this.time * 0.9) : this.mind === 'look' ? smoothstep(0.2, 0.9, this.t) : 0;
    if (playing && lent) {
      Object.assign(run, { x: position.x, z: position.z, yaw: this.yaw, speed: this.speed });
      const ahead = this.mind === 'look' ? 7 : 5;
      run.eyes.set(position.x + Math.sin(this.yaw) * ahead, 1.3, position.z + Math.cos(this.yaw) * ahead);
      playing.play(dt, this.time, run);
      // Low at his side as he goes, held up in front of him as he looks.
      const swing = Math.sin(this.time * 5.2) * 0.07 * Math.min(1, this.speed / 2);
      hand.at.set(-0.3 + raised * 0.06, 0.72 + raised * 0.7, 0.1 + swing + raised * 0.36);
      hand.fingers.set(0, raised * 0.4 - 1 + raised, 0.25 + raised * 0.7);
      hand.palm.set(1, 0, 0);
      hand.pole.set(-0.5, -1, -0.6);
      hand.spread(0.05);
      playing.hand(-1, hand);
      if (!this.perched) {
        const { rail } = this;
        rail.at.set(0.3, 1.04, 0.36);
        rail.fingers.set(-0.1, 0.25, 1);
        rail.palm.set(-1, 0, 0);
        rail.pole.set(0.7, -1, -0.4);
        rail.spread(0.05);
        playing.hand(1, rail);
        const dip = Math.sin(this.time * 5.2 + 0.6) * 0.012 * Math.min(1, this.speed / 2);
        this.ladder.position.set(position.x + Math.cos(this.yaw) * 0.25, position.y + 1.4 + dip, position.z - Math.sin(this.yaw) * 0.25);
        this.ladder.rotation.set(-0.07 + dip, this.yaw + 0.03, 0.05);
      }
      const { position: at, rotation } = playing.root;
      at.y += position.y;
      lent.stand(at, rotation.y, dt);
      const e = lent.rig.get('handR');
      e.updateWorldMatrix(true, false);
      v.set(0, 0, 0).applyMatrix4(e.matrixWorld);
    } else v.set(position.x + Math.cos(this.yaw) * -0.3, position.y + 0.75 + raised * 0.6, position.z + Math.sin(this.yaw) * 0.3);
    v.y -= 0.33;
    this.lantern.position.copy(v);
    this.lantern.rotation.set(Math.sin(this.time * 5.2) * 0.12 * Math.min(1, this.speed / 2), this.yaw, 0);
    (this.lantern.userData.glass as THREE.MeshBasicMaterial).color.copy(WARM).multiplyScalar(0.08 + 1.3 * this.light);
    const [lamp] = lamps.list;
    lamp.at.copy(v).y += 0.14;
    lamp.color.copy(WARM);
    const far = lamp.at.distanceTo(ctx.camera.position);
    lamp.size = 1.1 + 2.6 * smoothstep(8, 45, far);
    lamp.strength = this.light * (0.9 + 0.06 * Math.sin(this.time * 11) + 0.04 * Math.sin(this.time * 23));
    lamps.update(dt, ctx.renderer.domElement.height, state.wind);
    if (!this.perched) this.signs();
  }

  private signs(): void {
    const { hud, deps, mind } = this;
    if (!hud) return;
    const live = this.state === 'running' && deps.free();
    hud.show(live);
    if (!live) return;
    const down = (deps.state.player.crouch ?? 0) > 0.5;
    const danger = mind === 'slip' || mind === 'stop' || mind === 'look' || mind === 'wait';
    hud.look(danger ? (down ? 'hidden' : 'looking') : down ? 'hidden' : this.near ? 'heard' : 'clear', danger ? this.sure / 0.75 : clamp(this.heel / HEEL));
    if (danger && down) this.learnt = Math.max(this.learnt, this.turns);
    const { hide } = hud.keys(deps.input.device);
    hud.say(deps.speaking() ? '' : mind === 'slip' ? 'He heard you, and he has covered his light. Hang back.' : mind === 'wait' ? 'He has covered his light. Keep still.'
      : mind === 'stop' ? down ? 'He is stopping. Stay down.' : `He is stopping. ${hide} Get down`
        : mind === 'look' ? (down ? `Stay down till he goes on. Then ${hide} to get up.` : `${hide} Get down`)
          : this.near ? 'Not so close. He will hear you.' : '');
  }
}
