/** Inside O'Boyle's. She walks about the room under one watching camera; the core hands both over while `active`. */
import * as THREE from 'three';
import type { ColliderIndex } from '../core/colliders';
import type { Input } from '../core/input';
import { clamp, damp, dampAngle, smooth } from '../core/math';
import type { Collider, Ctx, GameState, Life, Pastime, PubWords, Spot, Sport, StoryLine, World } from '../core/types';
import type { Snug, Thing } from '../world/snug';
import { Shelf, SHELF_WORDS } from './shelf';
import { Slate, SLATE_WORDS } from './slate';

export interface Deps {
  state: GameState;
  world: World;
  life: Life;
  colliders: ColliderIndex;
  room: Snug;
  words: PubWords;
  say(lines: StoryLine[]): void;
  prompt(label: string | null): void;
  hint(on: boolean): void;
  toast(text: string): void;
  /** The county colours to choose from, until she has settled on one. */
  dress(done: () => void): void;
  /** The dark between one place and another, 0 clear .. 1 black. */
  veil(k: number): void;
  /** True once the story is over, when the band plays here. */
  finished(): boolean;
  /** The postman's best on the road, in throws. */
  par: { bowls: number; pocfada: number };
}

interface Stop { spot: Spot; label: string | (() => string); reach: number; use(): void }

const SPEED = 1.75;
const REACH = 1.05;
const DARK = 0.42;
/** What a musician needs. */
const ELBOW = 0.52;
/** The singing light's keeper. */
const LAST = 4;

/** The pub as somewhere to go, from its front step. */
export function create(ctx: Ctx, deps: Deps, step: Spot): Pastime {
  const { position, yaw } = step;
  return {
    id: 'pub', label: "O'Boyle's pub", sport: new Pub(ctx, deps, step), position, radius: 2.2, rank: 3,
    start: { x: position.x + Math.sin(yaw) * 1.2, z: position.z + Math.cos(yaw) * 1.2, yaw: yaw + Math.PI }, hour: 0.785, lit: 5,
  };
}

class Pub implements Sport {
  readonly object: THREE.Object3D;
  readonly colliders: Collider[];
  active = false;

  /** The doorway: 0 out in the yard, 1 in the room. Halfway is black. */
  private way: 'in' | 'out' | null = null;
  private wayTime = 0;
  private been = false;
  private t = 0;
  private stops: Stop[];
  private slate: Slate;
  private shelf: Shelf;
  private near: Stop | null = null;
  /** What she has had a look at, so that somebody can see all there is. The door does not count. */
  private seen = new Set<Stop>();
  private counted = 0;
  quest: { text: string; turn: number } | null = null;
  private seat: Spot | null = null;
  private satFor = 0;
  private sitters: THREE.Vector3[] = [];
  private close: { at: THREE.Vector3; from: THREE.Vector3; left: number; /** Where she stands meanwhile, out of the way. */ stand?: THREE.Vector3; /** And what she looks at, if not the same thing. */ face?: THREE.Vector3 } | null = null;
  private told = new Map<string, number>();
  private look = { x: 0, y: 0 };
  private eye = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private ready = false;
  private far: number;
  private fov = 52;
  private walk = new THREE.Vector3();

