/** The old woman at the foot of the glen, who stands at her half-door and sees who goes by. She isn't one of the eight. */
import * as THREE from 'three';
import type { Ctx, GameState, World } from '../../core/types';
import { clamp, damp, smooth, wrapAngle } from '../rig';
import type { FolkShop } from '../player/folk';
import { Body } from './body';
import { WATCHER } from './looks';

/** From the point the world gives before a door back to the middle of the step, and how high the step is. */
const BACK = 1.03;
const STEP = 0.1;
/** Drawn from this near. */
const SEEN = 125;
/** How long her hand is up. */
const LIFT = 2.6;

export class Doorstep {
  readonly object = new THREE.Group();
  readonly position = new THREE.Vector3();
  private body: Body | null = null;
  private yaw: number;
  private trash: { dispose(): void }[] = [];
  private eyes = new THREE.Vector3();
  /** Seconds since her hand went up, or -1. */
  private lift = -1;
  /** She waves once to each who comes, and again when they have been away. */
  private waved = false;
  private time = 0;

  constructor(
    private ctx: Ctx,
    private world: World,
    private shop: FolkShop,
    door: { position: THREE.Vector3; yaw: number },
  ) {
    this.object.name = 'doorstep';
    this.yaw = door.yaw;
    const { position: p } = this;
    p.set(door.position.x - Math.sin(door.yaw) * BACK, 0, door.position.z - Math.cos(door.yaw) * BACK);
    p.y = world.heightAt(p.x, p.z) + STEP;
  }

  update(dt: number, st: GameState): void {
    const { position: at, eyes } = this;
    const near = this.world.where === 'mainland' && this.ctx.camera.position.distanceTo(at) < SEEN;
    this.object.visible = near;
    if (!near) return;
    const b = (this.body ??= this.make());
    this.time += dt;
    const { position: her, velocity, bike } = st.player;
    const dx = her.x - at.x;
    const dz = her.z - at.z;
    const far = Math.hypot(dx, dz);
    // Early enough for somebody on a bicycle to see it before they are past.
    const pace = Math.hypot(velocity.x, velocity.z);
    if (far > 45) this.waved = false;
    else if (!this.waved && far < 9 + Math.max(0, pace - 2) * 1.6) {
      this.waved = true;
      this.lift = 0;
    }
    const W = b.want;
    W.stand();
    // One hand in the other over the apron.
    W.L.at.set(0.03, 0.95, 0.215);
    W.L.fingers.set(-0.75, -0.5, 0.2);
    W.L.palm.set(0, 0, -1);
    W.R.at.set(-0.03, 0.935, 0.24);
    W.R.fingers.set(0.75, -0.5, 0.2);
    W.R.palm.set(0, 0, -1);
    for (const S of [1, -1] as const) W.hand(S).pole.set(0.8, -0.5, -0.5);
    W.chest.x += 0.07;
    b.busyHands = 1;
    b.quick = 4;
    b.brow = 0;
    b.glad = 0.35;
    if (far < 42) {
      // Follows them all the way up the road, turning in the door as they go.
      eyes.set(her.x, her.y + (bike ? 1.7 : 1.5), her.z);
      const side = clamp(wrapAngle(Math.atan2(dx, dz) - this.yaw), -0.75, 0.75);
      b.yaw = damp(b.yaw, this.yaw + side * 0.6, 1.6, dt);
      b.glad = 0.7;
    } else {
      // Nobody: up the road for a while, then down it.
      const way = this.yaw + 0.95 * Math.sin(this.time * 0.21) + 0.2 * Math.sin(this.time * 0.83);
      eyes.set(at.x + Math.sin(way) * 20, at.y + 1.2, at.z + Math.cos(way) * 20);
      b.yaw = damp(b.yaw, this.yaw, 1, dt);
    }
    b.look = eyes;
    if (this.lift >= 0) this.raise(b, dt);
    b.update(dt, this.time);
  }

  /** The hand goes up beside her face, stays a moment with a small turn of the wrist, and goes back. No more than that. */
  private raise(b: Body, dt: number): void {
    this.lift += dt;
    const t = this.lift;
    if (t > LIFT) {
      this.lift = -1;
      return;
    }
    if (t > LIFT - 0.7) return;
    const { R } = b.want;
    const turn = 0.16 * Math.sin(t * 5.2) * smooth(0.35, 0.7, t);
    R.at.set(-0.27 - 0.1 * turn, 1.36, 0.2);
    R.fingers.set(-0.1 - 0.5 * turn, 1, 0.2);
    R.palm.set(0.2 + turn, -0.1, 1);
    R.pole.set(0.6, -1, -0.1);
    R.spread(0.85);
    b.want.nod = 0.13 * smooth(0.5, 0.8, t) * smooth(1.4, 1.1, t);
    b.brow = 0.4 * smooth(0, 0.2, t) * smooth(0.8, 0.5, t);
    b.glad = 1;
    b.quick = 8;
  }

  private make(): Body {
    const folk = this.shop.make(WATCHER, (t) => (this.trash.push(t), t));
    const body = new Body(folk, WATCHER.scale, () => this.position.y, 0.43);
    this.object.add(folk.root);
    body.want.stand();
    body.place(this.position, this.yaw);
    return body;
  }
  dispose(): void {
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
