/**
 * The Children of Lir. Four swans on a mountain lough: they drift, feed, preen, and now and then run along the
 * water and go round the mountain. They come when they are asked, they sing, and at the last light, for a few
 * breaths, they are what they were.
 */
import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import type { Ctx, GameState, Spot, World } from '../../core/types';
import type { FolkShop } from '../player/folk';
import { clamp, damp, lerp, smooth, wrapAngle } from '../rig';
import type { Spray } from '../wild/spray';
import { Air, FEATHER, MIST, MOTE, POOL, RING } from './air';
import { Child } from './children';
import { NECKS, STANDS, Swan, SwanShape, type NeckPose } from './swan';

export interface Lough {
  centre: THREE.Vector3;
  radius: number;
  level: number;
  shore: Spot;
}
type Act = 'drift' | 'dip' | 'preen' | 'stretch' | 'shake' | 'look';

interface Bird {
  n: number;
  swan: Swan;
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  act: Act;
  t: number;
  /** Which side it preens or stretches. */
  side: 1 | -1;
  to: THREE.Vector3;
  pitch: number;
  roll: number;
  /** Up out of the water, from running on it. */
  up: number;
  beat: number;
  /** Strength of the wing beats. */
  power: number;
  /** Along the flight path; and how far from it the bird still is, from where it began. */
  s: number;
  off: THREE.Vector3;
  flying: boolean;
  /** Lift to clear the ground. */
  over: number;
  step: number;
  wake: number;
  look: number;
  size: number;
}

const SEEN = 420;
const v = new THREE.Vector3();
const v2 = new THREE.Vector3();

export class Swans {
  readonly object = new THREE.Group();
  readonly list: Bird[] = [];
  /** 0..1, the change itself: whoever tells the story moves it. */
  turned = 0;
  private shape: SwanShape;
  private air: Air;
  private children: Child[] = [];
  private rng: Rng;
  private time = 0;
  private asked: THREE.Vector3 | null = null;
  private singing = false;
  private song = 0;
  private was = 0;
  private spill = 0;
  private halo = 0;
  private flight: { path: THREE.CatmullRomCurve3; length: number; run: number; touch: number; t: number; gone: boolean } | null = null;
  /** Until they next feel like flying. */
  private rest: number;
  private away = new THREE.Vector3();
  private callT = 6;

  constructor(
    private ctx: Ctx,
    private world: World,
    private lough: Lough,
    private shop: FolkShop,
    private spray: Spray,
  ) {
    const rng = (this.rng = ctx.rng('swans'));
    this.shape = new SwanShape(ctx.quality);
    this.air = new Air(360, ctx.uniforms.uWind);
    this.object.add(this.air.mesh);
    this.rest = 35 + rng() * 40;
    const { centre, radius, level } = lough;
    for (let n = 0; n < 4; n++) {
      const swan = new Swan(this.shape, ctx.quality !== 'low', level);
      const a = n * 1.6 + rng();
      const r = radius * (0.2 + 0.25 * rng());
      const position = new THREE.Vector3(centre.x + Math.sin(a) * r, level, centre.z + Math.cos(a) * r);
      this.list.push({
        n,
        swan,
        position,
        yaw: rng() * 6.28,
        speed: 0,
        act: 'drift',
        t: rng() * 5,
        side: 1,
        to: position.clone(),
        pitch: 0,
        roll: 0,
        up: 0,
        beat: rng() * 6,
        power: 0,
        s: 0,
        off: new THREE.Vector3(),
        flying: false,
        over: 0,
        step: 0,
        wake: rng(),
        look: 0,
        size: [1.04, 1, 0.94, 0.92][n],
      });
      this.object.add(swan.root, swan.mirror);
    }
    this.pickAway();
  }

  sing(on: boolean): void {
    this.singing = on;
  }
  /** All four to this point on the water, in a line facing the shore, and they stay until told `null`. Out of sight, they fly in. */
  come(to: THREE.Vector3 | null): void {
    this.asked = to ? (this.asked ?? new THREE.Vector3()).copy(to) : null;
    if (this.flight && !this.flight.gone) this.flight = null;
    if (to && this.hidden) this.arrive(to);
    for (const b of this.list) b.t = Math.min(b.t, 0.4);
    if (!to) this.rest = Math.max(this.rest, 25);
  }
  get flyingNow(): boolean {
    return !!this.flight?.gone;
  }

