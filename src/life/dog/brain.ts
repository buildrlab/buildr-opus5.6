/**
 * Bosun's mind. He has one job at a time (what the game asked for), a mood that
 * colours everything, small habits that fill the quiet, and reflexes that cut
 * in on top. He never speaks; where he looks and how he stands is the message.
 */
import { seaAt } from '../../core/swell';
import { waterAt } from '../../core/water';
import * as THREE from 'three';
import type { Afloat, Collider, Ctx, DogCommand, DogMood, GameState, World } from '../../core/types';
import { BREEZE } from '../breeze';
import { insideCollider, type Flow, type Nav } from '../nav';
import { clamp, damp, lerp, smooth, wrapAngle } from '../rig';
import { FL, FR, HL, HR, REST_POSE, type DogMotion, type DogPose } from './motion';

type Idle = 'watch' | 'sit' | 'lie' | 'sleep' | 'sniff' | 'scratch' | 'stretch' | 'yawn' | 'bow' | 'spin' | 'nudge' | 'tilt' | 'listen';

const SIT: Partial<DogPose> = { hip: -0.35, chest: -0.025, hindZ: 0.25, frontZ: -0.02, flatHind: 1, splay: 0.5, tail: 1.1, curl: 0.15 };
const LIE: Partial<DogPose> = {
  hip: -0.345,
  chest: -0.295,
  hindZ: 0.25,
  frontZ: 0.16,
  flatHind: 1,
  flatFront: 1,
  splay: 0.6,
  tail: 0.45,
  curl: 0.35,
};
const BOW: Partial<DogPose> = {
  hip: 0.01,
  chest: -0.24,
  frontZ: 0.13,
  flatFront: 0.85,
  tail: 1.7,
  wag: 1,
  ears: 0.9,
  neck: -0.35,
  jaw: 0.22,
  tongue: 0.5,
};

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v5 = new THREE.Vector3();
const m1 = new THREE.Matrix4();
const ONE = new THREE.Vector3(1, 1, 1);
const fwd = (yaw: number, out: THREE.Vector3) => out.set(Math.sin(yaw), 0, Math.cos(yaw));

/** Highest wall he will go over, metres. */
const HURDLE = 1.05;

/** Ways to try at a steep edge, straight on first. */
const LEDGE = [0, -0.7, 0.7, -1.4, 1.4];

export class DogBrain {
  mood: DogMood = 'happy';
  cmd: DogCommand = { do: 'follow' };
  wet = 0;
  /** Set by the owner: something interesting nearby (a gull, a hare, a sheep). */
  readonly interest = new THREE.Vector3();
  interestHeat = 0;
  onDirt?: (at: THREE.Vector3, yaw: number) => void;
  onDrops?: (at: THREE.Vector3) => void;

  private world: World;
  private flow: Flow | null = null;
  private flowTide = 0;
  private readonly goal = new THREE.Vector3();
  private hasGoal = false;
  private goalSpeed = 0;
  private stop = 0.3;
  private faceYaw: number | null = null;
  private speed = 0;
  private cmdT = 0;
  private stage: string = '';
  private stageT = 0;
  private idle: Idle = 'watch';
  private idleT = 0;
  private idleFor = 2;
  private still = 0;
  private slotSide = 1;
  private slotT = 0;
  private stuck = 0;
  private lastDist = 0;
  private barkT = 0;
  private barkQueue: { at: number; kind: 'alert' | 'happy' | 'whine' | 'howl' }[] = [];
  private startle = 0;
  private readonly startleAt = new THREE.Vector3();
  private slip = 0;
  private shakeT = -1;
  private wantShake = false;
  private shookAt = -99;
  private holdT = 0;
  private zoom = 0;
  private zoomA = 0;
  private proud = 0;
  private calledT = -1;
  private worry = 0;
  private effort = 0;
  private time = 0;
  private petT = 0;
  private petDone = false;
  private lastPlayer = new THREE.Vector3();
  private playerSpeed = 0;
  private arrived = false;
  private waitT = 0;
  private route = new THREE.Vector3();
  private hush = 0;
  private near: Collider[] = [];
  private nearT = 0;
  private rand: () => number;
  private off: (() => void)[] = [];
  private howlT = -1;
  private sniffT = 0;
  private trailT = 0;

  constructor(
    private ctx: Ctx,
    private body: DogMotion,
    private nav: Nav,
  ) {
    this.world = ctx.world!;
    this.rand = ctx.rng('dog-mind');
    const on = ctx.events.on.bind(ctx.events);
    this.off.push(
      on('player:whistle', () => this.whistled()),
      on('weather:lightning', (e) => {
        if (e.strength < 0.25) return;
        this.startle = Math.max(this.startle, 0.5 + 0.7 * e.strength);
        this.startleAt.copy(e.position);
      }),
      on('flame:out', () => {
        this.worry = 1;
        this.say('whine', 0.5);
      }),
      on('flame:lit', () => {
        this.worry = 0;
        this.proud = Math.max(this.proud, 2);
      }),
      on('brazier:lit', () => (this.proud = Math.max(this.proud, 3))),
      on('light:lit', () => {
        this.worry = 0;
        this.proud = 14;
        this.zoom = 7;
        this.say('happy', 0.4);
        this.say('happy', 0.75);
        this.say('happy', 2.2);
      }),
      on('story:found', () => this.setIdle('tilt', 2.4)),
      on('shard:found', () => {
        this.proud = 5;
        this.say('happy', 0.3);
      }),
      on('ending:gap', () => (this.hush = 1)),
      on('ending:resolved', () => {
        this.hush = 0;
        this.proud = 30;
        this.answer(0.35);
      }),
      on('whistle:answered', () => {
        this.answer(0.5);
      }),
    );
  }
  dispose() {
    for (const f of this.off) f();
  }

  command(c: DogCommand) {
    if (c.do === 'ride' || c.do === 'guard') this.racing = null;
    const before = this.cmd;
    // Asking again for the same thing must not restart it.
    if (before.do === c.do) {
      if (c.do === 'lead' && before.do === 'lead' && before.to.distanceToSquared(c.to) < 1) return;
      if (c.do === 'dig' && before.do === 'dig' && before.at.distanceToSquared(c.at) < 0.2 && this.stage !== 'done') return;
      if (c.do === 'follow' || c.do === 'ride') return;
      if (c.do === 'herd' && before === c) return;
      if (c.do === 'guard' && before.do === 'guard' && before.at.distanceToSquared(c.at) < 0.2 && before.ball === c.ball) return;
      if (c.do === 'fetch' && before.do === 'fetch' && before.ball === c.ball && this.stage !== 'done') return;
      if (c.do === 'pet' && this.stage !== 'done') return;
    }
    // Keep our own copies; the caller may reuse its vectors.
    this.cmd =
      c.do === 'lead'
        ? { do: 'lead', to: c.to.clone() }
        : c.do === 'dig'
          ? { do: 'dig', at: c.at.clone() }
          : c.do === 'sit'
            ? { do: 'sit', at: c.at?.clone(), yaw: c.yaw, look: c.look?.clone() }
            : c.do === 'guard'
              ? { do: 'guard', at: c.at.clone(), yaw: c.yaw, ball: c.ball }
              : c.do === 'dive'
                ? { do: 'dive', at: c.at.clone(), seconds: c.seconds }
                : c;
    if (this.cmd.do === 'guard') this.post = this.cmd;
    else if (this.cmd.do !== 'dive') this.post = null;
    if (this.cmd.do === 'dive') this.spring(this.cmd.at, this.cmd.seconds);
    else if (!this.over) this.endLeap();
    if (this.cmd.do === 'ride' || this.cmd.do === 'dive') this.over = null;
    this.cmdT = 0;
    this.setStage('start');
    this.arrived = false;
    this.waitT = 0;
    this.petDone = false;
    this.petT = 0;
    if (this.cmd.do === 'lead') {
      this.flow = null;
      this.calledT = -1;
      this.proud = Math.max(this.proud, 0);
      this.say('happy', 0.35);
    }
    if (c.do === 'howl') this.answer(0.5);
  }

  private setStage(s: string) {
    if (s === 'start') this.spotNew = true;
    this.stage = s;
    this.stageT = 0;
  }
  private setIdle(i: Idle, sec: number) {
    this.idle = i;
    this.idleT = 0;
    this.idleFor = sec;
  }
  say(kind: 'alert' | 'happy' | 'whine' | 'howl', delay = 0) {
    if (this.barkQueue.length < 6) this.barkQueue.push({ at: this.time + delay, kind });
  }
  /** How long he has been posing for a picture. */
  private poseT = 0;
  private backT = 0;
  private backYaw = 0;
  lookBack() {
    this.backT = 2.6;
    this.backYaw = this.body.yaw + 0.7 * this.slotSide;
    this.proud = Math.max(this.proud, 8);
  }
  private howledAt = -99;
  /** Head back and sing. Several things can ask for it at once; once is enough. */
  private answer(after: number) {
    if (this.time - this.howledAt < 7) return;
    this.howledAt = this.time;
    this.howlT = 0;
    this.say('howl', after);
  }
  /** Sitting somewhere high up with nowhere to walk to. */
  aloft = false;
  stays(): boolean {
    const d = this.cmd.do;
    return d === 'sit' || d === 'howl' || d === 'pet' || d === 'ride';
  }
  private whistled() {
    if (this.aloft) {
      // Beside you already: ears up, eyes on you.
      this.setIdle('watch', 3);
      return;
    }
    if (this.cmd.do === 'ride') {
      this.say('happy', 0.5);
      return;
    }
    this.calledT = 0;
    this.hush = 0;
    this.zoom = 0;
    this.setIdle('watch', 3);
    this.say(this.mood === 'worried' ? 'whine' : 'happy', 0.75);
  }

  // ---------------------------------------------------------------------------

  /** Other ground under him, and whatever he had in mind was on the old. */
  travel(): void {
    this.flow = null;
    this.interestHeat = 0;
  }

