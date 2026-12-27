/**
 * The people who come over once the lamps can be seen from the mainland. They have work
 * to be at, they look up when somebody passes, and they leave off to talk. What they say
 * is somebody else's business: this is only their bodies and their days.
 */
import { upturned } from '../../game/timber';
import { thinned } from '../thin';
import { Talk } from './talk';
import * as THREE from 'three';
import type { Afloat, Borrowed, Ctx, Exhibit, GameState, Gathered, Gossip, Mood, People as Asked, World } from '../../core/types';
import { guests as visiting, people as story, type AnyId, type GuestId, type PersonId } from '../../story/people';
import { dressed } from '../festive';
import { clamp, damp, lerp, smooth, wrapAngle } from '../rig';
import { settle } from '../steady';
import type { FolkShop } from '../player/folk';
import { heardBy, lasting, scoreOf } from '../player/acting';
import { eyesOf } from '../player/eyes';
import { Mien, Hold, PINCH } from '../player/figure';
import { Blanket } from './blanket';
import { Body } from './body';
import { drawnTops } from './stones';
import { Pulse, keepTime } from './clap';
import { Revel } from './revel';
import { GAITS } from './gait';
import { Ways, hears } from './habits';
import { Flock } from '../wild/herds';
import { insideCollider, type Flow, type Nav } from '../nav';
import { LOOKS } from './looks';
import { STRANGERS } from './strangers';
import { BY_THE_FIRE, dressesForStorm, inOilskins, kapok } from './storm';
import { Fallen } from './fallen';
import { BROUGHT, admit, afloat, grip, page, pencil, penHand, recoil, doze, write } from './accused';
import { Spots, type Place, type Way } from './spots';
import * as things from './things';
import { propsFor, type Prop } from './papers';
import { Showing } from './showing';
import { bun, eating, flatCase, laden, loaf, luggage } from './clerk';
import { heart } from './heart';
import { Asides } from './asides';
import { Circle } from './circle';
import { Company, GUESTS, type Meeting } from './company';
import { LIVELY, aimFist, follow, gesture, onBag, stroll } from './moves';

type Floor = (x: number, z: number, y: number) => number;
/** Made when she is this near, drawn while she is a little further. */
const MAKE = 105;
const SEEN = 125;

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const view = new THREE.Matrix4();
const frustum = new THREE.Frustum();
const ball = new THREE.Sphere();

