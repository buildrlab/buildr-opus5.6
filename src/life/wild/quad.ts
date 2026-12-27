/**
 * Four-legged movement for hoofed and pawed animals: walk, trot, canter and
 * gallop with their own footfall order, feet planted in the world, a body carried
 * above them over hills, jumps and swimming. The animal's shape comes from
 * `hoofed.ts`; this decides every bone angle, and `Crowd` draws the result.
 */
import * as THREE from 'three';
import { Spring, clamp, damp, lerp, smooth, wrapAngle, type BoneDef } from '../rig';
import type { Crowd } from './crowd';

export interface Build {
  bones: BoneDef[];
  /** Leg length against a pony's, for the size and pace of steps. */
  scale: number;
  /** Speeds (m/s) at which walk turns to trot, trot to canter, canter to gallop. */
  gaits: [number, number, number];
  /** How bouncy, and how much the back bends at a gallop. */
  bounce: number;
  flex: number;
  /** Head carriage: turn of the neck, nape and head when grazing and when flat out. */
  graze: [number, number, number];
  run: [number, number, number];
  /** How far the tail streams out at speed: about 1 for one that hangs, near 0 for a fox's. */
  tail: number;
  /** Height of the back above the middle of the body, for a rider. */
  back: number;
  /** Width of the barrel against a pony's, once its size is counted. */
  wide?: number;
}

interface Foot {
  hind: boolean;
  /** Bones: shoulder or hip, knee or stifle, (hock), fetlock. */
  b: number[];
  /** Where the hoof is planted, in the world. */
  at: THREE.Vector3;
  t: number;
  /** Fetlock in the body's level frame. */
  now: THREE.Vector3;
  vel: THREE.Vector3;
  lift: THREE.Vector3;
  liftVel: THREE.Vector3;
  liftTip: number;
  span: number;
  /** Heel-up angle of the pastern. */
  tip: number;
  home: THREE.Vector3;
  l: number[];
  a: number[];
  dur: number;
  idle: boolean;
}

/** When in the stride each foot lands: left fore, right fore, left hind, right hind. */
const WALK = [0.25, 0.75, 0, 0.5];
const TROT = [0, 0.5, 0.5, 0];
const CANTER = [0.62, 0.3, 0.3, 0];
const GALLOP = [0.52, 0.4, 0.12, 0];

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const e1 = new THREE.Euler();
const q1 = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const mRoot = new THREE.Matrix4();
const mBody = new THREE.Matrix4();
const mPart = new THREE.Matrix4();
const mInv = new THREE.Matrix4();
const mTmp = new THREE.Matrix4();

export type Ground = (x: number, z: number, y: number) => number;

/** Turns of the neck and head, eased. */
export interface Carriage {
  /** 0 head up .. 1 nose in the grass. */
  graze: number;
  /** Extra lift of the neck when something is worth looking at. */
  alert: number;
  lookYaw: number;
  lookPitch: number;
  ears: number;
  tail: number;
  jaw: number;
}

export class Quad {
  readonly at = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  size = 1;
  /** Height above the ground and rate of climb while jumping. */
  air = 0;
  rise = 0;
  /** 0 on foot .. 1 swimming, and where the water is. */
  swim = 0;
  water = -1e3;
  /** 0 four feet on the ground .. 1 up on its hind legs; and 0 .. 1 down on one knee. */
  rear = 0;
  bow = 0;
  want: Carriage = { graze: 0, alert: 0, lookYaw: 0, lookPitch: 0, ears: 0, tail: 0, jaw: 0 };
  now: Carriage = { ...this.want };
  onStep?: (foot: number, at: THREE.Vector3) => void;
  /** Level of the back, for a rider. World space. */
  readonly saddle = new THREE.Vector3();
  pitch = 0;
  roll = 0;
  /** Up and down of the back within a stride, metres; and 0..1 how much it is a trot, canter, gallop. */
  bob = 0;
  trotK = 0;
  canterK = 0;
  gallopK = 0;
  phase = 0;
  /** Time shift, so that a herd never moves as one. */
  seed = 0;
  private feet: Foot[];
  private offs = [...WALK];
  private moving = 0;
  private going = false;
  private time = 0;
  private yawRate = 0;
  /** Speeding up (above 0) or pulling up, against what its legs can do. */
  private push = new Spring(0, 1.7, 0.75);
  private lastSpeed = 0;
  private lastYaw = 0;
  private gFront = new Spring(0, 4, 1);
  private gHind = new Spring(0, 4, 1);
  private gRoll = new Spring(0, 2.5, 1);
  private id: Record<string, number> = {};
  private rest: THREE.Vector3[];
  private fresh = true;
  private low = 0;
  private wag = 0;

