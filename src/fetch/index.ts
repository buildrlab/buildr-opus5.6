/** A stick for Bosun: he finds one in a quiet moment, she throws it, he brings it back, and nobody gets tired of it. */
import * as THREE from 'three';
import type { Input } from '../core/input';
import { clamp } from '../core/math';
import type { Ctx, GameState, Life } from '../core/types';

export interface FetchDeps {
  life: Life;
  state: GameState;
  input: Input;
  toast(text: string): void;
  offer(o: { position: THREE.Vector3; radius: number; rank: number; label(): string | null; act(): void; near?(): void }): void;
  /** True while nothing else has her or the dog. */
  free(): boolean;
  /** Which way the view faces. */
  yaw(): number;
}

const KEY = 'skerrylight:throw';
/** Seconds to a full throw, and what a tap is worth. */
const DRAW = 0.9;
const TAP = 0.6;

export class Fetch {
  private still = 0;
  private wait = 40;
  /** Seconds the button has been down, or -1. */
  private drawing = -1;
  private tapped = false;
  private kept = 0;
  private from = new THREE.Vector3();
  private counting = false;
  private best = load();

  constructor(ctx: Ctx, private deps: FetchDeps) {
    const { life, state, offer } = deps;
    const toy = life.toy;
    if (!toy) return;
    offer({
      position: toy.position, radius: 1.8, rank: 4,
      label: () => (deps.free() && toy.near(state.player.position) ? 'Pick up the stick' : null),
      act: () => {
        toy.take(toy.kind);
        this.kept = 0;
      },
    });
    // Anything else within reach comes first, so the stick never keeps her out of a door.
    offer({
      position: state.player.position, radius: 1, rank: 8,
      label: () => (deps.free() && toy.state === 'hand' && toy.tossed < 0 ? (deps.input.device === 'touch' ? 'Throw it' : 'Hold to throw') : null),
      act: () => {
        this.drawing = 0;
        this.tapped = false;
      },
    });
    ctx.events.on('dog:pickup', () => {
      if (!this.counting) return;
      this.counting = false;
      const far = Math.round(Math.hypot(toy.position.x - this.from.x, toy.position.z - this.from.z));
      if (far <= this.best || far < 8) return;
      this.best = far;
      save(far);
      deps.toast(`Longest throw: ${far} m`);
    });
  }

  update(dt: number): void {
    const { life, state, input, free, yaw } = this.deps;
    const toy = life.toy;
    if (!toy) return;
    const p = state.player;
    if (toy.state !== 'none' && (!free() || p.riding || p.mode !== 'walk')) {
      // A hop or a stumble is nothing; a boat, a pony or a match is.
      if ((this.kept += dt) > 1.5) {
        toy.clear();
        this.drawing = -1;
        this.counting = false;
      }
      return;
    }
    if (toy.state === 'hand') {
      this.kept = 0;
      if (this.drawing >= 0) {
        this.drawing += dt;
        // A tap has no length to it, on a touch screen least of all.
        if (!input.useHeld && this.drawing < 0.16) this.tapped = true;
        const power = this.tapped ? TAP : clamp(this.drawing / DRAW);
        toy.charge = this.tapped ? clamp(this.drawing / 0.3) * TAP : power;
        if (this.tapped ? this.drawing > 0.3 : !input.useHeld) {
          p.yaw = yaw();
          this.from.copy(p.position);
          this.counting = true;
          toy.throw(yaw(), power);
          toy.charge = 0;
          this.drawing = -1;
        }
      }
      return;
    }
    this.kept = 0;
    if (toy.state !== 'none') {
      // Left lying, and walked away from.
      if (toy.near(toy.position) && toy.position.distanceTo(p.position) > 22) toy.clear();
      this.wait = 100;
      return;
    }
    this.wait -= dt;
    this.still = free() && !p.riding && Math.hypot(p.velocity.x, p.velocity.z) < 0.3 ? this.still + dt : 0;
    const quiet = state.lit > 0 && state.storm < 0.45 && state.dog.position.distanceTo(p.position) < 9;
    if (this.still > 6 && this.wait < 0 && quiet) this.wait = toy.offer(state) ? 100 : 12;
  }
}

function load(): number {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}
function save(far: number): void {
  try {
    localStorage.setItem(KEY, String(far));
  } catch { /* storage is off: every throw is the longest */ }
}