  private dtNow = 0;
  update(dt: number, st: GameState) {
    this.dtNow = dt;
    this.time += dt;
    this.stTide = st.tide;
    this.cmdT += dt;
    this.stageT += dt;
    this.idleT += dt;
    this.slotT -= dt;
    const b = this.body;
    const P = st.player;
    const pos = b.position;
    const dx = P.position.x - pos.x;
    const dz = P.position.z - pos.z;
    const gap = Math.hypot(dx, dz);
    const pv = Math.hypot(P.velocity.x, P.velocity.z);
    this.playerSpeed = damp(this.playerSpeed, pv, 5, dt);
    this.still = pv > 0.4 ? 0 : this.still + dt;

    // Feelings
    this.worry = Math.max(0, this.worry - dt * 0.12);
    this.proud = Math.max(0, this.proud - dt);
    this.startle = Math.max(0, this.startle - dt * 0.75);
    this.interestHeat = Math.max(0, this.interestHeat - dt);
    const fear = clamp(this.worry + smooth(0.55, 0.95, st.storm) * (1 - st.shelter * 0.6) * 0.75 - this.proud * 0.1);
    this.mood =
      this.proud > 0
        ? 'proud'
        : fear > 0.5 && this.cmd.do !== 'lead'
          ? 'worried'
          : this.cmd.do === 'dig' || this.cmd.do === 'lead' || this.idle === 'sniff' || this.interestHeat > 0
            ? 'curious'
            : this.idle === 'sleep' || this.idle === 'lie'
              ? 'sleepy'
              : 'happy';

    // The usual way he carries himself, before the job in hand changes it.
    const W = b.want;
    Object.assign(W, REST_POSE);
    W.ears = lerp(0.35, -0.75, fear);
    W.tail = lerp(0.55, -0.6, fear) + (this.proud > 0 ? 0.5 : 0);
    W.wag = lerp(0.35, 0, fear) * (gap < 5 ? 1 : 0.4) + (this.proud > 0 ? 0.6 : 0);
    b.wagSpeed = lerp(1.9, 3.1, clamp(W.wag));
    W.hip = -0.03 * fear;
    W.chest = -0.045 * fear;
    W.neck = 0.35 * fear;
    b.haste = 1;
    this.hasGoal = false;
    this.faceYaw = null;
    this.stop = 0.3;
    // By default he keeps an eye on you.
    b.gaze.copy(P.position).y += 1.45;
    let look = gap < 14 ? 0.8 : 0.5;

    if (this.grief && this.cmd.do === 'ride') this.mourn(null);
    if (this.grief) look = this.keepBy(this.grief, P, gap);
    else if (this.racing) look = this.runRace(this.racing);
    else
      switch (this.cmd.do) {
        case 'follow':
          look = this.follow(dt, st, gap, look);
          break;
        case 'lead':
          look = this.lead(dt, st, gap);
          break;
        case 'dig':
          look = this.dig(dt, st, gap);
          break;
        case 'sit':
          look = this.sit(st, gap);
          break;
        case 'pet':
          look = this.pet(dt, st, gap);
          break;
        case 'howl':
          look = this.follow(dt, st, gap, look);
          break;
        case 'guard':
          look = this.guard(dt);
          break;
        case 'herd':
          look = this.herd(this.cmd);
          break;
        case 'dive':
          look = this.dive(dt);
          break;
        case 'fetch':
          look = this.fetch(st);
          break;
        case 'ride':
          this.ride(st);
          look = 0.25;
          break;
      }
    if (this.calledT >= 0) look = this.called(dt, st, gap, look);
    if (P.boat || this.sailing) {
      this.sail(dt, st, P.boat ?? null);
      return;
    }
    // A camera! He knows what to do about those.
    const posing =
      (P.camera || P.posing) &&
      !this.grief &&
      gap < 12 &&
      !this.aloft &&
      (this.cmd.do === 'follow' || this.cmd.do === 'lead' || this.cmd.do === 'sit');
    this.poseT = posing ? this.poseT + dt : 0;
    if (posing && this.poseT > 0.35) {
      const c = this.ctx.camera.position;
      this.hasGoal = false;
      this.faceYaw = Math.atan2(c.x - pos.x, c.z - pos.z);
      b.gaze.copy(c);
      const side = Math.floor(this.poseT / 3.4) % 2 ? 1 : -1;
      Object.assign(W, REST_POSE, SIT, {
        neck: -0.15,
        ears: 1,
        wag: 0.8,
        jaw: 0.25,
        tongue: 0.5,
        headRoll: this.poseT % 3.4 > 0.9 ? 0.4 * side : 0,
      });
      look = 1;
    }
    if (this.hush > 0 && !this.grief) {
      this.hasGoal = gap > 3.2 ? this.near2(P, 1.6) : false;
      if (!this.hasGoal) Object.assign(W, SIT, { ears: 1, wag: 0, headPitch: -0.1 });
      look = 1;
    }
    if (this.howlT >= 0) this.howl(dt);

    if (P.play?.move === 'dance' && gap < 8) look = this.watchDancing(dt, P);
    else this.beat = 0;

    // One long look over his shoulder at what he has done.
    if (this.backT > 0) {
      this.backT -= dt;
      this.hasGoal = false;
      b.gaze.set(P.position.x, P.position.y + 1, P.position.z);
      look = 1;
      this.faceYaw = this.backYaw;
      Object.assign(W, { wag: 1, ears: 0.6, jaw: 0.3, tongue: 0.6, tail: 0.9 });
    }

    // Reflexes
    if (this.startle > 0.05 && this.cmd.do !== 'ride' && !this.post && !this.grief) {
      const s = Math.min(1, this.startle * 1.6);
      W.hip -= 0.07 * s;
      W.chest -= 0.1 * s;
      W.ears = -1;
      W.tail = -0.7;
      W.wag = 0;
      W.neck += 0.5 * s;
      b.haste = 3;
      if (this.startle > 0.55) {
        b.gaze.copy(this.startleAt);
        look = 0.9;
        this.goalSpeed *= 0.5;
      }
    }
    // Rained on long enough, he shakes when it eases or when he comes under a roof. Kept
    // on the move, he stops for it once you are near.
    if (
      this.wet > 0.3 &&
      !this.post &&
      !this.grief &&
      b.swim < 0.05 &&
      this.time - this.shookAt > 40 &&
      (st.storm < 0.4 || st.shelter > 0.6)
    )
      this.wantShake = true;
    if (this.wantShake && this.shakeT < 0 && b.swim < 0.05 && this.cmd.do !== 'ride') {
      this.holdT += dt;
      if (this.holdT > 1.2 && gap < 14) {
        this.hasGoal = false;
        this.faceYaw = null;
      }
    } else this.holdT = 0;
    if (this.wantShake && this.speed < 0.6 && b.swim < 0.05 && this.shakeT < 0) this.shakeT = 0;
    if (this.shakeT >= 0 && this.cmd.do !== 'ride') this.shakeOff(dt);
    else b.shake = damp(b.shake, 0, 14, dt);

    b.gazeWeight = damp(b.gazeWeight, look, 5, dt);
    this.voice(dt);
    this.move(dt, st, gap);

    // Out of breath after running, and it takes a while to settle.
    this.effort = clamp(this.effort + (Math.abs(this.speed) > 4 ? dt * 0.09 : -dt * 0.045));
    const panting =
      this.effort > 0.25 && this.idle !== 'sleep' && this.idle !== 'sniff' && this.startle < 0.05 && this.hush === 0 && this.howlT < 0;
    b.pant = damp(b.pant, panting ? 0.5 + this.effort * 0.5 : 0, 2, dt);

    // Water and rain
    const water = waterAt(this.world, st.tide, pos.x, pos.z);
    const depth = water - this.world.heightAt(pos.x, pos.z);
    // Up and over the swell, not through it.
    b.waterY = b.swim > 0.01 && water === st.tide ? lerp(water, seaAt(this.world, pos.x, pos.z, st), b.swim) : water;
    b.swim = damp(b.swim, depth > 0.42 ? 1 : 0, 6, dt);
    if (b.swim > 0.5) {
      this.wet = 1;
      this.wantShake = true;
    }
    // Whatever the weather, in the air he has his head up in the wind.
    const rain = this.cmd.do === 'ride' ? 0 : smooth(0.35, 0.9, st.storm) * 0.55 * (1 - st.shelter * 0.5);
    this.wet += (Math.max(rain, 0) - this.wet) * (1 - Math.exp(-dt * (this.wet > rain ? 0.035 : 0.08)));
    b.model.fur.uWet.value = this.wet;
    b.setWind(BREEZE.x * BREEZE.force, BREEZE.z * BREEZE.force, BREEZE.gust);
    this.lastPlayer.copy(P.position);
  }

  // ---- jobs -----------------------------------------------------------------

  /** Against the boy, to the end of `flow`. He keeps just ahead, and sits down a yard short to look at the view. */
  racing: { flow: Flow; to: THREE.Vector3; rival: THREE.Vector3; home: boolean } | null = null;
  private runRace(r: NonNullable<DogBrain['racing']>): number {
    const b = this.body;
    const W = b.want;
    const left = Math.hypot(r.to.x - b.position.x, r.to.z - b.position.z);
    W.tail = 0.9;
    if (left < 1.6) r.home = true;
    if (r.home) {
      this.faceYaw = Math.atan2(r.to.x - b.position.x, r.to.z - b.position.z) + 0.9;
      Object.assign(W, SIT, { wag: 0.6, ears: 0.6, tongue: 0.7, jaw: 0.3 });
      return 0;
    }
    const his = Math.hypot(r.to.x - r.rival.x, r.to.z - r.rival.z);
    const lead = his - left;
    if (!r.flow.along(b.position.x, b.position.z, 6, v)) v.copy(r.to);
    // Never by much: it is a game, and he knows it.
    this.go(v, clamp(5.6 - (lead - 1.8) * 0.7, 2.5, 8), 0);
    W.ears = -0.4;
    W.tongue = 0.5;
    W.jaw = 0.2;
    b.gaze.copy(lead > 1 ? r.rival : r.to).y += 0.8;
    return lead > 1 && this.time % 3 < 0.9 ? 0.8 : 0.1;
  }

  private go(p: THREE.Vector3, speed: number, stop = 0.35) {
    this.goal.copy(p);
    this.goalSpeed = speed;
    this.stop = stop;
    this.hasGoal = true;
  }
  private near2(P: GameState['player'], r: number): boolean {
    fwd(P.yaw + 0.7 * this.slotSide, v)
      .multiplyScalar(r)
      .add(P.position);
    this.go(v, 6, 0.4);
    return true;
  }

  private follow(dt: number, st: GameState, gap: number, look: number): number {
    const P = st.player;
    const b = this.body;
    const W = b.want;
    if (this.zoom > 0) {
      // Pure joy: flat-out loops around you.
      this.zoom -= dt;
      this.zoomA += dt * 1.75;
      const r = 4.2 + Math.sin(this.zoomA * 1.7) * 1.4;
      v.set(Math.sin(this.zoomA) * r, 0, Math.cos(this.zoomA) * r).add(P.position);
      this.go(v, 7.6, 0);
      W.ears = -0.5;
      W.tail = 0.9;
      W.jaw = 0.25;
      W.tongue = 0.6;
      this.setIdle('bow', 2.4);
      return 0.35;
    }
    if (P.mode === 'glide') return 0.6;
    const moving = this.playerSpeed > 0.5;
    if (moving || gap > 6.5) {
      this.setIdle('watch', 1.2 + this.rand());
      if (this.slotT < 0) {
        // Change sides now and then, and sometimes range ahead to check on something.
        this.slotT = 4 + this.rand() * 7;
        this.trailT = this.rand() < 0.45 && this.mood !== 'worried' ? 2.6 : 0;
        if (this.rand() < 0.4) this.slotSide *= -1;
      }
      this.trailT = Math.max(0, this.trailT - dt);
      const close = this.mood === 'worried' ? 0.75 : 1;
      const heading = moving ? Math.atan2(P.velocity.x, P.velocity.z) : P.yaw;
      const ahead = (1.5 + this.playerSpeed * 0.28 + (this.trailT > 0 ? 6 : 0)) * close;
      fwd(heading, v2);
      v.copy(P.position).addScaledVector(v2, ahead);
      const sideways = (1.45 + (this.trailT > 0 ? 1.8 : 0)) * close * this.slotSide;
      v.x += v2.z * sideways;
      v.z -= v2.x * sideways;
      const d = Math.hypot(v.x - b.position.x, v.z - b.position.z);
      // Match your pace, and make up lost ground.
      const catchUp = this.playerSpeed + clamp((d - 0.6) * 1.5, -1.6, 5);
      this.go(v, clamp(catchUp, moving ? 0.9 : 1.6, st.player.riding ? 15.5 : 12.5), 0.15);
      if (this.trailT > 0 && d < 2.5) {
        W.neck = 1.0;
        W.headPitch = 0.45;
        this.goalSpeed = Math.min(this.goalSpeed, this.playerSpeed * 0.8 + 0.6);
        return 0;
      }
      return gap > 5 ? 0.6 : 0.22 + 0.3 * smooth(0.4, 0.9, Math.sin(this.time * 0.7));
    }
    return this.habits(dt, st, gap, look);
  }