  constructor(readonly build: Build) {
    build.bones.forEach((b, i) => (this.id[b.name] = i));
    this.rest = build.bones.map((b) => new THREE.Vector3(...b.at));
    const foot = (n: string, s: 'L' | 'R', hind: boolean): Foot => {
      const names = hind ? ['hip', 'stifle', 'hock', 'hfet'] : ['shoulder', 'knee', 'ffet'];
      const b = names.map((k) => this.id[k + s]);
      const hoof = this.rest[this.id[(hind ? 'hhoof' : 'fhoof') + s]];
      const p = [...b.map((i) => this.rest[i]), hoof];
      const l: number[] = [];
      const a: number[] = [];
      for (let i = 0; i + 1 < p.length; i++) {
        l.push(Math.hypot(p[i + 1].y - p[i].y, p[i + 1].z - p[i].z));
        a.push(Math.atan2(p[i + 1].z - p[i].z, p[i].y - p[i + 1].y));
      }
      return {
        hind,
        b,
        at: new THREE.Vector3(),
        t: -1,
        now: p[p.length - 2].clone(),
        vel: new THREE.Vector3(),
        lift: new THREE.Vector3(),
        liftVel: new THREE.Vector3(),
        liftTip: 0,
        span: 0.4,
        tip: 0,
        home: new THREE.Vector3(hoof.x, 0, hoof.z),
        l,
        a,
        dur: 0.3,
        idle: false,
      };
    };
    this.feet = [foot('f', 'L', false), foot('f', 'R', false), foot('h', 'L', true), foot('h', 'R', true)];
  }

  place(p: THREE.Vector3, yaw: number) {
    this.at.copy(p);
    this.yaw = this.lastYaw = yaw;
    this.fresh = true;
  }

  private world(x: number, z: number, out: THREE.Vector3) {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    return out.set(this.at.x + (x * c + z * s) * this.size, 0, this.at.z + (z * c - x * s) * this.size);
  }
  private local(w: THREE.Vector3, base: number, out: THREE.Vector3) {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const x = (w.x - this.at.x) / this.size;
    const z = (w.z - this.at.z) / this.size;
    return out.set(x * c - z * s, (w.y - base) / this.size, x * s + z * c);
  }

