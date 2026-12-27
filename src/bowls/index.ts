/**
 * Road bowling, as they still play it in Cork and Armagh: an iron ball, an open road, and the fewest throws to the end of it.
 * The core hands over the player and the camera while `active`.
 */
import * as THREE from 'three';
import { upTo, worth } from '../game/shells';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, lerp, smooth } from '../core/math';
import type { Collider, Ctx, GameState, Life, Pastime, Sport, StoryLine, World } from '../core/types';
import type { Play } from '../gaa/play';
import { fieldstone, stone } from '../game/stone';
import { patch } from '../game/timber';
import { findCourse, type Course, type Mark } from './course';
import { Dust } from './dust';
import { Hud } from './hud';
import { Pat } from '../pastime/after';
import type { Ending } from '../pastime/finish';
import { CALM, buzz } from '../pastime/feel';
import { Kind, Still } from '../pastime/kind';
import { across, nearer } from '../pastime/small';
import { even, Form } from '../game/form';
import { HALF, Iron, R } from './iron';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  screen: HTMLElement;
  say(lines: StoryLine[]): void;
}

const KEY = 'skerrylight:bowls';
/** Seconds to wind up to the hardest throw, then it falls away again. */
const FILL = 1.15;
/** Metres a second, softest and hardest. */
const SPEED = [8, 25];
const RUN = 5.6;
/** How far behind the mark she starts. */
const BACK = 5.2;
const LEAP = 0.5;
/** How far she can turn from the line of the road. */
const TURN = 0.8;
/** Pattern Day's short game: three throws, and full marks for this many metres apiece. */
const THREE_THROWS = 3;
const GREAT = 82;
/** However it goes, nobody is on the road all day. */
const MOST = 14;
const DOTS = 12;
/** The best the postman ever did, as a share of the road. */
const POSTMAN = 82;

const WORDS = {
  ready: [
    [{ text: 'The iron is the weight of a small cat.', hold: 3.2 }, { text: 'Fewest throws to the bottom of the road wins.', hold: 3.8 }],
    [{ text: 'You throw it, and you walk after it, and you throw it again.', hold: 4.2 }, { text: 'Bosun has been training for this his whole life.', hold: 3.8 }],
  ],
  far: ['A mighty shot!', 'Look at her go!', 'Down the middle!'],
  farGrass: ['A mighty shot!', 'Look at her go!', 'What a throw!'],
  fair: ['Good bowl', 'Grand', 'That will do'],
  poor: ['A bit short', 'Not far, that one', 'It ran out of puff'],
  poorGrass: ['Into the ditch', 'The road went the other way', 'We never saw that one'],
  record: [[{ text: 'The postman did it in one more, and he had the bicycle.', hold: 4.2 }]],
  done: [[{ text: "It's a lovely road, when you're in no hurry.", hold: 3.8 }], [{ text: 'Bosun would have carried it, he says, if anybody had asked.', hold: 4.2 }]],
};

type Phase = 'aim' | 'load' | 'run' | 'roll' | 'rest' | 'over';

const v = new THREE.Vector3();
const w = new THREE.Vector3();

/** The road as something to take up, or null on an island without one long enough. */
export function create(ctx: Ctx, deps: Deps): (Pastime & { par: number }) | null {
  const course = findCourse(deps.world);
  if (!course) return null;
  const from: Mark = course.at(0, 0, { x: 0, z: 0, yaw: 0 });
  const { x, z } = course.at(-BACK - 1, 1.1, { x: 0, z: 0, yaw: 0 });
  return {
    id: 'bowls', label: 'the road bowls', chart: 'Road bowls', sport: new Bowls(ctx, deps, course),
    position: new THREE.Vector3(from.x, deps.world.heightAt(from.x, from.z), from.z), radius: 6.5, rank: 1,
    start: { x, z, yaw: from.yaw }, hour: 0.42, lit: 2, par: Math.ceil(course.length / POSTMAN),
  };
}

class Bowls implements Sport {
  readonly object = new THREE.Group();
  readonly colliders: Collider[] = [];
  active = false;