  constructor(private ctx: Ctx, private deps: Deps, private step: Spot) {
    this.far = ctx.camera.far;
    const { room, words } = deps;
    this.object = room.object;
    this.colliders = room.colliders;
    // On the gable, between the hearth and the window corner.
    const wall = { x: -room.half[0], z: -2.13 };
    this.slate = new Slate(ctx, new THREE.Vector3(wall.x, 1.72, wall.z), Math.PI / 2, deps.par, deps.toast);
    // Between the door and the map.
    this.shelf = new Shelf(ctx, new THREE.Vector3(0.02, 0, room.half[1]), Math.PI);
    room.object.add(this.slate.object, this.shelf.object);
    const { position: mid } = room;
    const slate: Spot = { position: new THREE.Vector3(mid.x + wall.x + 1.05, mid.y, mid.z + wall.z + 0.42), yaw: -Math.PI / 2 };
    const pegs: Spot = { position: new THREE.Vector3(mid.x + 2.45, mid.y, mid.z + room.half[1] - 0.72), yaw: 0 };
    const shelf: Spot = { position: new THREE.Vector3(mid.x + 0.02, mid.y, mid.z + room.half[1] - 0.62), yaw: 0 };
    const { things } = room;
    const { more } = words;
    const at = (key: Thing, label: string, lines: () => StoryLine[], closeUp = 0, back = 0): Stop => ({
      spot: things[key], label, reach: REACH, use: () => this.tell(lines(), things[key], closeUp, back),
    });
    this.stops = [
      { spot: things.door, label: 'Go out', reach: 1, use: () => this.go('out') },
      at('map', 'Look at the map', () => this.vary('map', words.map, more?.map), 6, 0.6),
      at('dresser', 'Look at the dresser', () => this.vary('dresser', words.dresser, more?.dresser), 3.5),
      at('bar', 'Ask at the bar', () => (deps.finished() ? this.vary('bar-after', words.bar.after, more?.barAfter) : this.vary('bar', words.bar.before, more?.barBefore))),
      ...(more ? [{
        spot: room.nail, label: () => (deps.finished() ? 'Look at the photograph' : 'Look at the empty nail'), reach: 0.75,
        use: () => this.tell(deps.finished() ? more.nail.after : more.nail.before, room.nail, 6),
      }] : []),
      {
        spot: slate, label: 'Read the slate', reach: 0.95,
        use: () => {
          const { count, champion } = this.slate;
          const key = champion ? 'all' : count ? 'some' : 'none';
          deps.say(this.vary(`slate-${key}`, undefined, SLATE_WORDS[key]));
          // Square on, with room below it for the words, and all of its width on a phone held upright.
          const back = innerHeight > innerWidth ? 2.5 : 1.7;
          const middle = new THREE.Vector3(mid.x + wall.x, mid.y + 1.6, mid.z + wall.z);
          this.close = { at: middle, from: new THREE.Vector3(middle.x + back, middle.y + 0.06, middle.z - 0.22), left: 9 };
        },
      },
      {
        spot: shelf, label: 'Look at the shelf', reach: 0.85,
        use: () => {
          const { count, full } = this.shelf;
          const key = full ? 'all' : count ? 'some' : 'none';
          deps.say(this.vary(`shelf-${key}`, undefined, SHELF_WORDS[key]));
          const back = innerHeight > innerWidth ? 1.85 : 1.3;
          const middle = new THREE.Vector3(mid.x + 0.02, mid.y + 1.42, mid.z + room.half[1]);
          this.close = { at: middle, from: new THREE.Vector3(middle.x + 0.12, middle.y + 0.2, middle.z - back), left: 9, stand: new THREE.Vector3(middle.x + 1.05, mid.y, middle.z - 0.62) };
        },
      },
      { spot: pegs, label: 'Try on a coat', reach: 0.8, use: () => this.dress(pegs.position) },
      { spot: things.fire, label: 'Sit by the fire', reach: REACH, use: () => this.sit(room.seats[0]!) },
      ...room.portraits.map((spot, i): Stop => {
        const face = words.portraits[i]!;
        return {
          spot, label: 'Look closer', reach: 0.8,
          use: () => {
            // The last of them has more to say once everything is over.
            const lit = i === LAST ? deps.finished() : Object.values(deps.state.lights)[i]!.lit > 0.5;
            deps.toast(face.name);
            this.tell(lit ? face.after : face.before, spot, 4.5);
          },
        };
      }),
    ];
  }

  prompt(): string | null {
    return 'Go in';
  }

  use(): void {
    if (this.active) return;
    this.active = true;
    this.go('in');
  }

  /** From the title: it is dark already, and she is simply there. */
  begin(): void {
    if (this.active) return;
    this.active = true;
    this.way = 'in';
    this.cross();
    this.way = null;
  }

  private go(way: 'in' | 'out'): void {
    this.way = way;
    this.wayTime = 0;
    this.seat = this.close = null;
    this.deps.prompt(null);
    if (way === 'out') this.deps.state.player.gesture = 'none';
  }

