/** Three ponies and their riders for the race along the strand. The race says where they are; this makes them gallop. */
import * as THREE from 'three';
import type { Ctx, GameState, World } from '../../core/types';
import { Figure, Hold } from '../player/figure';
import type { Folk, FolkLook, FolkShop } from '../player/folk';
import { clamp, damp } from '../rig';
import { smooth } from '../../core/math';
import { Crowd } from './crowd';
import { Quad, type Ground } from './quad';
import { COATS, type Roam } from './roam';

const silk = (
  body: number,
  sleeve: number,
  cap: number,
  face: FolkLook['face'],
  hair: [number, number, number],
  long: number,
): FolkLook => ({
  scale: 0.95,
  girth: 1,
  face,
  hair: { dark: hair[0], mid: hair[1], light: hair[2], long, fringe: true, beard: 0, capped: true },
  body,
  sleeve,
  collar: sleeve === body ? 0xf0ece0 : body,
  trousers: 0xe9e3d3,
  knit: false,
  cap,
});
const RIDERS: FolkLook[] = [
  silk(0x147a43, 0xf2efe4, 0x147a43, { skin: 0xebcab6, brow: 0x3a2114, iris: 0x4a6b3a }, [0x1f120b, 0x4a2c1a, 0x7d5232], 0.4),
  silk(0xc4231d, 0xc4231d, 0xc4231d, { skin: 0xdfbca6, brow: 0x1d130e, iris: 0x54402a }, [0x100b09, 0x2a1d17, 0x54402f], 1.4),
  silk(0x1f4fae, 0xf3c52c, 0xf3c52c, { skin: 0xf2d4c2, brow: 0xa0622a, iris: 0x4f7f9c }, [0x6a3412, 0xb8692a, 0xe0a050], 0.4),
];
/** Bay, dapple grey and palomino. */
const MOUNTS = [4, 0, 3];
const HEARD = 60;

const v = new THREE.Vector3();
const ankle = new THREE.Vector3();
const pole = new THREE.Vector3();
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();
const e4 = new THREE.Euler(0, 0, 0, 'YXZ');

interface Racer {
  q: Quad;
  tint: number[];
  on: boolean;
  folk: Folk | null;
  figure: Figure | null;
  look: number;
  /** How far they have come, and how the race went: 1 for whoever won it, -1 for the rest, 0 while it is on. */
  gone: number;
  result: number;
  since: number;
  puff: number;
}

export class Racers {
  readonly object = new THREE.Group();
  private crowd: Crowd | null = null;
  private list: Racer[] = [];
  private trash: { dispose(): void }[] = [];
  private hold = [new Hold(), new Hold()];
  private time = 0;
  private tide = 0;
  /** One of them, leaning over to clap the neck of her pony, or lifting a cap to her. */
  private kindly: { i: number; at: THREE.Vector3; how: 'clap' | 'cap'; w: number; t: number; on: boolean } | null = null;
  private off: () => void;

  constructor(
    private ctx: Ctx,
    private world: World,
    private roam: Roam,
    private shop: FolkShop,
  ) {
    this.object.name = 'racers';
    this.off = ctx.events.on('race:finish', ({ won }) => {
      const out = this.list.filter((r) => r.on);
      const first = out.sort((a, b) => b.gone - a.gone)[0];
      for (const r of out) r.result = !won && r === first ? 1 : -1;
    });
  }

  private keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
  private ground: Ground = (x, z) => this.world.heightAt(x, z);

  private make() {
    const { ctx } = this;
    const { build, geometry } = this.roam.pony;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
    this.crowd = new Crowd(build.bones, geometry, mat, RIDERS.length, true, ctx.uniforms.uTime, ctx.uniforms.uWind);
    this.object.add(this.crowd.mesh);
    RIDERS.forEach((_, i) => {
      const q = new Quad(build);
      q.crowd = this.crowd!;
      q.size = [1.02, 1, 1.05][i];
      q.seed = i * 17.3;
      q.phase = i * 0.31;
      q.onStep = (_foot, at) => this.step(q, at);
      this.list.push({
        q,
        tint: COATS[MOUNTS[i]].slice(),
        on: false,
        folk: null,
        figure: null,
        look: 0,
        gone: 0,
        result: 0,
        since: 0,
        puff: 0,
      });
    });
  }

  private step(q: Quad, at: THREE.Vector3) {
    const wet = this.tide - at.y;
    if (wet > 0.9 || at.distanceToSquared(this.ctx.camera.position) > HEARD * HEARD) return;
    this.ctx.events.emit('pony:step', {
      position: at,
      surface: wet > 0.08 ? 'water' : this.world.surfaceAt(at.x, at.z),
      speed: Math.abs(q.speed),
    });
  }