/** The same small choice every time for the same number. */
const pick = (n: number, k: number) => {
  const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Somebody in one set of clothes, and the things that hang on them. */
interface Outfit {
  body: Body;
  parts: Record<string, THREE.Object3D>;
  trash: { dispose(): void }[];
}
/** One of the eight, or with `AnyId` anybody at all. */
export class Islander<Id extends AnyId = PersonId> {
  readonly position = new THREE.Vector3();
  yaw = 0;
  here = false;
  body: Body | null = null;
  place: Place;
  /** Seconds in the present state, and which it is. */
  t = 0;
  state = 'work';
  round = 0;
  /** Wishes for this frame. */
  goal = { yaw: 0, speed: 0, turn: 5, most: 7 };
  /** On a trail: how far along, and which way they are going. */
  s = 0;
  way: Way | null = null;
  parts: Record<string, THREE.Object3D> = {};
  /** The clothes they are not wearing, for as long as they will be wanted again. */
  spare: Outfit | null = null;
  /** In what they wear for a storm. */
  foul = false;
  /** What is under each hand of somebody who leans on a wall, in their own space. */
  stones: { L?: THREE.Vector3; R?: THREE.Vector3 } | null = null;
  /** What their hands do when they have nothing to do. */
  ways: Ways | null = null;
  /** Somebody else has them just now. */
  lent = false;
  /** What the clothes they have on are made of. */
  cloth: { dispose(): void }[] = [];
  greet = -1;
  /** What they are rowing, and whether they are at home when they are not. */
  boat: Afloat | null = null;
  home = false;
  ashore: THREE.Object3D[] = [];
  /** Seconds of temper left, and who at. */
  cross = 0;
  readonly at = new THREE.Vector3();
  culprit: THREE.Vector3 | null = null;
  private greeted = -100;
  /** Whom they are passing on the road, for how long, and when they last did. */
  passing: Islander<AnyId> | null = null;
  passed = 0;
  met = -100;
  noticed = 0;
  /** Seconds they have been looking at her, or 0 while they mind their own business, and how far off she is. */
  heed = 0;
  /** She has come to see them, and is close: they stand and wait. */
  waits = false;
  /** She is on her way to them, from however far. */
  asked = false;
  gap = Infinity;
  private rest = 0;
  talking = false;
  /** Seconds of the line still to come, and how long it has been going. */
  line = 0;
  said = 0;
  /** What a scene has told them to feel, and how much. */
  felt: Mood | null = null;
  keenly = 1;
  lasts = 0;
  /** Seconds since they last nodded at what somebody else said. */
  agree = 9;
  /** Seconds they have kept their eyes on whoever they are with, how long they mean to, and what is left of a look elsewhere. */
  held = 0;
  keep = 2;
  aside = 0;
  asides = 0;
  /** How many times, for the last of those. */
  nods = 2;
  /** Lips parted without a word. */
  mum = 0;
  readonly eyes = new THREE.Vector3();
  /** What they have taken out to be seen. */
  shown: Showing | null = null;
  /** What their mouth does while they speak. */
  readonly words = new Talk();
  /** Off their usual beat until nobody is looking. */
  astray = false;
  /** Where a scene wants them, and where one has put them. */
  post: Gathered | null = null;
  now: Gathered | null = null;
  /** The last step of the way to where they are wanted. */
  last: THREE.Vector3 | null = null;
  get posted(): boolean {
    return !!this.now;
  }
  /** What they are doing with somebody else, if they are. */
  visit: Meeting | null = null;
  /** On such a visit: they go where they are heading, not along a trail. */
  loose = false;
  /** When she could last see them. */
  seen = -999;
  /** Gone from where they work to be with somebody. */
  get out(): boolean {
    return !!this.visit && this.visit.guest.id === this.id;
  }
  /** Nobody has seen them go, or come back, for this long. */
  wait = 0;
  /** Seconds since they were named, or -1. */
  shock = -1;
  /** There is no more tar on her brush. */
  dry = true;
  /** Where along the boat she is wanted. */
  along: number | null = null;
  /** Running somewhere. */
  fled: Race | null = null;
  /** What they are sitting in, that moves and takes them with it: x is across, y up and z ahead. */
  seat: THREE.Object3D | null = null;
  readonly thwart = new THREE.Vector3();
  /** What their hands are doing there. */
  hold: 'knee' | 'rail' | 'oar' | 'coat' = 'knee';
  /** The stretch of trail that is theirs. */
  from = 0;
  far = 0;
  course: { to: THREE.Vector3; flow: Flow } | null = null;

  constructor(
    readonly id: Id,
    readonly comes: number,
    readonly n: number,
    place: Place,
  ) {
    this.place = place;
    this.position.copy(place.at);
    this.yaw = this.goal.yaw = place.yaw;
  }
  enter(state: string): void {
    this.state = state;
    this.t = 0;
    this.round++;
  }
  /** She has come near: look up, and wave or nod, but not each time. */
  notice(dt: number, now: number, gap: number, free: boolean): void {
    this.noticed = damp(this.noticed, free && gap < 9 ? 1 : 0, 5, dt);
    // The first look comes from a long way off. Then it is back to work with a glance
    // now and again, more of them the nearer she is, and close by they hardly look away.
    this.gap = gap;
    this.rest -= dt;
    if (!free || gap > 21) {
      this.heed = 0;
      this.rest = Math.min(this.rest, 0);
    } else if (this.heed > 0) {
      this.heed += dt;
      if (this.heed > (gap < 4.5 ? 7 : gap < 9 ? 3.2 : 1.7)) {
        this.heed = 0;
        this.rest = (gap < 4.5 ? 1.1 : gap < 9 ? 2.6 : 7) * (0.7 + 0.6 * pick(this.round + Math.floor(now), this.n));
      }
    } else if (this.rest <= 0) this.heed = 0.01;
    if (free && gap < 13 && gap > 2.2 && now - this.greeted > 45) {
      this.greeted = now;
      this.greet = 0;
    } else if (free && gap < 13) this.greeted = Math.max(this.greeted, now - 30);
    if (this.greet >= 0) {
      this.greet += dt;
      if (this.greet > 2.6) this.greet = -1;
    }
  }
}

/** Bosun, as far as a race goes. */
export interface Runner {
  readonly position: THREE.Vector3;
  race(flow: Flow, to: THREE.Vector3, rival: THREE.Vector3): void;
  readonly home: boolean;
  stop(): void;
}
interface Race {
  to: THREE.Vector3;
  flow: Flow;
  done: () => void;
  t: number;
  off: boolean;
  /** Metres a second, for somebody who is only walking there. */
  pace?: number;
  /** They are on their way to where a scene wants them, or home for null, and get up first if they were sitting. */
  then?: { post: Gathered | null; rise: number };
}
/** What nobody can be seen to get into: whoever is found so is found so. */
const FOUND = new Set<Gathered['pose']>(['lie', 'sleep', 'grip', 'write', 'doze']);
/** How fast anybody walks to where they are wanted, how long they are given before they are simply there, and how long with her beside them. */
const WALKS = { pace: 1.2, give: 45, beside: 120 };
const NOTHING: Round[] = [];
/** Things that stand where the world knows nothing of them, as rounds on the ground. */
interface Round {
  x: number;
  z: number;
  r: number;
  owner: Islander;
}

/** Not a stranger, who has no work here and no home. */
const local = (p: Islander<AnyId>): p is Islander => p.id in HABITS;

type Habit = (p: Islander, dt: number, st: GameState, now: number) => void;

export class People implements Asked {
  readonly object = new THREE.Group();
  readonly list: Islander[] = [];
  /** Those who are only here while a scene has put them somewhere, or somebody has borrowed them. */
  readonly guests: Islander<GuestId>[] = visiting.map(
    (g, i) => new Islander(g.id, 0, 8 + i, { at: new THREE.Vector3(0, -999, 0), yaw: 0 }),
  );
  readonly everybody: Islander<AnyId>[] = [];
  private find = (id: AnyId) => this.everybody.find((p) => p.id === id);
  private lamps = -1;
  private time = 0;
  private talker: Islander<AnyId> | null = null;
  private trash: { dispose(): void }[] = [];
  private wood: THREE.Material | null = null;
  private made = 0;
  private off: () => void;
  private beat: { way: Way; from: number; far: number };
  private pulse: Pulse;
  /** The players are out on their stools, whether or not there is a tune going. */
  playing = false;
  private readonly revel = new Revel(this.everybody, (p) => this.reveller(p));
  private contest: Race | null = null;
  private rounds: Round[] = [];
  get solid(): readonly Round[] {
    return this.abroad ? NOTHING : this.rounds;
  }

  private stray: Flock | null = null;
  private company: Company;
  private circle: Circle;
  private asides: Asides;

  constructor(
    private ctx: Ctx,
    private world: World,
    private floor: Floor,
    private shop: FolkShop,
    private nav: Nav,
    private dog: Runner,
  ) {
    this.object.name = 'people';
    const rnd = ctx.rng('talk');
    const spots = new Spots(world);
    const offs = [
      ctx.events.on('row:finish', ({ position, won }) => this.rowed(won, position)),
      ctx.events.on('folk:say', ({ who, text }) => this.act(who, text, rnd)),
    ];
    this.pulse = new Pulse(ctx);
    const say = (p: Islander, text: string, hushed = false) => {
      p.words.start(p.id, text, rnd, LIVELY[p.id]);
      ctx.events.emit('folk:murmur', { who: p.id, text, position: p.position, ...(hushed ? { hushed } : {}) });
    };
    this.circle = new Circle({
      list: this.list,
      everybody: this.everybody,
      rnd: ctx.rng('circle'),
      idle: (p) =>
        p.here &&
        !!p.body?.folk.root.visible &&
        (p.now?.pose === 'stand' || p.now?.pose === 'sit') &&
        !this.talker &&
        !(p.talking || p.fled || p.seat || p.lent || p.shown || p.visit) &&
        p.shock < 0 &&
        !(this.near(p) && (this.playing || this.pulse.on > 0.05)),
      say,
    });
    const busy = (p: Islander) =>
      (p.id === 'packie' && this.ewe.on) || (p.id === 'tadhg' && !!this.contest) || (p.id === 'delia' && this.crowded(p));
    this.asides = new Asides({
      list: this.list,
      everybody: this.everybody,
      rnd: ctx.rng('asides'),
      nav,
      spots,
      circle: this.circle,
      height: (x, z) => world.heightAt(x, z),
      unseen: (at) => !this.inView(at) || spots.hidden(ctx.camera.position, at),
      free: (p, st) => !busy(p) && !p.fled && !p.seat && p !== this.wanted && p !== this.minder && this.company.free(p, st, true),
      put: (p, g) => this.settleDown(p, g),
      say,
      tell: (p, text) => ctx.events.emit('folk:say', { who: p.id, text, position: p.position }),
      laugh: (p) => ctx.events.emit('folk:laugh', { who: p.id, position: p.position }),
      stroll: (p, to) => void this.stroll(p.id, to, 1),
    });
    this.company = new Company({
      list: this.list,
      rnd: ctx.rng('company'),
      height: (x, z) => world.heightAt(x, z),
      clear: (x, z) => spots.clear(x, z, world.heightAt(x, z), 0.32),
      visible: (at) => this.inView(at),
      home: (p) => this.settleDown(p, null),
      habit: (p, dt, st) => HABITS[p.id](p, dt, st, this.time),
      say,
      busy,
    });
    this.off = () => (offs.forEach((o) => o()), this.pulse.off());
    this.beat = { way: spots.ways[0], from: 26, far: Math.min(120, spots.ways[0].length - 40) };
    const { sites } = world;
    // The boy's bit of trail is the one that comes to the thorn tree, so that there is somewhere to race to.
    const thorn = (world.object?.userData.thorn as { position: THREE.Vector3 } | undefined)?.position;
    if (thorn) {
      let least = Infinity;
      for (const way of spots.ways) {
        const n = way.nearest(thorn.x, thorn.z);
        if (n.off >= least) continue;
        least = n.off;
        const back = n.s > way.length / 2;
        this.beat = { way, from: Math.max(12, back ? n.s - 170 : n.s + 60), far: Math.min(110, way.length - 30) };
        this.beat.from = Math.min(this.beat.from, way.length - 12 - this.beat.far);
        if (this.beat.from < 12) this.beat = { way, from: 12, far: Math.max(20, way.length - 24) };
      }
    }
    const homes: Partial<Record<PersonId, () => Place>> = {
      nora: () => {
        const c = sites.landing.position;
        const at = spots.open(c, 5, 17, 1.1, (x, z, y) => Math.hypot(x - c.x, z - c.z) * 0.25 + y * 0.5);
        // Side on to whoever lands, with the sea to look up at.
        const sea = this.seaward(at);
        return { at, yaw: sea + wrapAngle(Math.atan2(c.x - at.x, c.z - at.z) - sea) * 0.35 };
      },
      packie: () => {
        const moor = sites.paths.find((p) => p.to === 'moor') ?? sites.paths[1];
        const a = moor.points[Math.floor(moor.points.length * 0.6)];
        const b = moor.points[moor.points.length - 1];
        const wall = spots.wall(a, b);
        if (wall) return wall;
        const at = spots.open(b, 12, 26, 0.8, () => 0);
        return { at, yaw: this.seaward(at) };
      },
      tadhg: () => {
        const at = new THREE.Vector3();
        const yaw = this.beat.way.put(this.beat.from, 1.5, at);
        at.y = world.heightAt(at.x, at.z);
        return { at, yaw };
      },
      sorcha: () => {
        // Room for a boat, up the shore from Nóra and not on top of her.
        const c = sites.landing.position;
        const n = this.list.find((p) => p.id === 'nora')!.position;
        const boat = spots.open(
          c,
          9,
          30,
          3.2,
          (x, z, y) => Math.hypot(x - c.x, z - c.z) * 0.12 + y * 0.2 + Math.max(0, 9 - Math.hypot(x - n.x, z - n.z)) * 4,
        );
        // The boat's side to whoever comes from the landing, and she on that side of it.
        const yaw = Math.atan2(boat.x - c.x, boat.z - c.z);
        return { at: this.beside(boat, yaw, -0.98), yaw, mid: boat };
      },
      grainne: () => {
        const p = sites.pitch!;
        const at = this.beside(p.position, p.yaw, p.length / 2 - 0.35);
        return { at, yaw: p.yaw + Math.PI, mid: at.clone() };
      },
      colm: () => {
        const at = new THREE.Vector3();
        const yaw = spots.ways[0].put(spots.ways[0].length * 0.6, -1.6, at);
        at.y = world.heightAt(at.x, at.z);
        return { at, yaw };
      },
      ingrid: () => {
        const c = sites.launch.position;
        const at = spots.open(c, 7, 22, 0.9, (x, z, y) => (c.y - y) * 0.6 + Math.hypot(x - c.x, z - c.z) * 0.1);
        return { at, yaw: this.seaward(at) + 0.3 };
      },
      delia: () => {
        const c = sites.cottage!;
        const table = spots.open(c.position, 4.6, 9.5, 1.25, (x, z) => {
          // To one side of the yard: the door is behind and people arrive in front.
          const a = Math.abs(wrapAngle(Math.atan2(x - c.position.x, z - c.position.z) - c.yaw));
          return Math.abs(a - 1.2) * 4 + Math.hypot(x - c.position.x, z - c.position.z) * 0.3;
        });
        const yaw = Math.atan2(c.position.x + Math.sin(c.yaw) * 9 - table.x, c.position.z + Math.cos(c.yaw) * 9 - table.z);
        return { at: this.beside(table, yaw, -0.74), yaw, mid: table };
      },
    };
    story.forEach((p, n) => {
      const home = homes[p.id];
      if (!home || (p.haunt === 'pitch' && !sites.pitch) || (p.haunt === 'yard' && !sites.cottage)) return;
      const one = new Islander(p.id, p.comes, n, home());
      if (p.id === 'tadhg') {
        one.way = this.beat.way;
        one.s = one.from = this.beat.from;
        one.far = this.beat.far;
        one.enter('look');
      }
      if (p.id === 'colm') {
        one.way = spots.ways[0];
        one.s = one.way.length * 0.6;
        one.enter('walk');
      }
      this.list.push(one);
      const { mid, yaw } = one.place;
      if (p.id === 'sorcha')
        for (const k of [-1.9, -0.95, 0, 0.95, 1.9])
          this.rounds.push({ x: mid!.x + Math.cos(yaw) * k, z: mid!.z - Math.sin(yaw) * k, r: 0.62, owner: one });
      if (p.id === 'delia') this.rounds.push({ x: mid!.x, z: mid!.z, r: 0.5, owner: one });
      if (p.id === 'nora') this.rounds.push({ x: one.place.at.x, z: one.place.at.z, r: 0.42, owner: one });
    });
    this.everybody.push(...this.list, ...this.guests);
    this.nav.furnish(this.rounds);
  }

  /** Moves something out of people and what belongs to them. */
  part(at: THREE.Vector3, r: number, dt = 1): void {
    const push = (x: number, z: number, room: number) => {
      const dx = at.x - x;
      const dz = at.z - z;
      const d = Math.hypot(dx, dz);
      if (d >= room || d < 1e-3) return;
      const k = Math.min(room - d, dt * 2.4) / d;
      at.x += dx * k;
      at.z += dz * k;
    };
    // Not whoever has her by the arm.
    for (const p of this.everybody)
      if (p.here && p.body && p !== this.minder && Math.abs(at.y - p.position.y) < 1.3) push(p.position.x, p.position.z, r + 0.3);
    for (const c of this.rounds) if ((c.owner.here || c.owner.posted) && !this.abroad) push(c.x, c.z, c.r + r);
  }

  /** On the ground some way ahead of a point. */
  private beside(p: THREE.Vector3, yaw: number, on: number, side = 0): THREE.Vector3 {
    const at = new THREE.Vector3(p.x + Math.sin(yaw) * on + Math.cos(yaw) * side, 0, p.z + Math.cos(yaw) * on - Math.sin(yaw) * side);
    at.y = this.world.heightAt(at.x, at.z);
    return at;
  }

  private seaward(at: THREE.Vector3): number {
    let best = 0;
    let low = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      let h = 0;
      for (const r of [12, 25, 45, 70]) h += this.world.heightAt(at.x + Math.sin(a) * r, at.z + Math.cos(a) * r);
      if (h < low) {
        low = h;
        best = a;
      }
    }
    return best;
  }

  /* ---- what the game asks of them ---- */

  lit(count: number): void {
    const first = this.lamps < 0;
    this.lamps = count;
    if (first) for (const p of this.list) p.here = this.lives(p);
  }
  private all = false;
  /** With `all`, everybody lives on the island, however many lamps are lit. */
  home(all: boolean): void {
    if (all === this.all) return;
    this.all = all;
    if (!this.gone && !this.abroad) for (const p of this.list) p.here = this.lives(p) && p.post?.pose !== 'away';
  }
  private lives(p: Islander<AnyId>): boolean {
    if (!local(p)) return false;
    return this.all || this.lamps >= p.comes;
  }

  /** Delia's table goes in out of a gale, or out of the way of somebody put just where it stands. */
  private crowded(p: Islander): boolean {
    return (
      !!p.parts.table &&
      ((this.last?.storm ?? 0) > 0.6 || this.list.some(({ now }) => now && now.pose !== 'away' && now.at.distanceTo(p.place.mid!) < 1.1))
    );
  }

  private abroad = false;
  /** She has crossed to the mainland, or come back. Over there only those who are put there are to be met. */
  travel(abroad: boolean): void {
    if (abroad === this.abroad) return;
    this.abroad = abroad;
    this.talk(null);
    for (const p of this.everybody) {
      this.settleDown(p, null);
      p.here = !abroad && !this.gone && this.lives(p);
    }
  }

  /** Puts some of them somewhere for a scene, and sends the rest home. Whoever she can see waits until she can't. */
  gather(places: Gathered[] | null, now = false): void {
    for (const p of this.everybody) {
      const g = places?.find((q) => q.id === p.id) ?? null;
      if (!g && !p.post && !p.now) continue;
      if (local(p) && this.asides.has(p)) {
        // Only stopped by the road: they see themselves home, out of her sight.
        if (!g && !now) {
          this.asides.leave();
          continue;
        }
        this.asides.forget(p);
      }
      p.post = g;
      p.wait = 0;
      if (now) this.due(p);
      else this.move(p, 0);
    }
    // A new day, or the end of a scene: they may be found together again.
    if (!places) this.company.afresh();
  }
  /** What two or three of them might be saying to each other by the road she takes. */
  gossip(g: Gossip | null): void {
    this.asides.listen(g);
  }
  aside(): number {
    return this.asides.gap;
  }
  /** She is on her way to this one, who stays where they work until she has been. */
  keep(id: AnyId | null): void {
    const p = id && this.find(id);
    this.company.keep(p && local(p) ? p.id : null);
    if (this.wanted && this.wanted !== p) this.wanted.waits = this.wanted.asked = false;
    this.wanted = p ?? null;
    if (p) p.asked = true;
  }
  private move(p: Islander<AnyId>, dt: number): void {
    if (p.post === p.now || (p.lent && !local(p))) return;
    // Waiting until nobody is looking; but a scene can't wait for ever.
    p.wait += dt;
    const to = p.post;
    const on = p.fled?.then;
    // Only somebody she can see, who is on their feet or can get to them, and is not wanted lying down.
    const walks =
      p.here && !!p.body && !p.seat && !p.lent && !this.abroad && !(to && FOUND.has(to.pose)) && !(p.now && FOUND.has(p.now.pose));
    if (
      p.wait > (!walks ? 9 : p.position.distanceTo(this.ctx.camera.position) > 25 ? WALKS.give : WALKS.beside) ||
      ((!p.here || !this.inView(p.position)) && (to?.pose === 'away' || !this.inView(to ? to.at : p.place.at)))
    )
      this.settleDown(p, to);
    else if (walks && dt > 0 && !p.talking && !(on && on.post === to) && (!p.fled || on)) this.setOut(p, to);
  }
  /** Under her eyes they walk to where they are wanted, or only turn and sit down if they are there already. */
  private setOut(p: Islander<AnyId>, to: Gathered | null): void {
    const away = to?.pose === 'away';
    const at = away || !to ? p.place.at : to.at;
    const off = Math.hypot(at.x - p.position.x, at.z - p.position.z);
    if (off < 0.35 && !away) return this.takeUp(p, to);
    if (local(p)) this.company.drop(p);
    this.stow(p);
    p.greet = p.shock = -1;
    const rise = p.body!.now.hips.y < 0.8 ? 1.1 : 0;
    p.now = { id: p.id, at: p.position.clone(), yaw: p.yaw, pose: 'stand' };
    this.carrying(p);
    p.fled = {
      to: at.clone(),
      flow: this.nav.field(at, this.last?.tide ?? 0),
      done: () => {},
      t: 0,
      off: false,
      pace: WALKS.pace * (1 - 0.3 * p.body!.old),
      then: { post: to, rise },
    };
  }
  /** They are as good as there: the last of it is a step and a turn, and then they sit, or wave, or go back to work. */
  private takeUp(p: Islander<AnyId>, g: Gathered | null): void {
    p.fled = null;
    if (g?.pose === 'away') {
      // At their own door, and in.
      this.settleDown(p, g);
      return;
    }
    p.post = p.now = g;
    p.ways?.reset();
    p.last = g ? g.at : p.place.at;
    this.carrying(p);
    if (g) return;
    p.goal.yaw = p.place.yaw;
    if (p.way) p.s = p.way.nearest(p.position.x, p.position.z).s;
    p.enter(p.id === 'colm' ? 'walk' : p.id === 'tadhg' ? 'look' : 'work');
  }
  /** Puts them where they were told to be, whoever is looking: something else is wanted of them now. */
  private due(p: Islander<AnyId>): void {
    if (p.post !== p.now) this.settleDown(p, p.post);
  }
  private inView(at: THREE.Vector3): boolean {
    const { camera } = this.ctx;
    if (this.last?.cinematic && !this.talker) return false;
    if (at.distanceTo(camera.position) > 110) return false;
    ball.center.copy(at).y += 0.9;
    ball.radius = 1.2;
    return frustum.intersectsSphere(ball);
  }
  private settleDown(p: Islander<AnyId>, g: Gathered | null): void {
    if (local(p)) this.company.drop(p);
    p.post = g;
    p.now = g;
    p.ways?.reset();
    p.greet = p.shock = -1;
    p.fled = p.seat = p.last = null;
    this.stow(p);
    if (p === this.minder) this.minder = null;
    p.cross = p.line = 0;
    const away = g?.pose === 'away';
    if (g) p.here = !away;
    else if (!this.abroad && !this.gone) p.here = this.lives(p);
    if (!away) {
      p.position.copy(g ? g.at : p.place.at);
      p.yaw = p.goal.yaw = g ? g.yaw : p.place.yaw;
      if (!g && p.way) p.s = p.way.nearest(p.position.x, p.position.z).s;
    }
    if (p.body) {
      this.carrying(p);
      p.body.folk.gaze.asleep = g?.pose === 'sleep' ? 1 : 0;
      if (g) {
        this.posture(p, 0);
      } else p.body.want.stand();
      p.body.place(p.position, p.yaw);
    }
    if (!g) p.enter(p.id === 'colm' ? 'walk' : p.id === 'tadhg' ? 'look' : 'work');
  }
  /** Whoever has something on their hands that they would sooner nobody saw. */
  private guilty: { id: AnyId; how: 'in' | 'out'; t: number } | null = null;
  palms(id: AnyId, how: 'in' | 'out' | null): void {
    if (!how)
      for (const s of ['handL', 'handR'])
        this.everybody
          .find((q) => q.id === id)
          ?.body?.folk.rig.get(s)
          .scale.setScalar(1);
    this.guilty = how && { id, how, t: 0 };
  }
  private guilt(p: Islander<AnyId>, dt: number): void {
    const g = this.guilty!;
    const b = p.body!;
    g.t += dt;
    const out = g.how === 'out' ? smooth(0.1, 1.9, g.t) : 0;
    for (const S of [1, -1] as const) {
      // The left one first. He knows which is the bad one.
      const k = g.how === 'out' ? smooth(S > 0 ? 0.1 : 0.9, S > 0 ? 1.3 : 2.3, g.t) : 0;
      const h = b.want.hand(S);
      const lift = Math.sin(k * Math.PI) * 0.05;
      h.at.set((0.185 - 0.055 * k) * S, 0.92 + 0.2 * k + lift, 0.12 + 0.26 * k);
      h.fingers.set(-0.3 * S * (1 - k) + 0.1 * S * k, -0.92 * (1 - k) + 0.05 * k, 0.2 + 0.9 * k).normalize();
      h.palm.set(-0.7 * S * (1 - k), k, -0.6 * (1 - k) + 0.12 * k).normalize();
      h.pole.set(0.85, -0.6, -0.6);
      h.spread(0.1 + 0.75 * k);
    }
    b.want.nod += 0.2 * out;
    b.busyHands = 1;
    b.quick = g.how === 'in' && g.t < 0.5 ? 14 : 9;
  }
  /** No pocket is as deep as a hand is long, so while they are in there is nothing below the cuff. */
  private buried(p: Islander<AnyId>): void {
    const { how, t } = this.guilty!;
    const { rig } = p.body!.folk;
    rig.get('handL').scale.setScalar(how === 'in' ? 0.05 : 0.05 + 0.95 * smooth(0.12, 0.5, t));
    rig.get('handR').scale.setScalar(how === 'in' ? 0.05 : 0.05 + 0.95 * smooth(0.92, 1.3, t));
  }
  private scarfed = false;
  scarf(on: boolean): void {
    this.scarfed = on;
    const o = this.find('grainne')?.parts.scarf;
    if (o) o.visible = on;
  }
  /** What goes with them, and what stays where they work. */
  private carrying(p: Islander<AnyId>): void {
    if (p.parts.scarf) p.parts.scarf.visible = this.scarfed;
    // The post does not go out in this.
    if (p.parts.bag) p.parts.bag.visible = !p.foul;
    // For the boat, and Sorcha has hers on before anybody asks.
    if (p.parts.kapok) p.parts.kapok.visible = !!p.seat || p.id === 'sorcha';
    for (const k of ['needle', 'thread', 'net', 'letter', 'brush', 'ball', 'pot', 'cloth', 'glass', 'book', 'stub'])
      if (p.parts[k]) p.parts[k].visible = !p.posted && !p.out;
    this.bring(p);
    // Hers is only the one Colm brings.
    if (p.id === 'sorcha' && p.parts.letter) p.parts.letter.visible = false;
    // The sergeant's torch is only for the hunt.
    if (p.id === 'sergeant' && p.parts.torch) p.parts.torch.visible = p.lent;
    // A hand that is on somebody's shoulder has no torch in it.
    else if (p.parts.torch) p.parts.torch.visible = p.now?.pose !== 'grip';
  }
  /** What they have in their hands to own up with, and the sergeant his notebook. */
  private bring(p: Islander<AnyId>): void {
    const { cap, root } = p.body!.folk;
    const pose = p.now?.pose;
    const names =
      pose === 'write' ? WRITING : pose === 'confess' ? (BROUGHT[p.id] ?? []) : pose === 'bun' ? EATING : pose === 'leaving' ? PACKED : [];
    for (const k of names) {
      if (!p.parts[k]) {
        if (k === 'cap' && !cap) continue;
        const o = k === 'cap' ? new THREE.Mesh(cap!.geometry, cap!.material) : new THREE.Mesh(this.own(PROPS[k]()), this.wood!);
        o.name = k;
        o.castShadow = o.receiveShadow = this.ctx.quality !== 'low';
        root.add(o);
        p.parts[k] = o;
      }
      p.parts[k].visible = true;
    }
    for (const k of ['cap', 'scones', 'hammer', 'book', 'stub', ...EATING, ...PACKED])
      if (p.parts[k] && !names.includes(k) && (p.id !== 'ingrid' || p.posted)) p.parts[k].visible = false;
    if (cap) cap.visible = !names.includes('cap');
    if (pose === 'write') {
      // Open on the table under his hands.
      const s = 1 / p.body!.scale;
      p.parts.book.position.set(-0.01, 0.73 * s, 0.56 * s);
      p.parts.book.quaternion.identity();
    }
  }
  private seats = new Map<Islander<AnyId>, THREE.Mesh>();
  private seat(p: Islander<AnyId>, wants: boolean): void {
    let o = this.seats.get(p);
    if (!wants) {
      // It stays where it is until they are off it and she has looked away.
      if (o && !this.inView(o.position)) {
        o.removeFromParent();
        o.geometry.dispose();
        this.seats.delete(p);
      }
      return;
    }
    if (!o) {
      o = new THREE.Mesh(things.creepie(), this.wood!);
      o.castShadow = o.receiveShadow = this.ctx.quality !== 'low';
      this.object.add(o);
      this.seats.set(p, o);
    }
    if (p.now) o.position.copy(p.now.at);
    else o.position.copy(p.position);
    o.rotation.y = p.now?.yaw ?? p.yaw;
    o.scale.setScalar(p.body!.stool);
    o.visible = p.body!.folk.root.visible && !things.onDriftLog(this.world.sites.braziers, o.position);
  }

  private blanket: Blanket | null = null;
  /** The one asleep on the ground has a blanket round them. There is only ever one. */
  private wrap(p: Islander<AnyId>, asleep: boolean): void {
    if (p.id !== 'tadhg') return;
    if (!asleep) {
      this.blanket?.dispose();
      this.blanket = null;
      return;
    }
    if (!this.blanket) {
      this.blanket = new Blanket(this.ctx.quality !== 'low');
      this.object.add(this.blanket.mesh);
    }
    this.blanket.lay(p.position, p.yaw, p.body!.scale, this.floor);
    this.blanket.breathe(this.breathing(p));
    this.blanket.mesh.visible = p.body!.folk.root.visible;
  }
  private breathing(p: Islander<AnyId>): number {
    return Math.sin(this.time * 1.15 + p.n);
  }

  /** How somebody who was put here holds themselves. */
  private posture(p: Islander<AnyId>, dt: number): void {
    const b = p.body!;
    const W = b.want;
    const at = p.now!;
    const pose = at.pose;
    W.stand();
    p.goal.yaw = at.yaw;
    p.goal.speed = 0;
    b.kick(1, 0);
    const now = this.time;
    if (pose === 'sit') {
      W.hips.set(0, (0.585 * b.stool) / b.scale, -0.02);
      W.pelvis.set(0.08, 0, 0);
      W.spine.set(0.12, 0, 0);
      W.chest.set(0.08, 0, 0);
      W.knees.set(0.16, 0.2, 1);
      W.footL.set(0.13, 0.15, 0.36);
      W.footR.set(-0.12, 0.12, 0.42);
      const y = W.hips.y - 0.62;
      // Hands in the lap, one in the other; a boy has his elbows on his knees.
      if (p.id === 'tadhg') {
        W.spine.x = 0.3;
        W.chest.x = 0.2;
      }
      W.L.at.set(0.045, 0.715 + y, 0.27);
      W.L.fingers.set(-0.8, -0.1, 0.55);
      W.L.palm.set(0.05, 0.8, -0.5);
      W.R.at.set(-0.03, 0.75 + y, 0.285);
      W.R.fingers.set(0.85, -0.12, 0.45);
      W.R.palm.set(0, -0.9, -0.2);
      for (const S of [1, -1] as const) {
        W.hand(S).pole.set(0.8, -0.8, -0.3);
        W.hand(S).spread(0.55);
      }
      b.busyHands = 1;
      b.look = p.eyes.set(p.position.x + Math.sin(p.yaw) * 1.6, p.position.y + 0.35, p.position.z + Math.cos(p.yaw) * 1.6);
    } else if (pose === 'sleep') {
      // Down on the ground with his knees up and his head gone down on them, over to one side.
      const breath = this.breathing(p);
      W.hips.set(0, 0.17, -0.12);
      W.pelvis.set(0.04, 0, 0.05);
      W.spine.set(0.42 + 0.012 * breath, 0, 0.07);
      W.chest.set(0.4 + 0.016 * breath, 0, 0.06);
      W.footL.set(0.07, 0.1, 0.3);
      W.footR.set(-0.07, 0.05, 0.27);
      W.knees.set(0, 1, 0.5);
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.05 * S, 0.36, 0.17);
        h.fingers.set(-0.9 * S, 0, 0.4);
        h.palm.set(0, 0, -1);
        h.pole.set(0.25, -1, 0);
        h.spread(0.4);
      }
      W.nod = 0.5;
      W.tip = 0.3;
      b.busyHands = 1;
      b.look = null;
      b.quick = 3;
    } else if (pose === 'write') {
      write(p, now);
    } else if (pose === 'doze') {
      doze(p, now, this.last?.snore);
    } else if (pose === 'confess') {
      admit(p, now);
    } else if (pose === 'bun') {
      this.watches(p, now);
      eating(p, now, this.pulse);
      if (!this.pulse.still && this.reveller(p)) this.revel.hear(p, now);
    } else if (pose === 'leaving') {
      laden(p, now);
    } else if (pose === 'grip') {
      grip(
        p,
        now,
        this.everybody.find(
          (q) => q !== p && q.here && q.now?.pose === 'sit' && Math.hypot(q.position.x - p.position.x, q.position.z - p.position.z) < 1,
        ),
      );
    } else if (pose === 'dance') {
      // Heel and toe, on the spot, with the arms left out of it.
      // Not both of them on the same foot, and in time with the tune when there is one.
      const beat = (this.pulse.on > 0.3 ? this.pulse.at : now * 2.05) + p.n;
      const k = beat % 1;
      const S = Math.floor(beat) % 2 ? 1 : -1;
      b.kick(S, Math.sin(Math.PI * k) * (0.45 + 0.3 * pick(p.n, 4)));
      W.hips.y += 0.022 * Math.sin(Math.PI * k) - 0.02;
      W.hips.x = -0.03 * S;
      p.goal.yaw = at.yaw + 0.6 * Math.sin(now * 0.35 + p.n);
      b.glad = 1;
      b.quick = 14;
    } else if (
      local(p) &&
      this.near(p) &&
      this.revel.at(p, now).what === 'own' &&
      keepTime(p.id, b, this.pulse, this.revel.at(p, now).since)
    ) {
      // With the band playing in front of them they are part of it, and part of each other.
      this.watches(p, now);
      this.revel.pose(p, now, this.pulse, false);
    } else if (!local(p)) {
      bearing(p, now);
      if (this.reveller(p)) {
        this.watches(p, now);
        this.revel.pose(p, now, this.pulse);
      }
    } else {
      // Standing about, each in a way of their own.
      const { mood, weight } = b.feeling;
      const moved = !!mood && mood !== 'calm' && mood !== 'warm' && weight > 0.2;
      if (moved) p.ways!.finish();
      p.ways!.pose(W, dt, moved || p.line > 0);
      p.body!.borne = 1;
      hears(W, now, p.n);
      b.busyHands = 1;
      if (this.reveller(p)) {
        this.watches(p, now);
        this.revel.pose(p, now, this.pulse);
      }
    }
  }
  /** Out with the others to hear the players, who are at it or between tunes. */
  private reveller(p: Islander<AnyId>): boolean {
    const pose = p.now?.pose;
    return (pose === 'stand' || pose === 'dance' || pose === 'bun') && p.here && p.line <= 0 && this.playing && this.near(p);
  }

  /** At the players, mostly, and now and then at somebody across the yard, who may be looking back. */
  private watches(p: Islander<AnyId>, now: number): void {
    const b = p.body!;
    const turn = now * 0.21 + p.n * 0.43;
    const spell = Math.floor(turn);
    if (pick(spell, p.n + 21) < 0.4 && turn - spell < 0.55) {
      const o = this.list[Math.floor(pick(spell, p.n + 33) * this.list.length)];
      if (o !== p && o.body && o.here && o.position.distanceTo(p.position) < 9) {
        o.body.folk.rig.get('head').getWorldPosition(p.eyes);
        const a = Math.abs(wrapAngle(Math.atan2(p.eyes.x - p.position.x, p.eyes.z - p.position.z) - p.yaw));
        if (a < 1.3) return void (b.look = p.eyes);
      }
    }
    const yard = this.world.sites.cottage!.position;
    const at = pick(spell, p.n + 9) * 6.28;
    b.look = p.eyes.set(yard.x + Math.sin(at) * 0.8, yard.y + 1.35, yard.z + Math.cos(at) * 0.8);
  }
  /** Near enough to the players to keep time with them. */
  private near(p: Islander<AnyId>): boolean {
    const yard = this.world.sites.cottage?.position;
    return !p.talking && !this.abroad && !!yard && yard.distanceTo(p.position) < 9;
  }

  /** Whoever is speaking just now, out of those she is with; otherwise the one she is talking to. */
  get voice(): AnyId | undefined {
    if (!this.talker) return undefined;
    for (const p of this.everybody) if (p.line > 0 && p !== this.talker && this.within(p)) return p.id;
    return this.talker.id;
  }
  /** Near enough to the one she is talking to to be in it as well. */
  private within(p: Islander<AnyId>): boolean {
    return (
      !!this.talker &&
      p !== this.talker &&
      p.here &&
      !!p.body &&
      p.now?.pose !== 'sleep' &&
      p.position.distanceTo(this.talker.position) < 5.5
    );
  }
  tar(along: number | null): void {
    const p = this.list.find((p) => p.id === 'sorcha');
    if (p) p.along = along;
  }
  talk(id: AnyId | null): void {
    const next = id === null ? null : (this.find(id) ?? null);
    if (next === this.talker) return;
    if (this.talker) {
      this.talker.talking = false;
      this.talker.line = 0;
    }
    this.talker = next;
    if (next) {
      next.talking = true;
      next.greet = -1;
    }
  }
  /** Puts the eyes of whoever she is talking to in `out`; false when it is nobody. */
  facing(out: THREE.Vector3, id?: AnyId): boolean {
    const p = id ? this.find(id) : this.talker;
    const b = p?.here ? p.body : null;
    if (!b) return false;
    eyesOf(b.folk.rig.get('head'), out);
    return true;
  }
  /** They are all somewhere else for now, out in masks, and nobody is at home. */
  hide(on: boolean): void {
    if (on === this.gone) return;
    this.gone = on;
    if (on) {
      this.talk(null);
      this.company.over();
    }
    for (const p of this.list) {
      if (on) {
        p.home = p.here;
        p.here = false;
      } else p.here = !this.abroad && p.home;
    }
  }
  private gone = false;
  /** The player's own words, for whoever is listening to them. */
  hers: Talk | null = null;
  speak(id: AnyId, seconds: number): void {
    const p = this.find(id);
    if (!p) return;
    p.line = seconds;
    p.said = 0;
    p.round++;
  }

  /** Strangers can be borrowed at any time, wherever a scene has left them; the eight only from their own work. */
  borrow(id: AnyId): Borrowed | null {
    const p = this.find(id);
    if (!p || p.lent || p.talking || !this.last) return null;
    this.due(p);
    if (local(p)) {
      // Whoever the story has sent away is free to be found somewhere else, such as in the sea.
      const away = p.now?.pose === 'away';
      if (!away && (!p.here || p.posted)) return null;
      this.company.drop(p);
    }
    if (!p.body) this.make(p);
    if (p.foul !== this.rough(p)) this.change(p);
    const { folk, scale } = p.body!;
    p.lent = p.here = true;
    folk.gaze.asleep = 0;
    p.greet = -1;
    p.line = 0;
    for (const toe of ['toeL', 'toeR']) folk.rig.get(toe).rotation.x = 0;
    const things = Object.values(p.parts);
    for (const o of things) o.visible = o.name === 'torch' || o.name === 'kapok';
    let time = 0;
    const mien = new Mien();
    folk.rig.get('head').userData.mien = mien;
    const lips = folk.mouth.morphTargetInfluences!;
    const brows = folk.brows.morphTargetInfluences!;
    return {
      rig: folk.rig,
      tall: scale,
      stand: (at, yaw, dt) => {
        time += dt;
        folk.root.visible = true;
        folk.root.position.copy(at);
        folk.root.rotation.y = p.yaw = yaw;
        p.position.copy(at);
        p.words.step(dt);
        const { round, wide, on, stress } = p.words;
        const F = p.body!.feeling;
        this.feels(p, dt);
        F.step(dt, stress);
        folk.gaze.haste = F.haste;
        const open = Math.max(p.words.open, F.weight * F.now.open);
        const glad = F.smile(mien.glad);
        folk.gaze.lid = F.weight * F.now.lid;
        folk.gaze.narrow = F.weight * F.now.squint;
        folk.gaze.update(dt, time + p.n * 7.3, mien.left + 0.6 * F.left, mien.down + 0.6 * F.below, glad);
        F.wear(folk.feel, Math.max(open, mien.open));
        lips[0] = damp(lips[0], 0.75 * glad ** 1.7 * (1 - 0.6 * mien.open) + 0.4 * wide, on ? 20 : 8, dt);
        lips[1] = damp(lips[1], Math.max(mien.open, open * (1 - round)), on ? 40 : 14, dt);
        lips[2] = damp(lips[2], open * round, 24, dt);
        brows[0] = damp(brows[0], clamp(mien.brow + F.lift), 11, dt);
        brows[1] = damp(brows[1], Math.max(mien.frown, F.knit), 8, dt);
        folk.hair.time.value = time;
      },
      back: () => {
        p.lent = false;
        for (const o of things) o.visible = o.name !== 'kapok';
        this.carrying(p);
        p.here = (local(p) || !!p.now) && p.now?.pose !== 'away';
        p.position.copy(p.now?.at ?? p.place.at);
        p.yaw = p.now?.yaw ?? p.place.yaw;
        p.body!.place(p.position, p.yaw);
        p.enter('work');
      },
    };
  }

  race(to: THREE.Vector3, done: () => void): void {
    const p = this.list.find((o) => o.id === 'tadhg');
    if (!p) return done();
    this.company.drop(p);
    this.contest = { to: to.clone(), flow: this.nav.field(to, this.last?.tide ?? 0), done, t: 0, off: false };
    p.astray = true;
    p.course = this.contest;
    p.enter('ready');
  }
  private running(dt: number): void {
    const r = this.contest;
    if (!r) return;
    const p = this.list.find((o) => o.id === 'tadhg')!;
    r.t += dt;
    const known = this.nav.prepare(6000);
    if (known && !r.flow.finished) r.flow.grow(4000);
    if (!r.off && r.t > 1.7 && (r.flow.finished || r.flow.from(p.position.x, p.position.z) < Infinity)) {
      r.off = true;
      p.enter('race');
      this.dog.race(r.flow, r.to, p.position);
    }
    if (r.off && p.state !== 'race') {
      if (this.dog.home || p.t > 6) this.finish();
    } else if (r.t > 200) this.finish();
  }
  private finish(): void {
    const r = this.contest!;
    this.contest = null;
    this.dog.stop();
    r.done();
  }

  /** Each thing is made once, by whoever takes it out first, and handed on. */
  private props = new Map<Exhibit, Prop[] | null>();
  /** The thing itself in their hands, held out to be seen, for as long as it is talked about. Null puts it away. */
  show(id: AnyId, what: Exhibit | null): void {
    const p = this.find(id);
    if (!p?.body || p.lent) return;
    if (!what) return p.shown?.end();
    if (p.shown?.what === what) return p.shown.again();
    if (!this.props.has(what)) this.props.set(what, propsFor(what, this.own, this.ctx.quality !== 'low'));
    const props = this.props.get(what);
    if (!props) return p.shown?.end();
    // It may still be in somebody else's hand.
    for (const q of this.everybody) if (q === p || q.shown?.what === what) this.stow(q);
    p.shown = new Showing(what, props, p);
  }
  private stow(p: Islander<AnyId>): void {
    p.shown?.drop();
    p.shown = null;
  }

  /** Over whatever else they are doing, until something else is felt, or the talk has been over for a while. */
  feel(id: AnyId, mood: Mood, strength = 1): void {
    const p = this.find(id);
    if (!p) return;
    p.felt = mood;
    p.keenly = strength;
    p.lasts = 10;
  }
  private feels(p: Islander<AnyId>, dt: number): void {
    if (p.talking || p.line > 0 || p.seat || this.within(p)) p.lasts = Math.max(p.lasts, 10);
    else if ((p.lasts -= dt) < 0) p.felt = null;
    const F = p.body!.feeling;
    if (F.acting) {
      if (p.lasts < 10) F.act(null);
      const { x, z } = this.ctx.camera.position;
      F.lens = wrapAngle(Math.atan2(x - p.position.x, z - p.position.z) - Math.atan2(p.eyes.x - p.position.x, p.eyes.z - p.position.z));
    }
    if (p.felt) F.set(p.felt, p.keenly);
    else if ((p.fled && !p.fled.pace) || p.shock >= 0) F.set('afraid', p.fled ? 1 : 0.8);
    else F.set(null);
  }

  /** They say it, and everybody who is in on it hears it. */
  private act(who: AnyId, text: string, rnd: () => number): void {
    const p = this.find(who);
    if (!p) return;
    const score = scoreOf(text);
    p.words.start(who, text, rnd, score?.still ? 0 : LIVELY[who]);
    p.body?.feeling.act(score, lasting(text));
    this.hears(text, p);
  }
  /** What is said, by her or by `from`, as it is taken by whoever is listening. */
  hears(text: string, from?: Islander<AnyId>): void {
    const by = heardBy(text);
    for (const p of this.everybody) {
      if (p === from || !p.body) continue;
      const score = by?.[p.id];
      if (score) p.body.feeling.act(score, lasting(text));
      else p.body.feeling.listen();
    }
  }

  /** A step back and a turned head, from somebody who has been named. */
  flinch(id: AnyId): void {
    const p = this.find(id);
    if (p?.body && p.here && !p.lent) p.shock = 0;
  }
  /** How much of a step back they can take before they are standing on somebody, 0..1. */
  private behind(p: Islander<AnyId>): number {
    const [s, c] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    let room = 1;
    for (const q of this.everybody) {
      if (q === p || !q.here) continue;
      const [x, z] = [q.position.x - p.position.x, q.position.z - p.position.z];
      const back = x * s + z * c;
      if (back > -0.1 && back < 1.3 && Math.abs(x * c - z * s) < 0.55) room = Math.min(room, clamp((back - 0.7) / 0.3));
    }
    return room;
  }

  /** Off as fast as they can go to `to`. What it gives back is true once they are there, or can't get any nearer. */
  flee(id: AnyId, to: THREE.Vector3): () => boolean {
    const p = this.find(id);
    if (!p || p.lent) return () => true;
    this.due(p);
    p.here = true;
    if (local(p)) this.company.drop(p);
    p.greet = p.shock = -1;
    p.fled = { to: to.clone(), flow: this.nav.field(to, this.last?.tide ?? 0), done: () => {}, t: 0, off: false };
    const run = p.fled;
    return () => p.fled !== run;
  }
  /** At a walk, in whatever pose they were put there with, and with what they hold. */
  stroll(id: AnyId, to: THREE.Vector3 | null, pace = 0.8): () => boolean {
    const p = this.find(id);
    if (!p || p.lent) return () => true;
    if (!to) {
      if (p.fled?.pace) this.arrive(p);
      return () => true;
    }
    this.due(p);
    p.here = true;
    if (local(p)) this.company.drop(p);
    p.greet = -1;
    const walk: Race = { to: to.clone(), flow: this.nav.field(to, this.last?.tide ?? 0), done: () => {}, t: 0, off: false, pace };
    p.fled = walk;
    return () => p.fled !== walk;
  }
  /** They stand where they have got to until they are put somewhere else. */
  private arrive(p: Islander<AnyId>): void {
    const then = p.fled?.then;
    if (then) return this.takeUp(p, then.post);
    const pose = (p.fled?.pace && p.now?.pose) || 'stand';
    p.fled = null;
    p.post = p.now = { id: p.id, at: p.position.clone(), yaw: p.yaw, pose };
  }
  private run(p: Islander<AnyId>, dt: number): void {
    const r = p.fled!;
    r.t += dt;
    if (this.nav.prepare(6000) && !r.flow.finished) r.flow.grow(4000);
    const left = Math.hypot(r.to.x - p.position.x, r.to.z - p.position.z);
    if (left < (r.pace ? 0.2 : 0.5) || r.t > (r.pace ? 200 / r.pace : 45)) {
      this.arrive(p);
      r.done();
      return;
    }
    // Straight there until the way is known, and at the end of it.
    if (left < (r.then ? 1.5 : 6) || !r.flow.along(p.position.x, p.position.z, 5, v)) v.copy(r.to);
    const b = p.body!;
    if (r.pace) {
      if (r.then && r.t < r.then.rise) return;
      if (!p.talking) this.saunter(p, v, left, r.pace);
      return;
    }
    b.want.stand();
    b.busyHands = 0;
    b.look = null;
    b.glad = 0;
    b.brow = 0.6;
    b.mouth = Math.max(b.mouth, 0.35 + 0.15 * Math.sin(this.time * 9));
    // Looks back over his shoulder now and then, for as long as there is anybody behind him.
    b.want.shake = 0.75 * smooth(0.7, 0.85, Math.sin(r.t * 1.9));
    const G = p.goal;
    G.yaw = Math.atan2(v.x - p.position.x, v.z - p.position.z);
    G.turn = 7;
    G.speed = left < 1.6 ? 2.2 : p.id === 'condy' ? 4.1 : 4.8;
  }

  /** On towards `at` with `left` metres still to go, in no hurry, looking about. */
  private saunter(p: Islander<AnyId>, at: THREE.Vector3, left: number, pace: number): void {
    const G = p.goal;
    G.yaw = Math.atan2(at.x - p.position.x, at.z - p.position.z);
    G.turn = 4;
    G.most = 3 - p.body!.old;
    // Whatever their hands were at when they stood, they walk as they walk.
    if ((p.now?.pose ?? 'stand') === 'stand' && !p.shown) {
      p.ways?.finish();
      if (!p.ways?.out) p.body!.busyHands = 0;
    }
    // Turned most of the way before he sets off, and slower for the last of it.
    const off = Math.abs(wrapAngle(G.yaw - p.yaw));
    G.speed = off > 0.9 ? 0 : Math.min(pace, 0.4 + 1.1 * left);
    const side = 0.55 * Math.sin(this.time * 0.37 + p.n) * smooth(0.4, 0.9, Math.sin(this.time * 0.21 + p.n));
    p.body!.look = p.eyes.set(p.position.x + Math.sin(p.yaw + side) * 6, p.position.y + 1.1, p.position.z + Math.cos(p.yaw + side) * 6);
  }

  /** Sits them in something that moves, on a seat `at` in its own space, facing its bow. Null lets them out. */
  aboard(id: AnyId, boat: THREE.Object3D | null, at?: THREE.Vector3, hold: 'knee' | 'rail' | 'oar' | 'coat' = 'knee'): void {
    const p = this.find(id);
    if (!p || p.lent) return;
    this.due(p);
    p.seat = boat;
    p.hold = hold;
    p.fled = null;
    if (!boat) {
      p.body?.place(p.position, p.yaw);
      return;
    }
    // The middle thwart of Condy's own boat, unless told otherwise.
    p.thwart.copy(at ?? THWART);
    p.here = true;
    boat.getWorldPosition(p.position);
    p.post = p.now = { id: p.id, at: p.position, yaw: 0, pose: 'stand' };
    // Brush and letter stay on the shore.
    if (p.body) this.carrying(p);
  }

  private minder: Islander<AnyId> | null = null;
  private readonly trod = new THREE.Vector3();
  /** One of them walks at her right side with a hand on her arm, wherever she goes, until null. Then they stay where they are. */
  escort(id: AnyId | null): void {
    const was = this.minder;
    const p = id === null ? null : (this.find(id) ?? null);
    if (p === was) return;
    if (was) was.post = was.now = { id: was.id, at: was.position.clone(), yaw: was.yaw, pose: 'stand' };
    this.minder = p && !p.lent ? p : null;
    if (!this.minder || !this.last) return;
    const her = this.last.player;
    this.due(p!);
    this.minder = p;
    p!.here = true;
    p!.fled = null;
    if (p!.position.distanceTo(her.position) > 4) {
      p!.position.copy(this.beside(her.position, her.yaw, -0.1, -0.5));
      p!.yaw = her.yaw;
      p!.body?.place(p!.position, her.yaw);
    }
    p!.post = p!.now = { id: p!.id, at: p!.position, yaw: her.yaw, pose: 'stand' };
  }
  private walkWith(p: Islander<AnyId>, dt: number, st: GameState): void {
    const { position: her, yaw } = st.player;
    const b = p.body!;
    const W = b.want;
    // Half a pace behind her shoulder.
    this.trod.set(her.x - Math.cos(yaw) * 0.5 - Math.sin(yaw) * 0.1, 0, her.z + Math.sin(yaw) * 0.5 - Math.cos(yaw) * 0.1);
    v.copy(p.position);
    const k = 1 - Math.exp(-11 * dt);
    p.position.x += (this.trod.x - p.position.x) * k;
    p.position.z += (this.trod.z - p.position.z) * k;
    const went = ((p.position.x - v.x) * Math.sin(p.yaw) + (p.position.z - v.z) * Math.cos(p.yaw)) / Math.max(dt, 1e-4);
    p.goal.speed = Math.max(0, went);
    p.goal.yaw = yaw;
    p.goal.turn = 9;
    // His left hand round her right arm, above the elbow.
    const s = 1 / b.scale;
    const { L } = W;
    L.at.set(0.29 * s, 1.17 * s, 0.13);
    L.fingers.set(0.75, -0.1, 0.55);
    L.palm.set(0.35, -0.35, -0.85);
    L.pole.set(0.35, -1, -0.5);
    L.spread(0.25);
    b.busyHands = 1;
    if (!p.talking) b.look = p.eyes.set(her.x + Math.sin(yaw) * 5, her.y + 1.2, her.z + Math.cos(yaw) * 5);
  }

  /** A ewe with a black face and a bad attitude. */
  readonly ewe = {
    position: new THREE.Vector3(),
    on: false,
    led: false,
    yaw: 0,
    speed: 0,
    t: 0,
    stray: (at: THREE.Vector3 | null, yaw?: number): void => {
      const e = this.ewe;
      e.on = !!at;
      e.led = false;
      e.speed = 0;
      if (!at) return void this.stray?.clear();
      e.position.copy(at);
      if (yaw !== undefined) e.yaw = yaw;
    },
    lead: (on: boolean): void => {
      this.ewe.led = on;
    },
  };
  private flock(dt: number, st: GameState): void {
    const e = this.ewe;
    if (!e.on) return void this.stray?.update(dt, st);
    if (!this.stray) this.object.add((this.stray = new Flock(this.ctx, this.world, this.ctx.rng('stray-ewe'))).mesh);
    e.t += dt;
    const dx = this.dog.position.x - e.position.x;
    const dz = this.dog.position.z - e.position.z;
    const gap = Math.hypot(dx, dz);
    let want = 0;
    if (e.led && gap > 2.4) {
      // After the dog, at her own pace, with a stop every so often to show that it was her idea.
      const sulk = e.t % 17 > 15.4 && gap < 9;
      want = sulk ? 0 : clamp((gap - 1.8) * 0.9, 0.5, 4.6);
      if (gap > 5 && this.nav.round(e.position.x, e.position.z, this.dog.position.x, this.dog.position.z, 4, v2)) {
        e.yaw = Math.atan2(v2.x - e.position.x, v2.z - e.position.z);
      } else e.yaw = Math.atan2(dx, dz);
    }
    e.speed = damp(e.speed, want, 3, dt);
    e.position.x += Math.sin(e.yaw) * e.speed * dt;
    e.position.z += Math.cos(e.yaw) * e.speed * dt;
    e.position.y = this.world.heightAt(e.position.x, e.position.z);
    this.stray.set(0, e.position.x, e.position.z, e.yaw, e.speed, e.led && gap < 7 ? 0 : 0.9);
    this.stray.update(dt, st);
  }

  /* ---- making them ---- */

  private own = <T extends { dispose(): void }>(t: T): T => (this.trash.push(t), t);

  /** All of Saturday outdoors they are dressed for the storm, and no longer once they are together by the fire. */
  private rough(p: Islander<AnyId>): boolean {
    const st = this.last;
    return !!st?.week && st.weekDay === 6 && dressesForStorm(p.id) && !(this.sheltered && this.byTheFire(p));
  }
  private sheltered = false;
  private byTheFire(p: Islander<AnyId>): boolean {
    const yard = this.world.sites.cottage?.position;
    return !!yard && !!p.post && p.post.pose !== 'away' && Math.hypot(p.post.at.x - yard.x, p.post.at.z - yard.z) < 9;
  }
  /** Their other clothes, cut before they are wanted. */
  private cutSpare(p: Islander<AnyId>): void {
    const { body, parts, foul } = p;
    p.foul = !foul;
    p.spare = this.cut(p);
    p.spare.body.folk.root.visible = false;
    p.foul = foul;
    p.body = body;
    p.parts = parts;
  }
  private change(p: Islander<AnyId>): void {
    const to = p.spare;
    if (!to || !p.body) return;
    const { body, parts } = p;
    const { visible } = body.folk.root;
    body.folk.root.visible = false;
    p.spare = { body, parts, trash: p.cloth };
    p.cloth = to.trash;
    p.body = to.body;
    p.parts = to.parts;
    p.foul = !p.foul;
    p.body.want.ease(body.want, 1);
    p.body.want.easeHands(body.want, 1);
    p.body.look = body.look;
    p.body.folk.root.visible = visible;
    this.start(p);
  }
  /** Seconds till the next of them is dressed. */
  private hanger = 0;
  /**
   * Saturday's clothes and the ones for afterwards are cut while the day's card is up, one at a time, and put on where nobody
   * sees it done. By Sunday there is only one set again.
   */
  private wardrobe(dt: number, st: GameState): void {
    const storm = !!st.week && st.weekDay === 6;
    this.sheltered = storm && this.list.filter((p) => this.byTheFire(p)).length > 2;
    this.hanger -= dt;
    for (const p of this.everybody) {
      if (!dressesForStorm(p.id) || p.lent || p.boat) continue;
      if (p.body && p.foul !== this.rough(p) && p.spare && (!p.body.folk.root.visible || !this.inView(p.position))) this.change(p);
      if (!storm && p.spare && !p.foul) {
        p.spare.body.folk.root.removeFromParent();
        for (const t of p.spare.trash) t.dispose();
        p.spare = null;
      }
      if (this.hanger > 0 || !local(p)) continue;
      // Whoever still has the wrong things on needs the right ones first, on whichever day that is.
      const wrong = p.body && p.foul !== this.rough(p);
      if (!p.spare && (storm ? !p.body || !p.foul || BY_THE_FIRE.includes(p.id) : wrong)) {
        if (p.body) this.cutSpare(p);
        else this.make(p);
        this.hanger = 0.12;
      }
    }
  }

  private lookOf(p: Islander<AnyId>) {
    if (p.foul) return inOilskins(p.id);
    if (!local(p)) return STRANGERS[p.id as GuestId];
    return this.last?.christmas ? dressed(p.id, LOOKS[p.id], !!this.last.wrenDay) : LOOKS[p.id];
  }
  private make(p: Islander<AnyId>): void {
    p.foul = this.rough(p);
    p.cloth = this.cut(p).trash;
    p.body!.folk.root.visible = p.here;
    this.start(p);
  }
  /** A body in the clothes that `p.foul` says, with everything they carry. Leaves them in it. */
  private cut(p: Islander<AnyId>): Outfit {
    const look = this.lookOf(p);
    const trash: { dispose(): void }[] = [];
    const own = <T extends { dispose(): void }>(t: T): T => (trash.push(t), t);
    // What stands about the place is not put there twice.
    const about = p.parts;
    p.parts = {};
    for (const k in about) if (about[k].parent === this.object) p.parts[k] = about[k];
    const folk = this.shop.make(look, own);
    const body = new Body(folk, look.scale, this.floor, p.n * 0.37 + 0.21);
    body.brimmed = !!look.face?.brim || look.cap !== undefined;
    body.covered = look.hair?.capped || look.hat ? 0.45 : 1;
    body.old = smooth(0.5, 1, look.face?.bones?.age ?? 0);
    if (local(p)) body.gait = GAITS[p.id];
    if (p.id === 'tadhg') folk.rig.get('head').scale.setScalar(1.17);
    p.body = body;
    if (local(p)) p.ways ??= new Ways(p.id, p.n);
    this.wood ??= this.own(settle(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })));
    const solid = this.ctx.quality !== 'low';
    const thing = (name: string, g: THREE.BufferGeometry, m: THREE.Material, on: THREE.Object3D) => {
      if (on === this.object && p.parts[name]) {
        g.dispose();
        return p.parts[name] as THREE.Mesh;
      }
      const o = new THREE.Mesh(on === this.object ? this.own(g) : own(g), m);
      o.name = name;
      o.castShadow = o.receiveShadow = solid;
      on.add(o);
      // Not the net: what is printed on it would slide about.
      if (!g.attributes.uv && name !== 'kapok') thinned(o);
      p.parts[name] = o;
      return o;
    };
    if (p.id === 'nora') {
      const seat = thing('seat', things.fishBox(), this.wood, this.object);
      seat.position.copy(p.place.at);
      seat.rotation.y = p.place.yaw;
      const mesh = things.net((m) => settle(m));
      const spread = thing('net', mesh.geometry, this.own(mesh.material), this.object);
      spread.position.copy(p.place.at);
      spread.rotation.y = p.place.yaw;
      spread.scale.setScalar(look.scale);
      thing('needle', things.needle(), this.wood, folk.root);
      thing('thread', things.thread(), this.wood, folk.root).visible = false;
      thing('hank', things.hank(), this.wood, folk.root).visible = false;
      const tray = thing('tray', things.fishTray(), this.wood, this.object);
      const top = thing('top', things.oneFish(), this.wood, this.object);
      const a = p.place.yaw + 1.9;
      tray.position.set(p.place.at.x + Math.sin(a) * 0.82, 0, p.place.at.z + Math.cos(a) * 0.82);
      tray.position.y = this.world.heightAt(tray.position.x, tray.position.z);
      tray.rotation.y = p.place.yaw + 0.3;
      top.position.copy(tray.position).y += 0.17;
      top.rotation.y = tray.rotation.y + 0.5;
    }
    const stand = (name: string, g: THREE.BufferGeometry, at: THREE.Vector3, yaw: number) => {
      const o = thing(name, g, name === 'boat' ? this.own(upturned()) : this.wood!, this.object);
      o.position.copy(at);
      o.rotation.y = yaw;
    };
    const hold = (name: string, g: THREE.BufferGeometry) => thing(name, g, this.wood!, folk.root);
    /** Hung on a bone, but modelled where it is when they stand at rest. */
    const worn = (name: string, g: THREE.BufferGeometry, bone: string, x = 0, y = 0, z = 0) => {
      const o = thing(name, g, this.wood!, folk.rig.get(bone));
      o.position.set(x, y, z).sub(folk.rig.rest[folk.rig.id(bone)]);
      return o;
    };
    if (p.id === 'sorcha') {
      stand('boat', things.currach(), p.place.mid!, p.place.yaw);
      hold('brush', things.brush());
      hold('letter', things.letter()).visible = false;
    } else if (p.id === 'tadhg') {
      thing('beetle', things.beetle(), this.wood, this.object).visible = false;
    } else if (p.id === 'packie') {
      this.leans(p);
    } else if (p.id === 'grainne') {
      hold('ball', things.football());
      worn('scarf', things.goodScarf(), 'chest');
    } else if (p.id === 'colm') {
      worn('bag', things.satchel(), 'chest');
      hold('letter', things.letter());
    } else if (p.id === 'ingrid') {
      worn('glass', things.binoculars(), 'head', 0, 1.588, 0.135);
      const slung = worn('slung', things.binoculars(), 'chest', 0, 1.2, 0.155);
      slung.rotation.set(1.45, 0, 0);
      hold('book', things.notebook());
      hold('stub', things.pencilStub());
    } else if (p.id === 'delia') {
      stand('table', things.teaTable(), p.place.mid!, p.place.yaw);
      hold('pot', things.teapot());
      hold('cloth', things.cloth()).visible = false;
      // Where the pot stands while her hands are full of something else.
      {
        const { mid, yaw } = p.place;
        const a = yaw - 0.127;
        const at = new THREE.Vector3(mid!.x + Math.sin(a) * 0.25, mid!.y + 0.735, mid!.z + Math.cos(a) * 0.25);
        stand('spare', things.teapot(), at, a + 0.6);
      }
    }
    if (p.id === 'manus') worn('whistle', things.whistle(), 'chest');
    if (p.id === 'sergeant' || p.id.startsWith('garda')) thing('torch', things.torch(), this.wood, folk.rig.get('handR'));
    if (p.id === 'delia' || (local(p) && GUESTS.includes(p.id))) hold('cup', things.teacup()).visible = false;
    if (p.foul) {
      const { x, y, z } = folk.rig.rest[folk.rig.id('chest')];
      const vest = thing('kapok', kapok(look.girth), this.wood, folk.rig.get('chest'));
      vest.position.set(-x, -y, -z);
      vest.visible = false;
    }
    this.object.add(folk.root);
    return { body, parts: p.parts, trash };
  }
  /** Into it, wherever they are and whatever they are doing. */
  private start(p: Islander<AnyId>): void {
    const body = p.body!;
    this.carrying(p);
    body.folk.gaze.asleep = p.now?.pose === 'sleep' ? 1 : 0;
    this.habit(p, 0.01, this.last!, this.time);
    body.place(p.position, p.yaw);
  }
  /** Finds the two stones of the wall that his hands can lie on. */
  private leans(p: Islander<AnyId>): void {
    const { at, yaw, top } = p.place;
    if (top === undefined || !this.world.object) return;
    const scale = p.body!.scale;
    const [s, c] = [Math.sin(yaw) * scale, Math.cos(yaw) * scale];
    const tries = [0.06, 0.13, 0.2, 0.27].flatMap((x) => [0.34, 0.42, 0.48, 0.54, 0.6].map((z) => ({ x, z })));
    for (const S of [1, -1] as const) {
      const spots = tries.flatMap(({ x, z }) =>
        [-0.05, 0.05].map((e) => ({ x: at.x + c * x * S + s * (z + e), z: at.z - s * x * S + c * (z + e) })),
      );
      const y = drawnTops(this.world.object, spots, at.y + 0.6, at.y + 1.25);
      let least = Infinity;
      tries.forEach((t, i) => {
        const high = (Math.max(y[2 * i], y[2 * i + 1]) - at.y) / scale;
        // Level under the palm, at the height of his elbow, and not too far out.
        const cost = Math.abs(high - 0.98) * 2 + Math.abs(y[2 * i] - y[2 * i + 1]) * 3 + Math.abs(t.x - 0.13) + Math.abs(t.z - 0.44);
        if (!(cost < least)) return;
        least = cost;
        (p.stones ??= {})[S > 0 ? 'L' : 'R'] = new THREE.Vector3(t.x * S, high, t.z);
      });
    }
  }
  private last: GameState | null = null;
  private fallen: Fallen | null = null;
  /** A place for a dog beside whoever is lying there: along by his legs, facing up towards his chest, on the side that is open. */
  bedside(at: THREE.Vector3, from: THREE.Vector3): { at: THREE.Vector3; yaw: number; him: THREE.Vector3 } | null {
    const p = this.everybody.find((q) => q.now?.pose === 'lie' && Math.hypot(q.now.at.x - at.x, q.now.at.z - at.z) < 2.5);
    if (!p) return null;
    const { at: mid, yaw } = p.now!;
    let best: { at: THREE.Vector3; yaw: number; him: THREE.Vector3 } | null = null;
    let least = Infinity;
    for (const side of [1, -1]) {
      const spot = this.beside(mid, yaw, 0.5, 0.78 * side);
      const shut = this.world.colliders.some((c) => insideCollider(c, spot.x, spot.z, 0.35));
      // His left, for choice: that is the hand with the paper in it, and the side away from the wall.
      const cost = (shut ? 100 : 0) + (side < 0 ? 3 : 0) + spot.distanceTo(from) * 0.1 + Math.abs(spot.y - mid.y) * 4;
      if (cost >= least) continue;
      least = cost;
      best = { at: spot, yaw: yaw + Math.PI + 0.38 * side, him: this.beside(mid, yaw, -0.1, 0.25 * side) };
    }
    return best;
  }
  /** Manus has a second body, for where he is found. True when it has just been made. */
  private lying(p: Islander<AnyId>, eye: number, busy: boolean): boolean {
    if (p.id !== 'manus') return false;
    const here = p.now?.pose === 'lie' && p.here && !p.lent && eye < SEEN;
    let made = false;
    if (here && !this.fallen && !busy) {
      this.fallen = new Fallen(STRANGERS.manus, this.shop, this.own);
      this.object.add(this.fallen.object);
      made = true;
    }
    if (!this.fallen) return made;
    this.fallen.object.visible = here;
    if (!here) return made;
    if (p.body) p.body.folk.root.visible = false;
    this.fallen.place(p.now!.at, p.now!.yaw, STRANGERS.manus.scale, (x, z) => this.world.heightAt(x, z));
    return made;
  }

  /* ---- their days ---- */

  private habit(p: Islander<AnyId>, dt: number, st: GameState, now: number): void {
    const b = p.body!;
    b.want.stand();
    b.look = null;
    b.busyHands = 0;
    b.quick = 5;
    b.glad = 0.4;
    b.close = false;
    b.mirth = 0;
    p.mum = 0;
    b.brow = b.frown = 0;
    p.goal.speed = 0;
    p.goal.turn = 5;
    // Nobody whips round on the spot. Only a runner turns as fast as that, or whoever has a hold of her.
    p.goal.most = b.speed > 1.9 || p === this.minder ? 7 : 3 - 0.8 * b.old;
    const { beetle } = p.parts;
    if (beetle) beetle.visible = false;
    if (p.posted) this.posture(p, dt);
    else if (!local(p)) bearing(p, now);
    else if (p.visit) this.company.pose(p, dt, st);
    else HABITS[p.id](p, dt, st, now);
    if (beetle?.visible) beetle.position.y = this.world.heightAt(beetle.position.x, beetle.position.z);
    if (p.now?.pose === 'sleep') b.glad = 0;
    else if ((p.talking || this.within(p)) && p.state !== 'race') this.converse(p, dt, st);
    else if (p.cross > 0) this.shake(p, dt);
    else if (p.now?.pose === 'wave') wave(p, st, now + pick(p.n, 43) * 3);
    else if (p.greet >= 0 && ((p.now && FULL.has(p.now.pose)) || p.parts.pot?.visible)) {
      // Both hands are taken, or there is a pot of hot tea in one of them, so it is a nod.
      head(st, p.eyes);
      b.look = p.eyes;
      b.want.nod += 0.2 * smooth(0.4, 0.7, p.greet) * smooth(1.3, 0.9, p.greet);
      b.brow = 0.5 * smooth(0.2, 0.5, p.greet) * smooth(1.6, 1, p.greet);
      b.glad = 0.7;
    } else if (p.greet >= 0) wave(p, st);
    else {
      this.meet(p, dt, now);
      if (p.passing) this.pass(p);
      else if (this.circle.has(p) && !(p.heed > 0 && p.heed < 1.3 && this.circle.spare(p))) this.circle.pose(p as Islander, dt, now);
      else if (p.heed > 0) this.heed(p, st);
    }
    if (local(p) && p.visit) this.company.hands(p);
    if (p.posted || p.talking || this.within(p)) heart(p, now);
    if (p.shown && !p.shown.pose(dt, now)) this.stow(p);
    // An empty left hand would hang inside his bag; it lies along the top of it.
    if (p.id === 'colm' && b.speed < 0.2 && b.want.hips.y > 0.7 && b.want.L.at.y < 0.85) onBag(b);
    const { words } = p;
    if (p.line <= 0 && !p.talking && p.visit?.speaking !== p && this.circle.speaking !== p) words.stop();
    words.step(dt);
    b.mouth = Math.max(words.open, p.mum);
    b.round = words.round;
    b.wide = words.wide;
    b.stress = words.stress;
    b.talks = p.line > 0;
    if (words.paused && pick(p.round, Math.floor(p.said * 10)) < 0.7) b.folk.gaze.blink();
    if (p.line > 0) {
      p.line -= dt;
      p.said += dt;
    }
  }

  /** Two of them in boats of their own, against her. */
  readonly crews = {
    set: (i: 0 | 1 | GuestId, boat: Afloat): void => {
      const p = this.find(i === 0 ? 'sorcha' : i === 1 ? 'colm' : i);
      if (!p) return;
      if (!p.body) this.make(p);
      p.body!.result = 0;
      if (p.boat) return void (p.boat = boat);
      if (local(p)) this.company.drop(p);
      p.home = p.here;
      p.boat = boat;
      p.here = false;
      p.talking = false;
      p.greet = -1;
      p.line = p.cross = 0;
      p.body!.folk.root.visible = true;
      // What was in their hands stays ashore.
      p.ashore = HANDS.map(([k]) => p.parts[k]).filter((o) => o?.visible);
      for (const o of p.ashore) o.visible = false;
    },
    clear: (): void => {
      for (const p of this.everybody) {
        if (!p.boat) continue;
        p.boat = null;
        for (const o of p.ashore) o.visible = true;
        p.here = p.home;
        p.position.copy(p.now?.at ?? p.place.at);
        if (p.way) p.way.put(p.s, -1.6, p.position);
        p.position.y = this.world.heightAt(p.position.x, p.position.z);
        p.body!.folk.root.visible = false;
        p.body!.place(p.position, p.yaw);
        p.enter(p.id === 'colm' ? 'walk' : 'work');
      }
    },
  };
  /** She is over the line. The crew that is ahead of the other has beaten it, and her too unless she `won`. */
  private rowed(won: boolean, her: THREE.Vector3): void {
    const out: Islander<AnyId>[] = this.everybody.filter((p) => p.boat);
    // Whoever beat her has gone on past.
    const gone = (p: Islander<AnyId>) => {
      const { position: a, yaw } = p.boat!;
      return (a.x - her.x) * Math.sin(yaw) + (a.z - her.z) * Math.cos(yaw);
    };
    const first = out.sort((a, b) => gone(b) - gone(a))[0];
    for (const p of out) p.body!.result = !won && p === first ? 1 : -1;
  }
  private rowing(p: Islander<AnyId>, dt: number, st: GameState): void {
    const b = p.body!;
    const boat = p.boat!;
    p.position.copy(boat.position);
    const near = this.ctx.camera.position.distanceTo(boat.position) < 420;
    b.folk.root.visible = near;
    for (const k in p.parts)
      if (p.parts[k].parent === this.object) p.parts[k].visible = p.home && this.ctx.camera.position.distanceTo(p.place.at) < SEEN;
    if (!near) return;
    // An eye on her when she is close enough to worry about.
    b.look = st.player.position.distanceTo(boat.position) < 26 ? head(st, p.eyes) : null;
    b.row(dt, this.time, boat);
  }

  private stolen = -100;
  /** The fish on top of Nóra's box, if there is one to be had. */
  get fish(): THREE.Vector3 | null {
    const p = this.list.find((q) => q.id === 'nora');
    const top = p?.parts.top;
    if (!p?.here || !p.body || !top || p.talking || p.out) return null;
    return this.time - this.stolen > 45 ? top.position : null;
  }
  /** `thief` is where the bird that took it is, and moves. */
  robbed(thief: THREE.Vector3): void {
    const p = this.list.find((q) => q.id === 'nora')!;
    this.stolen = this.time;
    p.cross = 5;
    p.culprit = thief;
    p.greet = -1;
  }
  /** A fist after it. */
  private shake(p: Islander<AnyId>, dt: number): void {
    const b = p.body!;
    p.cross -= dt;
    b.look = p.at.copy(p.culprit!);
    b.glad = 0;
    b.busyHands = 1;
    b.quick = 9;
    if (p.cross < 0.5) return;
    const W = b.want;
    const y = W.hips.y < 0.7 ? W.hips.y - 0.915 : 0;
    const to = clamp(wrapAngle(Math.atan2(p.at.x - p.position.x, p.at.z - p.position.z) - p.yaw), -1, 1);
    W.spine.y += to * 0.25;
    W.chest.y += to * 0.35;
    const k = Math.sin(p.cross * 15);
    W.R.at.set(-0.3, 1.53 + y + 0.045 * k, 0.24 + 0.05 * k);
    W.R.fingers.set(0, 0.3, 1);
    W.R.palm.set(1, 0, 0);
    W.R.pole.set(0.7, -0.8, -0.2);
    W.R.spread(0);
    b.frown = 1;
    p.line = Math.max(p.line, 0);
    b.mouth = 0.5 + 0.4 * Math.sin(p.cross * 11);
  }

  /** She is about: they look up from what they are doing, and turn to her a little when she is close. */
  private heed(p: Islander<AnyId>, st: GameState): void {
    const b = p.body!;
    const W = b.want;
    b.look = head(st, p.eyes);
    b.glad = Math.max(b.glad, 0.45 + 0.4 * smooth(9, 4, p.gap));
    // The eyebrows go up as they see who it is, and come down again.
    b.brow = Math.max(b.brow, 0.85 * smooth(0.1, 0.25, p.heed) * smooth(1.1, 0.6, p.heed));
    const close = smooth(7.5, 3.5, p.gap) * (p.goal.speed > 0 ? 0 : 1);
    if (close <= 0) return;
    const to = wrapAngle(Math.atan2(st.player.position.x - p.position.x, st.player.position.z - p.position.z) - p.yaw);
    if (Math.abs(to) > 2.3) return;
    const a = clamp(to, -1.2, 1.2) * close;
    W.spine.y += a * 0.2;
    W.chest.y += a * 0.24;
  }

  /** The one she has come to see. */
  private wanted: Islander<AnyId> | null = null;
  /** Whoever she has come to see stops walking when she gets near, and turns to her. */
  private wait(p: Islander<AnyId>, st: GameState): void {
    p.waits =
      !!p.way &&
      !p.talking &&
      !p.out &&
      !p.posted &&
      !p.lent &&
      p !== this.minder &&
      !p.fled &&
      !st.player.play &&
      p.gap < (p.waits ? 12 : 8.5);
    if (!p.waits) return;
    p.goal.speed = 0;
    p.goal.yaw = Math.atan2(st.player.position.x - p.position.x, st.player.position.z - p.position.z);
    p.goal.turn = 3;
  }

  /** How far round from the way they face somebody else is. */
  private round(p: Islander<AnyId>, q: Islander<AnyId>): number {
    return Math.abs(wrapAngle(Math.atan2(q.position.x - p.position.x, q.position.z - p.position.z) - p.yaw));
  }
  /** Nobody on an island this size goes by a neighbour without a word: whoever is walking sees the other first. */
  private meet(p: Islander<AnyId>, dt: number, now: number): void {
    const q = p.passing;
    if (q) {
      p.passed += dt;
      if (p.passed > 3.2 || !q.here || q.lent || p.position.distanceTo(q.position) > 7.5 || this.round(p, q) > 1.9) p.passing = null;
      return;
    }
    if (p.body!.speed < 0.4 || p.posted || p.visit || p.state === 'race' || now - p.met < 40) return;
    for (const o of this.everybody) {
      if (o === p || !o.here || o.lent || o.talking || o.passing || o.boat || !o.body?.folk.root.visible) continue;
      if (o.now?.pose === 'lie' || o.now?.pose === 'sleep') continue;
      const gap = p.position.distanceTo(o.position);
      if (gap > 5.5 || gap < 0.8 || this.round(p, o) > 1.1) continue;
      p.passing = o;
      p.passed = 0;
      p.met = now;
      if (this.round(o, p) < 1.7) {
        o.passing = p;
        // A moment behind.
        o.passed = -0.35;
        o.met = now;
      }
      return;
    }
  }
  /** Eyes up, eyebrows, a nod, and the start of a smile. */
  private pass(p: Islander<AnyId>): void {
    const b = p.body!;
    const t = p.passed;
    if (t < 0) return;
    p.passing!.body?.folk.rig.get('head')
      .getWorldPosition(p.eyes)
      .setY(p.eyes.y + 0.05);
    b.look = p.eyes;
    b.brow = Math.max(b.brow, 0.8 * smooth(0.15, 0.35, t) * smooth(1.2, 0.7, t));
    b.glad = Math.max(b.glad, 0.45 + 0.35 * smooth(0.3, 0.8, t));
    b.want.nod += 0.24 * smooth(0.45, 0.7, t) * smooth(1.25, 0.9, t);
  }

  /** Where her own eyes are, for whoever she is talking to. */
  readonly herEyes = new THREE.Vector3(0, -Infinity, 0);
  /** Who somebody in a conversation looks at: whoever is speaking, and for whoever speaks, mostly her. */
  private listener(p: Islander<AnyId>, st: GameState): THREE.Vector3 {
    const other = this.voice === p.id ? null : this.voice && this.find(this.voice);
    const speaking = p.line > 0;
    // One who puts in a word says it to the other as much as to her.
    // It is the sergeant who has to be told that it was them.
    const law = p.now?.pose === 'confess' ? this.everybody.find((q) => q.now?.pose === 'write') : undefined;
    const to = law ?? (speaking ? (p !== this.talker && Math.floor(p.said / 1.3) % 2 ? this.talker : null) : other?.line ? other : null);
    if (to?.body) {
      return eyesOf(to.body.folk.rig.get('head'), p.eyes);
    }
    if (this.herEyes.y > -Infinity) p.eyes.copy(this.herEyes);
    else head(st, p.eyes);
    // In a close shot the eyes come some of the way to the lens, as an actor's do.
    const lens = this.ctx.camera.position;
    const gap = lens.distanceTo(p.eyes);
    if (st.cinematic && gap < 1.3) p.eyes.lerp(lens, 0.35);
    return p.eyes;
  }

  /**
   * True while their eyes are somewhere else for a moment. They hold for `least` seconds and up to `more` on top,
   * and one who has stopped for breath may go sooner: that is when people look away.
   */
  private glances(p: Islander<AnyId>, dt: number, least: number, more: number, breath: boolean): boolean {
    if (p.aside > 0) {
      p.aside -= dt;
      p.held = 0;
      return p.aside > 0;
    }
    p.held += dt;
    if (p.held < p.keep && !(breath && p.held > 0.6 * least && pick(p.asides, p.n + 23) < 0.5)) return false;
    p.asides++;
    p.aside = 0.45 + 0.7 * pick(p.asides, p.n + 29);
    p.keep = least + more * pick(p.asides, p.n + 31);
    return true;
  }

  private converse(p: Islander<AnyId>, dt: number, st: GameState): void {
    const b = p.body!;
    const W = b.want;
    b.look = this.listener(p, st);
    b.close = true;
    b.glad = 0.75;
    const to = Math.atan2(p.eyes.x - p.position.x, p.eyes.z - p.position.z);
    const seated = W.hips.y < 0.7;
    if (!seated && (p.now?.pose === 'confess' || p.now?.pose === 'grip')) {
      // He faces the table and the man behind it, whoever he is talking to. Or he has a hold of somebody.
    } else if (!seated) {
      if (!p.posted) {
        W.stand();
        hears(W, this.time, p.n);
        // Not while she is the one speaking: she is seen past their shoulder, and a hand gone up to a cap would be all there is of the picture.
        if (EASY.has(p.id) && !(p === this.talker && p.line <= 0 && this.hers?.on)) {
          p.ways!.pose(W, dt, p.line > 0);
          p.body!.borne = 1;
          b.busyHands = 1;
        }
      }
      p.goal.speed = 0;
      p.goal.yaw = p === this.talker ? Math.atan2(st.player.position.x - p.position.x, st.player.position.z - p.position.z) : to;
      p.goal.turn = 4;
    } else {
      // Sat down, they turn from the waist.
      const a = clamp(wrapAngle(to - p.yaw), -1, 1);
      W.spine.y += a * 0.25;
      W.chest.y += a * 0.3;
    }
    if (p.line <= 0 && p.now?.pose === 'write') {
      // What she says goes down on the page, and he looks at her when it is worth looking.
      if (Math.sin(this.time * 0.9) < 0.55) b.look = page(p);
      b.close = false;
      b.glad = 0.1;
      return;
    }
    if (p.line <= 0) {
      // Not their turn: they listen with their eyebrows, and nod.
      const beat = Math.sin(this.time * 0.83 + p.n * 2);
      b.brow = 0.25 * smooth(0.3, 0.9, beat);
      // A nod where the other stops for breath, and one of their own now and then.
      const other = this.everybody.find((q) => q !== p && q.line > 0 && (q === this.talker || this.within(q)));
      const heard = other?.words ?? (this.hers?.on ? this.hers : undefined);
      if (p.agree > 0.9 && heard?.paused && pick(p.round + (other?.round ?? 0), Math.floor(this.time * 7) + p.n) < 0.45) {
        p.agree = 0;
        p.nods = 1 + Math.floor(pick(Math.floor(this.time * 7), p.n + 5) * 2.6);
      }
      p.agree += dt;
      const own = heard ? 0 : smooth(0.75, 1, Math.sin(this.time * 1.7 + p.n));
      const yes = Math.max(
        own,
        p.agree < 0.42 * p.nods ? Math.sin((p.agree / 0.42) * Math.PI) ** 2 * 0.72 ** Math.floor(p.agree / 0.42) : 0,
      );
      W.nod += (p.nods > 1 ? 0.095 : 0.13) * yes + 0.02;
      // What is hard to hear is felt by whoever hears it.
      const theirs = heard?.manner;
      if (theirs) {
        b.frown = 0.6 * theirs.frown;
        W.nod += 0.3 * theirs.nod;
      }
      p.mum = 0.16 * yes * smooth(0.2, 0.7, beat);
      // The smile comes and goes, and there is always the dog, or their own thoughts.
      b.glad = clamp(0.5 + 0.3 * Math.sin(this.time * 0.47 + p.n * 5) + (theirs?.warm ?? 0));
      // Those who listen look longer than those who talk, but not for ever.
      const off = !b.feeling.acting && this.glances(p, dt, 3.2, 3, false);
      if (off && pick(p.asides, p.n + 17) < 0.6 && this.dog.position.distanceTo(p.position) < 6) {
        p.eyes.copy(this.dog.position).setY(this.dog.position.y + 0.5);
        b.glad = 1;
        b.close = false;
      } else if (off) {
        const a = p.yaw + (pick(p.asides, 3) < 0.5 ? 0.5 : -0.5);
        p.eyes.set(p.position.x + Math.sin(a) * 2.4, p.position.y + 1.05, p.position.z + Math.cos(a) * 2.4);
        b.close = false;
      }
      if (p.id === 'grainne' && !p.posted) carry(W.L, p.parts.ball.position);
      return;
    }
    // Eyes leave her while they hunt for a word, and come back to see how it went down.
    // Somebody with a feeling to hide has their own way of looking away.
    if (!b.feeling.acting && b.feeling.weight <= 0.3 && this.glances(p, dt, 1.9, 2.1, !!p.words.paused)) {
      b.close = false;
      const side = pick(p.asides, 5) < 0.5 ? 1 : -1;
      const away = Math.atan2(p.eyes.x - p.position.x, p.eyes.z - p.position.z) + side * 0.42;
      p.eyes.set(p.position.x + Math.sin(away) * 3, p.position.y + 1.2 + 0.9 * pick(p.asides, 2), p.position.z + Math.cos(away) * 3);
    }
    // Whoever has come to own up says it with what is in their hands, and one who is writing goes on writing.
    if (p.now && FULL.has(p.now.pose)) {
      const { L, R } = W;
      kept.L.copy(L);
      kept.R.copy(R);
      gesture(p, seated);
      L.copy(kept.L);
      R.copy(kept.R);
      b.busyHands = 1;
    } else gesture(p, seated);
    if (p.id === 'grainne' && !p.posted) carry(W.L, p.parts.ball.position);
  }

  update(dt: number, st: GameState): void {
    this.last = st;
    this.time += dt;
    this.pulse.update(dt);
    if (this.lamps < 0) this.lit(st.lit);
    const { camera } = this.ctx;
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.wardrobe(dt, st);
    const her = st.player.position;
    const free = !st.cinematic && (st.player.mode === 'walk' || st.player.mode === 'still') && !st.player.play;
    this.running(dt);
    this.flock(dt, st);
    this.company.update(dt, st, this.time);
    this.asides.update(dt, st);
    this.circle.update(dt, st);
    let busy = this.made > 0;
    this.made = Math.max(0, this.made - 1);
    for (const p of this.everybody) {
      if (p.boat) {
        this.rowing(p, dt, st);
        continue;
      }
      // Wherever the boat is by now, not where it lay when they got in.
      if (p.seat) p.position.setFromMatrixPosition(p.seat.matrixWorld);
      const gap = Math.hypot(her.x - p.position.x, her.z - p.position.z);
      const eye = camera.position.distanceTo(p.position);
      this.move(p, dt);
      if (this.lying(p, eye, busy)) {
        busy = true;
        this.made = 4;
      }
      if (p.now?.pose === 'lie' && !p.lent) continue;
      if (!p.here && !this.gone && !this.abroad && !p.post && this.lives(p)) {
        ball.center.copy(p.position);
        ball.radius = 2;
        if (eye > 150 || (eye > 35 && !frustum.intersectsSphere(ball))) p.here = true;
      }
      if (p.astray && !this.contest && !p.talking && eye > 45) {
        ball.center.copy(p.position);
        ball.radius = 2;
        v.copy(p.place.at);
        if (!frustum.intersectsSphere(ball) && v.distanceTo(camera.position) > 45) {
          p.astray = false;
          p.position.copy(p.place.at);
          p.s = p.way!.nearest(p.position.x, p.position.z).s;
          p.body?.place(p.position, p.yaw);
          p.enter('look');
        }
      }
      // In a race he runs on, though she stayed behind at the start.
      if (p.here && eye < 70 && this.inView(p.position)) p.seen = this.time;
      const near = p.here && (p.lent || p.state === 'race' || p === this.minder || eye < (p.body ? SEEN : MAKE));
      if (near && !p.body && !busy) {
        this.make(p);
        busy = true;
        this.made = 4;
      }
      const b = p.body;
      if (!b) continue;
      const was = b.folk.root.visible;
      b.folk.root.visible = near;
      // What they work with stays where they work when they are called away.
      const work = p.posted || p.out ? p.here && !this.abroad && camera.position.distanceTo(p.place.at) < SEEN : near;
      for (const k in p.parts)
        if (p.parts[k].parent === this.object)
          p.parts[k].visible =
            work &&
            !((p.posted || p.out) && k === 'net') &&
            !((k === 'table' || k === 'spare') && local(p) && this.crowded(p)) &&
            !(k === 'spare' && p.parts.pot.visible);
      const pose = p.now?.pose ?? (p.out && p.visit!.kind === 'tea' ? 'sit' : null);
      this.seat(p, near && pose === 'sit');
      this.wrap(p, near && pose === 'sleep');
      if (p.parts.top && this.time - this.stolen < 45) p.parts.top.visible = false;
      if (!near || p.lent) continue;
      if (!was) {
        b.place(p.position, p.yaw);
        if (p.posted || p.out) this.carrying(p);
      }
      p.t += dt;
      // Deep in talk with somebody, they see her only when she is nearly beside them.
      p.notice(dt, this.time, gap, free && !this.talker && !(p.visit?.on && gap > 6) && !this.asides.deep(p, gap));
      this.feels(p, dt);
      this.habit(p, dt, st, this.time);
      if (p === this.wanted) this.wait(p, st);
      if (p.shock >= 0) {
        p.shock += dt;
        if (!recoil(p, dt, this.behind(p))) p.shock = -1;
      }
      if (p.fled) this.run(p, dt);
      if (p === this.minder) this.walkWith(p, dt, st);
      if (p.seat) {
        afloat(p, dt, this.time);
        b.folk.root.updateMatrixWorld();
        continue;
      }
      const G = p.goal;
      b.speed = damp(b.speed, G.speed, G.speed > b.speed ? 3.2 : 6, dt);
      if (b.speed < 0.02) b.speed = 0;
      const turn = wrapAngle(G.yaw - p.yaw);
      p.yaw += clamp(turn * (1 - Math.exp(-G.turn * dt)), -G.most * dt, G.most * dt);
      if (p !== this.minder && (!p.way || p.talking || p.astray || p.posted || p.loose)) {
        p.position.x += Math.sin(p.yaw) * b.speed * dt;
        p.position.z += Math.cos(p.yaw) * b.speed * dt;
      }
      if (p.last) {
        const k = 1 - Math.exp(-4 * dt);
        p.position.x += (p.last.x - p.position.x) * k;
        p.position.z += (p.last.z - p.position.z) * k;
        if (Math.hypot(p.last.x - p.position.x, p.last.z - p.position.z) < 0.004) p.last = null;
      }
      b.at.x = p.position.x;
      b.at.z = p.position.z;
      b.yaw = p.yaw;
      if (this.guilty?.id === p.id) this.guilt(p, dt);
      b.update(dt, this.time);
      if (this.guilty?.id === p.id) this.buried(p);
      p.position.y = b.at.y;
      tools(p);
      p.shown?.carry();
    }
    // Nobody walks through anybody.
    if (free) this.part(her, 0.32);
  }

  dispose(): void {
    this.off();
    this.stray?.dispose();
    for (const o of this.seats.values()) o.geometry.dispose();
    this.blanket?.dispose();
    for (const p of this.everybody) for (const t of [...p.cloth, ...(p.spare?.trash ?? [])]) t.dispose();
    for (const t of this.trash) t.dispose();
    this.object.removeFromParent();
  }
}