  /** The moment it is black: everything changes places. */
  private cross(): void {
    const { state, room, life, words } = this.deps;
    const p = state.player;
    p.velocity.set(0, 0, 0);
    p.gesture = 'none';
    if (this.way === 'in') {
      state.inside = true;
      room.inside(true);
      this.reach(40);
      room.photograph(this.deps.finished());
      this.slate.draw();
      this.shelf.fill();
      this.ctx.events.emit('pub:in', { position: this.step.position });
      const { position, yaw } = room.things.door;
      // The spot faces the door; she comes in with her back to it.
      p.position.copy(position);
      p.yaw = yaw + Math.PI;
      const side = new THREE.Vector3(position.x + Math.cos(yaw) * 0.7, position.y, position.z - Math.sin(yaw) * 0.7);
      life.placeDog(side, p.yaw);
      // The mat by the fire, unless Josie's stool is on it.
      const { band, mat } = room;
      const place = this.deps.finished() ? { position: new THREE.Vector3(band.position.x + Math.sin(band.yaw) * 1.7, band.position.y, band.position.z + Math.cos(band.yaw) * 1.7), yaw: band.yaw + Math.PI } : mat;
      life.command({ do: 'sit', at: place.position, yaw: place.yaw });
      this.ready = false;
      this.look.x = this.look.y = 0;
      if (this.deps.finished()) this.band(true);
      const { more } = words;
      const early = state.lit < 1 && more;
      this.deps.say(this.deps.finished() ? this.vary('in-after', undefined, more?.enterAfter) : early ? this.vary('early', undefined, more.early) : this.been ? this.vary('again', words.again, more?.again) : words.first);
      this.been = true;
      this.telling = 11;
    } else {
      this.leave();
      const { more } = words;
      this.deps.say(this.deps.finished() ? this.vary('out-after', undefined, more?.leaveAfter) : state.lit < 1 ? this.vary('out-early', undefined, more?.leaveEarly) : this.vary('out', words.leave, more?.leave));
    }
  }

  /** Indoors nothing past the walls is drawn. */
  private reach(far: number): void {
    const { camera } = this.ctx;
    camera.far = far;
    camera.updateProjectionMatrix();
  }

  /** Back on the step, whatever way she left. */
  private leave(): void {
    const { state, room, life, world } = this.deps;
    if (!state.inside) return;
    state.inside = false;
    this.telling = 0;
    this.deps.hint(false);
    room.inside(false);
    this.reach(this.far);
    this.band(false);
    const { position, yaw } = this.step;
    const p = state.player;
    // A step into the yard, looking along the front of the house: behind her there has to be room for the camera.
    const x = position.x + Math.sin(yaw) * 1.3;
    const z = position.z + Math.cos(yaw) * 1.3;
    p.position.set(x, world.heightAt(x, z), z);
    p.yaw = yaw + 1.9;
    p.gesture = 'none';
    this.ctx.events.emit('pub:out', { position });
    const side = new THREE.Vector3(x + Math.cos(yaw) * 1.1, 0, z - Math.sin(yaw) * 1.1);
    side.y = world.heightAt(side.x, side.z);
    life.placeDog(side, yaw);
    life.command({ do: 'follow' });
  }

  /** The five of them play in here when she is in here, and in the yard when she is not. */
  private band(here: boolean): void {
    const { life, room, world } = this.deps;
    const { events } = this.ctx;
    const yard = world.sites.cottage;
    if (!life.session || !yard || !this.deps.finished()) return;
    const spot = here ? room.band : yard;
    events.emit('session:stop', {});
    const players = life.session(spot, true);
    this.sitters = here && players ? Object.values(players) : [];
    events.emit('session:start', { position: spot.position, players: players ?? undefined });
  }

  /** Each time a different way of saying it, and then round again. */
  private vary(key: string, first?: StoryLine[], more: StoryLine[][] = []): StoryLine[] {
    const all = first ? [first, ...more] : more;
    const n = this.told.get(key) ?? 0;
    this.told.set(key, n + 1);
    return all[n % all.length] ?? [];
  }

  private tell(lines: StoryLine[], spot: Spot, seconds: number, back = 0): void {
    this.deps.say(lines);
    if (seconds <= 0) return;
    const { position: { x, y, z }, yaw } = spot;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    // Through her eyes, at whatever hangs there.
    this.close = {
      at: new THREE.Vector3(x + sin * 0.7, y + 1.62, z + cos * 0.7),
      from: new THREE.Vector3(x + sin * (0.05 - back) + cos * (0.42 + back * 0.8), y + 1.66, z + cos * (0.05 - back) - sin * (0.42 + back * 0.8)),
      left: seconds,
    };
  }

  /** At the coat pegs, turned to the room, with the list down the left of a wide screen or the foot of a tall one. */
  private dress(at: THREE.Vector3): void {
    const wide = innerWidth > innerHeight;
    const from = new THREE.Vector3(at.x - (wide ? 1.55 : 1.35), at.y + 1.4, at.z - (wide ? 2.2 : 2.5));
    const [dx, dz] = [at.x - from.x, at.z - from.z];
    const aside = wide ? 0.62 / Math.hypot(dx, dz) : 0;
    this.close = { at: new THREE.Vector3(at.x + dz * aside, at.y + (wide ? 1.02 : 0.45), at.z - dx * aside), from, left: Infinity, stand: at, face: from };
    this.dressing = true;
    this.deps.prompt(null);
    this.deps.dress(() => {
      this.dressing = false;
      this.close = null;
    });
  }
  private dressing = false;

