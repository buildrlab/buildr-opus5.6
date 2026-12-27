import { waterAt } from './water';
import * as THREE from 'three';
import type { Play } from '../gaa/play';
import type { ColliderIndex } from './colliders';
import { Round } from './round';
import type { EventBus } from './events';
import type { Input } from './input';
import { angleTo, clamp, damp, dampAngle, smoothstep } from './math';
import type { Afloat, GameState, Ride, Surface, World } from './types';

const RADIUS = 0.36;
const NONE: readonly { x: number; z: number; r: number }[] = [];
const HEIGHT = 1.7;
const STEP = 0.55;
/** The highest wall she can put a hand on and swing over. */
const WAIST = 1.35;
const GRAVITY = 21;
const JUMP = 7.6;
const JOG = 4.6;
const RUN = 7.2;
const CANTER = 8.5;
const GALLOP = 13.5;
const PONY_JUMP = 7;
const PONY_GRAVITY = 15.5;
/** Steeper than this and they slide. Up to it they scramble, slower and slower, so no hillside is a trap. */
const MAX_SLOPE = Math.cos((61 * Math.PI) / 180);

/** How near the edge of the pier she goes, in metres. */
const LIP = 0.3;

/** Moves the player: walking, jumping, swimming and gliding. Drawing them is the life module's job. */
export class Player {
  /** Set once the sailcloth wing has been given. */
  hasWing = false;
  /** False during scenes; the player then stands still. */
  enabled = false;
  /** Seconds in water too deep to stand in. */
  deepTime = 0;
  /** Last place with dry, level footing. */
  readonly lastSafe = new THREE.Vector3();
  /** 0..1 how strongly rising air is lifting the glide. */
  lift = 0;

  /** Height a rising wind is carrying the wing to. */
  private loftTo = -Infinity;
  /** The pony being ridden. */
  ride: Ride | null = null;
  /** How fast the ground and the pony's wind let it go, as a share of its usual speed. The race sets this. */
  pace = 1;
  /** The currach, while she is in it. */
  boat: { row(dt: number, mx: number, my: number, hard: boolean, cameraYaw: number): void; afloat: Afloat } | null = null;
  private stride = 0;
  /** Over a wall: from one side to the other with a hand on top. */
  private over: { t: number; time: number; from: THREE.Vector3; to: THREE.Vector3; top: number; play: Play; picks?: boolean; by?: THREE.Vector3 } | null = null;
  private pushing = 0;
  /** Seconds until the pony answers, while the keeper climbs on. */
  private settling = 0;
  private airTime = 0;
  private sinceGrounded = 0;
  private jumpBuffer = 0;
  private normal = new THREE.Vector3(0, 1, 0);
  private pitch = 0;
  private safeTimer = 0;
  /** Rounds on the ground that somebody else keeps her out of, once she has moved. */
  also: () => readonly { x: number; z: number; r: number }[] = () => NONE;
  private wasX = 0;
  private wasZ = 0;
  private feeler = new THREE.Vector3();
  private round = new Round((x, z, fromX, fromZ) => {
    const here = this.groundAt(fromX, fromZ, Math.min(this.world.heightAt(fromX, fromZ) + 1, this.state.player.position.y));
    const there = this.groundAt(x, z, here);
    for (const c of this.also()) if ((c.x - x) ** 2 + (c.z - z) ** 2 < (c.r + RADIUS) ** 2) return true;
    if (there - here > 0.8 || here - there > 0.9 || this.state.tide - there > 0.9) return true;
    return this.colliders.resolve(this.feeler.set(x, there, z), RADIUS - 0.03, HEIGHT, STEP);
  });

  constructor(
    private world: World,
    private colliders: ColliderIndex,
    private state: GameState,
    private events: EventBus,
  ) {}

  place(position: THREE.Vector3, yaw: number): void {
    this.dismount();
    this.boat = this.state.player.boat = null;
    const p = this.state.player;
    p.position.copy(position);
    p.position.y = this.groundAt(position.x, position.z, position.y + 2);
    p.velocity.set(0, 0, 0);
    p.yaw = yaw;
    p.roll = 0;
    p.mode = 'walk';
    p.grounded = true;
    this.deepTime = 0;
    this.lastSafe.copy(p.position);
  }

  /** Whether the climb ahead, over a few of these steps, is more than hands and feet can manage. */
  private tooSteep(oldX: number, oldZ: number): boolean {
    const pos = this.state.player.position;
    const dx = pos.x - oldX;
    const dz = pos.z - oldZ;
    const run = Math.hypot(dx, dz);
    if (run < 1e-4 || this.isBank(oldX, oldZ, dx / run, dz / run)) return false;
    return (this.world.heightAt(pos.x + dx * 3, pos.z + dz * 3) - pos.y) / (run * 4) > 2;
  }

  /** A short steep bank with easy ground on top. Anyone would scramble up it, so it is no wall. */
  private isBank(x: number, z: number, dirX: number, dirZ: number): boolean {
    const y = this.state.player.position.y;
    const h = (d: number) => this.world.heightAt(x + dirX * d, z + dirZ * d);
    return [1.2, 2, 2.8, 3.6].some((d) => {
      const top = h(d);
      // Going along a cliff is not going up a bank: there has to be something to climb.
      return top - y > 0.5 && top - y < 3 && h(d + 1.2) - top < 0.9;
    });
  }

  /** Whether the ground drops too steeply to keep her feet, going the way (dx, dz) points. */
  private fallsAway(x: number, z: number, y: number, dx: number, dz: number): boolean {
    return this.groundAt(x + dx * 2.2, z + dz * 2.2, y) < y - 3.1 || this.groundAt(x + dx * 5, z + dz * 5, y) < y - 7.5;
  }

