/**
 * A family of otters at the water's edge, a mother and two cubs: fishing, eating
 * what they catch, wrestling in the sand, and drying off in the seaweed.
 */
import * as THREE from 'three';
import type { Ctx, GameState, World } from '../../core/types';
import type { Rng } from '../../core/rng';
import { PELTS } from './pelts';
import { clamp, damp, smooth, wrapAngle, type BoneDef } from '../rig';
import { Clay, withParts, type Shape } from './beasts';
import { Herd } from './herds';
import type { Spray } from './spray';

function otter(cell: number): Shape {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, at: [0, 0.15, -0.1] },
    { name: 'chest', parent: 'body', at: [0, 0.16, 0.05] },
    { name: 'neck', parent: 'chest', at: [0, 0.18, 0.22] },
    { name: 'head', parent: 'neck', at: [0, 0.215, 0.33] },
    { name: 'foreL', parent: 'chest', at: [0.055, 0.14, 0.2] },
    { name: 'foreR', parent: 'chest', at: [-0.055, 0.14, 0.2] },
    { name: 'hindL', parent: 'body', at: [0.06, 0.14, -0.2] },
    { name: 'hindR', parent: 'body', at: [-0.06, 0.14, -0.2] },
    { name: 'tail', parent: 'body', at: [0, 0.14, -0.27] },
    { name: 'tip', parent: 'tail', at: [0, 0.1, -0.47] },
    { name: 'fish', parent: 'head', at: [0, 0.19, 0.42] },
  ];
  const c = new Clay(bones);
  c.add('body', [0, 0.145, -0.2], [0, 0.155, -0.02], 0.088, 0.087, 0.05, { soft: 0.04 });
  c.add('chest', [0, 0.155, 0.0], [0, 0.16, 0.18], 0.087, 0.073, 0.05, { soft: 0.04 });
  c.add('neck', [0, 0.175, 0.2], [0, 0.21, 0.32], 0.064, 0.056, 0.05, { soft: 0.03 });
  // Broad flat head, blunt muzzle, small round ears.
  c.add('head', [0, 0.222, 0.34], [0, 0.212, 0.375], 0.057, 0.047, 0.03, { squash: [{ n: [0, 1, 0], s: 0.84 }] });
  c.add('head', [0, 0.205, 0.395], [0, 0.2, 0.427], 0.041, 0.035, 0.02, { squash: [{ n: [0, 1, 0], s: 0.78 }] });
  c.add('head', [0, 0.216, 0.448], [0, 0.215, 0.453], 0.0135, 0.0125, 0.008);
  c.pair('head', [0.046, 0.253, 0.325], [0.051, 0.262, 0.322], 0.0165, 0.013, 0.005);
  c.pair('foreL', [0.055, 0.14, 0.19], [0.062, 0.035, 0.205], 0.036, 0.022, 0.03);
  c.pair('foreL', [0.062, 0.018, 0.205], [0.064, 0.014, 0.245], 0.026, 0.023, 0.012, { squash: [{ n: [0, 1, 0], s: 0.6 }] });
  c.pair('hindL', [0.058, 0.13, -0.19], [0.072, 0.04, -0.2], 0.055, 0.025, 0.04);
  c.pair('hindL', [0.072, 0.018, -0.2], [0.075, 0.014, -0.135], 0.03, 0.028, 0.014, { squash: [{ n: [0, 1, 0], s: 0.6 }] });
  // The rudder: thick where it starts, tapering to nothing.
  c.add('tail', [0, 0.14, -0.26], [0, 0.1, -0.46], 0.057, 0.032, 0.05, { soft: 0.04, squash: [{ n: [0, 1, 0], s: 0.85 }] });
  c.add('tip', [0, 0.1, -0.46], [0, 0.06, -0.72], 0.032, 0.011, 0.02, { soft: 0.02 });
  const brown = new THREE.Color(0x6a4a33);
  const dark = new THREE.Color(0x3d291d);
  const pale = new THREE.Color(0xb79b78);
  const shape = c.build(
    [
      [-0.16, -0.035, -0.76],
      [0.16, 0.3, 0.5],
    ],
    cell,
    (_x, y, z, n, b, o) => {
      o.copy(brown).lerp(dark, smooth(0.2, 0.9, n.y) * 0.45);
      // Throat, cheeks and chest.
      if (b === 'head' || b === 'neck' || b === 'chest') o.lerp(pale, smooth(0.1, -0.5, n.y + (y - 0.2) * 3) * smooth(0.02, 0.2, z));
      if (z > 0.452 && y > 0.205 && b === 'head') o.setHex(0x120d0c);
      if (y < 0.03 && b !== 'tip') o.copy(dark);
    },
    [{ at: [0.0335, 0.235, 0.391], r: 0.0068 }],
  );
  // A fish crosswise in the mouth; when there is none it is drawn back into the neck.
  const body = new THREE.SphereGeometry(1, 10, 7).scale(0.082, 0.023, 0.011).translate(-0.012, 0.183, 0.43);
  const fin = new THREE.ConeGeometry(0.024, 0.04, 5)
    .scale(1, 1, 0.25)
    .rotateZ(-Math.PI / 2)
    .translate(-0.1, 0.183, 0.43);
  shape.geometry = withParts(shape.geometry, [body, fin], c.id('fish'), (n, o) => o.setHex(n.y > 0.35 ? 0x3f5e66 : 0xc9d6d8));
  return shape;
}

