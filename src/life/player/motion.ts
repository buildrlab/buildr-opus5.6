/** The keeper's body: planted feet, carried hips, cloth and a swinging lantern. */
import { easyThumb, fullLength } from './hand';
import * as THREE from 'three';
import type { Afloat, Cycling, Ctx, GameState, PlayerGesture, Mood } from '../../core/types';
import { seaAt } from '../../core/swell';
import { waterAt } from '../../core/water';
import { BREEZE } from '../breeze';
import { BEND, SOAK } from './fabric';
import { DrumPlay, STOOL, type DrumKit } from './drumming';
import { Hands, type Grasp } from './held';
import { heardBy, lasting, scoreOf, type Score } from './acting';
import { Gaze, sightTo } from './eyes';
import type { Heed } from './heed';
import { Idling } from './idling';
import type { Sign } from '../people/manner';
import { HERSELF, Talk } from '../people/talk';
import { grip, Hold } from './figure';
import { Feeling } from './mood';
import { Spring, aim, clamp, damp, lerp, reach, smooth, swingTo, wrapAngle } from '../rig';
import type { Quad } from '../wild/quad';
import { type Capsule, type Cloth } from '../cloth';
import { AT, BallPlay } from './ball';
import { wingPoint, type KeeperModel } from './model';

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const v5 = new THREE.Vector3();
const v6 = new THREE.Vector3();
const side = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const q4 = new THREE.Quaternion();
const qHold = new THREE.Quaternion();
const qHips = new THREE.Quaternion();
const qSpine = new THREE.Quaternion();
const qChest = new THREE.Quaternion();
const qNeck = new THREE.Quaternion();
const qHead = new THREE.Quaternion();
const qGrip = new THREE.Quaternion();
const qClasp = new THREE.Quaternion();
/** Moves in which `sport` says nothing about what the hands are at. */
const HANDS_FREE: ReadonlySet<string> = new Set(['bowl', 'vault', 'dance', 'show', 'palm']);
/** With a rod in them, or swinging. */
const HANDS_SHUT: ReadonlySet<string> = new Set(['fish', 'dance', 'cheer', 'rue']);
const qHeld = new THREE.Quaternion();
const qArm = new THREE.Quaternion();
const qFore = new THREE.Quaternion();
const e1 = new THREE.Euler();
const mat = new THREE.Matrix4();
const A0 = new THREE.Vector3();
const A1 = new THREE.Vector3();
const A2 = new THREE.Vector3();
const A3 = new THREE.Vector3();

/** Body targets, all eased. Hands are in body space: x left, y up, z forward. */
const REST = {
  drop: 0,
  hipZ: 0,
  lean: 0,
  curve: 0,
  twist: 0,
  headPitch: 0,
  headYaw: 0,
  kneel: 0,
  lx: 0.24,
  ly: 0.8,
  lz: 0.06,
  lw: 0,
  rx: -0.29,
  ry: 1.0,
  rz: 0.33,
  rw: 1,
  /** 0 lantern in the hand, 1 hooked on the belt. */
  hook: 0,
  fly: 0,
  swim: 0,
  air: 0,
  splay: 0,
  /** On a pony's back. */
  astride: 0,
  /** On a bench. */
  sit: 0,
  /** At the oars. */
  row: 0,
  /** On the bicycle. */
  cycle: 0,
  /** Swaying to the music, side to side. */
  swing: 0,
};
type Pose = typeof REST;
const HOME = new THREE.Quaternion();
const KEYS = Object.keys(REST) as (keyof Pose)[];

/** Height of the hips above the ground on a bench 45 cm high. */
const SEAT = 0.585;
/** How high her hips are on her feet. */
const STANDING = 0.93;

interface Foot {
  side: 1 | -1;
  at: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  tip: number;
  /** Ankle in body space as last shown, and how fast it was moving there. */
  ank: THREE.Vector3;
  vel: THREE.Vector3;
  pitch: number;
  /** Rolled to lie on ground that falls to one side. */
  roll: number;
  /** How far the sole is tilted to the hill. */
  lie: number;
  /** Ankle and pitch at the moment the foot left the ground. */
  lift: THREE.Vector3;
  liftVel: THREE.Vector3;
  liftPitch: number;
  /** Seconds this swing takes. */
  span: number;
  striding: boolean;
  /** Leftover from changing between ways of moving, eased away. */
  err: THREE.Vector3;
  errPitch: number;
  way: number;
  /** Seconds of travel between touchdown and passing under the hips, and how wide it lands. */
  landAhead: number;
  hx: number;
  /** Which way the sole points, in the world. It stays put while the foot is down. */
  face: number;
  /** Left so far behind that the leg cannot reach it. */
  spent: boolean;
}

/**
 * How a leg comes through in the air: thigh forward of straight down, and knee bend, in
 * degrees, from toe-off to touchdown. Heel up behind, knee through, then reach.
 */
const SWING_AT = [0, 0.2, 0.42, 0.66, 0.86, 1];
const WALK_THIGH = [-14, -2, 16, 27, 25, 21];
const WALK_KNEE = [32, 58, 60, 34, 8, 5];
const JOG_THIGH = [-23, -15, 14, 40, 37, 27];
const JOG_KNEE = [18, 62, 98, 80, 36, 18];
const DASH_THIGH = [-27, -17, 24, 60, 50, 30];
const DASH_KNEE = [16, 76, 124, 102, 42, 18];

/** Smooth curve through values at SWING_AT. */
function along(vals: number[], t: number): number {
  let i = 0;
  while (i < SWING_AT.length - 2 && t > SWING_AT[i + 1]) i++;
  const T = SWING_AT;
  const slope = (k: number) => {
    const a = Math.max(0, k - 1);
    const b = Math.min(T.length - 1, k + 1);
    return (vals[b] - vals[a]) / (T[b] - T[a]);
  };
  const h = T[i + 1] - T[i];
  const u = clamp((t - T[i]) / h);
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * vals[i] + (u3 - 2 * u2 + u) * h * slope(i) + (3 * u2 - 2 * u3) * vals[i + 1] + (u3 - u2) * h * slope(i + 1)
  );
}
const THIGH = 0.406;
const SHIN = 0.388;
/** As long as a leg gets while it is walked on. */
const LEG = 0.782;

/** The free hand turned so its fingers point along `f`, palm along `p`. At rest it hangs: fingers down, palm back. */
function handTurned(f: THREE.Vector3, p: THREE.Vector3): THREE.Quaternion {
  const y = f.clone().normalize().negate();
  const z = p.clone().addScaledVector(y, -p.dot(y)).normalize().negate();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
}
const turned = (a: number, b: number, c: number, x: number, y: number, z: number) =>
  handTurned(new THREE.Vector3(a, b, c), new THREE.Vector3(x, y, z));
/** Where her free hand goes for each thing she may mean, how it is turned, and how open it is. */
const TELL: Record<Sign, readonly [x: number, y: number, z: number, turn: THREE.Quaternion, open: number]> = {
  no: [0.1, 1.05, 0.33, turned(0.1, 0.05, 0.9, 0, -1, 0.15), 0.92],
  you: [0.14, 1.07, 0.4, turned(-0.05, 0.2, 1, -0.7, 0.8, 0), 0.8],
  me: [0.05, 1.2, 0.19, turned(-1, 0.3, 0.12, 0, 0, -1), 0.75],
  there: [0.42, 1.13, 0.3, turned(0.75, 0.14, 0.65, -0.4, -0.35, 0.7), 0.75],
  count: [0.18, 1.19, 0.27, turned(-0.15, 1, 0.12, -0.75, 0, -0.65), 1],
  wide: [0.27, 1.1, 0.27, turned(0.35, 0.2, 1, -0.75, 0.7, 0.1), 0.85],
  small: [0.12, 1.15, 0.31, turned(-0.45, 0.55, 0.75, -0.8, 0.1, -0.35), 0.2],
  ask: [0.23, 1.04, 0.31, turned(0.3, 0.2, 1, -0.7, 0.9, 0.1), 0.85],
  grave: [0.03, 0.98, 0.21, turned(-0.85, -0.25, 0.3, 0, -0.2, -0.9), 0.5],
  'so-so': [0.2, 1.06, 0.33, turned(0.1, 0.08, 1, 0, -1, 0), 0.8],
  yes: [0.19, 1.0, 0.29, turned(-0.2, 0.1, 1, -1, 0.4, 0), 0.55],
  beat: [0.19, 1.0, 0.29, turned(-0.2, 0.1, 1, -1, 0.4, 0), 0.55],
};
/** Flat over the brow, and two fingers up to the lips. */
const SHADE = handTurned(new THREE.Vector3(-1, 0.12, 0.12), new THREE.Vector3(0, -1, -0.25));
/** In behind her neck, palm to it. */
const NAPE = handTurned(new THREE.Vector3(-0.9, 0.3, -0.12), new THREE.Vector3(-0.25, 0, 1));
const FIFE = handTurned(new THREE.Vector3(-0.28, 0.9, -0.3), new THREE.Vector3(0, 0, -1));
/** Over the grips of the bicycle. */
const BAR_L = handTurned(new THREE.Vector3(0.45, -0.4, 0.8), new THREE.Vector3(-0.25, -0.9, -0.3));
const BAR_R = handTurned(new THREE.Vector3(-0.45, -0.4, 0.8), new THREE.Vector3(0.25, -0.9, -0.3));
const RAD = Math.PI / 180;

/** Seconds that a feeling stays on her face once nobody is talking. */
const LASTS = 7;

export class KeeperMotion {
  private want: Pose = { ...REST };
  private now: Pose = { ...REST };
  private springs: Record<string, Spring> = {};
  private feet: Foot[];
  private phase = 0;
  private speed = 0;
  private yaw = 0;
  private yawRate = 0;
  private moving = 0;
  private time = 0;
  private gy = new Spring(0, 13, 1);
  private land = new Spring(0, 3.1, 0.55);
  private wasAir = false;
  private fallV = 0;
  private gesture: PlayerGesture = 'none';
  private gestureT = 0;
  private lean = new Spring(0, 2, 0.62);
  /** How far she sinks into a hard stop or a sharp turn. */
  private brace = new Spring(0, 2.6, 0.7);
  /** Rain falling out of a bright sky, 0..1. */
  shower = 0;
  /** How out of breath she is, 0..1. */
  puffed = 0;
  private lungs = 0;
  /** Where she is in this breath: 0 as it starts out, 0.5 as the next comes in. */
  get breath() {
    return (this.lungs / (Math.PI * 2) + 0.75) % 1;
  }
  private swingX = new Spring(0, 1.35, 0.13);
  private swingZ = new Spring(0, 1.35, 0.13);
  /** The bag on its strap: fore and aft, out from her side, and up and down. */
  private slungX = new Spring(0, 1.5, 0.22);
  private slungZ = new Spring(0, 1.7, 0.25);
  private slungY = new Spring(0, 3.4, 0.4);
  private slungAt = new THREE.Vector3();
  private slungV = new THREE.Vector3();
  private lastHand = new THREE.Vector3();
  private handV = new THREE.Vector3();
  private headY = new Spring(0, 1.6, 0.9);
  private headX = new Spring(0, 1.6, 0.9);
  private placed = false;
  /**
   * The body has weight and the controls have none: it follows the point being steered on a
   * stiff spring, so it gathers pace, pulls up over a step or two and takes its corners wide.
   * It never goes anywhere that point has not been, so it cannot run into a wall.
   */
  private bodyAt = new THREE.Vector3();
  private bodyV = new THREE.Vector3();
  private heft = 0;
  private yawV = 0;
  /** Which way she means to go, against the way she is facing. */
  private ahead = 0;
  /** 0..1, pulling up hard. */
  private halt = 0;
  /** Which leg she is resting on, -1..1, and seconds until she changes. */
  private rest1 = 0;
  private restTo = 1;
  /** Where each foot has been set down since she stopped, against where it would stand to attention. */
  private stance = [0, 0, 0, 0];
  readonly idling = new Idling();
  /** 1 in the week by day, when she has no lantern with her. */
  private bare = 0;
  /** 1 once she has let the lantern down to arm's length. */
  private arm = 0;
  private restT = 4;
  private lastPos = new THREE.Vector3();
  private paddle = 0;
  private wingOpen = new Spring(0, 1.7, 0.5);
  private caps: Capsule[] = [];
  private capeCaps: Capsule[] = [];
  private hipBase: THREE.Vector3;
  private bones: Record<string, THREE.Bone> = {};
  private rest: Record<string, THREE.Vector3> = {};
  private armU: number;
  private armF: number;
  private off: () => void;
  /** Football and hurling, laid over the walk. */
  private ball: BallPlay;
  dispose() {
    this.off();
    this.ball.dispose();
    this.held.dispose();
  }
  readonly flameWorld = new THREE.Vector3();
  /** Set each frame by the owner. */
  readonly dogHead = new THREE.Vector3();
  private accel = new THREE.Vector3();
  private lastVel = new THREE.Vector3();
  private flick = 0;
  private carry = 0;
  riding = false;
  /** A stick to throw, set by the owner: in the hand, how far back, and seconds since it was let go or -1. */
  holding = false;
  /** A pole in the free hand: how high it is held, 0..1, or below 0 for none. */
  pole = -1;
  charge = 0;
  toss = -1;
  /** The pony underneath, set by the owner. */
  pony: Quad | null = null;
  private wasOn = false;
  /** Where the body still is, against where it is going, while climbing on or off. */
  private from = new THREE.Vector3();
  private climb = 1;
  private saddle = new THREE.Vector3();
  readonly seat = new THREE.Vector3();
  private wet = 0;

  constructor(
    readonly model: KeeperModel,
    private ctx: Ctx,
  ) {
    for (const k of KEYS) this.springs[k] = new Spring(REST[k], k === 'lw' || k === 'rw' ? 2.4 : /^[lr][xyz]$/.test(k) ? 2.6 : 2.0, 0.95);
    const rig = model.rig;
    this.gaze = model.gaze;
    // Hers are heavy enough already, and somebody seated is nearly always below them.
    this.gaze.follow = 0.3;
    for (const n of rig.names) {
      this.bones[n] = rig.get(n);
      this.rest[n] = rig.rest[rig.id(n)];
    }
    this.armU = this.rest.armL.distanceTo(this.rest.elbowL);
    this.armF = this.rest.elbowL.distanceTo(this.rest.handL);
    this.hipBase = this.rest.hips.clone();
    const foot = (s: 1 | -1): Foot => ({
      side: s,
      at: new THREE.Vector3(),
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      t: -1,
      dur: 0.28,
      tip: 0,
      ank: new THREE.Vector3(0.098 * s, 0.095, -0.025),
      vel: new THREE.Vector3(),
      pitch: 0,
      roll: 0,
      lie: 0,
      lift: new THREE.Vector3(),
      liftVel: new THREE.Vector3(),
      liftPitch: 0,
      span: 0.4,
      striding: false,
      err: new THREE.Vector3(),
      errPitch: 0,
      way: 0,
      landAhead: 0,
      hx: 0.08 * s,
      face: 0,
      spent: false,
    });
    this.feet = [foot(1), foot(-1)];
    const cap = (list: Capsule[], ra: number, rb: number) => {
      const c = { a: new THREE.Vector3(), b: new THREE.Vector3(), ra, rb };
      list.push(c);
      return c;
    };
    for (let i = 0; i < 4; i++) this.caps.push(cap(model.skirt.capsules, i < 2 ? 0.116 : 0.09, i < 2 ? 0.09 : 0.072));
    // What she sits on: without it the back of the coat falls through her as she runs.
    this.caps.push(cap(model.skirt.capsules, 0.118, 0.118));
    this.capeCaps.push(cap(model.cape.capsules, 0.155, 0.142)); // trunk
    this.capeCaps.push(cap(model.cape.capsules, 0.081, 0.081)); // shoulders
    this.capeCaps.push(cap(model.cape.capsules, 0.081, 0.069)); // upper arms
    this.capeCaps.push(cap(model.cape.capsules, 0.081, 0.069));
    this.capeCaps.push(cap(model.cape.capsules, 0.15, 0.17)); // hips
    // Settle into step with the footfalls the core announces.
    this.off = ctx.events.on('player:step', () => {
      const err = this.phase - Math.round(this.phase * 2) / 2;
      this.phase = (this.phase - err * 0.35 + 1) % 1;
    });
    this.ball = new BallPlay(model.root, ctx.quality !== 'low', (position) => ctx.events.emit('gaa:solo', { position }));
    this.held = new Hands(model.root);
    model.cape.shape = 0.012;
    model.skirt.shape = 0.03;
  }

  private ballLocal = (w: THREE.Vector3, out: THREE.Vector3) => this.toLocal(w, out);
  private ballWorld = (l: THREE.Vector3, out: THREE.Vector3) => this.toWorld(l, out);
  private ballGround = (x: number, z: number) => this.ground(x, z);