const head = (st: GameState, out: THREE.Vector3) => out.copy(st.player.position).setY(st.player.position.y + 1.5);

/** A hand up to her as she passes. With `on`, seconds of a goodbye that goes on until the boat is out of sight. */
function wave(p: Islander<AnyId>, st: GameState, on = -1): void {
  const bye = on >= 0;
  const greet = bye ? 0.9 : p.greet;
  const beat = bye ? on : p.greet;
  const b = p.body!;
  b.look = bye ? null : head(st, p.eyes);
  b.glad = 1;
  const seated = b.want.hips.y < 0.7;
  const up = seated ? b.want.hips.y - 0.915 : 0;
  // Older people give a hand and a nod; a boy gives his whole arm.
  const wild = p.id === 'tadhg' ? 1 : 0;
  const k = greet < 1.9 ? 1 : 0;
  if (!k) return;
  b.brow = smooth(0, 0.12, greet) * smooth(0.6, 0.35, greet);
  b.busyHands = 1;
  if (!bye && (p.id === 'packie' || p.id === 'colm')) {
    // Straightens up; two fingers to the peak, and a nod.
    b.want.stand();
    const R = b.want.R;
    const lift = smooth(0.15, 0.4, greet) * smooth(1.35, 0.95, greet);
    // Beside the peak and not in front of it, or the hand is nearer than the face and looks the size of it.
    R.at.set(-0.185 - 0.07 * (1 - lift), 1.42 + 0.115 * lift + up, 0.1 + 0.08 * (1 - lift));
    R.fingers.set(0.62, 0.78, 0.1);
    R.palm.set(0.5, -0.45, -0.72);
    R.pole.set(1, -0.5, 0.1);
    R.spread(0.35, 1);
    R.open[1] = 1;
    b.want.nod = 0.16 * smooth(0.4, 0.7, greet) * smooth(1.3, 0.9, greet);
    b.quick = 9;
    return;
  }
  // The forearm swings and the hand is dragged after it, loose at the wrist. It starts small, and dies away.
  const own = pick(p.n, 41);
  const rate = 8.5 + 1.5 * own + 2.5 * wild;
  const big = smooth(0.1, 0.5, greet) * smooth(1.9, 1.35, greet);
  const w = Math.sin(beat * rate) * big;
  const drag = Math.sin(beat * rate - 1.15) * big;
  const R = b.want.R;
  R.at.set(
    -0.31 - 0.03 * own - 0.08 * w * (1 + 0.8 * wild),
    1.44 + 0.05 * own + 0.25 * wild + 0.018 * Math.abs(w) + up,
    0.23 - 0.03 * wild,
  );
  R.fingers.set(-0.08 - 0.62 * drag, 1, 0.24 - 0.12 * Math.abs(drag));
  R.palm.set(0.22 + 0.3 * drag, -0.1, 1);
  R.pole.set(0.7, -0.9, -0.1);
  // No two fingers alike: the little one curls most, and they give as the hand changes direction.
  for (let i = 0; i < 4; i++)
    R.open[i] = clamp([0.86, 0.95, 0.8, 0.56][i] + 0.14 * wild + 0.12 * Math.sin(beat * rate - 1.7 - 0.35 * i) - 0.12 * pick(p.n, 50 + i));
  b.want.nod = 0.1 * Math.sin(beat * 5);
  b.busyHands = 1;
  b.quick = 14;
}