type Doing = 'swim' | 'dive' | 'home' | 'eat' | 'roll' | 'chase' | 'look' | 'rest' | 'away' | 'float';
interface Otter {
  p: THREE.Vector3;
  yaw: number;
  speed: number;
  pitch: number;
  roll: number;
  do: Doing;
  t: number;
  /** Time in this. */
  s: number;
  hop: number;
  size: number;
  up: number;
  fish: number;
  belly: number;
  wet: number;
  shake: number;
  to: THREE.Vector3;
  lope: number;
  sink: number;
}

const v = new THREE.Vector3();

export class Otters extends Herd {
  readonly list: Otter[] = [];
  /** Where they come ashore, and the way to the sea. */
  readonly holt = new THREE.Vector3();
  private sea = 0;
  private pool = new THREE.Vector3();
  private squeal = 0;
  constructor(
    ctx: Ctx,
    private world: World,
    place: { at: THREE.Vector3; sea: number } | undefined,
    rng: Rng,
    private spray: Spray,
  ) {
    super(ctx, otter(ctx.quality === 'high' ? 0.0105 : ctx.quality === 'medium' ? 0.013 : 0.017), 3, rng, 'otter', 0.62, true, 0.9);
    if (ctx.quality !== 'low') this.crowd.pelt(ctx.quality === 'high' ? 8 : 5, 0.0034, 9, PELTS.otter);
    if (!place) return;
    this.holt.copy(place.at);
    this.sea = place.sea;
    for (let i = 0; i < 3; i++)
      this.list.push({
        p: place.at.clone().add(v.set(rng.range(-1.5, 1.5), 0, rng.range(-1.5, 1.5))),
        yaw: rng() * 6.28,
        speed: 0,
        pitch: 0,
        roll: 0,
        do: i ? 'chase' : 'rest',
        t: 5 + rng() * 5,
        s: 0,
        hop: rng() * 6,
        size: i ? 0.78 - i * 0.03 : 1.12,
        up: 0,
        fish: 0,
        belly: 0,
        wet: 0,
        shake: 0,
        to: new THREE.Vector3(),
        lope: 0,
        sink: 0,
      });
  }