  private hud: Hud;
  private iron: Iron;
  private dust = new Dust();
  /** Seconds the throw is still held for as it leaves her hand, and how far the view is pushed on after it. */
  private jolt = 0;
  private punch = 0;
  private device: Input['device'] = 'keyboard';
  private rng: () => number;
  private ball: THREE.Mesh;
  private dots: THREE.Points;
  private dotSize = { value: 720 };
  private sop = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private phase: Phase = 'aim';
  private t = 0;
  private throws = 0;
  private rests: number[] = [];
  /** Metres along the road: the mark she throws from, and where the iron is now. */
  private from = 0;
  private s = 0;
  /** Which way the road goes at the mark, and how far off it she is aiming: positive to the left. */
  private yaw = 0;
  private aim = 0;
  private power = 0;
  private lean = 0;
  private mark = new THREE.Vector3();
  private road: Mark = { x: 0, z: 0, yaw: 0 };
  private next: Mark = { x: 0, z: 0, yaw: 0 };
  private play1: Play;
  private wasHeld = false;
  private rolled = 0;
  private told = 0;
  private still = new Still();
  private owed = new Kind(KEY);
  private stride = 0.5;
  private last = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private heading = 0;
  /** 0 on the road, 1 in the long grass, where the camera has to look down. */
  private deep = 0;
  private cut = true;
  /** The slice of time just played, for what only has to be drawn. */
  private step = 0;
  private spin = new THREE.Quaternion();
  private axis = new THREE.Vector3();
  private fetching = { at: new THREE.Vector3(), yaw: 0 };

  constructor(private ctx: Ctx, private deps: Deps, private course: Course) {
    this.hud = new Hud(deps.screen);
    this.pat = new Pat(ctx, deps.state, deps.world, deps.life);
    this.iron = new Iron(deps.world, deps.colliders);
    this.rng = ctx.rng('bowls-dust');
    this.object.add(this.dust.object);
    this.play1 = { sport: 'football', move: 'bowl', t: -2, load: 0, power: 0, ball: this.iron.position, hold: new THREE.Vector3() };

    const own = <T extends { dispose(): void }>(x: T): T => (this.trash.push(x), x);
    // A band of white paint, so that it can be seen to turn and to be found again.
    const g = own(new THREE.SphereGeometry(R, 24, 16));
    const n = g.attributes.position.count;
    const color = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const band = Math.abs(g.attributes.position.getX(i)) < R * 0.24;
      color.set(band ? [0.85, 0.83, 0.76] : [0.09, 0.095, 0.1], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    this.ball = new THREE.Mesh(g, own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 })));
    this.ball.castShadow = true;