  update(dt: number, ground: Ground) {
    if (dt <= 0) return;
    this.time += dt;
    const B = this.build;
    const size = this.size * B.scale;
    const y0 = this.at.y;
    const g = (x: number, z: number) => ground(x, z, y0);
    const v = Math.abs(this.speed);
    const dir = this.speed < 0 ? -1 : 1;
    const yr = wrapAngle(this.yaw - this.lastYaw) / dt;
    this.lastYaw = this.yaw;
    this.yawRate = this.fresh ? 0 : damp(this.yawRate, clamp(yr, -6, 6), 10, dt);
    const acc = this.fresh || dt < 1e-3 ? 0 : (this.speed - this.lastSpeed) / dt / (5.5 * Math.sqrt(size));
    this.lastSpeed = this.speed;
    const surge = clamp(this.push.step(clamp(acc, -1, 1), dt), -1, 1) * (1 - this.swim);
    const haul = Math.max(0, -surge);
    const spring = Math.max(0, surge);
    const N = this.now;
    for (const k of Object.keys(N) as (keyof Carriage)[]) N[k] = damp(N[k], this.want[k], k === 'ears' ? 9 : k === 'graze' ? 2.4 : 4, dt);

    // ---- gait
    const root = Math.sqrt(size);
    const [toTrot, toCanter, toGallop] = B.gaits;
    const trot = smooth(toTrot * 0.88, toTrot * 1.12, v);
    const canter = smooth(toCanter * 0.92, toCanter * 1.08, v);
    const gallop = smooth(toGallop * 0.92, toGallop * 1.08, v);
    this.trotK = trot * (1 - canter);
    this.canterK = canter * (1 - gallop);
    this.gallopK = gallop;
    const f = v / root;
    const freq = lerp(lerp(lerp(0.55 + 0.35 * f, 1.25 + 0.09 * f, trot), 1.45 + 0.035 * f, canter), 1.7 + 0.045 * f, gallop) / root;
    const stride = Math.max(0.2, v / freq);
    const duty = lerp(lerp(0.62, Math.min(0.44, (0.92 * size) / stride), trot), Math.min(0.34, (0.95 * size) / stride), canter);
    const off = gallop > 0.5 ? GALLOP : canter > 0.5 ? CANTER : trot > 0.5 ? TROT : WALK;
    for (let i = 0; i < 4; i++) {
      let d = off[i] - this.offs[i];
      d -= Math.round(d);
      this.offs[i] += d * (1 - Math.exp(-5 * dt));
    }
    const flying = this.air > 0.04;
    const turning = Math.abs(this.yawRate);
    const go = v > (this.going ? 0.08 : 0.16) && !flying && this.swim < 0.5;
    this.going = go;
    this.moving = damp(this.moving, go ? 1 : 0, 7, dt);
    if (go) this.phase = (this.phase + freq * dt) % 1;

    // ---- ground under the front and the back, averaged over the stride so stones do not jolt it
    const fz = this.rest[this.id.shoulderL].z;
    const hz = this.rest[this.id.hipL].z;
    const w = 0.12 + 0.05 * v;
    const under = (z: number) => {
      const a = g(this.world(0, z, v1).x, v1.z);
      const b = g(this.world(0, z + w / this.size, v1).x, v1.z);
      const c = g(this.world(0, z - w / this.size, v1).x, v1.z);
      return a * 0.4 + (a + clamp(b - a, -w, w)) * 0.3 + (a + clamp(c - a, -w, w)) * 0.3;
    };
    const hF = flying ? y0 - this.air : under(fz);
    const hH = flying ? y0 - this.air : under(hz);
    this.gFront.freq = this.gHind.freq = 3.4 + v * 0.7;
    if (this.fresh) {
      this.gFront.set(hF);
      this.gHind.set(hH);
      this.gRoll.set(0);
    }
    const climb = clamp((hF - hH) / ((fz - hz) * this.size), -0.9, 0.9) * this.speed;
    const lead = flying ? 0 : climb / (Math.PI * this.gFront.freq);
    const gf = this.gFront.step(hF + lead, dt);
    const gh = this.gHind.step(hH + lead, dt);
    const side = this.rest[this.id.shoulderL].x + 0.05;
    const gr = this.gRoll.step(
      clamp((g(this.world(side, 0, v1).x, v1.z) - g(this.world(-side, 0, v2).x, v2.z)) / (2 * side * this.size), -0.6, 0.6),
      dt,
    );
    const slope = Math.atan(clamp((gf - gh) / ((fz - hz) * this.size), -0.9, 0.9));
    // The middle of the line between them, since the body turns about its own middle.
    const mid = lerp(gh, gf, clamp(-hz / (fz - hz)));
    const swimBase = this.water - this.rest[this.id.body].y * this.size * 0.93 + 0.025 * Math.sin(this.time * 2.6);
    const rearing = this.rear * 0.78;
    const base = lerp(mid + this.air, swimBase, this.swim) - Math.sin(rearing) * hz * this.size;
    const jumpPitch = flying ? clamp(this.rise * 0.085, -0.42, 0.42) : 0;
    this.pitch = lerp(slope * 0.92 + jumpPitch, 0.2, this.swim) + rearing;
    this.roll = clamp(this.yawRate * v * 0.035, -0.24, 0.24) + Math.atan(gr) * -0.3;

    // ---- the body within the stride
    const m = this.moving * (1 - this.swim);
    const ph = this.phase * Math.PI * 2;
    const walkK = (1 - trot) * m;
    const tr = this.trotK * m * B.bounce;
    const ca = this.canterK * m * B.bounce;
    const ga = this.gallopK * m * B.bounce;
    const breath = 0.004 * Math.sin((this.time + this.seed) * (1.6 + v * 0.4));
    // Lowest in the middle of each push, highest while all four feet are off the ground.
    this.bob =
      B.scale *
      (walkK * 0.01 * Math.cos(ph * 2 + 0.8) -
        tr * 0.036 * Math.cos((ph - Math.PI * duty) * 2) -
        ca * 0.055 * Math.cos(ph - 2 * Math.PI * (0.31 + duty * 0.5)) -
        ga * 0.05 * Math.cos(ph - 2 * Math.PI * (0.27 + duty * 0.5)));
    // The hind feet land first and the forehand is high; then it rolls down onto the front feet.
    const rock = ca * 0.085 * Math.cos(ph - 0.5) + ga * 0.075 * Math.cos(ph - 0.3);
    const flex = (ca * 0.45 + ga) * B.flex * Math.cos(ph - 0.2) + (flying ? 0.12 * Math.sign(-this.rise) * B.flex * 2 : 0);
    // Reach: let the body down when a planted foot is further below than the leg is long.
    this.low = damp(this.low, 0, 5, dt);
    const drop = -Math.abs(slope) * 0.05 * B.scale - ga * 0.03 * B.scale - N.graze * 0.02 * B.scale - this.low;
    const by = this.bob + drop + breath;
    const bend = clamp(this.yawRate * 0.16, -0.32, 0.32) * this.moving + walkK * 0.03 * Math.sin(ph);

    const C = this.crowd!;
    const { rot, off: O } = C;
    rot.fill(0);
    O.fill(0);
    const I = this.id;
    const set = (n: string, x: number, y = 0, z = 0) => {
      const k = I[n];
      if (k === undefined) return;
      rot[k * 3] = x;
      rot[k * 3 + 1] = y;
      rot[k * 3 + 2] = z;
    };
    // Pulling up it sits back on its haunches; setting off they drive and the forehand comes light.
    O[I.body * 3 + 1] = by - (this.bow * 0.09 + haul * 0.065 + spring * 0.03) * B.scale;
    O[I.body * 3] = walkK * 0.012 * Math.sin(ph) * B.scale;
    set('body', -rock + this.bow * 0.27 - haul * 0.11 - spring * 0.06, 0, walkK * 0.02 * Math.sin(ph));
    set('fore', flex * 0.5, bend * 0.6);
    set('rump', -flex + haul * 0.16, -bend * 0.6);

    // ---- feet
    mRoot.compose(
      v1.set(this.at.x, base, this.at.z),
      q1.setFromEuler(e1.set(-this.pitch, this.yaw, -this.roll, 'YXZ')),
      v2.setScalar(this.size),
    );
    this.part(I.body, null, rot, O, mBody);
    let deepest = 0;
    let stepping = 0;
    for (const F of this.feet) if (F.t >= 0) stepping++;
    for (let i = 0; i < 4; i++) {
      const F = this.feet[i];
      const fl = F.l.length - 1;
      // The pastern from fetlock down to hoof, at rest.
      const pasY = F.l[fl] * Math.cos(F.a[fl]);
      const pasZ = F.l[fl] * Math.sin(F.a[fl]);
      if (this.fresh) {
        this.world(F.home.x, F.home.z, F.at);
        F.at.y = g(F.at.x, F.at.z);
        F.t = -1;
        this.local(F.at, base, F.now);
        F.now.y += pasY;
        F.now.z -= pasZ;
        F.vel.set(0, 0, 0);
      }
      const target = v3;
      let tip = 0;
      const swimming = this.swim > 0.5;
      const pawing = this.rear > 0.12 && !F.hind;
      if (flying || swimming || pawing) {
        // Jumping: forelegs tucked, hind legs trailing and then reaching for the ground. Swimming: a paddle.
        if (F.t < 0) {
          F.lift.copy(F.now);
          F.t = 0;
        }
        F.idle = false;
        if (swimming) {
          const a = this.time * (5 + v) + [0, Math.PI, Math.PI, 0][i];
          target.set(F.home.x, (0.34 + 0.12 * Math.max(0, Math.sin(a))) * B.scale, F.home.z + 0.2 * B.scale * Math.cos(a) - 0.05);
          tip = 0.7 + 0.5 * Math.sin(a);
        } else if (pawing) {
          // Up on its hind legs, striking out with one forefoot and then the other.
          const a = this.time * 7.5 + (i ? Math.PI : 0);
          target.set(
            F.home.x,
            (0.45 + 0.85 * this.rear + 0.13 * Math.sin(a)) * B.scale,
            F.home.z + (0.02 + 0.2 * Math.max(0, Math.cos(a))) * B.scale,
          );
          tip = 0.9 - 0.5 * Math.cos(a);
        } else {
          const up = smooth(-2.5, 2.5, this.rise);
          if (F.hind) target.set(F.home.x, lerp(0.3, 0.2, up) * B.scale, F.home.z + lerp(0.12, -0.42, up) * B.scale);
          else target.set(F.home.x, lerp(0.2, 0.5, up) * B.scale, F.home.z + lerp(0.34, 0.12, up) * B.scale);
          tip = F.hind ? lerp(0.3, 1, up) : lerp(0.1, 1.5, up);
        }
        F.now.lerp(target, 1 - Math.exp(-14 * dt));
        F.tip = damp(F.tip, tip, 14, dt);
        this.world(F.now.x, F.now.z + pasZ, F.at);
        F.at.y = g(F.at.x, F.at.z);
        F.vel.set(0, 0, 0);
      } else if (go || (F.t >= 0 && !F.idle)) {
        F.idle = false;
        let p = this.phase - this.offs[i];
        p -= Math.floor(p);
        if (!go) p = Math.max(p, duty);
        const land = F.home.z + (dir * duty * stride * (F.hind ? 0.46 : 0.5)) / this.size;
        if (p < duty && go) {
          if (F.t >= 0) {
            // Down: exactly where it has got to, and there it stays.
            F.t = -1;
            this.world(F.now.x, F.now.z + pasZ, F.at);
            F.at.y = g(F.at.x, F.at.z);
            this.onStep?.(i, F.at);
          }
          const u = p / duty;
          tip = smooth(0.6, 1, u) * lerp(0.5, 0.95, trot) * (dir > 0 ? 1 : 0.2);
          F.at.y = damp(F.at.y, g(F.at.x, F.at.z), 30, dt);
          this.local(F.at, base, target);
          this.pastern(target, pasY, pasZ, tip);
        } else {
          if (F.t < 0) {
            F.t = 0;
            F.lift.copy(F.now);
            F.liftVel.copy(F.vel).clampLength(0, 18);
            F.liftTip = F.tip;
          }
          const left = Math.max(0.001, (1 - p) / freq);
          F.t = clamp(F.t + ((1 - F.t) * dt) / Math.max(left + dt * 0.5, dt));
          F.span = Math.max(0.12, (1 - duty) / freq);
          const t = F.t;
          const e = t * t * (3 - 2 * t);
          const lz = land;
          const lx = F.home.x * lerp(1, 0.72, canter);
          this.world(lx + clamp(this.yawRate, -2, 2) * 0.1 * (F.hind ? -1 : 1), lz, v1);
          const gy = (g(v1.x, v1.z) - base) / this.size;
          target.set(lerp(F.lift.x, lx, e), lerp(F.lift.y, gy + pasY, e), lerp(F.lift.z, lz - pasZ, e));
          // Leaves with the ground's own speed and meets it again the same way.
          const a = t / 0.45;
          if (a < 1) target.z += ((F.liftVel.z * F.span * 0.45) / this.size) * a * (1 - a) * (1 - a);
          const b = (t - 0.62) / 0.38;
          if (b > 0) target.z += ((-this.speed * F.span * 0.38) / this.size) * b * b * (b - 1);
          const high = lerp(lerp(0.13, 0.25, trot), lerp(0.3, 0.36, gallop), canter) * (F.hind ? 0.85 : 1) * B.scale;
          target.y += high * Math.sin(Math.PI * Math.pow(t, F.hind ? 0.72 : 0.8));
          // never through a bank on the way
          this.world(target.x, target.z + pasZ, v1);
          const clear = (g(v1.x, v1.z) - base) / this.size + pasY * 0.9;
          target.y = Math.max(target.y, clear + 0.03 * Math.sin(Math.PI * t));
          const fold = lerp(0.9, F.hind ? 1.2 : 1.7, canter);
          tip = lerp(lerp(F.liftTip, fold, smooth(0, 0.35, t)), -0.12, smooth(0.5, 0.95, t));
          if (!go && t > 0.97) {
            F.t = -1;
            this.world(target.x, target.z + pasZ, F.at);
            F.at.y = g(F.at.x, F.at.z);
          }
        }
        F.vel.subVectors(target, F.now).multiplyScalar(this.size / dt);
        F.now.copy(target);
        F.tip = tip;
      } else {
        // Standing: a foot that has been left behind steps back under him, one at a time.
        this.world(
          F.home.x,
          F.home.z + (F.hind ? 0 : N.graze * 0.12 * (F.home.x > 0 ? 1 : -1) + this.bow * (F.home.x > 0 ? 0.4 : -0.1)) * B.scale,
          v1,
        );
        v1.y = g(v1.x, v1.z);
        if (F.t >= 0) {
          F.t += dt / F.dur;
          this.local(v1, base, v2);
          v2.y += pasY;
          v2.z -= pasZ;
          const e = smooth(0, 1, F.t);
          target.lerpVectors(F.lift, v2, e);
          target.y += 0.09 * B.scale * Math.sin(Math.PI * clamp(F.t));
          tip = 0.7 * Math.sin(Math.PI * clamp(F.t));
          if (F.t >= 1) {
            F.t = -1;
            F.at.copy(v1);
          }
        } else {
          if (Math.hypot(v1.x - F.at.x, v1.z - F.at.z) > (0.1 + 0.04 * turning) * size && stepping === 0) {
            F.idle = true;
            F.t = 0;
            F.lift.copy(F.now);
            F.dur = clamp(0.42 - turning * 0.08, 0.2, 0.42) * root;
            stepping++;
          }
          F.at.y = damp(F.at.y, g(F.at.x, F.at.z), 30, dt);
          this.local(F.at, base, target);
          target.y += pasY;
          target.z -= pasZ;
        }
        F.vel.set(0, 0, 0);
        F.now.copy(target);
        F.tip = damp(F.tip, tip, 14, dt);
      }
      deepest = Math.max(deepest, this.leg(F, base, rot, O));
    }
    if (!flying) this.low = Math.max(this.low, Math.min(deepest * 0.85, 0.16 * B.scale));
    this.fresh = false;

    // ---- neck, head, ears, tail
    const run = Math.max(this.gallopK, this.canterK * 0.6) * m;
    const up = N.alert * (1 - N.graze);
    const nod = walkK * 0.05 * Math.sin(ph * 2 + 0.6) + (ca + ga) * 0.13 * Math.cos(ph + 0.5);
    const G = B.graze;
    const Rn = B.run;
    // Grazing keeps the nose at the ground whichever way it slopes.
    const lift = -this.pitch * (1 - N.graze);
    const chew = N.graze * 0.03 * Math.sin((this.time + this.seed) * 2.2);
    const ly = N.lookYaw * (1 - N.graze * 0.7) + N.graze * 0.22 * Math.sin((this.time + this.seed) * 0.37);
    set(
      'neck',
      N.graze * G[0] + run * Rn[0] - up * 0.16 + nod - lift * 0.35 + rock * 0.5 - this.swim * 0.25 - haul * 0.24 + spring * 0.12,
      ly * 0.4 + bend * 0.75,
    );
    set(
      'nape',
      N.graze * G[1] + run * Rn[1] - up * 0.1 + nod * 0.5 - lift * 0.25 + chew - this.swim * 0.1 - haul * 0.1,
      ly * 0.35 + bend * 0.55,
    );
    set(
      'head',
      N.graze * G[2] + run * Rn[2] + up * 0.2 - N.lookPitch - nod - lift * 0.3 + this.swim * 0.1 + haul * 0.3 - spring * 0.06,
      ly * 0.35 + bend * 0.2,
      N.lookYaw * 0.08,
    );
    set('jaw', N.jaw * 0.35 + N.graze * 0.07 * Math.max(0, Math.sin((this.time + this.seed) * 9)));
    const tw = this.time + this.seed;
    const flick = (s: number) => Math.pow(Math.max(0, Math.sin(tw * (1.3 + s * 0.23) + s * 2)), 24) * 0.7;
    const back = clamp(-N.ears) + run * 0.5;
    set('earL', -back * 0.95 + up * 0.12, -flick(1) + 0.25 * N.graze, -back * 0.25);
    set('earR', -back * 0.95 + up * 0.12, flick(2.4) - 0.25 * N.graze, back * 0.25);
    this.wag = damp(this.wag, N.tail, 5, dt);
    const swish = Math.pow(Math.max(0, Math.sin(tw * 0.61)), 6) * Math.sin(tw * 5.5) * 0.5 * (1 - run);
    const lifted = (run * 0.5 + this.wag) * B.tail;
    set('tail0', lifted + rock * 0.4, swish * 0.3);
    set('tail1', lifted * 0.55 + Math.min(v * 0.05, 0.4) * B.tail + rock * 0.7, swish * 0.5 + 0.08 * Math.sin(tw * 1.7));
    set('tail2', lifted * 0.25 + Math.min(v * 0.04, 0.35) * B.tail + rock, swish * 0.8 + 0.1 * Math.sin(tw * 1.7 - 0.8));

    // The rider sits just behind the withers.
    this.saddle
      .copy(this.rest[I.body])
      .add(v1.set(0, B.back, 0.08 * B.scale))
      .sub(this.rest[I.body])
      .applyMatrix4(mBody)
      .applyMatrix4(mRoot);
    this.base = base;
  }
  /** Twelve points of a rope round its nose, in the world, from the top and round by its left. Only on one that is ridden. */
  halter: THREE.Vector3[] = [];
  /** Tip of the nose, in the world, when last drawn. */
  readonly nose = new THREE.Vector3();
  crowd: Crowd | null = null;
  private base = 0;
  /** Where a point of its head, given as it was modelled, has come to in the world. Good straight after `draw`. */
  onHead(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    return this.crowd!.point(this.id.head, x, y, z, out);
  }