  /** Nobody walks off Slieve League. She goes along the edge or stops at it; a jump is another matter. */
  private brink(oldX: number, oldZ: number): void {
    const { position: pos, velocity: vel } = this.state.player;
    const mx = pos.x - oldX;
    const mz = pos.z - oldZ;
    const gone = Math.hypot(mx, mz);
    if (gone < 1e-4 || !this.fallsAway(oldX, oldZ, pos.y, mx / gone, mz / gone)) return;
    // Which way is down, from the lip.
    const h = (x: number, z: number) => this.world.heightAt(x, z);
    const lx = oldX + (mx / gone) * 1.6;
    const lz = oldZ + (mz / gone) * 1.6;
    let nx = h(lx - 1, lz) - h(lx + 1, lz);
    let nz = h(lx, lz - 1) - h(lx, lz + 1);
    const flat = Math.hypot(nx, nz) || 1;
    nx /= flat;
    nz /= flat;
    const out = Math.max(0, mx * nx + mz * nz);
    const sx = mx - out * nx;
    const sz = mz - out * nz;
    const slid = Math.hypot(sx, sz);
    const stop = slid < gone * 0.3 || this.fallsAway(oldX, oldZ, pos.y, sx / slid, sz / slid);
    pos.x = stop ? oldX : oldX + sx;
    pos.z = stop ? oldZ : oldZ + sz;
    if (stop) {
      vel.x *= 0.5;
      vel.z *= 0.5;
    } else {
      const v = Math.max(0, vel.x * nx + vel.z * nz);
      vel.x -= v * nx;
      vel.z -= v * nz;
    }
  }

