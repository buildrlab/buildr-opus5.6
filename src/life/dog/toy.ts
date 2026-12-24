/** A stick, or a sliotar, to throw for him. It flies, bounces, floats, and comes back wet. */
import * as THREE from 'three';
import type { Ctx, GameState, Life, World } from '../../core/types';
import type { Rng } from '../../core/rng';
import { clamp, damp } from '../rig';
import { settle } from '../steady';
import { bake } from '../player/folk';
import { rods } from '../player/model';
import type { DogMotion } from './motion';

export type ToyKind = 'stick' | 'sliotar';
export type ToyState = 'none' | 'hand' | 'air' | 'ground' | 'water' | 'mouth';

const G = 9.8;
const v = new THREE.Vector3();
const q = new THREE.Quaternion();
const MOUTH = new THREE.Vector3(0, -0.045, 0.17);

export class Toy {
  readonly object = new THREE.Group();
  /** Live. */
  readonly position = new THREE.Vector3();
  state: ToyState = 'none';
  kind: ToyKind = 'stick';
  /** 0..1 how far back her arm is; the caller sets it while the button is held. */
  charge = 0;
  /** Seconds since the arm came over, or -1. */
  tossed = -1;
  private speed = new THREE.Vector3();
  private spin = new THREE.Vector3();
  private aim = 0;
  private power = 0;
  private to = new THREE.Vector3();
  private shapes: Partial<Record<ToyKind, THREE.Mesh>> = {};
  private trash: { dispose(): void }[] = [];
  private rng: Rng;
  private offs: (() => void)[];
  private tide = 0;
  private rest = 0;
  private mine = false;
  private gone = 0;

  constructor(
    private ctx: Ctx,
    private world: World,
    private floor: (x: number, z: number, y: number) => number,
    private command: Life['command'],
    /** Whether he is still on this errand: a whistle or a lamp can call him off it. */
    private chasing: (ball: THREE.Vector3) => boolean,
  ) {
    this.object.name = 'toy';
    this.object.visible = false;
    this.rng = ctx.rng('toy');
    this.offs = [
      ctx.events.on('dog:pickup', () => {
        if (this.mine && (this.state === 'ground' || this.state === 'water' || this.state === 'air')) this.state = 'mouth';
      }),
      ctx.events.on('dog:drop', (e) => {
        if (this.state !== 'mouth') return;
        this.position.copy(e.position);
        this.state = 'air';
        this.speed.set(0, 0.6, 0);
        this.spin.set(0, 2, 0);
        this.mine = false;
      }),
    ];
  }

