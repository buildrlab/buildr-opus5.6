/** The wren boys: islanders in straw, each of whom still walks the way they always walk. */
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import type { PersonId } from '../../story/people';
import { Body } from '../people/body';
import { LOOKS } from '../people/looks';
import type { FolkShop } from '../player/folk';
import { StandingFiddle } from '../player/session';
import { clamp, damp, smooth, wrapAngle } from '../rig';
import { settle } from '../steady';
import { Bush, inStraw, strawMask } from './suit';

export type Doing = 'stand' | 'go' | 'dance' | 'play' | 'cheer' | 'door';
/** Who goes round from the start, and then who joins at each door. */
export const BOYS: readonly PersonId[] = ['packie', 'sorcha', 'colm', 'grainne', 'tadhg'];
export const HOUSES: readonly PersonId[] = ['nora', 'delia', 'ingrid'];

const RIBBON: Record<PersonId, number> = {
  packie: 0x9d2b25,
  sorcha: 0x2f6b3c,
  colm: 0x2c5a86,
  grainne: 0xc98a1c,
  tadhg: 0xb4472a,
  nora: 0x6a3f7a,
  delia: 0x2a7f7a,
  ingrid: 0x274a86,
};
const TALL: Record<PersonId, number> = {
  packie: 0.6,
  sorcha: 0.66,
  colm: 0.56,
  grainne: 0.62,
  tadhg: 0.52,
  nora: 0.55,
  delia: 0.6,
  ingrid: 0.64,
};
/** Metres a second at their own pace. */
export const PACE: Record<PersonId, number> = {
  packie: 0.95,
  sorcha: 1.75,
  colm: 2.05,
  grainne: 1.55,
  tadhg: 1.9,
  nora: 1.05,
  delia: 1.3,
  ingrid: 1.5,
};
type Floor = (x: number, z: number, y: number) => number;
const v = new THREE.Vector3();

export class Wren {
  readonly at = new THREE.Vector3();
  yaw = 0;
  doing: Doing = 'stand';
  /** Where to go, how fast, and which way to face once there. */
  readonly goal = new THREE.Vector3();
  pace = 1.4;
  face = 0;
  /** 0 on, 1 pushed right up off the face. */
  lift = 0;
  lifted = 0;
  masked: boolean;
  /** 1 walks as they do, 0 like anybody. */
  own = 1;
  /** Which way they are pacing, for whoever set them at it. */
  way = 0;
  there = true;
  readonly look = new THREE.Vector3();
  looking = false;
  clock = 0;

  constructor(
    readonly id: PersonId,
    readonly body: Body,
    readonly mask: THREE.Mesh,
    readonly n: number,
  ) {
    this.masked = !HOUSES.includes(id);
  }

  place(x: number, z: number, yaw: number): void {
    this.at.set(x, 0, z);
    this.goal.copy(this.at);
    this.yaw = this.face = yaw;
    this.body.want.stand();
    this.body.place(this.at, yaw);
    this.at.y = this.body.at.y;
    this.there = true;
  }
  walkTo(x: number, z: number, face: number, pace = this.pace): void {
    this.goal.set(x, 0, z);
    this.face = face;
    this.pace = pace;
    this.there = false;
  }
}

export class Wrens {
  readonly object = new THREE.Group();
  readonly list: Wren[] = [];
  bush: Bush | null = null;
  /** The bush is in her hand: 0 down by her side .. 1 as high as she can reach. Below 0, nobody has it. */
  high = -1;
  /** Stuck in the ground here instead of in her hand. */
  planted: THREE.Vector3 | null = null;
  /** Everybody stops exactly where they are, on one leg if need be. */
  still = false;
  /** Where the tune is in its beat, 0..1, for dancing to; and how many beats have gone. */
  beat = 0;
  bar = 0;
  /** Stops them walking through walls. */
  solid: ((p: THREE.Vector3) => void) | null = null;
  private wanted = false;
  private trash: { dispose(): void }[] = [];
  private straw: THREE.MeshStandardMaterial | null = null;
  private time = 0;
  private drum: THREE.Mesh | null = null;
  private fiddle: StandingFiddle | null = null;
  /** Nobody is carrying anything that would give them away. */
  bare = false;
  private wasAt = new THREE.Vector3();
  private sway = 0;

  constructor(
    private ctx: Ctx,
    private shop: FolkShop,
    private floor: Floor,
  ) {
    this.object.name = 'wren';
    this.object.visible = false;
  }