/** How somebody holds themselves who has come here on business. */
function bearing(p: Islander<AnyId>, now: number): void {
  const b = p.body!;
  const W = b.want;
  const { L, R } = W;
  b.busyHands = 1;
  if (p.id === 'condy') {
    // Hands clasped on his front, where there is somewhere to rest them, and rubbed together now and then at the thought of a price.
    const rub = smooth(0.55, 0.9, Math.sin(now * 0.5)) * Math.sin(now * 9);
    L.at.set(0.045, 1.02 + 0.012 * rub, 0.29);
    L.fingers.set(-0.85, 0.25, 0.4);
    L.palm.set(-0.15, -0.35, -0.9);
    R.at.set(-0.045, 1.035 - 0.012 * rub, 0.315);
    R.fingers.set(0.85, 0.2, 0.35);
    R.palm.set(0.1, -0.3, -0.95);
    for (const h of [L, R]) {
      h.pole.set(0.9, -0.6, -0.3);
      h.spread(0.35);
    }
    W.pelvis.x = -0.05;
    b.glad = 0.85;
  } else if (p.id === 'sergeant') {
    // A bad back: one hand in the small of it, and every so often he leans on the hand.
    const ease = smooth(0.7, 0.95, Math.sin(now * 0.31));
    R.at.set(-0.105, 1.03, -0.15);
    R.fingers.set(0.7, -0.6, 0.15);
    R.palm.set(0.2, 0, 1);
    R.pole.set(1, 0, -0.7);
    R.spread(0.5);
    // The other thumb in his belt.
    L.at.set(0.15, 0.985, 0.15);
    L.fingers.set(-0.55, -0.75, 0.2);
    L.palm.set(-0.2, 0, -1);
    L.pole.set(1, -0.1, -0.4);
    L.spread(0.3);
    W.hips.z = 0.025 * ease;
    W.pelvis.x = -0.05 * ease;
    W.spine.x = 0.04 - 0.16 * ease;
    b.glad = 0.15;
  } else if (p.id === 'manus') {
    // Behind his back, one in the other, as he would stand at the side of a pitch.
    behind(L, R);
    W.spine.x = 0.07;
    W.chest.x = 0.05;
    b.glad = 0.6;
  } else {
    // The torch held out at the hip, lighting the ground ahead, and wandering a little as he looks about.
    const roam = 0.25 * Math.sin(now * 0.55 + p.n * 2) + 0.12 * Math.sin(now * 1.3 + p.n);
    R.at.set(-0.24, 1.0, 0.27);
    R.fingers.set(roam, -0.22, 1);
    R.palm.set(1, 0, 0);
    R.pole.set(0.5, -0.5, -1);
    R.spread(0);
    b.glad = 0.1;
  }
}
/** One hand holds the other wrist in the small of the back. */
function behind(L: Hold, R: Hold): void {
  L.at.set(0.02, 0.93, -0.175);
  L.fingers.set(-0.75, -0.6, -0.1);
  L.palm.set(-0.1, 0.1, 1);
  R.at.set(-0.03, 0.905, -0.2);
  R.fingers.set(0.7, -0.6, -0.1);
  R.palm.set(0.1, 0.1, 1);
  for (const h of [L, R]) {
    h.pole.set(1, -0.1, -0.8);
    h.spread(0.3);
  }
}

