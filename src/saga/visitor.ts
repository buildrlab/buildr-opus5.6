/** Sunday: the county man, sitting in the boat that brought him, until he hears the band. */
import * as THREE from 'three';
import type { GameState, Life, StoryLine, World } from '../core/types';
import { visitor } from '../story/saga';

const NEAR = 24;
const SEAT = new THREE.Vector3();

export class Visitor {
  private aboard = false;
  private spoke = false;
  private at = new THREE.Vector3();

  constructor(private deps: { world: World; life: Life; state: GameState }) {}

  /** `sitting` while he will not get out. */
  set(sitting: boolean): void {
    const { world, life } = this.deps;
    const seat = sitting ? world.object?.getObjectByName('hold') : null;
    if (!seat && !this.aboard) return;
    if (!this.aboard) this.spoke = false;
    this.aboard = !!seat;
    // Said again each time, since whoever sets people round a place sends home everybody else.
    life.people?.aboard?.('county', seat ?? null, SEAT);
    seat?.getWorldPosition(this.at);
  }

  /** What he calls up to her as she goes by, once. `quiet` when nobody else is speaking. */
  calls(quiet: boolean): StoryLine[] | null {
    if (!this.aboard || this.spoke || !quiet || this.at.distanceTo(this.deps.state.player.position) > NEAR) return null;
    this.spoke = true;
    return visitor;
  }
}
