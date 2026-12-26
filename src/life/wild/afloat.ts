/** Company for a small boat: dolphins at the bow, seals that come up to look, and a basking shark. */
import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import { seaAt } from '../../core/swell';
import type { Afloat, Ctx, GameState, World } from '../../core/types';
import { clamp, damp, smooth, wrapAngle } from '../rig';
import type { BoneDef } from '../rig';
import { Clay, dolphin, seal, type Shape } from './beasts';
import { Herd } from './herds';
import type { Spray } from './spray';

const v = new THREE.Vector3();
const TAU = Math.PI * 2;
/** In more wind than this they keep below, and out of the way of anybody who is busy. */
const ROUGH = 0.5;
/** Height of the water near the boat. */
const level = { value: 0 };

/** The nearest thing in the water to the dog, for him to stare at. */
export interface Notice {
  at: THREE.Vector3;
  far: number;
}
const tell = (n: Notice, p: THREE.Vector3, st: GameState) => {
  const d = p.distanceTo(st.dog.position);
  if (d < n.far) {
    n.far = d;
    n.at.copy(p);
    n.at.y = Math.max(p.y, st.tide);
  }
};

interface Escort {
  p: THREE.Vector3;
  v: THREE.Vector3;
  yaw: number;
  beat: number;
  side: number;
  ahead: number;
  was: boolean;
  roll: number;
}

