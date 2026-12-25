/** The bodies of the four: the sergeant and his three where the island has them, plain men in dark coats until it does. */
import * as THREE from 'three';
import type { Borrowed, Life } from '../core/types';
import { damp, dampAngle, smoothstep } from '../core/math';
import { dancer, type Playing, type Runner } from '../gaa/crowd';
import { Hold } from '../life/player/figure';
import type { Folk, FolkLook } from '../life/player/folk';
import { LENS } from '../life/people/things';
import type { Guard, Quarry } from './hunt';
import type { Torchlight } from './torch';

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
  folk: Folk | null;
  lent: Borrowed | null;
  run: Runner;
  yaw: number;
  /** 0..1 how far the arm with the torch is up, and the other one is out. */
  up: number;
  out: number;
}

const p = new THREE.Vector3();
const d = new THREE.Vector3();

export class Squad {
  readonly object = new THREE.Group();
  private list: One[] = [];
  private trash: { dispose(): void }[] = [];
  private time = 0;
  private right = new Hold();
  private left = new Hold();

  constructor(life: Life) {
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    for (let i = 0; i < 4; i++) {
      const lent = life.people?.borrow?.(NAMES[i]) ?? null;
      const folk = lent ? null : (life.folk?.(LOOKS[i], keep) ?? null);
      const rig = lent?.rig ?? folk?.rig;
      if (!rig) continue;
      if (folk) this.object.add(folk.root);
      this.list[i] = {
        playing: dancer(rig, lent?.tall ?? LOOKS[i].scale, i + 40),
        folk,
        lent,
        yaw: 0,
        up: 1,
        out: 0,
        run: { x: 0, z: 0, yaw: 0, speed: 0, ash: false, move: 'run', t: 0, carrying: false, solo: -1, eyes: new THREE.Vector3() },
      };
    }
  }

  update(dt: number, guards: Guard[], q: Quarry, light: Torchlight, holding: Guard | null): void {
    this.time += dt;
    const { right: R, left: L } = this;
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
      // His shoulders come round to the light; his boots go where he is walking.
      const off = Math.atan2(Math.sin(torch - g.yaw), Math.cos(torch - g.yaw));
      one.yaw = dampAngle(one.yaw, g.yaw + off * (g.speed > 0.4 ? 0.3 : 0.8), 9, dt);
      Object.assign(run, { x: g.x, z: g.z, yaw: one.yaw, speed: g.speed });
      const grab = holding === g;
      if (grab || g.mind === 'run') run.eyes.set(q.x, q.y - g.y + 1.45, q.z);
      else run.eyes.set(g.x + light.dir[i].x * 9, 1.5 + Math.sin(tilt) * 6, g.z + light.dir[i].z * 9);
      playing.play(dt, this.time, run);
      // The torch at his hip as he strolls, up beside his ear when he has something in it.
      one.up = damp(one.up, g.mind === 'beat' ? 0.25 : 1, 5, dt);
      const turn = torch - one.yaw;
      const s = Math.sin(turn);
      const c = Math.cos(turn);
      const jog = Math.sin(this.time * 9 + i) * 0.02 * Math.min(1, g.speed / 4);
      const y = 1.0 + 0.27 * one.up + jog;
      R.at.set(-0.2 + s * 0.24, y, 0.14 + Math.max(0, c) * 0.2);
      R.fingers.set(s * level, Math.sin(tilt), Math.max(0.15, c) * level);
      R.palm.set(1, 0, 0);
      R.pole.set(0.5, -1, -0.5);
      R.spread(0.05);
      playing.hand(-1, R);
      // Pointing as he shouts, or a hand on her shoulder.
      const point = grab ? 1 : g.shouted < 1.5 ? smoothstep(0, 0.2, g.shouted) * (1 - smoothstep(1.1, 1.5, g.shouted)) : 0;
      one.out = damp(one.out, point, 14, dt);
      if (one.out > 0.05) {
        const to = Math.atan2(q.x - g.x, q.z - g.z) - one.yaw;
        const far = grab ? Math.min(0.62, Math.hypot(q.x - g.x, q.z - g.z) - 0.05) : 0.66;
        const k = one.out;
        L.at.set(0.24 + (Math.sin(to) * far - 0.1) * k, 0.95 + (grab ? 0.42 : 0.5) * k, 0.1 + Math.cos(to) * far * k);
        L.fingers.set(Math.sin(to), grab ? -0.25 : 0.05, Math.cos(to));
        L.palm.set(0, -1, 0.1);
        L.pole.set(0.7, -0.7, -0.2);
        L.spread(grab ? 0.7 : 0.05, 1);
        playing.hand(1, L);
      }
      const { position, rotation } = playing.root;
      position.y += g.y;
      if (folk) {
        folk.root.position.copy(position);
        folk.root.rotation.copy(rotation);
        folk.gaze.update(dt, this.time + i * 7.3, 0, 0, 0.1);
        folk.mouth.morphTargetInfluences![1] = g.shouted < 1 ? 0.8 : 0;
        folk.hair.time.value = this.time;
        folk.root.updateMatrixWorld(true);
      } else if (lent) lent.stand(position, rotation.y, dt);
      const hand = (folk?.rig ?? lent!.rig).get('handR');
      hand.updateWorldMatrix(true, false);
      light.at[i].copy(p.copy(LENS)).applyMatrix4(hand.matrixWorld);
      // Never inside his own coat.
      light.at[i].addScaledVector(d.copy(light.dir[i]), 0.06);
    });
  }

  dispose(): void {
    for (const o of this.list) o?.lent?.back();
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