  /** Hand the pose to the crowd. Call straight after `update`. */
  draw() {
    this.crowd!.add(v1.set(this.at.x, this.base, this.at.z), this.yaw, this.pitch, this.roll, this.size);
    const tip = this.crowd!.nose;
    this.crowd!.point(this.id.head, tip.x, tip.y, tip.z, this.nose);
    // A rope round the nose, for a rider to hold: the ring of it, then where each rein is tied.
    for (let i = 0; i < this.halter.length; i++) {
      const a = (i / 12) * Math.PI * 2;
      const s = Math.cos(a);
      this.crowd!.point(this.id.head, Math.sin(a) * 0.088, 1.352 + s * 0.078, 1.022 + s * 0.052, this.halter[i]);
    }
  }

  /** From the planted hoof to the fetlock above it, breaking over at the toe. */
  private pastern(hoof: THREE.Vector3, y: number, z: number, tip: number) {
    const toe = 0.05 * this.build.scale;
    const s = Math.sin(tip);
    const c = Math.cos(tip);
    // vector toe -> fetlock turned forward by the tip
    const fy = y;
    const fz = -z - toe;
    hoof.y += fy * c - fz * s;
    hoof.z += toe + fy * s + fz * c;
  }

  private part(bone: number, parent: THREE.Matrix4 | null, rot: Float32Array, O: Float32Array, out: THREE.Matrix4) {
    const k = bone * 3;
    const r = this.rest[bone];
    v1.set(r.x + O[k], r.y + O[k + 1], r.z + O[k + 2]);
    if (parent) v1.sub(this.rest[this.id.body]);
    out.compose(v1, q1.setFromEuler(e1.set(rot[k], rot[k + 1], rot[k + 2], 'YXZ')), one);
    if (parent) out.premultiply(parent);
    return out;
  }