  private deep(x: number, z: number): number {
    return this.lough.level - this.world.heightAt(x, z);
  }

  /** The way out over the lowest ground, for taking off and coming in. */
  private pickAway(): void {
    const { centre, radius, level } = this.lough;
    let best = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      let high = 0;
      for (let d = radius; d < radius + 70; d += 6)
        high = Math.max(high, (this.world.heightAt(centre.x + Math.sin(a) * d, centre.z + Math.cos(a) * d) - level) / (d - radius * 0.3));
      if (high < best) {
        best = high;
        this.away.set(Math.sin(a), 0, Math.cos(a));
      }
    }
  }

  private plan(): void {
    const { centre, radius, level } = this.lough;
    const a0 = Math.atan2(this.away.x, this.away.z);
    const way = this.rng() < 0.5 ? 1 : -1;
    const R = clamp(radius * 3.4, 62, 95);
    const pts: THREE.Vector3[] = [];
    const at = (r: number, a: number, y: number) => {
      const p = new THREE.Vector3(centre.x + Math.sin(a0 + a * way) * r, y, centre.z + Math.cos(a0 + a * way) * r);
      let ground = -Infinity;
      for (const [dx, dz] of [
        [0, 0],
        [7, 0],
        [-7, 0],
        [0, 7],
        [0, -7],
      ])
        ground = Math.max(ground, this.world.heightAt(p.x + dx, p.z + dz));
      if (y > level) p.y = Math.max(y, ground + 8);
      pts.push(p);
    };
    at(-radius * 0.72, 0, level);
    at(-radius * 0.3, 0, level);
    at(radius * 0.12, 0, level);
    at(radius * 0.5, 0, level + 0.7);
    at(radius + 14, 0.05, level + 7);
    at(R * 0.9, 0.35, level + 14);
    for (const a of [0.85, 1.45, 2.1, 2.75, 3.4, 4.05, 4.7]) at(R * (1 + 0.12 * Math.sin(a * 2)), a, level + 19 + 4 * Math.sin(a));
    at(R * 1.05, 5.3, level + 17);
    at(R * 1.0, 5.85, level + 13);
    at(radius + 22, 6.17, level + 7);
    at(radius * 0.72, 6.283, level + 0.9);
    at(radius * 0.4, 6.283, level);
    at(0, 0, level);
    at(-radius * 0.45, 0, level);
    // Hills between the points push it up as well.
    const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    path.arcLengthDivisions = 400;
    const length = path.getLength();
    let run = 0;
    let touch = length;
    for (let s = 0; s < length; s += 1) {
      const y = path.getPointAt(s / length, v).y;
      if (!run && y > level + 0.35) run = s;
      if (s > length / 2 && y < level + 0.3 && touch === length) touch = s;
    }
    this.flight = { path, length, run, touch, t: 0, gone: false };
    for (const b of this.list) {
      b.act = 'drift';
      b.t = 99;
      const lane = this.lane(b.n);
      const s = this.start(b.n);
      path.getPointAt(Math.max(0, s) / length, b.to);
      b.to.x += this.away.z * lane;
      b.to.z -= this.away.x * lane;
    }
  }
  /** A slanting line, the eldest in front. */
  private lane(n: number): number {
    return [-1.9, 0, 1.9, 3.7][n] * Math.min(1, this.lough.radius / 14);
  }
  private dark = 0;
  private hidden = false;
  private wait = 0;
  /** In over the crag and down on to the water at `to`. */
  private arrive(to: THREE.Vector3): void {
    const { centre, radius, level, shore } = this.lough;
    this.hidden = false;
    // Over the crag behind the water, across in front of whoever is waiting, and round to land side on.
    const out = Math.atan2(to.x - shore.position.x, to.z - shore.position.z);
    const [s, c] = [Math.sin(out), Math.cos(out)];
    // From the side with the lower ground.
    const high = (side: number) => this.world.heightAt(to.x + s * 45 + c * 24 * side, to.z + c * 45 - s * 24 * side);
    const side = high(-1) < high(1) ? 1 : -1;
    const pts: THREE.Vector3[] = [];
    for (const [d, w, y] of [
      [58, -30, 27],
      [40, -16, 21],
      [25, 1, 14.5],
      [14, 12, 8.5],
      [5, 14.5, 4.4],
      [1, 11, 1.7],
      [0.2, 7.5, 0.4],
      [0, 5, 0],
      [0, 2.5, 0],
      [0, 0, 0],
    ]) {
      const p = new THREE.Vector3(to.x + s * d + c * w * side, level + y, to.z + c * d - s * w * side);
      if (Math.hypot(p.x - centre.x, p.z - centre.z) > radius) p.y = Math.max(p.y, this.world.heightAt(p.x, p.z) + 4);
      pts.push(p);
    }
    const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const length = path.getLength();
    let touch = length;
    for (let q = 0; q < length; q += 0.5)
      if (path.getPointAt(q / length, v).y < level + 0.3) {
        touch = q;
        break;
      }
    this.flight = { path, length, run: 0, touch, t: 0, gone: true };
    for (const b of this.list) {
      b.flying = true;
      b.act = 'drift';
      b.s = this.start(b.n) * 1.3;
      b.speed = 12;
      b.power = 0.6;
      b.off.set(0, 0, 0);
      b.yaw = out + Math.PI;
      b.swan.root.visible = true;
      b.swan.open[0] = b.swan.open[1] = 1;
      b.swan.legs = 0;
      b.swan.neck(NECKS.fly, 1);
    }
  }
  private start(n: number): number {
    return [1.8, 4, 1.8, 0][n];
  }

  private slot(n: number, out: THREE.Vector3): THREE.Vector3 {
    const { level } = this.lough;
    const to = this.asked!;
    const { shore } = this.lough;
    v2.set(to.x - shore.position.x, 0, to.z - shore.position.z).normalize();
    // Drawn together before the change.
    const gap = lerp(1.7, 0.52, smooth(0.02, 0.3, this.turned));
    const across = (n - 1.5) * gap;
    const bow = 0.25 * Math.abs(n - 1.5);
    for (let d = 0; d < 6; d += 0.35) {
      out.set(to.x + v2.x * (d - bow) + v2.z * across, level, to.z + v2.z * (d - bow) - v2.x * across);
      if (this.deep(out.x, out.z) > 0.24) break;
    }
    return out;
  }

  private ashore(p: THREE.Vector3): number {
    const at = this.lough.shore.position;
    return Math.atan2(at.x - p.x, at.z - p.z);
  }

  private wander(b: Bird): void {
    const { centre, radius } = this.lough;
    for (let k = 0; k < 8; k++) {
      const a = this.rng() * 6.28;
      const r = radius * 0.78 * Math.sqrt(this.rng());
      b.to.set(centre.x + Math.sin(a) * r, 0, centre.z + Math.cos(a) * r);
      // They like to stay in sight of each other.
      const lead = this.list[1];
      if (b !== lead) b.to.lerp(lead.position, 0.35);
      if (this.deep(b.to.x, b.to.z) > 0.35) return;
    }
    b.to.copy(centre);
  }

  update(dt: number, st: GameState): void {
    const { centre, radius, level } = this.lough;
    const cam = this.ctx.camera.position;
    const far = Math.hypot(cam.x - centre.x, cam.z - centre.z);
    const seen = far < SEEN;
    this.object.visible = seen;
    if (!seen && !this.turned) return;
    this.time += dt;
    const day = clamp(Math.sin((st.dayTime - 0.2) * Math.PI * 1.66)) * (st.dayTime > 0.2 && st.dayTime < 0.8 ? 1 : 0);
    // They keep a little of the last light on them, or nobody would find them at dusk.
    this.dark = smooth(0.75, 0.15, day);
    this.air.light.value.setRGB(0.13 + 0.8 * day, 0.15 + 0.8 * day, 0.2 + 0.78 * day);
    this.song = damp(this.song, this.singing ? 1 : 0, 2.2, dt);
    // The four of them are made one at a time, well before anybody could see one.
    if (this.children.length < 4 && Math.hypot(st.player.position.x - centre.x, st.player.position.z - centre.z) < radius + 45) {
      const c = new Child(this.shop, this.children.length, (x, z) => Math.max(this.world.heightAt(x, z), level - 0.5));
      this.children.push(c);
      this.object.add(c.body.folk.root);
    }
    // When the story settles down by the water they are gone, and it says when they come back.
    const waiting =
      st.cinematic &&
      !this.asked &&
      !this.turned &&
      Math.hypot(st.player.position.x - centre.x, st.player.position.z - centre.z) < radius + 14;
    this.wait = waiting ? this.wait + dt : 0;
    if (waiting && this.wait > 0.85) this.hidden = true;
    else if (this.hidden && !st.cinematic) this.arrive(centre);
    if (this.hidden) {
      for (const b of this.list) b.swan.root.visible = b.swan.mirror.visible = false;
      this.air.update(dt);
      return;
    }
    this.schedule(dt, st);
    for (const b of this.list) {
      if (b.flying) this.fly(dt, b);
      else this.swim(dt, b, st);
      this.dress(dt, b, st);
    }
    this.change(dt, st);
    this.was = this.turned;
    this.air.update(dt);
    this.callT -= dt;
    if (this.callT < 0) {
      this.callT = (this.flyingNow ? 2.5 : 14) + this.rng() * (this.flyingNow ? 4 : 22);
      const b = this.list[Math.floor(this.rng() * 4)];
      if (!this.singing && !this.turned && b.position.distanceToSquared(cam) < 160 * 160)
        this.ctx.events.emit('wildlife:call', { kind: 'swan', position: b.position });
    }
  }

  private schedule(dt: number, st: GameState): void {
    const f = this.flight;
    if (!f) {
      this.rest -= dt;
      const calm = !this.asked && !this.singing && !this.turned && st.storm < 0.5 && st.dayTime > 0.24 && st.dayTime < 0.8;
      if (calm && this.rest < 0) this.plan();
      return;
    }
    f.t += dt;
    if (!f.gone) {
      const ready = this.list.every((b) => Math.hypot(b.position.x - b.to.x, b.position.z - b.to.z) < 1.4);
      if (!ready && f.t < 22) return;
      f.gone = true;
      f.t = 0;
      this.ctx.events.emit('wildlife:call', { kind: 'swan', position: this.list[1].position });
      for (const b of this.list) {
        b.flying = true;
        b.s = this.start(b.n);
        this.onPath(b, v);
        b.off.copy(b.position).sub(v).setY(0);
      }
    } else if (this.list.every((b) => !b.flying)) {
      this.flight = null;
      this.rest = 70 + this.rng() * 90;
      for (const b of this.list) b.t = this.rng() * 2;
    }
  }

  private onPath(b: Bird, out: THREE.Vector3): number {
    const f = this.flight!;
    const u = clamp(b.s / f.length);
    f.path.getPointAt(u, out);
    f.path.getTangentAt(u, v2);
    const l = Math.hypot(v2.x, v2.z) || 1;
    const lane = this.lane(b.n);
    out.x += (v2.z / l) * lane;
    out.z -= (v2.x / l) * lane;
    out.y = Math.max(this.lough.level, out.y + (out.y > this.lough.level + 3 ? 0.25 * Math.sin(this.time * 0.7 + b.n * 2) : 0));
    return Math.atan2(v2.y, l);
  }

  private fly(dt: number, b: Bird): void {
    const f = this.flight!;
    const { level } = this.lough;
    const left = f.touch - b.s;
    let want = 12.5;
    if (b.s < f.run) want = 8.8;
    else if (left < 40) want = lerp(7.6, 12.5, smooth(0, 40, left));
    if (left <= 0) {
      // On its feet along the water, and down.
      const rest = Math.max(0.5, f.length - b.s - 1);
      b.speed = Math.max(0.35, b.speed - ((b.speed * b.speed) / (2 * rest)) * dt * 1.15);
    } else b.speed += clamp(want - b.speed, -3 * dt, (b.s < f.run ? 3.7 : 2.6) * dt);
    b.s += b.speed * dt;
    const climb = this.onPath(b, v);
    b.off.multiplyScalar(Math.exp(-0.9 * dt));
    v.add(b.off);
    const yaw = Math.atan2(v2.x, v2.z);
    // Over whatever stands between the points of the path, seen coming from a way off.
    let over = 0;
    if (Math.hypot(v.x - this.lough.centre.x, v.z - this.lough.centre.z) > this.lough.radius) {
      for (let d = 0; d <= 27; d += 9)
        over = Math.max(over, this.world.heightAt(v.x + Math.sin(yaw) * d, v.z + Math.cos(yaw) * d) + (d ? 5 : 3.5) - v.y);
    }
    b.over = damp(b.over, over, over > b.over ? 3 : 0.8, dt);
    v.y += b.over;
    const turn = wrapAngle(yaw - b.yaw);
    b.yaw = wrapAngle(b.yaw + turn * (1 - Math.exp(-5 * dt)));
    b.position.copy(v);
    const high = b.position.y - level;
    const air = smooth(0.15, 1.5, high);
    b.roll = damp(b.roll, clamp(-turn * 5 * air, -0.6, 0.6), 2.5, dt);
    const flare = left > 0 && left < 26 ? smooth(26, 6, left) : 0;
    b.pitch = damp(b.pitch, climb * 0.85 + flare * 0.42 + (b.s < f.run ? 0.1 : 0), 4, dt);
    // Hard work until it is up, then easy, and still wings on the way down.
    const effort = b.s < f.run + 30 ? 1 : left > 45 ? 0.62 : left > 5 ? 0.12 + flare * 0.5 : 0.35 * smooth(0, 5, b.speed);
    b.power = damp(b.power, effort, 2.4, dt);
    const up = left <= 0 ? 0.13 * smooth(2, 7, b.speed) : 0.2 * smooth(2.5, 8, b.speed);
    b.up = high < 0.4 ? damp(b.up, up, 6, dt) : 0.2;
    // Feet slap the water, left and right.
    if (high < 0.35 && b.speed > 2) {
      b.step += dt * (left <= 0 ? 0 : 7.5);
      b.wake -= dt;
      if (left > 0 ? Math.floor(b.step) !== Math.floor(b.step - dt * 7.5) : b.wake < 0) {
        b.wake = 0.09;
        const side = left > 0 ? (Math.floor(b.step) % 2 ? 0.12 : -0.12) : (this.rng() - 0.5) * 0.4;
        const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
        v.set(b.position.x + c * side - s * 0.1, level, b.position.z - s * side - c * 0.1);
        this.spray.splash(v, level, left > 0 ? 0.42 : 0.3 + b.speed * 0.05);
        this.air.put(RING, v.x, level + 0.03, v.z, 0, 0, 0, 1.8, 0.9, 1);
      }
    }
    if (b.s >= f.length - 1.2 || (left <= 0 && b.speed < 0.5)) {
      b.flying = false;
      b.act = 'shake';
      b.t = 1.6;
      b.to.copy(b.position);
    }
  }

  private swim(dt: number, b: Bird, st: GameState): void {
    const { level } = this.lough;
    const p = b.position;
    b.t -= dt;
    const asked = this.asked;
    let hurry = 0.42;
    if (asked) {
      this.slot(b.n, b.to);
      hurry = 1.5;
    } else if (this.flight) hurry = 1.1;
    else if (b.t < 0) {
      const r = this.rng();
      b.side = this.rng() < 0.5 ? 1 : -1;
      if (b.act !== 'drift' || r < 0.35) {
        b.act = 'drift';
        b.t = 6 + this.rng() * 9;
        this.wander(b);
      } else if (r < 0.58) [b.act, b.t] = ['dip', 3.5 + this.rng() * 3];
      else if (r < 0.8) [b.act, b.t] = ['preen', 5 + this.rng() * 5];
      else if (r < 0.92) [b.act, b.t] = ['stretch', 3.4];
      else [b.act, b.t] = ['shake', 1.8];
    }
    const dx = b.to.x - p.x;
    const dz = b.to.z - p.z;
    const d = Math.hypot(dx, dz);
    const settled = d < (asked ? 0.12 : 0.9);
    let want = settled || (b.act !== 'drift' && !asked && !this.flight) ? 0 : hurry * smooth(0, asked ? 1.6 : 2.5, d + 0.12);
    let face = Math.atan2(dx, dz);
    if (asked && d < 0.9) face = this.ashore(p);
    else if (settled && this.flight) face = Math.atan2(this.away.x, this.away.z);
    else if (settled) face = b.yaw;
    const off = wrapAngle(face - b.yaw);
    want *= asked && d < 0.9 ? 1 : 0.25 + 0.75 * smooth(1.6, 0.3, Math.abs(off));
    b.speed = damp(b.speed, want, 1.5, dt);
    b.yaw = wrapAngle(b.yaw + clamp(off, -0.9, 0.9) * dt * (asked ? 1.7 : 0.9) * (want > 0.02 || asked || this.flight ? 1 : 0));
    // Close to its place it may slide in sideways; otherwise it goes the way it points.
    const slide = asked && d < 0.9 ? 1 : 0;
    const go = b.speed * dt;
    const nx = p.x + (slide ? (dx / (d || 1)) * Math.min(go, d) : Math.sin(b.yaw) * go);
    const nz = p.z + (slide ? (dz / (d || 1)) * Math.min(go, d) : Math.cos(b.yaw) * go);
    if (this.deep(nx, nz) > 0.16 || this.deep(nx, nz) > this.deep(p.x, p.z)) {
      p.x = nx;
      p.z = nz;
    } else if (!asked) this.wander(b);
    const room = lerp(asked ? 1 : 1.35, 0.4, smooth(0, 0.3, this.turned));
    for (const o of this.list) {
      if (o === b || o.flying) continue;
      const ax = p.x - o.position.x;
      const az = p.z - o.position.z;
      const a = Math.hypot(ax, az) || 1;
      if (a < room) {
        p.x += (ax / a) * (room - a) * dt * 1.2;
        p.z += (az / a) * (room - a) * dt * 1.2;
      }
    }
    p.y = damp(p.y, level, 8, dt);
    b.up = damp(b.up, 0, 3, dt);
    b.pitch = damp(b.pitch, 0, 3, dt);
    b.roll = damp(b.roll, 0, 3, dt);
    b.power = damp(b.power, 0, 3, dt);
    b.wake -= dt * (0.4 + b.speed * 2.2);
    if (b.wake < 0 && this.turned < 0.5) {
      b.wake = 1;
      const s = 0.25;
      this.air.put(
        RING,
        p.x + Math.sin(b.yaw) * s,
        level + 0.03,
        p.z + Math.cos(b.yaw) * s,
        0,
        0,
        0,
        3.4,
        1.1 + b.speed * 0.9,
        0.35 + b.speed * 0.5,
      );
    }
  }

  /** What the body does with all that. */
  private dress(dt: number, b: Bird, st: GameState): void {
    const { swan, position: p } = b;
    const { level } = this.lough;
    const T = this.time + b.n * 1.7;
    const turning = smooth(0.06, 0.32, this.turned);
    let pose: NeckPose = NECKS.easy;
    let quick = 2.4;
    let yaw = 0;
    let lift = 0;
    let wide = 0;
    let one = 0;
    let legs = 1;
    let shake = 0;
    if (b.flying) {
      const f = this.flight!;
      const left = f.touch - b.s;
      const running = b.s < f.run;
      wide = left > 0 || b.speed > 3.2 ? 1 : 0;
      pose = left < 16 ? NECKS.land : running && b.speed < 5 ? NECKS.up : NECKS.fly;
      quick = 3;
      legs = running ? 1 : left < 20 ? 1.85 : 0;
    } else if (this.asked) {
      const near = Math.hypot(b.to.x - p.x, b.to.z - p.z) < 1.5;
      pose = near ? NECKS.tall : NECKS.easy;
      const who = Math.atan2(st.player.position.x - p.x, st.player.position.z - p.z);
      yaw = near ? clamp(wrapAngle(who - b.yaw), -1.1, 1.1) : 0;
      // One bows to her, and then another does.
      if (near && this.song < 0.2 && !turning && (T * 0.13) % 1 < 0.16) pose = NECKS.bow;
    } else if (b.act === 'dip') pose = (b.t * 0.42) % 1 < 0.72 && b.t > 0.5 ? NECKS.dip : NECKS.easy;
    else if (b.act === 'preen') pose = NECKS.preen;
    else if (b.act === 'stretch') {
      // One wing out behind and down, and the leg on that side with it.
      one = Math.sin(clamp(1 - b.t / 3.4) * Math.PI);
      pose = NECKS.tall;
      yaw = -0.5 * b.side;
    } else if (b.act === 'shake') {
      shake = Math.sin(clamp(b.t / 1.6) * Math.PI);
      wide = shake * 0.45;
      pose = NECKS.tall;
    } else yaw = 0.35 * Math.sin(T * 0.37);
    if (this.song > 0.02 && !b.flying) {
      // Each has a line of the tune, and leans into it.
      const line = 0.5 + 0.5 * Math.sin(T * 0.9 + b.n * 1.3);
      lift = this.song * (0.15 + 0.35 * line);
      yaw = lerp(yaw, 0.22 * Math.sin(T * 0.5), this.song);
      if (this.song > 0.35) pose = NECKS.sing;
      swan.jaw = damp(swan.jaw, this.song * (0.25 + 0.75 * line) * (0.55 + 0.45 * Math.sin(T * 7 + Math.sin(T * 2.3) * 2)), 14, dt);
    } else swan.jaw = damp(swan.jaw, 0, 8, dt);
    if (turning > 0) {
      pose = NECKS.sing;
      wide = Math.max(wide, turning * 0.95);
      quick = 1.6;
    }
    swan.neck(pose, 1 - Math.exp(-quick * dt), yaw, b.side, lift);
    // A nibble while it preens.
    if (b.act === 'preen' && !this.asked && !b.flying && b.t > 1) swan.lean[5] += Math.sin(T * 13) * 0.012 + Math.sin(T * 1.9) * 0.008;

    const beatRate = b.power > 0.01 ? lerp(2.0, 3.0, b.power) : 0;
    b.beat += beatRate * Math.PI * 2 * dt;
    const A = 0.85 * b.power;
    const open = Math.max(wide, 0);
    const k = 1 - Math.exp(-(b.flying ? 4.2 : turning ? 1.8 : 3.2) * dt);
    swan.open[0] = lerp(swan.open[0], Math.max(open, b.side > 0 ? one * 0.9 : 0), k);
    swan.open[1] = lerp(swan.open[1], Math.max(open, b.side < 0 ? one * 0.9 : 0), k);
    const raise = turning * 0.95 + shake * 0.35 * (1 + Math.sin(T * 30) * 0.4) - one * 0.25;
    const f0 = 0.12 * b.power + A * Math.cos(b.beat) + raise;
    const f1 = -0.04 + A * 0.38 * Math.cos(b.beat - 0.8) + turning * 0.25;
    // The wrist drops as the wing goes up and is flung out as it comes down.
    const f2 = -0.05 + A * 0.62 * Math.cos(b.beat - 1.5) - A * 0.18 + turning * 0.3;
    swan.flap[0] = lerp(swan.flap[0], f0, 1 - Math.exp(-26 * dt));
    swan.flap[1] = lerp(swan.flap[1], f1, 1 - Math.exp(-26 * dt));
    swan.flap[2] = lerp(swan.flap[2], f2, 1 - Math.exp(-26 * dt));
    const braking = b.flying && this.flight ? smooth(20, 4, this.flight.touch - b.s) * smooth(1, 6, b.speed) : 0;
    swan.cup = damp(swan.cup, braking * 0.5 + 0.12 * Math.sin(b.beat) * b.power, 12, dt);
    swan.legs = damp(swan.legs, legs, 3, dt);
    swan.paddle = b.flying ? b.step * Math.PI : swan.paddle + dt * (1.2 + b.speed * 7);
    swan.tail = damp(swan.tail, b.act === 'shake' && !b.flying ? Math.sin(T * 34) * 0.4 : braking * -0.5, 18, dt);

    const grow = smooth(0.1, 0.45, this.turned);
    const bob = b.flying ? -0.07 * A * Math.cos(b.beat - 0.3) : Math.sin(T * 1.3) * 0.008;
    swan.root.position.set(p.x, p.y + b.up + bob + grow * (STANDS - 0.02), p.z);
    const tipped = b.act === 'dip' && !this.asked && !b.flying ? 0.2 * smooth(1.2, 2.4, swan.lean[2]) : 0;
    swan.root.rotation.set(-b.pitch - grow * 0.4 + tipped, b.yaw, b.roll + Math.sin(T * 1.1) * 0.012, 'YXZ');
    swan.root.scale.setScalar(b.size);
    const { uGone, uGlow } = swan.uniforms;
    uGone.value = smooth(0.28, 0.74, this.turned);
    uGlow.value = 1.5 * smooth(0, 0.4, this.turned) + this.dark * (0.3 + 0.2 * this.song) * smooth(0.5, 0.2, this.turned);
    swan.mesh.visible = uGone.value < 0.999;
    swan.mesh.castShadow = uGone.value < 0.5 && this.ctx.quality !== 'low';
    swan.mirror.visible = swan.mesh.visible && p.y - level < 12;
    swan.pose();
  }

  private change(dt: number, st: GameState): void {
    const t = this.turned;
    const { level } = this.lough;
    const here = smooth(0.34, 0.84, t);
    if (this.children.length === 4)
      for (const b of this.list) {
        const c = this.children[b.n];
        const { body, light } = c;
        const { root } = body.folk;
        if (here <= 0) {
          root.visible = false;
          continue;
        }
        const yaw = b.yaw;
        if (!root.visible) {
          c.stand(b.n === 1 ? [0.52, 0.52] : null);
          v.copy(b.position);
          body.place(v, yaw);
          root.visible = true;
        }
        body.at.x = b.position.x;
        body.at.z = b.position.z;
        body.yaw = yaw;
        // They look at each other first, as if it had been a long time, and then at her.
        const other = this.list[[1, 2, 1, 2][b.n]].position;
        const mate = (this.time * 0.22 + b.n * 0.21) % 1 < 0.45;
        body.look = this.eyes[b.n] ??= new THREE.Vector3();
        if (mate) v.set(other.x, level + 0.95, other.z);
        else v.copy(st.player.position).setY(st.player.position.y + 1.5);
        body.look.lerp(v, 1 - Math.exp(-3 * dt));
        body.glad = 0.5 + 0.5 * smooth(0.8, 1, t);
        body.update(dt, this.time);
        light.uHere.value = here;
        light.uGlow.value = 0.8 + 1.1 * (1 - here) + 0.08 * Math.sin(this.time * 1.9 + b.n);
        light.uFoot.value = root.position.y;
      }
    if (t <= 0.001 || dt <= 0) return;

    // Light on the water under them, breathing.
    const glow = smooth(0, 0.35, t);
    this.halo -= dt;
    if (this.halo < 0) {
      this.halo = 0.4;
      for (const b of this.list)
        this.air.put(
          POOL,
          b.position.x,
          level + 0.035,
          b.position.z,
          0,
          0,
          0,
          1.6,
          2.1 + this.rng() * 0.3,
          glow * (0.55 + 0.45 * (1 - Math.abs(2 * t - 1))),
        );
    }
    // Most of all while it is changing, whichever way it goes.
    const middle = smooth(0.12, 0.35, t) * smooth(0.95, 0.65, t);
    const moving = clamp(Math.abs(t - this.was) / dt / 0.12);
    this.spill += dt * (4 * glow + 58 * middle * (0.25 + 0.75 * moving));
    const r = this.rng;
    while (this.spill > 1) {
      this.spill--;
      const b = this.list[Math.floor(r() * 4)];
      const a = r() * 6.28;
      const w = 0.12 + r() * 0.34;
      const x = b.position.x + Math.sin(a) * w;
      const z = b.position.z + Math.cos(a) * w;
      const y = level + 0.15 + r() * 0.95;
      const kind = r();
      if (kind < 0.5 * middle + 0.06)
        this.air.put(
          FEATHER,
          x,
          y,
          z,
          Math.sin(a) * (0.3 + r() * 0.8),
          0.5 + r() * 1.5,
          Math.cos(a) * (0.3 + r() * 0.8),
          5 + r() * 3.5,
          0.035 + r() * r() * 0.06,
          0.4 + 0.6 * middle,
        );
      else if (kind < 0.7) this.air.put(MOTE, x, y, z, 0, 0.18 + r() * 0.4, 0, 2 + r() * 2.4, 0.012 + r() * 0.016, glow);
      else {
        const far = 0.3 + r() * 1.5;
        this.air.put(
          MIST,
          b.position.x + Math.sin(a) * far,
          level + 0.1 + r() * 0.35,
          b.position.z + Math.cos(a) * far,
          Math.sin(a) * 0.35,
          0.05 + 0.12 * middle,
          Math.cos(a) * 0.35,
          4 + r() * 3,
          0.6 + r() * 0.8,
          0.5 * glow,
        );
      }
    }
  }
  private eyes: THREE.Vector3[] = [];

  /** For the camera and its album. */
  sights(each: (x: number, y: number, z: number, size: number) => void): void {
    if (!this.object.visible || this.turned > 0.4) return;
    for (const b of this.list) each(b.position.x, b.position.y + b.up + 0.3, b.position.z, b.flying ? 2.1 : 1.2);
  }

  dispose(): void {
    for (const b of this.list) b.swan.dispose();
    for (const c of this.children) c.dispose();
    this.shape.dispose();
    this.air.dispose();
    this.object.removeFromParent();
  }
}