/** A football on the hip with an arm round it, and the hand spread over the front of it. `ball` is its middle. */
function carry(h: Hold, ball: THREE.Vector3): void {
  h.at.set(0.0594, -0.0216, 0.0864).add(ball);
  h.fingers.set(-0.83, 0, 0.57);
  h.palm.set(-0.55, 0.2, -0.8);
  h.pole.set(0.9, -0.3, -0.8);
  h.spread(0.78, 0.78, 0.95);
}

const HANDS: [part: string, S: 1 | -1][] = [
  ['brush', -1],
  ['letter', 1],
  ['hank', 1],
  ['book', 1],
  ['stub', -1],
  ['hammer', -1],
  ['pot', -1],
  ['cloth', -1],
  ['cup', -1],
  ['bun', -1],
];
const ax = new THREE.Vector3();
const ay = new THREE.Vector3();
const az = new THREE.Vector3();
const am = new THREE.Matrix4();
/** Things held go where the hands are. */
function tools(p: Islander<AnyId>): void {
  // The mending comes out of her pocket when there is standing about to be done.
  if (p.parts.hank) {
    p.parts.hank.visible = p.posted && p.ways!.out;
    if (p.posted) p.parts.needle.visible = p.ways!.out;
  }
  for (const [name, S] of HANDS) {
    const o = p.parts[name];
    if (!o || !o.visible || (name === 'book' && p.now?.pose === 'write')) continue;
    const h = p.body!.now.hand(S);
    if (name === 'stub') {
      pencil(o, h);
      continue;
    }
    az.copy(h.fingers).normalize();
    if (name === 'book') {
      // Lying open on the palm.
      ay.copy(h.palm).addScaledVector(az, -h.palm.dot(az)).normalize();
    } else if (S < 0) ay.crossVectors(az, h.palm).normalize();
    else ay.crossVectors(h.palm, az).normalize();
    ax.crossVectors(ay, az);
    o.position.copy(h.at);
    // Between the thumb and the fingertips, or flat under an open hand.
    if (name === 'letter') o.position.addScaledVector(ax, Math.sign(ax.dot(h.palm)) * lerp(PINCH.palm, 0.012, h.thumbs));
    o.quaternion.setFromRotationMatrix(am.makeBasis(ax, ay, az));
  }
  luggage(p);
  const { needle: n, cap, scones } = p.parts;
  const { L, R } = p.body!.now;
  if (cap?.visible) {
    // By the two sides of it, crown up, tipping as it goes round.
    cap.position.addVectors(L.at, R.at).multiplyScalar(0.5);
    cap.rotation.set(0.35, 0, (L.at.y - R.at.y) * 5);
    cap.position.y -= 0.045;
  }
  if (scones?.visible)
    scones.position
      .addVectors(L.at, R.at)
      .multiplyScalar(0.5)
      .add(v2.set(0, 0.011, 0.012));
  if (!n) return;
  const h = p.body!.now.R;
  n.position
    .copy(h.at)
    .addScaledVector(v2.copy(h.palm).normalize(), PINCH.palm)
    .addScaledVector(v2.copy(h.fingers).normalize(), PINCH.along);
  LIFT.set(0.5, 0.15, 0.6).normalize();
  n.position.addScaledVector(LIFT, -0.03);
  n.quaternion.setFromUnitVectors(v2.set(0, 1, 0), LIFT);
  const { thread } = p.parts;
  if (!thread) return;
  // From the knot under her left thumb to the needle.
  const far = v2.copy(n.position).sub(LIFT.copy(L.at).add(IN.set(-0.05, 0.012, 0.03)));
  const long = far.length();
  thread.visible = n.visible && !p.posted && !p.talking && long > 0.03;
  thread.position.copy(LIFT);
  thread.quaternion.setFromUnitVectors(UP, far.divideScalar(Math.max(long, 1e-3)));
  thread.scale.set(1, long, 1);
}