  /** Call every frame for each one that is out. The first call makes them. */
  set(i: number, x: number, z: number, yaw: number, speed: number): void {
    if (!this.crowd) this.make();
    const r = this.list[i];
    if (!r) return;
    const { q } = r;
    const y = this.world.heightAt(x, z);
    // Brought out, or back to the line for another.
    if (!r.on || Math.hypot(q.at.x - x, q.at.z - z) > 4) {
      q.place(v.set(x, y, z), yaw);
      r.gone = r.result = r.since = r.puff = 0;
    }
    r.on = true;
    q.at.set(x, y, z);
    q.yaw = yaw;
    q.speed = speed;
  }

  /** `at` is where the hand is wanted, in the world, on the rider's left; for a cap it is who it is lifted to. Kept up to date by the caller. Null sits them up again. */
  reach(i: number, at: THREE.Vector3 | null, how: 'clap' | 'cap'): void {
    if (at && !(this.kindly?.i === i && this.kindly.on)) this.kindly = { i, at, how, w: 0, t: 0, on: true };
    else if (!at && this.kindly) this.kindly.on = false;
  }

  clear(): void {
    this.kindly = null;
    for (const r of this.list) {
      r.on = false;
      if (r.folk) r.folk.root.visible = false;
    }
  }

  update(dt: number, st: GameState) {
    if (!this.crowd) return;
    this.time += dt;
    this.tide = st.tide;
    // The riders are made one a frame, so that the start does not hang.
    const next = this.list.findIndex((r) => r.on && !r.folk);
    if (next >= 0) {
      const r = this.list[next];
      r.folk = this.shop.make(RIDERS[next], this.keep);
      r.figure = new Figure(r.folk.rig);
      this.object.add(r.folk.root);
    }
    const cam = this.ctx.camera;
    this.crowd.begin(cam);
    this.list.forEach((r, i) => {
      if (!r.on) return;
      const { q } = r;
      const W = q.want;
      W.alert = 0.5 * (1 - clamp(q.speed / 7));
      W.ears = -0.6 * clamp((q.speed - 7) / 4);
      W.tail = 0.35 * clamp((q.speed - 3) / 5);
      q.update(dt, this.ground);
      r.tint[3] = clamp(Math.abs(q.speed) * 0.085, 0, 1.1);
      this.crowd!.tint.set(r.tint);
      q.draw();
      if (r.folk) this.sit(r, i, dt);
    });
    this.crowd.end();
  }