/** They find a moving boat, ride along beside its bow for a while, then have somewhere else to be. */
export class BowRiders extends Herd {
  private pod: Escort[] = [];
  private wait = 14;
  private stay = 0;
  private here = false;
  /** Asked for: they come up close by, and at once, or stay on if they are here. False if there is not the water for them, or they are leaving. */
  join(boat: Afloat, st: GameState, seconds: number): boolean {
    if (st.storm > ROUGH || this.world.heightAt(boat.position.x, boat.position.z) > st.tide - 2.2) return false;
    if (this.here) {
      if (this.stay < 0) return false;
      this.stay = Math.max(this.stay, seconds);
      return true;
    }
    this.wait = 0;
    this.near = seconds;
    return true;
  }
  /** Seconds they will stay, when they were asked. */
  private near = 0;
  constructor(
    ctx: Ctx,
    private world: World,
    rng: Rng,
    private spray: Spray,
    private notice: Notice,
  ) {
    super(ctx, dolphin(ctx.quality === 'high' ? 0.036 : 0.05), 4, rng, 'dolphin', 0.22, false);
    this.mesh.add(this.crowd.shade(level, 2.2));
    for (let i = 0; i < 4; i++)
      this.pod.push({
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        yaw: 0,
        beat: rng() * 2,
        side: (i % 2 ? 1 : -1) * (1.9 + 0.55 * i),
        ahead: 2.4 - i * 1.15,
        was: false,
        roll: 0,
      });
  }
  protected tick(dt: number, st: GameState) {
    const B = this.bone;
    const { rot } = this.crowd;
    const boat = st.player.boat ?? null;
    level.value = boat ? boat.position.y : st.tide;
    const deep = boat !== null && this.world.heightAt(boat.position.x, boat.position.z) < st.tide - 2.2;
    if (!this.here) {
      this.wait -= boat && deep && boat.speed > 0.7 && st.storm < ROUGH ? dt : 0;
      if (!boat || this.wait > 0) return;
      // Out of the deep behind her, on the quarter.
      this.here = true;
      const { near } = this;
      this.near = 0;
      this.stay = near || 34 + this.rng() * 22;
      const a = boat.yaw + Math.PI + (this.rng() - 0.5) * 1.2;
      for (const d of this.pod) {
        const off = near ? 15 : 42;
        d.p.set(boat.position.x + Math.sin(a) * off + d.side, st.tide - 2.5, boat.position.z + Math.cos(a) * off + d.ahead * 2);
        // On their way up, and not there all at once.
        if (near) d.beat = 1.2 + 0.2 * d.side;
        d.yaw = a + Math.PI;
        d.v.set(0, 0, 0);
      }
      this.ctx.events.emit('wildlife:call', { kind: 'dolphin', position: this.pod[0].p });
    }
    this.stay -= dt;
    if (st.storm > ROUGH) this.stay = Math.min(this.stay, 0);
    const going = this.stay < 0 || !boat || !deep;
    let left = 0;
    for (let i = 0; i < this.pod.length; i++) {
      const d = this.pod[i];
      if (boat && !going) {
        const s = Math.sin(boat.yaw);
        const c = Math.cos(boat.yaw);
        // Weaving a little, and round and round her when she stops.
        const idle = 1 - smooth(0.3, 0.9, boat.speed);
        const a = this.time * 0.5 + (i / 4) * TAU;
        const side = d.side + 0.5 * Math.sin(this.time * 0.6 + i * 2) + idle * (Math.sin(a) * 6 - d.side);
        const ahead = d.ahead + 1.1 * Math.sin(this.time * 0.37 + i * 1.7) + idle * (Math.cos(a) * 7 - d.ahead);
        v.set(boat.position.x + c * side + s * ahead, 0, boat.position.z - s * side + c * ahead);
      } else v.set(d.p.x + Math.sin(d.yaw + 0.25) * 20, 0, d.p.z + Math.cos(d.yaw + 0.25) * 20);
      const dx = v.x - d.p.x;
      const dz = v.z - d.p.z;
      const far = Math.hypot(dx, dz) || 1;
      const pace = Math.min(8.5, (boat && !going ? boat.speed : 0) + far * 0.9);
      const k = 1 - Math.exp(-2.2 * dt);
      d.v.x += ((dx / far) * pace - d.v.x) * k;
      d.v.z += ((dz / far) * pace - d.v.z) * k;
      d.p.x += d.v.x * dt;
      d.p.z += d.v.z * dt;
      const speed = Math.hypot(d.v.x, d.v.z);
      const turn = speed > 0.3 ? wrapAngle(Math.atan2(d.v.x, d.v.z) - d.yaw) : 0;
      d.yaw = wrapAngle(d.yaw + turn * (1 - Math.exp(-4 * dt)));
      d.roll = damp(d.roll, clamp(turn * 1.5, -0.5, 0.5) + 0.18 * Math.sin(this.time * 0.8 + i * 2.4), 3, dt);
      // Up for a breath, down for longer; the faster they come the higher they clear it.
      d.beat = (d.beat + dt / 1.55) % 2;
      const b = d.beat;
      const up = b < 0.72 ? Math.sin((b / 0.72) * Math.PI) : -Math.sin(((b - 0.72) / 1.28) * Math.PI);
      const slope = b < 0.72 ? Math.cos((b / 0.72) * Math.PI) * 1.8 : -Math.cos(((b - 0.72) / 1.28) * Math.PI);
      const high = 0.25 + 0.95 * smooth(3, 7, speed);
      const sink = going ? smooth(0, -5, this.stay) * 3 : 0;
      const sea = seaAt(this.world, d.p.x, d.p.z, st);
      d.p.y = sea - 0.32 + (up > 0 ? up * high : up * 0.75) - sink;
      const over = d.p.y > sea - 0.14;
      if (over !== d.was) {
        d.was = over;
        this.spray.splash(d.p, sea, over ? 1 : 1.4);
        if (over) this.spray.puff(d.p.x + Math.sin(d.yaw) * 0.35, sea + 0.35, d.p.z + Math.cos(d.yaw) * 0.35, 0, 1.6, 0, 0.22, 0.6, 0.35);
      }
      const pitch = Math.atan2(slope * (up > 0 ? high : 0.75) * 1.5, Math.max(2.5, speed));
      const beat = this.time * (5 + speed * 0.5) + i;
      rot.fill(0);
      rot[B.head] = -pitch * 0.2;
      rot[B.rear] = 0.17 * Math.sin(beat) - pitch * 0.25;
      rot[B.tail] = 0.3 * Math.sin(beat - 0.9) - pitch * 0.25;
      this.crowd.add(d.p, d.yaw, pitch, d.roll, 1 - 0.07 * i);
      if (!going) tell(this.notice, d.p, st);
      if (going && (!boat || d.p.distanceToSquared(boat.position) > 45 * 45 || this.stay < -9)) left++;
    }
    this.call(dt, this.pod[0].p, 40, 6, 15);
    if (left === this.pod.length) {
      this.here = false;
      this.wait = 45 + this.rng() * 50;
    }
  }
}