  get ready(): boolean {
    return this.wanted && this.list.length === BOYS.length + HOUSES.length;
  }
  get(id: PersonId): Wren {
    return this.list.find((w) => w.id === id)!;
  }

  /** They are made one at a time over the next few frames. */
  call(): void {
    this.wanted = true;
    this.still = false;
    this.object.visible = true;
  }
  away(): void {
    this.wanted = false;
    this.object.visible = false;
    this.high = -1;
    this.still = this.bare = false;
    for (const w of this.list) {
      w.masked = !HOUSES.includes(w.id);
      w.lift = w.lifted = 0;
      w.doing = 'stand';
      w.looking = false;
    }
  }

  private make(id: PersonId): void {
    const keep = <T extends { dispose(): void }>(t: T) => (this.trash.push(t), t);
    const solid = this.ctx.quality !== 'low';
    this.straw ??= keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })));
    if (!this.bush) {
      this.bush = new Bush(solid);
      this.object.add(this.bush.object);
    }
    const n = this.list.length;
    const house = HOUSES.includes(id);
    const look = house ? LOOKS[id] : inStraw(LOOKS[id], RIBBON[id]);
    const folk = this.shop.make(look, keep);
    if (id === 'tadhg') folk.rig.get('head').scale.setScalar(1.17);
    const mask = new THREE.Mesh(keep(strawMask(RIBBON[id], TALL[id], n)), this.straw);
    mask.castShadow = solid;
    folk.rig.get('head').add(mask);
    const body = new Body(folk, look.scale, this.floor, n * 0.31 + 0.17);
    this.object.add(folk.root);
    const w = new Wren(id, body, mask, n);
    w.pace = PACE[id];
    this.list.push(w);
    if (id === 'packie') this.drum = this.bodhran(keep, folk.root);
    if (id === 'sorcha')
      this.fiddle = new StandingFiddle(folk, keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }))), keep);
  }

  private bodhran(keep: <T extends { dispose(): void }>(t: T) => T, on: THREE.Object3D): THREE.Mesh {
    const rim = new THREE.Mesh(
      keep(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 36, 1, true).rotateX(Math.PI / 2)),
      keep(settle(new THREE.MeshStandardMaterial({ color: 0x6b4022, roughness: 0.6, side: THREE.DoubleSide }))),
    );
    const skin = new THREE.Mesh(
      keep(new THREE.CircleGeometry(0.199, 36)),
      keep(settle(new THREE.MeshStandardMaterial({ color: 0xe6d3a8, roughness: 0.75, side: THREE.DoubleSide }))),
    );
    skin.position.z = 0.044;
    rim.add(skin);
    rim.castShadow = skin.receiveShadow = true;
    on.add(rim);
    return rim;
  }

  private go(w: Wren, dt: number): void {
    const { body } = w;
    v.subVectors(w.goal, w.at).setY(0);
    const far = v.length();
    if (!w.there && far > 0.12) {
      const way = Math.atan2(v.x, v.z);
      const off = Math.abs(wrapAngle(way - w.yaw));
      w.yaw += clamp(wrapAngle(way - w.yaw), -5.5 * dt, 5.5 * dt);
      const top = w.pace * (off > 1.2 ? 0.25 : 1);
      body.speed = damp(body.speed, Math.min(top, far * 2.6 + 0.3), 6, dt);
      const step = Math.min(far, body.speed * dt);
      w.at.x += Math.sin(w.yaw) * step;
      w.at.z += Math.cos(w.yaw) * step;
      this.solid?.(w.at);
    } else {
      w.there = true;
      body.speed = damp(body.speed, 0, 12, dt);
      if (body.speed < 0.08) body.speed = 0;
      w.yaw += clamp(wrapAngle(w.face - w.yaw), -3.6 * dt, 3.6 * dt);
    }
    body.at.x = w.at.x;
    body.at.z = w.at.z;
    body.yaw = w.yaw;
  }

  /** How each of them carries themselves, mask or no mask. */
  private manner(w: Wren): void {
    const { want, step, speed } = w.body;
    const k = w.own * smooth(0.25, 0.8, speed);
    if (k <= 0) return;
    const a = step * Math.PI * 2;
    const s = Math.sin(a);
    const c = Math.cos(a);
    w.body.busyHands = 0;
    if (w.id === 'packie') {
      // Bent at the hip, down hard on the good leg, a hand to the small of his back.
      want.spine.x += 0.24 * k;
      want.chest.x += 0.1 * k;
      want.hips.y -= (0.035 + 0.05 * Math.max(0, c)) * k;
      want.chest.z += 0.15 * c * k;
      w.body.busyHands = 0.85 * k;
      want.L.at.set(0.13, 0.98, -0.19);
      want.L.fingers.set(-1, -0.2, 0);
      want.L.palm.set(0, 0, 1);
      want.R.at.set(-0.3, 0.8, 0.1 + 0.07 * s);
    } else if (w.id === 'sorcha') {
      // Rows all week: the shoulders go round with every stride.
      want.chest.y += 0.34 * s * k;
      want.chest.x -= 0.09 * k;
      want.hips.x += 0.03 * c * k;
      w.body.busyHands = 0.75 * k;
      want.L.at.set(0.38, 0.92, 0.06 - 0.3 * s);
      want.R.at.set(-0.38, 0.92, 0.06 + 0.3 * s);
      for (const h of [want.L, want.R]) h.fingers.set(0, -0.6, 0.8);
    } else if (w.id === 'colm') {
      // Late, and looking at his watch to see how late.
      const look = smooth(0.15, 0.5, Math.sin(w.clock * 2.1));
      want.spine.x += 0.17 * k;
      want.nod += 0.42 * look * k;
      w.body.busyHands = look * k;
      want.L.at.set(0.06, 1.2, 0.3);
      want.L.fingers.set(-1, 0.05, 0.1);
      want.L.palm.set(0, -0.7, -0.7);
      want.R.at.set(-0.3, 0.86, 0.02);
    } else if (w.id === 'grainne') {
      // Never walked anywhere she could skip.
      const up = Math.abs(c);
      want.hips.y += (0.1 * up - 0.02) * k;
      want.hips.x += 0.045 * s * k;
      want.tip += 0.16 * s * k;
      w.body.busyHands = 0.9 * k;
      for (const S of [1, -1] as const) {
        const h = want.hand(S);
        h.at.set((0.42 + 0.06 * up) * S, 1.0 + 0.16 * up, 0.05);
        h.fingers.set(S, 0.1, 0.1);
        h.palm.set(0, -1, 0);
      }
    } else if (w.id === 'tadhg') {
      want.spine.z += 0.12 * s * k;
      want.hips.y += 0.03 * Math.abs(c) * k;
    }
  }

  private act(w: Wren): void {
    const { want } = w.body;
    const t = this.beat;
    const odd = (this.bar + w.n) % 2 ? 1 : -1;
    const hop = Math.sin(Math.PI * Math.min(1, t * 1.6));
    if (w.doing === 'dance') {
      // Knees up in turn, linked by nothing but the tune.
      w.body.quick = 16;
      want.hips.y += 0.055 * hop - 0.045;
      want.hips.x = 0.05 * odd;
      want.pelvis.z = -0.07 * odd;
      want.spine.z = 0.09 * odd;
      want.chest.y = 0.22 * odd * (w.n % 3 === 0 ? -1 : 1);
      want.tip = -0.12 * odd;
      w.body.kick(odd > 0 ? 1 : -1, hop * (w.id === 'packie' ? 0.45 : 1));
      const up = w.n % 3;
      for (const S of [1, -1] as const) {
        const h = want.hand(S);
        const raised = up === 0 || (up === 1 && S === odd);
        h.at.set((raised ? 0.33 : 0.3) * S, raised ? 1.62 + 0.07 * hop : 1.02, raised ? 0.08 : 0.06);
        h.fingers.set(0.15 * S, raised ? 1 : -0.4, raised ? 0.1 : 0.5);
        h.palm.set(-S, 0, 0.3);
        if (!raised) h.at.x = 0.22 * S;
      }
    } else if (w.doing === 'play' || (w.id === 'packie' && w.doing === 'stand' && w.masked && !this.bare && w.lifted < 0.1)) {
      w.body.quick = 12;
      want.hips.y -= 0.02 + 0.015 * hop;
      want.nod = 0.12 * hop;
      const beat = Math.sin(t * Math.PI * 4);
      if (w.id === 'packie') {
        want.L.at.set(0.2, 1.17, 0.24);
        want.L.fingers.set(-0.4, 0.8, 0.3);
        want.L.palm.set(-0.5, 0, 1);
        want.R.at.set(-0.03, 1.14 + 0.07 * beat, 0.39);
        want.R.fingers.set(0.9, 0.1 + 0.4 * beat, 0.1);
        want.R.palm.set(0, 0, -1);
      } else if (w.id === 'sorcha' && this.fiddle) {
        want.spine.z = 0.05 * Math.sin((this.bar + t) * Math.PI * 0.5);
        this.fiddle.play(this.bar + t, 3, 0.365, 0.09, want.L, want.R);
        w.body.quick = 30;
      }
    } else if (w.doing === 'cheer') {
      w.body.quick = 9;
      const q = Math.sin(w.clock * 7 + w.n * 1.7);
      want.hips.y += 0.03 * Math.max(0, q);
      for (const S of [1, -1] as const) {
        if (w.lifted > 0.1 && S < 0) continue;
        const h = want.hand(S);
        h.at.set((0.3 + 0.05 * q * S) * S, 1.72 + 0.05 * q, 0.1);
        h.fingers.set(0.2 * S, 1, 0.1);
        h.palm.set(-S * 0.3, 0, 1);
      }
    } else w.body.quick = 6;
    if (w.lifted > 0.02 && w.masked) {
      // One hand to the brim.
      const h = want.R;
      h.at.set(-0.17, 1.5 + 0.17 * w.lifted, 0.12);
      h.fingers.set(0.2, 1, 0.2);
      h.palm.set(1, 0, 0);
      h.pole.set(0.8, -0.4, -0.3);
    }
  }

  /** What her arm should do about it. */
  get held(): number {
    return this.wanted && !this.planted ? this.high : -1;
  }

  update(dt: number): void {
    if (!this.wanted) return;
    if (!this.ready) return this.make([...BOYS, ...HOUSES][this.list.length]);
    this.time += dt;
    const on = this.still ? 0 : dt;
    for (const w of this.list) {
      w.clock += on;
      w.lifted = damp(w.lifted, w.lift, 5, dt);
      w.mask.visible = w.masked;
      w.mask.position.set(0, 0.075 + 0.3 * w.lifted, 0.034 - 0.06 * w.lifted);
      w.mask.rotation.x = -0.5 * w.lifted;
      // Frozen, but nobody of nine can do it altogether.
      if (this.still) {
        if (w.id === 'tadhg') w.body.folk.root.rotation.z = 0.025 * Math.sin(this.time * 23);
        continue;
      }
      w.body.folk.root.rotation.z = 0;
      this.go(w, dt);
      const { want } = w.body;
      want.stand();
      w.body.busyHands = 0;
      w.body.kick(1, 0);
      if (w.body.speed > 0.2) this.manner(w);
      else this.act(w);
      w.body.look = w.looking ? w.look : null;
      w.body.glad = 1;
      w.body.update(dt, this.time);
      w.at.y = w.body.at.y;
      if (w.id === 'sorcha' && this.fiddle) {
        this.fiddle.fiddle.visible = this.fiddle.bow.visible = !this.bare;
        if (w.doing !== 'play' || w.body.speed > 0.2) this.fiddle.away();
      }
      if (w.id === 'packie' && this.drum) {
        const playing = w.lifted < 0.1 && w.body.speed < 0.2 && w.doing !== 'dance' && w.doing !== 'cheer';
        this.drum.visible = w.masked && !this.bare;
        // On his back when his hands are wanted for something else.
        if (playing) {
          this.drum.position.set(0.11, 1.17, 0.3);
          this.drum.rotation.set(0, -0.25, 0);
        } else {
          this.drum.position.set(0, 1.2, -0.24);
          this.drum.rotation.set(0.1, Math.PI, 0);
        }
      }
    }
  }

  /** Upright in her hand whatever the arm is doing, and a little behind it. */
  carry(dt: number, hand: THREE.Object3D, yaw: number): void {
    const { bush } = this;
    if (!bush || !this.wanted) return;
    bush.object.visible = this.high >= 0 || !!this.planted;
    if (!bush.object.visible) return;
    if (this.planted) {
      bush.object.position.copy(this.planted).y += 0.5;
      bush.object.rotation.set(0.05, 0, 0.07);
      return bush.update(this.time, 0);
    }
    hand.getWorldPosition(v);
    this.sway = damp(this.sway, v.distanceTo(this.wasAt) / Math.max(dt, 1e-3), 5, dt);
    this.wasAt.copy(v);
    bush.object.position.copy(v);
    bush.object.rotation.set(0.05 * Math.sin(this.time * 2.2), yaw, 0.06 * Math.sin(this.time * 1.7), 'YXZ');
    bush.update(this.time, Math.min(3, this.sway));
  }

  dispose(): void {
    this.bush?.dispose();
    for (const t of this.trash) t.dispose();
  }
}