  private sit(seat: Spot): void {
    const { state, words, say } = this.deps;
    const { more } = words;
    this.seat = seat;
    this.satFor = 0;
    // The seat's height is its top; she is measured from the floor.
    state.player.position.copy(seat.position).setY(this.deps.room.position.y);
    state.player.yaw = seat.yaw;
    state.player.gesture = 'sit';
    say(this.deps.finished() ? this.vary('sit-after', undefined, more?.sitAfter) : this.vary('sit', words.sit, more?.sit));
  }

  play(dt: number, input: Input): void {
    this.t += dt;
    if (this.way) {
      const before = this.wayTime;
      this.wayTime += dt;
      this.deps.veil(smooth(clamp(1 - Math.abs(this.wayTime - DARK) / DARK)));
      if (before < DARK && this.wayTime >= DARK) this.cross();
      if (this.wayTime >= DARK * 2) {
        this.deps.veil(0);
        const out = this.way === 'out';
        this.way = null;
        input.clear();
        if (out) this.active = false;
      }
      return;
    }
    const p = this.deps.state.player;
    this.look.x = clamp(this.look.x + input.look.x * 0.5, -0.5, 0.5);
    this.look.y = clamp(this.look.y + input.look.y * 0.5, -0.2, 0.25);
    const { x: mx, y: my } = input.move;
    const push = Math.min(1, Math.hypot(mx, my));
    const used = (input.take('use') || input.take('confirm')) && !this.dressing;
    if (this.close && !this.dressing && ((this.close.left -= dt) <= 0 || push > 0.3 || used)) {
      this.close = null;
      if (used) return;
    }
    if (this.seat) {
      this.deps.prompt('Get up');
      const { words } = this.deps;
      const before = this.satFor;
      this.satFor += dt;
      if (before < 11 && this.satFor >= 11) this.deps.say(this.vary('fire', words.fire, words.more?.fire));
      if (!used && push < 0.4) return;
      const { position, yaw } = this.seat;
      p.position.set(position.x + Math.sin(yaw) * 0.5, this.deps.room.position.y, position.z + Math.cos(yaw) * 0.5);
      p.gesture = 'none';
      this.seat = null;
      return;
    }
    // Up the screen is away from the camera.
    const facing = Math.atan2(this.aim.x - this.eye.x, this.aim.z - this.eye.z);
    const speed = push > 0.1 ? SPEED * push : 0;
    if (speed && !this.dressing) {
      const a = facing + Math.atan2(-mx, my);
      this.walk.set(Math.sin(a) * speed, 0, Math.cos(a) * speed);
      p.yaw = dampAngle(p.yaw, a, 10, dt);
    } else this.walk.set(0, 0, 0);
    if (this.close?.stand) {
      const { stand, face: look = this.close.at } = this.close;
      this.walk.set(stand.x - p.position.x, 0, stand.z - p.position.z);
      const far = this.walk.length();
      this.walk.multiplyScalar(far > 0.08 ? SPEED / far : 0);
      p.yaw = dampAngle(p.yaw, far > 0.3 ? Math.atan2(this.walk.x, this.walk.z) : Math.atan2(look.x - p.position.x, look.z - p.position.z), 8, dt);
    }
    p.velocity.x = damp(p.velocity.x, this.walk.x, 12, dt);
    p.velocity.z = damp(p.velocity.z, this.walk.z, 12, dt);
    p.velocity.y = 0;
    p.position.addScaledVector(p.velocity, dt);
    this.deps.colliders.resolve(p.position, 0.26, 1.5, 0.1);
    for (const s of this.sitters) {
      const dx = p.position.x - s.x;
      const dz = p.position.z - s.z;
      const d = Math.hypot(dx, dz);
      if (d < ELBOW && d > 1e-3) p.position.set(s.x + (dx / d) * ELBOW, p.position.y, s.z + (dz / d) * ELBOW);
    }
    this.keepIn(p.position);
    p.grounded = true;
    p.mode = 'walk';

    this.near = null;
    let best = Infinity;
    for (const s of this.stops) {
      const { position, yaw } = s.spot;
      const d = Math.hypot(position.x - p.position.x, position.z - p.position.z);
      // Of two within reach, the one she faces.
      const score = d + 0.35 * (1 - Math.cos(p.yaw - yaw));
      if (d < s.reach && score < best) [this.near, best] = [s, score];
    }
    const label = this.close ? null : this.near?.label ?? null;
    this.deps.prompt(typeof label === 'function' ? label() : label);
    if (used && this.near) {
      this.visit(this.near);
      this.near.use();
    }
    this.point();
  }