/** Those with nothing in their hands when they are stopped on an ordinary day. */
const EASY: ReadonlySet<AnyId> = new Set<AnyId>(['packie', 'ingrid', 'tadhg', 'colm']);

/** Things made only when the story calls for them. */
const PROPS: Record<string, () => THREE.BufferGeometry> = {
  scones: things.scones,
  hammer: things.hammer,
  letter: things.letter,
  book: things.notebook,
  stub: things.pencilStub,
  bun,
  case: flatCase,
  loaf,
};
const WRITING = ['book', 'stub'];
/** Poses in which what they hold stays in their hands while they talk. */
const FULL = new Set<Gathered['pose']>(['confess', 'write', 'doze', 'grip', 'bun', 'leaving']);
const EATING = ['bun'];
const PACKED = ['case', 'loaf'];

const THWART = new THREE.Vector3(0, 0.258, -0.15);

/** Where hands were before talk moved them. */
const kept = { L: new Hold(), R: new Hold() };

const LIFT = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const IN = new THREE.Vector3();
const fist = new THREE.Vector3();
/** A place in the world as somebody has it who is as tall as the rest: x to the left, z ahead, y over the ground at their feet. */
function inside(p: Islander<AnyId>, at: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const { scale, folk } = p.body!;
  const o = folk.root.position;
  const [dx, dy, dz] = [at.x - o.x, at.y - o.y, at.z - o.z];
  const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)];
  return out.set(dx * c - dz * s, dy, dx * s + dz * c).divideScalar(scale);
}
const cupAt = new THREE.Vector3();
/** One of the cups she can reach with the pot without going round the table, the `n`th from her right, over and over. */
function cupOf(p: Islander<AnyId>, n: number): THREE.Vector3 {
  const { mid, yaw } = p.place;
  let nth = ((n % 3) + 3) % 3;
  for (let i = 0; i < things.CUPS.length; i++) {
    inside(p, onBoat(mid!, yaw, [things.CUPS[i].x, 0.795, things.CUPS[i].z], v), cupAt);
    if (cupAt.z < 0.6 && cupAt.z > 0.2 && Math.abs(cupAt.x) < 0.3 && nth-- === 0) break;
  }
  return cupAt;
}
/** From the boat on her trestles to the world. */
function onBoat(mid: THREE.Vector3, yaw: number, at: readonly number[], out: THREE.Vector3): THREE.Vector3 {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  return out.set(mid.x + c * at[0] + s * at[2], mid.y + at[1], mid.z - s * at[0] + c * at[2]);
}
const HABITS: Record<PersonId, Habit> = {
  /** Tars a boat, and talks to it. */
  sorcha(p, _dt, _st, now) {
    const b = p.body!;
    const W = b.want;
    const boat = p.place.mid!;
    const yaw = p.place.yaw;
    if (p.talking) return;
    if (p.along !== null) {
      const x = boat.x + Math.sin(yaw) * -0.98 + Math.cos(yaw) * p.along;
      const z = boat.z + Math.cos(yaw) * -0.98 - Math.sin(yaw) * p.along;
      if (Math.hypot(x - p.position.x, z - p.position.z) > (p.state === 'step' ? 0.12 : 0.34)) {
        if (p.state !== 'step') p.enter('step');
        stroll(p, x, z, 0.9);
        return;
      }
      if (p.state !== 'work') p.enter('work');
    } else if (p.state === 'work' && p.t > 9) p.enter(pick(p.round, 1) < 0.25 ? 'brow' : 'step');
    else if (p.state === 'brow' && p.t > 2.6) p.enter('work');
    if (p.state === 'step') {
      // Along to the next bit, by the side of it.
      // First to the pot, and then to where she has got to.
      const pot = p.dry;
      const side = pot ? things.TAR.x + 0.42 : (pick(p.round, 2) - 0.4) * 1.9;
      const x = boat.x + Math.sin(yaw) * -0.98 + Math.cos(yaw) * side;
      const z = boat.z + Math.cos(yaw) * -0.98 - Math.sin(yaw) * side;
      if (stroll(p, x, z, 0.9) || p.t > 6) {
        p.dry = !pot;
        p.enter(pot ? 'dip' : 'work');
      }
      return;
    }
    p.goal.yaw = yaw;
    b.busyHands = 1;
    W.footL.z = 0.12;
    W.footR.z = -0.18;
    if (p.state === 'dip') {
      // Down to the pot, round in it, a wipe on the rim, and up.
      const down = smooth(0.1, 0.8, p.t) * smooth(3.1, 2.4, p.t);
      const wipe = smooth(1.5, 1.8, p.t);
      p.eyes.set(boat.x + Math.cos(yaw) * things.TAR.x + Math.sin(yaw) * things.TAR.z, boat.y + things.TAR.rim, 0);
      p.eyes.z = boat.z - Math.sin(yaw) * things.TAR.x + Math.cos(yaw) * things.TAR.z;
      p.goal.yaw = Math.atan2(p.eyes.x - p.position.x, p.eyes.z - p.position.z);
      const tar = inside(p, p.eyes, v);
      W.pelvis.x = 0.14 + 0.8 * down;
      W.spine.x = 0.12 + 0.36 * down;
      W.chest.x = 0.1 + 0.12 * down;
      W.hips.set(0, 0.92 - 0.16 * down, -0.05 - 0.14 * down);
      const a = p.t * 7;
      W.R.at.set(
        tar.x + lerp(0.045 * Math.cos(a), 0.09, wipe),
        tar.y + lerp(0.17, 0.27 - 0.05 * Math.abs(Math.sin(p.t * 5)), wipe),
        tar.z - 0.05 + lerp(0.045 * Math.sin(a), 0, wipe),
      );
      W.R.at.lerp(v2.set(-0.2, 0.98, 0.28), 1 - down);
      aimFist(W.R, -1, fist.set(-0.1, -1, 0.25), IN.set(1, 0, 0.2));
      W.R.pole.set(0.8, 0.2, -0.6);
      // The other hand on her knee takes the weight of it.
      W.L.at.set(0.15, lerp(0.9, 0.6, down), lerp(0.12, 0.2, down));
      W.L.fingers.set(-0.3, -0.7, 0.6);
      W.L.palm.set(-0.2, -0.5, -0.9);
      W.L.pole.set(1, 0.1, -0.2);
      b.look = p.eyes;
      b.quick = 9;
      if (p.t > 3.2) p.enter('work');
      return;
    }
    W.pelvis.x = 0.14;
    W.spine.x = 0.16;
    W.chest.x = 0.12;
    W.hips.z = -0.07;
    // Strokes along the boat, each below the last, the tip of the brush on the skin of her; then lifted, and back to begin the next.
    const beat = p.t / 1.25;
    const n = Math.floor(beat);
    const c = beat - n;
    const drawn = smooth(0.02, 0.62, c);
    const back = smooth(0.66, 1, c);
    const off = Math.sin(Math.PI * clamp((c - 0.62) / 0.38));
    // Down the side of her in three steps, and up again.
    const row = 3 - Math.abs(((((n + back) % 6) + 6) % 6) - 3);
    const from = (p.position.x - boat.x) * Math.cos(yaw) - (p.position.z - boat.z) * Math.sin(yaw);
    const long = 0.3 + 0.12 * pick(n + p.round * 7, 6);
    const u = clamp((from - 0.02 + long * (drawn - back - 0.5)) / things.CURRACH.half, -0.93, 0.93);
    const skin = things.hull(u, -(0.35 + 0.2 * row));
    const tip = inside(p, onBoat(boat, yaw, skin, v), v);
    p.eyes.copy(onBoat(boat, yaw, skin, v2));
    fist.set(0.12, -0.42, 0.85).normalize();
    W.R.at.copy(tip).addScaledVector(fist, -0.25 / b.scale);
    W.R.at.z -= 0.07 * off;
    W.R.at.y += 0.05 * off;
    aimFist(W.R, -1, fist, IN.set(1, -0.3, 0));
    W.R.pole.set(0.8, -0.5, -0.4);
    W.spine.y = -0.1 * clamp(tip.x * 2, -1, 1);
    // A hand on the keel to steady her, or the boat, moved along now and then.
    const lean = things.hull(clamp((from + 0.24 + 0.08 * pick(p.round, 8)) / things.CURRACH.half, -0.93, 0.93), -0.12);
    W.L.at.copy(inside(p, onBoat(boat, yaw, lean, v), v));
    W.L.at.y += 0.03;
    W.L.fingers.set(-0.25, 0, 1);
    W.L.palm.set(0, -1, 0.1);
    W.L.pole.set(0.8, -0.6, -0.3);
    b.look = p.noticed > 0.5 && p.t % 6 > 3.5 ? null : p.eyes;
    b.quick = 11;
    if (p.state === 'brow') {
      // The back of the wrist, since the rest of it is tar.
      W.pelvis.x = W.spine.x = 0.03;
      W.chest.x = -0.04;
      W.R.at.set(-0.06 + 0.05 * Math.sin(p.t * 4), 1.66, 0.17);
      W.R.fingers.set(0.9, 0.2, 0.2);
      W.R.palm.set(0, 0.2, 1);
      W.R.pole.set(1, -0.2, 0.1);
      b.look = null;
      b.quick = 6;
    }
    void now;
  },

  /** Keeps goal against nobody. */
  grainne(p, _dt, st) {
    const b = p.body!;
    const W = b.want;
    const post = p.place.mid!;
    const yaw = p.place.yaw;
    const ball = p.parts.ball;
    const across = (side: number) => v.set(post.x + Math.cos(yaw) * side, 0, post.z - Math.sin(yaw) * side);
    if (st.player.play && !p.talking) {
      // Somebody is using it: off to the side to watch, arms folded.
      across(5.6);
      ball.position.set(0.22, 0.12, 0.25);
      if (!stroll(p, v.x, v.z, 2.6)) return;
      p.goal.yaw = Math.atan2(st.player.position.x - p.position.x, st.player.position.z - p.position.z);
      p.goal.turn = 3;
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(-0.09 * S, 1.13 + 0.03 * S, 0.21);
        h.fingers.set(-1 * S, 0.12, -0.1);
        h.palm.set(0, 0, -1);
        h.pole.set(1, -0.8, 0.1);
      }
      b.look = head(st, p.eyes);
      return;
    }
    if (p.talking) {
      // The ball waits under an arm.
      ball.position.set(0.235, 0.99, 0.06);
      return;
    }
    if (p.asked) {
      // Somebody is on their way to her. She comes out past the post on their side, or they would be talking through the net.
      const side = (o: THREE.Vector3) => (o.x - post.x) * Math.cos(yaw) - (o.z - post.z) * Math.sin(yaw);
      const mine = side(p.position);
      across(4.9 * (Math.abs(mine) > 1.5 ? Math.sign(mine) : side(st.player.position) < 0 ? -1 : 1));
      ball.position.set(0.235, 0.99, 0.06);
      if (stroll(p, v.x, v.z, 2.2)) p.goal.yaw = Math.atan2(st.player.position.x - p.position.x, st.player.position.z - p.position.z);
      b.look = head(st, p.eyes);
      return;
    }
    if (p.state === 'work' && p.t > 11) p.enter(pick(p.round, 1) < 0.5 ? 'line' : 'puff');
    else if (p.state === 'puff' && p.t > 3) p.enter('line');
    if (p.state === 'line') {
      // From one post to the other, heel to toe, arms out.
      const to = p.round % 4 < 2 ? 2.6 : -2.6;
      across(to);
      ball.position.set(0.24, 1.02, 0.04);
      if (stroll(p, v.x, v.z, 0.85) || p.t > 12) p.enter('work');
      b.busyHands = 1;
      const w = Math.sin(p.t * 3) * 0.06;
      W.R.at.set(-0.58, 1.2 + w, 0.05);
      W.R.fingers.set(-1, 0.1 + w, 0.1);
      W.R.palm.set(0, -1, 0);
      W.R.pole.set(0.3, -1, -0.4);
      carry(W.L, ball.position);
      p.eyes.copy(p.position).add(v2.set(Math.sin(p.yaw) * 1.2, 0, Math.cos(p.yaw) * 1.2));
      b.look = p.eyes;
      return;
    }
    p.goal.yaw = yaw;
    b.busyHands = 1;
    W.footL.set(0.17, 0.25, 0.02);
    W.footR.set(-0.17, 0.25, 0);
    W.hips.y = 0.88;
    if (p.state === 'puff') {
      const s = Math.sin(p.t * 16) * 0.02;
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.035 * S, 1.42 + s * S, 0.2);
        h.fingers.set(-0.25 * S, 1, 0.05);
        h.palm.set(-S, -0.2, 0);
        h.pole.set(1, -0.7, 0);
      }
      W.nod = 0.18;
      ball.position.set(0.05, 0.11, 0.42);
      return;
    }
    // Bounce: down from the hand, up into it. Every so often it goes across in front of her to the other one.
    const beat = p.t * 1.35;
    const n = Math.floor(beat);
    const c = beat - n;
    const which = (k: number) => ((((k + p.round) % 9) + 9) % 9 < 5 ? -1 : 1);
    const S = which(n);
    const next = which(n + 1);
    const fall = 1 - Math.abs(2 * c - 1) ** 1.7;
    const y = lerp(1.0, 0.11, fall);
    ball.position.set(lerp(0.17 * S, 0.17 * next, c), y, 0.42);
    W.spine.x = 0.08;
    W.spine.y = 0.09 * lerp(S, next, c);
    for (const H of [1, -1] as const) {
      const h = W.hand(H);
      // Down after it as it leaves, and there with a little give when it comes back.
      const push = Math.max(H === S ? 1 - c * 4 : 0, H === next ? 1 - (1 - c) * 4 : 0, 0);
      const mine = H === S || H === next;
      h.at.set((mine ? 0.17 : 0.27) * H, mine ? 1.075 + 0.055 * push : 0.95, mine ? 0.34 : 0.24);
      h.fingers.set(-0.1 * H, mine ? -0.15 + 0.3 * push : -0.1, 1);
      h.palm.set(mine ? 0 : -0.5 * H, -1, 0);
      h.pole.set(0.7, -0.8, -0.4);
      h.spread(mine ? 0.85 : 0.5);
    }
    // At the ball now and then, and out over the field for the rest.
    if (n % 4 === 1 || S !== next) {
      p.eyes.copy(p.position).add(v2.set(Math.sin(yaw) * 0.6, 0.5, Math.cos(yaw) * 0.6));
      b.look = p.eyes;
    }
    b.quick = 14;
  },

  /** Walks his round. */
  colm(p, dt) {
    const b = p.body!;
    const W = b.want;
    const way = p.way!;
    p.parts.letter.visible = p.state === 'read' && !p.talking && !p.waits;
    if (p.talking || p.waits) return;
    if (p.state === 'read') {
      // Holds one up to the light and has a guess at it.
      const up = smooth(1.6, 2.4, p.t) * (1 - smooth(4.4, 5.2, p.t));
      W.L.at.set(0.05, 1.2 + 0.34 * up, 0.32);
      aimFist(W.L, 1, fist.set(-0.1, 1, 0.25 - 0.3 * up), IN.set(-0.5, 0.2, -1));
      W.L.pinch();
      W.L.pole.set(0.7, -1, -0.1);
      W.R.at.set(-0.12, 1.13, 0.2);
      W.R.fingers.set(0.7, 0.1, 0.5);
      W.R.palm.set(0.2, 0.8, -0.4);
      W.R.pole.set(0.7, -1, -0.2);
      p.eyes.copy(p.position).add(v.set(Math.sin(p.yaw) * 0.45, 1.35 + 0.5 * up, Math.cos(p.yaw) * 0.45));
      b.look = p.eyes;
      if (p.t > 6.5) p.enter('walk');
      return;
    }
    // One end of the trail to the other and back.
    const on = p.round % 4 < 2 ? 1 : -1;
    const end = on > 0 ? way.length - 22 : 34;
    p.goal.speed = p.greet >= 0 && p.greet < 2.2 ? 0 : 1.3;
    follow(p, dt, on, 1.6 * on);
    if ((end - p.s) * on < 0) p.round += 2;
    else if (p.t > 16 + 14 * pick(p.round, 3)) {
      p.enter('read');
      p.round += 3;
    }
    // One hand minds the bag.
    b.busyHands = 0;
    b.glad = 0.6;
  },

  /** Counts birds: up with the glasses, down with a pencil. */
  ingrid(p, _dt, _st, now) {
    const b = p.body!;
    const W = b.want;
    // The glasses come down for anybody she has something to say to.
    const watching = p.state === 'work' && !p.talking && p.greet < 0 && p.heed <= 0 && p.cross <= 0;
    p.goal.yaw = p.place.yaw + (watching ? 0.35 * Math.sin(now * 0.21) : 0);
    if (p.state === 'work' && p.t > 9) p.enter('write');
    else if (p.state === 'write' && p.t > 5) p.enter('work');
    const up = watching && p.t > 0.35;
    p.parts.glass.visible = up;
    p.parts.slung.visible = !up;
    p.parts.book.visible = p.parts.stub.visible = p.state === 'write' && !p.talking;
    b.busyHands = 1;
    if (watching) {
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.062 * S, 1.57, 0.235);
        h.fingers.set(-0.45 * S, 0.8, 0.25);
        h.palm.set(-0.85 * S, -0.4, 0.1);
        h.spread(0.42, 0.42, 0.4);
        // Elbows in against her, which is what keeps the glasses still.
        h.pole.set(0.12, -1, 0.02);
      }
      W.chest.x = -0.05;
      const a = p.yaw + 0.3 * Math.sin(now * 0.47);
      p.eyes.copy(p.position).add(v.set(Math.sin(a) * 40, 4 + 6 * Math.sin(now * 0.33), Math.cos(a) * 40));
      b.look = p.eyes;
    } else if (p.state === 'write') {
      const s = Math.sin(p.t * 17) * 0.008;
      W.L.at.set(0.07, 1.12, 0.3);
      W.L.fingers.set(-0.75, 0.05, 0.65);
      W.L.palm.set(0, 1, -0.25);
      W.L.pole.set(0.6, -1, -0.2);
      W.R.at.set(-0.06 + s + 0.05 * ((p.t * 0.5) % 1), 1.212, 0.315);
      penHand(W.R);
      p.eyes.copy(p.position).add(v.set(Math.sin(p.yaw) * 0.35, 1.05, Math.cos(p.yaw) * 0.35));
      b.look = p.t > 4 ? null : p.eyes;
    }
    b.quick = 7;
  },

  /** Pours tea for whoever is coming. */
  delia(p, _dt, _st, now) {
    const b = p.body!;
    const W = b.want;
    const pot = p.parts.pot;
    p.goal.yaw = p.place.yaw;
    if (p.state === 'work' && p.t > 8) p.enter(pick(p.round, 1) < 0.5 ? 'wipe' : 'sky');
    else if (p.state !== 'work' && p.t > (p.state === 'wipe' ? 6 : 4)) p.enter('work');
    const table = 0.72 / b.scale;
    const pouring = p.state === 'work' && !p.talking;
    b.busyHands = 1;
    b.glad = 0.7;
    if (p.talking) {
      // She puts it down to talk: a hand that is saying something would wave it about.
      pot.visible = p.parts.cloth.visible = false;
      return;
    }
    pot.visible = p.state !== 'wipe';
    p.parts.cloth.visible = p.state === 'wipe';
    if (pouring) {
      // Lift, over to a cup, tip, and back up without a drip. Then the next one along, and no two take as long.
      const n = Math.floor(p.t / 4);
      const c = (p.t % 4) / 4;
      const cup = cupOf(p, n + p.round);
      const over = smooth(0.05, 0.3, c) * (1 - smooth(0.82, 0.98, c));
      const full = 0.66 + 0.1 * pick(n + p.round * 5, 3);
      const tip = smooth(0.3, 0.42, c) * (1 - smooth(full, full + 0.07, c));
      W.pelvis.x = 0.1 * over;
      W.spine.x = 0.05 + 0.1 * over;
      W.chest.x = 0.08;
      W.hips.z = -0.04;
      // The spout is this far ahead of her fist and over it, so the fist is that far short of the cup.
      const round = 0.5 * over;
      const lean = tip * 0.75;
      const reach = (0.285 * Math.cos(lean) + 0.056 * Math.sin(lean)) / b.scale;
      const drop = (0.285 * Math.sin(lean) - 0.056 * Math.cos(lean)) / b.scale;
      W.R.at.set(
        lerp(-0.2, cup.x - Math.sin(round) * reach, over),
        lerp(table + 0.24, cup.y + drop + 0.05, over),
        lerp(0.25, cup.z - Math.cos(round) * reach, over),
      );
      fist.set(Math.sin(round) * Math.sin(lean), Math.cos(lean), Math.cos(round) * Math.sin(lean));
      aimFist(W.R, -1, fist, IN.set(Math.cos(round), 0, -Math.sin(round)));
      W.R.pole.set(0.9, -0.5 + 0.5 * tip, -0.3);
      // The other hand keeps the lid on, and waits by the edge of the table between times.
      const lid = v2
        .copy(W.R.at)
        .addScaledVector(fist, 0.125 / b.scale)
        .addScaledVector(W.R.fingers, 0.135 / b.scale);
      W.L.at.set(0.19, table + 0.03, 0.27).lerp(lid.add(v.set(0.055, 0.035, -0.03)), over);
      W.L.fingers.set(lerp(-0.2, -0.85, over), lerp(-0.1, -0.35, over), lerp(1, 0.4, over));
      W.L.palm.set(0, -1, 0);
      W.L.pole.set(0.8, -0.6, -0.4);
      W.L.spread(0.5);
      p.eyes
        .copy(p.position)
        .add(v.set(cup.x * Math.cos(p.yaw) + cup.z * Math.sin(p.yaw), 0.78, cup.z * Math.cos(p.yaw) - cup.x * Math.sin(p.yaw)));
      b.look = over > 0.3 ? p.eyes : null;
      b.quick = 11;
    } else if (p.state === 'wipe') {
      W.pelvis.x = 0.16;
      W.spine.x = 0.18;
      W.chest.x = 0.1;
      W.hips.z = -0.08;
      // Round and round in one place, then on to the next, leaning on the other hand.
      const place = Math.floor(p.t / 1.6);
      const on = smooth(0.75, 1, p.t / 1.6 - place);
      const where = (k: number) => -0.07 + 0.15 * pick(k + p.round * 3, 9);
      const rub = 0.06 * (1 - on);
      W.R.at.set(
        lerp(where(place), where(place + 1), on) + rub * Math.sin(now * 6.5),
        table + 0.045 + 0.03 * Math.sin(Math.PI * on),
        0.4 + rub * Math.cos(now * 6.5),
      );
      W.L.at.set(0.24, table + 0.035, 0.27);
      W.L.fingers.set(-0.15, -0.05, 1);
      W.L.palm.copy(DOWN);
      W.L.pole.set(0.9, -0.3, -0.5);
      W.L.spread(0.7);
      W.R.fingers.set(0.1, 0, 1);
      W.R.palm.copy(DOWN);
      W.R.spread(0.6);
      W.R.pole.set(0.8, -0.5, -0.4);
      p.eyes.copy(p.position).add(v.set(Math.sin(p.yaw) * 0.5, 0.72, Math.cos(p.yaw) * 0.5));
      b.look = p.eyes;
      b.quick = 10;
    } else {
      // Will it hold off?
      W.L.at.set(0.185, 1.0, 0.06);
      W.L.fingers.set(-0.5, -0.5, 0.6);
      W.L.palm.set(-1, 0, -0.3);
      W.L.pole.set(1, 0, -0.5);
      W.R.at.set(-0.24, 1.02, 0.28);
      aimFist(W.R, -1, UP, IN.set(1, 0, 0));
      W.R.pole.set(0.7, -0.8, -0.5);
      W.chest.x = -0.08;
      p.eyes.copy(p.position).add(v.set(Math.sin(p.yaw + 0.5) * 20, 14, Math.cos(p.yaw + 0.5) * 20));
      b.look = p.eyes;
      b.glad = 0.2;
    }
  },

  /** Mends a net, and looks up at the sea. */
  nora(p, _dt, _st, now) {
    const b = p.body!;
    const W = b.want;
    const looking = p.state === 'sea';
    if (p.t > (looking ? 4.5 : 9 + 5 * pick(p.round, 1))) p.enter(looking ? 'work' : 'sea');
    p.goal.yaw = p.place.yaw;
    W.hips.set(0, 0.62, -0.02);
    W.pelvis.set(0.06, 0, 0);
    W.spine.set(looking ? 0.05 : 0.16, 0, 0);
    W.chest.set(looking ? 0.02 : 0.16, 0, 0);
    W.knees.set(0.16, 0.2, 1);
    W.footL.set(0.13, 0.15, 0.4);
    W.footR.set(-0.12, 0.12, 0.33);
    // One stitch: through, draw it out to the side, and snug it down. Seven of them, no two as quick, and then she shakes the
    // mesh out along her knees and takes up the next.
    const age = now * 0.42 + p.n * 8;
    const bout = Math.floor(age / 8);
    const at = age - bout * 8;
    const quick = 0.12 * Math.sin(at * 2.1 + bout);
    const stitch = Math.floor(at + quick);
    const c = at + quick - stitch;
    const spread = looking ? 0 : smooth(7.05, 7.25, at) * smooth(8, 7.8, at);
    const pull = looking ? 0 : smooth(0.25, 0.55, c) * (1 - smooth(0.72, 0.95, c)) * (1 - spread);
    const poke = looking ? 0 : smooth(0, 0.12, c) * (1 - smooth(0.16, 0.28, c));
    // Along the row a little with every one.
    const along = 0.045 - 0.016 * Math.min(stitch, 6);
    W.L.at.set(0.075 + along, 0.765 + 0.015 * pull, 0.35);
    W.L.fingers.set(-0.75, 0.05, 0.55);
    W.L.palm.set(0.1, 0.5, -0.9);
    W.L.spread(0.2);
    W.L.pole.set(0.7, -0.9, -0.3);
    const long = 0.2 + 0.07 * pick(stitch + bout * 9, 5);
    W.R.at.set(along - 0.055 - long * pull + 0.04 * poke, 0.775 + (0.12 + 0.4 * long) * pull, 0.36 - 0.08 * pull);
    W.R.fingers.set(0.6, 0.1, 0.7);
    W.R.palm.set(0.3, -0.8, -0.3);
    W.R.pinch();
    W.R.pole.set(0.8, -0.7, -0.3);
    if (spread > 0) {
      // Both hands out over it, and a small tug.
      const tug = 0.02 * Math.sin(at * 16);
      W.L.at.lerp(v.set(0.25, 0.755 + tug, 0.4), spread);
      W.R.at.lerp(v.set(-0.24, 0.765 - tug, 0.4), spread);
    }
    b.quick = 9;
    b.busyHands = 1;
    p.eyes.copy(p.position);
    if (looking) p.eyes.add(v.set(Math.sin(p.yaw + 0.25) * 60, 1, Math.cos(p.yaw + 0.25) * 60));
    else p.eyes.add(v.set(Math.sin(p.yaw) * 0.42, 0.74 + 0.1 * pull, Math.cos(p.yaw) * 0.42));
    b.look = p.noticed > 0.5 && looking ? null : p.eyes;
  },

  /** Leans on a wall and counts sheep. */
  packie(p, _dt, _st, now) {
    const b = p.body!;
    const W = b.want;
    p.goal.yaw = p.place.yaw;
    const top = (p.place.top ?? 1) / b.scale;
    if (p.state === 'work' && p.t > 7 + 4 * pick(p.round, 2)) p.enter('count');
    else if (p.state === 'count' && p.t > 9) p.enter(pick(p.round, 5) < 0.6 ? 'lost' : 'work');
    else if (p.state === 'lost' && p.t > 4.2) p.enter('work');
    if (p.place.top === undefined) return;
    W.hips.set(0.03, 0.885, -0.12);
    W.pelvis.set(0.2, 0, 0.05);
    W.spine.set(0.16, 0, -0.03);
    W.chest.set(0.1, 0, -0.02);
    W.footL.set(0.12, 0.25, -0.2);
    W.footR.set(-0.1, 0.1, -0.02);
    // Leaning out as far as the stones are, though only so far once he has a hand up.
    const far = clamp((Math.max(p.stones?.L?.z ?? 0, p.stones?.R?.z ?? 0) - 0.36) / 0.24) * (p.state === 'work' ? 1 : 0.7);
    W.hips.z += 0.13 * far;
    W.pelvis.x += 0.12 * far;
    W.spine.x += 0.06 * far;
    for (const S of [1, -1] as const) {
      const h = W.hand(S);
      const stone = S > 0 ? p.stones?.L : p.stones?.R;
      if (stone) h.at.copy(stone).y += 0.03;
      else h.at.set(0.07 * S, top + 0.045, 0.34 + 0.03 * S);
      h.fingers.set(-0.6 * S, 0.02, 0.6);
      h.palm.set(0, -1, 0.05);
      h.spread(0.75);
      h.pole.set(1, -0.25, -0.2);
    }
    // Along the flock, one at a time.
    const n = Math.floor(p.t / 0.62);
    const at = p.yaw + 0.5 - 0.09 * n + 0.25 * (pick(n, 8) - 0.5);
    p.eyes.copy(p.position).add(v.set(Math.sin(at) * 30, 0.4, Math.cos(at) * 30));
    b.look = p.state === 'work' && p.noticed > 0.35 ? null : p.eyes;
    if (p.state === 'count') {
      const jab = Math.exp(-((p.t / 0.62 - n) * 5));
      const a = at - p.yaw;
      W.R.at.set(-0.12 + 0.2 * Math.sin(a), 1.26 + 0.03 * jab, 0.4 + 0.05 * jab);
      W.R.fingers.set(Math.sin(a), 0.05 - 0.15 * jab, Math.cos(a));
      W.R.palm.set(0.6, -0.7, 0);
      W.R.spread(0.05, 1);
      W.R.pole.set(0.8, -0.8, -0.2);
      W.nod = 0.05 * jab;
    } else if (p.state === 'lost') {
      // Up goes the cap, and he scratches.
      const s = Math.sin(now * 15) * 0.012 * (p.t < 2.4 ? 1 : 0);
      if (p.t < 2.6) {
        W.R.at.set(-0.11 + s, 1.66, 0.12);
        W.R.fingers.set(0.6, 0.75, -0.3);
        W.R.palm.set(0.6, -0.5, -0.5);
        W.R.pole.set(1, -0.2, 0.2);
      }
      W.hips.y += 0.02;
      p.eyes
        .copy(p.position)
        .add(v.set(Math.sin(p.yaw + Math.sin(p.t * 5) * 0.4) * 10, 0.2, Math.cos(p.yaw + Math.sin(p.t * 5) * 0.4) * 10));
      b.look = p.eyes;
    }
    b.quick = 6;
  },

  /** Runs. Stops dead for beetles. */
  tadhg(p, dt, st) {
    const b = p.body!;
    const W = b.want;
    const way = p.way!;
    const G = p.goal;
    b.glad = 0.9;
    if (p.state === 'ready') {
      // On his mark, one knee bent, already looking at the finish.
      W.hips.set(0, 0.74, 0.02);
      W.pelvis.x = 0.35;
      W.spine.x = 0.3;
      W.chest.x = 0.1;
      W.footL.set(0.1, 0.05, 0.24);
      W.footR.set(-0.1, 0.05, -0.32);
      W.L.at.set(0.2, 0.9, -0.05);
      W.R.at.set(-0.16, 1.0, 0.4);
      W.R.fingers.set(0.2, 0.2, 1);
      b.look = p.eyes.copy(st.dog.position).setY(st.dog.position.y + 0.5);
      b.quick = 8;
      return;
    }
    if (p.state === 'race') {
      const r = p.course!;
      const left = Math.hypot(r.to.x - p.position.x, r.to.z - p.position.z);
      if (left < 1.3) return p.enter('won');
      if (!r.flow.along(p.position.x, p.position.z, 5, v)) v.copy(r.to);
      G.yaw = Math.atan2(v.x - p.position.x, v.z - p.position.z);
      G.turn = 6;
      G.speed = p.greet >= 0 ? 4 : 5;
      p.greet = -1;
      if (Math.floor(p.t / 2.5) % 3 === 2) b.look = p.eyes.copy(st.dog.position).setY(st.dog.position.y + 0.5);
      return;
    }
    if (p.state === 'won') {
      // Both arms up and jumping, for as long as anybody could want.
      const hop = Math.abs(Math.sin(p.t * 6.5)) * Math.exp(-p.t * 0.25);
      W.hips.y += -0.07 + 0.1 * hop;
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.3 * S, 1.78 + 0.08 * hop, 0.08);
        h.fingers.set(0.15 * S, 1, 0);
        h.palm.set(0, 0, 1);
        h.pole.set(1, -0.2, 0.1);
      }
      W.chest.x = -0.12;
      b.quick = 13;
      b.glad = 1;
      if (p.t > 4.5) p.enter('look');
      return;
    }
    // Not off across the hill while she is on her way to see him.
    if (p.state === 'run' && (p.astray || p.asked)) return p.enter('beetle');
    if (p.state === 'run') {
      const to = p.from + pick(p.round, 1) * p.far;
      const on = Math.sign(to - p.s);
      const left = Math.abs(to - p.s);
      G.speed = p.talking || p.greet >= 0 ? 0 : Math.min(3.9, 0.9 + left * 0.9);
      follow(p, dt, on, 1.55);
      if (left < 0.4) p.enter(pick(p.round, 4) < 0.65 ? 'beetle' : 'look');
      return;
    }
    if (p.t > (p.state === 'beetle' ? 7 : 3.5) && !p.talking && p.noticed < 0.5)
      return p.enter(!p.asked ? 'run' : p.state === 'beetle' ? 'look' : 'beetle');
    if (p.t > 16 && !p.talking) return p.enter('run');
    if (p.state === 'beetle') {
      // Down on his hunkers, hands on his knees, and once a finger to see will it climb on.
      W.hips.set(0, 0.36, -0.1);
      W.pelvis.set(0.35, 0, 0);
      W.spine.set(0.35, 0, 0);
      W.chest.set(0.2, 0, 0);
      W.footL.set(0.15, 0.4, 0.05);
      W.footR.set(-0.14, 0.4, -0.08);
      W.knees.set(0.5, 0.5, 1);
      for (const S of [1, -1] as const) {
        const h = W.hand(S);
        h.at.set(0.12 * S, 0.5, 0.36);
        h.fingers.set(-0.4 * S, -0.5, 0.7);
        h.palm.set(0, -0.8, -0.5);
        h.pole.set(1, 0, -0.2);
      }
      if (p.t > 2.4 && p.t < 5.4) {
        W.R.at.set(-0.03, 0.13, 0.5);
        W.R.fingers.set(0.1, -0.5, 0.85);
        W.R.palm.set(0.2, -0.9, -0.3);
      }
      // There it goes, in fits and starts, across in front of him; and round his finger.
      const { beetle } = p.parts;
      const legs = p.t + 0.5 * Math.sin(p.t * 2.3);
      const [s, c] = [Math.sin(p.yaw) * b.scale, Math.cos(p.yaw) * b.scale];
      const [bx, bz] = [0.11 - 0.03 * legs, 0.56 + 0.035 * Math.sin(legs * 0.9)];
      beetle.visible = true;
      beetle.position.set(p.position.x + c * bx + s * bz, p.position.y, p.position.z - s * bx + c * bz);
      beetle.rotation.y = p.yaw - Math.PI / 2 + 0.5 * Math.cos(legs * 0.9);
      p.eyes.copy(beetle.position);
      b.look = p.noticed > 0.6 && p.t > 5.5 ? null : p.eyes;
      b.quick = 7;
      return;
    }
    // Getting his breath, and seeing who is watching.
    const puff = Math.sin(p.t * 9) * 0.02 * Math.exp(-p.t * 0.4);
    W.chest.x += puff;
    W.hips.y -= 0.01;
    for (const S of [1, -1] as const) {
      const h = W.hand(S);
      h.at.set(0.175 * S, 0.99, 0.05);
      h.fingers.set(-0.5 * S, -0.5, 0.6);
      h.palm.set(-S, 0, -0.3);
      h.pole.set(1, 0, -0.5);
    }
    const dog = st.dog.position;
    if (Math.hypot(dog.x - p.position.x, dog.z - p.position.z) < 10) b.look = p.eyes.copy(dog).setY(dog.y + 0.5);
  },
};