  /** The path over the cliffs while she is to follow it, or null. She may go wide of it, but not off on to the rock faces. */
  rail: readonly { x: number; z: number }[] | null = null;
  private railed: Player['rail'] = null;
  /** The widest she may be from it now. Somebody who starts well away has to come to it before it narrows. */
  private berth = 0;
  private readonly inward = { x: 0, z: 0 };
  private hold(oldX: number, oldZ: number, going: boolean, dt: number): void {
    const { rail } = this;
    this.inward.x = this.inward.z = 0;
    if (rail !== this.railed) {
      this.railed = rail;
      this.berth = Infinity;
    }
    if (!rail) return;
    const { position: pos, velocity: vel } = this.state.player;
    let least = Infinity;
    let nx = 0;
    let nz = 0;
    for (let i = 1; i < rail.length; i++) {
      const [a, b] = [rail[i - 1], rail[i]];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const t = clamp(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1));
      const [ox, oz] = [pos.x - a.x - dx * t, pos.z - a.z - dz * t];
      const far = Math.hypot(ox, oz);
      if (far < least) [least, nx, nz] = [far, ox / (far || 1), oz / (far || 1)];
    }
    this.berth = Math.min(this.berth, Math.max(13, least + 9));
    const out = (pos.x - oldX) * nx + (pos.z - oldZ) * nz;
    // It gets harder over the last few metres, and then she only goes along.
    const wide = clamp((least - this.berth + 6) / 6);
    if (!wide) return;
    // Up against a rock or a drop out there, she works her way in past it for as long as she is trying to get on.
    if (going && !this.fallsAway(pos.x, pos.z, pos.y, -nx, -nz)) {
      this.inward.x = -nx * wide * 3 * dt;
      this.inward.z = -nz * wide * 3 * dt;
    }
    if (out <= 0) return;
    const back = out * wide;
    pos.x -= nx * back;
    pos.z -= nz * back;
    const v = Math.max(0, vel.x * nx + vel.z * nz) * (back / out);
    vel.x -= v * nx;
    vel.z -= v * nz;
  }

  /** Where the pier is, once there is one: in from the landward end along `yaw`. */
  pier: () => { position: { x: number; y: number; z: number }; yaw: number } | undefined = () => undefined;
  private paving: { x: number; z: number; s: number; c: number; y: number; wide: number; long: number } | null = null;
  /** Nor does anybody walk off the pier into deep water. Jumping in is another matter, and so is stepping down to the sand. */
  private quayside(oldX: number, oldZ: number): void {
    const { position: pos, velocity: vel } = this.state.player;
    if (!this.paving) {
      const pier = this.pier();
      if (!pier) return;
      const { x, y, z } = pier.position;
      const [s, c] = [Math.sin(pier.yaw), Math.cos(pier.yaw)];
      const paved = (u: number, v: number) => this.groundAt(x + s * u + c * v, z + c * u - s * v, y) > y - 0.5;
      let wide = 1;
      while (wide < 6 && paved(20, wide + 0.1) && paved(20, -wide - 0.1)) wide += 0.1;
      let long = 20;
      while (long < 40 && paved(long + 0.1, 0)) long += 0.1;
      this.paving = { x, z, s, c, y, wide, long };
    }
    const { x, z, s, c, y, wide, long } = this.paving;
    if (pos.y < y - 0.3 || pos.y > y + 0.8) return;
    const oldU = (oldX - x) * s + (oldZ - z) * c;
    const oldV = (oldX - x) * c - (oldZ - z) * s;
    if (oldU < 0 || oldU > long || Math.abs(oldV) > wide) return;
    const u = (pos.x - x) * s + (pos.z - z) * c;
    const v = (pos.x - x) * c - (pos.z - z) * s;
    const atSide = Math.abs(v) > wide - LIP;
    const atEnd = u > long - LIP;
    if (!atSide && !atEnd) return;
    const inU = atEnd ? Math.min(u, Math.max(oldU, long - LIP)) : u;
    const inV = atSide ? Math.sign(v) * Math.min(Math.abs(v), Math.max(Math.abs(oldV), wide - LIP)) : v;
    const beyondU = atEnd ? long + 1 : u;
    const beyondV = atSide ? Math.sign(v) * (wide + 1) : v;
    if (this.world.heightAt(x + s * beyondU + c * beyondV, z + c * beyondU - s * beyondV) > this.state.tide - 0.35) return;
    pos.x = x + s * inU + c * inV;
    pos.z = z + c * inU - s * inV;
    const along = vel.x * s + vel.z * c;
    const across = vel.x * c - vel.z * s;
    const keepU = atEnd && along > 0 ? 0 : along;
    const keepV = atSide && across * v > 0 ? 0 : across;
    vel.x = s * keepU + c * keepV;
    vel.z = c * keepU - s * keepV;
  }

  groundAt(x: number, z: number, y: number): number {
    return Math.max(this.world.heightAt(x, z), this.colliders.topAt(x, z, y + STEP));
  }

  /** Throw the player into the air with the wing open. */
  leap(yaw: number, speed = 13): void {
    const p = this.state.player;
    p.yaw = yaw;
    p.velocity.set(Math.sin(yaw) * speed, 2.5, Math.cos(yaw) * speed);
    p.grounded = false;
    p.mode = 'glide';
    this.pitch = 0;
    this.events.emit('player:glide', { on: true });
  }

  /** Be carried straight up to a height by a rising wind, on foot or already on the wing. */
  loft(top: number, yaw = this.state.player.yaw): void {
    if (this.state.player.mode !== 'glide') this.leap(yaw, 7);
    if (!this.lofting) this.events.emit('player:loft', { position: this.state.player.position });
    this.loftTo = top;
  }

  get lofting(): boolean {
    return this.loftTo > this.state.player.position.y;
  }

  mount(ride: Ride): void {
    const p = this.state.player;
    this.ride = ride;
    this.settling = 0.9;
    this.loftTo = -Infinity;
    p.riding = true;
    p.mode = 'walk';
    p.velocity.set(0, 0, 0);
    this.events.emit('pony:mount', { position: ride.position });
  }

  dismount(): void {
    if (!this.ride) return;
    // Off its back in mid-air: the pony stays on the ground it left.
    if (!this.ride.grounded) {
      this.ride.position.copy(this.firm);
      this.ride.grounded = true;
    }
    this.ride.speed = this.ride.velocityY = 0;
    const p = this.state.player;
    const beside = this.ride.dismount();
    p.riding = false;
    p.position.copy(beside);
    p.position.y = this.groundAt(beside.x, beside.z, beside.y + 1);
    p.velocity.set(0, 0, 0);
    p.grounded = true;
    this.events.emit('pony:dismount', { position: this.ride.position });
    this.ride = null;
  }

  stopGlide(): void {
    if (this.state.player.mode !== 'glide') return;
    this.loftTo = -Infinity;
    this.state.player.mode = 'walk';
    this.state.player.roll = 0;
    if (this.over && this.state.player.play === this.over.play) this.state.player.play = null;
    this.over = null;
    this.lift = 0;
    this.events.emit('player:glide', { on: false });
  }

  update(dt: number, input: Input, cameraYaw: number): void {
    const p = this.state.player;
    const active = this.enabled;
    const mx = active ? input.move.x : 0;
    const my = active ? input.move.y : 0;
    // Buffering lets a jump pressed just before landing still count.
    this.jumpBuffer = active && input.take('jump') ? 0.14 : this.jumpBuffer - dt;
    p.shield = damp(p.shield, active && input.shield && p.flame > 0 && p.mode === 'walk' ? 1 : 0, 9, dt);

    if (this.boat) {
      this.sit(dt, mx, my, active && input.run, cameraYaw);
      return;
    }
    if (this.ride) this.steer(dt, mx, my, active && input.run, cameraYaw);
    else if (p.mode === 'glide') this.glide(dt, mx, my);
    else this.walk(dt, mx, my, active && input.run, active && input.jumpHeld, cameraYaw);
    this.keepNearIsland(dt);
  }

  /** Afloat: the boat goes where she rows it, and she goes with the boat. */
  private sit(dt: number, mx: number, my: number, hard: boolean, cameraYaw: number): void {
    const p = this.state.player;
    const { afloat } = this.boat!;
    this.boat!.row(dt, mx, my, hard, cameraYaw);
    p.position.copy(afloat.position);
    p.yaw = afloat.yaw;
    p.roll = 0;
    p.mode = 'walk';
    p.grounded = true;
    p.velocity.set(Math.sin(afloat.yaw) * afloat.speed, 0, Math.cos(afloat.yaw) * afloat.speed);
    this.deepTime = this.jumpBuffer = 0;
  }

  /**
   * A wall no higher than her waist, with room to land behind it, is something to go over rather than stop at.
   * Returns true once she is on her way.
   */
  private vault(dt: number, dx: number, dz: number, amount: number, run: boolean): boolean {
    const p = this.state.player;
    const { position: pos } = p;
    const { colliders } = this;
    if (!p.grounded || amount < 0.7 || p.play || p.shield > 0.4 || (p.crouch ?? 0) > 0.5 || p.gesture !== 'none') {
      this.pushing = 0;
      return false;
    }
    const top = colliders.roofAt(pos.x + dx * 0.75, pos.z + dz * 0.75);
    const rise = top - pos.y;
    if (rise <= STEP || rise > WAIST) {
      this.pushing = 0;
      return false;
    }
    // At a run she takes it in her stride. Walking, she has to mean it.
    if ((this.pushing += dt) < (run ? 0.03 : 0.45)) return false;
    this.pushing = 0;
    for (let d = 1; d <= 2.7; d += 0.2) {
      const x = pos.x + dx * d;
      const z = pos.z + dz * d;
      const roof = colliders.roofAt(x, z);
      if (roof > top + 0.4) return false;
      if (roof > pos.y - 1) continue;
      const lx = x + dx * (RADIUS + 0.2);
      const lz = z + dz * (RADIUS + 0.2);
      const y = this.world.heightAt(lx, lz);
      this.landing.set(lx, y, lz);
      if (Math.abs(y - pos.y) > 1.5 || y < this.state.tide - 0.6 || colliders.resolve(this.landing, RADIUS, HEIGHT, 0)) return false;
      this.over = {
        t: 0, time: 0.4 + d * 0.09, from: pos.clone(), to: this.landing.clone(), top,
        play: { sport: 'football', move: 'vault', t: 0, load: 0, power: 0, ball: new THREE.Vector3(pos.x + dx * 0.8, top, pos.z + dz * 0.8), hold: new THREE.Vector3() },
      };
      p.play = this.over.play;
      p.yaw = Math.atan2(dx, dz);
      this.events.emit('player:jump', { position: pos });
      return true;
    }
    return false;
  }
  private landing = new THREE.Vector3();
  private ashore = 0;

  /** Climbs to the nearest place she can stand and walk on from, ahead of her if there is one: out of a corner, or out of the water. */
  private scramble(way: number, reach: number, rise: number): boolean {
    const p = this.state.player;
    const { position: pos } = p;
    for (let d = 0.8; d <= reach; d += 0.4) {
      for (let i = 0; i < 12; i++) {
        const a = way + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 6);
        const x = pos.x + Math.sin(a) * d;
        const z = pos.z + Math.cos(a) * d;
        const y = this.groundAt(x, z, pos.y + rise - STEP);
        if (Math.abs(y - pos.y) > rise || y < this.state.tide - 0.4) continue;
        if (this.colliders.resolve(this.landing.set(x, y, z), RADIUS, HEIGHT, STEP)) continue;
        // Somewhere to go from there, in most directions.
        let open = 0;
        for (let k = 0; k < 8; k++) {
          const b = (k * Math.PI) / 4;
          const there = this.groundAt(x + Math.sin(b) * 1.1, z + Math.cos(b) * 1.1, y);
          if (Math.abs(there - y) < 0.8 && !this.colliders.resolve(this.feeler.set(x + Math.sin(b) * 1.1, there, z + Math.cos(b) * 1.1), RADIUS, HEIGHT, STEP)) open++;
        }
        if (open < 4) continue;
        const top = Math.max(y, pos.y + (p.mode === 'swim' ? 0.6 : 1)) + 0.34;
        this.over = {
          t: 0, time: 0.55 + d * 0.12 + Math.abs(y - pos.y) * 0.1, from: pos.clone(), to: new THREE.Vector3(x, y, z), top,
          play: { sport: 'football', move: 'vault', t: 0, load: 0, power: 0, ball: new THREE.Vector3((pos.x + x) / 2, top, (pos.z + z) / 2), hold: new THREE.Vector3() },
        };
        p.play = this.over.play;
        p.yaw = Math.atan2(x - pos.x, z - pos.z);
        this.events.emit('player:jump', { position: pos });
        return true;
      }
    }
    return false;
  }

  private crossing(dt: number): void {
    const over = this.over!;
    const p = this.state.player;
    const { from, to, top, play } = over;
    over.t = Math.min(1, over.t + dt / over.time);
    const { t } = over;
    play.t = t;
    const { x, z } = p.position;
    p.position.lerpVectors(from, to, t);
    if (over.by) {
      // Down to the path, and then along it, in one curve.
      const [a, b, c] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      p.position.x = a * from.x + b * over.by.x + c * to.x;
      p.position.z = a * from.z + b * over.by.z + c * to.z;
      p.yaw = dampAngle(p.yaw, Math.atan2(p.position.x - x, p.position.z - z), 8, dt);
    }
    // High enough for her heels to clear it, and no higher.
    const crest = Math.max(0, top - 0.34 - Math.max(from.y, to.y) * 0.5 - Math.min(from.y, to.y) * 0.5);
    p.position.y += Math.sin(Math.PI * t) * crest;
    if (over.picks) p.position.y = Math.max(p.position.y - Math.sin(Math.PI * t) * crest, this.world.heightAt(p.position.x, p.position.z));
    p.velocity.set((p.position.x - x) / dt, 0, (p.position.z - z) / dt);
    p.grounded = !!over.picks;
    p.mode = 'walk';
    if (t < 1) return;
    this.over = null;
    if (p.play === play) p.play = null;
    this.land(to.y, over.picks ? 0 : 3);
  }

  private pinned = 0;
  /** Where she was when she last got anywhere, and how long she has been pushing since. */
  private readonly stay = { x: Infinity, z: 0, t: 0 };
  /** Where she was last held fast, and how often there: each time she goes farther along before she is let go again. */
  private readonly snag = { x: Infinity, z: 0, times: 0 };
  /** Held fast among the rocks beside the path, and still trying to get on: she picks her way back to it by herself, and some way along it. */
  private regain(asked: number): void {
    const rail = this.rail!;
    const p = this.state.player;
    const { position: pos } = p;
    let least = Infinity;
    let leg = 1;
    let part = 0;
    for (let i = 1; i < rail.length; i++) {
      const [a, b] = [rail[i - 1], rail[i]];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const t = clamp(((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1));
      const far = Math.hypot(pos.x - a.x - dx * t, pos.z - a.z - dz * t);
      if (far < least) [least, leg, part] = [far, i, t];
    }
    if (least > 25) return;
    const { snag } = this;
    snag.times = Math.hypot(pos.x - snag.x, pos.z - snag.z) < 12 ? snag.times + 1 : 0;
    [snag.x, snag.z] = [pos.x, pos.z];
    // Along the path the way she was making for, and farther each time it is the same place.
    const at = (i: number, t: number) => new THREE.Vector3(rail[i - 1].x + (rail[i].x - rail[i - 1].x) * t, 0, rail[i - 1].z + (rail[i].z - rail[i - 1].z) * t);
    const by = at(leg, part);
    const on = (rail[leg].x - rail[leg - 1].x) * Math.sin(asked) + (rail[leg].z - rail[leg - 1].z) * Math.cos(asked) >= 0 ? 1 : -1;
    let left = 3 + Math.min(18, snag.times * 9);
    const to = by.clone();
    for (;;) {
      const long = Math.hypot(rail[leg].x - rail[leg - 1].x, rail[leg].z - rail[leg - 1].z) || 1;
      const room = (on > 0 ? 1 - part : part) * long;
      if (left <= room || leg + on < 1 || leg + on >= rail.length) {
        to.copy(at(leg, clamp(part + (on * left) / long)));
        break;
      }
      left -= room;
      leg += on;
      part = on > 0 ? 0 : 1;
    }
    to.y = this.groundAt(to.x, to.z, this.world.heightAt(to.x, to.z) + 0.3);
    const far = Math.hypot(by.x - pos.x, by.z - pos.z) + Math.hypot(to.x - by.x, to.z - by.z);
    this.over = { t: 0, time: Math.max(0.6, far / 4.4), from: pos.clone(), to, by, top: 0, picks: true, play: { sport: 'football', move: 'vault', t: 0, load: 0, power: 0, ball: new THREE.Vector3(), hold: new THREE.Vector3() } };
    this.round.reset();
  }

  /** Seconds for which she stands, whatever the stick says: she has come to what she was going to. */
  halt = 0;

  private walk(dt: number, mx: number, my: number, run: boolean, jumpHeld: boolean, cameraYaw: number): void {
    const p = this.state.player;
    const { position: pos, velocity: vel } = p;
    // Until the stick is let go, or it is plain that she is meant to go on.
    if (this.halt > 0) {
      this.halt = Math.hypot(mx, my) < 0.15 ? 0 : this.halt - dt;
      mx = my = 0;
    }
    const s = Math.sin(cameraYaw);
    const c = Math.cos(cameraYaw);
    // Screen right is -X when looking along +Z.
    let wx = s * my - c * mx;
    let wz = c * my + s * mx;
    const amount = Math.min(1, Math.hypot(mx, my));
    if (this.over) return this.crossing(dt);
    const pushing = amount > 0.6 && p.grounded && p.mode === 'walk' && !p.crouch && !this.state.inside && !this.state.lockup;
    const asked = Math.atan2(wx, wz);
    if (!pushing) this.round.reset();
    else if (this.round.boxed) {
      this.round.reset();
      if (this.scramble(asked, 3.2, 1.3)) return;
    } else if (this.round.side) {
      const way = this.round.heading(dt, pos.x, pos.z, asked);
      wx = Math.sin(way) * amount;
      wz = Math.cos(way) * amount;
    }
    if (amount > 0.1 && this.vault(dt, wx / Math.hypot(wx, wz), wz / Math.hypot(wx, wz), amount, run)) return;

    const tide = waterAt(this.world, this.state.tide, pos.x, pos.z);
    const terrain = this.world.heightAt(pos.x, pos.z);
    const ground = this.groundAt(pos.x, pos.z, pos.y);
    const depth = tide - ground;
    const swimming = depth > 1.15 && pos.y < tide - 0.95;
    const wading = clamp(depth / 1.1);

    let speed = run ? RUN : JOG;
    speed *= 1 - 0.45 * wading;
    speed *= 1 - 0.42 * p.shield;
    if (p.crouch) speed = Math.min(speed, 7.2 - 4.9 * p.crouch);
    if (p.pace) speed = Math.min(speed, p.pace);
    if (swimming) speed = run ? 3.1 : 2.4;

    // Slower uphill, a little quicker down.
    this.surfaceNormal(pos.x, pos.z, ground, terrain);
    if (p.grounded && amount > 0) {
      const along = this.normal.x * wx + this.normal.z * wz;
      speed *= clamp(1 + along * 0.72, 0.4, 1.15);
    }

    const accel = p.grounded || swimming ? 11 : 2.6;
    vel.x = damp(vel.x, wx * speed, accel, dt);
    vel.z = damp(vel.z, wz * speed, accel, dt);
    if (amount > 0.08) p.yaw = dampAngle(p.yaw, Math.atan2(wx, wz), swimming ? 4 : 11, dt);
    p.roll = damp(p.roll, 0, 8, dt);

    if (swimming) {
      if (p.mode !== 'swim') {
        p.mode = 'swim';
        this.events.emit('player:splash', { position: pos });
      }
      this.deepTime += dt;
      p.grounded = false;
      vel.y = 0;
      pos.x += vel.x * dt;
      pos.z += vel.z * dt;
      pos.y = damp(pos.y, tide - 1.18 + Math.sin(this.state.time * 1.7) * 0.05, 5, dt);
      const { x: swamX, z: swamZ } = pos;
      const quay = this.colliders.resolve(pos, RADIUS, HEIGHT, STEP);
      // Up against a quay or a ledge, and still swimming at it: she pulls herself out.
      this.ashore = amount > 0.6 && quay && (pos.x - swamX) * wx + (pos.z - swamZ) * wz < 0 ? this.ashore + dt : 0;
      if (this.ashore > 0.35) {
        this.ashore = 0;
        this.scramble(asked, 2.4, 3.4);
      }
      this.jumpBuffer = 0;
      return;
    }
    this.deepTime = 0;
    if (p.mode === 'swim') p.mode = 'walk';

    this.sinceGrounded = p.grounded ? 0 : this.sinceGrounded + dt;
    if (this.jumpBuffer > 0) {
      if (this.sinceGrounded < 0.12 && this.enabled) {
        vel.y = JUMP;
        p.grounded = false;
        this.sinceGrounded = 1;
        this.jumpBuffer = 0;
        this.airTime = 0;
        this.events.emit('player:jump', { position: pos });
      } else if (this.canGlide(3.2)) {
        this.jumpBuffer = 0;
        this.leap(p.yaw, Math.max(9, Math.hypot(vel.x, vel.z)));
        return;
      }
    }

    if (!p.grounded) {
      this.airTime += dt;
      // Letting go early makes a smaller hop.
      vel.y -= GRAVITY * (vel.y > 0 && !jumpHeld ? 1.7 : 1) * dt;
      vel.y = Math.max(vel.y, -38);
      // Falling a long way with jump held opens the wing by itself.
      if (jumpHeld && vel.y < -4 && this.canGlide(5)) {
        this.leap(p.yaw, Math.max(9, Math.hypot(vel.x, vel.z)));
        return;
      }
    }

    const pace = Math.hypot(vel.x, vel.z);
    const steep = p.grounded && this.normal.y < MAX_SLOPE && ground === terrain && !this.level(pos.x, pos.z)
      && !(pace > 0.5 && this.isBank(pos.x, pos.z, vel.x / pace, vel.z / pace));
    if (steep) {
      const push = (MAX_SLOPE - this.normal.y) * 60 + 6;
      vel.x += this.normal.x * push * dt * 6;
      vel.z += this.normal.z * push * dt * 6;
    }

    const oldX = pos.x;
    const oldZ = pos.z;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    this.colliders.resolve(pos, RADIUS, HEIGHT, STEP);
    this.hold(oldX, oldZ, amount > 0.3, dt);

    if (p.grounded && !jumpHeld) {
      if (this.world.where === 'mainland') this.brink(oldX, oldZ);
      else this.quayside(oldX, oldZ);
    }
    pos.x += this.inward.x;
    pos.z += this.inward.z;

    let next = this.groundAt(pos.x, pos.z, pos.y);
    // A wall of rock turns them along its foot. Only when that is blocked too do they stop.
    if (p.grounded && next > pos.y + 0.02 && this.tooSteep(oldX, oldZ)) {
      const { x: nx, z: nz } = this.normal;
      const flat = Math.hypot(nx, nz) || 1;
      const into = Math.min(0, ((pos.x - oldX) * nx + (pos.z - oldZ) * nz) / flat);
      pos.x -= (into * nx) / flat;
      pos.z -= (into * nz) / flat;
      next = this.groundAt(pos.x, pos.z, pos.y);
      if (next > pos.y + 0.02 && this.tooSteep(oldX, oldZ)) {
        pos.x = oldX;
        pos.z = oldZ;
        vel.x *= 0.5;
        vel.z *= 0.5;
        next = this.groundAt(pos.x, pos.z, pos.y);
      }
    }
    // Measured from step to step, so whatever moved her back in between counts too.
    if (pushing) this.round.moved(dt, pos.x, pos.z, asked, Math.hypot(oldX - this.wasX, oldZ - this.wasZ), speed * amount * dt);
    this.pinned = this.rail && pushing && Math.hypot(oldX - this.wasX, oldZ - this.wasZ) < 1.4 * dt ? this.pinned + dt : Math.max(0, this.pinned - dt * 0.5);
    const { stay } = this;
    if (!this.rail || !pushing || Math.hypot(pos.x - stay.x, pos.z - stay.z) > 6) [stay.x, stay.z, stay.t] = [pos.x, pos.z, 0];
    else stay.t += dt;
    // Going back and forth in a corner is no better than standing in it.
    if (this.pinned > 1.2 || stay.t > 3) {
      this.pinned = stay.t = 0;
      this.regain(asked);
    }
    this.wasX = oldX;
    this.wasZ = oldZ;

    pos.y += vel.y * dt;
    if (p.grounded) {
      if (next < pos.y - 0.7) {
        p.grounded = false;
        this.airTime = 0;
        vel.y = 0;
      } else {
        // Hug the ground going downhill; ease up small steps so the camera does not jolt.
        pos.y = next > pos.y ? damp(pos.y, next, 24, dt) : next;
        if (next - pos.y > 0.4) pos.y = next - 0.4;
        vel.y = 0;
      }
    } else if (pos.y <= next && vel.y <= 0) {
      this.land(next, -vel.y);
    }

    this.footsteps(dt, wading);
    this.rememberSafe(dt, depth);
  }

  /** On horseback. A pony turns with its whole body, so it steers in arcs and takes its time to stop. */
  private steer(dt: number, mx: number, my: number, run: boolean, cameraYaw: number): void {
    const r = this.ride!;
    const p = this.state.player;
    const pos = r.position;
    this.settling -= dt;
    if (this.settling > 0) mx = my = 0;
    const amount = Math.min(1, Math.hypot(mx, my));
    const s = Math.sin(cameraYaw);
    const c = Math.cos(cameraYaw);
    const wx = s * my - c * mx;
    const wz = c * my + s * mx;

    const water = this.state.tide - this.world.heightAt(pos.x, pos.z);
    const quick = clamp((Math.abs(r.speed) - 2) / 11);
    let want = 0;
    if (amount > 0.08) {
      const off = angleTo(r.yaw, Math.atan2(wx, wz));
      // Leaning on the reins turns it faster the slower it goes.
      const most = 2.5 - 1.35 * quick;
      this.reins = damp(this.reins, clamp(off * 3.2, -most, most), 7, dt);
      want = (run ? GALLOP : amount < 0.5 ? 1.8 : CANTER) * clamp(1.15 - Math.abs(off) * 0.45, 0.16, 1) * this.pace;
    } else this.reins = damp(this.reins, 0, 6, dt);
    if (r.grounded) r.yaw += this.reins * dt;
    const fx = Math.sin(r.yaw);
    const fz = Math.cos(r.yaw);

    // Hills slow it, deep water stops it, and it will not go over a cliff.
    const here = this.groundAt(pos.x, pos.z, pos.y);
    const rise = (this.world.heightAt(pos.x + fx * 2.4, pos.z + fz * 2.4) - here) / 2.4;
    want *= clamp(1 - Math.max(0, rise) * 0.75, 0, 1) * (1 - 0.6 * clamp(water / 0.9));
    const look = 2.2 + Math.max(0, r.speed) * 0.42;
    const ahead = this.world.heightAt(pos.x + fx * look, pos.z + fz * look);
    const barred = rise > 1.25 || (water < 1 && this.state.tide - ahead > 1.15) || (r.grounded && here - ahead > look * 1.35 + 0.8);
    if (barred) want = 0;
    const pull = want > r.speed ? 1.35 : barred ? 4.5 : 1.9;
    if (r.grounded) r.speed = damp(r.speed, want, pull, dt);
    if (Math.abs(r.speed) < 0.05 && want === 0) r.speed = 0;

    if (this.jumpBuffer > 0 && r.grounded && this.settling <= 0) {
      this.jumpBuffer = 0;
      r.velocityY = PONY_JUMP + quick * 1.2;
      r.grounded = false;
      r.speed = Math.max(r.speed, 3.5);
      this.events.emit('pony:jump', { position: pos });
    }

    if (this.jumpBuffer > 0 && !r.grounded && this.hasWing && pos.y - Math.max(here, this.state.tide) > 4) {
      this.jumpBuffer = 0;
      const from = this.probe.copy(pos).clone();
      const speed = Math.max(9, r.speed);
      this.dismount();
      p.position.copy(from);
      p.position.y += 1;
      this.leap(r.yaw, speed);
      return;
    }
    if (r.grounded) this.firm.copy(pos);

    const oldX = pos.x;
    const oldZ = pos.z;
    pos.x += fx * r.speed * dt;
    pos.z += fz * r.speed * dt;
    // Two circles, shoulders and quarters, stand in for the long body.
    let hit = false;
    for (const d of [0.65, -0.5]) {
      this.probe.set(pos.x + fx * d, pos.y, pos.z + fz * d);
      if (!this.colliders.resolve(this.probe, 0.5, 2.1, 0.5)) continue;
      pos.x = this.probe.x - fx * d;
      pos.z = this.probe.z - fz * d;
      hit = true;
    }
    if (hit) {
      const got = ((pos.x - oldX) * fx + (pos.z - oldZ) * fz) / Math.max(dt, 1e-4);
      r.speed = Math.min(r.speed, Math.max(0, got));
    }
    // Out of its depth it swims.
    const next = Math.max(this.groundAt(pos.x, pos.z, pos.y), this.state.tide - 1.2);
    if (r.grounded) {
      if (next < pos.y - 0.9) {
        r.grounded = false;
        r.velocityY = 0;
      } else pos.y = next > pos.y ? damp(pos.y, next, 20, dt) : damp(pos.y, next, 30, dt);
    } else {
      r.velocityY -= PONY_GRAVITY * dt;
      pos.y += r.velocityY * dt;
      if (pos.y <= next && r.velocityY <= 0) {
        const speed = -r.velocityY;
        pos.y = next;
        r.velocityY = 0;
        r.grounded = true;
        this.events.emit('player:land', { position: pos, surface: this.surface(), speed });
      }
    }

    p.position.copy(pos);
    p.yaw = r.yaw;
    p.roll = 0;
    p.grounded = true;
    p.velocity.set(fx * r.speed, r.velocityY, fz * r.speed);
    this.deepTime = 0;
    this.surfaceNormal(pos.x, pos.z, next, this.world.heightAt(pos.x, pos.z));
    this.rememberSafe(dt, water);
  }

  private reins = 0;
  private probe = new THREE.Vector3();
  private firm = new THREE.Vector3();

  private canGlide(clearance: number): boolean {
    const { position: pos } = this.state.player;
    if (!this.hasWing || !this.enabled) return false;
    const below = Math.max(this.groundAt(pos.x, pos.z, pos.y), this.state.tide);
    return pos.y - below > clearance;
  }

  private land(y: number, speed: number): void {
    const p = this.state.player;
    p.position.y = y;
    p.velocity.y = 0;
    p.grounded = true;
    const surface = this.surface();
    if (this.airTime > 0.16 || speed > 5) this.events.emit('player:land', { position: p.position, surface, speed });
    this.airTime = 0;
  }

  private glide(dt: number, mx: number, my: number): void {
    const p = this.state.player;
    const { position: pos, velocity: vel } = p;
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = 0;
      if (!this.lofting) {
        this.stopGlide();
        return;
      }
    }
    if (!this.lofting) this.loftTo = -Infinity;
    if (Math.abs(mx) < 0.05 && !this.lofting) mx = this.seaBreeze();
    p.roll = damp(p.roll, mx * 0.62, 3.4, dt);
    p.yaw -= p.roll * 1.75 * dt;
    this.pitch = damp(this.pitch, my, 3, dt);

    // Nose down trades height for speed, nose up the reverse.
    const target = this.lofting ? 6 : 14.5 + this.pitch * (this.pitch > 0 ? 8.5 : 5);
    const flat = damp(Math.hypot(vel.x, vel.z), target, this.pitch < -0.2 ? 1.6 : 1, dt);
    let sink = 1.55 + (this.pitch > 0 ? this.pitch * 4.6 : -this.pitch * 0.35) + Math.abs(p.roll) * 1.4;
    if (this.pitch < 0) sink -= clamp((flat - 11) / 8) * 2.4 * -this.pitch;

    this.lift = damp(this.lift, this.risingAir(), 1.8, dt);
    const vy = this.lofting ? 17 : -sink + this.lift * 7.5;
    vel.y = damp(vel.y, vy, 2.4, dt);
    vel.x = Math.sin(p.yaw) * flat;
    vel.z = Math.cos(p.yaw) * flat;
    pos.x += (vel.x + this.state.wind.x * 0.9) * dt;
    pos.z += (vel.z + this.state.wind.z * 0.9) * dt;
    pos.y += vel.y * dt;
    p.grounded = false;

    if (this.colliders.resolve(pos, RADIUS + 0.3, HEIGHT, STEP)) {
      vel.multiplyScalar(0.6);
      if (Math.hypot(vel.x, vel.z) < 6) this.stopGlide();
    }
    const ground = this.groundAt(pos.x, pos.z, pos.y);
    if (pos.y <= Math.max(ground, this.state.tide - 1)) {
      const wet = ground < this.state.tide - 1.15;
      pos.y = Math.max(pos.y, wet ? this.state.tide - 1 : ground);
      const speed = -vel.y;
      this.stopGlide();
      if (!wet) {
        vel.x *= 0.55;
        vel.z *= 0.55;
        this.airTime = 1;
        this.land(ground, speed);
      }
    }
  }

  /** With nobody steering and only open water ahead, the wing banks back towards land. Returns a steer, -1..1. */
  private seaBreeze(): number {
    const { position: pos, yaw } = this.state.player;
    for (let d = 0; d <= 240; d += 40) {
      if (this.world.heightAt(pos.x + Math.sin(yaw) * d, pos.z + Math.cos(yaw) * d) > this.state.tide) return 0;
    }
    return clamp(-angleTo(yaw, Math.atan2(-pos.x, -pos.z)), -0.7, 0.7);
  }

  /** Wind blowing up a slope or cliff carries the wing. Returns 0..1. */
  private risingAir(): number {
    const { position: pos } = this.state.player;
    const w = this.state.wind;
    const strength = Math.hypot(w.x, w.z);
    if (strength < 0.05) return 0;
    const dx = w.x / strength;
    const dz = w.z / strength;
    const sea = this.state.tide;
    const ahead = Math.max(sea, this.world.heightAt(pos.x + dx * 22, pos.z + dz * 22));
    const behind = Math.max(sea, this.world.heightAt(pos.x - dx * 14, pos.z - dz * 14));
    const slope = clamp((ahead - behind) / 30);
    const above = pos.y - Math.max(sea, this.world.heightAt(pos.x, pos.z));
    return slope * (0.55 + 0.45 * clamp(strength)) * (1 - smoothstep(25, 70, above));
  }

  private surfaceNormal(x: number, z: number, ground: number, terrain: number): void {
    if (ground > terrain + 0.05) {
      this.normal.set(0, 1, 0);
      return;
    }
    const e = 0.6;
    const h = this.world.heightAt;
    this.normal
      .set(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e))
      .normalize();
  }

  /** Flat right under her feet, however far it is down beside her: the edge of a quay, which nobody slides off. */
  private level(x: number, z: number): boolean {
    const e = 0.14;
    const h = this.world.heightAt;
    return Math.hypot(h(x - e, z) - h(x + e, z), h(x, z - e) - h(x, z + e)) < e * 0.8;
  }

  surface(): Surface {
    const { position: pos } = this.state.player;
    const terrain = this.world.heightAt(pos.x, pos.z);
    const water = waterAt(this.world, this.state.tide, pos.x, pos.z);
    if (water - terrain > 0.12 && pos.y < water + 0.1) return 'water';
    if (this.colliders.topAt(pos.x, pos.z, pos.y + STEP) > terrain + 0.1) return 'rock';
    return this.world.surfaceAt(pos.x, pos.z);
  }

  private footsteps(dt: number, wading: number): void {
    const p = this.state.player;
    if (!p.grounded) return;
    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    if (speed < 0.6) {
      this.stride = 0.6;
      return;
    }
    this.stride += (speed * dt) / (1.15 + speed * 0.13);
    if (this.stride >= 1) {
      this.stride -= 1;
      this.events.emit('player:step', {
        position: p.position,
        surface: wading > 0.1 ? 'water' : this.surface(),
        speed,
      });
    }
  }

  private rememberSafe(dt: number, depth: number): void {
    this.safeTimer += dt;
    const p = this.state.player;
    if (this.safeTimer < 0.5 || !p.grounded || depth > -0.4 || this.normal.y < 0.86) return;
    this.safeTimer = 0;
    this.lastSafe.copy(p.position);
  }

  /** A headwind turns gliders and swimmers back before they reach the edge of the world. */
  private keepNearIsland(dt: number): void {
    const p = this.state.player;
    const r = Math.hypot(p.position.x, p.position.z);
    if (r < 760) return;
    const home = Math.atan2(-p.position.x, -p.position.z);
    p.yaw += angleTo(p.yaw, home) * clamp((r - 760) / 80) * 2.2 * dt;
    if (r > 900) {
      p.position.x *= 900 / r;
      p.position.z *= 900 / r;
    }
  }
}
