/** Eight things buried round the island. Bosun smells them; she only has to be walking past. */
import * as THREE from 'three';
import type { Card, Collider, Ctx, GameState, Life, StoryLine, World } from '../core/types';
import { things } from './things';

export interface FindsDeps {
  world: World;
  life: Life;
  state: GameState;
  offer(o: { position: THREE.Vector3; radius: number; rank: number; label(): string | null; act(): void }): void;
  read(card: Card): void;
  say(lines: StoryLine[]): void;
  toast(text: string): void;
  /** True while nothing else has her or the dog. */
  free(): boolean;
}

const KEY = 'skerrylight:finds:';
/** How far off he smells it, and how far she can walk before he gives up. */
const NOSE = 24;
const LOST = 36;
/** Nothing is buried closer than this to another. */
const APART = 85;

interface Spot { at: THREE.Vector3; thing: number; rest: number }

export class Finds {
  private spots: Spot[] = [];
  private found: string[];
  private scent: Spot | null = null;
  private digging = 0;
  private told = false;
  /** Seconds she has had to herself. */
  private idle = 0;

  constructor(private ctx: Ctx, private deps: FindsDeps) {
    this.found = load(ctx.seed);
    this.told = this.found.length > 0;
    this.bury();
    for (const spot of this.spots) {
      deps.offer({
        position: spot.at, radius: 4, rank: 6,
        label: () => (this.scent === spot && !this.digging && deps.free() && deps.state.dog.position.distanceTo(spot.at) < 5 ? 'Dig here' : null),
        act: () => {
          this.digging = 16;
          deps.life.command({ do: 'dig', at: spot.at });
        },
      });
    }
    ctx.events.on('dog:dig', ({ position }) => {
      const spot = this.scent;
      if (this.digging > 0 && spot && position.distanceTo(spot.at) < 3) this.turnUp(spot);
    });
  }

  get count(): [number, number] {
    return [this.found.length, this.spots.length];
  }

  get atWork(): boolean {
    return this.digging > 0;
  }
  /** He is on to something, or at it. */
  get busy(): boolean {
    return !!this.scent;
  }

  /** Dug up already, for the chart. */
  marks(): { x: number; z: number }[] {
    return this.spots.filter((s) => this.has(s)).map(({ at }) => ({ x: at.x, z: at.z }));
  }

  private has(s: Spot): boolean {
    return this.found.includes(things[s.thing].id);
  }

  /** On soft level ground a little way off the trails, so that anyone who wanders at all walks past some of them. */
  private bury(): void {
    const { world, state } = this.deps;
    const rng = this.ctx.rng('finds');
    const { paths, shards, pitch } = world.sites;
    const order = things.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const h = world.heightAt;
    for (let tries = 0; tries < 900 && this.spots.length < things.length; tries++) {
      const { points } = paths[Math.floor(rng() * paths.length)];
      const p = points[Math.floor(rng() * points.length)];
      const a = rng() * Math.PI * 2;
      const d = 9 + rng() * 16;
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      const y = h(x, z);
      if (y < state.tide + 1.6 || Math.abs(y - p.y) > 5 || !['beach', 'meadow', 'moor'].includes(world.biomeAt(x, z))) continue;
      if (Math.abs(h(x + 1.5, z) - h(x - 1.5, z)) + Math.abs(h(x, z + 1.5) - h(x, z - 1.5)) > 1.1) continue;
      if (pitch && Math.hypot(pitch.position.x - x, pitch.position.z - z) < 85) continue;
      if (shards.some((s) => Math.hypot(s.position.x - x, s.position.z - z) < 30)) continue;
      if (this.spots.some((s) => Math.hypot(s.at.x - x, s.at.z - z) < APART)) continue;
      if (paths.some((q) => q.points.some((o) => Math.hypot(o.x - x, o.z - z) < 5))) continue;
      if (world.colliders.some((c) => near(c, x, z))) continue;
      this.spots.push({ at: new THREE.Vector3(x, y, z), thing: order[this.spots.length], rest: 0 });
    }
    // Butter went into wet ground, and a float comes in on the tide.
    for (const [id, biome] of [['butter', 'moor'], ['float', 'beach']] as const) {
      const now = this.spots.find((s) => things[s.thing].id === id);
      const fit = this.spots.find((s) => world.biomeAt(s.at.x, s.at.z) === biome);
      if (now && fit) [now.thing, fit.thing] = [fit.thing, now.thing];
    }
  }

  private turnUp(spot: Spot): void {
    const { deps } = this;
    const thing = things[spot.thing];
    this.digging = 0;
    this.scent = null;
    this.found.push(thing.id);
    save(this.ctx.seed, this.found);
    this.ctx.events.emit('find:up', { position: spot.at });
    deps.life.command({ do: 'follow' });
    deps.read({ title: thing.title, text: thing.text, from: thing.from, art: thing.art });
    const [n, of] = this.count;
    deps.toast(n === of ? 'Everything Bosun could smell' : n === 1 ? "That's for the shelf in O'Boyle's" : `${n} of ${of} dug up`);
  }

  update(dt: number): void {
    const { deps, scent } = this;
    const { state, life } = deps;
    const p = state.player;
    if (scent) {
      if (this.digging > 0) {
        this.digging = Math.max(0, this.digging - dt);
        if (!this.digging) this.drop(20);
      } else if (!deps.free() || p.riding || scent.at.distanceTo(p.position) > LOST) this.drop(45);
      return;
    }
    // The second light is all about digging already.
    if (state.lit < 2 || state.grave || !deps.free() || p.riding || p.mode !== 'walk') return void (this.idle = 0);
    // Not the moment she has been told where to go.
    if ((this.idle += dt) < 25) return;
    for (const s of this.spots) {
      s.rest = Math.max(0, s.rest - dt);
      if (s.rest || this.has(s) || s.at.distanceTo(p.position) > NOSE || state.dog.position.distanceTo(p.position) > 14) continue;
      this.scent = s;
      life.command({ do: 'lead', to: s.at });
      if (!this.told) deps.say([{ text: "Bosun has smelled something buried. I could follow him.", hold: 4 }]);
      this.told = true;
      break;
    }
  }

  private drop(rest: number): void {
    if (this.scent) this.scent.rest = rest;
    this.scent = null;
    this.digging = 0;
    if (this.deps.free()) this.deps.life.command({ do: 'follow' });
  }
}

const near = (c: Collider, x: number, z: number): boolean => Math.hypot(c.x - x, c.z - z) < (c.kind === 'box' ? Math.hypot(c.hx, c.hz) : c.r) + 2.5;

function load(seed: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY + seed) ?? '[]') as string[];
  } catch {
    return [];
  }
}
function save(seed: string, found: string[]): void {
  try {
    localStorage.setItem(KEY + seed, JSON.stringify(found));
  } catch { /* storage is off: he will smell it again */ }
}
/** What has been dug up on an island so far, for the shelf in the pub. */
export const dug = load;
/** Starting again: it is all back in the ground. */
export function rebury(seed: string): void {
  try {
    localStorage.removeItem(KEY + seed);
  } catch { /* storage is off: nothing was written down */ }
}