  /** What he does with himself when you stand still. */
  private habits(dt: number, st: GameState, gap: number, look: number): number {
    const b = this.body;
    const W = b.want;
    const P = st.player;
    if (this.idleT > this.idleFor) this.nextIdle(gap);
    const t = this.idleT;
    const facing = Math.atan2(P.position.x - b.position.x, P.position.z - b.position.z);
    if (this.interestHeat > 0 && this.idle !== 'sleep' && this.idle !== 'scratch') {
      b.gaze.copy(this.interest);
      look = 1;
      W.ears = 1;
      W.wag *= 0.3;
    }
    switch (this.idle) {
      case 'watch':
        if (Math.abs(wrapAngle(facing - b.yaw)) > 1.1) this.faceYaw = facing;
        W.ears = Math.max(W.ears, 0.3);
        break;
      case 'listen':
        W.ears = 1;
        W.neck = -0.3;
        W.wag = 0;
        b.gaze.copy(this.interest);
        look = 1;
        break;
      case 'tilt':
        this.faceYaw = facing;
        W.ears = 1;
        W.headRoll = (t % 2.4 < 1.2 ? 1 : -1) * 0.42;
        break;
      case 'sit':
        if (t < 0.4) this.faceYaw = facing;
        Object.assign(W, SIT);
        W.wag = this.mood === 'worried' ? 0 : 0.35;
        break;
      case 'lie':
        Object.assign(W, LIE);
        W.wag = t % 5 < 1.4 ? 0.3 : 0;
        W.lids = t > 3 ? 0.35 : 0.1;
        look *= 0.6;
        {
          // Chin down on his paws, and up again at any small thing.
          const c = (t + 2) % 6.5;
          const down = smooth(2.6, 3.6, t) * (1 - smooth(4.4, 4.7, c) * smooth(6.5, 5.9, c));
          W.neck = 1.05 * down;
          W.headPitch = 0.1 * down;
          W.lids = 0.1 + 0.4 * down;
          W.ears = down > 0.5 ? (c % 2.1 < 0.16 ? 0.6 : -0.1) : 0.8;
          look *= 1 - 0.85 * down;
        }
        break;
      case 'sleep': {
        Object.assign(W, LIE);
        const k = smooth(0.5, 3, t);
        W.lids = k;
        W.neck = 1.15 * k;
        W.headPitch = 0.12 * k;
        W.headRoll = 0.12 * k;
        W.bend = 0.45 * k;
        W.ears = -0.15;
        look *= 1 - k;
        // paws twitch in a dream
        if (t > 7 && t % 6 < 1.1) W.frontX = Math.sin(t * 24) * 0.006;
        break;
      }
      case 'sniff': {
        if (!this.hasGoal) {
          if (t < 0.05 || this.sniffT <= 0) {
            this.sniffT = 1.1 + this.rand() * 1.4;
            const a = this.rand() * 6.28;
            const r = 1.8 + this.rand() * 2.6;
            this.route.set(P.position.x + Math.sin(a) * r, 0, P.position.z + Math.cos(a) * r);
          }
          this.sniffT -= dt;
          this.go(this.route, 0.85, 0.25);
        }
        W.neck = 1.25 + 0.06 * Math.sin(this.time * 14);
        W.headPitch = 0.5;
        W.headYaw = 0.35 * Math.sin(this.time * 2.1);
        W.tail = 0.7;
        W.wag = 0.5;
        look = 0;
        break;
      }
      case 'scratch': {
        Object.assign(W, SIT);
        const s = this.slotSide > 0 ? 1 : -1;
        W.headRoll = -0.5 * s;
        W.headYaw = 0.35 * s;
        W.bend = 0.25 * s;
        W.neck = 0.35;
        W.roll = 0.1 * s;
        W.ears = -0.2;
        W.lids = 0.75;
        W.wag = 0;
        look = 0;
        if (t > 0.9 && t < this.idleFor - 0.6) {
          const k = Math.sin(this.time * 38);
          b.holdFoot(s > 0 ? HL : HR, 0.115 * s, 0.4 + k * 0.03, 0.17 + k * 0.012);
        }
        break;
      }
      case 'stretch': {
        const k = Math.sin(clamp(t / this.idleFor) * Math.PI);
        W.hip = 0.012 * k;
        W.chest = -0.22 * k;
        W.frontZ = 0.2 * k;
        W.flatFront = 0.7 * k;
        W.flex = -0.32 * k;
        W.neck = -0.4 * k;
        W.tail = 1.2 * k;
        W.jaw = t > this.idleFor * 0.4 && t < this.idleFor * 0.75 ? 0.6 : 0;
        W.lids = k > 0.5 ? 0.85 : 0;
        look = 0.1;
        break;
      }
      case 'yawn': {
        const k = smooth(0.2, 0.8, t) * (1 - smooth(1.3, 1.8, t));
        Object.assign(W, SIT);
        W.jaw = 0.72 * k;
        W.tongue = k;
        W.headPitch = -0.35 * k;
        W.lids = k;
        W.ears = -0.5 * k;
        look *= 1 - k;
        break;
      }
      case 'bow':
        this.faceYaw = facing;
        Object.assign(W, BOW);
        W.headRoll = 0.2 * Math.sin(t * 3);
        if (t > 0.5 && t - dt <= 0.5) this.say('happy');
        look = 1;
        break;
      case 'spin':
        // chasing his own tail
        b.gaze.copy(b.position).addScaledVector(fwd(b.yaw + 2.4 * this.slotSide, v), 0.6);
        this.faceYaw = b.yaw + 1.5 * this.slotSide;
        W.bend = 0.6 * this.slotSide;
        W.neck = 0.4;
        W.wag = 1;
        look = 1;
        break;
      case 'nudge': {
        // comes over and puts his head under your hand
        fwd(P.yaw + 0.5 * this.slotSide, v)
          .multiplyScalar(0.85)
          .add(P.position);
        if (Math.hypot(v.x - b.position.x, v.z - b.position.z) > 0.35 && t < 3) this.go(v, 1.4, 0.2);
        else {
          this.faceYaw = facing;
          W.neck = -0.5;
          W.headPitch = -0.25;
          W.wag = 0.9;
          W.tail = 0.9;
          if (t > 2 && t < 4) b.holdFoot(this.slotSide > 0 ? FL : FR, 0.08 * this.slotSide, 0.2 + 0.03 * Math.sin(this.time * 7), 0.3);
        }
        look = 1;
        break;
      }
    }
    return look;
  }

  /** She has patted her leg: up he gets, unless he is fast asleep, and over for a scratch. */
  patted() {
    if (this.idle === 'sleep' || this.mood === 'worried' || this.calledT >= 0) return;
    this.slotSide = 1;
    this.setIdle('nudge', 5.5);
  }

  private nextIdle(gap: number) {
    const long = this.still > 26;
    const table: [Idle, number, number][] =
      this.mood === 'worried'
        ? [
            ['watch', 3, 3],
            ['sit', 3, 5],
            ['listen', 2, 2],
            ['nudge', 2, 5],
          ]
        : [
            ['watch', 3, 3],
            ['sit', 3, 6],
            ['sniff', 3.2, 6],
            ['nudge', 1.3, 6],
            ['tilt', 1.2, 2.6],
            ['bow', this.effort > 0.6 ? 0 : 1.2, 2.4],
            ['scratch', 1, 3.4],
            ['stretch', 0.9, 2.8],
            ['yawn', 0.8, 2],
            ['spin', 0.35, 2.2],
            ['lie', this.still > 9 ? 3 : 0.2, 9],
            ['sleep', long ? 5 : 0, 26],
          ];
    // From lying down he mostly stays down.
    if ((this.idle === 'lie' || this.idle === 'sleep') && long && this.rand() < 0.75) {
      this.setIdle(this.rand() < 0.75 ? 'sleep' : 'lie', 14 + this.rand() * 14);
      return;
    }
    let sum = 0;
    for (const r of table) sum += r[0] === this.idle ? 0 : r[1];
    let pick = this.rand() * sum;
    for (const r of table) {
      if (r[0] === this.idle) continue;
      pick -= r[1];
      if (pick <= 0) {
        this.setIdle(r[0], r[2] * (0.75 + this.rand() * 0.6));
        break;
      }
    }
    if (this.rand() < 0.5) this.slotSide *= -1;
    if (this.idle === 'listen') {
      const a = this.rand() * 6.28;
      this.interest.set(this.body.position.x + Math.sin(a) * 20, this.body.position.y + 3, this.body.position.z + Math.cos(a) * 20);
    }
  }