const dg = own(new THREE.BufferGeometry());
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DOTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.dots = new THREE.Points(dg, own(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uPx: this.dotSize },
      vertexShader: /* glsl */ `uniform float uPx;
        void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v;
          gl_PointSize = clamp(0.15 * projectionMatrix[1][1] * uPx * 0.5 / max(0.5, -v.z), 0.009 * uPx, 0.02 * uPx); }`,
      fragmentShader: /* glsl */ `void main() { float d = length(gl_PointCoord * 2.0 - 1.0); float a = smoothstep(1.0, 0.75, d); if (a < 0.01) discard;
          gl_FragColor = vec4(mix(vec3(0.12, 0.09, 0.05), vec3(1.25, 0.98, 0.52), smoothstep(0.86, 0.6, d)), a); }`,
    })));
    this.dots.frustumCulled = false;
    // After the sea and the puddles, which would otherwise paint over them.
    this.dots.renderOrder = 13;
    // The sop: a tuft of grass left on the road to aim at.
    const blade = own(new THREE.ConeGeometry(0.045, 1.05, 4).translate(0, 0.5, 0));
    const green = own(new THREE.MeshLambertMaterial({ color: 0xe8dc8a }));
    for (let i = 0; i < 11; i++) {
      const b = new THREE.Mesh(blade, green);
      const a = i * 2.4;
      b.position.set(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08);
      b.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      this.sop.add(b);
    }
    this.finish();
    const wood = own(new THREE.CylinderGeometry(0.022, 0.03, 1.7, 6).translate(0, 0.8, 0));
    const rag = own(new THREE.PlaneGeometry(0.62, 0.34, 6, 2).translate(0.33, 1.44, 0));
    const p = rag.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i), p.getY(i) * (1 - 0.06 * p.getX(i)) - 0.12 * p.getX(i) ** 2, 0.07 * Math.sin(p.getX(i) * 9));
    rag.computeVertexNormals();
    this.peg.add(
      new THREE.Mesh(wood, own(new THREE.MeshLambertMaterial({ color: 0x8a7350 }))),
      new THREE.Mesh(rag, own(new THREE.MeshLambertMaterial({ color: 0xd8352a, side: THREE.DoubleSide }))),
    );
    this.peg.traverse((o) => (o.castShadow = true));
    this.peg.visible = false;
    this.object.add(this.peg);
    this.object.add(this.ball, this.dots, this.sop);
    this.ball.visible = this.dots.visible = this.sop.visible = false;
  }

  /** Two whitewashed stones and a line, where the road ends. */
  private finish(): void {
    const own = <T extends { dispose(): void }>(x: T): T => (this.trash.push(x), x);
    const { course, road, deps } = this;
    const white = own(fieldstone(0x8d887c, 0.94));
    for (const s of [0, course.length]) {
      for (const side of [-1, 1]) {
        const { x, z } = course.at(s, side * (HALF + 0.55), road);
        const m = new THREE.Mesh(own(stone(0.36, s + side * 1.7)), white);
        const y = deps.world.heightAt(x, z);
        m.position.set(x, y + 0.12, z);
        m.rotation.y = s + side;
        m.castShadow = m.receiveShadow = true;
        this.object.add(m);
        this.colliders.push({ kind: 'cylinder', x, z, r: 0.3, y0: y - 1, y1: y + 0.4 });
      }
      // The line itself follows the ground.
      const pos: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= 12; i++) {
        // drawn by hand with a brush, over a rough road
        const wander = 0.03 * Math.sin(i * 1.7 + s) + 0.015 * Math.sin(i * 4.1);
        for (const d of [wander - 0.07, wander + 0.07]) {
          const { x, z } = course.at(s + d, ((i / 12) * 2 - 1) * HALF, road);
          pos.push(x, deps.world.heightAt(x, z) + 0.08, z);
        }
        if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
      }
      const g = own(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      const paint = own(new THREE.MeshStandardMaterial({ color: 0xc9c3b2, roughness: 0.95, transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
      patch(paint, 'road-paint', '', /* glsl */ `
        float worn = veil(vAt.xz * 7.0) * 0.6 + veil(vAt.xz * 31.0) * 0.4;
        diffuseColor.rgb *= 0.75 + 0.4 * worn;
        diffuseColor.a = 0.92 * smoothstep(0.24, 0.44, worn);
        rise = 0.0;`, '');
      const line = new THREE.Mesh(g, paint);
      line.receiveShadow = true;
      line.renderOrder = 2;
      this.object.add(line);
    }
  }

  private get best(): number {
    try {
      return Number(localStorage.getItem(`${KEY}:${this.ctx.seed}`)) || 0;
    } catch {
      return 0;
    }
  }
  /** Once she has beaten him he goes out at dawn, and does it in one fewer. */
  private form = new Form(`${KEY}:form`);
  private get keen(): boolean {
    return this.form.level > 0;
  }
  private get postman(): number {
    return Math.ceil(this.course.length / POSTMAN) - (this.keen ? 1 : 0);
  }
  /** Which day of his is being thrown against: no two of them went the same way. */
  private day = 0;
  private goes = 0;
  /** His best as it stood when she set out. */
  private rival = 0;

  /** Where the postman got to with throw number `n` on his best day, metres along. His third found the ditch. */
  private postmanAt(n: number): number {
    const { postman, course } = this;
    if (n >= postman) return course.length;
    const share = (k: number): number => 1 + 0.16 * Math.sin(k * 2.3 + 0.7 + this.day * 1.9) - (k === 3 - (this.day % 2) ? 0.3 : 0);
    let all = 0;
    let his = 0;
    for (let k = 1; k <= postman; k++) {
      all += share(k);
      if (k <= n) his = all;
    }
    return (course.length * his) / all;
  }
  private peg = new THREE.Group();
  /** A stick at the side of the road with a red rag on it: his mark for this throw. */
  private setPeg(): void {
    const { peg, course, road, deps } = this;
    const s = this.postmanAt(this.throws);
    peg.visible = this.throws < this.postman && s > this.from + 8;
    this.hud.rival(s / course.length);
    if (!peg.visible) return;
    const { x, z, yaw } = course.at(s, HALF + 0.35, road);
    peg.position.set(x, deps.world.heightAt(x, z), z);
    peg.rotation.set(0.05, yaw + Math.PI / 2, -0.08);
  }

  prompt(): string | null {
    const { state } = this.deps;
    return state.lit >= 2 && state.storm < 0.45 && !state.player.riding ? 'Bowl the road' : null;
  }

  use(): void {
    this.begin();
  }

  begin(how?: string): void {
    if (this.active) return;
    this.three = how === 'three';
    this.active = true;
    this.hud.show(true);
    this.afresh();
    this.deps.say(WORDS.ready[this.told++ % WORDS.ready.length]);
  }

  private afresh(): void {
    this.throws = 0;
    this.day = even.on ? 0 : this.goes++;
    this.rival = this.postman;
    this.still.reset();
    this.rests.length = 0;
    this.hud.rests(this.rests);
    this.hud.over(null);
    this.pat.end();
    this.ending = null;
    this.hud.word('Throw', 'hold');
    this.stops.fill(0);
    this.s = 0;
    this.toMark();
  }

  /** On the road beside where the iron stopped, facing down it. */
  private toMark(): void {
    const { course, road, iron, deps } = this;
    this.from = this.s;
    this.yaw = this.ahead(this.from);
    course.at(this.from, 0, road);
    this.mark.set(road.x, deps.world.heightAt(road.x, road.z), road.z);
    this.aim = this.power = this.lean = 0;
    iron.moving = false;
    this.throws += 1;
    this.setPeg();
    this.go('aim');
    this.cut = true;
    const p = deps.state.player;
    p.velocity.set(0, 0, 0);
    p.mode = 'walk';
    p.gesture = 'none';
    p.play = this.play1;
    this.play1.t = -2;
    this.play1.load = 0;
    this.ball.visible = this.dots.visible = this.sop.visible = true;
    this.stand();
    // Out of the way, where he can see all of it.
    const side = course.at(this.from + 1.5, -HALF - 0.9, road);
    this.fetching.at.set(side.x, deps.world.heightAt(side.x, side.z), side.z);
    this.fetching.yaw = side.yaw;
    deps.life.placeDog(this.fetching.at, side.yaw);
    deps.life.command({ do: 'sit', at: this.fetching.at, yaw: side.yaw });
  }

  /** The way the road goes over the next stretch, rather than under her feet. */
  private ahead(s: number): number {
    const { x, z } = this.course.at(s, 0, this.road);
    const far = this.course.at(s + 26, 0, this.road);
    return Math.atan2(far.x - x, far.z - z);
  }

  private stand(): void {
    const a = this.yaw + this.aim;
    const p = this.deps.state.player;
    p.position.set(this.mark.x - Math.sin(a) * BACK, 0, this.mark.z - Math.cos(a) * BACK);
    p.position.y = this.deps.world.heightAt(p.position.x, p.position.z);
    p.yaw = a;
    p.grounded = true;
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  play(dt: number, input: Input): void {
    const { hud, iron, play1, course } = this;
    const p = this.deps.state.player;
    this.device = input.device;
    this.punch *= Math.exp(-7 * dt);
    // Everything holds for a beat as it leaves her hand.
    if (this.jolt > 0) {
      this.jolt -= dt;
      dt *= 0.1;
      this.deps.state.slow = 0.1;
    } else this.deps.state.slow = undefined;
    this.step = dt;
    this.t += dt;
    hud.update(dt);
    const asked = hud.ask(input);
    if (asked === 'leave') return this.stop();
    if (asked === 'again') this.afresh();
    const held = input.useHeld || input.jumpHeld;
    const press = held && !this.wasHeld;
    this.wasHeld = held;
    input.take('use');
    input.take('confirm');
    input.take('jump');

    if (this.phase === 'aim' || this.phase === 'load') this.still.update(dt, input);
    else this.still.reset();
    if (this.still.gone) return this.putAway('Whenever you are ready', 'Hold the button, and let go when the bar is full.');

    if (this.phase === 'aim' || this.phase === 'load') {
      const fine = this.phase === 'load' ? 0.35 : 0.6;
      this.aim = clamp(this.aim + input.look.x * fine - input.move.x * 0.55 * fine * dt, -TURN, TURN);
      this.stand();
      this.dotted();
    }
    hud.prod(this.phase === 'aim' && (this.throws < 2 || this.still.wondering));
    switch (this.phase) {
      case 'aim':
        play1.t = -2;
        play1.load = damp(play1.load, 0, 8, dt);
        hud.power(null);
        if (press && this.t > 0.25) this.go('load');
        break;
      case 'load': {
        // Up to the top, and back down for anyone who holds on too long.
        const k = this.t / FILL;
        this.power = k < 1 ? k : Math.max(0.35, 1 - (k - 1.12 > 0 ? (k - 1.12) * 0.55 : 0));
        play1.load = damp(play1.load, 1, 6, dt);
        hud.power(this.power);
        if (!held) {
          this.power = Math.max(0.12, this.power);
          play1.power = this.power;
          this.dots.visible = this.sop.visible = false;
          this.go('run');
          play1.t = -BACK / RUN;
          hud.power(null);
          hud.tip('');
        }
        break;
      }
      case 'run':
        this.runUp(dt);
        break;
      case 'roll':
        play1.t += dt;
        this.easeDown(dt);
        this.roll(dt, input);
        break;
      case 'rest':
      case 'over':
        play1.t += dt;
        if (play1.t > 0.9 || this.pat.on) p.play = null;
        if (this.phase === 'over' && this.ending) {
          if (!this.pat.on && this.t > 1.1) {
            this.bringBack();
            this.deps.say(this.spoken);
          }
          if ((this.pat.on && this.pat.told) || (press && this.t > 0.4)) {
            hud.over(this.ending);
            this.ending = null;
          }
        }
        this.pat.update(dt);
        if (this.phase === 'rest' && (this.t > 2.3 || (press && this.t > 0.5))) {
          if (this.throws >= Math.max(MOST, this.postman + 6) && !this.three) this.carried();
          else this.toMark();
        }
        break;
    }
    if (this.phase === 'aim' || this.phase === 'load' || this.phase === 'run') iron.position.copy(play1.hold);
    const best = this.best;
    hud.state(this.throws, best && !this.keen ? `Your best is ${best}` : `The postman's best is ${this.rival}`, course.length - this.s, this.s / course.length);
    this.tips(input.device);
  }

  /** Five strides, and the leap at the end of them. */
  private runUp(dt: number): void {
    const { play1, iron } = this;
    const { state, world } = this.deps;
    const p = state.player;
    const a = this.yaw + this.aim;
    play1.t = Math.min(0, play1.t + dt);
    const pace = RUN * smooth(clamp((play1.t + BACK / RUN + 0.12) / 0.3));
    const left = -play1.t * RUN;
    p.velocity.set(Math.sin(a) * pace, 0, Math.cos(a) * pace);
    p.position.set(this.mark.x - Math.sin(a) * left, 0, this.mark.z - Math.cos(a) * left);
    p.position.y = world.heightAt(p.position.x, p.position.z);
    p.yaw = a;
    this.stride += (pace * dt) / 1.9;
    if (this.stride > 1 && play1.t < -LEAP * 0.6) {
      this.stride -= 1;
      this.ctx.events.emit('player:step', { position: p.position, surface: 'shingle', speed: pace });
    }
    if (play1.t < 0) return;
    // Gone.
    const speed = lerp(SPEED[0], SPEED[1], this.power);
    // Along the slope of the road, and a touch above it.
    v.set(this.mark.x + Math.sin(a) * 8, 0, this.mark.z + Math.cos(a) * 8);
    const fall = (world.heightAt(v.x, v.z) - p.position.y) / 8;
    v.set(Math.sin(a), Math.max(-0.12, fall) + 0.07, Math.cos(a)).multiplyScalar(speed);
    iron.release(play1.hold, v);
    this.jolt = CALM ? 0 : 0.03 + 0.045 * this.power;
    this.punch = CALM ? 0 : 0.35 + 0.65 * this.power;
    buzz(this.device, 20 + 30 * this.power, 0.35 + 0.6 * this.power);
    this.dust.clear();
    // Off the toe of her boot, on the line.
    this.dust.burst(w.copy(p.position).setY(p.position.y + 0.05), v, 0.3 + 0.5 * this.power, true, this.rng);
    this.last.copy(iron.position);
    this.heading = a;
    this.rolled = this.deep = 0;
    this.go('roll');
    this.hud.power(null);
    this.ctx.events.emit('bowls:throw', { position: iron.position, power: this.power });
    this.deps.life.command({ do: 'fetch', ball: iron.position, to: iron.position });
  }

  private easeDown(dt: number): void {
    const { world, state } = this.deps;
    const p = state.player;
    p.velocity.multiplyScalar(Math.exp(-2.6 * dt));
    if (p.velocity.lengthSq() < 0.05) p.velocity.set(0, 0, 0);
    p.position.addScaledVector(p.velocity, dt);
    p.position.y = world.heightAt(p.position.x, p.position.z);
    p.yaw = this.yaw + this.aim;
  }

  private roll(dt: number, input: Input): void {
    const { iron, course, hud, road } = this;
    const { events } = this.ctx;
    // She leans, and swears it makes a difference.
    this.lean = damp(this.lean, clamp(input.move.x - input.look.x * 12, -1, 1), 7, dt);
    const near = course.nearest(iron.position.x, iron.position.z, this.s - 14, this.s + 24);
    iron.off = near.off;
    course.at(near.s, 0, road);
    this.deep = damp(this.deep, smooth(clamp((near.off - HALF) / 1.5)), 4, dt);
    const k = near.off < HALF && near.off > 0.05 ? (0.9 * (1 + 0.9 * this.owed.help) * near.off) / HALF / near.off : 0;
    iron.pull.x = (road.x - iron.position.x) * k;
    iron.pull.z = (road.z - iron.position.z) * k;
    const knock = iron.step(dt, this.lean);
    if (knock > 0.9) {
      this.dust.burst(iron.position, iron.velocity, clamp((knock - 0.9) / 4), near.off < HALF, this.rng);
      if (knock > 2.2) buzz(this.device, 16, 0.4);
    }
    if (knock > 0.9) events.emit('bowls:bounce', { position: iron.position, speed: knock });
    if ((this.rolled += dt) > 0.1) {
      this.rolled = 0;
      events.emit('bowls:roll', { position: iron.position, speed: iron.speed, road: near.off < HALF });
    }
    if (Math.abs(near.off) < 60) this.s = Math.max(near.s, 0);
    const { x, z } = iron.velocity;
    if (Math.hypot(x, z) > 1.5) {
      const turn = Math.atan2(x, z) - this.heading;
      this.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-3 * dt));
    }
    if (this.s >= course.length) return this.home();
    // In the sea, or over an edge: it is counted from where it left the road.
    if (iron.position.y < this.deps.state.tide - 0.1) iron.moving = false;
    if (iron.moving && this.t < 26) return;
    iron.moving = false;
    const gone = this.s - this.from;
    // For a word of advice at the end.
    if (this.deep > 0.5) this.stops[0]++;
    else if (gone < 42) this.stops[1]++;
    this.rests.push(clamp(this.s / course.length));
    hud.rests(this.rests);
    const grass = this.deep > 0.5;
    const said = gone > 78 ? (grass ? WORDS.farGrass : WORDS.far) : gone > 42 ? WORDS.fair : grass ? WORDS.poorGrass : WORDS.poor;
    hud.shout(`${said[this.throws % said.length]}`, 2);
    const ahead = Math.round(this.s - this.postmanAt(this.throws));
    // What became of a poor one, in as few words as will do.
    const why = gone > 42 ? '' : this.power < 0.6 ? '. Hold for longer next time' : this.deep > 0.5 ? '. The grass stopped it: aim down the middle' : '';
    hud.tip(`${Math.round(Math.max(0, gone))} metres. ${ahead > 0 ? `${ahead} m ahead of the postman` : ahead < 0 ? `The postman is ${-ahead} m ahead of you` : 'Level with the postman'}${why}`);
    const { position } = iron;
    this.deps.life.command({ do: 'sit', at: v.set(position.x + Math.cos(this.heading) * 0.7, position.y, position.z - Math.sin(this.heading) * 0.7), yaw: this.heading + Math.PI * 0.75 });
    this.go('rest');
    if (this.three && this.throws === THREE_THROWS) this.threeDone();
  }

  /** On Pattern Day it is how far three will go. */
  private three = false;
  private pat: Pat;
  private ending: Ending | null = null;
  private spoken: StoryLine[] = [];
  /** How many throws finished in the grass, and how many fell short on the road. */
  private stops = [0, 0];
  private threeDone(): void {
    const metres = Math.round(this.s);
    this.ctx.events.emit('sport:result', { id: 'bowls', score: 100 * clamp(metres / (THREE_THROWS * GREAT)), note: `${metres} metres` });
  }

  /** Off the road without having got to the end of it. */
  private putAway(result: string, hint: string): void {
    this.dots.visible = this.sop.visible = false;
    this.hud.power(null);
    this.hud.tip('');
    this.go('over');
    this.hud.over({ title: 'Road bowls', result, hint, again: 'Bowl again' });
  }
  /** Bosun has the last of it: he brings the bowl back up the road to her. After a bad day at it he lets it lie, and she goes to him. */
  private bringBack(): void {
    const { iron, heading } = this;
    const well = this.throws <= this.postman;
    const far = well ? 4.6 : 1.7;
    const { position: b } = iron;
    v.set(b.x - Math.sin(heading) * far, 0, b.z - Math.cos(heading) * far);
    this.pat.begin(v, heading, 1, well ? iron.position : null);
    this.cut = true;
  }

  private carried(): void {
    this.owed.went('badly');
    const metres = Math.round(this.s);
    if (!even.on) this.ctx.events.emit('sport:done', { id: 'bowls', score: 15 });
    this.putAway(`${metres} of ${Math.round(this.course.length)} metres, and Bosun carried it home`, 'Hold until the bar is all but full, then let go. Fewer throws, and further.');
  }

  private home(): void {
    const { hud, throws, best } = this;
    const record = !best || throws < best;
    try {
      if (record) localStorage.setItem(`${KEY}:${this.ctx.seed}`, String(throws));
    } catch { /* storage is off: it was still a good road */ }
    this.s = this.course.length;
    // The top line and the card both say so. This is only the first shout of it, and then it is out of the way of whatever is said.
    hud.shout(throws < this.postman ? 'Better than the postman!' : `Home in ${throws}`, 1.1);
    hud.word('Go on');
    this.ctx.events.emit('bowls:home', { position: this.iron.position, throws, record });
    const said = throws < this.postman ? WORDS.record : WORDS.done;
    this.spoken = said[this.told % said.length];
    if (this.three) this.threeDone();
    const score = upTo('bowls', clamp(100 - (throws - this.postman + (this.keen ? 0 : 1)) * 9, 25, 100), this.keen && !this.owed.help);
    if (!this.three) this.ctx.events.emit('sport:done', { id: 'bowls', score });
    this.go('over');
    const [ditch, short] = this.stops;
    const behind = throws - this.postman;
    // After the score, which goes by how much help there was.
    const { postman, keen } = this;
    const dawn = behind < 0 && !this.keen && !this.owed.help && this.form.raced(1, 3);
    if (behind > 2) this.form.raced(3, 3);
    this.owed.went(behind > 2 ? 'badly' : behind < 1 ? 'well' : 'so-so');
    this.ending = {
      title: behind < 0 ? 'Better than the postman' : behind ? 'Home' : 'Level with the postman', result: `${throws} throws`,
      shells: worth('bowls', score),
      best: record ? (best ? 'Your best yet' : undefined) : `Your best is ${best}`,
      hint: dawn ? `He heard. He will be out at dawn, and do it in ${postman - 1}. Match that for the third shell.`
        : keen && behind < 1 ? `That was the best he has in him. Nobody has ever done it in ${Math.min(throws, best || throws) - 1}.`
        : behind < 0 ? 'The fewer throws, the longer they will talk about it.'
        : ditch > 1 && ditch >= short ? `${ditch} throws finished in the grass. Lean on it as it comes to the corner, before it gets there.`
        : short > 1 ? `${short} throws were short. Hold until the bar is all but full, then let go.`
        : `The postman does it in ${postman}. Aim for the inside of the bend, and let the road carry it round.`,
      again: 'Bowl again',
    };
  }

  private tips(device: Input['device']): void {
    const { hud } = this;
    const touch = device === 'touch';
    const use = touch ? '<b>Throw</b>' : device === 'gamepad' ? '<kbd>A</kbd>' : '<kbd>Space</kbd>';
    if (this.phase === 'aim') {
      const turn = touch ? 'Drag to aim' : device === 'gamepad' ? 'Stick to aim' : 'Look or <kbd>A</kbd><kbd>D</kbd> to aim';
      hud.tip(this.still.wondering ? `Hold ${use}, and let go when the bar is full` : this.throws === 2 && this.peg.visible ? "The red rag is how far the postman's second got" : this.throws < 3 ? `${turn}. Hold ${use}, and let go at the top` : `Hold ${use} to throw`);
    } else if (this.phase === 'load') hud.tip('Let go when the bar is full');
    else if (this.phase === 'roll') hud.tip(this.t > 0.6 && this.throws < 4 ? `${touch ? 'Push left or right' : 'Lean with <kbd>A</kbd><kbd>D</kbd>'} to bend it round the corner` : '');
    else if (this.phase === 'over') hud.tip('');
  }

  /** Chalk dots along the way it would go, and the sop beyond them. */
  private dotted(): void {
    const a = this.yaw + this.aim;
    const { world } = this.deps;
    const at = this.dots.geometry.attributes.position as THREE.BufferAttribute;
    this.dotSize.value = this.ctx.renderer.domElement.height;
    for (let i = 0; i < DOTS; i++) {
      const d = 2 + i * 2.1;
      const x = this.mark.x + Math.sin(a) * d;
      const z = this.mark.z + Math.cos(a) * d;
      at.setXYZ(i, x, world.heightAt(x, z) + 0.14, z);
    }
    at.needsUpdate = true;
    const far = 2 + DOTS * 2.1 + 1.5;
    this.sop.position.set(this.mark.x + Math.sin(a) * far, 0, this.mark.z + Math.cos(a) * far);
    this.sop.position.y = world.heightAt(this.sop.position.x, this.sop.position.z);
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { world, state } = this.deps;
    const { eye, look, iron } = this;
    const p = state.player.position;
    let fov = 52;
    if (this.phase === 'aim' || this.phase === 'load' || this.phase === 'run') {
      const a = this.yaw + this.aim * (this.phase === 'aim' ? 1 : 0.9);
      const back = this.phase === 'aim' ? 4.6 : 4.1;
      // Over her left shoulder, high enough to see where the road goes.
      v.set(p.x - Math.sin(a) * back + Math.cos(a) * 1.25, p.y + 2.35, p.z - Math.cos(a) * back - Math.sin(a) * 1.25);
      w.set(this.mark.x + Math.sin(a) * 15, 0, this.mark.z + Math.cos(a) * 15);
      w.y = lerp(p.y, world.heightAt(w.x, w.z), 0.7) + 0.9;
    } else if (this.phase === 'roll') {
      // After it, low down, once it has gone past her.
      const k = smooth(clamp((this.t - 0.12) / 0.7));
      const b = iron.position;
      // From high enough, and turned enough, that the next of the road is seen in time to lean for it.
      const on = this.course.at(this.s + 20, 0, this.next);
      const bend = Math.atan2(on.x - b.x, on.z - b.z) - this.heading;
      const a = this.heading + clamp(Math.atan2(Math.sin(bend), Math.cos(bend)), -0.7, 0.7) * 0.6 * k;
      const back = lerp(6.4, 4.4, k);
      v.set(b.x - Math.sin(a) * back, b.y + lerp(2.1, 1.95, k) + this.deep * 1.1, b.z - Math.cos(a) * back);
      w.set(b.x + Math.sin(a) * 6 * k, 0, b.z + Math.cos(a) * 6 * k);
      w.y = lerp(b.y + 0.35, world.heightAt(w.x, w.z) + 0.5, 0.6 * k);
      fov = lerp(52, 60, clamp(iron.speed / 24) * k);
    } else {
      const a = this.heading + 0.5 + this.t * 0.16;
      const b = iron.position;
      v.set(b.x - Math.sin(a) * 3.6, b.y + 1.35 + this.deep * 1.1, b.z - Math.cos(a) * 3.6);
      w.set(b.x, b.y + 0.35, b.z);
      fov = 46;
    }
    if (this.pat.on) fov = this.pat.camera(innerHeight > innerWidth, v, w) - (innerHeight > innerWidth ? 12 : 0);
    v.y = Math.max(v.y, Math.max(world.heightAt(v.x, v.z), state.tide) + 0.55);
    if (this.cut) {
      eye.copy(v);
      look.copy(w);
      this.cut = false;
    }
    const quick = this.phase === 'roll' ? 9 : 5;
    eye.lerp(v, 1 - Math.exp(-quick * dt));
    look.lerp(w, 1 - Math.exp(-(quick + 3) * dt));
    position.copy(eye);
    target.copy(look);
    return (innerHeight > innerWidth ? fov + 12 : nearer(fov, this.phase === 'roll' ? 0.22 : 0.1)) * (1 - 0.055 * this.punch);
  }

  update(): void {
    if (!this.active) return;
    const { iron, ball, last, axis, spin } = this;
    ball.position.copy(iron.position);
    // Never too small to follow down the road.
    const { camera } = this.ctx;
    ball.scale.setScalar(this.phase === 'roll' ? Math.max(1, (across(16, camera.fov) * camera.position.distanceTo(ball.position)) / (2 * R)) : 1);
    if (iron.moving || this.phase === 'roll') {
      axis.set(iron.position.z - last.z, 0, last.x - iron.position.x);
      const d = axis.length();
      if (d > 1e-5) ball.quaternion.premultiply(spin.setFromAxisAngle(axis.divideScalar(d), d / R));
    }
    last.copy(iron.position);
    this.dust.update(this.step, ball.position, R * ball.scale.x, this.phase === 'roll' ? iron.speed : 0, camera.quaternion);
  }

  stop(): void {
    if (!this.active) return;
    this.pat.end();
    this.ending = null;
    this.active = false;
    const { state, life, world } = this.deps;
    state.player.play = null;
    state.slow = undefined;
    this.jolt = this.punch = 0;
    this.dust.clear();
    state.player.velocity.set(0, 0, 0);
    // She walks on from wherever the iron got to.
    if (this.phase === 'rest' || this.phase === 'over' || this.phase === 'roll') {
      const { x, z, yaw } = this.course.at(this.s, 0, this.road);
      state.player.position.set(x, world.heightAt(x, z), z);
      state.player.yaw = yaw;
    }
    life.command({ do: 'follow' });
    this.ball.visible = this.dots.visible = this.sop.visible = this.peg.visible = false;
    this.hud.power(null);
    this.hud.prod(false);
    this.hud.show(false);
  }

  dispose(): void {
    this.pat.dispose();
    this.hud.dispose();
    this.dust.dispose();
    this.trash.forEach((t) => t.dispose());
  }
}