  /** One of them with a fish, for anything that would like it. */
  get catch(): THREE.Vector3 | null {
    if (this.presence < 0.9) return null;
    const o = this.list.find((q) => q.do === 'eat' && q.fish > 0.9 && q.s > 1);
    return o ? o.p : null;
  }
  /** It has been taken. */
  robbed(): void {
    const o = this.list.find((q) => q.do === 'eat' && q.fish > 0);
    if (!o) return;
    o.fish = 0;
    this.turn(o, 'look', 3.5);
    this.cry(o.p);
  }
  private cry(at: THREE.Vector3) {
    if (this.time < this.squeal) return;
    this.squeal = this.time + 2.5;
    if (at.distanceToSquared(this.ctx.camera.position) < 60 * 60) this.ctx.events.emit('wildlife:call', { kind: 'otter', position: at });
  }
  private turn(o: Otter, to: Doing, t: number) {
    o.do = to;
    o.t = t;
    o.s = 0;
  }
  private ashore(o: Otter) {
    const a = this.rng() * 6.283;
    const r = this.rng() * 2.6;
    o.to.set(this.holt.x + Math.sin(a) * r, 0, this.holt.z + Math.cos(a) * r);
  }

  protected tick(dt: number, st: GameState) {
    const { rot, off } = this.crowd;
    const B = this.bone;
    const h = this.world.heightAt;
    if (!this.list.length || this.holt.distanceToSquared(this.ctx.camera.position) > 170 * 170) return;
    // Deep enough to dive in, off the place where they land. It moves with the tide.
    let r = 5;
    do {
      r += 2.5;
      this.pool.set(this.holt.x + Math.sin(this.sea) * r, st.tide, this.holt.z + Math.cos(this.sea) * r);
    } while (r < 40 && h(this.pool.x, this.pool.z) > st.tide - 0.9);
    const pl = st.player.position;
    const dog = st.dog.position;
    const [mum, ...cubs] = this.list;
    for (let i = 0; i < 3; i++) {
      if (i >= this.presence * 3) break;
      const o = this.list[i];
      o.t -= dt;
      o.s += dt;
      const dp = Math.hypot(pl.x - o.p.x, pl.z - o.p.z);
      const dd = Math.hypot(dog.x - o.p.x, dog.z - o.p.z);
      const near = Math.min(dp, dd);
      const who = dp < dd ? pl : dog;
      const face = Math.atan2(who.x - o.p.x, who.z - o.p.z);
      const ground = h(o.p.x, o.p.z);
      const afloat = ground < st.tide - 0.16;
      let want = o.yaw;
      let speed = 0;
      let turn = 5;
      let up = 0;
      let belly = 0;
      let sink = 0;
      let bite = 0;
      let wag = 0;

      // Too close: into the water, and from there they look at you.
      if (near < 6.5 && o.do !== 'away' && o.do !== 'dive' && !afloat) {
        this.turn(o, 'away', 9);
        this.cry(o.p);
      } else if (near > 6.5 && near < 17 && !afloat && (o.do === 'roll' || o.do === 'chase' || o.do === 'rest') && o.s > 1.5)
        this.turn(o, 'look', 3 + this.rng() * 2);

      switch (o.do) {
        case 'away':
          want = Math.atan2(this.pool.x - o.p.x, this.pool.z - o.p.z);
          speed = afloat ? 2 : 3.6;
          if (afloat && ground < st.tide - 0.7) this.turn(o, 'dive', 1.8);
          else if (o.t < 0) this.turn(o, 'swim', 6);
          break;
        case 'dive': {
          sink = 1;
          speed = 1.9;
          want = Math.atan2(this.pool.x - o.p.x, this.pool.z - o.p.z) + Math.sin(this.time * 0.8 + i * 2) * 1.6;
          if (ground > st.tide - 0.6) want = this.sea;
          if (o.t < 0) {
            // Up it comes, as often as not with something.
            const quiet = near > 9;
            o.fish = quiet && this.rng() < 0.6 ? 1 : 0;
            this.spray.splash(o.p, st.tide, 0.5);
            if (o.fish) {
              this.ashore(o);
              this.turn(o, 'home', 25);
            } else this.turn(o, this.rng() < 0.35 ? 'float' : 'swim', 4 + this.rng() * 5);
          }
          break;
        }
        case 'swim':
          speed = near < 22 ? 0.35 : 1.1;
          want = near < 22 ? face : Math.atan2(this.pool.x - o.p.x, this.pool.z - o.p.z) + Math.sin(this.time * 0.4 + i * 2.1) * 1.9;
          turn = 2.5;
          if (o.t < 0) {
            if (near > 11 && this.rng() < 0.4) {
              this.ashore(o);
              this.turn(o, 'home', 25);
            } else if (ground < st.tide - 0.6) {
              this.turn(o, 'dive', 2.5 + this.rng() * 3);
              this.spray.splash(o.p, st.tide, 0.7);
            } else o.t = 1;
          }
          break;
        case 'float':
          // On its back, paws on its chest, going nowhere.
          belly = 1;
          want = o.yaw + 0.15;
          if (o.t < 0 || near < 6) this.turn(o, 'swim', 2 + this.rng() * 3);
          break;
        case 'home': {
          const d = Math.hypot(o.to.x - o.p.x, o.to.z - o.p.z);
          want = Math.atan2(o.to.x - o.p.x, o.to.z - o.p.z);
          speed = afloat ? 1.7 : Math.min(2.3, 0.6 + d);
          if (d < 0.5 || o.t < 0) {
            if (o.wet > 0.5) o.shake = 1.1;
            this.turn(o, o.fish ? 'eat' : i ? 'chase' : 'roll', o.fish ? 11 : 6 + this.rng() * 4);
          }
          break;
        }
        case 'eat':
          bite = smooth(1, 1.4, o.s);
          if (o.t < 0) {
            o.fish = 0;
            this.turn(o, i ? 'chase' : 'roll', 6 + this.rng() * 4);
          }
          break;
        case 'roll':
          belly = smooth(0.2, 0.7, o.s) * smooth(0, 0.7, o.t);
          wag = 1;
          if (o.t < 0) this.turn(o, 'rest', 4 + this.rng() * 6);
          break;
        case 'chase': {
          // Round and round, over and under.
          const other = i ? cubs[2 - i] : mum;
          const d = Math.hypot(other.p.x - o.p.x, other.p.z - o.p.z);
          want = Math.atan2(other.p.x - o.p.x, other.p.z - o.p.z);
          const bout = (o.s * 0.23 + i * 0.5) % 1;
          if (other.do !== 'chase') this.turn(o, 'rest', 3);
          else if (i === 1 && bout < 0.5) {
            want = Math.atan2(this.holt.x - o.p.x, this.holt.z - o.p.z) + 1.25 + 0.5 * Math.sin(o.s * 1.7);
            speed = 2.2;
          } else if (d > 0.5) speed = Math.min(2.7, 1 + d * 1.4);
          else {
            // Caught: a tumble.
            up = 0.7 * Math.max(0, Math.sin(o.s * 3 + i * 3.14));
            belly = Math.max(0, Math.sin(o.s * 3 + i * 3.14 + 3.14));
            if (this.rng() < dt * 0.4) this.cry(o.p);
          }
          if (o.t < 0) this.turn(o, 'rest', 3 + this.rng() * 4);
          break;
        }
        case 'look':
          up = 1;
          want = face;
          turn = 4;
          if (o.t < 0) this.turn(o, near < 11 ? 'away' : i ? 'chase' : 'rest', 7);
          break;
        case 'rest':
          up = o.s % 7 < 1.8 ? 0.35 : 0;
          if (o.t < 0) {
            const k = this.rng();
            if (i && k < 0.45 && cubs.every((c) => c.do === 'rest' || c.do === 'chase'))
              for (const c of cubs) this.turn(c, 'chase', 9 + this.rng() * 5);
            else if (k < 0.6) this.turn(o, 'roll', 5);
            else this.turn(o, 'away', 12);
          }
          break;
      }

      // Not into walls or up cliffs.
      o.yaw = wrapAngle(o.yaw + clamp(wrapAngle(want - o.yaw) * 1.6, -1, 1) * dt * turn);
      o.speed = damp(o.speed, speed, 5, dt);
      const s = Math.sin(o.yaw);
      const c = Math.cos(o.yaw);
      const nx = o.p.x + s * o.speed * dt;
      const nz = o.p.z + c * o.speed * dt;
      const ahead = h(nx + s * 0.3, nz + c * 0.3);
      if (Math.abs(ahead - ground) < 0.6 || ahead < st.tide - 0.2) {
        o.p.x = nx;
        o.p.z = nz;
      } else o.yaw += dt * 4;
      for (const q of this.list) {
        if (q === o) continue;
        const ax = o.p.x - q.p.x;
        const az = o.p.z - q.p.z;
        const a = Math.hypot(ax, az);
        const room = o.do === 'chase' && q.do === 'chase' ? 0.2 : 0.42;
        if (a < room && a > 0.001) {
          o.p.x += (ax / a) * (room - a) * dt * 5;
          o.p.z += (az / a) * (room - a) * dt * 5;
        }
      }

      const g = h(o.p.x, o.p.z);
      const float = g < st.tide - 0.16;
      o.wet = float ? 1 : Math.max(0, o.wet - dt * 0.05);
      o.shake = Math.max(0, o.shake - dt);
      const under = smooth(0, 1, o.sink);
      o.sink = damp(o.sink, float ? sink : 0, sink ? 2.6 : 5, dt);
      const sea = st.tide - 0.135 * o.size - under * 0.75 + 0.02 * Math.sin(this.time * 1.7 + i * 2);
      const y = float ? Math.max(sea, g) : g;
      o.p.y = damp(o.p.y, y, float ? 9 : 16, dt);
      o.up = damp(o.up, float ? 0 : up, 6, dt);
      o.belly = damp(o.belly, belly, 6, dt);
      const slope = float ? 0 : Math.atan2(h(o.p.x + s * 0.3, o.p.z + c * 0.3) - h(o.p.x - s * 0.3, o.p.z - c * 0.3), 0.6);
      // Over the top of the dive, back arched, tail last.
      const dip = float ? -1.1 * Math.max(0, sink - o.sink) + 0.5 * Math.max(0, o.sink - sink) : 0;
      o.pitch = damp(o.pitch, slope + dip, 9, dt);
      if (under > 0.97) continue;

      rot.fill(0);
      off.fill(0);
      const run = float ? 0 : smooth(0.15, 1.2, Math.abs(o.speed));
      o.hop += dt * (float ? 5 + 3 * Math.abs(o.speed) : 5.5 + 5.2 * Math.abs(o.speed));
      const a = o.hop;
      // On land a humping bound, the back a bow that bends and opens.
      const arch = run * (0.5 + 0.5 * Math.sin(a));
      off[B.body + 1] = run * 0.055 * Math.max(0, Math.sin(a + 0.6));
      rot[B.body] = run * 0.32 * Math.sin(a + 0.9);
      rot[B.chest] = 0.62 * arch - run * 0.62 * Math.sin(a + 0.9) * 0.6;
      rot[B.neck] = -0.35 * arch;
      rot[B.head] = -0.2 * arch;
      rot[B.foreL] = -run * 0.85 * Math.sin(a - 0.3);
      rot[B.foreR] = -run * 0.85 * Math.sin(a - 0.65);
      rot[B.hindL] = run * 0.8 * Math.sin(a + 0.5);
      rot[B.hindR] = run * 0.8 * Math.sin(a + 0.2);
      rot[B.tail] = 0.12 - run * 0.4 * Math.sin(a - 0.6);
      rot[B.tip] = -0.1 - run * 0.35 * Math.sin(a - 1.4);
      rot[B.tail + 1] = 0.22 * Math.sin(this.time * 1.1 + i * 2) * (1 - run);
      if (float) {
        // Head and back showing, rudder sculling behind.
        const f = 1 - o.belly;
        rot[B.neck] = -0.35 * f;
        rot[B.head] = 0.3 * f;
        rot[B.foreL] = rot[B.foreR] = 1.1 * f;
        rot[B.hindL] = (0.9 + 0.5 * Math.sin(a * 1.6)) * f;
        rot[B.hindR] = (0.9 - 0.5 * Math.sin(a * 1.6)) * f;
        rot[B.tail + 1] = 0.35 * Math.sin(a);
        rot[B.tip + 1] = 0.45 * Math.sin(a - 1);
        rot[B.body + 1] = 0.08 * Math.sin(a + 1.5);
      }
      if (o.up > 0.01) {
        // Up like a post on hind feet and tail, paws hanging.
        const k = o.up;
        rot[B.body] -= 1.12 * k;
        off[B.body + 1] += 0.05 * k;
        off[B.body + 2] -= 0.09 * k;
        rot[B.chest] -= 0.12 * k;
        rot[B.neck] += 0.45 * k;
        rot[B.head] += 0.72 * k;
        rot[B.hindL] += 1.1 * k;
        rot[B.hindR] += 1.1 * k;
        rot[B.tail] += 0.95 * k;
        rot[B.foreL] += 0.65 * k;
        rot[B.foreR] += 0.55 * k;
        rot[B.neck + 1] = 0.5 * Math.sin(this.time * 1.3 + i) * smooth(0.5, 1, k);
      }
      if (bite > 0 && !float) {
        // Held down with both paws, head on one side, chewing.
        rot[B.neck] += 0.5 * bite;
        rot[B.head] += (0.3 + 0.13 * Math.sin(this.time * 13)) * bite;
        rot[B.head + 2] = 0.38 * Math.sin(this.time * 0.9 + i) * bite;
        rot[B.chest] += 0.16 * bite;
        rot[B.foreL] -= 0.35 * bite;
        rot[B.foreR] -= 0.3 * bite;
        off[B.body + 1] -= 0.012 * bite;
      }
      let roll = 0;
      if (o.belly > 0.01) {
        roll = Math.PI * o.belly;
        const k = o.belly;
        const w = Math.sin(this.time * 9 + i * 2) * wag * k;
        rot[B.body + 1] += 0.3 * w;
        rot[B.chest + 1] -= 0.55 * w;
        rot[B.tail + 1] -= 0.5 * w;
        rot[B.foreL] += (0.5 + 0.4 * Math.sin(this.time * 7)) * k;
        rot[B.foreR] += (0.5 - 0.4 * Math.sin(this.time * 7)) * k;
        rot[B.hindL] -= (0.4 + 0.3 * Math.sin(this.time * 8)) * k;
        rot[B.hindR] -= (0.4 - 0.3 * Math.sin(this.time * 8)) * k;
        rot[B.neck] += (float ? 0.42 : -0.25) * k;
        rot[B.head] += (float ? 0.3 : 0) * k;
      }
      if (o.shake > 0) {
        const w = Math.sin(o.shake * 46) * Math.sin(Math.min(1, o.shake) * Math.PI);
        rot[B.chest + 2] = 0.5 * w;
        rot[B.head + 2] = -0.4 * w;
        rot[B.body + 2] = -0.3 * w;
        rot[B.tail + 1] = 0.6 * w;
        if (this.rng() < dt * 40)
          this.spray.puff(
            o.p.x,
            o.p.y + 0.2,
            o.p.z,
            this.rng.range(-1.6, 1.6),
            this.rng.range(0.6, 2),
            this.rng.range(-1.6, 1.6),
            0.05,
            0.5,
            0.6,
          );
      }
      if (o.fish < 0.5) {
        off[B.fish + 1] = 0.005;
        off[B.fish + 2] = -0.13;
        rot[B.fish + 1] = Math.PI / 2;
      } else if (bite > 0) off[B.fish + 1] = -0.004;
      const size = o.size * 1.15 * smooth(0, 1, this.presence * 3 - i);
      if (!this.crowd.seen(this.ctx.camera, o.p, 0.8)) continue;
      // Turned over, it lies on its back and not under the ground.
      v.copy(o.p);
      v.y += 0.29 * size * Math.sin((o.belly * Math.PI) / 2) * (float ? 0.75 : 0.82);
      this.crowd.add(v, o.yaw, o.pitch, roll, size);
      if (float && o.speed > 0.5 && this.rng() < dt * 5)
        this.spray.puff(o.p.x, st.tide + 0.03, o.p.z, 0, 0, 0, 0.35 * size, 1.4, 0.3, true);
    }
  }
}