interface Peeper {
  p: THREE.Vector3;
  yaw: number;
  t: number;
  up: number;
  for: number;
}

/** Heads like wet stones, that turn to follow her and go under without a sound. */
export class Peepers extends Herd {
  private all: Peeper[] = [];
  constructor(
    ctx: Ctx,
    private world: World,
    rng: Rng,
    private notice: Notice,
  ) {
    super(ctx, seal(ctx.quality === 'high' ? 0.036 : 0.048), 3, rng, 'seal', 0.45, false);
    for (let i = 0; i < 3; i++) this.all.push({ p: new THREE.Vector3(), yaw: 0, t: 5 + i * 6, up: 0, for: 0 });
  }
  protected tick(dt: number, st: GameState) {
    const B = this.bone;
    const { rot } = this.crowd;
    const boat = st.player.boat ?? null;
    for (let i = 0; i < 3; i++) {
      const s = this.all[i];
      s.t -= dt;
      if (s.for === 0) {
        if (s.t > 0 || !boat || st.storm > ROUGH) continue;
        // Off to one side and a bit ahead, where she and the dog will both see it.
        const a = boat.yaw + (this.rng() < 0.5 ? 1 : -1) * (0.5 + this.rng() * 1.3);
        const r = 9 + this.rng() * 9;
        s.p.set(boat.position.x + Math.sin(a) * r, 0, boat.position.z + Math.cos(a) * r);
        s.t = 2;
        if (this.world.heightAt(s.p.x, s.p.z) > st.tide - 1.6) continue;
        s.for = s.t = 7 + this.rng() * 7;
        s.yaw = a + Math.PI;
      }
      const near = boat ? s.p.distanceTo(boat.position) : 99;
      if (near < 3.6) s.t = Math.min(s.t, 0.5);
      s.up = damp(s.up, s.t > 0 && boat ? 1 : 0, 1.9, dt);
      if (s.t < 0 && s.up < 0.03) {
        s.for = 0;
        s.t = 8 + this.rng() * 14;
        continue;
      }
      if (boat)
        s.yaw = wrapAngle(
          s.yaw + wrapAngle(Math.atan2(boat.position.x - s.p.x, boat.position.z - s.p.z) - s.yaw) * (1 - Math.exp(-2 * dt)),
        );
      // Upright in the water like a bottle, chin level.
      s.p.y = seaAt(this.world, s.p.x, s.p.z, st) - 0.62 - (1 - s.up) * 1.1 + 0.05 * Math.sin(this.time * 1.4 + i * 2);
      rot.fill(0);
      const pitch = -(0.35 + 0.75 * s.up);
      rot[B.head] = 0.85 * s.up;
      rot[B.chest] = 0.12 * s.up;
      rot[B.head + 1] = 0.35 * Math.sin(this.time * 0.7 + i * 2.2);
      this.crowd.add(s.p, s.yaw, -pitch, 0, 1.05);
      if (s.up > 0.5) tell(this.notice, s.p, st);
    }
  }
}