  private visit(s: Stop): void {
    if (s !== this.stops[0]) this.seen.add(s);
  }

  /** At the nearest thing she has not been to yet. */
  private point(): void {
    const { position: p } = this.deps.state.player;
    let next: Stop | null = null;
    let best = Infinity;
    for (const s of this.stops) {
      if (s === this.stops[0] || this.seen.has(s)) continue;
      const d = Math.hypot(s.spot.position.x - p.x, s.spot.position.z - p.z);
      if (d < best) [next, best] = [s, d];
    }
    if (!next && !this.close && this.counted < this.seen.size) {
      this.counted = this.seen.size;
      this.deps.toast("That's everything there is to see in O'Boyle's");
    }
    if (!next || this.close) return void (this.quest = null);
    const { position: at } = next.spot;
    if (!this.quest || this.counted !== this.seen.size) this.quest = { text: `Look round the pub: ${(this.counted = this.seen.size)} of ${this.stops.length - 1}`, turn: 0 };
    this.quest.turn = Math.atan2(this.aim.x - this.eye.x, this.aim.z - this.eye.z) - Math.atan2(at.x - p.x, at.z - p.z);
  }

  private keepIn(p: THREE.Vector3): void {
    const { position, yaw, half } = this.deps.room;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const dx = p.x - position.x;
    const dz = p.z - position.z;
    const x = clamp(dx * c - dz * s, -half[0] + 0.3, half[0] - 0.3);
    const z = clamp(dx * s + dz * c, -half[1] + 0.3, half[1] - 0.3);
    p.set(position.x + x * c + z * s, position.y, position.z - x * s + z * c);
  }

  camera(dt: number, position: THREE.Vector3, target: THREE.Vector3): number {
    const { room, state } = this.deps;
    const p = state.player.position;
    if (!state.inside) {
      // Still on the step: from behind her, at the door.
      const { position: at, yaw } = this.step;
      position.set(at.x + Math.sin(yaw) * 4.2 + Math.cos(yaw) * 0.9, at.y + 1.9, at.z + Math.cos(yaw) * 4.2 - Math.sin(yaw) * 0.9);
      target.set(at.x, at.y + 1.3, at.z);
      return 50;
    }
    const tall = innerHeight > innerWidth;
    let fov = tall ? 66 : 54;
    if (this.close) {
      this.wantEye.copy(this.close.from);
      this.wantAim.copy(this.close.at);
      fov = tall ? 52 : 38;
    } else {
      // High in the corner with the best view, swinging a little, and leaning after her.
      room.view(this.wantEye);
      const { x, z } = room.position;
      const a = Math.atan2(x - this.wantEye.x, z - this.wantEye.z);
      const sway = Math.sin(this.t * 0.11) * 0.22;
      this.wantEye.x += Math.cos(a) * sway;
      this.wantEye.z -= Math.sin(a) * sway;
      this.wantAim.set(x + (p.x - x) * 0.55, p.y + 0.85 - this.look.y * 2, z + (p.z - z) * 0.55);
      const r = Math.hypot(this.wantAim.x - this.wantEye.x, this.wantAim.z - this.wantEye.z);
      this.wantAim.x -= Math.cos(a) * this.look.x * r;
      this.wantAim.z += Math.sin(a) * this.look.x * r;
    }
    if (!this.ready) {
      this.eye.copy(this.wantEye);
      this.aim.copy(this.wantAim);
      this.fov = fov;
      this.ready = true;
    }
    const k = 1 - Math.exp(-3.2 * dt);
    this.eye.lerp(this.wantEye, k);
    this.aim.lerp(this.wantAim, k);
    this.fov = damp(this.fov, fov, 3.2, dt);
    position.copy(this.eye);
    target.copy(this.aim);
    return this.fov;
  }
  private wantEye = new THREE.Vector3();
  private wantAim = new THREE.Vector3();

  /** How much longer she is told what there is in here. */
  private telling = 0;
  update(dt: number, state: GameState): void {
    this.slate.update(dt);
    if (this.telling > 0) this.deps.hint((this.telling -= dt) > 0);
    if (state.inside) this.deps.room.update(dt, state);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.way = this.seat = this.close = null;
    this.deps.prompt(null);
    this.deps.veil(0);
    this.leave();
  }

  dispose(): void {
    this.stop();
    this.slate.dispose();
    this.shelf.dispose();
    this.deps.room.dispose();
  }
}
