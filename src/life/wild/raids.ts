/**
 * Gulls after somebody else's dinner. One comes down out of the wheeling flock,
 * takes a fish on the wing, and two more go after it.
 */
import * as THREE from 'three';
import type { Ctx, GameState } from '../../core/types';
import type { Rng } from '../../core/rng';
import type { Flock } from './birds';

export interface Mark {
  /** Where the fish is, or null when there is none to be had. */
  at(): THREE.Vector3 | null;
  taken(thief: THREE.Vector3): void;
}

export class Raids {
  readonly marks: Mark[] = [];
  /** Seconds until the next try. */
  wait = 14;
  private rng: Rng;
  constructor(
    private ctx: Ctx,
    private flocks: Flock[],
  ) {
    this.rng = ctx.rng('raids');
  }
  update(dt: number, st: GameState) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 3;
    if (st.cinematic || st.storm > 0.6) return;
    const pl = st.player.position;
    for (const m of this.marks) {
      const at = m.at();
      if (!at) continue;
      const d = at.distanceTo(pl);
      if (d < 5 || d > 42) continue;
      for (const f of this.flocks) {
        const thief = f.raid(at, () => {
          m.taken(thief!);
          this.ctx.events.emit('wildlife:call', { kind: 'gull', position: thief! });
        });
        if (!thief) continue;
        this.wait = this.rng.range(45, 80);
        return;
      }
    }
  }
}
