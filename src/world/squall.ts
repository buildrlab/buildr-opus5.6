import * as THREE from 'three';
import type { GameState } from '../core/types';
import { clamp, smooth } from './noise';

/** From its front to its back, and where it is first and last seen, in metres from her */
const DEEP = 150, FROM = 900, GONE = -620;

/**
 * Lines of black rain that come in off the sea under a gale, one after another and each worse than
 * the last. You see one a good while before it has you. Only while the look of the day asks for them.
 */
export class Squalls {
  /** Which way it goes, and how far its front still has to come (negative once it has passed her) */
  readonly dir = new THREE.Vector2(1, 0);
  off = FROM;
  /** How thick this one is, 0 when there is none */
  power = 0;
  /** 0 to 1: how much of it is on her now, and how near it is to being so */
  hit = 0; near = 0;
  /** The middle of it, sideways, and half its width in metres */
  mid = 0; wide = 300;
  private wait = 6; private count = 0; private running = false; private held = false;

  /** For stills: one with its front this far off */
  pose(off: number | null, wx = 1, wz = 0, x = 0, z = 0) { this.held = off !== null; if (off === null) { this.running = false; return; } this.running = true; this.off = off; this.count = 3; this.dir.set(wx, wz).normalize(); this.mid = z * this.dir.x - x * this.dir.y + 70; this.wide = 330; }

  update(dt: number, on: number, state: GameState) {
    if (on < 0.05 && !this.running) { this.power = this.hit = this.near = 0; this.wait = 6; this.count = 0; return; }
    if (!this.running && (this.wait -= dt) <= 0) {
      this.running = true; this.off = FROM; this.count++;
      const w = Math.hypot(state.wind.x, state.wind.z); if (w > 0.01) this.dir.set(state.wind.x / w, state.wind.z / w);
      // each lies a little to one side of her, and each is broader than the last
      const p = state.player.position; this.mid = p.z * this.dir.x - p.x * this.dir.y + (this.count % 2 ? 70 : -90); this.wide = 240 + 60 * Math.min(4, this.count);
    }
    if (this.running && !this.held) {
      this.off -= dt * 27;
      if (this.off < GONE) { this.running = false; this.wait = Math.max(5, 22 - 5 * this.count); }
    }
    const grown = Math.min(1, 0.45 + 0.2 * this.count) * on;
    this.power = this.running ? grown * smooth(FROM, FROM - 220, this.off) * smooth(GONE, GONE + 200, this.off) : 0;
    this.hit = this.power * smooth(14, -14, this.off) * smooth(-DEEP - 30, -DEEP + 30, this.off);
    this.near = this.power * clamp(1 - Math.max(this.off, 0) / 600, 0, 1);
  }
  /** How far its front has got along the way it goes, measured from the middle of the map */
  front(x: number, z: number) { return this.dir.x * x + this.dir.y * z - this.off; }
}