  /** Off the saddle and low over the neck at a gallop, upright at a walk. */
  private sit(r: Racer, i: number, dt: number) {
    const { q } = r;
    const { root, rig, hair, gaze, mouth, brows } = r.folk!;
    root.visible = true;
    root.position.copy(q.saddle);
    root.quaternion.setFromEuler(e4.set(-q.pitch * 0.9, q.yaw, -q.roll));
    const t = this.time + i * 5.1;
    const beat = q.phase * Math.PI * 2;
    const run = q.gallopK + q.canterK * 0.6;
    const post = q.trotK * 0.05 * Math.max(0, Math.sin(beat));
    const nod = run * Math.cos(beat - 0.6);
    // Knees and ankles take up the pony's rise and fall; the head stays nearly still.
    const up = 0.05 + post + run * 0.11 - nod * 0.022;
    const lean = 0.03 + run * 0.86 + post * 1.2;
    r.gone += Math.max(0, q.speed) * dt;
    r.puff = clamp(r.puff + (q.speed > 6 ? 0.03 : -0.05) * dt);
    r.since = r.result ? r.since + dt : 0;
    const { since } = r;
    // The winner stands in the stirrups with a fist up. The others sit back and pat a neck that did its best.
    const proud = r.result > 0 ? smooth(since / 0.5) * (1 - smooth((since - 4) / 0.8)) : 0;
    const kind = r.result < 0 ? smooth((since - 0.8) / 0.8) * (1 - smooth((since - 5) / 1)) * (1 - 0.7 * run) : 0;
    const K = this.kindly?.i === i ? this.kindly : null;
    if (K) {
      K.w = damp(K.w, K.on ? 1 : 0, 5, dt);
      K.t += dt;
    }
    const over = K?.how === 'clap' ? K.w : 0;
    const cap = K?.how === 'cap' ? K.w : 0;
    const heave = Math.sin(t * (2 + 4 * r.puff)) * 0.035 * r.puff * (1 - run);
    // Now and then a look across at the others.
    const turn = Math.floor(t / 2.7);
    const pick = Math.abs(Math.sin(turn * 12.9898 + i * 78.233) * 43758.5453) % 1;
    r.look = damp(r.look, K?.on ? (over ? 0.8 : 1.1) : pick > 0.72 ? (pick > 0.86 ? 0.9 : -0.9) : 0, 6, dt);
    r.figure!.trunk(
      v.set(0, up + 0.07 * proud, -0.03 - run * 0.14),
      e1.set(lean * (1 - 0.6 * proud) + 0.3 * kind * (1 - over) + 0.3 * over, 0.1 * over, -0.34 * over),
      e2.set(run * 0.22 + nod * 0.03 + heave, r.look * 0.12, -0.2 * over),
      e3.set(run * 0.14 + nod * 0.03, r.look * 0.14, 0),
    );
    const level = -(lean * (1 - 0.6 * proud) + run * 0.36) * 0.86 - nod * 0.05 - 0.12 * proud + 0.1 * kind;
    rig.get('neck').quaternion.setFromEuler(e1.set(level * 0.45, r.look * 0.3, 0));
    rig.get('head').quaternion.setFromEuler(e1.set(level * 0.55, r.look * 0.45, 0));
    const eyeing = pick > 0.72 ? (pick > 0.86 ? 0.35 : -0.35) : 0.1 * Math.sin(Math.floor(t * 0.9) * 2.4);
    gaze.update(dt, t, eyeing, 0.05 + 0.2 * kind, clamp(0.2 + proud + 0.3 * kind + 0.6 * (over + cap)));
    // Set against the wind while it lasts.
    const lips = mouth.morphTargetInfluences!;
    const frown = brows.morphTargetInfluences!;
    lips[0] = damp(lips[0], 0.75 * clamp(0.15 + proud + 0.35 * kind + 0.6 * (over + cap)) * (1 - 0.4 * run), 8, dt);
    lips[1] = damp(lips[1], clamp(0.45 * r.puff * (0.5 + 0.5 * Math.sin(t * 7)) + 0.8 * proud * (1 - smooth((since - 1.6) / 0.5))), 14, dt);
    frown[0] = damp(frown[0], 0.6 * proud + (Math.abs(r.look) > 0.4 ? 0.4 : 0), 9, dt);
    frown[1] = damp(frown[1], 0.7 * run * (1 - proud), 7, dt);
    hair.time.value = t;
    hair.pull.value.set(0, -1 + nod * 0.2, -0.95 * run);
    const push = run * 0.035 * Math.cos(beat + 1);
    for (const S of [1, -1] as const) {
      // Short stirrups for a race.
      ankle.set(0.325 * S, -0.58 + run * 0.25, 0.1 - run * 0.15);
      r.figure!.foot(S, ankle, pole.set(0.6 * S, 0.3, 1), e1.set(-0.12 + run * 0.1, 0.12 * S, 0));
      const h = this.hold[S > 0 ? 0 : 1];
      h.at.set(0.07 * S, 0.24 + run * 0.06, 0.4 + run * 0.13 + push);
      h.fingers.set(-0.75 * S, -0.35, 0.55);
      h.palm.set(-0.35 * S, -0.7, -0.6);
      h.pole.set(0.75, -0.65, -0.5);
      h.spread(0);
      if (S > 0 && proud > 0.002) {
        h.at.lerp(v.set(0.3, 0.86 + 0.04 * Math.sin(since * 10), 0.1), proud);
        h.fingers.lerp(v.set(0, 1, 0.1), proud);
        h.palm.lerp(v.set(-1, 0, 0.2), proud);
        h.pole.lerp(v.set(0.9, -0.2, -0.2), proud);
      } else if (S > 0 && K && over > 0.002) {
        // Flat of the hand, three or four times.
        root.updateMatrixWorld();
        root.worldToLocal(v.copy(K.at));
        v.y += 0.055 * Math.abs(Math.sin(K.t * 7));
        h.at.lerp(v, over);
        h.fingers.lerp(v.set(0.75, -0.25, 0.6), over);
        h.palm.lerp(v.set(0, -1, 0.1), over);
        h.pole.lerp(v.set(0.5, 0.2, -0.9), over);
        h.spread(0.85 * over);
      } else if (S < 0 && cap > 0.002) {
        // To the peak of it, and out to her.
        const out = smooth((K!.t - 0.75) / 0.35);
        h.at.lerp(v.set(-0.13 - 0.06 * out, 0.77 + 0.06 * out, 0.15 + 0.13 * out), cap);
        h.fingers.lerp(v.set(0.55 - 0.3 * out, 0.8, 0), cap);
        h.palm.lerp(v.set(0.5, 0.1, -0.3 + 0.8 * out), cap);
        h.pole.lerp(v.set(0.9, -0.5, 0.1), cap);
        h.spread(0.85 * cap);
      } else if (S < 0 && kind > 0.002) {
        h.at.lerp(v.set(-0.15, 0.13 + 0.035 * Math.abs(Math.sin(since * 6)), 0.52), kind);
        h.fingers.lerp(v.set(0.1, -0.3, 0.95), kind);
        h.palm.lerp(v.set(0.65, -0.75, 0), kind);
        h.spread(0.8 * kind);
      }
      r.figure!.hand(S, h);
    }
  }

  dispose() {
    this.off();
    this.crowd?.dispose();
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
