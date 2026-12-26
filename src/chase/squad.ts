/** The bodies of the four: the sergeant and his three where the island has them, plain men in dark coats until it does. */
import * as THREE from 'three';
import type { Borrowed, Life } from '../core/types';
import { clamp, damp, dampAngle, lerp, smoothstep } from '../core/math';
import { dancer, type Playing, type Runner } from '../gaa/crowd';
import { Figure, Hold } from '../life/player/figure';
import type { Folk, FolkLook } from '../life/player/folk';
import { LENS } from '../life/people/things';
import type { Guard, Quarry } from './hunt';
import { Cigarette } from './smoke';
import type { Torchlight } from './torch';
import { TOP } from './wall';

const NAMES = ['garda1', 'garda2', 'garda3', 'sergeant'] as const;
const NAVY = 0x151b2b;
const plain = (scale: number, girth: number, hair: number): FolkLook => ({
  scale,
  girth,
  face: { skin: 0xe2bfa9, brow: hair, iris: 0x55708a },
  hair: { dark: hair, mid: hair, light: hair, long: 0.2, fringe: false, beard: 0 },
  body: NAVY,
  sleeve: NAVY,
  collar: 0x8fa6c4,
  trousers: 0x141927,
  knit: false,
  cap: NAVY,
  boots: 0x101012,
  over: { kind: 'jacket', colour: NAVY },
});
const LOOKS = [plain(1.06, 1.06, 0x3a2a1c), plain(1.1, 1.0, 0x1c1512), plain(1.03, 1.12, 0x7a4a24), plain(1.07, 1.26, 0x7d766e)];

interface One {
  playing: Playing;
  /** For what the legs still have to do on a hill. */
  figure: Figure;
  folk: Folk | null;
  lent: Borrowed | null;
  run: Runner;
  yaw: number;
  /** 0..1 how far the arm with the torch is up, and the other one is out. */
  up: number;
  out: number;
  /** How far he has come in to take hold of her, in metres; and 0..1 how firmly the hand is down on her shoulder. */
  step: number;
  held: number;
}

const p = new THREE.Vector3();
const d = new THREE.Vector3();
const mouth = new THREE.Vector3();
const tips = new THREE.Vector3();
const way = new THREE.Vector3();
const shoulder = new THREE.Vector3();
/** An arm's length: from here his hand is down on her shoulder with the elbow still bent. */
const ARM = 0.6;

interface Flare {
  of: number;
  at: THREE.Vector3;
  to: THREE.Vector3;
  k: number;
}

export class Squad {
  private flare: Flare | null = null;
  readonly object = new THREE.Group();
  private list: One[] = [];
  private trash: { dispose(): void }[] = [];
  private time = 0;
  private right = new Hold();
  private left = new Hold();
  private cigarette = new Cigarette();

  /** `ground` puts their boots on the hill; without it they walk as if on a level floor. */
  constructor(
    private life: Life,
    private ground?: (x: number, z: number) => number,
  ) {
    this.object.add(this.cigarette.object);
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    for (let i = 0; i < 4; i++) {
      const lent = life.people?.borrow?.(NAMES[i]) ?? null;
      const folk = lent ? null : (life.folk?.(LOOKS[i], keep) ?? null);
      const rig = lent?.rig ?? folk?.rig;
      if (!rig) continue;
      if (folk) this.object.add(folk.root);
      this.list[i] = {
        playing: dancer(rig, lent?.tall ?? LOOKS[i].scale, i + 40),
        figure: new Figure(rig),
        folk,
        lent,
        yaw: 0,
        up: 1,
        out: 0,
        step: 0,
        held: 0,
        run: {
          x: 0,
          z: 0,
          yaw: 0,
          speed: 0,
          ash: false,
          move: 'run',
          t: 0,
          carrying: false,
          solo: -1,
          eyes: new THREE.Vector3(),
          seat: TOP,
          sure: true,
        },
      };
    }
  }

  /** Where the one being settled stands. */
  private at = { x: 0, y: 0, z: 0, sin: 0, cos: 1, tall: 1 };
  /** The ground beneath a place in his own space, over what is under the middle of him. */
  private under = (x: number, z: number): number => {
    const { at } = this;
    return (this.ground!(at.x + x * at.cos + z * at.sin, at.z - x * at.sin + z * at.cos) - at.y) / at.tall;
  };