/** The second biggest fish there is, 7.5 m of it, and it only eats plankton. */
function baskingShark(cell: number): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0, 0] },
    { name: 'head', parent: 'body', at: [0, 0, 1.7] },
    { name: 'jaw', parent: 'head', at: [0, -0.1, 2.0] },
    { name: 'fin', parent: 'body', at: [0, 0.6, -0.3] },
    { name: 'rear', parent: 'body', at: [0, 0, -1.2] },
    { name: 'stock', parent: 'rear', at: [0, 0.02, -2.4] },
    { name: 'tail', parent: 'stock', at: [0, 0.05, -3.3] },
    { name: 'finL', parent: 'body', at: [0.5, -0.35, 1.1] },
    { name: 'finR', parent: 'body', at: [-0.5, -0.35, 1.1] },
  ];
  const c = new Clay(bones);
  c.add('body', [0, 0, 1.1], [0, 0, -0.7], 0.72, 0.7, 0.2, { soft: 0.35 });
  c.add('head', [0, 0, 1.6], [0, 0.08, 2.6], 0.7, 0.42, 0.25, { soft: 0.3 });
  c.add('head', [0, 0.16, 2.7], [0, 0.24, 3.25], 0.3, 0.13, 0.2, { soft: 0.1 });
  c.add('jaw', [0, -0.3, 2.0], [0, -0.3, 2.75], 0.42, 0.3, 0.08, { squash: [{ n: [0, 1, 0], s: 0.5 }] });
  c.add('rear', [0, 0, -1.1], [0, 0.02, -2.4], 0.64, 0.33, 0.2, { soft: 0.3 });
  c.add('stock', [0, 0.02, -2.4], [0, 0.05, -3.3], 0.32, 0.15, 0.1, { soft: 0.2, squash: [{ n: [0, 1, 0], s: 0.85 }] });
  // Tail like a tall crescent, dorsal fin like a sail.
  c.add('tail', [0, 0.1, -3.35], [0, 1.2, -4.1], 0.3, 0.12, 0.08, { squash: [{ n: [1, 0, 0], s: 0.24 }] });
  c.add('tail', [0, 0.0, -3.35], [0, -0.62, -3.75], 0.26, 0.11, 0.08, { squash: [{ n: [1, 0, 0], s: 0.26 }] });
  c.add('fin', [0, 0.62, -0.15], [0, 1.42, -0.72], 0.44, 0.13, 0.08, { squash: [{ n: [1, 0, 0], s: 0.2 }] });
  c.add('stock', [0, 0.3, -2.3], [0, 0.48, -2.55], 0.14, 0.06, 0.05, { squash: [{ n: [1, 0, 0], s: 0.35 }] });
  c.pair('finL', [0.5, -0.35, 1.1], [1.55, -0.72, 0.35], 0.36, 0.14, 0.1, { squash: [{ n: [0.3, 0.95, 0], s: 0.25 }] });
  const back = new THREE.Color(0x4b4a44);
  const pale = new THREE.Color(0x8d8a7e);
  const dark = new THREE.Color(0x24241f);
  const gum = new THREE.Color(0xe7ddcf);
  return c.build(
    [
      [-1.8, -1.15, -4.4],
      [1.8, 1.75, 3.5],
    ],
    cell,
    (x, y, z, n, b, o) => {
      o.copy(back).lerp(pale, smooth(0.1, -0.7, n.y) * 0.7);
      const blot = Math.sin(x * 5 + z * 2.3) * Math.sin(z * 3.1 - y * 4.7) + 0.5 * Math.sin(z * 7.3 + x * 9);
      o.lerp(blot > 0 ? pale : dark, Math.min(0.32, Math.abs(blot) * 0.3));
      // Five gill slits that nearly meet above and below.
      if (z > 1.02 && z < 1.9 && Math.abs(x) > 0.18 && b !== 'finL' && b !== 'finR') {
        const g = Math.abs((((z - 1.02) / 0.176) % 1) - 0.5);
        o.lerp(dark, 0.85 * smooth(0.24, 0.08, g));
      }
      if (b === 'jaw' && n.y > 0.35) o.copy(gum);
      if (b === 'fin' && y > 1.3) o.lerp(dark, 0.4);
    },
    [{ at: [0.3, 0.2, 2.62], r: 0.045 }],
  );
}