  /** Running ahead, stopping, looking back: "come on, this way". */
  private lead(dt: number, st: GameState, gap: number): number {
    if (this.cmd.do !== 'lead') return 0;
    const to = this.cmd.to;
    const b = this.body;
    const W = b.want;
    const P = st.player;
    if (!this.nav.prepare(6000)) return 0.6;
    if (!this.flow || Math.abs(this.flowTide - st.tide) > 0.8) {
      this.flow = this.nav.field(to, st.tide);
      this.flowTide = st.tide;
    }
    if (!this.flow.finished) this.flow.grow(2600);
    const f = this.flow;
    const mine = f.from(b.position.x, b.position.z);
    const yours = f.from(P.position.x, P.position.z);
    const known = mine < Infinity;
    const direct = Math.hypot(to.x - b.position.x, to.z - b.position.z);

    W.tail = Math.max(W.tail, 0.95);
    W.ears = Math.max(W.ears, 0.7);
    W.wag = Math.max(W.wag, 0.3);

    if (direct < 2.4 && !this.nav.walled(b.position.x, b.position.z, to.x, to.z, 1)) {
      // Here it is.
      if (!this.arrived) {
        this.arrived = true;
        this.setStage('here');
        this.proud = Math.max(this.proud, 6);
        this.say('happy', 0.2);
        this.say('happy', 0.55);
        this.ctx.events.emit('dog:arrived', { position: b.position });
      }
    }
    if (this.arrived) {
      const face = Math.atan2(P.position.x - b.position.x, P.position.z - b.position.z);
      if (this.stageT < 1 || Math.abs(wrapAngle(face - b.yaw)) > 1) this.faceYaw = face;
      if (gap < 9) {
        Object.assign(W, SIT, { wag: 1, ears: 1, tail: 0.1 });
        // Kept waiting, he does what a dog does: a tilt of the head, a yawn, and a paw held up to you.
        const c = this.still > 5 ? this.still % 13 : 0;
        const over = (a: number, z: number) => smooth(a, a + 0.35, c) * smooth(z, z - 0.35, c);
        W.headRoll = 0.4 * over(1, 2.6) - 0.36 * over(2.6, 3.8);
        const yawn = over(6, 7.6);
        W.jaw = Math.max(W.jaw, 0.72 * yawn);
        W.tongue = Math.max(W.tongue, yawn);
        W.lids = Math.max(W.lids, yawn);
        W.headPitch -= 0.3 * yawn;
        W.wag = 1 - 0.75 * smooth(4, 6, this.still) + 0.6 * over(9, 11.5);
        if (c > 9.3 && c < 11.2) b.holdFoot(FR, -0.07, 0.24 + 0.03 * Math.sin(this.time * 6), 0.3);
        if (yawn > 0) return 1 - yawn;
      } else {
        W.wag = 1;
        if (this.stageT > 5) {
          this.say('alert');
          this.setStage('here');
        }
      }
      // glance between you and the thing
      if (this.time % 4 < 1.1) {
        b.gaze.copy(to);
        b.gaze.y += 1.5;
      }
      return 1;
    }
    // He wants to be a little further along *your* way, not his own: two good ways
    // round a hill can lie thirty metres apart. The faster you come, the further ahead.
    const reachM = 6 + Math.min(this.playerSpeed, 9) * 0.6;
    const spot = this.spot;
    if (yours < Infinity && f.along(P.position.x, P.position.z, reachM, v)) {
      // Slightly to one side, so that you do not hide him from the camera.
      let wx = v.x - P.position.x;
      let wz = v.z - P.position.z;
      let w = Math.hypot(wx, wz) || 1;
      // You may know a way of your own. As long as it is no wrong turning he runs ahead on that.
      const vx = P.velocity.x;
      const vz = P.velocity.z;
      const pace = Math.hypot(vx, vz);
      if (!f.tight && pace > 1.5 && vx * wx + vz * wz > 0.1 * pace * w) {
        const nx = wx / w + (vx / pace) * 1.3;
        const nz = wz / w + (vz / pace) * 1.3;
        const n = Math.hypot(nx, nz) || 1;
        wx = (nx / n) * Math.min(w, reachM);
        wz = (nz / n) * Math.min(w, reachM);
        w = Math.hypot(wx, wz) || 1;
        v.x = P.position.x + wx;
        v.z = P.position.z + wz;
      }
      // Through a gate there is no room to one side.
      const aside = f.tight ? 0 : Math.min(1.5, Math.max(0, direct - 4)) * this.slotSide;
      v.x += (wz / w) * aside;
      v.z -= (wx / w) * aside;
      if (this.spotNew || spot.distanceToSquared(v) > 400) spot.copy(v);
      else spot.lerp(v, 1 - Math.exp(-5 * dt));
      this.spotNew = false;
    } else if (!known || !f.along(b.position.x, b.position.z, 8, spot)) spot.copy(to);
    const toSpot = Math.hypot(spot.x - b.position.x, spot.z - b.position.z);
    // Straight there when the ground allows, otherwise by the way he knows.
    this.clearT -= dt;
    if (this.clearT <= 0) {
      this.clearT = 0.25;
      this.clear = toSpot < 40 && this.open(b.position, spot, st.tide) && !this.nav.walled(b.position.x, b.position.z, spot.x, spot.z);
    }
    if (this.clear || !known) this.route.copy(spot);
    else f.along(b.position.x, b.position.z, 8, this.route);

    if (this.stage === 'start') {
      // Up first, a look at the way, then off.
      this.faceYaw = Math.atan2(this.route.x - b.position.x, this.route.z - b.position.z);
      if (this.stageT > (this.playerSpeed > 2 ? 0.1 : 0.7)) this.setStage('run');
      b.gaze.copy(this.route).y = b.position.y + 0.8;
      return 1;
    }
    if (this.stage === 'fetch') {
      // You are not coming, so he comes back for you.
      fwd(P.yaw + 0.5 * this.slotSide, v)
        .multiplyScalar(2.2)
        .add(P.position);
      this.go(v, 7.5, 0.5);
      if (gap < 3.4 || this.stageT > 9) {
        this.setStage('beg');
        this.say('happy', 0.5);
      }
      return 1;
    }
    if (this.stage === 'beg') {
      Object.assign(W, BOW);
      this.faceYaw = Math.atan2(P.position.x - b.position.x, P.position.z - b.position.z);
      if (this.stageT > 1.5) this.setStage('start');
      return 1;
    }
    if (this.stage === 'wait') {
      this.waitT += dt;
      const back = Math.atan2(P.position.x - b.position.x, P.position.z - b.position.z);
      const on = Math.atan2(this.route.x - b.position.x, this.route.z - b.position.z);
      const cycle = this.stageT % 3.4;
      if (cycle < 2.2) {
        // side on, head turned back to you
        this.faceYaw = back + clamp(wrapAngle(on - back), -1.25, 1.25);
        if (this.stageT > 7) this.faceYaw = back;
      } else {
        // points: one paw up, nose to the way
        this.faceYaw = on;
        b.gaze.copy(this.route);
        b.gaze.y = this.world.heightAt(this.route.x, this.route.z) + 0.9;
        W.neck = 0.25;
        W.tail = 1.05;
        W.curl = 0;
        W.wag = 0.05;
        if (cycle > 2.55 && this.speed < 0.2) b.holdFoot(FL, 0.07, 0.2, 0.2);
      }
      if (this.waitT > 3.6 && this.barkT <= 0) this.say(this.mood === 'worried' ? 'alert' : 'happy');
      if (toSpot > 3.2 && (this.playerSpeed > 0.6 || gap < 4.5 || toSpot > 9)) this.setStage('run');
      else if (this.stageT > 9) this.setStage('fetch');
      return 1;
    }
    // run
    this.waitT = Math.max(0, this.waitT - dt);
    if (toSpot < 1.6 && this.playerSpeed < 0.6) {
      this.setStage('wait');
      return 1;
    }
    const keepUp = this.playerSpeed + (toSpot - 1.2) * 0.9;
    this.go(this.route, clamp(keepUp, this.playerSpeed < 0.6 ? 2.6 : 0.9, 14.5), 0.1);
    if (direct < 9) this.go(to, Math.max(Math.min(this.goalSpeed, 5), Math.min(this.playerSpeed + 1, 9)), 1.6);
    // he keeps checking that you are there
    return this.time % 3.1 < 0.9 ? 0.95 : 0.12;
  }

  private readonly spot = new THREE.Vector3();
  private spotNew = true;
  private clear = false;
  private clearT = 0;
  /** Can he simply run from a to c? */
  private open(a: THREE.Vector3, c: THREE.Vector3, tide: number): boolean {
    const d = Math.hypot(c.x - a.x, c.z - a.z);
    const n = Math.max(2, Math.ceil(d / 2));
    let h0 = this.world.heightAt(a.x, a.z);
    for (let i = 1; i <= n; i++) {
      const x = lerp(a.x, c.x, i / n);
      const z = lerp(a.z, c.z, i / n);
      const h = this.world.heightAt(x, z);
      if (h < tide - 0.55 || Math.abs(h - h0) > (d / n) * 0.85) return false;
      h0 = h;
    }
    return true;
  }

  private dig(dt: number, _st: GameState, _gap: number): number {
    if (this.cmd.do !== 'dig') return 0;
    const at = this.cmd.at;
    const b = this.body;
    const W = b.want;
    // Stand so that the front paws are over the spot.
    if (this.stage === 'start') {
      const a = Math.atan2(at.x - b.position.x, at.z - b.position.z);
      v.copy(at).addScaledVector(fwd(a, v2), -0.3);
      const d = Math.hypot(v.x - b.position.x, v.z - b.position.z);
      W.neck = d < 6 ? 1.2 : 0.2;
      W.headPitch = d < 6 ? 0.45 : 0;
      W.headYaw = d < 6 ? 0.3 * Math.sin(this.time * 3) : 0;
      W.tail = 0.9;
      W.wag = 0.7;
      this.go(v, d < 5 ? 1.5 : 6.5, 0.12);
      if (d < 0.32) this.setStage('sniff');
      else if (this.stageT > 14) {
        // Something is in the way; he always gets there in the end.
        b.place(v, a);
        this.setStage('sniff');
      }
      return 0;
    }
    const a = Math.atan2(at.x - b.position.x, at.z - b.position.z);
    if (this.stage === 'sniff') {
      this.faceYaw = a;
      W.neck = 1.35 + 0.08 * Math.sin(this.time * 17);
      W.headPitch = 0.5;
      W.ears = 1;
      W.tail = 1.1;
      W.wag = 0.8;
      if (this.stageT > 1.2) {
        this.setStage('dig');
        this.say('happy');
      }
      return 0;
    }
    if (this.stage === 'dig') {
      const w = this.stageT * 2 * Math.PI * 3.4;
      for (const i of [FL, FR]) {
        const p = Math.sin(w + (i === FL ? 0 : Math.PI));
        const q = Math.cos(w + (i === FL ? 0 : Math.PI));
        b.holdFoot(i, 0.055 * (i === FL ? 1 : -1), 0.035 + Math.max(0, q) * 0.1, 0.24 + p * 0.13);
        if (q < 0 && p < 0 && this.rand() < dt * 34) this.onDirt?.(at, b.yaw);
      }
      W.chest = -0.12;
      W.hip = 0.0;
      W.neck = 1.15;
      W.headPitch = 0.45;
      W.hindX = 0.03;
      W.tail = 1.3;
      W.wag = 1;
      W.ears = -0.2 + 0.4 * Math.sin(w);
      if (this.stageT > 2.1) {
        this.setStage('done');
        this.proud = 6;
        this.ctx.events.emit('dog:dig', { position: at });
        this.say('happy', 0.35);
      }
      return 0;
    }
    // Look what I found.
    W.wag = 1;
    W.tail = 1.1;
    W.ears = 1;
    if (this.stageT > 1.2 && this.stageT < 2.2) {
      b.gaze.copy(at);
      return 0.9;
    }
    if (this.stageT > 4) this.command({ do: 'follow' });
    return 1;
  }