  private ground(x: number, z: number): number {
    return this.groundFn(x, z, this.floorY);
  }
  groundFn: (x: number, z: number, near: number) => number = (x, z) => this.ctx.world!.heightAt(x, z);
  private floorY = 0;

  private toWorld(l: THREE.Vector3, out: THREE.Vector3) {
    const p = this.model.root.position;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const x = l.x;
    const z = l.z;
    return out.set(p.x + x * c + z * s, p.y + l.y, p.z - x * s + z * c);
  }
  private toLocal(w: THREE.Vector3, out: THREE.Vector3) {
    const p = this.model.root.position;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const x = w.x - p.x;
    const z = w.z - p.z;
    return out.set(x * c - z * s, w.y - p.y, x * s + z * c);
  }

  /** Something alive worth a look, and how far off it is. */
  readonly sight = new THREE.Vector3();
  sightFar = Infinity;
  /** Where the camera is, for when she has her picture taken. */
  readonly lens = new THREE.Vector3();
  /** Whoever is talking to her has all her attention. */
  readonly voice = new THREE.Vector3();
  listening = false;
  /** Her own words, when it is her turn. */
  readonly talk = new Talk();
  private heard = 0;
  private glanceT = 1;
  private glance: 'ahead' | 'dog' | 'beast' | 'heed' = 'ahead';
  /** Set by the owner, who knows what goes on about her. */
  heed: Heed | null = null;
  private glanceN = 0;
  private lookW = 0;
  private lookY = 0;
  /** How much of a look up or down the head takes on itself. */
  private get dip() {
    return lerp(0.8, 1.1, smooth(0.05, 0.3, this.lookX));
  }
  private lookX = 0;
  private gaze: Gaze;
  private joy = 0;
  private readonly feeling = new Feeling(0.37);
  /** What she has been told to feel, and how much; otherwise it follows from where she is. */
  private asked: Mood | null = null;
  private much = 1;
  private lasts = 0;
  /** Until something else is felt, or the talk has been over for a while. */
  feel(mood: Mood, strength = 1): void {
    this.asked = mood;
    this.much = strength;
    this.lasts = LASTS;
  }
  /** Says it, with everything that goes with it. */
  say(text: string, rnd: () => number): void {
    const score = scoreOf(text);
    this.talk.start(HERSELF, text, rnd, score?.still ? 0 : 0.7);
    this.feeling.act(score, lasting(text));
  }
  /** Somebody else says it to her. */
  hear(text: string): void {
    const score = heardBy(text)?.her;
    if (score) this.act(score, lasting(text));
    else this.feeling.listen();
  }
  act(score: Score, seconds = 1): void {
    this.lasts = LASTS;
    this.feeling.act(score, seconds);
  }
  /** She has found him, and nobody has come yet. Set by the owner. */
  bereft = false;
  /** 0..1, how nearly the ones hunting her have her. Set by the owner. */
  hunted = 0;
  private feels(dt: number, st: GameState): void {
    const P = st.player;
    const F = this.feeling;
    if (this.listening || this.talk.on) this.lasts = LASTS;
    else if ((this.lasts -= dt) < 0) this.asked = null;
    if (F.acting) {
      if (this.lasts < 0) F.act(null);
      const { x, z } = this.lens;
      const to = this.listening ? Math.atan2(this.voice.x - P.position.x, this.voice.z - P.position.z) : P.yaw;
      F.lens = wrapAngle(Math.atan2(x - P.position.x, z - P.position.z) - to);
    }
    if (this.asked) F.set(this.asked, this.much);
    else if (P.gesture === 'table') F.set('worried', 0.8);
    else if (P.gesture === 'led') F.set('shut', 0.85);
    else if (st.lockup) F.set('worried', 0.65);
    else if (st.hiding || P.crouch !== undefined) F.set('afraid', 0.45 + 0.55 * this.hunted);
    else if (this.bereft) F.set('grieving', 0.75);
    else F.set(null);
  }
  /** Holding up the camera, 0..1. */
  private snapW = 0;
  /** The boat under her, if there is one. */
  private boat: Afloat | null = null;
  private bike: Cycling | null = null;
  private rowPitch = 0;
  /** Looking over the rail at a lobster pot: which side of her it is on, and seconds left. */
  private catchSide = 0;
  private catchT = 0;
  private catchW = 0;
  private strokes = 0;
  private wasPhase = 0;
  readonly drumming = new DrumPlay();
  private readonly held: Hands;
  /** What her hands are on, in her own space. */
  private readonly grasp: Grasp = { at: new THREE.Vector3(), along: new THREE.Vector3(1, 0, 0), strain: 0 };
  /** 0..1, up on the balls of her feet so as not to be heard. */
  private tiptoe = 0;
  /** The drum and tipper, while they are lent to her. */
  kit: DrumKit | null = null;
  /** Beats a second. Set by the owner. */
  pace = 0;
  private beats = 0;
  /** Toes lifted, falling with each beat of the session. Set by the owner. */
  tap = 0;

  /** A pot has come up beside the boat, at `at` in the world. */
  hauled(at: THREE.Vector3) {
    if (!this.boat) return;
    v1.copy(at);
    this.model.root.worldToLocal(v1);
    this.catchSide = v1.x > 0 ? 1 : -1;
    this.catchT = 6.5;
  }

  /** Where the keeper's attention is: the way ahead, Bosun, or an animal near by. */
  private attend(dt: number, st: GameState, busy: boolean) {
    const M = this.model;
    const dogFar = this.dogHead.distanceTo(this.lastPos);
    this.glanceT -= dt;
    if (this.glanceT < 0) {
      const n = this.glanceN++;
      const beast = this.sightFar < 26;
      // Not beside a dead man.
      const heeds = !!this.heed && this.heed.far < Infinity && !this.bereft;
      if (this.glance !== 'ahead') this.glance = 'ahead';
      else if (heeds && (n % 4 === 1 || (!beast && dogFar > 9))) this.glance = 'heed';
      else if (beast && (n % 4 !== 2 || dogFar > 9)) this.glance = 'beast';
      else if (dogFar < 9) this.glance = 'dog';
      const r = Math.sin(n * 12.9898) * 43758.5453;
      this.glanceT = (this.glance === 'ahead' ? 1.6 : 1.3) + 2.4 * (r - Math.floor(r));
    }
    if (this.heed?.called) {
      this.heed.called = false;
      if (!this.bereft && this.heed.far < Infinity) {
        this.glance = 'heed';
        this.glanceT = 2.2;
      }
    }
    if (this.glance === 'heed' && !((this.heed?.far ?? Infinity) < Infinity)) this.glance = 'ahead';
    if (this.idling.kind === 'dog') this.glance = 'dog';
    let on = 0;
    let y = 0;
    let x = 0;
    const posing = !!st.player.posing;
    const { eyes } = st.player;
    const hears = this.listening && !posing && !eyes;
    if (eyes || hears || ((this.glance !== 'ahead' || posing) && !busy && !st.cinematic)) {
      const t = this.toLocal(
        eyes ??
          (hears
            ? this.voice
            : posing
              ? this.lens
              : this.glance === 'dog'
                ? this.dogHead
                : this.glance === 'heed' && this.heed
                  ? this.heed.at
                  : this.sight),
        v3,
      );
      y = Math.atan2(t.x, t.z);
      // From where her eyes are: lower in a chair than on her feet.
      x = -Math.atan2(t.y - lerp(1.58, 1.58 - STANDING + SEAT, this.now.sit), Math.hypot(t.x, t.z));
      // Not over the shoulder: that far round, the way ahead matters more.
      on = eyes ? 1 - smooth(1.9, 2.4, Math.abs(y)) : 1 - smooth(1.5, 1.9, Math.abs(y));
    }
    this.feels(dt, st);
    const F = this.feeling;
    F.step(dt, this.talk.stress);
    this.gaze.haste = F.haste;
    const averted = hears || F.acting ? 1 : 0;
    this.lookW = damp(this.lookW, on, 5, dt);
    // Somebody she dares not take her eyes off is worth a stiff neck.
    const far = eyes ? 1.35 : 1.15;
    if (on > 0) {
      this.lookY = damp(this.lookY, clamp(y + 0.55 * averted * F.turn * Math.sign(F.left), -far, far), 7, dt);
      this.lookX = damp(this.lookX, clamp(x + F.weight * F.now.bow + 0.4 * averted * F.turn * Math.max(0, F.below), -0.5, 0.85), 7, dt);
    }
    // Eyes get there first; at rest they wander a little.
    const dart = Math.floor(this.time * 0.9);
    // On a face they go from one eye to the other and to the mouth, and now and then away to the dog for a moment.
    const leap = Math.floor(this.time * 1.4 + 0.4 * Math.sin(this.time * 0.9));
    const spot =
      hears && !F.acting && Math.abs(F.left) + Math.abs(F.below) < 0.05
        ? Math.floor(Math.abs(Math.sin(leap * 12.9898) * 43758.5453) % 9)
        : -1;
    if (spot === 8 && dogFar < 5) {
      const d = this.toLocal(this.dogHead, v3);
      const to = Math.atan2(d.x, d.z);
      if (Math.abs(to) < 1.2) {
        y = lerp(y, to, 0.75);
        x = 0.3;
      }
    } else if (spot >= 0) {
      y += spot < 3 ? 0.08 : spot < 6 ? -0.08 : 0;
      if (spot > 5) x += 0.06 * smooth(0.35, 0.1, x);
    }
    let ey = on > 0 ? y - this.lookY * this.lookW * 0.8 : 0.16 * Math.sin(dart * 2.4) * (dart % 3 ? 1 : 0);
    // Down to somebody lower than she is, the whole head goes; up, the eyes do the last of it.
    let ex = on > 0 ? x - this.lookX * this.lookW * this.dip : 0.08 * Math.sin(dart * 4.1);
    if (hears && on > 0 && (spot !== 8 || dogFar >= 5)) {
      // Into the eyes of whoever it is, one and then the other, and now and then the mouth.
      const to = sightTo(M.rig.get('head'), this.voice, v3);
      const near = Math.max(to.z, 0.5);
      ey = to.x + (spot < 0 ? 0 : spot < 3 ? 0.032 : spot < 6 ? -0.032 : 0) / near;
      ex = to.y + (spot > 5 ? 0.055 : 0) / near;
    }
    if (eyes && on > 0) {
      const to = sightTo(M.rig.get('head'), eyes, v3);
      ey = to.x;
      ex = to.y;
    }
    const glad = st.player.drum
      ? this.drumming.joy
      : st.player.gesture === 'pet' || st.player.riding
        ? 1
        : on > 0
          ? eyes
            ? 0
            : hears
              ? 0.35 + 0.45 * smooth(-0.2, 0.5, Math.sin(this.time * 0.8))
              : 0.75
          : 0;
    const { talk } = this;
    if (!hears) talk.stop();
    talk.step(dt);
    const M1 = talk.manner;
    this.heard = damp(this.heard, hears && !talk.on ? 1 : 0, 4, dt);
    this.joy = damp(this.joy, glad, 4, dt);
    const blow = this.atFace === FIFE ? this.faceW : 0;
    const open = Math.max(talk.open, F.weight * F.now.open);
    M.lips.morphTargetInfluences![0] =
      clamp(F.smile(0.3 + 0.7 * this.joy) * (1 - 0.5 * talk.open) + 0.3 * talk.wide + 0.4 * M1.warm) * (1 - blow);
    // A word or two of her own, unheard: yes, and is that so.
    M.lips.morphTargetInfluences![1] =
      open * (1 - talk.round) +
      0.3 * this.heard * smooth(0.9, 1, Math.sin(this.time * 1.1)) * Math.abs(Math.sin(this.time * 9)) * (1 - blow);
    M.lips.morphTargetInfluences![2] = Math.max(blow, talk.open * talk.round);
    const up = clamp(
      0.1 * this.joy +
        0.3 * this.heard * smooth(0.5, 1, Math.sin(this.time * 0.53 + 1)) +
        0.4 * this.halt * (1 - F.weight) +
        M1.brow +
        F.lift,
    );
    // Drawn together against a gale, or when she is blown.
    const knit = clamp((st.storm * (1 - st.shelter) - 0.4) * 1.4 + (this.puffed - 0.5) * 0.7) * (1 - this.joy) + M1.frown;
    const brows = M.brows.morphTargetInfluences!;
    brows[0] = up;
    brows[1] = Math.max(Math.min(1, knit), F.knit);
    F.wear(M.feel, open);
    this.gaze.lid = F.weight * F.now.lid;
    this.gaze.held = F.shut;
    this.gaze.narrow = Math.max(F.weight * F.now.squint, this.wince);
    this.gaze.update(dt, this.time, ey + averted * F.left, ex + averted * F.below, F.smile(this.joy), posing ? 0.75 : 0);
  }

  update(dt: number, st: GameState) {
    const P = st.player;
    const M = this.model;
    this.time += dt;
    const jump = !this.placed || this.lastPos.distanceToSquared(P.position) > 9;
    this.lastPos.copy(P.position);
    const boat = P.boat ?? null;
    this.boat = boat;
    const bike = (this.bike = P.bike ?? null);
    const yaw = boat ? boat.yaw + Math.PI : bike ? bike.yaw : P.yaw;
    const foot = P.mode === 'walk' && !this.pony && !boat && !bike && !P.play && !P.drum && !P.riding;
    this.heft = jump ? 0 : foot ? Math.min(1, this.heft + dt * 5) : Math.max(0, this.heft - dt * 9);
    const before = this.yaw;
    if (jump || !foot) {
      this.yaw = jump ? yaw : before + wrapAngle(yaw - before) * (1 - Math.exp(-dt * 30 - (1 - this.heft) * 4));
      this.yawV = 0;
    } else {
      const w = 15;
      this.yawV += (wrapAngle(yaw - before) * w * w - 1.8 * w * this.yawV) * dt;
      this.yaw = wrapAngle(before + this.yawV * dt);
    }
    this.ahead = wrapAngle(yaw - this.yaw);
    this.yawRate = jump ? 0 : damp(this.yawRate, wrapAngle(this.yaw - before) / Math.max(dt, 1e-3), 18, dt);
    if (this.heft <= 0) {
      this.bodyAt.copy(P.position);
      this.bodyV.set(P.velocity.x, 0, P.velocity.z);
    } else {
      // Exact for a critically damped spring, so a slow frame cannot shake it.
      const w = 21;
      const k = Math.exp(-w * dt);
      for (const a of ['x', 'z'] as const) {
        const off = this.bodyAt[a] - P.position[a];
        const vel = this.bodyV[a] + w * off;
        this.bodyAt[a] = P.position[a] + (off + vel * dt) * k;
        this.bodyV[a] = (this.bodyV[a] - w * vel * dt) * k;
      }
    }
    const h = smooth(0, 1, this.heft);
    const vx = lerp(P.velocity.x, this.bodyV.x, h);
    const vz = lerp(P.velocity.z, this.bodyV.z, h);
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const fwdV = vx * s + vz * c;
    const sideV = vx * c - vz * s;
    const v = Math.hypot(vx, vz);
    this.speed = v;
    v1.set(vx, P.velocity.y, vz);
    A1.copy(v1);
    v1.sub(this.lastVel).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 25);
    this.lastVel.copy(A1);
    this.accel.lerp(v1, 1 - Math.exp(-11 * dt));
    const accF = this.accel.x * s + this.accel.z * c;
    this.halt = damp(this.halt, foot && P.grounded ? smooth(5, 22, -accF) : 0, accF < -5 ? 16 : 5, dt);

    if (P.gesture !== this.gesture) {
      this.gesture = P.gesture;
      this.gestureT = 0;
    }
    this.gestureT += dt;
    const { grasp } = P;
    if (grasp) {
      this.toLocal(grasp.at, this.grasp.at);
      this.toLocal(v1.copy(grasp.at).add(grasp.along), this.grasp.along).sub(this.grasp.at).normalize();
      this.grasp.strain = damp(this.grasp.strain, grasp.strain, 9, dt);
    } else this.grasp.strain = 0;
    this.held.update(dt, this.gesture, this.gestureT, grasp ? this.grasp : null, P.meet);
    this.tiptoe = damp(this.tiptoe, this.gesture === 'creep' ? 1 : 0, 6, dt);

    const glide = P.mode === 'glide' && !boat;
    const swim = P.mode === 'swim' && !boat;
    const air = !P.grounded && !glide && !swim && !this.pony && !boat && !bike;
    if (air) {
      this.fallV = Math.min(this.fallV, P.velocity.y);
      this.wasAir = true;
    } else if (this.wasAir) {
      this.wasAir = false;
      if (P.grounded) this.land.v -= clamp(-this.fallV * 0.32 - 0.25, 0.1, 3.2);
      this.fallV = 0;
    }
    const squash = this.land.step(0, dt);

