/**
 * What catches her eye as she goes by: whoever is talking near the road, a bird that comes over low, a person at work.
 * Looked for now and then, and followed for as long as she looks.
 */
import * as THREE from 'three';
import type { Flock } from '../wild/birds';

interface Somebody {
  readonly position: THREE.Vector3;
  readonly here: boolean;
}

/** As far as a voice, a person and a bird are worth turning her head for. */
const VOICE = 16;
const PERSON = 11;
const BIRD = 13;
/** From the feet of somebody to their face. */
const FACE = 1.52;

export class Heed {
  /** Where it is, while `far` is less than infinity. */
  readonly at = new THREE.Vector3();
  far = Infinity;
  /** Somebody has just begun to speak, which is looked at sooner than anything else. True until it is taken. */
  called = false;
  private of: { p: THREE.Vector3; up: number; reach: number } | null = null;
  private wait = 0;
  private voice = 0;
  private turn = 0;

  constructor(
    private people: { readonly list: readonly Somebody[] },
    private flocks: readonly Flock[],
  ) {}

  /** Words spoken near her road. */
  heard(from: THREE.Vector3): void {
    this.of = { p: from, up: FACE, reach: VOICE };
    this.voice = 3.4;
    this.called = true;
  }

  update(dt: number, her: THREE.Vector3): void {
    this.voice -= dt;
    if ((this.wait -= dt) < 0) {
      this.wait = 0.5;
      if (this.voice < 0) this.seek(her);
    }
    const { of } = this;
    this.far = of ? of.p.distanceTo(her) : Infinity;
    if (!of || this.far > of.reach) this.far = Infinity;
    else this.at.copy(of.p).setY(of.p.y + of.up);
  }

  /** People and birds by turns, when there are both. */
  private seek(her: THREE.Vector3): void {
    let person: THREE.Vector3 | null = null;
    let bird: THREE.Vector3 | null = null;
    let d = PERSON;
    for (const p of this.people.list) {
      const far = p.here ? p.position.distanceTo(her) : Infinity;
      if (far < d) {
        d = far;
        person = p.position;
      }
    }
    d = BIRD;
    for (const f of this.flocks) {
      if (f.presence < 0.05) continue;
      for (const b of f.birds) {
        // Near on the flat first, which rules out nearly all of them.
        if (Math.abs(b.p.x - her.x) > d || Math.abs(b.p.z - her.z) > d) continue;
        const far = b.p.distanceTo(her);
        if (far < d && far > 2.5) {
          d = far;
          bird = b.p;
        }
      }
    }
    const looks = person && bird ? (Math.floor(++this.turn / 6) % 2 ? bird : person) : (person ?? bird);
    if (!looks) this.of = null;
    else if (this.of?.p !== looks) this.of = { p: looks, up: looks === person ? FACE : 0, reach: looks === person ? PERSON : BIRD };
  }
}