  /** Where he lies down beside somebody who will not get up, and which way he faces. */
  private grief: { at: THREE.Vector3; yaw: number; him: THREE.Vector3; stage: 'go' | 'nose' | 'down'; t: number } | null = null;
  /** Goes to `at`, puts his nose to `him`, and lies down there, whatever else he is told, until null. */
  mourn(at: THREE.Vector3 | null, yaw = 0, him = at): void {
    if (!at) {
      if (this.grief) this.setIdle('watch', 2);
      this.grief = null;
      return;
    }
    if (this.grief && this.grief.at.distanceToSquared(at) < 0.1) return;
    this.grief = { at: at.clone(), yaw, him: him!.clone(), stage: 'go', t: 0 };
    this.zoom = 0;
    this.wantShake = false;
  }
  private keepBy(g: NonNullable<DogBrain['grief']>, P: GameState['player'], gap: number): number {
    const b = this.body;
    const W = b.want;
    this.calledT = -1;
    this.proud = 0;
    g.t += this.dtNow;
    Object.assign(W, { ears: -0.35, tail: -0.35, wag: 0, chest: 0, hip: 0, neck: 0.3 });
    b.gaze.copy(g.him).y += 0.2;
    if (g.stage === 'go') {
      // He runs until he is nearly there, and then does not want to be.
      const far = Math.hypot(g.at.x - b.position.x, g.at.z - b.position.z);
      if (far > 0.3 && g.t < 40) {
        this.go(g.at, far > 5 ? 6 : lerp(0.7, 2.2, smooth(0.8, 5, far)), 0.2);
        W.neck = 0.3 + 0.35 * smooth(4, 1, far);
        return 0.7;
      }
      g.stage = 'nose';
      g.t = 0;
      this.say('whine', 0.9);
    }
    if (g.stage === 'nose') {
      // A nudge with his nose, twice, and a wait after each.
      this.faceYaw = Math.atan2(g.him.x - b.position.x, g.him.z - b.position.z);
      const push = Math.sin(Math.PI * clamp((g.t - 0.7) / 0.7)) + Math.sin(Math.PI * clamp((g.t - 2) / 0.7));
      W.neck = 1.0 + 0.3 * push;
      W.headPitch = 0.3 - 0.35 * push;
      W.frontX = 0.02 * push;
      if (g.t < 3.4) return 0.05;
      g.stage = 'down';
      g.t = 0;
    }
    if (g.t < 1.6) this.faceYaw = g.yaw;
    if (g.t < 0.9) return 0.2;
    // Down on his front with his chin on his paws. His eyes go up to her when she is near, and only his eyes.
    const { t } = g;
    const down = smooth(1.2, 2.6, t);
    const up = gap < 5 ? smooth(4, 4.6, t % 11) * smooth(8.2, 7.4, t % 11) : 0;
    Object.assign(W, LIE, { tail: -0.1, curl: 0.5 });
    W.neck = (1.05 - 0.22 * up) * down;
    W.headPitch = (0.1 - 0.1 * up) * down;
    W.ears = -0.3 + 0.35 * up;
    W.lids = 0.42 - 0.3 * up;
    if (up > 0) b.gaze.copy(P.position).y += 1.4;
    if (Math.floor(t / 27) !== Math.floor((t - this.dtNow) / 27)) this.say('whine');
    return 0.12 + 0.3 * up;
  }

  private sit(st: GameState, gap: number): number {
    if (this.cmd.do !== 'sit') return 0;
    const b = this.body;
    const at = this.cmd.at;
    if (at && Math.hypot(at.x - b.position.x, at.z - b.position.z) > (this.stage === 'start' ? 0.35 : 1.2)) {
      this.go(at, 4.5, 0.2);
      this.stage = 'start';
      return 0.4;
    }
    if (this.stage === 'start') this.setStage('down');
    const P = st.player.position;
    const yaw = this.cmd.yaw ?? Math.atan2(P.x - b.position.x, P.z - b.position.z);
    if (this.stageT < 1.2) this.faceYaw = yaw;
    if (this.stageT > 0.25) Object.assign(b.want, st.player.gesture === 'sit' ? LIE : SIT, { wag: gap < 4 ? 0.45 : 0.1 });
    if (this.interestHeat > 0) {
      b.gaze.copy(this.interest);
      b.want.ears = 1;
    }
    if (this.cmd.look) {
      b.gaze.copy(this.cmd.look);
      return 1;
    }
    return 0.8;
  }

  // ---- in goal ----------------------------------------------------------------

  /** The goal he is minding, to go back to after a dive. */
  private post: Extract<DogCommand, { do: 'guard' }> | null = null;
  private side = 0;
  private readonly leapFrom = new THREE.Vector3();
  private readonly leapV = new THREE.Vector3();
  private leapYaw = 0;
  private leapT = 0;
  private leapUp = 0;
  private crouchFor = 0;

  private guard(dt: number): number {
    if (this.cmd.do !== 'guard') return 0;
    const { at, yaw, ball } = this.cmd;
    const b = this.body;
    const W = b.want;
    b.gaze.copy(ball);
    const sx = Math.cos(yaw);
    const sz = -Math.sin(yaw);
    const dx = b.position.x - at.x;
    const dz = b.position.z - at.z;
    const across = dx * sx + dz * sz;
    const out = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    if (Math.abs(out) > 0.7 || Math.abs(across) > 3) {
      this.go(at, clamp(Math.hypot(dx, dz) * 2, 2, 8), 0.25);
      W.tail = 0.8;
      return 0.8;
    }
    // Low in front, bouncing on his toes, always a step across towards the ball.
    this.faceYaw = yaw;
    const bx = ball.x - at.x;
    const bz = ball.z - at.z;
    const far = Math.max(3, bx * Math.sin(yaw) + bz * Math.cos(yaw));
    const want = clamp(((bx * sx + bz * sz) / far) * 2.4, -1.5, 1.5);
    const facing = 1 - smooth(0.3, 0.9, Math.abs(wrapAngle(yaw - b.yaw)));
    this.side = damp(this.side, clamp((want - across) * 3, -1.5, 1.5), 8, dt);
    b.position.x += (sx * this.side - Math.sin(yaw) * out * 2) * dt * facing;
    b.position.z += (sz * this.side - Math.cos(yaw) * out * 2) * dt * facing;
    b.haste = 2.4;
    const beat = Math.sin(this.time * 5.2);
    Object.assign(W, { chest: -0.1 + 0.012 * beat, hip: -0.035 - 0.012 * beat, shiftZ: -0.03, frontX: 0.045, hindX: 0.03, frontZ: 0.05 });
    W.neck = -0.25;
    W.ears = 1;
    W.tail = 0.95;
    W.wag = 0.7;
    b.wagSpeed = 2.6;
    W.jaw = 0.16;
    W.tongue = 0.3;
    W.roll = clamp(this.side * -0.06, -0.1, 0.1);
    return 1;
  }

  /** Working sheep: low and slow with his eye on them, flat out round the side of them, or down in the grass. */
  private herd(c: Extract<DogCommand, { do: 'herd' }>): number {
    const b = this.body;
    const W = b.want;
    const facing = Math.atan2(c.eye.x - b.position.x, c.eye.z - b.position.z);
    b.gaze.copy(c.eye).y += 0.4;
    W.wag = 0;
    if (c.pace < 0.1) {
      this.faceYaw = Math.abs(wrapAngle(facing - b.yaw)) > 0.35 ? facing : null;
      if (this.speed < 1) Object.assign(W, LIE, { wag: 0, tail: 0.1, neck: -0.1, ears: 1, jaw: 0.14, tongue: 0.35 });
      return 1;
    }
    this.go(c.at, c.pace, 0.2);
    const stalk = 1 - smooth(3.4, 5, c.pace);
    W.chest = -0.12 * stalk;
    W.hip = -0.075 * stalk;
    W.neck = 0.95 * stalk;
    W.neckOut = 0.3 * stalk;
    W.headPitch = -0.25 * stalk;
    W.ears = lerp(-0.35, 0.8, stalk);
    W.tail = lerp(0.3, -0.25, stalk);
    b.haste = 1.6;
    return lerp(0.55, 1, stalk);
  }

  private spring(at: THREE.Vector3, seconds: number) {
    const b = this.body;
    const g = this.world.heightAt(at.x, at.z);
    const dx = at.x - b.position.x;
    const dz = at.z - b.position.z;
    const d = Math.hypot(dx, dz);
    this.leapYaw = d > 0.25 ? b.yaw + clamp(wrapAngle(Math.atan2(dx, dz) - b.yaw), -1.35, 1.35) : b.yaw;
    this.crouchFor = clamp(seconds * 0.3, 0, 0.13);
    const T = Math.max(0.16, seconds - this.crouchFor);
    // His chest is some 18 cm ahead of his middle and half a metre up.
    const go = Math.max(0, d - 0.18) / T;
    this.leapV.set((dx / (d || 1)) * go, 0, (dz / (d || 1)) * go);
    if (go > 11) this.leapV.setLength(11);
    const height = clamp(at.y - g - 0.5, 0.05, 1.5);
    this.leapV.y = height / T + 0.5 * 9.8 * T;
    this.leapFrom.copy(b.position);
    this.leapT = -this.crouchFor;
    this.leapUp = 0;
    this.speed = 0;
  }
  private endLeap() {
    const b = this.body;
    b.air = b.leap = b.leapPitch = b.leapRoll = 0;
  }

  // ---- in the boat --------------------------------------------------------------

  /** The boards under his feet, while there are any: height at a place in the world. */
  boards: ((x: number, z: number) => number) | null = null;
  /** Ground with walls and steps, for the hop ashore. Set by the owner. */
  floorAt: (x: number, z: number, y: number) => number = (x, z) => this.world.heightAt(x, z);
  /** Something in the water worth a look, and how far off. Set by the owner. */
  readonly sea = new THREE.Vector3();
  seaFar = Infinity;
  private sailing: 'boat' | 'ashore' | null = null;
  private readonly pot = new THREE.Vector3();
  private potT = 0;
  private hopT = 1;
  private readonly hopFrom = new THREE.Vector3();
  private readonly hopTo = new THREE.Vector3();
  private readonly deck = new THREE.Matrix4();
  private readonly deckWas = new THREE.Matrix4();
  private readonly deckAt = new THREE.Vector3();
  private readonly deckUp = new THREE.Vector3(0, 1, 0);
  private readonly plane = (x: number, z: number) =>
    this.deckAt.y - (this.deckUp.x * (x - this.deckAt.x) + this.deckUp.z * (z - this.deckAt.z)) / this.deckUp.y;

  /** A lobster pot has come up beside the boat. */
  hauled(at: THREE.Vector3) {
    if (this.sailing !== 'boat') return;
    this.pot.copy(at).applyMatrix4(m1.copy(this.deckWas).invert());
    this.potT = 6.5;
  }

