/**
 * One animal worth meeting on every walk of the week. The herds and flocks live where they live; this
 * picks a moment when she has been walking a while with nothing to look at, and has something that
 * belongs there be doing something in front of her. Everything comes from out of sight, or from so far
 * off that nobody sees it come, and nothing is ever set down where she is about to tread.
 */
import * as THREE from 'three';
import { ColliderIndex } from '../../core/colliders';
import type { Rng } from '../../core/rng';
import type { Ctx, GameState, World } from '../../core/types';
import type { Wild } from './index';
import type { Roam } from './roam';
import { Flock } from './birds';

interface Meeting {
  /** What it is, for the tests and the log. */
  name: string;
  day: number;
  /** Metres of this walk behind her before it can happen. */
  after: number;
  /** Is this the place and the hour for it? */
  fits?: (st: GameState) => boolean;
  /** Sets it going, and says whether it could. */
  start: (st: GameState) => boolean;
  /** Everything that belongs to it and could be seen, with the length of each. */
  who: (each: Body) => void;
  /** Seconds that it lasts. */
  lasts: number;
  /** How much of the height of the picture one of them has to fill at its nearest, if not `PLAIN`. */
  size?: number;
  /** The deepest cover, as `World.coverAt` has it, that it can still be seen in. */
  cover?: number;
}
type Body = (x: number, y: number, z: number, long: number) => void;
/** About 30 points of a phone held upright. */
const PLAIN = 0.035;
/** Seconds in the picture before it counts as met. */
const ENOUGH = 2;
/** How often in a day the same thing is tried. */
const TRIES = 4;

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
/** How far out from the middle of the picture something on the water is easily seen, as parts of the way to its edge. */
const ASIDE = [0.5, -0.5, 0.65, -0.65, 0.8, -0.8];
const NIGHT = (st: GameState) => st.dayTime % 1 > 0.88 || st.dayTime % 1 < 0.1;

