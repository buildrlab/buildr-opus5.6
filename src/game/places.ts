import type { LightId, World } from '../core/types';

interface Place { irish: string; english: string; x: number; z: number; reach: number }

const LIGHTS: Record<LightId, string> = {
  strand: 'Solas na Trá',
  moor: 'An Solas Dall',
  cliff: 'Solas an Ioruaigh',
  tide: 'An Solas Gloine',
  summit: 'An Solas Ceolmhar',
};

/** Shows a place's Irish name, once, the first time the player walks into it. */
export class Places {
  private left: Place[] = [];
  private wait = 0;

  constructor(world: World, names: Record<LightId, string>, private show: (irish: string, english: string) => void) {
    const { lighthouses, chimes, pitch } = world.sites;
    for (const { id, base } of lighthouses) this.left.push({ irish: LIGHTS[id], english: names[id], x: base.x, z: base.z, reach: 30 });
    const middle = { x: 0, z: 0 };
    for (const c of chimes) {
      middle.x += c.position.x / chimes.length;
      middle.z += c.position.z / chimes.length;
    }
    this.left.push({ irish: 'Na Clocha Ceoil', english: 'The Singing Stones', ...middle, reach: 24 });
    if (pitch) {
      const { x, z } = pitch.position;
      this.left.push({ irish: 'Páirc an Phobail', english: 'The island pitch', x, z, reach: pitch.length * 0.62 });
    }
  }

  update(dt: number, at: { x: number; z: number }, free: boolean): void {
    this.wait -= dt;
    if (!free || this.wait > 0) return;
    const i = this.left.findIndex((p) => Math.hypot(p.x - at.x, p.z - at.z) < p.reach);
    if (i < 0) return;
    const [place] = this.left.splice(i, 1);
    this.wait = 9;
    this.show(place.irish, place.english);
  }
}