  /** Up in the bow of the currach, or on his way in or out of it. */
  private sail(dt: number, st: GameState, boat: Afloat | null) {
    const b = this.body;
    const W = b.want;
    const pos = b.position;
    this.speed = 0;
    b.speed = b.yawRate = 0;
    b.swim = damp(b.swim, 0, 9, dt);
    b.shake = damp(b.shake, 0, 14, dt);
    this.lastPlayer.copy(st.player.position);
    this.voice(dt);
    b.setWind(BREEZE.x * BREEZE.force, BREEZE.z * BREEZE.force, Math.max(BREEZE.gust, boat ? clamp(boat.speed * 0.22) : 0));
    if (boat) {
      this.deck.compose(boat.position, boat.quaternion, ONE);
      if (this.sailing !== 'boat') {
        this.sailing = 'boat';
        this.hopFrom.copy(pos).applyMatrix4(m1.copy(this.deck).invert());
        this.hopT = this.hopFrom.distanceTo(boat.bow) > 7 ? 1 : 0;
        if (this.hopT === 1) {
          this.deckAt.copy(boat.bow).applyMatrix4(this.deck);
          this.boards = this.plane;
          b.place(this.deckAt, boat.yaw);
        }
      } else b.moved(m1.copy(this.deckWas).invert().premultiply(this.deck));
      this.deckWas.copy(this.deck);
      this.deckUp.set(0, 1, 0).applyQuaternion(boat.quaternion);
      this.hopTo.copy(boat.bow);
    } else if (this.sailing === 'boat') {
      this.sailing = 'ashore';
      this.hopFrom.copy(pos);
      const P = st.player;
      // Down on whichever side of her he is coming from.
      const a = P.yaw + (wrapAngle(Math.atan2(pos.x - P.position.x, pos.z - P.position.z) - P.yaw) < 0 ? -1.2 : 1.2);
      this.hopTo.set(P.position.x + Math.sin(a) * 0.95, P.position.y, P.position.z + Math.cos(a) * 0.95);
      this.hopTo.y = this.floorAt(this.hopTo.x, this.hopTo.z, P.position.y);
      // Not off the edge of the pier: at her heels instead.
      if (Math.abs(this.hopTo.y - P.position.y) > 0.6) this.hopTo.copy(P.position);
      this.hopT = this.hopFrom.distanceTo(this.hopTo) > 7 ? 1 : 0;
      this.deckUp.set(0, 1, 0);
    }
    this.boards = this.plane;
    const flying = this.hopT < 1;
    this.hopT = Math.min(1, this.hopT + dt / 0.75);
    const k = this.hopT;
    this.deckAt.lerpVectors(this.hopFrom, this.hopTo, smooth(0, 1, k));
    if (boat) this.deckAt.applyMatrix4(this.deck);
    const heading = boat && !flying ? boat.yaw : flying && k < 0.6 ? Math.atan2(this.deckAt.x - pos.x, this.deckAt.z - pos.z) : b.yaw;
    pos.x = this.deckAt.x;
    pos.z = this.deckAt.z;
    if (flying && k < 1) {
      b.yaw = wrapAngle(b.yaw + wrapAngle(heading - b.yaw) * (1 - Math.exp(-14 * dt)));
      b.air = Math.sin(Math.PI * k) * 0.5;
      b.leap = smooth(0, 0.12, k) * (1 - smooth(0.88, 1, k));
      b.leapPitch = Math.cos(Math.PI * k) * 0.45;
      b.stretch();
      b.gazeWeight = damp(b.gazeWeight, 0, 8, dt);
      return;
    }
    if (flying) this.endLeap();
    if (!boat) {
      this.sailing = null;
      this.boards = null;
      b.place(this.hopTo, b.yaw);
      this.resetMotion();
      return;
    }
    this.potT -= dt;
    const haul = this.potT > 0;
    const side = this.pot.x > 0 ? 1 : -1;
    // Round to the side for a pot, as far as there is room to turn.
    const face = boat.yaw + (haul ? side * 1.9 : 0);
    b.yaw = wrapAngle(b.yaw + wrapAngle(face - b.yaw) * (flying ? 1 : 1 - Math.exp(-(haul ? 4 : 6) * dt)));
    // Legs a little apart, leaning against every roll; up on his feet when there is something to see.
    const right = v5.set(1, 0, 0).applyQuaternion(boat.quaternion);
    const roll = Math.asin(clamp(right.y, -1, 1));
    const seen = this.seaFar < 32;
    const back = !seen && this.time % 13 > 11;
    if (!seen) Object.assign(W, SIT);
    Object.assign(W, {
      roll: -roll * 0.75,
      frontX: 0.02 + Math.min(0.05, Math.abs(roll) * 0.3),
      ears: seen ? 1 : -0.35 * clamp(boat.speed * 0.4),
      wag: seen ? 0.9 : back ? 0.6 : 0.15,
      jaw: seen ? 0.12 : 0.22,
      tongue: seen ? 0 : 0.45,
      neck: seen ? -0.05 : -0.2,
      headRoll: seen ? 0.22 * Math.sin(this.time * 0.9) : 0,
    });
    if (haul) {
      // Nose out over the rail, working at the smell.
      const sniff = Math.sin(this.time * 17) * 0.03 * (Math.sin(this.time * 2.1) > -0.3 ? 1 : 0);
      Object.assign(W, REST_POSE, {
        roll: -roll * 0.75,
        chest: -0.06,
        neck: 0.45,
        neckOut: 0.3,
        headPitch: 0.1 + sniff,
        ears: 1,
        wag: 1,
        tail: 0.9,
      });
      b.gaze.copy(this.pot).applyMatrix4(this.deck);
    } else if (seen) b.gaze.copy(this.sea);
    else if (back) b.gaze.copy(st.player.position).y += 0.9;
    else {
      const a = boat.yaw + 0.35 * Math.sin(this.time * 0.5);
      b.gaze.set(pos.x + Math.sin(a) * 12, pos.y + 0.9, pos.z + Math.cos(a) * 12);
    }
    b.gazeWeight = damp(b.gazeWeight, haul ? 0.8 : seen ? 1 : 0.7, 5, dt);
    b.pant = damp(b.pant, 0.15, 2, dt);
  }

  private dive(dt: number): number {
    const b = this.body;
    const W = b.want;
    const V = this.leapV;
    if (this.cmd.do !== 'dive') return 0;
    b.gaze.copy(this.cmd.at);
    b.haste = 6;
    W.ears = -0.3;
    W.tail = 0.6;
    this.leapT += dt;
    const t = this.leapT;
    const turn = wrapAngle(this.leapYaw - b.yaw);
    if (this.stage !== 'landed') {
      b.yaw = wrapAngle(b.yaw + turn * (1 - Math.exp(-13 * dt)));
      if (t < 0) {
        Object.assign(W, { hip: -0.13, chest: -0.12, shiftZ: -0.05 });
        return 1;
      }
      this.leapUp = V.y * t - 4.9 * t * t;
      const vy = V.y - 9.8 * t;
      if (this.leapUp > 0 || t < 0.08) {
        b.air = Math.max(0, this.leapUp);
        b.leap = smooth(0, 0.1, t);
        b.leapPitch = clamp(vy * 0.13, -0.55, 0.6);
        // Rolled a little towards the side he goes, one shoulder down.
        b.leapRoll = clamp(wrapAngle(Math.atan2(V.x, V.z) - (this.post?.yaw ?? b.yaw)), -1, 1) * 0.3;
        b.position.x += V.x * dt;
        b.position.z += V.z * dt;
        // Past the ball the lunge is spent, so that he drops near the post.
        const spent = t > this.cmd.seconds - this.crouchFor ? Math.exp(-3.5 * dt) : 1;
        V.x *= spent;
        V.z *= spent;
        Object.assign(W, { flex: -0.25, neckOut: 0.35, jaw: 0.75 * smooth(0.02, 0.12, t), tail: 1 });
        b.stretch();
        return 0.5;
      }
      this.setStage('landed');
      this.endLeap();
      this.speed = Math.min(Math.hypot(V.x, V.z) * 0.75, 5);
      b.yaw = wrapAngle(b.yaw);
    }
    // Down in a heap, legs braced, then up again.
    const k = 1 - smooth(0.05, 0.5, this.stageT);
    Object.assign(W, { hip: -0.12 * k, chest: -0.16 * k, frontZ: 0.08 * k, splay: 0.3 * k, jaw: 0.3, tongue: 0.4, wag: 0.8, tail: 0.9 });
    if (this.stageT > 0.55) {
      const post = this.post;
      if (post) {
        this.cmd = post;
        this.setStage('start');
      } else this.command({ do: 'follow' });
    }
    return 0.8;
  }

  chasing(ball: THREE.Vector3): boolean {
    return this.cmd.do === 'fetch' && this.cmd.ball === ball;
  }
  private tease = 0;
  private fetch(st: GameState): number {
    if (this.cmd.do !== 'fetch') return 0;
    const b = this.body;
    const W = b.want;
    const { ball, to } = this.cmd;
    W.tail = 0.9;
    W.wag = 0.7;
    W.ears = 0.6;
    if (this.stage === 'start') {
      b.gaze.copy(ball);
      const d = Math.hypot(ball.x - b.position.x, ball.z - b.position.z);
      this.go(ball, clamp(1.2 + d * 2.2, 1.6, 9.5), 0.42);
      if (d < 0.95) {
        W.neck = 1.05;
        W.headPitch = 0.4;
        W.jaw = 0.7;
      }
      if (d < (b.swim > 0.4 ? 0.75 : 0.5) && ball.y - Math.max(this.world.heightAt(ball.x, ball.z), st.tide) < 0.6) {
        this.tease = this.rand() < 0.22 ? 2.6 : 0;
        this.setStage('carry');
        this.ctx.events.emit('dog:pickup', { position: ball });
      }
      return 1;
    }
    if (this.stage === 'carry') {
      const d = Math.hypot(to.x - b.position.x, to.z - b.position.z);
      W.jaw = 0.42;
      W.neck = -0.15;
      if (this.tease > 0 && d < 3.6 && b.swim < 0.1) {
        // Come and get it.
        this.tease -= this.playerSpeed > 1 ? 0.05 : 0.02;
        this.faceYaw = Math.atan2(to.x - b.position.x, to.z - b.position.z);
        Object.assign(W, BOW, { wag: 1, tail: 1.2, jaw: 0.42 });
        return 1;
      }
      this.go(to, clamp(d * 1.6, 1.4, 7), 1.0);
      if (d < 1.3) {
        this.setStage('done');
        this.proud = Math.max(this.proud, 3);
        this.ctx.events.emit('dog:drop', { position: b.headWorld });
        this.say('happy', 0.4);
      }
      return 0.6;
    }
    // Waits for the next one.
    Object.assign(W, { wag: 1, tail: 1, ears: 1, jaw: 0.2, tongue: 0.6 });
    this.faceYaw = Math.atan2(st.player.position.x - b.position.x, st.player.position.z - b.position.z);
    return 1;
  }

  private pet(dt: number, st: GameState, gap: number): number {
    const b = this.body;
    const W = b.want;
    const P = st.player;
    // In front of your kneeling knee, facing you.
    fwd(P.yaw, v2);
    v.copy(P.position).addScaledVector(v2, 0.98);
    const d = Math.hypot(v.x - b.position.x, v.z - b.position.z);
    if (this.stage === 'start') {
      this.go(v, clamp(d * 2.2, 1.2, 5), 0.08);
      W.wag = 1;
      W.tail = 0.9;
      if (d < 0.22 || this.stageT > 4) this.setStage('lean');
      return 1;
    }
    this.faceYaw = P.yaw + Math.PI;
    this.petT += dt;
    Object.assign(W, SIT);
    const k = smooth(0.3, 0.9, this.petT);
    W.wag = 1;
    b.wagSpeed = 3;
    W.lids = 0.9 * k;
    W.ears = -0.45 * k;
    W.neck = -0.25 * k;
    W.headPitch = -0.28 * k;
    W.headRoll = 0.28 * Math.sin(this.petT * 1.7) * k;
    W.jaw = 0.16 * k;
    W.tongue = 0.4 * k;
    if (this.petT > 0.7 && !this.petDone) {
      this.petDone = true;
      this.worry = 0;
      this.proud = Math.max(this.proud, 4);
      this.ctx.events.emit('dog:petted', { position: b.position });
    }
    if (this.petT > 1.2 && P.gesture !== 'pet') {
      this.setStage('done');
      this.command({ do: 'follow' });
      this.wantShake = this.rand() < 0.35;
    }
    return gap < 3 ? 0.35 : 1;
  }