export class Meetings {
  readonly object = new THREE.Group();
  /** What she has met today, and seen for long enough to know it. */
  readonly had: string[] = [];
  /** What is in front of her now, if anything: seconds in the picture so far, the most of its height filled, and seconds left. */
  now: { it: Meeting; shown: number; most: number; left: number } | null = null;
  private readonly tried = new Map<Meeting, number>();
  private glance = 0;
  private readonly list: Meeting[];
  private readonly rng: Rng;
  private day = -1;
  private walked = 0;
  private wait = 0;
  private rest = 0;
  private solid: ColliderIndex;
  private crows: Flock | null = null;
  /** She has found him: the crows have no more business here, and nor has anything else. */
  private found = false;
  /** The gannets, while they are at the fish. */
  private diving: Flock | null = null;
  /** Seconds left of the seal going along with her, and of the choughs. */
  private company = 0;
  private dancing = 0;
  private readonly was = new THREE.Vector3();
  /** The way she has been going. */
  private readonly way = new THREE.Vector3(0, 0, 1);
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1);
  private readonly off: (() => void)[];

  constructor(
    private ctx: Ctx,
    private world: World,
    private wild: Wild,
    private roam: Roam,
    private folk: readonly { here: boolean; position: THREE.Vector3 }[],
  ) {
    this.rng = ctx.rng('meetings');
    this.solid = new ColliderIndex(world.colliders);
    // The mainland is only made when she first goes there, so it is asked for each time.
    const cliffs = ({ player }: GameState) => !!world.mainland?.climb?.some((p) => p.distanceToSquared(player.position) < 25 * 25);
    const strand = (st: GameState) => world.where === 'mainland' && !cliffs(st) && st.player.position.y < st.tide + 5;
    const flock = (get: () => Flock | null | undefined, long: number) => (each: Body) => {
      for (const { here, p } of get()?.birds ?? []) if (here > 0.3) each(p.x, p.y, p.z, long);
    };
    const seal = {
      start: (st: GameState) => this.seal(st),
      lasts: 26,
      size: 0.02,
      who: (each: Body) => {
        const { watching, up } = this.seals;
        if (watching && up) each(watching.x, watching.y + 0.3, watching.z, 0.6);
      },
    };
    const hares = (box: boolean) => ({
      start: (st: GameState) => this.hares(st, box),
      lasts: 24,
      cover: 0.2,
      who: (each: Body) => {
        for (const { p } of wild.hares.met) each(p.x, p.y + 0.3, p.z, 0.6);
      },
    });
    const pass = (get: () => Flock | null | undefined, long: number) => ({ who: flock(get, long), lasts: 11, size: 0.03 });
    const shore = () => wild.abroad?.flocks[wild.abroad.shore];
    const gulls = () => wild.abroad?.flocks[1];
    const home = () => wild.flocks.find((f) => f.sp === 'gull' && f.presence > 0.5);
    const boat = (st: GameState) => strand(st) && world.mainland!.sites.slip.position.distanceTo(st.player.position) < 90;
    this.list = [
      {
        name: 'choughs',
        day: 0,
        after: 45,
        fits: cliffs,
        start: (st) => this.choughs(st),
        who: flock(() => wild.abroad?.flocks[0], 0.8),
        lasts: 26,
        size: 0.025,
      },
      {
        name: 'shore birds',
        day: 0,
        after: 35,
        fits: strand,
        start: (st) => this.runners(st),
        who: flock(shore, 0.4),
        lasts: 16,
        size: 0.02,
      },
      { name: 'seal', day: 0, after: 20, fits: strand, ...seal },
      { name: 'gulls', day: 0, after: 8, fits: boat, start: () => !!gulls()?.pass(this.either()), ...pass(gulls, 1.35) },
      { name: 'seal', day: 1, after: 12, fits: (st) => !NIGHT(st), ...seal },
      {
        name: 'owl',
        day: 1,
        after: 70,
        fits: NIGHT,
        start: (st) => this.owl(st),
        who: (each) => wild.owl.mesh.visible && each(wild.owl.p.x, wild.owl.p.y, wild.owl.p.z, 1),
        lasts: 12,
      },
      { name: 'hares boxing', day: 2, after: 30, ...hares(true) },
      {
        name: 'sheep',
        day: 2,
        after: 25,
        start: (st) => this.sheep(st),
        who: (each) => wild.sheep.each((x, y, z, size) => each(x, y + 0.5, z, size)),
        lasts: 22,
      },
      { name: 'hare', day: 3, after: 30, ...hares(false) },
      { name: 'seal', day: 3, after: 12, fits: (st) => this.had.length > 0 && !NIGHT(st), ...seal },
      // Down to the slip with her, for whatever is going there.
      { name: 'gulls', day: 3, after: 70, fits: (st) => !NIGHT(st), start: () => !!home()?.pass(this.either()), ...pass(home, 1.35) },
      { name: 'crows', day: 4, after: 40, fits: (st) => this.crowsFit(st), start: () => this.hoodies(), ...pass(() => this.crows, 0.95) },
      { name: 'hare', day: 5, after: 40, fits: (st) => !st.grave, ...hares(false) },
      {
        name: 'fox',
        day: 5,
        after: 25,
        fits: (st) => !st.grave && st.dayTime % 1 > 0.7,
        start: (st) => this.roam.passing('fox', st),
        who: (each) => {
          for (const band of roam.bands)
            if (band.kind === 'fox' && band.out) for (const { q } of band.list) each(q.at.x, q.at.y + 0.3, q.at.z, 0.9);
        },
        lasts: 18,
        cover: 0.3,
      },
      { name: 'gannets', day: 6, after: 40, start: (st) => this.gannets(st), who: flock(() => this.diving, 1.9), lasts: 40, size: 0.03 },
      { name: 'seal', day: 6, after: 15, fits: () => this.had.length > 0, ...seal },
      // In off the sea, out of the wind.
      {
        name: 'gulls',
        day: 6,
        after: 18,
        fits: (st) => this.had.includes('gannets') && !NIGHT(st),
        start: () => !!home()?.pass(this.either()),
        ...pass(home, 1.35),
      },
      { name: 'hares boxing', day: 7, after: 40, ...hares(true) },
    ];
    this.off = [
      ctx.events.on('case:turn', ({ to }) => (this.found ||= to === 'found')),
      ctx.events.on('world:travel', () => {
        this.solid = new ColliderIndex(world.colliders);
        this.walked = 0;
      }),
    ];
  }

  update(dt: number, st: GameState): void {
    const day = st.week ? (st.weekDay ?? -1) : -1;
    if (day !== this.day) this.dawn(day);
    if (this.crows) {
      // Once he is found they are gone, and nobody sees them go.
      if (this.found && st.cinematic) this.crows.presence = this.crows.target = 0;
      this.crows.update(dt, st, this.world);
    }
    if (day < 0 || day > 7) return;
    const p = st.player;
    const out = p.mode === 'walk' && !p.riding && !p.boat && !p.play && !st.inside && !st.cinematic;
    if (this.company > 0) {
      this.company -= dt;
      if (this.company <= 0 || p.boat) this.goodbye(st);
    }
    if (!out) {
      // Not behind somebody who is talking.
      if (st.cinematic) {
        this.diving?.sated();
        this.diving = null;
      }
      this.walked = 0;
      // Somebody spoke to her: that was no fault of theirs.
      if (this.now) this.tried.set(this.now.it, (this.tried.get(this.now.it) ?? 1) - 1);
      this.now = null;
      this.was.copy(p.position);
      return;
    }
    const step = Math.hypot(p.position.x - this.was.x, p.position.z - this.was.z);
    this.was.copy(p.position);
    // Set down somewhere else.
    this.walked = step > 5 ? 0 : this.walked + step;
    const pace = Math.hypot(p.velocity.x, p.velocity.z);
    if (pace > 0.6) this.way.lerp(v.set(p.velocity.x / pace, 0, p.velocity.z / pace), 1 - Math.exp(-2.5 * dt)).normalize();
    if (this.now) this.watch(this.now, dt, st);
    this.rest -= dt;
    this.dancing -= dt;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 0.5;
    if (this.company > 0) this.beside(st);
    if (this.dancing > 0) this.dance(st);
    if (this.now || this.rest > 0 || pace < 1 || !p.grounded) return;
    const { camera } = this.ctx;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const m of this.list) {
      if (
        m.day !== day ||
        this.walked < m.after ||
        this.had.includes(m.name) ||
        (this.tried.get(m) ?? 0) >= TRIES ||
        (m.fits && !m.fits(st))
      )
        continue;
      if (!m.start(st)) continue;
      this.tried.set(m, (this.tried.get(m) ?? 0) + 1);
      this.now = { it: m, shown: 0, most: 0, left: m.lasts };
      this.roam.met();
      return;
    }
  }

  /** Has she really seen it? If not, by the time it is over, it can come again further on. */
  private watch(now: NonNullable<Meetings['now']>, dt: number, st: GameState): void {
    now.left -= dt;
    this.glance += dt;
    if (this.glance >= 0.1) {
      const size = now.it.size ?? PLAIN;
      const fills = this.fills(now.it, size * 0.6, st);
      if (fills > 0) now.shown += this.glance;
      now.most = Math.max(now.most, fills);
      this.glance = 0;
      if (now.shown >= ENOUGH && now.most >= size) {
        this.had.push(now.it.name);
        this.rest = 14;
        this.now = null;
        this.roam.met();
        return;
      }
    }
    if (now.left > 0) return;
    this.rest = 5;
    this.now = null;
  }
  /** How much of the height of the picture the biggest of them fills, leaving out any that fill less than `least` or have something in front of them. */
  private fills({ who, cover }: Meeting, least: number, { player, tide }: GameState): number {
    const { camera } = this.ctx;
    const c = camera.position;
    const high = 2 * Math.tan((camera.fov * Math.PI) / 360);
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let most = 0;
    who((x, y, z, long) => {
      const part = long / (Math.hypot(x - c.x, y - c.y, z - c.z) * high);
      if (part < least || part <= most || y < tide - 0.1 || !this.frustum.containsPoint(v.set(x, y, z))) return;
      if (cover && (this.world.coverAt?.(x, z) ?? 0) > cover) return;
      if (
        this.behind(player.position, x, y, z) ||
        this.folk.some((f) => f.here && this.behind(f.position, x, y, z)) ||
        !this.plain(x, y, z, false)
      )
        return;
      most = part;
    });
    return most;
  }
  /** Is somebody standing at `who` between her eye and the place? */
  private behind(who: THREE.Vector3, x: number, y: number, z: number): boolean {
    const c = this.ctx.camera.position;
    const dx = x - c.x;
    const dz = z - c.z;
    const far = dx * dx + dz * dz || 1;
    const t = ((who.x - c.x) * dx + (who.z - c.z) * dz) / far;
    if (t <= 0 || t >= 1) return false;
    const up = c.y + (y - c.y) * t - who.y;
    return up > 0 && up < 1.85 && Math.hypot(c.x + dx * t - who.x, c.z + dz * t - who.z) < 0.4;
  }
  /** Half the width of the picture, for something one metre off. */
  private get wide(): number {
    const { fov, aspect } = this.ctx.camera;
    return Math.tan((fov * Math.PI) / 360) * aspect;
  }
  /** Is this place to her right, 1, or to her left, -1? */
  private right({ player }: GameState, at: THREE.Vector3): number {
    return (at.z - player.position.z) * this.way.x - (at.x - player.position.x) * this.way.z > 0 ? 1 : -1;
  }
  private either(): number {
    return this.rng() < 0.5 ? 1 : -1;
  }
  private get seals() {
    return this.wild.abroad?.seals ?? this.wild.seals;
  }

  private dawn(day: number): void {
    this.day = day;
    this.had.length = 0;
    this.now = null;
    this.tried.clear();
    // The world works out its cover when it is first asked, which is better done now than in front of a hare.
    if (day > 0) this.world.coverAt?.(0, 0);
    this.walked = 0;
    this.rest = 0;
    this.found = false;
    if (this.crows && day !== 4) {
      this.crows.mesh.removeFromParent();
      this.crows.dispose();
      this.crows = null;
    }
    // Made while the day is opening, and drawn once with nothing in it, so that nothing stops when they are wanted.
    const field = this.world.sites.farField?.position;
    if (day === 4 && field && !this.crows) {
      const homes = Array.from({ length: 5 }, () => field.clone());
      this.crows = new Flock(this.ctx, 'crow', homes, this.ctx.rng('hoodies'), { fly: 1, low: 7, high: 13, radius: [6, 11] });
      this.object.add(this.crows.mesh);
    }
    // On the last evening the dolphins are in the bay.
    const pier = this.world.sites.landing.position;
    if (day === 7) this.wild.dolphins.visit(this.wild.deep(pier, 1, 45, 5)[0]);
  }

  // ---- the ground in front of her --------------------------------------------------

  /** Could she see something this high above the ground here? In the picture or not, unless `shown`. */
  private plain(x: number, y: number, z: number, shown: boolean): boolean {
    const c = this.ctx.camera.position;
    if (shown) {
      this.ball.center.set(x, y, z);
      this.ball.radius = 1;
      if (!this.frustum.intersectsSphere(this.ball)) return false;
    }
    const far = Math.hypot(x - c.x, y - c.y, z - c.z);
    for (let d = 1.5; d < far - 0.8; d += 1.2) {
      const t = d / far;
      const px = c.x + (x - c.x) * t;
      const py = c.y + (y - c.y) * t;
      const pz = c.z + (z - c.z) * t;
      if (this.world.heightAt(px, pz) > py || this.solid.blocks(px, py, pz, 0.05)) return false;
    }
    return true;
  }
  private lies(x: number, z: number, tide: number): boolean {
    const h = this.world.heightAt;
    const y = h(x, z);
    return (
      y > tide + 0.5 &&
      Math.abs(h(x + 0.8, z) - h(x - 0.8, z)) < 0.9 &&
      Math.abs(h(x, z + 0.8) - h(x, z - 0.8)) < 0.9 &&
      !this.solid.blocks(x, y + 0.3, z, 0.6)
    );
  }
  private readonly course = new THREE.Vector3();
  private readonly along = new THREE.Vector3();
  /** Where she will be in `metres`, if she keeps to the path she is on, or straight on if she is on none: the place in `course`, the direction in `along`. */
  private onward(st: GameState, metres: number): void {
    const p = st.player.position;
    this.along.copy(this.way);
    this.course.copy(p).addScaledVector(this.way, metres);
    const { mainland, sites, where } = this.world;
    let best: THREE.Vector3[] | null = null;
    let at = 0;
    let least = 7;
    const look = (path: THREE.Vector3[] | undefined) => {
      for (let i = 0; path && i < path.length; i++) {
        const d = Math.hypot(path[i].x - p.x, path[i].z - p.z);
        if (d < least) {
          least = d;
          best = path;
          at = i;
        }
      }
    };
    if (where === 'mainland') {
      look(mainland?.climb);
      look(mainland?.road);
    } else for (const { points } of sites.paths) look(points);
    if (!best) return;
    const path: THREE.Vector3[] = best;
    const next = path[Math.min(at + 2, path.length - 1)];
    const last = path[Math.max(at - 2, 0)];
    const on = (next.x - last.x) * this.way.x + (next.z - last.z) * this.way.z > 0 ? 1 : -1;
    let left = metres;
    let i = at;
    for (; path[i + on]; i += on) {
      left -= Math.hypot(path[i + on].x - path[i].x, path[i + on].z - path[i].z);
      if (left <= 0) break;
    }
    // The path runs out before that.
    if (left > 0) return;
    const [a, b] = [path[i], path[i + on]];
    this.along.set(b.x - a.x, 0, b.z - a.z).normalize();
    this.course.copy(b);
  }
  /** Somewhere to stand `near` to `far` metres on, and from `in` to `out` to one side or the other, that she will have in front of her. */
  private ahead(
    st: GameState,
    near: number,
    far: number,
    inner: number,
    outer: number,
    ok: (at: THREE.Vector3) => boolean,
  ): THREE.Vector3 | null {
    for (let i = 0; i < 22; i++) {
      this.onward(st, this.rng.range(near, far));
      const s = this.rng.range(inner, outer) * (this.rng() < 0.5 ? -1 : 1);
      const x = this.course.x + this.along.z * s;
      const z = this.course.z - this.along.x * s;
      if (!this.lies(x, z, st.tide)) continue;
      const at = new THREE.Vector3(x, this.world.heightAt(x, z), z);
      if (ok(at)) return at;
    }
    return null;
  }
  /** Round `at`, `n` places to stand. */
  private about(at: THREE.Vector3, n: number, r: number, tide: number): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < n * 8 && out.length < n; i++) {
      const a = this.rng() * 6.283;
      const d = Math.sqrt(this.rng()) * r;
      const x = at.x + Math.sin(a) * d;
      const z = at.z + Math.cos(a) * d;
      if (this.lies(x, z, tide - 0.4) && out.every((o) => Math.hypot(o.x - x, o.z - z) > 0.6))
        out.push(new THREE.Vector3(x, this.world.heightAt(x, z), z));
    }
    return out;
  }
  /** The nearest water at least `deep` metres deep in front of her, from `near` to `far` metres off, well inside the picture but clear of her back. */
  private water(st: GameState, near: number, far: number, deep: number): THREE.Vector3 | null {
    const c = this.ctx.camera.position;
    const p = st.player.position;
    const back = Math.max(0, (p.x - c.x) * this.way.x + (p.z - c.z) * this.way.z);
    const wide = Math.min(0.75, this.wide);
    for (let r = near; r <= far; r += 3)
      for (const part of ASIDE) {
        const on = r + back;
        const side = Math.sign(part) * Math.max(0.14, Math.abs(part) * wide) * on;
        const x = c.x + this.way.x * on - this.way.z * side;
        const z = c.z + this.way.z * on + this.way.x * side;
        if (this.world.heightAt(x, z) < st.tide - deep && this.plain(x, st.tide + 0.5, z, false)) return new THREE.Vector3(x, st.tide, z);
      }
    return null;
  }

  // ---- who she meets ---------------------------------------------------------------

  /** Choughs, up over the edge of the cliff, and along beside her on the wind for the fun of it. */
  private choughs(st: GameState): boolean {
    const flock = this.wild.abroad?.flocks[0];
    if (!flock || !this.brink(st)) return false;
    // In off the edge of the cliff, close by her, and then they play over the drop.
    flock.dance(this.edge, 9, null);
    if (!flock.pass(this.right(st, this.edge))) return false;
    this.ctx.events.emit('wildlife:call', { kind: 'chough', position: this.edge });
    this.dancing = 26;
    return true;
  }
  private readonly edge = new THREE.Vector3();
  /** Finds the air off the edge of the cliff beside her and a little on, at the height of her eyes. False if there is no edge near. */
  private brink(st: GameState): boolean {
    const p = st.player.position;
    for (const out of [11, 15, 20, 26])
      for (const side of [1, -1]) {
        const x = p.x + this.way.x * 25 + this.way.z * out * side;
        const z = p.z + this.way.z * 25 - this.way.x * out * side;
        if (this.world.heightAt(x, z) > p.y - 7) continue;
        this.edge.set(x, p.y + 1.5, z);
        return this.plain(x, p.y + 2.5, z, false);
      }
    return false;
  }
  private dance(st: GameState): void {
    const flock = this.wild.abroad?.flocks[0];
    if (flock && this.brink(st)) flock.dance(this.edge, 9, null);
  }

  /** The small birds of the tide's edge come in together, and run before her along the wet sand. */
  private runners(st: GameState): boolean {
    const { abroad } = this.wild;
    const flock = abroad?.flocks[abroad.shore];
    if (!flock) return false;
    const at = this.ahead(st, 40, 50, 0, 3, (q) => this.plain(q.x, q.y + 0.2, q.z, true));
    const places = at ? this.about(at, flock.birds.length, 3, st.tide) : [];
    if (!at || places.length < 3) return false;
    const from = at.clone().addScaledVector(this.way, 40);
    from.y = at.y + 4;
    flock.gather(places, from);
    return true;
  }

  /** A seal comes up off the shore to see who it is, and goes along with her as far as it can. */
  private seal(st: GameState): boolean {
    const { seals } = this;
    const at = this.water(st, 7, 34, 1.3);
    if (!at) return false;
    seals.watch(at, st.tide);
    if (!seals.watching) return false;
    this.company = 40;
    return true;
  }
  private beside(st: GameState): void {
    const { seals } = this;
    const at = seals.watching;
    const p = st.player.position;
    if (!at) return;
    // Not until she has nearly passed it.
    const on = (at.x - p.x) * this.way.x + (at.z - p.z) * this.way.z;
    if (on > 4) return;
    const next = this.water(st, 7, 34, 1.3);
    if (next) seals.watch(next, st.tide);
    else if (Math.hypot(at.x - p.x, at.z - p.z) > 45) this.goodbye(st);
  }
  private goodbye(st: GameState): void {
    this.company = 0;
    this.wild.seals.watch(null, st.tide);
    this.wild.abroad?.seals.watch(null, st.tide);
  }

  private owl(st: GameState): boolean {
    const { owl } = this.wild;
    if (owl.t >= 0) return false;
    // Not where there are trees between.
    // She is five seconds coming, and has to cross in front of where she will be by then.
    const { x: vx, z: vz } = st.player.velocity;
    const p = v2.copy(st.player.position).addScaledVector(this.way, 5 * Math.hypot(vx, vz));
    for (const side of [-9, -5, 0, 5, 9]) {
      const x = p.x + this.way.x * 13 + this.way.z * side;
      const z = p.z + this.way.z * 13 - this.way.x * side;
      if (!this.plain(x, this.world.heightAt(x, z) + 2.2, z, false)) return false;
    }
    // Slantwise and along with her where the picture is narrow, or she would be over it in a second.
    owl.fly(p, this.way.x, this.way.z, this.wide < 0.5 ? 0.9 : -0.16);
    return true;
  }

  /** A hare coming down the road with its mind on something else, or two of them settling something by the side of it. They keep to one side, where her own back does not hide them. */
  private hares(st: GameState, box: boolean): boolean {
    // Round a bend or over a rise if there is one, and otherwise as far off as it can be made out.
    const near = (q: THREE.Vector3) => Math.hypot(q.x - st.player.position.x, q.z - st.player.position.z) < 46;
    const clear = (q: THREE.Vector3) => !this.folk.some((f) => f.here && f.position.distanceToSquared(q) < 64);
    const at = this.ahead(
      st,
      30,
      60,
      1.3,
      3,
      (q) => clear(q) && (this.world.coverAt?.(q.x, q.z) ?? 0) < 0.15 && this.plain(q.x, q.y + 0.4, q.z, true) !== near(q),
    );
    if (!at) return false;
    // Her right is along turned a quarter to the right.
    const hand = (at.x - this.course.x) * -this.along.z + (at.z - this.course.z) * this.along.x > 0 ? 1 : -1;
    const other = this.about(at, 6, box ? 1.6 : 4, st.tide).find(
      (q) => q.distanceTo(at) > (box ? 0.7 : 2) && !(near(q) && this.plain(q.x, q.y + 0.4, q.z, true)),
    );
    return !!other && this.wild.hares.meet(st.player.position, at, other, box, hand);
  }

  /** Sheep by the side of the way, and every head comes up. */
  private sheep(st: GameState): boolean {
    const p = st.player.position;
    // As near the way as they can stand on a narrow picture, or they would be past the edge of it before they were big enough to see.
    // Some of them run on along the road before her when she comes, so they need not stand on it.
    const off = this.wide < 0.5 ? 5.5 : 8;
    const at = this.ahead(st, 45, 80, off, off + 4, (q) => {
      for (let i = 0; i < 6; i++) if (!this.lies(q.x + Math.sin(i * 1.047) * 6, q.z + Math.cos(i * 1.047) * 6, st.tide)) return false;
      return !this.plain(q.x, q.y + 0.7, q.z, true) || Math.hypot(q.x - p.x, q.z - p.z) > 72;
    });
    return !!at && this.wild.sheep.flit(p, at);
  }

  /** Fish close in, and the gannets have found them. */
  private gannets(st: GameState): boolean {
    const at = this.water(st, 18, 52, 1.5);
    const flock = this.wild.flocks.find((f) => f.sp === 'gannet' && f.presence > 0.5);
    if (!at || !flock) return false;
    this.diving = flock;
    flock.shoal(at, this.ctx.quality === 'low' ? 5 : 9, 60);
    // They come over her on their way to it.
    flock.pass(-this.right(st, at), 15);
    return true;
  }

  // ---- Thursday --------------------------------------------------------------------

  private crowsFit(st: GameState): boolean {
    const field = this.world.sites.farField?.position;
    if (!field || this.found || st.dayTime % 1 > 0.4 || st.dayTime % 1 < 0.28) return false;
    // They are on the way to it, and gone before she is there.
    return st.player.position.distanceTo(field) > 110;
  }
  /** Hooded crows, low out of the mist behind her, across in front, and on to where Manus is. */
  private hoodies(): boolean {
    if (!this.crows?.pass(this.either())) return false;
    this.crows.presence = this.crows.target = 1;
    this.ctx.events.emit('wildlife:call', { kind: 'crow', position: this.crows.birds[0].p });
    return true;
  }

  dispose(): void {
    for (const f of this.off) f();
    this.crows?.dispose();
    this.object.removeFromParent();
  }
}