  update(dt: number, guards: Guard[], q: Quarry, light: Torchlight, holding: Guard | null, racing = false): void {
    this.time += dt;
    const { right: R, left: L } = this;
    this.cigarette.object.visible = false;
    this.flare = null;
    guards.forEach((g, i) => {
      const one = this.list[i];
      const { torch, tilt } = g;
      const level = Math.cos(tilt);
      light.dir[i].set(Math.sin(torch) * level, Math.sin(tilt), Math.cos(torch) * level);
      if (!one) {
        light.at[i].set(g.x, g.y + 1.2, g.z);
        return;
      }
      const { run, playing, folk, lent } = one;
      const { rest } = g;
      // His shoulders come round to the light; his boots go where he is walking.
      const facing = holding === g ? Math.atan2(q.x - g.x, q.z - g.z) : g.yaw;
      const off = Math.atan2(Math.sin(torch - g.yaw), Math.cos(torch - g.yaw));
      one.yaw = dampAngle(one.yaw, facing + off * (rest || holding === g ? 0 : g.speed > 0.4 ? 0.3 : 0.8), 9, dt);
      Object.assign(run, { x: g.x, z: g.z, yaw: one.yaw, speed: g.speed, sat: rest?.sat ?? 0 });
      const grab = holding === g;
      // They stopped him a pace away from her: he takes it.
      const apart = Math.hypot(q.x - g.x, q.z - g.z);
      const step = grab ? clamp(apart - (q.riding ? 1.05 : ARM - 0.42 * Math.min(0.5, Math.abs(q.y - g.y))), 0, 1) : 0;
      const was = one.step;
      one.step = grab ? damp(was, step, 7, dt) : 0;
      if (one.step > 0) {
        run.x += ((q.x - g.x) / apart) * one.step;
        run.z += ((q.z - g.z) / apart) * one.step;
        run.speed = Math.max(run.speed, dt > 0 ? (one.step - was) / dt : 0);
      }
      const y0 = g.y + (one.step > 0 ? ((q.y - g.y) * one.step) / apart : 0);
      if (grab || g.mind === 'run') run.eyes.set(q.x, q.y - g.y + 1.45, q.z);
      else run.eyes.set(g.x + light.dir[i].x * 9, 1.5 + Math.sin(tilt) * 6, g.z + light.dir[i].z * 9);
      playing.play(dt, this.time, run);
      // The torch at his hip as he strolls, up beside his ear when he has something in it.
      one.up = damp(one.up, g.mind === 'beat' ? 0.25 : 1, 5, dt);
      const turn = grab ? 0 : torch - one.yaw;
      const s = Math.sin(turn);
      const c = Math.cos(turn);
      const jog = Math.sin(this.time * 9 + i) * 0.02 * Math.min(1, g.speed / 4);
      const y = 1.0 + 0.27 * one.up + jog;
      R.at.set(-0.2 + s * 0.24, y, 0.14 + Math.max(0, c) * 0.2);
      // This close it is held back and out to the side, so that it shines on her and not past her.
      if (grab) R.at.lerp(p.set(-0.36, 1.4, 0), one.out);
      R.fingers.set(s * level, Math.sin(tilt), Math.max(0.15, c) * level);
      R.palm.set(1, 0, 0);
      R.pole.set(0.5, -1, -0.5);
      R.spread(0.05);
      if (rest && rest.sat > 0.01) {
        // On his knee, shining off down the field.
        const k = rest.sat;
        R.at.lerp(p.set(-0.2, TOP + 0.1, 0.3), k);
        R.fingers.lerp(d.set(s * level, Math.sin(tilt), Math.max(0.15, c) * level), k);
      }
      playing.hand(-1, R);
      // Pointing as he shouts, or a hand on her shoulder.
      const point = grab ? 1 : g.shouted < 1.5 ? smoothstep(0, 0.2, g.shouted) * (1 - smoothstep(1.1, 1.5, g.shouted)) : 0;
      one.out = damp(one.out, point, 14, dt);
      let resting = false;
      if (grab && this.life.shoulder) {
        // The one across from his free hand, once she has come round to him. Until then it waits in the air over it.
        this.life.shoulder(-1, shoulder);
        const { root } = playing;
        const tall = one.lent?.tall ?? LOOKS[i].scale;
        p.set(shoulder.x - root.position.x, shoulder.y - root.position.y - y0, shoulder.z - root.position.z);
        const [a, b] = [Math.sin(one.yaw), Math.cos(one.yaw)];
        p.set(p.x * b - p.z * a, p.y, p.x * a + p.z * b).divideScalar(tall);
        const near = p.z > 0.1 && Math.hypot(p.x - 0.18, p.y - 1.36, p.z) < 0.74;
        one.held = damp(one.held, near ? 1 : 0, near ? 9 : 5, dt);
        resting = one.held > 0.02;
      } else one.held = 0;
      if (resting) {
        const k = one.out;
        // Down from above, and then the fingers close over the back of it.
        const { held } = one;
        L.at.set(lerp(0.24, p.x, k), lerp(0.95, p.y + 0.012 + 0.16 * (1 - held), k), lerp(0.1, p.z, k));
        L.fingers.set(p.x * 0.35 - 0.12, -0.16 - 0.3 * held, 1).normalize();
        L.palm.set(-0.1, -1, 0);
        L.pole.set(0.75, -0.75, -0.1);
        L.spread(lerp(0.95, 0.42, held), lerp(0.95, 0.5, held));
        playing.hand(1, L);
      } else if (one.out > 0.05) {
        const to = Math.atan2(q.x - g.x, q.z - g.z) - one.yaw;
        const far = grab ? Math.min(0.62, Math.hypot(q.x - g.x, q.z - g.z) - 0.05) : 0.66;
        const k = one.out;
        L.at.set(
          0.24 + (Math.sin(to) * far - 0.1) * k,
          0.95 + (grab ? 0.42 + Math.max(-0.4, Math.min(0.3, q.y - g.y)) : 0.5) * k,
          0.1 + Math.cos(to) * far * k,
        );
        L.fingers.set(Math.sin(to), grab ? -0.25 : 0.05, Math.cos(to));
        L.palm.set(0, -1, 0.1);
        L.pole.set(0.7, -0.7, -0.2);
        L.spread(grab ? 0.7 : 0.05, 1);
        playing.hand(1, L);
      }
      if (rest) {
        const k = rest.smoke;
        const { sat } = rest;
        // Up at his mouth, or hanging off his knee between times.
        L.at.set(
          lerp(lerp(0.29, 0.17, sat), 0.075, k),
          lerp(lerp(0.88, TOP + 0.17, sat), lerp(1.53, TOP + 0.56, sat), k),
          lerp(lerp(0.07, 0.34, sat), 0.17, k),
        );
        L.fingers.set(lerp(-0.1, -0.45, k), lerp(-0.7, 0.72, k), lerp(0.7, 0.05, k)).normalize();
        L.palm.set(lerp(-0.5, 0, k), lerp(-0.8, 0.1, k), lerp(0, -1, k)).normalize();
        L.pole.set(0.7, -0.8, -0.1);
        L.spread(0.35, 0.75);
        playing.hand(1, L);
      }
      const { position, rotation } = playing.root;
      position.y += y0;
      if (this.ground && !rest) {
        const tall = lent?.tall ?? LOOKS[i].scale;
        this.at.x = position.x;
        this.at.y = position.y;
        this.at.z = position.z;
        this.at.sin = Math.sin(rotation.y) * tall;
        this.at.cos = Math.cos(rotation.y) * tall;
        this.at.tall = tall;
        one.figure.settle(this.under, dt, true);
      }
      if (folk) {
        folk.root.position.copy(position);
        folk.root.rotation.copy(rotation);
        folk.gaze.update(dt, this.time + i * 7.3, 0, 0, 0.1);
        folk.mouth.morphTargetInfluences![1] = g.shouted < 1 ? 0.8 : 0;
        folk.hair.time.value = this.time;
        folk.root.updateMatrixWorld(true);
      } else if (lent) lent.stand(position, rotation.y, dt);
      if (rest) {
        const rig = folk?.rig ?? lent!.rig;
        const fingers = rig.get('handL');
        fingers.updateWorldMatrix(true, false);
        const head = rig.get('head');
        head.updateWorldMatrix(true, false);
        mouth.set(0, 0.03, 0.14).applyMatrix4(head.matrixWorld);
        tips.set(0.0, -0.1, 0.02).applyMatrix4(fingers.matrixWorld);
        // Held out from the mouth when it is up there, and down over his knuckles when it is not.
        way.set(Math.sin(one.yaw + 0.3), 0.12 - 0.5 * (1 - rest.smoke), Math.cos(one.yaw + 0.3)).normalize();
        this.cigarette.object.visible = rest.smoke > 0.02 || rest.sat > 0.9;
        this.cigarette.update(dt, tips, way, mouth, rest.draw, rest.match, rest.breathing);
        // Another man's light is lent to the match, for as long as it burns.
        this.flare = rest.match > 0.02 ? { of: i, at: tips, to: mouth, k: rest.match } : null;
      }
      const hand = (folk?.rig ?? lent!.rig).get('handR');
      hand.updateWorldMatrix(true, false);
      light.at[i].copy(p.copy(LENS)).applyMatrix4(hand.matrixWorld);
      // Never inside his own coat.
      light.at[i].addScaledVector(d.copy(light.dir[i]), 0.06);
      // Got her: right in her face.
      if (grab)
        light.dir[i]
          .lerp(
            d
              .set(q.x, q.y + 1.5, q.z)
              .sub(light.at[i])
              .normalize(),
            one.out,
          )
          .normalize();
    });
    const flare = this.flare as Flare | null;
    light.glass.fill(1);
    // Four of them on the one place would bleach it.
    const k = racing ? 0.5 : 1;
    light.tint.forEach((t) => t.setRGB(k, 0.86 * k, 0.6 * k));
    if (!flare) return;
    const i = guards.reduce(
      (a, g, n) =>
        n !== flare.of &&
        (a < 0 || Math.hypot(g.x - flare.at.x, g.z - flare.at.z) > Math.hypot(guards[a].x - flare.at.x, guards[a].z - flare.at.z))
          ? n
          : a,
      -1,
    );
    if (i < 0) return;
    d.copy(flare.to).sub(flare.at).normalize();
    // From a little way out, so that it takes in all of his face.
    light.glass[i] = 0;
    light.at[i].copy(flare.at).addScaledVector(d, -0.45);
    light.at[i].y -= 0.05;
    light.dir[i].copy(flare.to).sub(light.at[i]).normalize();
    light.tint[i].setRGB(1, 0.5, 0.16).multiplyScalar(flare.k * (0.45 + 0.08 * Math.sin(this.time * 31) + 0.06 * Math.sin(this.time * 47)));
  }

  dispose(): void {
    this.cigarette.dispose();
    for (const o of this.list) o?.lent?.back();
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