  /** Bend one leg so that its fetlock is where it should be. Returns how far short it fell. */
  private leg(F: Foot, base: number, rot: Float32Array, O: Float32Array): number {
    const partId = F.hind ? this.id.rump : this.id.fore;
    this.part(partId, mBody, rot, O, mPart);
    // fetlock: level body frame -> root bone's frame -> the frame the leg hangs in
    v1.copy(F.now);
    mTmp.makeRotationFromEuler(e1.set(-this.pitch, 0, -this.roll, 'YXZ'));
    v1.applyMatrix4(mInv.copy(mTmp).invert());
    v1.applyMatrix4(mInv.copy(mPart).invert());
    const top = this.rest[F.b[0]];
    const r = this.rest[partId];
    const dx = v1.x + r.x - top.x;
    const dy = v1.y + r.y - top.y;
    const dz = v1.z + r.z - top.z;
    const splay = clamp(Math.atan2(dx, -dy), -0.5, 0.5);
    let y = -Math.hypot(dx, dy) * (dy > 0 ? -1 : 1);
    let z = dz;
    // how far the frame the leg hangs in is already turned
    const lean = -this.pitch + rot[this.id.body * 3] + rot[partId * 3];
    const ang: number[] = this.ang;
    let short = 0;
    if (F.hind) {
      // The cannon bone stands upright under load, folds forward under the belly in the air.
      const l3 = F.l[2];
      const reach = (z - (F.home.z - top.z)) / this.build.scale;
      const fold = F.t >= 0 ? Math.sin(Math.PI * clamp(F.t)) : 0;
      let can = F.a[2] + clamp(reach * 0.75, -0.55, 0.45) - fold * 0.75;
      // hock = fetlock - cannon
      let hy = y + l3 * Math.cos(can);
      let hz2 = z - l3 * Math.sin(can);
      const max = (F.l[0] + F.l[1]) * 0.985;
      let d = Math.hypot(hy, hz2);
      if (d > max) {
        // straighten the hock before giving up the ground
        const straight = Math.atan2(z, -y);
        can = lerp(can, straight, clamp((d - max) / (0.12 * this.build.scale)));
        hy = y + l3 * Math.cos(can);
        hz2 = z - l3 * Math.sin(can);
        d = Math.hypot(hy, hz2);
        if (d > max) {
          short = d - max;
          hy *= max / d;
          hz2 *= max / d;
          d = max;
        }
      }
      const [a, b] = this.two(hz2, -hy, d, F.l[0], F.l[1], 1);
      ang[0] = a;
      ang[1] = b;
      ang[2] = can;
    } else {
      const max = (F.l[0] + F.l[1]) * 0.998;
      let d = Math.hypot(y, z);
      if (d > max) {
        // The shoulder blade slides down first: it is only held on by muscle.
        const slide = Math.min(0.06 * this.build.scale, d - max);
        O[F.b[0] * 3 + 1] = -slide;
        short = d - max - slide;
        y *= max / d;
        z *= max / d;
        d = max;
      }
      const [a, b] = this.two(z, -y, d, F.l[0], F.l[1], 1);
      ang[0] = a;
      ang[1] = b;
    }
    const n = F.b.length;
    // pastern: its own angle in the world, tipping forward over the toe or curling behind
    ang[n - 1] = F.a[n - 1] - F.tip + lean;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const want = -(ang[i] - F.a[i]);
      const k = F.b[i] * 3;
      rot[k] = want - sum;
      sum = want;
      if (i === 0) {
        rot[k + 1] = splay * Math.sin(-want) * -1;
        rot[k + 2] = splay * Math.cos(want);
      }
    }
    return short;
  }
  private ang = [0, 0, 0, 0];
  private pairOut: [number, number] = [0, 0];

  /** Angles (forward of straight down) of two bones reaching to `z` ahead and `y` below, knee ahead when `bend` is 1. */
  private two(z: number, y: number, d: number, l1: number, l2: number, bend: number): [number, number] {
    const min = Math.abs(l1 - l2) + 0.004;
    const len = Math.max(d, min);
    const to = Math.atan2(z, y);
    const a = Math.acos(clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1));
    const b = Math.acos(clamp((l2 * l2 + len * len - l1 * l1) / (2 * l2 * len), -1, 1));
    this.pairOut[0] = to + a * bend;
    this.pairOut[1] = to - b * bend;
    return this.pairOut;
  }
}
