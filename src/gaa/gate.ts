/**
 * The gate: everybody who came to see her once word got round. The more she has scored, the more
 * of them there are.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp } from '../core/math';
import type { Ctx, World } from '../core/types';
import type { Result } from './score';
import { Throng, pick, type Seat } from './throng';

const KEY = 'skerrylight:gate';
/** Scores it takes for the whole island, and half of the mainland, to have heard. */
const HEARD = 45;
/** Too far off for anybody to look at. */
const NOWHERE = new THREE.Vector3(1e6, 0, 0);
const ROW = 0.62;
const RISE = 0.34;
const DEEP = 0.8;

export class Gate {
  readonly object = new THREE.Group();
  private throng: Throng | null = null;
  private earth: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null = null;
  private spots: number;

  constructor(
    private ctx: Ctx,
    private shape: { length: number; width: number },
    private world: World,
    private toWorld: (l: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3,
    /** Metres from the lines to the wall. */
    private wall: number,
  ) {
    this.object.name = 'gate';
    this.spots = { low: 90, medium: 260, high: 460 }[ctx.quality];
  }

  /** How many scores have been talked about so far. */
  private get heard(): number {
    try {
      return Number(localStorage.getItem(KEY)) || 0;
    } catch {
      return 0;
    }
  }
  /** She scored: somebody goes home and tells somebody. */
  tell(): void {
    try {
      localStorage.setItem(KEY, String(this.heard + 1));
    } catch { /* storage is off: they keep it to themselves */ }
  }
  /** How many are at it today, with the ones on the wall. */
  get watching(): number {
    return 10 + (this.throng?.count ?? 0);
  }

  /** They come in by the gap in the wall, as many as have heard. */
  open(): void {
    this.throng ??= this.build();
    this.throng.fill(clamp(0.22 + (0.78 * this.heard) / HEARD));
  }

  private build(): Throng {
    const { ctx, shape, wall } = this;
    const [endX, side] = [Math.min(20, shape.width / 2 + 2), 46];
    // Four steps of sleepers and packed earth, behind the goal and down both sides.
    const banks = [
      { x: 0, z: shape.length / 2 + wall + 1.05, along: endX * 2, turn: 0, dull: 0 },
      { x: shape.width / 2 + wall + 1.05, z: shape.length / 2 - side / 2 - 1, along: side, turn: Math.PI / 2, dull: 0.25 },
      { x: -shape.width / 2 - wall - 1.05, z: shape.length / 2 - side / 2 - 1, along: side, turn: -Math.PI / 2, dull: 0.25 },
    ];
    const step: THREE.BufferGeometry[] = [];
    const seats: (Seat & { worth: number })[] = [];
    const [v, w] = [new THREE.Vector3(), new THREE.Vector3()];
    banks.forEach((b, k) => {
      const [s, c] = [Math.sin(b.turn), Math.cos(b.turn)];
      for (let row = 0; row < 4; row++) {
        const high = 0.12 + row * RISE;
        step.push(new THREE.BoxGeometry(b.along + 0.6, 3, DEEP).translate(0, high - 1.5, row * DEEP).rotateY(b.turn).translate(b.x, 0, b.z));
        const n = Math.floor(b.along / ROW);
        for (let i = 0; i < n; i++) {
          const id = i + row * 131 + k * 997;
          const l = (i + 0.5 + (pick(id, 1) - 0.5) * 0.7) * ROW - b.along / 2;
          const d = row * DEEP + (pick(id, 2) - 0.5) * 0.3;
          v.set(b.x + l * c + d * s, 0, b.z - l * s + d * c);
          const ground = this.world.heightAt(this.toWorld(v, w).x, w.z) - this.toWorld(v.set(v.x, 0, v.z), w).y;
          v.y = Math.max(high, ground);
          // The front of the bank and the middle of it fill up first, but not in order.
          seats.push({ at: v.clone(), yaw: b.turn + Math.PI + (pick(id, 3) - 0.5) * 0.5, worth: pick(id, 4) + row * 0.1 + b.dull + (0.35 * Math.abs(l)) / b.along });
        }
      }
    });
    seats.sort((a, b) => a.worth - b.worth);
    const earth = (this.earth = new THREE.Mesh(mergeGeometries(step)!, new THREE.MeshStandardMaterial({ color: 0x4d4a35, roughness: 1 })));
    for (const g of step) g.dispose();
    earth.receiveShadow = ctx.quality !== 'low';

    const throng = new Throng(ctx, seats.slice(0, this.spots));
    this.object.add(earth, throng.object);
    return throng;
  }

  /** 0 to 1: how near the end of a close game it is. They get to their feet, and the noise of them comes and goes, more and more often. */
  rouse = 0;
  private swell = 0;
  private last: Result | null = null;
  update(dt: number, outcome: Result | null, by?: THREE.Vector3, ball?: THREE.Vector3): void {
    if (outcome !== this.last) {
      this.last = outcome;
      const count = this.throng?.count ?? 0;
      if (outcome && count) {
        const mood = outcome === 'wide' || outcome === 'post' || outcome === 'short' ? 'woe' : 'joy';
        const loud = outcome === 'goal' ? 1 : outcome === 'two' ? 0.8 : 0.55;
        const position = this.toWorld(new THREE.Vector3(0, 1.5, this.shape.length / 2 + this.wall), new THREE.Vector3());
        this.ctx.events.emit('crowd:roar', { position, size: (count / 460) * loud, mood });
      }
    }
    const count = this.throng?.count ?? 0;
    if (!this.rouse) this.swell = 0;
    else if (count && !outcome && (this.swell -= dt) <= 0) {
      this.swell = 5.5 - 3 * this.rouse;
      const position = this.toWorld(new THREE.Vector3(0, 1.5, this.shape.length / 2 + this.wall), new THREE.Vector3());
      this.ctx.events.emit('crowd:roar', { position, size: (count / 460) * (0.2 + 0.35 * this.rouse), mood: 'joy' });
    }
    if (this.throng) this.throng.rouse = 0.4 * this.rouse;
    const joy = outcome === 'goal' ? 1 : outcome === 'two' ? 0.85 : outcome === 'point' ? 0.55 : outcome === 'saved' ? 0.2 : 0;
    this.throng?.update(dt, joy, outcome === 'wide' || outcome === 'post' || outcome === 'short' ? 1 : 0, by ?? NOWHERE, ball);
  }

  dispose(): void {
    this.throng?.dispose();
    this.earth?.geometry.dispose();
    this.earth?.material.dispose();
  }
}