    this.drumming.update(dt, P.drum ?? null, this.kit);
    this.beats += this.pace * dt;
    this.ball.update(dt, P.play ?? null, {
      toLocal: this.ballLocal,
      toWorld: this.ballWorld,
      ground: this.ballGround,
      speed: v,
      phase: this.phase,
    });
    const free =
      foot &&
      P.grounded &&
      v < 0.15 &&
      Math.abs(this.yawRate) < 0.3 &&
      P.gesture === 'none' &&
      P.shield < 0.02 &&
      !P.drum &&
      !P.camera &&
      !P.posing &&
      !this.ball.on &&
      !this.holding &&
      !this.listening &&
      this.pole < 0 &&
      this.gusty < 0.1 &&
      !st.cinematic;
    this.idling.grave = !!st.grave;
    this.idling.wind = st.storm * (1 - st.shelter * 0.8);
    this.idling.sun = smooth(0.24, 0.32, st.dayTime) * smooth(0.78, 0.7, st.dayTime) * (1 - st.storm);
    this.idling.step(dt, free, this.puffed, this.dogHead.distanceTo(P.position), P.flame > 0.3);
    const day = smooth(0.24, 0.3, st.dayTime) * smooth(0.8, 0.74, st.dayTime);
    this.arm = damp(this.arm, free ? day : 0, free ? 0.8 : 5, dt);
    this.bare = damp(this.bare, st.week && P.flame < 0.02 ? 1 : 0, 6, dt);
    this.choose(st, air, glide, swim);
    this.snapW = damp(this.snapW, P.camera && !air && !glide && !swim && !this.pony && !this.ball.on ? 1 : 0, 9, dt);
    M.camera.visible = this.snapW > 0.35;
    if (M.camera.visible) {
      M.camera.position.set(0, 1.525, 0.285);
      M.camera.rotation.x = 0.02 * Math.sin(this.time * 1.1);
      M.camera.scale.setScalar(smooth(0.35, 0.7, this.snapW));
    }
    for (const k of KEYS) this.now[k] = this.springs[k].step(this.want[k], dt * (k === 'air' ? 2.2 : 1));
    if (jump)
      for (const k of KEYS) {
        this.springs[k].set(this.want[k]);
        this.now[k] = this.want[k];
      }
    const N = this.now;
    // Always a copy: the seat of a boat or a bicycle is not hers to move.
    const base = boat
      ? A0.copy(boat.position)
      : bike
        ? A0.copy(bike.position)
        : P.drum
          ? A0.copy(P.drum.seat).setY(P.drum.seat.y - STOOL)
          : A0.copy(P.position);
    this.floorY = P.position.y;
    if (h > 0 && !boat && !bike) {
      base.x = lerp(base.x, this.bodyAt.x, h);
      base.z = lerp(base.z, this.bodyAt.z, h);
      // As high as the ground she is really over.
      if (P.grounded) base.y += clamp(this.ground(base.x, base.z) - this.ground(P.position.x, P.position.z), -0.6, 0.6);
    }
    if (jump) this.gy.set(base.y);
    // Follow the ground exactly in height, but round off steps.
    const y = air || glide || swim || boat || bike ? (this.gy.set(base.y), base.y) : this.gy.step(base.y, dt);
    const on = this.pony !== null || boat !== null || bike !== null;
    if (on !== this.wasOn) {
      this.wasOn = on;
      this.climb = 0;
      this.from.subVectors(M.root.position, base);
      if (this.from.length() > 4) this.from.set(0, 0, 0);
    }
    this.climb = Math.min(1, this.climb + dt / (on ? 0.85 : 0.6));
    const left = 1 - smooth(0, 1, this.climb);
    M.root.position.set(base.x, y, base.z).addScaledVector(this.from, left);
    M.root.position.y += Math.sin(Math.PI * this.climb) * (on ? 0.16 : 0.1);
    // Diving in goal the whole of her goes over, from the boots.
    M.root.rotation.set(0, this.yaw, P.play?.lean ?? 0, 'YXZ');
    if (bike) M.root.quaternion.copy(bike.quaternion);
    if (boat) M.root.quaternion.copy(boat.quaternion).multiply(q1.setFromAxisAngle(Y, Math.PI));
    M.root.updateMatrixWorld();
    if (jump) {
      for (const f of this.feet) {
        this.toWorld(v1.set(0.1 * f.side, 0, 0), f.at);
        f.at.y = this.ground(f.at.x, f.at.z);
        f.t = -1;
        f.face = this.yaw;
      }
    }
    this.fwdV = fwdV;
    this.sideV = sideV;
    this.gait(dt, fwdV, sideV, v, air || glide || swim || on);
    this.body(dt, st, fwdV, accF, squash, N);
    this.hang(dt, st, jump);
    this.placed = true;
  }

  // ---- what to do with the body ----------------------------------------------

  private choose(st: GameState, air: boolean, glide: boolean, swim: boolean) {
    const W = this.want;
    const P = st.player;
    Object.assign(W, REST);
    this.gusty = 0;
    const t = this.gestureT;
    const breathe = Math.sin(this.time * 1.7);
    if (P.boat) {
      const Q = P.boat;
      if (Q.phase < this.wasPhase - 0.4) this.strokes++;
      this.wasPhase = Q.phase;
      W.row = W.hook = 1;
      W.curve = 0.06;
      // She rows with her back to where she is going, so every few strokes she looks round.
      const round = this.strokes % 4 === 2 && Q.effort > 0.1 ? smooth(0.42, 0.55, Q.phase) * (1 - smooth(0.88, 1, Q.phase)) : 0;
      const way = this.strokes % 8 === 2 ? 1 : -1;
      W.headYaw = round * way * 1.15;
      W.twist = round * way * 0.35;
      if (Q.effort > 0.25) this.catchT = Math.min(this.catchT, 0);
      if (this.catchW > 0.01) {
        W.headYaw = this.catchSide * 0.62;
        W.twist = this.catchSide * 0.5;
        W.headPitch = 0.42;
        W.curve = 0.2;
        return;
      }
      // Eyes on the horizon, dipping a little with the back, and a nod as the hands go away.
      W.headPitch = this.rowPitch * 0.2 + 0.1 * smooth(0.45, 0.6, Q.phase) * (1 - smooth(0.7, 0.95, Q.phase)) * clamp(Q.effort * 2);
      return;
    }
    if (P.bike) {
      const Q = P.bike;
      W.cycle = W.hook = 1;
      W.lw = W.rw = 1;
      W.curve = 0.13 + 0.05 * Q.effort + 0.1 * Q.jolt;
      // Eyes on the road ahead, into the bend, and level whatever the bicycle is doing.
      W.headPitch = Q.nod ?? -0.1 - 0.12 * Q.effort - 0.2 * Q.jolt;
      W.headYaw = Q.look;
      W.twist = Q.look * 0.25;
      return;
    }
    if (P.drum) {
      // At first she watches her hands; when it goes well she looks up at the others and sways.
      const { joy } = this.drumming;
      W.sit = W.hook = 1;
      W.lw = W.rw = 1;
      W.curve = 0.16 - 0.08 * joy;
      W.headPitch = lerp(0.42, 0.02, joy) + 0.05 * joy * Math.cos(this.beats * Math.PI * 2);
      W.headYaw = lerp(0.3, 0.55 * Math.sin(this.time * 0.5), smooth(0.25, 0.8, joy));
      W.swing = joy * 0.075 * Math.sin(this.beats * Math.PI);
      W.twist = -W.swing * 0.6;
      return;
    }
    const wind = st.storm * (1 - st.shelter * 0.8);
    // Into the wind: hunch, one hand up at the hood.
    W.curve = 0.05 + wind * 0.14 + st.gust * wind * 0.12;
    W.ry += breathe * 0.006;
    if (P.shield > 0.02) {
      const k = P.shield;
      W.rx = lerp(W.rx, -0.055, k);
      W.ry = lerp(W.ry, 1.12, k);
      W.rz = lerp(W.rz, 0.26, k);
      W.lx = lerp(0.24, 0.1, k);
      W.ly = lerp(0.8, 1.0, k);
      W.lz = lerp(0.06, 0.36, k);
      W.lw = k;
      W.curve += 0.34 * k;
      W.headPitch = 0.22 * k;
      // Over the flame from the hips, not down on her knees.
      W.drop = 0.018 * k;
      W.lean += 0.1 * k;
    }
    if (P.crouch) {
      // Down on her hunkers, back level, chin up to see over the grass; her hands go ahead of her as she creeps.
      const k = P.crouch;
      const go = this.moving;
      const reach = Math.sin(this.phase * Math.PI * 2) * go;
      W.drop = 0.36 * k;
      W.lean = 0.62 * k;
      W.curve += 0.34 * k;
      W.headPitch = -0.62 * k;
      W.rx = lerp(W.rx, -0.2, k);
      W.ry = lerp(W.ry, 0.5 + 0.05 * reach, k);
      W.rz = lerp(W.rz, 0.42 + 0.12 * reach, k);
      W.lw = k;
      W.lx = lerp(W.lx, 0.2, k);
      W.ly = lerp(W.ly, 0.5 - 0.05 * reach, k);
      W.lz = lerp(W.lz, 0.42 - 0.12 * reach, k);
    }
    if (air) {
      W.air = 1;
      W.lw = 0.8;
      W.lx = 0.5;
      W.ly = 1.3;
      W.lz = 0.05;
      W.rx = -0.42;
      W.ry = 1.22;
      W.rz = 0.26;
    }
    if (this.ball.on) {
      const { pose } = this.ball;
      W.hook = 1;
      W.rw = 0;
      W.curve = 0.05 + wind * 0.08 + pose[AT.curve];
      W.headPitch = pose[AT.nod];
      W.headYaw = pose[AT.look];
      return;
    }
    if (P.camera) {
      W.hook = 1;
      W.rw = 0;
    }
    if (this.pony) {
      W.astride = 1;
      W.hook = 1;
      W.lw = W.rw = 1;
      W.curve = 0.05 + wind * 0.08;
      return;
    }
    if (swim) {
      W.swim = 1;
      W.hook = 1;
      W.lw = W.rw = 1;
      return;
    }
    if (glide) {
      W.fly = 1;
      W.hook = 1;
      W.lw = W.rw = 1;
      return;
    }
    switch (this.gesture) {
      case 'kindle':
        W.kneel = 0.55;
        W.lean = 0.3;
        W.curve = 0.35;
        W.rx = -0.1;
        W.ry = 0.86 + 0.015 * breathe;
        W.rz = 0.52;
        W.lw = 1;
        W.lx = 0.13;
        W.ly = 0.86;
        W.lz = 0.5;
        W.headPitch = 0.3;
        break;
      case 'pet':
        W.kneel = 1;
        W.lean = 0.16;
        W.curve = 0.26;
        W.headPitch = 0.3;
        W.headYaw = 0.1;
        W.rx = -0.36;
        W.ry = 0.62;
        W.rz = 0.16;
        this.toLocal(this.dogHead, v1);
        if (v1.length() < 1.6) {
          const stroke = Math.sin(t * 3.4);
          W.lw = smooth(0.15, 0.6, t);
          W.lx = clamp(v1.x + 0.035 + 0.02 * Math.cos(t * 3.4), -0.2, 0.4);
          W.ly = v1.y + 0.115 + 0.012 * stroke;
          W.lz = clamp(v1.z - 0.02 - stroke * 0.055, 0.2, 0.75);
        }
        break;
      case 'read':
        W.lw = 1;
        W.lx = 0.045;
        W.ly = 1.2;
        W.lz = 0.33;
        W.rx = -0.2;
        W.ry = 1.16;
        W.rz = 0.3;
        W.headPitch = 0.42;
        W.curve = 0.16;
        break;
      case 'ring': {
        const hit = smooth(0.28, 0.42, t) * (1 - smooth(0.6, 1.3, t));
        const up = smooth(0, 0.26, t) * (1 - smooth(0.28, 0.42, t));
        W.lw = 1;
        W.lx = lerp(lerp(0.26, 0.3, up), 0.07, hit);
        W.ly = lerp(lerp(1.0, 1.62, up), 1.22, hit);
        W.lz = lerp(lerp(0.2, 0.05, up), 0.52, hit);
        W.twist = 0.35 * up - 0.25 * hit;
        W.lean = 0.1 * hit;
        break;
      }
      case 'turn': {
        W.hook = 1;
        const a = this.time * 0.9;
        W.lw = 1;
        W.lx = 0.2 + 0.03 * Math.cos(a);
        W.ly = 1.16 + 0.05 * Math.sin(a);
        W.lz = 0.44;
        W.rx = -0.2 + 0.03 * Math.cos(a);
        W.ry = 1.16 - 0.05 * Math.sin(a);
        W.rz = 0.44;
        W.lean = 0.12;
        W.drop = 0.03;
        W.splay = 0.05;
        break;
      }
      case 'lookout':
        W.lw = 1;
        W.lx = 0.13;
        W.ly = 1.575;
        W.lz = 0.13;
        W.headPitch = -0.08;
        W.headYaw = 0.3 * Math.sin(this.time * 0.35);
        W.curve = -0.05;
        break;
      case 'sit':
        if (this.boat) break;
        W.sit = 1;
        W.hook = 1;
        W.lw = W.rw = 1;
        W.lx = 0.085;
        W.ly = 0.7 + 0.004 * breathe;
        W.lz = 0.29;
        W.rx = -0.075;
        W.ry = 0.715 + 0.004 * breathe;
        W.rz = 0.3;
        W.curve = 0.1;
        W.headYaw = 0.5 * Math.sin(this.time * 0.23) + 0.2 * Math.sin(this.time * 0.61);
        W.headPitch = -0.03;
        break;
      case 'kneel':
        W.kneel = W.hook = 1;
        W.lean = 0.3;
        W.curve = 0.36;
        W.headPitch = 0.42;
        W.headYaw = -0.12 + 0.12 * Math.sin(this.time * 0.6);
        break;
      case 'meet':
        W.hook = 1;
        W.lean = P.meet?.lean ?? 0;
        break;
      case 'offer':
        W.hook = 1;
        W.lean = 0.05;
        break;
      case 'creep':
        W.hook = 1;
        W.drop = 0.045;
        W.lean = 0.14;
        W.curve = 0.16;
        W.headPitch = -0.05;
        break;
      case 'lift': {
        // The knees do it: down to it, and up with it.
        const { strain } = this.grasp;
        W.hook = 1;
        W.drop = 0.2 - 0.11 * strain;
        W.splay = 0.07;
        W.lean = 0.2 - 0.12 * strain;
        W.hipZ = -0.05;
        W.curve = 0.12;
        W.headPitch = 0.12;
        break;
      }
      case 'pull':
        W.hook = 1;
        if (P.grasp) {
          // All her weight goes back against it, and for a low one she gets down to it.
          const { at, strain } = this.grasp;
          const low = clamp((1.2 - at.y) / 0.5);
          W.lean = -0.06 - 0.2 * strain + 0.42 * low;
          W.hipZ = -0.05 * strain - 0.08 * low;
          W.drop = 0.03 + 0.06 * strain + 0.13 * low;
          W.curve = 0.04 + 0.2 * low;
          W.headPitch = clamp(1.05 * (1.42 - at.y), -0.35, 0.55);
          W.headYaw = clamp(Math.atan2(at.x, Math.max(at.z, 0.2)), -0.5, 0.5);
          break;
        }
        W.lean = -0.13;
        W.headPitch = 0.3;
        break;
      case 'stone':
        W.kneel = W.hook = 1;
        W.lean = 0.12;
        W.curve = 0.2;
        W.headPitch = 0.5;
        break;
      case 'table':
        W.sit = W.hook = 1;
        W.lean = 0.2;
        W.curve = 0.22;
        // At whoever is asking, and down at her hands when it is a hard one.
        W.headPitch = 0.02 + 0.3 * smooth(0.75, 0.95, Math.sin(this.time * 0.53));
        break;
      case 'led':
        W.hook = 1;
        W.curve = 0.17;
        W.headPitch = 0.34;
        break;
      case 'whistle': {
        const k = smooth(0, 0.22, t);
        W.lw = k;
        W.lx = 0.062;
        W.ly = 1.412;
        W.lz = 0.128;
        W.headPitch = -0.16;
        W.curve = -0.09;
        break;
      }
    }
    if (this.pole >= 0 && (this.gesture === 'none' || !this.gesture)) {
      const k = this.pole;
      W.lw = 1;
      W.lx = lerp(0.32, 0.36, k);
      W.ly = lerp(0.92, 1.8, k);
      W.lz = lerp(0.3, 0.2, k);
      W.headPitch -= 0.3 * smooth(0.35, 1, k);
      for (const a of ['lx', 'ly', 'lz'] as const) this.springs[a].freq = 5;
    }
    if (this.holding && this.gesture === 'none') {
      // Something in the free hand: carried low, drawn back, and over.
      const c = this.charge;
      const s = this.toss;
      const over = s < 0 ? 0 : smooth(0, 0.16, s);
      const down = s < 0 ? 0 : smooth(0.2, 0.6, s);
      const back = s < 0 ? c : Math.max(c, 0.5);
      W.lw = 1 - 0.6 * down;
      W.lx = lerp(lerp(0.29, 0.36, back), lerp(0.2, 0.02, down), over);
      W.ly = lerp(lerp(0.98, 1.66, back), lerp(1.72, 0.96, down), over);
      W.lz = lerp(lerp(0.2, -0.24, back), lerp(0.5, 0.42, down), over);
      W.twist = lerp(0.55 * back, -0.4 * (1 - down), over);
      W.lean = lerp(-0.08 * back, 0.2 * (1 - down), over);
    }
    for (const k of ['lx', 'ly', 'lz', 'twist', 'lean'] as const)
      this.springs[k].freq = this.toss >= 0 ? 7 : k === 'twist' || k === 'lean' ? 2 : 2.6;
    if (P.posing && this.gesture === 'none' && this.speed < 0.4) {
      // Waves, and now and then lets the arm rest.
      const k = smooth(0.0, 0.25, Math.sin(this.time * 0.9)) * 0.9 + 0.1;
      W.lw = k;
      W.lx = 0.34 + 0.09 * Math.sin(this.time * 9);
      W.ly = 1.66;
      W.lz = 0.16;
      W.headPitch -= 0.04;
    }
    // Stooping into a strong headwind
    if (this.gesture === 'none' && wind > 0.35 && this.speed < 0.4 && P.shield < 0.1 && !this.listening) {
      const k = smooth(0.35, 0.8, wind) * smooth(0.45, 0.9, st.gust);
      W.lw = this.gusty = k;
      W.lx = 0.13;
      W.ly = 1.545;
      W.lz = 0.17;
      W.headPitch += 0.15 * k;
    }
    // By day, and standing a while, the lantern goes down to the length of her arm.
    if (this.arm > 0.001 && P.shield < 0.02) {
      W.rx = lerp(W.rx, -0.3, this.arm);
      W.ry = lerp(W.ry, 0.85, this.arm);
      W.rz = lerp(W.rz, 0.12, this.arm);
    }
    this.idling.apply(W);
    this.tell(W);
    // In the week nobody carries a lantern in daylight. It stays at the house, and the arm is her own.
    if (this.bare > 0.001 && W.hook === 0) {
      W.hook = this.bare;
      W.rw *= 1 - this.bare;
      W.rw = Math.max(W.rw, this.idling.right);
    }
  }

  private told = new THREE.Quaternion();
  /** Her free hand and her back, while she speaks. */
  private tell(W: Pose) {
    const { manner, stress } = this.talk;
    W.lean += 0.5 * manner.lean;
    W.curve += 0.5 * manner.lean + 0.03 * stress;
    // Grief and fear sit on the back; anger leans at whoever it is.
    const { weight, now } = this.feeling;
    W.curve += weight * (0.1 * now.grieve + 0.04 * now.draw);
    W.lean += weight * 0.04 * Math.max(0, now.knit - 0.5);
    const { sign, since } = manner;
    if (!sign || this.speed > 0.3) return;
    const drop = 0.03 * smooth(0, 0.12, since) * smooth(0.5, 0.15, since) + 0.016 * stress;
    const [x, y, z, turn] = TELL[sign];
    this.told.copy(turn);
    W.lw = 1;
    W.lx = x + (sign === 'no' || sign === 'wide' ? 0.13 * smooth(-0.1, 0.3, since) : 0);
    W.ly = y - drop;
    W.lz = z;
  }

  // ---- feet --------------------------------------------------------------------

  private gait(dt: number, fwdV: number, sideV: number, v: number, off: boolean) {
    // Pulling up, the last steps are for getting both feet under her, not for going anywhere.
    const go = v > (this.going ? (this.halt > 0.25 ? 1.5 : 0.12) : 0.3 + 2 * this.halt) && !off;
    this.moving = damp(this.moving, go ? 1 : 0, 11, dt);
    const run = smooth(2.2, 3.4, v);
    this.runK = run;
    this.dashK = smooth(4.4, 7.4, v);
    // Same stride the core counts footsteps by, so sound and sole agree.
    const freq = lerp(0.5 + v * lerp(0.42, 0.72, this.tiptoe), v / (2.3 + v * 0.26), run);
    // How far a planted foot travels under the body: long walking steps, brief running ones.
    const contact = lerp(0.8, 0.98, this.dashK);
    const duty = lerp(0.62, Math.min(0.4, (contact * freq) / Math.max(v, 0.1)), run);
    this.duty = duty;
    if (go && !this.going) {
      // Setting off: the foot that is further back goes first.
      const back = this.toLocal(this.feet[0].at, v1).z <= this.toLocal(this.feet[1].at, v2).z ? 0 : 0.5;
      this.phase = (duty + back) % 1;
    }
    this.going = go;
    if (go) this.phase = (this.phase + freq * dt) % 1;
    const N = this.now;
    const stand = 0.095 + N.splay + 0.02 * (1 - this.moving);
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const kn = N.kneel;
      const loose = (1 - this.moving) * (1 - clamp(kn * 8)) * (this.gesture === 'none' && !this.ball.on ? 1 : 0);
      const hx = f.side * lerp(stand + this.stance[i * 2] * loose, 0.075, this.moving) + f.side * kn * 0.03;
      const hz = kn > 0.05 ? (f.side > 0 ? 0.24 : -0.34) * kn : (f.side * 0.03 + this.stance[i * 2 + 1] * loose) * (1 - this.moving);
      if (off) {
        f.t = -1;
        this.toWorld(v1.set(hx, 0, 0), f.at);
        f.tip = damp(f.tip, 0.5, 8, dt);
        f.face = this.yaw;
        continue;
      }
      if (go) {
        let p = this.phase + (i === 0 ? 0 : 0.5);
        p -= Math.floor(p);
        // Slowing to a walk each foot is due on the ground for longer; one already in the air finishes its step.
        const late = f.striding && p < duty && p > duty * 0.45 && f.t < 0.9;
        if (p < duty && !late && !(f.spent && (p > duty * 0.6 || (p > duty * 0.2 && this.feet[1 - i].t < 0)))) {
          if (f.t >= 0) {
            f.t = -1;
            // Down where it was going, or where it has got to if that was cut short.
            if (f.striding && f.t < 0.93) {
              // Where it was last seen, not carried along with the body for one more frame.
              this.under(f, f.at);
              f.at.x -= (fwdV * Math.sin(this.yaw) + sideV * Math.cos(this.yaw)) * dt;
              f.at.z -= (fwdV * Math.cos(this.yaw) - sideV * Math.sin(this.yaw)) * dt;
            } else f.at.copy(f.to);
            f.at.y = this.ground(f.at.x, f.at.z);
          }
          f.striding = false;
          this.toLocal(f.at, v1);
          const lim = 0.52 + run * 0.1;
          // Left behind, off to the side, or twisted as far as a knee allows: time to pick it up, and not to drag it round.
          if (v1.z < -lim || Math.abs(v1.x - hx) > 0.3 || Math.abs(wrapAngle(f.face - this.yaw)) > 0.7) f.spent = true;
          if (v1.z > lim || v1.z < -lim - 0.2 || Math.abs(v1.x - hx) > 0.45) {
            v1.z = clamp(v1.z, -lim - 0.2, lim);
            v1.x = clamp(v1.x, hx - 0.45, hx + 0.45);
            this.toWorld(v1, v2);
            f.at.set(v2.x, this.ground(v2.x, v2.z), v2.z);
          }
          // Walking: heel strike, flat, then roll onto the toes. Running: nearly flat, then push off.
          const u = p / duty;
          const strike = lerp(-0.3, -0.06, run) * (1 - smooth(0, 0.22, u));
          const push = smooth(lerp(0.55, 0.42, run), 1, u) * lerp(0.72, 0.95, run);
          // On her toes there is no heel to come down on.
          f.tip = lerp(strike + push, 0.5 + 0.28 * push, this.tiptoe);
        } else {
          f.spent = false;
          if (!f.striding) {
            f.striding = true;
            f.t = 0;
            f.lift.copy(f.ank);
            f.liftVel.copy(f.vel).clampLength(0, 10);
            f.liftPitch = f.pitch;
          }
          // The swing always ends as the foot is due down, however the pace has changed since.
          const p0 = this.model.root.position;
          const left = (1 - p) / freq;
          f.t = clamp(f.t + ((1 - f.t) * dt) / Math.max(left + dt * 0.5, dt));
          f.span = Math.max(0.18, (1 - duty) / freq);
          // A walker's foot lands well ahead; a runner's only just.
          // Shorter steps going down, so as not to reach for the ground.
          const reachK = lerp(0.52, 0.36, run) * (1 + clamp(this.slopeAlong(p0), -0.5, 0) * 0.9);
          const aheadT = left + (duty / freq) * reachK;
          const y2 = this.yaw + clamp(this.yawRate, -4, 4) * Math.min(left, 0.3);
          const s2 = Math.sin(y2);
          const c2 = Math.cos(y2);
          f.to.x = p0.x + (fwdV * s2 + sideV * c2) * aheadT + hx * c2;
          f.to.z = p0.z + (fwdV * c2 - sideV * s2) * aheadT - hx * s2;
          f.to.y = this.ground(f.to.x, f.to.z);
          f.landAhead = (duty / freq) * reachK;
          f.hx = hx;
        }
      } else {
        if (f.striding) {
          // Stopped with this foot in the air: bring it down beside the other.
          f.striding = false;
          this.under(f, f.at);
          f.from.copy(f.at);
          f.t = 0;
          f.dur = 0.24;
        }
        // Where she will have come to rest, a little apart when it was sudden.
        this.toWorld(v1.set(hx + sideV * 0.07, 0, hz + fwdV * 0.07 + f.side * 0.09 * this.halt), v2);
        v2.y = this.ground(v2.x, v2.z);
        const other = this.feet[1 - i];
        if (f.t >= 0) {
          f.t += dt / f.dur;
          f.to.copy(v2);
          this.swing(f, 0.06);
          if (f.t >= 1) {
            f.t = -1;
            f.at.copy(v2);
          }
        } else if (Math.hypot(v2.x - f.at.x, v2.z - f.at.z) > 0.09 && (other.t < 0 || other.t > lerp(0.75, 0.5, this.halt))) {
          f.from.copy(f.at);
          f.t = 0;
          f.dur = clamp(0.3 - Math.abs(this.yawRate) * 0.03, 0.16, 0.3);
        }
        const tip = kn > 0.05 && f.side < 0 ? kn * 1.25 : f.t >= 0 ? 0.35 * Math.sin(Math.PI * clamp(f.t)) : 0.5 * this.tiptoe;
        f.tip = damp(f.tip, tip, 14, dt);
      }
      if (f.t < 0) f.at.y = damp(f.at.y, this.ground(f.at.x, f.at.z), 30, dt);
      this.point(f, dt);
    }
  }
  /** A foot in the air comes round to the way she is facing; one on the ground can only be twisted so far. */
  private point(f: Foot, dt: number) {
    const off = wrapAngle(f.face - this.yaw);
    f.face = this.yaw + (f.t >= 0 ? off * Math.exp(-14 * dt) : clamp(off, -0.85, 0.85));
  }
  private sag = 0;
  /** Over the joint of the toes, which stay flat, or back on the heel. */
  private sole(f: Foot, T: THREE.Vector3, tip: number, slope: number, turn: number, A: THREE.Vector3) {
    const pivot = tip > 0 ? 0.095 : -0.055;
    const high = tip > 0 ? 0.035 : 0;
    A.set(0, 0.095 - high, -0.025 - pivot).applyAxisAngle(X, tip);
    A.y += high;
    A.z += pivot;
    if (slope) A.applyAxisAngle(X, -slope);
    if (turn) A.applyAxisAngle(Y, turn);
    return A.add(T);
  }
  /** The spot a lifted foot is over, at the height it is now. */
  private under(f: Foot, out: THREE.Vector3) {
    this.toWorld(v1.set(f.ank.x, f.ank.y - 0.095, f.ank.z + 0.025), out);
  }
  /** How far above or below her the ground lies under each foot that a game has placed. */
  private lies = [0, 0];
  private runK = 0;
  private dashK = 0;
  private going = false;
  private fwdV = 0;
  private sideV = 0;
  private duty = 0.6;

  private swing(f: Foot, lift: number) {
    const t = clamp(f.t);
    const e = t * t * (3 - 2 * t);
    f.at.lerpVectors(f.from, f.to, e);
    const up = Math.sin(Math.PI * Math.pow(t, 0.9)) * lift;
    f.at.y = Math.max(f.at.y + up, this.ground(f.at.x, f.at.z) + up * 0.8);
  }

  // ---- body ----------------------------------------------------------------------

  private body(dt: number, st: GameState, fwdV: number, accF: number, squash: number, N: Pose) {
    const M = this.model;
    const B = this.bones;
    const m = this.moving;
    const run = this.runK * m;
    const walk = m * (1 - this.runK);
    const ph = this.phase * Math.PI * 2;
    const mid = ph - Math.PI * this.duty;
    const v = this.speed;
    const P = st.player;
    this.paddle += dt * (2.6 + v * 0.7);
    const pad = this.paddle;
    const h1 = this.heft;

    const bob = walk * 0.02 * Math.cos(mid * 2) * smooth(0, 1.2, v) - run * 0.034 * Math.cos(mid * 2);
    const sway = (walk * 0.027 + run * 0.012) * Math.cos(mid);
    // The hip comes forward with its leg; the shoulders turn the other way, with the arms.
    const swingYaw = (walk * 0.12 + run * 0.17) * Math.sin(mid);
    // Over the leg she stands on the hip is high, and it drops on the side of the one that is coming through.
    const list = (walk * 0.068 * smooth(0.2, 1.2, v) + run * 0.052) * Math.cos(mid - 0.35);
    // Into the hill going up, a little back coming down.
    const hill = m * clamp(this.slopeAlong(M.root.position), -0.35, 0.6) * (1 - N.air) * 0.55;
    const lean = this.lean.step(N.lean + hill + m * (0.03 + clamp(fwdV, -2, 7) * 0.028) + clamp(accF * 0.013, -0.27, 0.24), dt);
    const brace =
      this.brace.step(
        clamp(-accF * 0.0045, 0, 0.1) + clamp(accF * 0.002, 0, 0.035) + clamp(Math.abs(this.yawRate * v) * 0.0016, 0, 0.03),
        dt,
      ) *
      (1 - N.air);
    // On a slope the back foot is lower: keep the hips low enough to reach it.
    let low = 0;
    // A game that places her feet thinks of level ground, so they are set on the ground that is there. Not on the
    // half-door, where the grass below is no business of hers.
    const placing = this.ball.on ? this.ball.pose : null;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const own = f.t < 0 ? f.at.y - M.root.position.y : 0;
      const put = f.side > 0 ? AT.footL : AT.footR;
      this.lies[i] = 0;
      if (placing && this.ball.grounded) {
        this.toWorld(v5.set(placing[put + 1], 0, placing[put + 3]), v6);
        this.lies[i] = clamp(this.ground(v6.x, v6.z) - M.root.position.y, -0.32, 0.32);
      }
      low = Math.min(low, placing ? lerp(own, this.lies[i], clamp(placing[put])) : own);
    }
    const upright = 1 - N.fly;
    const sinkTo = clamp(low, -0.35, 0) * 0.55 * (N.fly + N.swim > 0.3 ? 0 : 1);
    const turnRoll = clamp(this.yawRate * v * 0.019, -0.3, 0.3);

    const hips = v1.copy(this.hipBase);
    hips.y +=
      bob -
      lerp(0.006, 0.018, m) -
      run * 0.03 -
      N.drop -
      N.kneel * 0.43 +
      squash * 0.16 +
      sinkTo -
      N.air * 0.02 -
      brace * (1 - N.astride - N.sit - N.row - N.cycle);
    hips.x += sway;
    // Standing, the weight is on one leg at a time, and now and then it changes over.
    this.restT -= dt;
    if (this.restT < 0) {
      this.restTo = -this.restTo;
      const r = Math.sin(this.time * 91.7) * 43758.5453;
      this.restT = 4 + 6 * (r - Math.floor(r));
      // The foot that is let off its work finds itself a new place.
      const i = this.restTo > 0 ? 1 : 0;
      const u = r * 7.31 - Math.floor(r * 7.31);
      this.stance[i * 2] = 0.055 * (r - Math.floor(r));
      this.stance[i * 2 + 1] = (u - 0.35) * 0.24;
    }
    this.rest1 = damp(this.rest1, this.restTo * (1 - m) * (this.ball.on || N.kneel > 0.05 ? 0 : 1), 2.2, dt);
    const idle = this.rest1 * (1 - clamp(N.fly + N.swim + N.astride + N.sit + N.row + N.cycle + N.air));
    // Nobody stands as still as a post: she drifts a little over her feet all the time.
    const drift = upright * (1 - m) * (0.6 * Math.sin(this.time * 0.71) + 0.4 * Math.sin(this.time * 1.13 + 2));
    hips.x += idle * 0.058 + drift * 0.007;
    hips.y -= Math.abs(idle) * 0.018;
    hips.z += drift * 0.005 * Math.sin(this.time * 0.37);
    hips.z += N.hipZ - lean * 0.12 - N.kneel * 0.06;
    // Into the wind, more in a gust, with her eyes narrowed against it.
    const inX = BREEZE.x * Math.cos(this.yaw) - BREEZE.z * Math.sin(this.yaw);
    const inZ = BREEZE.x * Math.sin(this.yaw) + BREEZE.z * Math.cos(this.yaw);
    const against = clamp(BREEZE.force - 0.35) * (0.07 + 0.06 * BREEZE.gust);
    this.windX = damp(this.windX, inX * against, 2.5, dt);
    this.windZ = damp(this.windZ, -inZ * against, 2.5, dt);
    this.wince = damp(this.wince, BREEZE.gust * (0.5 + 0.35 * smooth(0.3, -0.7, inZ)), 5, dt);
    let pitch = lean + this.windZ;
    let roll = -turnRoll + list + idle * 0.085 + this.windX;
    let hipYaw = swingYaw + N.twist * 0.3 + idle * 0.09;
    // Flying: hung below the wing, nearly flat, banking with it.
    if (N.fly > 0.001) {
      const dive = clamp(-P.velocity.y * 0.04, -0.2, 0.35);
      const fy = 1.02 + 0.03 * Math.sin(this.time * 1.9);
      hips.lerp(v2.set(-P.roll * 0.18, fy, -0.34), N.fly);
      pitch = lerp(pitch, 1.12 + dive * 0.5, N.fly);
      roll = lerp(roll, 0, N.fly);
      hipYaw *= upright;
    }
    if (N.swim > 0.001) {
      // Chin above the water, whatever the water is doing: up with the swell, and higher on each pull of the arms.
      const { x, z } = M.root.position;
      const lie = waterAt(this.ctx.world!, st.tide, x, z);
      const surf = (lie === st.tide ? seaAt(this.ctx.world!, x, z, st) : lie) - M.root.position.y;
      hips.lerp(v2.set(0, surf - 0.21 + 0.04 * Math.sin(pad), -0.35), N.swim);
      pitch = lerp(pitch, 1.02 - 0.1 * Math.sin(pad), N.swim);
    }
    // On a pony: hips over its back, rising to the trot, folding forward over the neck at speed.
    const Q = this.pony;
    if (Q) this.toLocal(Q.saddle, this.saddle);
    if (N.astride > 0.001) {
      const beat = (Q?.phase ?? 0) * Math.PI * 2;
      const go = Q ? Q.gallopK + Q.canterK * 0.62 : 0;
      const post = Q ? Q.trotK * 0.05 * Math.max(0, Math.sin(beat)) : 0;
      // Out of the saddle at speed, the knees taking up its rise and fall.
      const give = Q ? (Q.canterK + Q.gallopK) * 0.034 * Math.cos(beat - 1) : 0;
      hips.lerp(v2.copy(this.saddle).add(v5.set(0, 0.055 + post + go * 0.12 - give, -0.02 + post * 0.5 - go * 0.05)), N.astride);
      const slope = Q ? Q.pitch : 0;
      pitch = lerp(pitch, 0.04 + go * 0.74 + go * 0.07 * Math.cos(beat + 0.4) + slope * 0.55 + post * 1.2, N.astride);
      roll = lerp(roll, Q ? -Q.roll * 0.8 : 0, N.astride);
      hipYaw *= 1 - N.astride;
    }
    if (N.sit > 0.001) {
      hips.lerp(v2.set(0, SEAT, -0.01), N.sit);
      // Back in the chair, or forward with both arms on the table.
      pitch = lerp(pitch, this.gesture === 'table' ? 0.02 + 0.17 * this.held.w : -0.06, N.sit);
      roll += N.swing;
    }
    if (N.row > 0.001 && this.boat) {
      // The hands are where the oars are; she leans as far as it takes to have hold of them.
      const Q = this.boat;
      hips.lerp(v2.set(-Q.seat.x, Q.seat.y + 0.135, -Q.seat.z), N.row);
      const pull = Q.phase < 0.45 ? Q.phase / 0.45 : 0;
      const back = Q.phase < 0.45 ? 0 : (Q.phase - 0.45) / 0.55;
      // Straight arms at the catch, drawn in to the ribs at the finish, away again first on the return.
      const draw = Q.phase < 0.45 ? smooth(0.45, 1, pull) : 1 - smooth(0, 0.4, back);
      const arm = lerp(0.45, lerp(0.45, 0.24, draw), 0.35 + 0.65 * clamp(Q.effort * 2));
      const oar = -(Q.handL.z + Q.handR.z) / 2;
      const high = (Q.handL.y + Q.handR.y) / 2 - (hips.y + 0.4);
      const far = oar - 0.05 - Math.sqrt(Math.max(0.01, arm * arm - high * high)) - hips.z;
      const to = clamp(Math.asin(clamp(far / 0.44, -0.6, 0.8)), -0.45, 0.75);
      this.catchT -= dt;
      this.catchW = damp(this.catchW, this.catchT > 0 ? 1 : 0, 3.2, dt);
      const stoop = Q.bail ? 1 - smooth(0.25, 0.55, Q.scoop ?? 0) * (1 - smooth(0.75, 1, Q.scoop ?? 0)) : 0;
      this.rowPitch = damp(this.rowPitch, Q.bail ? 0.15 + 0.6 * stoop : lerp(to, 0.42, this.catchW), Q.bail ? 9 : 16, dt);
      pitch = lerp(pitch, this.rowPitch * 0.62, N.row);
      const out = Q.reach?.w ?? 0;
      roll = lerp(roll, -this.catchSide * 0.26 * this.catchW * (1 - out) + (Q.reach ? Q.reach.side * 0.86 * out : 0), N.row);
      if (Q.reach) hips.x -= Q.reach.side * 0.2 * out * N.row;
      hipYaw *= 1 - N.row;
    }
    if (N.cycle > 0.001 && this.bike) {
      const Q = this.bike;
      const turn = Math.atan2(Q.pedalL.y - Q.pedalR.y, Q.pedalL.z - Q.pedalR.z);
      // Off the saddle a little over the bumps and to brake, and down on one foot when it stops.
      hips.lerp(
        v2
          .copy(Q.seat)
          .add(
            v5.set(
              0.05 * Q.foot + 0.008 * Q.effort * Math.sin(turn),
              0.118 + 0.05 * Q.jolt - 0.03 * Q.foot,
              0.015 - 0.035 * Q.brake + 0.03 * Q.jolt,
            ),
          ),
        N.cycle,
      );
      pitch = lerp(pitch, 0.2 + 0.1 * Q.effort - 0.05 * Q.brake + 0.08 * Q.jolt, N.cycle);
      // She stays a little more upright than it does.
      roll = lerp(roll, Q.lean * 0.22 + 0.03 * Q.effort * Math.sin(turn), N.cycle);
      hipYaw *= 1 - N.cycle;
    }
    const O = this.ball.on ? this.ball.pose : null;
    if (O) {
      hips.x += O[AT.hx];
      hips.y += O[AT.hy];
      hips.z += O[AT.hz];
      pitch += O[AT.pitch] + this.stoop;
      hips.y -= 0.12 * this.stoop;
      hips.z -= 0.16 * this.stoop;
      roll += O[AT.roll];
      hipYaw += O[AT.turn];
    }
    // Turning, the head goes first, then the shoulders, and the hips follow.
    const twist = N.twist + clamp(this.ahead * 0.35, -0.5, 0.5) * h1 + (O ? O[AT.twist] * 1.25 : 0);
    const bank = P.roll * N.fly;
    qHips.setFromAxisAngle(v3.set(0, 0, 1), bank);
    qHips.multiply(q1.setFromAxisAngle(Y, hipYaw)).multiply(q1.setFromEuler(e1.set(pitch, 0, roll)));
    if (N.fly > 0.001) hips.applyAxisAngle(v3.set(0, 0, 1), 0);
    B.hips.position.copy(hips);
    B.hips.quaternion.copy(qHips);
    const work = m * (this.dashK + 0.5 * this.runK * clamp(this.slopeAlong(M.root.position) * 3)) * (1 - N.astride);
    this.puffed = clamp(this.puffed + dt * (work > 0.3 ? work / 14 : -1 / 11));
    this.lungs += dt * lerp(1.7, 5.2, Math.max(this.puffed, 0.5 * run));
    const heave = lerp(0.012, 0.05, this.puffed * (1 - 0.7 * run)) * upright;
    const breath = Math.sin(this.lungs) * heave;
    const curve = N.curve * upright * (1 - N.swim) - (N.fly + N.swim) * 0.12 + breath + this.rowPitch * 0.38 * N.row;
    q1.setFromEuler(e1.set(curve * 0.5, -hipYaw * 0.9 + twist * 0.4 + swingYaw * -0.45, -roll * 0.7 - list * 0.25));
    B.spine.quaternion.copy(q1);
    qSpine.copy(qHips).multiply(q1);
    q1.setFromEuler(
      e1.set(
        curve * 0.55 - breath * 0.6 + this.puffed * 0.07 * (1 - run),
        twist * 0.4 + swingYaw * -0.6,
        -roll * 0.4 - list * 0.3 - idle * 0.055,
      ),
    );
    B.chest.quaternion.copy(q1);
    qChest.copy(qSpine).multiply(q1);

    // Head: steady, looks where you are going, and into turns.
    this.attend(
      dt,
      st,
      this.ball.on ||
        this.idling.head ||
        this.snapW > 0.1 ||
        N.fly > 0.3 ||
        N.swim > 0.3 ||
        (P.drum ? this.drumming.joy < 0.5 : false) ||
        (P.gesture !== 'none' && P.gesture !== 'pet' && P.gesture !== 'sit' && P.gesture !== 'table'),
    );
    const lw = this.lookW * upright;
    const hy = this.headY.step(
      N.headYaw * (1 - lw) + this.lookY * lw * 0.8 + clamp(this.ahead * 0.75 + this.yawRate * 0.05, -1, 1) * h1 * upright,
      dt,
    );
    const hp = this.headX.step(
      N.headPitch * (1 - lw) +
        this.lookX * lw * this.dip +
        run * 0.03 +
        this.heard * 0.09 * smooth(0.82, 1, Math.sin(this.time * 1.45)) +
        this.talk.manner.nod +
        N.swim * -0.1 -
        N.fly * 0.06,
      dt,
    );
    const { head } = this.feeling;
    q1.setFromEuler(
      e1.set(hp + 0.02 + head.below, hy + this.talk.manner.shake + head.left, bank * 0.4 + this.talk.manner.tip + head.tip, 'YXZ'),
    );
    qNeck.copy(qChest).slerp(q1, 0.5);
    B.neck.quaternion.copy(q3.copy(qChest).invert()).multiply(qNeck);
    qHead.copy(q1);
    B.head.quaternion.copy(q3.copy(qNeck).invert()).multiply(qHead);
    e1.order = 'XYZ';

    // Legs. The hips come down as far as it takes for both feet on the ground to stay where they are.
    let need = 0;
    if (!O && N.air + N.fly + N.swim + N.astride + N.sit + N.row + N.cycle < 0.01)
      for (const f of this.feet) {
        if (f.t >= 0) continue;
        const S = v2
          .copy(this.rest[f.side > 0 ? 'thighL' : 'thighR'])
          .sub(this.hipBase)
          .applyQuaternion(qHips)
          .add(hips);
        const A = this.sole(f, this.toLocal(f.at, v3), f.tip, this.slopeAlong(f.at), wrapAngle(f.face - this.yaw), v4);
        const flat2 = (S.x - A.x) ** 2 + (S.z - A.z) ** 2;
        const short = S.y - A.y - Math.sqrt(Math.max(0.01, LEG * LEG - flat2));
        if (short > (f.tip > 0.4 ? 0.012 : 0.05) && A.z < S.z) f.spent = true;
        // For a foot she is leaving behind, as in stepping up on a stone, it is not worth going down on one knee.
        need = Math.max(need, A.z < S.z - 0.25 ? Math.min(short, 0.07) : short);
      }
    this.sag = damp(this.sag, clamp(need, 0, 0.16), need > this.sag ? 38 : 9, dt);
    hips.y -= this.sag;
    B.hips.position.y = hips.y;
    for (let i = 0; i < 2; i++) {
      const f = this.feet[i];
      const n = f.side > 0 ? 'L' : 'R';
      const S = v2
        .copy(this.rest['thigh' + n])
        .sub(this.hipBase)
        .applyQuaternion(qHips)
        .add(hips);
      const T = this.toLocal(f.at, v3);
      let tip = f.tip;
      if (N.air > 0.01) {
        v4.set(S.x * 1.1, (f.side > 0 ? 0.3 : 0.12) + clamp(-P.velocity.y * 0.02, -0.1, 0.12), f.side > 0 ? 0.22 : -0.26);
        T.lerp(v4, N.air);
        tip = lerp(tip, f.side > 0 ? 0.25 : 0.9, N.air);
      }
      if (N.fly > 0.01) {
        const k = Math.sin(this.time * 1.7 + i * 1.9) * 0.035;
        v4.set(0.085 * f.side - P.roll * 0.25, hips.y - 0.2 + k, hips.z - 0.84);
        T.lerp(v4, N.fly);
        tip = lerp(tip, 1.75, N.fly);
      }
      if (N.swim > 0.01) {
        const a = pad + 0.6;
        const kick = Math.max(0, Math.sin(a));
        v4.set((0.11 + 0.17 * kick) * f.side, hips.y - 0.22 - 0.05 * kick, hips.z - 0.72 + 0.3 * Math.max(0, -Math.cos(a)));
        T.lerp(v4, N.swim);
        tip = lerp(tip, 1.5, N.swim);
      }
      if (N.astride > 0.01) {
        const go = this.pony ? this.pony.gallopK : 0;
        v4.set(0.33 * (this.pony?.build.wide ?? 1) * f.side, this.saddle.y - 0.62 + go * 0.07, this.saddle.z + 0.06 - go * 0.12);
        T.lerp(v4, N.astride);
        tip = lerp(tip, -0.12, N.astride);
      }
      if (N.sit > 0.01) {
        const fy = this.ground(f.at.x, f.at.z) - M.root.position.y;
        v4.set(0.115 * f.side, clamp(fy, -0.15, 0.2), f.side > 0 ? 0.4 : 0.46);
        T.lerp(v4, N.sit);
        // In time with the music, once there is some.
        const tap = f.side < 0 ? this.tap : 0;
        tip = lerp(tip, -0.26 * tap, N.sit);
      }
      if (N.row > 0.01 && this.boat) {
        const Q = this.boat;
        T.lerp(v4.set(-Q.feet.x + 0.1 * f.side, Q.feet.y, -Q.feet.z), N.row);
        tip = lerp(tip, -0.42, N.row);
      }
      if (N.cycle > 0.01 && this.bike) {
        const Q = this.bike;
        const pedal = f.side > 0 ? Q.pedalL : Q.pedalR;
        const high = clamp((pedal.y - 0.125) / 0.33);
        // The ball of the foot on the pedal, heel down at the top and up a little at the bottom.
        T.lerp(v4.set(pedal.x - 0.008 * f.side, pedal.y + 0.012, pedal.z - 0.075), N.cycle);
        tip = lerp(tip, lerp(0.24, 0.02, high), N.cycle);
        if (f.side > 0 && Q.foot > 0.001) {
          v4.set(0.27, 0, 0.02);
          this.toWorld(v4, v6);
          v4.y = this.ground(v6.x, v6.z) - M.root.position.y + 0.27 * Math.sin(Q.lean);
          T.lerp(v4, Q.foot * N.cycle);
          T.y += 0.1 * Math.sin(Math.PI * Q.foot);
          tip = lerp(tip, 0.1, Q.foot);
        }
      }
      // The foot pivots on its toes when the heel lifts and on its heel when it lands.
      const free = N.air + N.fly + N.swim + N.astride + N.sit + N.row + N.cycle > 0.01;
      const slope = f.t < 0 && !free ? this.slopeAlong(f.at) : 0;
      const turn = free ? 0 : wrapAngle(f.face - this.yaw);
      const A = this.sole(f, T, tip, slope, f.striding ? 0 : turn, v4);
      if (f.striding && !free) tip = this.stride(f, S, A);
      // A foot put down for a kick or a swing, then the leg that does the kicking.
      const put = O ? (f.side > 0 ? AT.footL : AT.footR) : 0;
      const kick = O && f.side < 0 ? clamp(O[AT.kick]) : 0;
      const set = O ? clamp(O[put]) : 0;
      if (O && set > 0.001) {
        const at = O[put + 4];
        const piv = at > 0 ? 0.125 : -0.055;
        A0.set(0, 0.095, -0.025 - piv).applyAxisAngle(X, at);
        A0.x += O[put + 1];
        A0.y += O[put + 2] + this.lies[i];
        A0.z += O[put + 3] + piv;
        A.lerp(A0, set);
        tip = lerp(tip, at, set);
      }
      if (O && kick > 0.001) {
        const th = RAD * O[AT.thigh];
        const kn = RAD * O[AT.knee];
        A0.set(0, -THIGH * Math.cos(th) - SHIN * Math.cos(th - kn), THIGH * Math.sin(th) + SHIN * Math.sin(th - kn));
        // Swung a little out to the side, and round with the hips.
        A0.applyAxisAngle(A1.set(0, 0, 1), -RAD * O[AT.wide])
          .applyAxisAngle(Y, hipYaw * 0.5)
          .add(S);
        A0.y = Math.max(A0.y, 0.1);
        A.lerp(A0, kick);
        tip = lerp(tip, kn - th + O[AT.point], kick);
      }
      const busy = Math.max(set, kick) > 0.5;
      // Changing between standing, stepping and flying never jumps: what is left over fades.
      const way = busy ? 3 : f.striding ? 1 : free ? 2 : 0;
      const ankY = A.y;
      if (way !== f.way) {
        const was = f.way;
        f.way = way;
        f.err.subVectors(f.ank, A);
        // A foot that has just landed stays put while the body goes on over it.
        if (way === 0) f.err.addScaledVector(v5.set(this.sideV, 0, this.fwdV), -dt);
        f.err.clampLength(0, 0.6);
        if (way === 0 && was === 1) {
          // Where it has come down is where it stands.
          A0.set(T.x + f.err.x, T.y, T.z + f.err.z);
          this.toWorld(A0, f.at);
          f.at.y = this.ground(f.at.x, f.at.z);
          A.x += f.err.x;
          A.z += f.err.z;
          f.err.x = f.err.z = 0;
        }
        f.errPitch = f.pitch - tip;
      }
      const fade = Math.exp(-dt * (this.placed ? 22 : 1e3));
      f.err.multiplyScalar(fade);
      f.errPitch *= fade;
      A.add(f.err);
      if (way === 0) A.y = Math.max(A.y, ankY - 0.02);
      tip += f.errPitch;
      f.vel.subVectors(A, f.ank).divideScalar(Math.max(dt, 1e-3));
      f.ank.copy(A);
      f.pitch = tip;
      if (busy) {
        // The walk picks up from wherever this leaves the foot.
        this.under(f, f.at);
        f.at.y = this.ground(f.at.x, f.at.z);
        f.t = -1;
        f.striding = false;
      }
      const pole = v5.set(0.12 * f.side + N.kneel * 0.1 * f.side + Math.sin(turn * 0.6), 0.15, Math.cos(turn * 0.6));
      if (N.fly > 0.5) pole.set(0.1 * f.side, -1, 0.3);
      if (N.swim > 0.5) pole.set(0.8 * f.side, -0.7, 0.4);
      if (N.astride > 0.01) pole.lerp(v6.set(0.75 * f.side, 0.25, 1), N.astride);
      reach(v6, S, A, THIGH, SHIN, pole);
      side
        .set(1, 0, 0)
        .addScaledVector(pole, -pole.x / pole.lengthSq())
        .normalize();
      v1.copy(this.rest['knee' + n])
        .sub(this.rest['thigh' + n])
        .normalize();
      aim(q1, v1, v5.subVectors(v6, S), side);
      B['thigh' + n].quaternion.copy(q3.copy(qHips).invert()).multiply(q1);
      v1.copy(this.rest['ankle' + n])
        .sub(this.rest['knee' + n])
        .normalize();
      aim(q2, v1, v5.subVectors(A, v6), side);
      B['knee' + n].quaternion.copy(q3.copy(q1).invert()).multiply(q2);
      const across = f.t < 0 && !free ? this.slopeAcross(f.at) : 0;
      f.roll = damp(f.roll, across, 18, dt);
      // In the air it is already turning to the lie of the ground it is coming to.
      const lie = free ? 0 : f.t < 0 ? slope : this.slopeAlong(f.to) * smooth(0.4, 1, f.t);
      f.lie = damp(f.lie, lie, f.t < 0 ? 40 : 22, dt);
      q1.setFromEuler(e1.set(tip - f.lie, 0.12 * f.side + turn, f.roll, 'YXZ'));
      e1.order = 'XYZ';
      B['ankle' + n].quaternion.copy(q3.copy(q2).invert()).multiply(q1);
      B['toe' + n].quaternion.setFromAxisAngle(X, f.t < 0 ? -clamp(tip, 0, 0.8) * (1 - N.fly) * (1 - N.swim) : -0.12 * clamp(tip));
      // v1 held the hips; put it back for the other leg
      hips.copy(B.hips.position);
    }

    this.hands(dt, st, N, run);
    // Arms
    this.short = -1;
    for (const S of [1, -1] as const) {
      const n = S > 0 ? 'L' : 'R';
      const sh = this.shoulder(n, v2);
      // free swing, opposite to the leg on the same side
      const a = Math.sin(mid) * S;
      // No two swings are the same length, and the arm with the bag under it goes less far.
      const own = 1 + 0.09 * Math.sin(this.time * 0.83 + S) + (S > 0 ? -0.12 * walk : 0.04 * walk);
      const amp = (walk * 0.37 * smooth(0, 1.3, v) + run * 0.62) * own;
      // The forearm follows a little after, and folds as the arm comes forward.
      const late = Math.sin(mid - 0.55) * S;
      const bend = 0.16 + walk * (0.14 + 0.13 * late) + run * (1.25 + 0.16 * late);
      const ang = a * amp - run * 0.12 + 0.02 * Math.sin(this.time * 1.3);
      // hand position of a swinging arm
      const u = this.armU;
      const l = this.armF;
      v3.set(S * (0.05 + run * 0.03), -Math.cos(ang) * u, Math.sin(ang) * u);
      v4.set(S * (0.012 - run * 0.09), -Math.cos(ang + bend) * l, Math.sin(ang + bend) * l);
      const H = v3.add(v4);
      H.applyQuaternion(q1.setFromEuler(e1.set(pitch * 0.5, 0, 0)));
      // Thrown forward and out when the rest of her stops short.
      const jolt = this.halt * (1 - N.air);
      H.x += S * 0.13 * jolt;
      H.y += 0.1 * jolt;
      H.z += 0.17 * jolt;
      H.add(sh);
      const wgt = S > 0 ? N.lw : N.rw;
      const G = v4.set(S > 0 ? N.lx : N.rx, S > 0 ? N.ly : N.ry, S > 0 ? N.lz : N.rz);
      if (S < 0 && N.kneel < 0.1) {
        // the lantern arm gives with the stride
        G.y += bob * 0.5 + run * 0.05 * Math.sin(mid * 2 + 0.7) + squash * 0.1;
        G.x -= run * 0.04;
        G.z += a * 0.05 * m + this.halt * 0.09;
        G.y += this.halt * 0.05;
      }
      // What she does to herself goes where she goes, whichever leg she is on.
      if (this.idling.near) G.addScaledVector(v5.subVectors(B.hips.position, this.hipBase), this.idling.w);
      if (N.fly > 0.01) {
        v5.set(0.24 * S, -0.78, 0.16).applyAxisAngle(v6.set(0, 0, 1), bank);
        v5.add(this.wingAt(v6, bank));
        G.lerp(v5, N.fly);
      }
      if (N.swim > 0.01) {
        const k = pad;
        const open = 0.5 + 0.5 * Math.sin(k);
        v5.set(S * lerp(0.1, 0.44, open), sh.y - 0.05 - 0.13 * open, sh.z + lerp(0.44, 0.08, open));
        G.lerp(v5, N.swim);
      }
      if (N.astride > 0.01) {
        // A rein in each hand, going with the nod of the neck.
        const Q2 = this.pony;
        const nod = Q2 ? (Q2.canterK + Q2.gallopK) * 0.07 * Math.cos(Q2.phase * Math.PI * 2 + 0.5) : 0;
        const go = Q2 ? Q2.gallopK + Q2.canterK * 0.62 : 0;
        v5.set(0.075 * S, this.saddle.y + 0.27 + go * 0.05 - nod * 0.5, this.saddle.z + 0.33 + go * 0.2 + nod);
        G.lerp(v5, N.astride);
      }
      // hands follow the body's lean unless they hold something in front
      H.lerp(G, wgt);
      // The coat blowing out on this side takes the hand that hangs there with it.
      const flare = S * (BREEZE.x * Math.cos(this.yaw) - BREEZE.z * Math.sin(this.yaw)) * BREEZE.force;
      if (flare > 0 && !O) H.x += S * 0.13 * Math.min(1, flare) * smooth(0.95, 0.8, H.y) * (1 - N.swim);
      if (O) H.lerp(v5.fromArray(O, S > 0 ? AT.handL : AT.handR), clamp(O[S > 0 ? AT.holdL : AT.holdR]));
      const clasped = O ? this.clasp(S, O, st, sh, qClasp, dt) : 0;
      this.clasps.on[S > 0 ? 0 : 1] = clasped > 0;
      if (clasped > 0) H.lerp(this.clasps.wrist, clasped);
      if (this.snapW > 0.001) H.lerp(v5.set(0.082 * S, 1.515, 0.265), smooth(0, 1, this.snapW));
      if (N.row > 0.01 && this.boat) {
        // Knuckles up over the grip, wrists flat.
        const g = S > 0 ? this.boat.handL : this.boat.handR;
        q4.setFromEuler(e1.set(-1.2, 0, 0)).multiply(qHold.setFromAxisAngle(Y, -S * 1.45));
        v5.set(-0.004 * S, -0.05, 0.02).applyQuaternion(q4);
        v6.set(-g.x, g.y, -g.z);
        // Off the oar and on to the rail, on the side the pot is.
        if (S === this.catchSide) v6.lerp(v1.set(0.6 * S, 0.5, 0.3), smooth(0, 1, this.catchW));
        const { reach } = this.boat;
        if (reach && S === -reach.side) v6.lerp(v1.set(-reach.at.x, reach.at.y, -reach.at.z), smooth(0, 1, reach.w));
        if (this.boat.bail === S) {
          // Down between her feet for it, and up over the side.
          const t = this.boat.scoop ?? 0;
          const up = smooth(0.28, 0.62, t) * (1 - smooth(0.78, 1, t));
          v6.set(lerp(0.12, 0.74, up) * S, lerp(0.2, 0.74, up) + 0.12 * Math.sin(Math.PI * clamp((t - 0.3) / 0.4)), lerp(0.42, 0.22, up));
        }
        H.lerp(v6.sub(v5), N.row);
      }
      if (N.cycle > 0.01 && this.bike) {
        const q4 = S > 0 ? BAR_L : BAR_R;
        v5.set(0, -0.055, 0.03).applyQuaternion(q4);
        v6.copy(S > 0 ? this.bike.handL : this.bike.handR).sub(v5);
        H.lerp(v6, N.cycle);
      }
      const D = this.drumming;
      if (D.w > 0.01) {
        grip(S, S > 0 ? D.L : D.R, v5, qGrip);
        H.lerp(v5, D.w);
      }
      const E = this.held;
      if (E.w > 0.01) {
        grip(S, S > 0 ? E.L : E.R, v5, qHeld);
        H.lerp(v5, E.w);
      }
      const elbowPole = v5.set(S * (0.5 - run * 0.27), -0.55 - N.air * 0.2, -0.75);
      if (N.fly > 0.5) elbowPole.set(S, -0.2, -0.3);
      // A hand held high keeps the elbow out to the side.
      if (!O) elbowPole.lerp(v6.set(0.9 * S, -0.7, 0), 0.8 * smooth(0, 0.25, H.y - sh.y) * upright * (1 - N.air - N.swim * (1 - N.air)));
      // An arm that reaches across her carries its elbow in front, never back through her ribs.
      else elbowPole.lerp(v6.set(0.45 * S, -0.75, 0.8), smooth(0.16, -0.04, H.x * S) * clamp(O[S > 0 ? AT.holdL : AT.holdR]));
      // With a hand at her face the elbow hangs, or goes out to the side; never up behind her ear.
      if (S > 0) elbowPole.lerp(v6.set(0.8, this.atFace === SHADE ? -0.45 : -1, 0.1), this.faceW);
      const lu = this.armU;
      const lf = this.armF;
      if (E.w > 0.01) elbowPole.lerp(v6.copy((S > 0 ? E.L : E.R).pole).setX(S * (S > 0 ? E.L : E.R).pole.x), E.w);
      reach(v6, sh, H, lu, lf, elbowPole);
      side.set(1, 0, 0);
      v1.copy(this.rest['elbow' + n])
        .sub(this.rest['arm' + n])
        .normalize();
      swingTo(qArm, v1, v5.subVectors(v6, sh), qChest);
      B['arm' + n].quaternion.copy(q3.copy(qChest).invert()).multiply(qArm);
      v1.copy(this.rest['hand' + n])
        .sub(this.rest['elbow' + n])
        .normalize();
      v5.subVectors(H, v6);
      swingTo(qFore, v1, v5, qArm);
      B['elbow' + n].quaternion.copy(q3.copy(qArm).invert()).multiply(qFore);
      aim(q2, v1, v5, side);
      // relaxed hand continues the forearm; the lantern hand hangs level
      q1.copy(q2);
      if (S < 0) q1.slerp(q4.setFromEuler(e1.set(-0.3, 0, 0)), 0.55 * N.rw * (1 - N.hook));
      // A loose hand comes last of all: trailing as the arm goes forward, and flung a little ahead as it stops.
      const flop = (walk * 0.2 * smooth(0.3, 1.4, v) + run * 0.13) * (1 - wgt) * (O ? 0 : 1);
      if (flop > 0.001) q1.multiply(q4.setFromAxisAngle(X, flop * Math.sin(mid - 1.35) * S));
      if (S > 0) q1.slerp(this.atFace, this.faceW);
      if (clasped > 0) q1.slerp(qClasp, clasped);
      if (S > 0 && this.gesture === 'pet') q1.setFromEuler(e1.set(-1.35, -0.2, 0));
      if (N.row > 0.01 && this.boat) q1.slerp(q4.setFromEuler(e1.set(-1.2, 0, 0)).multiply(qHold.setFromAxisAngle(Y, -S * 1.45)), N.row);
      if (N.cycle > 0.01 && this.bike) {
        q1.slerp(S > 0 ? BAR_L : BAR_R, N.cycle);
      }
      if (D.w > 0.01) q1.slerp(qGrip, D.w);
      if (E.w > 0.01) q1.slerp(qHeld, E.w);
      const wrist = B['hand' + n].quaternion.copy(q3.copy(q2).invert()).multiply(q1);
      // That is as much as an arm that hangs needs; a hand on something is turned just as it was told, whatever twist is in the arm.
      const exact = Math.max(clasped, E.w);
      if (exact > 0.01) wrist.slerp(q4.copy(qFore).invert().multiply(q1), exact);
    }
    // Over the ball she bends just as far as it takes to have both hands on the ash.
    if (O && this.short > -1 && st.player.play?.move === 'address') this.stoop = clamp(this.stoop + this.short * 9 * dt, 0, 0.6);
    else this.stoop = damp(this.stoop, 0, 9, dt);
  }

  /** How much further she is bent over than the pose says, and how far a hand was from the hurley: below 0, it has arm to spare. */
  private stoop = 0;
  private short = -1;

  private clasps = {
    hold: new Hold(),
    wrist: new THREE.Vector3(),
    axis: new THREE.Vector3(),
    off: new THREE.Vector3(),
    /** Which way each hand lay across the ash a moment ago, and whether it was on it. */
    wasL: new THREE.Vector3(),
    wasR: new THREE.Vector3(),
    on: [false, false],
    /** How far each has closed on it. */
    k: [0, 0],
  };
  /**
   * Round the hurley, or flat to the side of a football that is between both hands: 0..1, how much. The pose says where on it
   * the hand is, and this where the wrist must then be, in `clasps.wrist`, and how the hand is turned.
   */
  private clasp(S: 1 | -1, O: Float32Array, st: GameState, shoulder: THREE.Vector3, turn: THREE.Quaternion, dt: number): number {
    const play = st.player.play;
    const { hold: h, wrist, axis, off } = this.clasps;
    const w = clamp(O[S > 0 ? AT.holdL : AT.holdR]);
    if (!play || w < 0.01) return (this.clasps.k[S > 0 ? 0 : 1] = 0);
    h.at.fromArray(O, S > 0 ? AT.handL : AT.handR);
    let k = 0;
    const { move } = play;
    if (move === 'fish' || (play.sport === 'hurling' && !HANDS_FREE.has(move))) {
      if (move === 'fish') axis.fromArray(O, AT.handR).sub(off.fromArray(O, AT.handL)).normalize();
      else axis.fromArray(O, AT.along).normalize();
      off.copy(h.at).sub(wrist.fromArray(O, AT.grip));
      const along = off.dot(axis);
      k = move === 'fish' ? 1 : smooth(0.06, 0.02, off.addScaledVector(axis, -along).length());
      // Knuckles in line with the arm, as near as the ash allows, and the thumb towards the blade.
      h.fingers.copy(h.at).sub(shoulder).normalize();
      // With the blade down by her feet the arm runs along the ash and says little: the hands come onto it from above, palms in.
      h.fingers.y -= 1.6 * smooth(0.45, 0.7, -axis.y);
      h.fingers.addScaledVector(axis, -h.fingers.dot(axis)).normalize();
      // It goes round the ash no faster than a wrist can, also when the arm swings past in line with it.
      const was = S > 0 ? this.clasps.wasL : this.clasps.wasR;
      was.addScaledVector(axis, -was.dot(axis));
      if (this.clasps.on[S > 0 ? 0 : 1] && was.lengthSq() > 0.01) {
        const apart = was.normalize().angleTo(h.fingers) * Math.sign(off.crossVectors(was, h.fingers).dot(axis) || 1);
        const most = 11 * dt;
        h.fingers.copy(was).applyAxisAngle(axis, clamp(apart, -most, most));
      }
      was.copy(h.fingers);
      if (S > 0) h.palm.crossVectors(h.fingers, axis);
      else h.palm.crossVectors(axis, h.fingers);
    } else if (play.sport === 'football' && (move === 'carry' || move === 'punt')) {
      off.fromArray(O, AT.handL).sub(wrist.fromArray(O, AT.handR));
      k = smooth(0.48, 0.38, off.length()) * clamp(O[S > 0 ? AT.holdR : AT.holdL]);
      // Its middle is a little ahead of where the pose has the wrists.
      off.fromArray(O, AT.handL).add(wrist).multiplyScalar(0.5);
      h.at.set(off.x + 0.118 * S, off.y + 0.005, off.z + 0.045);
      h.fingers.set(-0.28 * S, 0.12, 1);
      h.palm.set(-S, 0.2, -0.28);
    }
    // A hand closes on a thing and lets go of it over a few frames, however fast it comes.
    const i = S > 0 ? 0 : 1;
    k = this.clasps.k[i] = damp(this.clasps.k[i], k, 16, dt);
    if (k < 0.01) return 0;
    grip(S, h, wrist, turn);
    if (play.sport === 'hurling') this.short = Math.max(this.short, wrist.distanceTo(shoulder) - 0.985 * (this.armU + this.armF));
    return k * w;
  }

  /** How the free hand is turned when it is up at her face, and how far it has got. */
  private atFace = SHADE;
  private faceW = 0;
  /** How hard a gust is making her cover her eyes. */
  private gusty = 0;

  /** Fingers: easy when a hand hangs, loosely shut on the run, out flat to stroke a dog or shade her eyes. */
  private hands(dt: number, st: GameState, N: Pose, run: number) {
    const free = 1 - clamp(N.hook + N.astride + N.row + N.cycle + N.fly + this.drumming.w);
    const flat =
      this.gesture === 'pet' ||
      this.gesture === 'lookout' ||
      this.gusty > 0.3 ||
      (st.player.posing && this.gesture === 'none') ||
      N.swim > 0.5;
    const shut = this.ball.on || this.holding || this.pole >= 0 || this.snapW > 0.3 || this.gesture === 'read' || this.gesture === 'ring';
    // Open round a football; shut on a hurley.
    const football = st.player.play?.sport === 'football' && !HANDS_SHUT.has(st.player.play.move);
    /** Round the strap of her bag. */
    const hooked = this.idling.kind === 'strap' ? this.idling.w : 0;
    const whistle = this.gesture === 'whistle';
    if (whistle) this.atFace = FIFE;
    else if (this.gesture === 'lookout' || this.gusty > 0 || this.idling.kind === 'brow') this.atFace = SHADE;
    else if (this.idling.kind === 'hair') this.atFace = NAPE;
    const { sign, many } = this.talk.manner;
    const tells = !!sign && !whistle && this.speed < 0.3;
    if (tells) this.atFace = this.told;
    this.faceW = damp(
      this.faceW,
      tells || whistle || this.gesture === 'lookout'
        ? 1
        : this.idling.kind === 'brow' || this.idling.kind === 'hair'
          ? this.idling.w
          : this.gusty,
      12,
      dt,
    );
    const [L, R] = this.model.fingers;
    for (let i = 0; i < 4; i++) {
      const easy = lerp(0.62 - 0.1 * i, 0.16, run) + 0.05 * Math.sin(this.time * 0.8 + i) + 0.4 * this.halt;
      const said = tells ? (sign === 'count' ? (i < many ? 1 : 0) : TELL[sign][4] - 0.08 * i) : -1;
      const to = said >= 0 ? said : whistle ? (i < 2 ? 0.8 : 0) : flat ? 0.95 - 0.06 * i : football ? 0.72 : shut ? 0 : easy * free;
      L[i] = damp(L[i], clamp(to), 9, dt);
      // The other has the lantern.
      R[i] = damp(R[i], N.swim > 0.5 ? 0.9 : football ? 0.72 : this.ball.on ? 0 : easy * this.bare * (1 - hooked), 9, dt);
      if (this.held.w > 0.01) {
        L[i] = lerp(L[i], this.held.L.open[i], this.held.w);
        R[i] = lerp(R[i], this.held.R.open[i], this.held.w);
      }
    }
    for (const [hand, h] of [
      [L, this.held.L],
      [R, this.held.R],
    ] as const) {
      hand[4] = lerp(easyThumb(hand), h.thumbs, this.held.w);
      fullLength(hand);
    }
  }

  /** Ankle position of a leg in the air, in body space, written to `A`. Returns the foot's pitch. */
  private stride(f: Foot, S: THREE.Vector3, A: THREE.Vector3): number {
    const run = this.runK;
    const dash = this.dashK;
    const at = (t: number, out: THREE.Vector3) => {
      // Creeping, each knee comes up high and the foot is let down again with care.
      const high = 0.34 * this.tiptoe * Math.sin(Math.PI * clamp(t));
      const th = high + RAD * lerp(along(WALK_THIGH, t), lerp(along(JOG_THIGH, t), along(DASH_THIGH, t), dash), run);
      const kn = high * 1.5 + RAD * lerp(along(WALK_KNEE, t), lerp(along(JOG_KNEE, t), along(DASH_KNEE, t), dash), run);
      out.set(
        lerp(S.x, f.hx, 0.6),
        S.y - THIGH * Math.cos(th) - SHIN * Math.cos(th - kn),
        S.z + THIGH * Math.sin(th) + SHIN * Math.sin(th - kn),
      );
      return kn - th;
    };
    const t = f.t;
    const shin = at(t, A);
    // Meet the ground at both ends, in place and in speed: carried back as it leaves,
    // already moving back with the ground when it lands.
    const e = 0.02;
    const T = f.span;
    const a = t / 0.42;
    if (a < 1) {
      at(0, A0);
      at(e, A1);
      A1.sub(A0).divideScalar(e);
      const h0 = 1 + a * a * (2 * a - 3);
      const h1 = a * (1 - a) * (1 - a) * 0.42;
      A.addScaledVector(A2.subVectors(f.lift, A0), h0);
      A.addScaledVector(A2.copy(f.liftVel).multiplyScalar(T).sub(A1), h1);
    }
    const b = (t - 0.6) / 0.4;
    const landTip = lerp(lerp(-0.3, -0.06, run), 0.5, this.tiptoe);
    if (b > 0) {
      at(1, A0);
      at(1 - e, A1);
      A1.sub(A0).divideScalar(-e);
      this.toLocal(f.to, A2);
      A2.set(f.hx + this.sideV * f.landAhead, A2.y, this.fwdV * f.landAhead);
      // Set down along the hill, not level, or it would shuffle into place afterwards.
      this.sole(f, A3.copy(A2), landTip, this.slopeAlong(f.to), 0, A2);
      const h0 = b * b * (3 - 2 * b);
      const h1 = b * b * (b - 1) * 0.4;
      A.addScaledVector(A2.sub(A0), h0);
      A.addScaledVector(A2.set(-this.sideV * T, -0.35 * T, -this.fwdV * T).sub(A1), h1);
    }
    // Clear of whatever is underfoot on the way.
    this.toWorld(A, A0);
    const clear = this.ground(A0.x, A0.z) - this.model.root.position.y + 0.1 + 0.05 * Math.sin(Math.PI * t);
    A.y = Math.max(A.y, lerp(clear, A.y, t > 0.92 ? (t - 0.92) / 0.08 : 0));
    // The foot hangs off the shin, toes a little down, and levels to land.
    const hang = shin + lerp(0.12, 0.3, run) * (1 - t);
    return lerp(lerp(f.liftPitch, hang, smooth(0, 0.35, t)), landTip, smooth(0.55, 1, t));
  }

  private wingAt(out: THREE.Vector3, bank: number) {
    out.set(0, 2.02, 0.1);
    // pivot the wing about the flyer's middle
    out.y -= 1.05;
    out.applyAxisAngle(v1.set(0, 0, 1), bank);
    out.y += 1.05;
    return out;
  }

  private shoulder(n: 'L' | 'R', out: THREE.Vector3) {
    const R = this.rest;
    const B = this.bones;
    out.copy(R.spine).sub(R.hips).applyQuaternion(qHips).add(B.hips.position);
    v1.copy(R.chest).sub(R.spine).applyQuaternion(qSpine);
    out.add(v1);
    v1.copy(R['arm' + n])
      .sub(R.chest)
      .applyQuaternion(qChest);
    return out.add(v1);
  }
  private slopeAlong(p: THREE.Vector3) {
    const s = Math.sin(this.yaw) * 0.09;
    const c = Math.cos(this.yaw) * 0.09;
    return clamp(Math.atan((this.ground(p.x + s, p.z + c) - this.ground(p.x - s, p.z - c)) / 0.18), -0.7, 0.7);
  }

  /** How steeply the ground rises to her left. */
  private slopeAcross(p: THREE.Vector3) {
    const s = Math.cos(this.yaw) * 0.06;
    const c = -Math.sin(this.yaw) * 0.06;
    return clamp(Math.atan((this.ground(p.x + s, p.z + c) - this.ground(p.x - s, p.z - c)) / 0.12), -0.45, 0.45);
  }

  // ---- everything that hangs --------------------------------------------------------

  private hang(dt: number, st: GameState, jump: boolean) {
    const M = this.model;
    const B = this.bones;
    const N = this.now;
    const P = st.player;
    M.root.updateMatrixWorld(true);

    // Lantern: a damped pendulum driven by the hand's movement and the wind.
    const hand = v1.set(-0.002, -0.05, 0.035).applyMatrix4(B.handR.matrixWorld);
    const belt = v2.set(-0.2, 0.02, 0.09).applyMatrix4(B.hips.matrixWorld);
    hand.lerp(belt, smooth(0.2, 0.8, N.hook));
    if (jump) {
      this.lastHand.copy(hand);
      this.handV.set(0, 0, 0);
      this.swingX.set(0);
      this.swingZ.set(0);
    }
    v2.subVectors(hand, this.lastHand).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 14);
    v3.subVectors(v2, this.handV).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 45);
    this.handV.copy(v2);
    this.lastHand.copy(hand);
    this.swingX.v += (-v3.z * 1.5 + st.wind.z * 2.2 * (0.5 + st.gust) * (1 - st.shelter)) * dt;
    this.swingZ.v += (v3.x * 1.5 - st.wind.x * 2.2 * (0.5 + st.gust) * (1 - st.shelter)) * dt;
    // It swings freely up to a point; past that its weight tells.
    const sx = 0.62 * Math.tanh(this.swingX.step(0, dt) / 0.75);
    const sz = 0.62 * Math.tanh(this.swingZ.step(0, dt) / 0.75);
    const L = M.lantern;
    L.visible = this.bare < 0.5 && !(st.overShoulder && st.cinematic);
    L.position.copy(hand);
    M.root.worldToLocal(L.position);
    q1.setFromEuler(e1.set(-sx, 0, sz));
    q2.setFromAxisAngle(Y, -this.yaw);
    q3.setFromAxisAngle(Y, this.yaw);
    L.quaternion.copy(q2).multiply(q1).multiply(q3);
    const fl = clamp(P.flame);
    this.flick = Math.sin(this.time * 17) * 0.5 + Math.sin(this.time * 29.3) * 0.3 + Math.sin(this.time * 7.1) * 0.4;
    const gust = st.gust * (1 - st.shelter) * (1 - P.shield * 0.8);
    M.flame.visible = fl > 0.02;
    const h = fl * (1 + 0.14 * this.flick) * (1 - 0.35 * gust);
    M.flame.scale.set(0.55 + 0.5 * fl, Math.max(0.05, h), 0.55 + 0.5 * fl);
    M.flame.rotation.set(st.wind.z * -0.4 * gust - sx * 0.4, 0, st.wind.x * -0.5 * gust - sz * 0.4 + this.flick * 0.05);
    M.halo.visible = fl > 0.02;
    (M.halo.material as THREE.ShaderMaterial).uniforms.uGlow.value = fl * (0.85 + 0.1 * this.flick);
    L.updateMatrixWorld(true);
    this.flameWorld.set(0, -0.18, 0).applyMatrix4(L.matrixWorld);

    // Wing
    const open = clamp(this.wingOpen.step(P.mode === 'glide' ? 1 : 0, dt * 1.4), 0, 1.15);
    M.wing.visible = open > 0.03;
    if (M.wing.visible) {
      const bank = P.roll * N.fly;
      this.wingAt(M.wing.position, bank);
      M.wing.rotation.set(-0.06 + clamp(P.velocity.y * 0.02, -0.2, 0.2), 0, bank);
      M.wing.scale.set(clamp(open, 0.08, 1.05), 0.6 + 0.4 * open, 0.7 + 0.3 * open);
      const g = M.wingCloth.geometry.attributes.position as THREE.BufferAttribute;
      for (let r = 0; r <= 9; r++)
        for (let c = 0; c <= 24; c++) {
          const s = (c / 24) * 2 - 1;
          const t = r / 9;
          const p = wingPoint(s, t, 1 + 0.12 * Math.sin(this.time * 3));
          const fl2 = t * t * (0.018 + 0.03 * st.gust) * Math.sin(this.time * 21 - t * 5 + s * 9);
          g.setXYZ(r * 25 + c, p[0], p[1] + fl2, p[2]);
        }
      g.needsUpdate = true;
      M.wingCloth.geometry.computeVertexNormals();
    }

    // Page being read
    M.page.visible = this.gesture === 'read' && this.gestureT > 0.25;
    if (M.page.visible) {
      v1.set(-0.05, -0.02, 0.06).applyMatrix4(B.handL.matrixWorld);
      this.toLocal(v1, M.page.position);
      M.page.position.x -= 0.03;
      M.page.rotation.set(-0.75, 0, 0.06 + 0.03 * Math.sin(this.time * 9) * st.gust);
    }

    // The satchel slides round to the back when it has a passenger.
    this.carry = damp(this.carry, this.riding ? 1 : 0, 6, dt);
    const k = this.carry;
    // Between times it hangs from its strap: left behind when she sets off, thrown forward when she stops, and knocked out by each step.
    v2.set(0.175, 0.06, -0.07).applyMatrix4(B.hips.matrixWorld);
    if (jump) {
      this.slungAt.copy(v2);
      this.slungV.set(0, 0, 0);
      this.slungX.set(0);
      this.slungZ.set(0);
      this.slungY.set(0);
    }
    v3.subVectors(v2, this.slungAt).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 14);
    this.slungAt.copy(v2);
    v4.subVectors(v3, this.slungV).multiplyScalar(1 - Math.exp(-22 * dt));
    this.slungV.add(v4);
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    // What it is given is a change of speed, so a slow frame gives it no more than a quick one.
    this.slungX.v += (v4.x * sy + v4.z * cy) * 1.5;
    this.slungZ.v -= (v4.x * cy - v4.z * sy) * 1.7;
    this.slungY.v -= v4.y * 0.32;
    // The coat and her hip are on the inside of it, so that way it hardly goes.
    // However far she leans, it would rather hang straight.
    const bent = Math.asin(clamp(-v5.set(0, 0, 1).applyQuaternion(B.hips.quaternion).y, -1, 1));
    const fore = 0.5 * Math.tanh(this.slungX.step(0, dt) / 0.5) - 0.6 * bent;
    const out = this.slungZ.step(0, dt);
    if (out < -0.04) this.slungZ.v -= (out + 0.04) * 60 * dt;
    const side = 0.34 * Math.tanh((out < 0 ? out * 0.35 : out) / 0.34);
    const drop = clamp(this.slungY.step(0, dt), -0.028, 0.022);
    // It turns about the place where the strap comes over her hip, a hand's breadth above it.
    q2.copy(B.hips.quaternion).invert();
    q1.setFromEuler(e1.set(fore, 0, side))
      .premultiply(q2)
      .multiply(B.hips.quaternion)
      .slerp(HOME, k);
    M.satchel.position.set(0, -0.09 + drop * (1 - k), 0).applyQuaternion(q1);
    M.satchel.position.x += lerp(0.178, 0, k);
    M.satchel.position.y += lerp(-0.03, 0.2, k) + 0.09;
    M.satchel.position.z += lerp(-0.07, -0.21, k);
    M.satchel.quaternion.copy(q1).multiply(q3.setFromAxisAngle(Y, lerp(1.95, Math.PI, k)));
    M.pouch.visible = k > 0.4;
    M.satchel.scale.setScalar(lerp(1, 1.5, k));
    this.seat.set(0, 0.33, -0.2).applyMatrix4(B.hips.matrixWorld);

    // Cloth
    const rainy = Math.max(smooth(0.35, 0.9, st.storm), 0.8 * clamp(this.shower));
    // It takes a minute or two to dry, and none of the weather comes into the lock-up.
    const falling = st.lockup ? 0 : rainy;
    this.wet = P.mode === 'swim' ? 1 : falling > this.wet ? damp(this.wet, falling, 0.15, dt) : damp(this.wet, falling, 0.022, dt);
    SOAK.value = this.wet;
    // Creases deepen in the crook of an arm and behind a knee.
    const crook = (n: string) => {
      const { x, y, z } = B[n].quaternion;
      return clamp(Math.hypot(x, y, z) * 1.5);
    };
    BEND.value.set(crook('elbowL'), crook('elbowR'), crook('kneeL'), crook('kneeR'));
    for (let i = 0; i < 2; i++) {
      // How far the forearm is out of line with the upper arm, whichever way it is twisted.
      const bone = i ? 'elbowR' : 'elbowL';
      v1.copy(this.rest[i ? 'handR' : 'handL'])
        .sub(this.rest[bone])
        .normalize();
      const bent = Math.acos(clamp(v2.copy(v1).applyQuaternion(B[bone].quaternion).dot(v1), -1, 1));
      M.elbows[i].scale.setScalar(lerp(0.6, 1, smooth(1, 1.9, bent)));
    }
    // The cape is out only while it is carrying her.
    const aloft = P.mode === 'glide';
    if (aloft) this.hangCloth(M.cape, M.capeRest, 'chest', dt, st, jump || !M.capeMesh.visible);
    M.capeMesh.visible = aloft;
    this.crouched = P.crouch ?? 0;
    this.hangCloth(M.skirt, M.skirtRest, 'hips', dt, st, jump);
    // Hair: down, and wherever the wind and the running send it.
    const H = M.hair;
    H.time.value = this.time;
    // On her hunkers in the grass she is under most of it.
    const airy = 1.25 * Math.pow(BREEZE.force, 0.8) * (1 - 0.5 * (P.crouch ?? 0));
    const lift = 0.3 * smooth(0.7, 1.5, BREEZE.force) * Math.sin(this.time * 6.1);
    v1.set(BREEZE.x * airy, -1 + lift, BREEZE.z * airy).addScaledVector(P.velocity, -0.1);
    v1.y = clamp(v1.y, -2.2, 0.4);
    B.head.matrixWorld.decompose(v2, q1, v3);
    // Heavier as her head comes up, light as it drops: that is what makes it bounce at a run.
    const rise = jump ? 0 : (v2.y - this.crown) / Math.max(dt, 1e-3);
    this.crown = v2.y;
    const heave = damp(this.bob, rise, 20, dt);
    v1.y -= clamp((heave - this.bob) / Math.max(dt, 1e-3) / 9.8, -0.7, 0.9) * 0.7;
    this.bob = heave;
    v1.clampLength(0, 2.4).applyQuaternion(q1.invert());
    // With the wind behind her it comes round her face for a moment in a gust, and not at all while somebody is talking to her.
    const across = this.listening || st.cinematic ? 0.3 : 0.55 + 0.6 * BREEZE.gust;
    if (v1.z > across) v1.z = across + 0.15 * (v1.z - across);
    // It swings past where it is going and back again.
    const pull = H.pull.value;
    const hs = Math.min(dt, 1 / 30);
    this.hairV.addScaledVector(v3.subVectors(v1, pull), 110 * hs).multiplyScalar(Math.exp(-8 * hs));
    pull.addScaledVector(this.hairV, hs);
    if (jump) {
      pull.copy(v1);
      this.hairV.set(0, 0, 0);
    }
  }

  /**
   * The coat goes where the thighs go. The front of each side is carried by a leg coming
   * forward, the back by a leg going back, and the panels between share the difference.
   */
  private drape(cl: Cloth, rest: Float32Array) {
    const h = this.rest.hips;
    let most = 0;
    for (let s = 0; s < 2; s++) {
      const e = this.bones[s ? 'thighR' : 'thighL'].quaternion;
      // Angle of the thigh about the hips' own side axis, forward positive.
      this.swingOf[s] = clamp(-2 * Math.atan2(e.x, e.w), -1, 1.9);
      most = Math.max(most, Math.abs(this.swingOf[s]));
    }
    const [l, r] = this.swingOf;
    const m = this.bones.hips.matrixWorld;
    for (let i = 0; i < rest.length; i += 3) {
      const x = rest[i];
      const y = rest[i + 1];
      const z = rest[i + 2];
      const left = smooth(-0.11, 0.11, x);
      const front = smooth(-0.1, 0.1, z);
      const fwd = Math.max(l, 0) * left + Math.max(r, 0) * (1 - left);
      const back = Math.min(l, 0) * left + Math.min(r, 0) * (1 - left);
      const a = (fwd * front + back * (1 - front)) * smooth(1.0, 0.84, y);
      const sn = Math.sin(a);
      const cs = Math.cos(a);
      // Above the joint of the leg it only shares the lift, or the back of the waist would be turned out over her coat.
      const above = Math.max(0, y - 0.885);
      const dy = Math.min(0, y - 0.885);
      // Room for the leg: the cloth stands off a little as it is lifted.
      const dz = z + (front * 2 - 1) * 0.03 * Math.min(1, Math.abs(a));
      v1.set(
        x * (1 + 0.1 * Math.min(1, Math.abs(a))),
        0.885 + above + dy * cs + dz * sn * (1 - 0.8 * smooth(0, 0.08, above)) - h.y,
        dz * cs - dy * sn - h.z,
      ).applyMatrix4(m);
      cl.goal[i] = v1.x;
      cl.goal[i + 1] = v1.y;
      cl.goal[i + 2] = v1.z;
    }
    cl.shape = 0.14 + 0.16 * smooth(0.3, 1.2, most);
    this.blow(cl, rest);
  }
  private swingOf = [0, 0];

  /** Down the wind the skirts stand out and beat; on the other side they lie against her legs. */
  private blow(cl: Cloth, rest: Float32Array) {
    const force = BREEZE.force * (1 - 0.6 * this.crouched);
    if (force < 0.02) return;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    // The wind in her own space: x to her left, z ahead.
    const wx = BREEZE.x * c - BREEZE.z * s;
    const wz = BREEZE.x * s + BREEZE.z * c;
    // Her arms hang in front of the cloth on that side, and it cannot blow out through them.
    const B = this.bones;
    v3.setFromMatrixPosition(B.elbowL.matrixWorld);
    v4.setFromMatrixPosition(B.handL.matrixWorld).addScaledVector(v1.setFromMatrixPosition(B.handL.matrixWorld).sub(v3), 0.35);
    v5.setFromMatrixPosition(B.elbowR.matrixWorld);
    v6.setFromMatrixPosition(B.handR.matrixWorld).addScaledVector(v1.setFromMatrixPosition(B.handR.matrixWorld).sub(v5), 0.35);
    for (let i = 0; i < rest.length; i += 3) {
      const down = Math.max(0, 0.97 - rest[i + 1]);
      if (down === 0) continue;
      const x = rest[i];
      const z = rest[i + 2];
      const out = (x * wx + z * wz) / Math.max(0.05, Math.hypot(x, z));
      const lee = smooth(-0.35, 0.7, out);
      const beat = Math.sin(this.time * (7 + 4 * force) - down * 13 + x * 7 + z * 5);
      // How far the cloth has turned out from hanging straight.
      const a = Math.min(0.95, force * (0.1 + 0.55 * lee)) + beat * (0.03 + 0.17 * lee) * Math.min(1.2, force);
      let far = down * Math.sin(a) * Math.min(1, down * 6);
      if (far > 0.02) far = this.heldBy(v3, v4, cl.goal, i, this.heldBy(v5, v6, cl.goal, i, far));
      cl.goal[i] += BREEZE.x * far;
      cl.goal[i + 1] += down * (1 - Math.cos(a)) * 0.9;
      cl.goal[i + 2] += BREEZE.z * far;
    }
  }
  private crouched = 0;
  /** How far over she leans against the wind, to the side and forward, and how narrow it makes her eyes. */
  private windX = 0;
  private windZ = 0;
  private wince = 0;
  /** How far a bit of cloth can go down the wind before it meets the arm between `elbow` and `tip`. */
  private heldBy(elbow: THREE.Vector3, tip: THREE.Vector3, at: Float32Array, i: number, far: number): number {
    const tall = elbow.y - tip.y;
    const t = clamp(tall > 0.02 ? (elbow.y - at[i + 1]) / tall : 1);
    const x = lerp(elbow.x, tip.x, t) - at[i];
    const y = lerp(elbow.y, tip.y, t) - at[i + 1];
    const z = lerp(elbow.z, tip.z, t) - at[i + 2];
    const along = x * BREEZE.x + z * BREEZE.z;
    if (along < 0 || along > far + 0.08) return far;
    const beside = Math.hypot(x * BREEZE.z - z * BREEZE.x, y);
    return lerp(far, Math.max(0, along - 0.055), smooth(0.17, 0.07, beside));
  }

  /**
   * The cape streams out behind her as she runs, in one sweep with a ripple
   * down it. Left to the wind alone it crumples up round her neck.
   */
  private stream(cl: Cloth, rest: Float32Array, st: GameState) {
    const r = this.rest.chest;
    mat.copy(this.bones.chest.matrixWorld);
    const { velocity: v } = st.player;
    const open = 0.3 * (1 - st.shelter * 0.75);
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const ax = st.wind.x * open - v.x;
    const az = st.wind.z * open - v.z;
    // Lying along the wind under the sail, she has it running down her back instead of lifting the cloth.
    const upright = clamp(mat.elements[5]) ** 2;
    const back = clamp(-(ax * s + az * c) / 9) * lerp(0.15, 1, upright);
    const side = clamp((ax * c - az * s) / 9, -1, 1);
    this.air = damp(this.air, back, 5, this.lastDt);
    this.airX = damp(this.airX, side, 5, this.lastDt);
    const angle = this.air * 0.8;
    const wave = 0.03 + 0.13 * this.air;
    const top = 1.42;
    let lifted = 0;
    {
      // How each upper arm has swung from where it hangs, seen from the chest. Its twist is no matter to the cloth.
      q1.setFromRotationMatrix(mat).invert();
      for (let i = 0; i < 2; i++) {
        const [arm, elbow] = i ? (['armR', 'elbowR'] as const) : (['armL', 'elbowL'] as const);
        v1.setFromMatrixPosition(this.bones[elbow].matrixWorld).sub(v2.setFromMatrixPosition(this.bones[arm].matrixWorld));
        v1.applyQuaternion(q1).normalize();
        v2.subVectors(this.rest[elbow], this.rest[arm]).normalize();
        // Cloth is not a sleeve: it goes some of the way, and the arm under it lifts the rest.
        this.swung[i].setFromUnitVectors(v2, v1).slerp(HOME, 0.3);
        lifted = Math.max(lifted, 1 - v1.dot(v2));
      }
    }
    for (let i = 0; i < rest.length; i += 3) {
      const x = rest[i];
      const z = rest[i + 2];
      const down = Math.max(0, top - rest[i + 1]);
      const behind = smooth(0.08, -0.1, z);
      const a = (angle + wave * Math.sin(this.time * 9.5 - down * 11 + x * 5) * Math.min(1, down * 5)) * behind;
      const y = down > 0 ? top - down * Math.cos(a) : rest[i + 1];
      v1.set(x + this.airX * down * 0.35 * behind - r.x, y - r.y, z - down * Math.sin(a) - r.z);
      {
        // Over the shoulder it lies on the sleeve, and goes where that goes.
        const w = smooth(0.05, 0.23, Math.abs(x)) * smooth(0, 0.12, down) * lerp(0.15, 0.92, smooth(-0.13, 0.03, z));
        if (w > 0) {
          const o = this.rest[x > 0 ? 'armL' : 'armR'];
          v2.set(o.x - r.x, o.y - r.y, o.z - r.z);
          v3.subVectors(v1, v2)
            .applyQuaternion(this.swung[x > 0 ? 0 : 1])
            .add(v2);
          v1.lerp(v3, w);
        }
      }
      v1.applyMatrix4(mat);
      cl.goal[i] = v1.x;
      cl.goal[i + 1] = v1.y;
      cl.goal[i + 2] = v1.z;
    }
    cl.shape = lerp(0.05, 0.2, Math.max(this.air, smooth(0.05, 0.6, lifted)));
  }
  private swung = [new THREE.Quaternion(), new THREE.Quaternion()];
  private air = 0;
  private crown = 0;
  private bob = 0;
  private hairV = new THREE.Vector3();
  private airX = 0;
  private lastDt = 0;

  private hangCloth(cl: Cloth, rest: Float32Array, bone: string, dt: number, st: GameState, jump: boolean) {
    const B = this.bones;
    const b = B[bone];
    const r = this.rest[bone];
    mat.copy(b.matrixWorld);
    for (let i = 0; i < rest.length; i += 3) {
      v1.set(rest[i] - r.x, rest[i + 1] - r.y, rest[i + 2] - r.z).applyMatrix4(mat);
      cl.goal[i] = v1.x;
      cl.goal[i + 1] = v1.y;
      cl.goal[i + 2] = v1.z;
    }
    const at = (o: THREE.Bone, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld);
    if (cl === this.model.skirt) {
      this.drape(cl, rest);
      at(B.thighL, this.caps[0].a);
      at(B.kneeL, this.caps[0].b);
      at(B.thighR, this.caps[1].a);
      at(B.kneeR, this.caps[1].b);
      this.caps[2].a.copy(this.caps[0].b);
      at(B.ankleL, this.caps[2].b);
      this.caps[3].a.copy(this.caps[1].b);
      at(B.ankleR, this.caps[3].b);
      for (const [end, x] of [
        [this.caps[4].a, 0.045],
        [this.caps[4].b, -0.045],
      ] as const)
        end.set(x, -0.02, -0.008).applyMatrix4(B.hips.matrixWorld);
    } else {
      this.lastDt = dt;
      this.stream(cl, rest, st);
      const c = this.capeCaps;
      v1.set(0, 0.1, 0.02).applyMatrix4(B.chest.matrixWorld);
      c[0].a.copy(v1);
      at(B.spine, c[0].b);
      at(B.armL, c[1].a);
      at(B.armR, c[1].b);
      c[2].a.copy(c[1].a);
      at(B.elbowL, c[2].b);
      c[3].a.copy(c[1].b);
      at(B.elbowR, c[3].b);
      at(B.spine, c[4].a);
      at(B.hips, c[4].b);
    }
    const open = 1 - st.shelter * 0.75;
    cl.wind.set(st.wind.x, 0, st.wind.z).multiplyScalar((0.35 + st.gust * 0.9) * open);
    cl.gust = st.gust * open * Math.min(1, Math.hypot(st.wind.x, st.wind.z));
    // moving through the air is wind too
    cl.wind.addScaledVector(st.player.velocity, cl !== this.model.skirt ? -0.03 : st.player.mode === 'glide' ? -0.1 : -0.13);
    cl.floor = -1e9;
    if (jump) cl.reset();
    cl.update(dt);
  }
}