/** Slow and enormous. It comes the other way, slides past close enough to touch, and is gone. */
export class Shark extends Herd {
  private p = new THREE.Vector3();
  private yaw = 0;
  private wait = 24;
  private closest = 99;
  private here = false;
  private age = 0;
  private side = 1;
  private under = false;
  private y = -5;
  private passed = false;
  private wake = 0;
  constructor(
    ctx: Ctx,
    private world: World,
    rng: Rng,
    private spray: Spray,
    private notice: Notice,
  ) {
    super(ctx, baskingShark(ctx.quality === 'high' ? 0.085 : 0.12), 1, rng, 'shark', 0.5, false);
    this.mesh.add(this.crowd.shade(level, 4.5));
  }
  protected tick(dt: number, st: GameState) {
    const boat = st.player.boat ?? null;
    const floor = (x: number, z: number) => this.world.heightAt(x, z);
    if (!this.here) {
      if (!boat || st.storm > ROUGH) return;
      this.wait -= dt;
      if (this.wait > 0) return;
      this.wait = 2;
      const a = boat.yaw + (this.rng() - 0.5) * 1.6;
      const r = 40;
      for (const k of [0.4, 0.7, 1])
        if (floor(boat.position.x + Math.sin(a) * r * k, boat.position.z + Math.cos(a) * r * k) > st.tide - 3.2) return;
      this.p.set(boat.position.x + Math.sin(a) * r, 0, boat.position.z + Math.cos(a) * r);
      this.yaw = a + Math.PI;
      this.side = this.rng() < 0.5 ? 1 : -1;
      this.under = !this.under;
      this.passed = false;
      this.closest = 99;
      this.here = true;
      this.age = 0;
      this.y = -5;
    }
    this.age += dt;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    let near = 99;
    if (boat) {
      const dx = boat.position.x - this.p.x;
      const dz = boat.position.z - this.p.z;
      near = Math.hypot(dx, dz);
      this.closest = Math.min(this.closest, near);
      const along = dx * s + dz * c;
      if (along < 1) this.passed = true;
      if (!this.passed) {
        // Aims a little to one side of her, or straight beneath.
        const off = this.under ? 0 : this.side * 3.4;
        const t = near / Math.max(0.6, 1.15 + boat.speed);
        const tx = dx + Math.sin(boat.yaw) * boat.speed * t * 0.8 + c * off;
        const tz = dz + Math.cos(boat.yaw) * boat.speed * t * 0.8 - s * off;
        this.yaw = wrapAngle(this.yaw + clamp(wrapAngle(Math.atan2(tx, tz) - this.yaw), -0.16, 0.16) * dt);
      } else this.yaw = wrapAngle(this.yaw + this.side * 0.05 * dt);
    }
    const speed = 1.15;
    this.p.x += s * speed * dt;
    this.p.z += c * speed * dt;
    const ahead = floor(this.p.x + s * 6, this.p.z + c * 6);
    const done = this.age > 90 || !boat || ahead > st.tide - 2.6 || (this.passed && near > 26) || near > 52;
    // Fin and tail tip out of the water; deep enough to clear the boat when it goes below.
    const duck = this.under ? 1 - smooth(5, 11, near) : 0;
    const want = done ? -6 : -0.78 - duck * 1.75;
    this.y += clamp((want - this.y) * 0.8, -0.8, 0.45) * dt * (done ? 1.6 : 1);
    if (done && this.y < -4.6) {
      this.here = false;
      // If the boat turned away before they met, it soon tries again.
      this.wait = this.closest < 13 ? 70 + this.rng() * 60 : 8;
      return;
    }
    const { rot } = this.crowd;
    const B = this.bone;
    const w = this.time * 1.5;
    rot.fill(0);
    rot[B.head + 1] = -0.06 * Math.sin(w + 0.7);
    rot[B.rear + 1] = 0.12 * Math.sin(w);
    rot[B.stock + 1] = 0.22 * Math.sin(w - 0.8);
    rot[B.tail + 1] = 0.3 * Math.sin(w - 1.5);
    // Mouth wide open, sieving as it goes.
    rot[B.jaw] = 0.62 * smooth(0.2, 0.8, Math.sin(this.time * 0.22) * 0.5 + 0.7);
    rot[B.finL + 2] = 0.05 * Math.sin(this.time * 0.9);
    rot[B.finR + 2] = -rot[B.finL + 2];
    const sea = seaAt(this.world, this.p.x, this.p.z, st);
    this.p.y = sea + this.y;
    const pitch = clamp((want - this.y) * 0.12, -0.3, 0.2);
    this.crowd.add(this.p, this.yaw, pitch, 0.04 * Math.sin(this.time * 0.4), 1);
    if (this.y > -1.1 && (this.wake -= dt) < 0) {
      this.wake = 0.28;
      this.spray.puff(this.p.x - s * 0.5, sea + 0.04, this.p.z - c * 0.5, -s * 0.2, 0.02, -c * 0.2, 0.4, 2.2, 0.22, true);
      this.spray.puff(this.p.x - s * 3.9, sea + 0.04, this.p.z - c * 3.9, 0, 0.02, 0, 0.35, 1.8, 0.2, true);
    }
    if (this.y > -3) tell(this.notice, this.p, st);
  }
}