  private ride(st: GameState) {
    const W = this.body.want;
    this.speed = 0;
    W.ears = -0.35;
    W.jaw = 0.3;
    W.tongue = 0.8;
    W.wag = 0;
    W.neck = -0.3;
    W.headYaw = 0.95 * Math.sin(this.time * 0.6) + st.player.roll * -0.4;
    W.headPitch = 0.08 * Math.sin(this.time * 1.1);
    W.headRoll = -st.player.roll * 0.4;
  }

  /** The three notes. Ears up, a beat, an answer, then he comes. */
  private called(dt: number, st: GameState, gap: number, look: number): number {
    this.calledT += dt;
    const t = this.calledT;
    const b = this.body;
    const W = b.want;
    const P = st.player;
    if (this.cmd.do === 'ride' || this.cmd.do === 'dig' || this.cmd.do === 'pet') {
      this.calledT = -1;
      return look;
    }
    W.ears = 1;
    W.lids = 0;
    if (t < 0.75) {
      this.hasGoal = false;
      this.faceYaw = null;
      W.neck = -0.45;
      W.headRoll = 0.3;
      W.wag = 0.2;
      return 1;
    }
    const arriveR = 2.1;
    if (this.cmd.do === 'lead') {
      // He knows where you want to go: show it again, plainly.
      if (this.stage === 'wait' || this.stage === 'run') {
        if (gap > 16) this.setStage('fetch');
        else {
          this.setStage('wait');
          this.stageT = 2.25;
        }
      }
      this.calledT = -1;
      return 1;
    }
    if (gap > arriveR + 0.6 && t < 12) {
      fwd(P.yaw + 0.55 * this.slotSide, v)
        .multiplyScalar(arriveR)
        .add(P.position);
      this.go(v, clamp(gap * 1.6, 3, 11.5), 0.4);
      W.tail = 0.8;
      return 0.9;
    }
    if (t < 14) this.setIdle('sit', 3.5);
    this.calledT = -1;
    return 1;
  }

  private howl(dt: number) {
    this.howlT += dt;
    const t = this.howlT;
    const k = smooth(0.15, 0.7, t) * (1 - smooth(2.9, 3.5, t));
    const W = this.body.want;
    this.hasGoal = false;
    this.faceYaw = null;
    Object.assign(W, SIT);
    W.neck = -0.75 * k;
    W.headPitch = -0.85 * k;
    W.jaw = 0.3 * k * (1 + 0.12 * Math.sin(t * 26));
    W.ears = -0.7 * k;
    W.lids = 0.8 * k;
    W.wag = 0.15;
    if (t > 0.1) this.body.gazeWeight *= 1 - k;
    if (t > 3.6) {
      this.howlT = -1;
      if (this.cmd.do === 'howl') this.cmd = this.aloft ? { do: 'sit', yaw: this.body.yaw } : { do: 'follow' };
    }
  }

  private shakeOff(dt: number) {
    const b = this.body;
    this.shakeT += dt;
    const t = this.shakeT;
    b.shake = smooth(0.35, 0.6, t) * (1 - smooth(1.5, 1.9, t));
    this.hasGoal = false;
    this.faceYaw = null;
    // Up on four braced legs, however he was resting.
    Object.assign(b.want, REST_POSE);
    b.want.neck = 0.35;
    b.want.hindX = 0.025;
    b.want.frontX = 0.025;
    b.want.wag = 0;
    b.gazeWeight *= 0.8;
    if (b.shake > 0.5 && this.wet > 0.2 && this.rand() < dt * 70) this.onDrops?.(b.headWorld);
    this.wet = Math.max(0, this.wet - dt * 0.35);
    if (t > 1.95) {
      this.shakeT = -1;
      this.shookAt = this.time;
      this.wantShake = false;
    }
  }

  private voice(dt: number) {
    this.barkT = Math.max(0, this.barkT - dt);
    const W = this.body.want;
    for (let i = 0; i < this.barkQueue.length; i++) {
      const q = this.barkQueue[i];
      if (this.time < q.at) continue;
      this.barkQueue.splice(i--, 1);
      this.ctx.events.emit('dog:bark', { position: this.body.headWorld, kind: q.kind });
      this.barkKind = q.kind;
      this.barkA = q.kind === 'whine' ? 0.7 : 0.24;
      this.barkT = 2.2;
    }
    if (this.barkA > 0) {
      this.barkA -= dt;
      if (this.barkKind === 'happy' || this.barkKind === 'alert') {
        const k = Math.sin(clamp(this.barkA / 0.24) * Math.PI);
        W.jaw = Math.max(W.jaw, 0.55 * k);
        W.headPitch -= 0.3 * k;
        W.neckOut += 0.12 * k;
        W.chest += 0.025 * k;
        W.ears = 0.2;
      } else if (this.barkKind === 'whine') {
        W.jaw = Math.max(W.jaw, 0.06);
        W.ears = -0.8;
        W.neck += 0.2;
      }
    }
  }
  private barkA = 0;
  private barkKind = 'happy';

  // ---- legs under the plan ----------------------------------------------------

  private move(dt: number, st: GameState, gap: number) {
    const b = this.body;
    const pos = b.position;
    const P = st.player;
    if (this.cmd.do === 'ride' || (this.cmd.do === 'dive' && this.stage !== 'landed')) return;
    if (this.over) return this.clearing(dt);
    let wantV = 0;
    let wantYaw = b.yaw;
    if (this.hasGoal) {
      let gx = this.goal.x - pos.x;
      let gz = this.goal.z - pos.z;
      const d = Math.hypot(gx, gz);
      if (d > this.stop) {
        // Go round the player rather than through.
        const ux = gx / (d || 1);
        const uz = gz / (d || 1);
        const px = P.position.x - pos.x;
        const pz = P.position.z - pos.z;
        const along = px * ux + pz * uz;
        const across = px * uz - pz * ux;
        const clear = 1.1;
        if (along > 0 && along < Math.min(d, 3.5) && Math.abs(across) < clear && this.cmd.do !== 'pet') {
          const push = (clear - Math.abs(across)) * (across > 0 ? -1 : 1) * 1.5;
          gx += uz * push * Math.min(d, 2);
          gz += -ux * push * Math.min(d, 2);
        }
        this.avoid(dt, st, d);
        if (this.jumps() && this.takeOff(Math.atan2(gx, gz), d)) return this.clearing(dt);
        wantYaw = Math.atan2(gx, gz) + this.detour;
        wantV = Math.min(this.goalSpeed, Math.sqrt(2 * 7 * Math.max(0, d - this.stop)) + 0.25);
      }
    }
    const err = wrapAngle(wantYaw - b.yaw);
    if (this.hasGoal && wantV > 0) wantV *= lerp(1, 0.16, smooth(0.5, 1.9, Math.abs(err)));
    // Legs are short and hills are steep.
    if (Math.abs(this.speed) > 0.5) {
      const h = this.world.heightAt(pos.x + Math.sin(b.yaw) * 0.6, pos.z + Math.cos(b.yaw) * 0.6) - this.world.heightAt(pos.x, pos.z);
      wantV *= clamp(1.12 - Math.max(0, h / 0.6) * 0.55, 0.35, 1);
      // Going down he checks his pace before the drop, not on it.
      const far = 0.8 + this.speed * 0.22;
      const x = pos.x + Math.sin(b.yaw) * far;
      const z = pos.z + Math.cos(b.yaw) * far;
      const fall = Math.max(-h / 0.6, (this.world.heightAt(pos.x, pos.z) - this.world.heightAt(x, z)) / far);
      // Showing the way comes first: never slower than keeps him ahead of you.
      const keep = this.cmd.do === 'lead' ? Math.hypot(P.velocity.x, P.velocity.z) + 2 : 0;
      wantV = Math.min(wantV, Math.max(keep, lerp(9.5, 3.6, smooth(0.3, 0.85, fall))));
    }
    if (b.swim > 0.4) wantV = Math.min(wantV, 2.7);
    const rate = wantV > this.speed ? 9 : 13;
    this.speed += clamp(wantV - this.speed, -rate * dt, rate * dt);

    let turnTo = err;
    if (!(this.hasGoal && wantV > 0)) turnTo = this.faceYaw === null ? 0 : wrapAngle(this.faceYaw - b.yaw);
    const maxTurn = lerp(3.4, 4.6, smooth(0.3, 2, this.speed)) * lerp(1, 0.7, smooth(4, 9, this.speed));
    const wr = Math.abs(turnTo) < 0.05 ? turnTo * 3 : clamp(turnTo * 5, -maxTurn, maxTurn);
    b.yawRate += clamp(wr - b.yawRate, -26 * dt, 26 * dt);
    b.yaw = wrapAngle(b.yaw + b.yawRate * dt);
    b.speed = this.speed;

    // He is brave, not foolish: no running over an edge or up a wall. He tries to slip
    // along it, and if that is no good either he stops there and looks for another way.
    let slip = 0;
    if (this.speed > 0.05 && !this.aloft && b.swim < 0.3) {
      const h0 = this.world.heightAt(pos.x, pos.z);
      let best = NaN;
      for (const d of LEDGE) {
        const x = pos.x + Math.sin(b.yaw + d) * 0.55;
        const z = pos.z + Math.cos(b.yaw + d) * 0.55;
        if (Math.abs(this.world.heightAt(x, z) - h0) < 0.72 || (h0 > st.tide - 0.5 && h0 < st.tide + 0.4)) {
          best = d;
          break;
        }
      }
      if (Number.isNaN(best)) this.speed *= Math.exp(-18 * dt);
      else {
        slip = best;
        if (best !== 0) this.speed *= Math.exp(-3 * dt);
      }
    }
    this.slip = damp(this.slip, slip, 14, dt);
    const along = b.yaw + this.slip;
    pos.x += Math.sin(along) * this.speed * dt;
    pos.z += Math.cos(along) * this.speed * dt;

    // Keep out of walls, and out from under your feet.
    this.nearT -= dt;
    if (this.nearT < 0) {
      this.nearT = 0.5;
      this.near.length = 0;
      for (const c of this.world.colliders) {
        const r = c.kind === 'cylinder' ? c.r : Math.hypot(c.hx, c.hz);
        if (Math.hypot(c.x - pos.x, c.z - pos.z) < r + 8) this.near.push(c);
      }
    }
    if (!this.aloft) for (const c of this.near) pushOut(c, pos, 0.3);
    if (this.cmd.do !== 'pet') {
      const ax = pos.x - P.position.x;
      const az = pos.z - P.position.z;
      const a = Math.hypot(ax, az);
      const min = b.swim > 0.4 ? 1.35 : 0.72;
      if (a < min && Math.abs(P.position.y - pos.y) < 1.5) {
        // Put down exactly where she stands, he has to go some way or other.
        const k = (min - a) * (1 - Math.exp(-14 * dt));
        pos.x += a > 0.01 ? (ax / a) * k : k;
        pos.z += a > 0.01 ? (az / a) * k : 0;
      }
    }

    // Lost or stuck: slip round behind the camera and come running.
    if (this.hasGoal && wantV > 0.5) {
      const d = Math.hypot(this.goal.x - pos.x, this.goal.z - pos.z);
      if (d > this.lastDist - 0.25 * dt) this.stuck += dt;
      else this.stuck = Math.max(0, this.stuck - dt * 2);
      this.lastDist = d;
    } else this.stuck = 0;
    if (
      P.mode !== 'glide' &&
      !this.aloft &&
      this.cmd.do !== 'herd' &&
      !this.racing &&
      !this.grief &&
      (gap > 45 || (this.stuck > 6 && gap > 9 && !this.inView(pos)))
    )
      this.catchUp(st);
  }