  private make(kind: ToyKind): THREE.Mesh {
    const keep = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);
    const scrap: { dispose(): void }[] = [];
    const temp = <T extends { dispose(): void }>(t: T): T => (scrap.push(t), t);
    const g = new THREE.Group();
    const m = (c: number) => temp(new THREE.MeshStandardMaterial({ color: c }));
    if (kind === 'stick') {
      const rod = rods(temp);
      const bark = m(0x6b4c33);
      const bare = m(0xc9a877);
      g.add(
        rod([-0.21, 0.006, 0], [-0.06, -0.008, 0.01], 0.0135, bark),
        rod([-0.06, -0.008, 0.01], [0.1, 0.008, -0.004], 0.0125, bark),
        rod([0.1, 0.008, -0.004], [0.23, -0.004, 0.012], 0.0105, bark),
        rod([0.06, 0.004, 0], [0.1, 0.045, 0.03], 0.0065, bark),
        rod([-0.222, 0.007, 0], [-0.214, 0.006, 0], 0.0115, bare),
        rod([0.234, -0.004, 0.012], [0.24, -0.005, 0.012], 0.0085, bare),
      );
    } else {
      const white = m(0xf2efe6);
      g.add(new THREE.Mesh(temp(new THREE.SphereGeometry(0.034, 20, 14)), white));
      for (const r of [0, Math.PI / 2]) {
        const rib = new THREE.Mesh(temp(new THREE.TorusGeometry(0.0335, 0.0024, 6, 32)), m(0x2b2a28));
        rib.rotation.set(r, r, 0);
        g.add(rib);
      }
    }
    const o = new THREE.Mesh(keep(bake(g)), keep(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }))));
    o.castShadow = o.receiveShadow = this.ctx.quality !== 'low';
    for (const s of scrap) s.dispose();
    this.object.add(o);
    return o;
  }

  /** Into her free hand, from the ground or from nowhere. */
  take(kind: ToyKind = this.kind): void {
    this.kind = kind;
    this.shapes[kind] ??= this.make(kind);
    for (const k of ['stick', 'sliotar'] as const) if (this.shapes[k]) this.shapes[k].visible = k === kind;
    this.state = 'hand';
    this.charge = 0;
    this.tossed = -1;
    this.mine = false;
  }
  /** The arm comes over; it leaves the hand a moment later, and he is off. */
  throw(yaw: number, power: number): void {
    if (this.state !== 'hand' || this.tossed >= 0) return;
    this.aim = yaw;
    this.power = clamp(power);
    this.tossed = 0;
  }
  /** Puts it away. */
  clear(): void {
    if (this.mine) this.command({ do: 'follow' });
    this.state = 'none';
    this.mine = false;
    this.tossed = -1;
    this.charge = 0;
  }
  /** He finds a stick for himself, a little way off, and brings it to her. */
  offer(st: GameState): boolean {
    if (this.state !== 'none') return false;
    const p = st.dog.position;
    for (let i = 0; i < 8; i++) {
      const a = this.rng() * 6.283;
      const r = 4 + this.rng() * 4;
      const x = p.x + Math.sin(a) * r;
      const z = p.z + Math.cos(a) * r;
      const y = this.world.heightAt(x, z);
      if (y < st.tide + 0.4 || Math.abs(y - p.y) > 1.2 || this.floor(x, z, y + 0.5) > y + 0.1) continue;
      this.take('stick');
      this.state = 'ground';
      this.position.set(x, y + 0.02, z);
      this.send(st);
      return true;
    }
    return false;
  }
  /** Within reach, on the ground, and nobody is chasing it. */
  near(at: THREE.Vector3, reach = 1.7): boolean {
    return (
      this.state === 'ground' &&
      !this.mine &&
      Math.hypot(at.x - this.position.x, at.z - this.position.z) < reach &&
      Math.abs(at.y - this.position.y) < 1.5
    );
  }

  private send(st: GameState): void {
    this.mine = true;
    this.gone = 0;
    this.to.copy(st.player.position);
    this.command({ do: 'fetch', ball: this.position, to: this.to });
  }

  /** `hand` is where her free hand is, or null. */
  update(dt: number, st: GameState, dog: DogMotion, hand: THREE.Object3D): void {
    this.object.visible = this.state !== 'none';
    if (this.tossed >= 0 && (this.tossed += dt) > 0.75) this.tossed = -1;
    if (this.state === 'none') return;
    this.tide = st.tide;
    const p = this.position;
    const o = this.object;
    if (this.state === 'hand') {
      hand.updateWorldMatrix(true, false);
      p.set(0.002, -0.05, 0.035).applyMatrix4(hand.matrixWorld);
      hand.getWorldQuaternion(o.quaternion).multiply(q.setFromAxisAngle(v.set(0, 1, 0), Math.PI / 2));
      if (this.tossed >= 0.15) {
        this.state = 'air';
        const up = 0.62 + 0.1 * this.power;
        const go = 6.5 + 11 * this.power;
        const s = Math.sin(this.aim);
        const c = Math.cos(this.aim);
        this.speed.set(s * Math.cos(up) * go, Math.sin(up) * go, c * Math.cos(up) * go).addScaledVector(st.player.velocity, 0.5);
        this.spin.set(c * 14, 4 * (this.rng() - 0.5), -s * 14);
        this.rest = 0;
        this.send(st);
      }
    } else if (this.state === 'mouth') {
      const head = dog.boneById.head;
      p.copy(MOUTH).applyMatrix4(head.matrixWorld);
      o.quaternion.setFromRotationMatrix(head.matrixWorld);
    } else this.fly(dt, st);
    o.position.copy(p);
    if (!this.mine) return;
    this.gone += dt;
    if (this.gone > 45 || !this.chasing(p)) {
      // Called away, or it can't be reached: he lets it fall where he is.
      if (this.gone > 45) this.command({ do: 'follow' });
      if (this.state === 'mouth') {
        this.state = 'air';
        this.speed.set(0, 0, 0);
      }
      this.mine = false;
      return;
    }
    // To her feet, wherever she has got to.
    const yaw = Math.atan2(p.x - st.player.position.x, p.z - st.player.position.z);
    this.to.copy(st.player.position).add(v.set(Math.sin(yaw) * 0.5, 0, Math.cos(yaw) * 0.5));
    // Over a cliff, or too far out: even he can see that it is gone.
    const gone =
      this.state !== 'air' &&
      this.state !== 'mouth' &&
      (Math.abs(p.y - st.player.position.y) > 12 || p.distanceTo(st.player.position) > 42);
    if (gone) this.clear();
  }

  private fly(dt: number, st: GameState): void {
    const p = this.position;
    const S = this.speed;
    const r = this.kind === 'stick' ? 0.016 : 0.034;
    if (this.state === 'air') {
      S.y -= G * dt;
      p.addScaledVector(S, dt);
      const w = this.spin.length();
      if (w > 0.01) this.object.quaternion.premultiply(q.setFromAxisAngle(v.copy(this.spin).divideScalar(w), w * dt));
      const g = this.floor(p.x, p.z, p.y);
      if (g < this.tide && p.y < this.tide) {
        this.state = 'water';
        this.ctx.events.emit('player:splash', { position: v.set(p.x, this.tide, p.z) } as never);
        S.multiplyScalar(0.12);
        S.y = 0;
      } else if (p.y < g + r) {
        p.y = g + r;
        const hard = -S.y;
        const keep = this.kind === 'stick' ? 0.24 : 0.52;
        S.y = hard > 1.1 ? hard * keep : 0;
        const drag = this.kind === 'stick' ? 0.42 : 0.72;
        S.x *= drag;
        S.z *= drag;
        this.spin.multiplyScalar(0.45);
        if (S.y === 0 && Math.hypot(S.x, S.z) < 0.6) this.state = 'ground';
      }
      return;
    }
    if (this.state === 'water') {
      // It floats, and the sea brings it in a little.
      this.rest += dt;
      const h = this.world.heightAt;
      v.set(h(p.x + 2, p.z) - h(p.x - 2, p.z), 0, h(p.x, p.z + 2) - h(p.x, p.z - 2));
      if (v.lengthSq() > 1e-6) v.normalize().multiplyScalar(0.12);
      S.x = damp(S.x, v.x, 1.5, dt);
      S.z = damp(S.z, v.z, 1.5, dt);
      p.x += S.x * dt;
      p.z += S.z * dt;
      p.y = damp(p.y, this.tide + 0.01 + 0.03 * Math.sin(st.time * 1.9 + p.x), 6, dt);
      if (this.world.heightAt(p.x, p.z) > this.tide - 0.02) this.state = 'ground';
    } else p.y = this.floor(p.x, p.z, p.y + 0.2) + r;
    // Lying down, whichever way it fell.
    const yaw = Math.atan2(
      -2 * (this.object.quaternion.x * this.object.quaternion.z - this.object.quaternion.w * this.object.quaternion.y),
      1,
    );
    this.object.quaternion.slerp(q.setFromAxisAngle(v.set(0, 1, 0), yaw), 1 - Math.exp(-10 * dt));
  }

  dispose(): void {
    for (const o of this.offs) o();
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}
