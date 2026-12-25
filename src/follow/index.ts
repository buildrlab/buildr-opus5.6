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
import type { Borrowed, Ctx, GameState, Life, World } from '../core/types';
import { dancer, type Playing, type Runner } from '../gaa/crowd';
import { Hold } from '../life/player/figure';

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
  private hud: Hud | null = null;
  private lamps: Lamps;
  private lantern: THREE.Group;
  private lent: Borrowed | null = null;
  private playing: Playing | null = null;
  private run: Runner = { x: 0, z: 0, yaw: 0, speed: 0, ash: false, move: 'run', t: 0, carrying: false, solo: -1, eyes: new THREE.Vector3() };
  private hand = new Hold();
  private way: Point[] = [];
  private at: number[] = [];
  private length = 0;
  private s = 0;
  private speed = 0;
  private yaw = 0;
  private position = new THREE.Vector3();
  private mind: 'walk' | 'stop' | 'look' | 'wait' | 'last' = 'walk';
  private t = 0;
  private next = 12;
  private light = 1;
  private still = 0;
  private sure = 0;
  private time = 0;
  private learnt = 0;

  constructor(private ctx: Ctx, private deps: Deps) {
    this.lamps = new Lamps(ctx.uniforms, 1);
    this.lantern = lantern();
    this.object.add(this.lantern, this.lamps.object);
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
    Object.assign(this, { s: ahead, speed: 0, mind: 'walk', t: 0, next: 9, light: 1, still: 0, sure: 0, time: 0, turns: 0, seen: 0, near: false, done: 0 });
    this.yaw = this.point(ahead, this.position);
    this.borrow();
    this.hud = new Hud(parent);
    this.object.visible = true;
    state.player.crouch = 0;
    state.hiding = true;
    this.state = 'running';
  }

  /** Before all that: up on something, at his work, with his light. */
  perch(at: THREE.Vector3, yaw: number): void {
    this.stop();
    this.position.copy(at);
    this.light = 1;
    this.speed = 0;
    this.mind = 'walk';
    this.yaw = yaw;
    this.borrow();
    this.perched = this.object.visible = true;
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
    p.crouch = damp(p.crouch ?? 0, live && deps.input.shield && !p.riding && p.mode === 'walk' && p.grounded ? 1 : 0, 9, dt);
    if (p.crouch < 0.01) p.crouch = 0;
    const dx = p.position.x - position.x;
    const dz = p.position.z - position.z;
    const far = Math.hypot(dx, dz);
    const moving = Math.hypot(p.velocity.x, p.velocity.z);
    const down = p.crouch > 0.5;
    this.near = far < HEARD * 1.5;
    this.t += dt;
    this.next -= dt;
    this.done = clamp(this.s / Math.max(1, this.length));
    let want = 0;
    let face = this.point(this.s, w);
    const back = Math.atan2(dx, dz);
    if (this.mind === 'walk') {
      // As quick as she is, inside reason: he slows for a light step behind him, and hurries from a near one.
      want = far > FAR * 1.3 ? 0 : far > FAR ? 0.6 : clamp(2.1 + (GAP - far) * 0.06, 1.5, 3.4);
      const left = this.length - this.s;
      if (left < 1) this.go('last');
      else if (this.next < 0 && far < SEES && left > 14 && live) this.go('stop');
    } else if (this.mind === 'stop') {
      // The light stops swinging before he turns. That is her warning.
      if (this.t > 1.35) {
        this.turns++;
        this.go('look');
      }
    } else if (this.mind === 'look') {
      face = back + Math.sin(this.t * 1.5) * 0.35;
      // It is dark, she is a good way off, and he is holding a light in front of his own eyes. Only something moving, or standing up near him, is anything.
      const open = this.t > 0.7 && far < SEES && !this.behind(p.position) && (far < HEARD || (!down && (moving > 0.6 || far < 30)));
      this.sure = clamp(this.sure + (open ? dt * (1.15 - far / 70) : -dt * 0.8));
      if (this.sure > 0.75) {
        this.seen++;
        this.still = 0;
        this.ctx.events.emit('peril:beat', { id: 'roof', beat: 'covered' });
        this.go('wait');
      } else if (this.t > 3.6) this.go('walk');
    } else if (this.mind === 'wait') {
      face = back;
      this.still = down || moving < 0.3 ? this.still + dt : 0;
      if (this.still > 2.4 && this.t > 3) this.go('walk');
      else if (this.t > 14) this.go('walk');
    } else if (this.mind === 'last') {
      if (this.t > 2.6 && far < 34) this.state = 'there';
    }
    if (this.mind !== 'look') this.sure = Math.max(0, this.sure - dt * 0.6);
    this.speed = damp(this.speed, live ? want : this.mind === 'walk' ? 1.6 : 0, 4, dt);
    this.s = Math.min(this.length, this.s + this.speed * dt);
    this.point(this.s, position);
    this.yaw = dampAngle(this.yaw, face, this.mind === 'look' ? 3.4 : 5, dt);
    const lit = this.mind === 'wait' ? 0.02 : this.mind === 'last' ? 1 - smoothstep(0.6, 1.3, this.t) : 1;
    this.light = damp(this.light, lit, this.mind === 'wait' ? 9 : 3, dt);
  }

  private go(mind: Follow['mind']): void {
    this.mind = mind;
    this.t = 0;
    if (mind === 'walk') this.next = 11 + this.ctx.rng(`follow/${this.turns}`)() * 7;
    if (mind === 'last') this.ctx.events.emit('peril:beat', { id: 'roof', beat: 'out' });
  }

  /** From how far along the way his light can be seen from `eyes`, at `from` metres or the next place after it. */
  inSight(eyes: THREE.Vector3, from: number): number {
    for (let s = from; s < Math.min(from + 50, this.length); s += 4) {
      this.point(s, this.position);
      if (!this.behind(eyes)) return s;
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
    const danger = mind === 'stop' || mind === 'look' || mind === 'wait';
    hud.look(danger ? (down ? 'hidden' : 'looking') : down ? 'hidden' : 'clear', this.sure / 0.75);
    if (danger && down) this.learnt = Math.max(this.learnt, this.turns);
    const { hide } = hud.keys(deps.input.device);
    hud.say(deps.speaking() ? '' : mind === 'wait' ? 'He has covered his light. Keep still.'
      : mind === 'stop' ? `He is stopping. Hold ${hide}`
        : mind === 'look' ? (down ? 'Stay down till he goes on.' : `Hold ${hide} to get down`)
          : this.near ? 'Not so close. He will hear you.' : '');
  }
}

/** A storm lantern, hung from its handle: the middle of the glass is 0.14 up. */
function lantern(): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x2c3032, roughness: 0.5, metalness: 0.6 });
  const glass = new THREE.MeshBasicMaterial({ color: 0xffc46a });
  const part = (geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    g.add(mesh);
  };
  part(new THREE.CylinderGeometry(0.075, 0.085, 0.07, 14), iron, 0.035);
  part(new THREE.CylinderGeometry(0.05, 0.055, 0.13, 14), glass, 0.14);
  part(new THREE.CylinderGeometry(0.03, 0.07, 0.06, 14), iron, 0.235);
  part(new THREE.TorusGeometry(0.075, 0.006, 6, 20, Math.PI), iron, 0.25);
  g.userData.glass = glass;
  return g;
}