  // ---- over walls ---------------------------------------------------------------

  /** Mid-leap: where from and to, how long it takes, and how high its middle is above the line between. */
  private over: { t: number; time: number; from: THREE.Vector3; to: THREE.Vector3; crest: number; landed: number } | null = null;
  private hurdled = 0;
  private jumps(): boolean {
    const d = this.cmd.do;
    return !this.aloft && this.body.swim < 0.2 && (!!this.racing || d === 'follow' || d === 'lead' || d === 'fetch' || d === 'dig');
  }
  /** Is there a wall in front that he can clear, with somewhere to land? If so he is on his way. */
  private takeOff(yaw: number, far: number): boolean {
    const b = this.body;
    const p = b.position;
    if (this.time - this.hurdled < 0.5 || Math.abs(wrapAngle(yaw - b.yaw)) > 0.6) return false;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    // The faster he comes the further off he takes it.
    const reach = 0.5 + Math.min(1.1, this.speed * 0.13);
    let top = -Infinity;
    let first = 0;
    let last = 0;
    for (let d = 0.3; d <= reach + 1.6; d += 0.1) {
      const x = p.x + s * d;
      const z = p.z + c * d;
      let hit = false;
      for (const col of this.near) {
        if (col.y1 < p.y + 0.28 || col.y0 > p.y + 1.2 || !insideCollider(col, x, z, 0.12)) continue;
        if (col.y1 - p.y > HURDLE) return false;
        top = Math.max(top, col.y1);
        hit = true;
      }
      if (hit) {
        first ||= d;
        last = d;
      } else if (first && d > last + 0.3) break;
    }
    if (!first || first > reach || last > reach + 1.4 || first > far) return false;
    const land = last + 0.55 + Math.min(0.9, this.speed * 0.1);
    v2.set(p.x + s * land, 0, p.z + c * land);
    v2.y = this.world.heightAt(v2.x, v2.z);
    if (Math.abs(v2.y - p.y) > 1.3 || v2.y < this.stTide - 0.4) return false;
    if (this.near.some((col) => col.y1 > v2.y + 0.28 && col.y0 < v2.y + 0.8 && insideCollider(col, v2.x, v2.z, 0.3))) return false;
    // Over the middle of the wall his belly has to be above it.
    const k = clamp((first + last) / 2 / land, 0.25, 0.75);
    const crest = Math.max(0.3, (top - 0.2 - lerp(p.y, v2.y, k)) / (4 * k * (1 - k)));
    this.over = {
      t: 0,
      time: 2 * Math.sqrt((2 * crest) / 9.8),
      from: p.clone(),
      to: v2.clone(),
      crest,
      landed: Math.max(3.4, Math.min(this.speed, 8)),
    };
    b.yawRate = 0;
    this.detour = 0;
    return true;
  }
  private clearing(dt: number): void {
    const o = this.over!;
    const b = this.body;
    const W = b.want;
    o.t = Math.min(1, o.t + dt / o.time);
    const { t } = o;
    b.yaw = wrapAngle(b.yaw + wrapAngle(Math.atan2(o.to.x - o.from.x, o.to.z - o.from.z) - b.yaw) * (1 - Math.exp(-16 * dt)));
    b.position.x = lerp(o.from.x, o.to.x, t);
    b.position.z = lerp(o.from.z, o.to.z, t);
    // The body rides on the ground under it; the leap is measured from there.
    const ground = this.world.heightAt(b.position.x, b.position.z);
    b.air = Math.max(0, lerp(o.from.y, o.to.y, t) + 4 * o.crest * t * (1 - t) - ground);
    b.leap = Math.min(smooth(0, 0.16, t), 1 - smooth(0.84, 1, t));
    b.leapPitch = clamp((1 - 2 * t) * (0.35 + o.crest * 0.3), -0.55, 0.55);
    b.leapRoll = 0;
    b.speed = this.speed = Math.hypot(o.to.x - o.from.x, o.to.z - o.from.z) / o.time;
    Object.assign(W, { flex: 0.12 * Math.sin(Math.PI * t), neckOut: 0.2, ears: lerp(-0.4, 0.8, t), tail: 0.9, jaw: 0.3 });
    b.haste = 5;
    b.stretch();
    if (t < 1) return;
    this.over = null;
    this.hurdled = this.time;
    this.endLeap();
    this.speed = o.landed;
    this.stuck = 0;
  }

  // ---- at the dancing -----------------------------------------------------------

  private beat = 0;
  private sway = 0;
  /** From one foot to the other, as if somebody were going to throw one of them. */
  private watchDancing(dt: number, P: GameState['player']): number {
    const b = this.body;
    const W = b.want;
    const { t, load } = P.play!;
    // Her left and right, from where he sits. Between steps he waits for the next.
    if (t < 0.12) this.beat = load === 1 ? 1 : load === 2 ? -1 : this.beat;
    this.sway = damp(this.sway, this.beat, 9, dt);
    const up = load === 3 ? Math.sin(Math.PI * clamp(t / 0.36)) : 0;
    const a = P.yaw + Math.PI / 2;
    b.gaze.set(P.position.x + Math.sin(a) * this.sway * 1.5, P.position.y + 0.3 + up * 0.9, P.position.z + Math.cos(a) * this.sway * 1.5);
    b.haste = 2;
    W.ears = 1;
    W.headRoll = 0.24 * this.sway;
    W.wag = 0.7;
    // A stamp goes through him.
    if (load === 4 && t < 0.16) {
      W.chest -= 0.025;
      W.jaw = 0.4;
    }
    return 1;
  }

  private detour = 0;
  private detourT = 0;
  private avoid(dt: number, st: GameState, dist: number) {
    // Feel ahead a few steps and lean away from cliffs, deep water and walls.
    this.detourT -= dt;
    if (this.detourT > 0) return;
    this.detourT = 0.12;
    const b = this.body.position;
    const base = Math.atan2(this.goal.x - b.x, this.goal.z - b.z);
    const reachM = Math.min(dist, 1.2 + this.speed * 0.45);
    let best = 0;
    let cost = Infinity;
    for (let i = 0; i < 9; i++) {
      const a = ((i + 1) >> 1) * (i & 1 ? 1 : -1) * 0.36;
      const c = this.risk(base + a, reachM, st.tide) + Math.abs(a) * 0.7 + Math.abs(a - this.detour) * 0.35;
      if (c < cost) {
        cost = c;
        best = a;
      }
      if (i === 0 && c < 0.12) break;
    }
    this.detour = lerp(this.detour, best, 0.6);
  }
  private risk(a: number, r: number, tide: number): number {
    const p = this.body.position;
    const s = Math.sin(a);
    const c = Math.cos(a);
    let h0 = this.world.heightAt(p.x, p.z);
    let cost = 0;
    for (let k = 1; k <= 3; k++) {
      const d = (r * k) / 3;
      const x = p.x + s * d;
      const z = p.z + c * d;
      const h = this.world.heightAt(x, z);
      const slope = Math.abs(h - h0) / (r / 3);
      if (slope > 0.7) cost += (slope - 0.7) * 3;
      if (h < tide - 0.5) cost += 0.9;
      h0 = h;
      // A low wall is only worth going round if the gap is close by.
      for (const col of this.near)
        if (insideCollider(col, x, z, 0.32)) cost += this.jumps() && col.kind === 'box' && col.y1 - p.y < HURDLE ? 0.2 : 3;
    }
    return cost;
  }

  private inView(p: THREE.Vector3): boolean {
    v.copy(p).project(this.ctx.camera);
    return v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.15;
  }

  /** Reappear somewhere sensible behind the camera. */
  catchUp(st: GameState) {
    const P = st.player.position;
    const cam = this.ctx.camera.position;
    const back = Math.atan2(cam.x - P.x, cam.z - P.z);
    const wet = this.world.heightAt(P.x, P.z) < st.tide - 0.5;
    for (let i = 0; i < 24; i++) {
      const a = back + ((i + 1) >> 1) * (i & 1 ? 1 : -1) * 0.22;
      const r = 15 - (i % 3) * 3;
      v2.set(P.x + Math.sin(a) * r, 0, P.z + Math.cos(a) * r);
      v2.y = this.world.heightAt(v2.x, v2.z);
      if (!wet && v2.y < st.tide - 0.3) continue;
      if (Math.abs(v2.y - P.y) > 9) continue;
      if (this.world.colliders.some((c) => insideCollider(c, v2.x, v2.z, 0.4))) continue;
      if (this.inView(v2) && i < 20) continue;
      this.body.place(v2, Math.atan2(P.x - v2.x, P.z - v2.z));
      this.speed = 5;
      this.stuck = 0;
      this.flow = this.cmd.do === 'lead' ? this.flow : null;
      return;
    }
    this.stuck = 0;
  }

  private stTide = 0;
  resetMotion() {
    if (this.over) this.endLeap();
    this.over = null;
    this.speed = 0;
    this.stuck = 0;
    this.nearT = 0;
  }
}

export function pushOut(c: Collider, p: THREE.Vector3, r: number) {
  if (p.y > c.y1 - 0.15 || p.y + 0.5 < c.y0) return;
  if (c.kind === 'cylinder') {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < c.r + r && d > 1e-4) {
      p.x = c.x + (dx / d) * (c.r + r);
      p.z = c.z + (dz / d) * (c.r + r);
    }
    return;
  }
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  let x = dx * k - dz * s;
  let z = dx * s + dz * k;
  const ox = c.hx + r - Math.abs(x);
  const oz = c.hz + r - Math.abs(z);
  if (ox <= 0 || oz <= 0) return;
  if (ox < oz) x += Math.sign(x || 1) * ox;
  else z += Math.sign(z || 1) * oz;
  p.x = c.x + x * k + z * s;
  p.z = c.z - x * s + z * k;
}
