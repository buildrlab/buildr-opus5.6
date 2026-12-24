/**
 * A session outside the pub: five keepers on stools round a barrel, playing. The music
 * tells when each beat falls and who is in; bows, tippers, bellows, elbows and feet follow.
 */
import * as THREE from 'three';
import type { Ctx, SessionPlayers, Spot } from '../../core/types';
import { Spring, aim, clamp, damp, lerp, reach, smooth } from '../rig';
import { TIME, TUNES, read, type Kind } from '../../audio/trad';
import { settle } from '../steady';
import type { DrumKit } from './drumming';
import { Figure, Hold } from './figure';
import type { V3 } from '../sculpt';
import { bake, type FolkShop, type Folk, type FolkLook } from './folk';
import type { HairLook } from './hair';
import { rods, roundedBox } from './model';

type Name = keyof SessionPlayers;
type Keep = <T extends { dispose(): void }>(t: T) => T;

const GREY: HairLook = {
  dark: 0x5d5a57,
  mid: 0x9a9691,
  light: 0xd8d4cd,
  long: 0.25,
  fringe: false,
  beard: 1.15,
};
const LOOKS: Record<Name, FolkLook> = {
  flute: {
    scale: 1.02,
    girth: 1.1,
    face: { skin: 0xe3c1ac, brow: 0xc9c4bc, iris: 0x4f7f9c },
    hair: { ...GREY, capped: true },
    body: 0xe6dcc3,
    sleeve: 0xe6dcc3,
    collar: 0xdcd0b4,
    trousers: 0x4a4238,
    knit: true,
    cap: 0x6f6a55,
  },
  fiddle: {
    scale: 0.98,
    girth: 1,
    face: { skin: 0xefd2c0, brow: 0x24150e, iris: 0x4a6b3a },
    hair: {
      dark: 0x140b08,
      mid: 0x33201a,
      light: 0x6a4634,
      long: 2.1,
      fringe: true,
      beard: 0,
    },
    body: 0x2f6b4a,
    sleeve: 0x2f6b4a,
    collar: 0x28593f,
    trousers: 0x3b3346,
    knit: true,
  },
  pipes: {
    scale: 1.07,
    girth: 1.04,
    face: { skin: 0xdcb79f, brow: 0x1f1410, iris: 0x54402a },
    hair: {
      dark: 0x120c0a,
      mid: 0x2e211b,
      light: 0x584236,
      long: 0.35,
      fringe: true,
      beard: 0.7,
    },
    body: 0xe8e2d2,
    vest: 0x2a3550,
    sleeve: 0xe8e2d2,
    collar: 0xe8e2d2,
    trousers: 0x33312f,
    knit: false,
  },
  concertina: {
    scale: 0.96,
    girth: 1.12,
    face: { skin: 0xeccfbf, brow: 0x9d958c, iris: 0x5a7fa8 },
    hair: { ...GREY, dark: 0x8b8782, long: 0.12, fringe: true, beard: 0 },
    body: 0x7d4a78,
    sleeve: 0x7d4a78,
    collar: 0x6c3f68,
    trousers: 0x2f3a4a,
    knit: true,
    bun: true,
  },
  bodhran: {
    scale: 1.03,
    girth: 1.32,
    face: { skin: 0xecc8b3, brow: 0x9a4a20, iris: 0x46779a },
    hair: {
      dark: 0x5a2410,
      mid: 0xa54b1e,
      light: 0xd98443,
      long: 0.3,
      fringe: true,
      beard: 1,
    },
    body: 0x9c4a2a,
    sleeve: 0x9c4a2a,
    collar: 0x86401f,
    trousers: 0x3c4a3a,
    knit: true,
  },
};
/** Left to right as you face them. */
const ORDER: Name[] = ['flute', 'fiddle', 'pipes', 'concertina', 'bodhran'];
/** Notes to the beat in each kind of tune. */
const NOTES: Record<string, number> = {
  jig: 3,
  'slip jig': 3,
  reel: 4,
  polka: 2,
  hornpipe: 2,
  air: 1,
  'slow air': 1,
};
const RADIUS = 1.75;
const SEAT = 0.585;

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const v5 = new THREE.Vector3();
const v6 = new THREE.Vector3();
const SIDE = new THREE.Vector3();
const e1 = new THREE.Euler();
const e2 = new THREE.Euler();
const e3 = new THREE.Euler();
const m1 = new THREE.Matrix4();
const m2 = new THREE.Matrix4();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const qHips = new THREE.Quaternion();
const qSpine = new THREE.Quaternion();
const qChest = new THREE.Quaternion();

/** Which fingers a note takes. 1 is a finger down, 0 one lifted clear, from the first to the little one. */
const DOWN_L = [0, 0, 0, 0];
const DOWN_R = [0, 0, 0, 0];
/** Six holes, three to a hand, on anything pitched in D: how many are covered, counting from the top. */
const HOLES = [6, 6, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0];
/** On a fiddle string: how many fingers, by semitones above the open string. */
const STOPS = [0, 1, 1, 2, 2, 3, 3, 4];
const fingering: Record<Name, (midi: number) => void> = {
  flute(midi) {
    const n = HOLES[(midi + 120 - 62) % 12];
    // C natural is made by crossing: the first finger up and the next two down.
    const cross = (midi + 120 - 62) % 12 === 10;
    for (let i = 0; i < 3; i++) {
      DOWN_L[i] = cross ? +(i > 0) : +(i < n);
      DOWN_R[i] = +(i + 3 < n);
    }
    DOWN_L[3] = 0.4;
    DOWN_R[3] = 0.6;
  },
  pipes(midi) {
    fingering.flute(midi);
  },
  fiddle(midi) {
    const above = Math.max(0, midi - 55);
    const n = STOPS[Math.min(7, above > 20 ? above - 21 : above % 7)];
    for (let i = 0; i < 4; i++) DOWN_L[i] = +(i < n);
    DOWN_R.fill(0.75);
  },
  concertina(midi) {
    DOWN_L.fill(0.45);
    DOWN_R.fill(0.45);
    (midi < 69 ? DOWN_L : DOWN_R)[midi % 4] = 1;
  },
  bodhran() {
    DOWN_L.fill(0.1);
    DOWN_R.fill(1);
  },
};

class Player {
  folk: Folk;
  figure: Figure;
  L = new Hold();
  R = new Hold();
  /** 1 while playing, easing. */
  on = 0;
  /** 1 while the instrument is up, ready or playing. */
  up = 0;
  lean = 0;
  /** How far they are bent to it, as a part comes round. */
  drive = 0;
  side = 0;
  headX = 0;
  headY = 0;
  headZ = 0;
  look = new Spring(0, 1.1, 0.9);
  nod = new Spring(0, 2.6, 0.7);
  blink = 1;
  /** How pleased to have caught somebody's eye. */
  met = 0;
  sound = new THREE.Vector3();
  constructor(
    readonly name: Name,
    folk: Folk,
    readonly parts: Record<string, THREE.Object3D>,
    readonly n: number,
  ) {
    this.folk = folk;
    this.figure = new Figure(folk.rig);
  }
}

export class Session {
  object = new THREE.Group();
  on = false;
  /** Toes up, 0..1, falling on each beat: for any other foot that wants to join in. */
  tap = 0;
  /** Beats a second while there is a tune, or 0. */
  pace = 0;
  private players: Player[] = [];
  private trash: { dispose(): void }[] = [];
  private steps: (() => void)[] = [];
  private begun = false;
  private time = 0;
  private lastBeat = -9;
  private gap = 0.55;
  private count = 0;
  private notes = 3;
  private wasOn = false;
  private playing: readonly string[] | null = null;
  /** The tune in hand, a pitch for each half unit all the way through it, and the bar it began in. */
  private pitches: number[] = [];
  private from = -1;
  private bar = 0;
  private beat = 0;
  private time1 = TIME.jig;
  private midi = 69;
  private offs: (() => void)[] = [];
  private out: SessionPlayers;

  constructor(
    private ctx: Ctx,
    private shop: FolkShop,
  ) {
    this.object.name = 'session';
    this.object.visible = false;
    const at = () => new THREE.Vector3();
    this.out = {
      fiddle: at(),
      flute: at(),
      concertina: at(),
      bodhran: at(),
      pipes: at(),
    };
    this.offs.push(
      ctx.events.on('music:beat', (e) => {
        const since = this.time - this.lastBeat;
        if (since > 0.25 && since < 1.4) this.gap = lerp(this.gap, since, 0.6);
        this.lastBeat = this.time;
        this.count++;
        this.playing = e.playing ?? null;
        if (this.from < 0) this.from = e.bar;
        this.bar = e.bar - this.from;
        this.beat = e.beat;
      }),
      ctx.events.on('music:tune', (e) => {
        this.notes = NOTES[e.kind.toLowerCase()] ?? 3;
        this.learn(e.name);
      }),
    );
  }

  /** Reads a tune off the page, so that fingers go where its notes are. */
  private learn(name: string) {
    this.pitches = [];
    this.from = -1;
    const tune = TUNES.find((t) => t.name === name);
    if (!tune) return;
    this.time1 = TIME[tune.kind as Kind];
    for (const part of tune.parts)
      for (let turn = part.twice ? 2 : 1; turn > 0; turn--)
        for (const bar of part.bars.split('|')) {
          const first = this.pitches.length;
          for (const s of read(bar, tune.sharps))
            for (let i = Math.round(s.at * 2); i < Math.max(Math.round((s.at + s.length) * 2), Math.round(s.at * 2) + 1); i++)
              this.pitches[first + i] = s.midi;
          for (let i = 0; i < this.time1.bar * 2; i++) this.pitches[first + i] ??= this.pitches[first + i - 1] ?? 69;
          this.pitches.length = first + this.time1.bar * 2;
        }
  }

  private keep: Keep = (t) => (this.trash.push(t), t);

  /** Makes them a piece at a time, so that nobody notices. Call it while the ending is still some way off. */
  prepare(): boolean {
    if (!this.begun) {
      this.begun = true;
      const wood = this.keep(
        settle(
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.42,
            side: THREE.DoubleSide,
          }),
        ),
      );
      this.steps.push(() => {
        void this.shop.pattern;
      });
      ORDER.forEach((name, n) =>
        this.steps.push(() => {
          const folk = this.shop.make(LOOKS[name], this.keep);
          const parts: Record<string, THREE.Object3D> = {};
          for (const [k, g] of Object.entries(MAKE[name]())) {
            const m = new THREE.Mesh(this.keep(g), wood);
            m.castShadow = m.receiveShadow = this.ctx.quality !== 'low';
            folk.root.add(m);
            parts[k] = m;
          }
          const stool = new THREE.Mesh(this.keep(makeStool()), wood);
          stool.name = 'stool';
          stool.scale.setScalar(1 / LOOKS[name].scale);
          stool.castShadow = stool.receiveShadow = this.ctx.quality !== 'low';
          folk.root.add(stool);
          this.players.push(new Player(name, folk, parts, n));
          this.object.add(folk.root);
        }),
      );
      this.steps.push(() => {
        const table = new THREE.Mesh(this.keep(makeTable()), wood);
        table.name = 'table';
        table.castShadow = table.receiveShadow = this.ctx.quality !== 'low';
        this.object.add(table);
      });
    }
    this.steps.shift()?.();
    return this.steps.length === 0;
  }

  /** Seats them round `spot`, open towards the way it faces, or sends them home. */
  set(spot: Spot, on: boolean): SessionPlayers | null {
    this.on = on;
    this.object.visible = on;
    if (!on) return null;
    while (!this.prepare());
    const world = this.ctx.world!;
    for (const p of this.players) {
      const a = spot.yaw + Math.PI + (p.n - 2) * -0.86;
      const r = p.folk.root;
      r.position.set(spot.position.x + Math.sin(a) * RADIUS, 0, spot.position.z + Math.cos(a) * RADIUS);
      r.position.y = world.heightAt(r.position.x, r.position.z);
      // Towards each other, but turned out a little to whoever is listening.
      const out = Math.atan2(Math.sin(spot.yaw - a - Math.PI), Math.cos(spot.yaw - a - Math.PI));
      r.rotation.y = a + Math.PI + out * 0.35;
      r.updateMatrixWorld(true);
    }
    const t = this.object.getObjectByName('table')!;
    t.position.copy(spot.position);
    t.position.y = world.heightAt(t.position.x, t.position.z);
    t.rotation.y = spot.yaw;
    this.pose(1);
    for (const p of this.players) this.out[p.name].copy(p.sound);
    return this.out;
  }

  /** He gives her his drum and tipper, and slaps his knees while she has them. The stool is for her too. */
  private lent: DrumKit | null = null;
  private spare: THREE.Mesh | null = null;
  lend(to: THREE.Object3D | null, seat?: THREE.Vector3): DrumKit | null {
    if (!to === !this.lent) {
      if (to && this.spare) this.spare.position.copy(seat!).y -= 0.45;
      return this.lent;
    }
    while (!this.prepare());
    const p = this.players.find((o) => o.name === 'bodhran')!;
    const { drum, tipper } = p.parts;
    const home = to ?? p.folk.root;
    home.add(drum, tipper);
    if (!this.spare) {
      const pattern = p.folk.root.getObjectByName('stool') as THREE.Mesh;
      this.spare = pattern.clone();
      this.spare.scale.setScalar(1);
    }
    if (to && seat) {
      this.spare.position.copy(seat).y -= 0.45;
      this.ctx.scene.add(this.spare);
    } else this.spare.removeFromParent();
    this.lent = to ? { drum, tipper } : null;
    return this.lent;
  }

  update(dt: number) {
    this.time += dt;
    if (!this.on) {
      this.tap = this.pace = 0;
      return;
    }
    this.pose(dt);
  }

  private pose(dt: number) {
    const since = this.time - this.lastBeat;
    const alive = since < Math.max(1.3, this.gap * 1.9);
    const into = clamp(since / this.gap);
    const beats = this.count + into;
    this.pace = alive ? 1 / this.gap : 0;
    // The heel stays down and the toes rise through the second half of the beat, then drop on it.
    this.tap = alive ? smooth(0.3, 0.75, into) * (1 - smooth(0.88, 1, into)) : 0;
    if (alive && !this.wasOn) for (const p of this.players) p.nod.v -= 0.4;
    this.wasOn = alive;
    const eye = this.ctx.camera.position;
    if (this.pitches.length) {
      const unit = this.bar * this.time1.bar + (this.beat + Math.min(into, 0.99)) * this.time1.beat;
      this.midi = this.pitches[Math.floor(unit * 2) % this.pitches.length] ?? this.midi;
    } else this.midi = 62 + [0, 2, 4, 5, 7, 9, 11, 12][Math.floor(chance(beats * this.notes, 3) * 8)];
    // Two of them catch each other's eye; and as a part comes round they all look to the fiddle.
    const spell = Math.floor(this.time / 2.7);
    const one = Math.floor(chance(spell, 21) * 5);
    const two = (one + 1 + Math.floor(chance(spell, 22) * 4)) % 5;
    const turn = alive && this.bar % 8 === 7;
    for (const p of this.players) {
      const playing = alive && (!this.playing || this.playing.includes(p.name));
      p.on = damp(p.on, playing ? 1 : 0, playing ? 9 : 5, dt);
      p.up = damp(p.up, playing ? 1 : 0, playing ? 7 : 1.6, dt);
      // Everything below is in the player's own space, seated, facing +Z with the left at +X.
      if (this.lent && p.name === 'bodhran') slap(p, beats);
      else INSTRUMENT[p.name](p, beats, this.notes, this.time);
      this.fingers(p, dt);
      const mate = turn ? (p.name === 'fiddle' ? -1 : 1) : p.n === one ? two : p.n === two ? one : -1;
      const other = turn && mate >= 0 ? this.players.find((o) => o.name === 'fiddle') : this.players.find((o) => o.n === mate);
      this.body(p, beats, alive, dt, eye, other ?? null, turn);
    }
  }

  private fingers(p: Player, dt: number) {
    if (this.lent && p.name === 'bodhran') {
      DOWN_L.fill(0.25);
      DOWN_R.fill(0.25);
    } else fingering[p.name](this.midi);
    // Quick to land, quicker than the eye to lift; at rest they lie easy round whatever they hold.
    const k = 1 - Math.exp(-34 * dt);
    for (let i = 0; i < 4; i++) {
      const at = p.name === 'fiddle' || p.name === 'bodhran' ? 0.08 : 0.4;
      p.L.open[i] = lerp(p.L.open[i], lerp(0.35, lerp(p.name === 'fiddle' ? 0.5 : 0.95, at, DOWN_L[i]), p.on), k);
      p.R.open[i] = lerp(p.R.open[i], lerp(0.3, lerp(p.name === 'fiddle' ? 0.5 : 0.95, at, DOWN_R[i]), p.on), k);
    }
  }

  private body(p: Player, beats: number, alive: boolean, dt: number, eye: THREE.Vector3, mate: Player | null, turn: boolean) {
    const { rig, root, hair, gaze } = p.folk;
    const t = this.time + p.n * 7.3;
    const live = alive ? 1 : 0;
    const swing = Math.sin(beats * Math.PI * 0.5 + p.n) * p.on;
    const pulse = p.nod.step(live * (0.05 + 0.05 * p.on) * Math.cos(beats * Math.PI * 2), dt);
    const breath = Math.sin(t * 1.7) * 0.012;
    const hips = v1.set(0, SEAT / LOOKS[p.name].scale, -0.02);
    // Sat as the instrument is held; then what the tune does to them, and whatever is held up goes with that.
    p.figure.trunk(
      hips,
      e1.set(p.lean * 0.4, 0, p.side * 0.4),
      e2.set(p.lean * 0.4, 0, p.side * 0.3),
      e3.set(p.lean * 0.3, 0, p.side * 0.3),
    );
    p.figure.frame(still).invert();
    const [roll, turned, dip, slow] = SWAY[p.name];
    // Four bars to a sway, over and back; deeper some of the time than others, and all of them bend to it as a part comes round.
    const into = p.on * (0.7 + 0.3 * Math.sin(this.time * 0.19 + p.n * 2.4));
    const over = Math.sin((beats * Math.PI) / slow + p.n * 1.3);
    p.drive = damp(p.drive, turn ? p.on : 0, 2.2, dt);
    const side = roll * over * into;
    const bend = dip * Math.sin((beats * Math.PI * 2) / slow + p.n) * into + 0.07 * p.drive + 0.015 * into;
    const twist = turned * Math.sin((beats * Math.PI) / slow + p.n * 1.3 - 0.7) * into;
    // A flute player fills up at the end of every phrase and spends it over the next.
    const u = ((beats + p.n) / 4) % 1;
    const lungs = p.name === 'flute' ? lerp(breath, 0.05 * (smooth(0.88, 1, u) + (1 - smooth(0, 0.85, u)) - 0.5), p.on) : breath * 1.4;
    p.figure.trunk(
      hips,
      e1.set(p.lean * 0.4 + bend * 0.45, twist * 0.3, p.side * 0.4 + side * 0.4),
      e2.set(p.lean * 0.4 + bend * 0.4 - lungs * 0.5, twist * 0.4, p.side * 0.3 + side * 0.45),
      e3.set(p.lean * 0.3 + bend * 0.15 + pulse * 0.35 - lungs, twist * 0.4 + swing * 0.02, p.side * 0.3 + side * 0.15),
    );
    p.figure.shrug = 0.004 + lungs * 0.3 + 0.007 * p.on * Math.max(0, Math.cos(beats * Math.PI * 2)) + 0.012 * p.drive;
    if (CARRIED.includes(p.name) && p.up > 0.01) {
      p.figure.frame(shifted).multiply(still);
      shifted.decompose(v5, qs, v6);
      qs.slerp(NONE, 1 - p.up);
      shifted.makeRotationFromQuaternion(qs).setPosition(v5.multiplyScalar(p.up));
      for (const k in p.parts) p.parts[k].applyMatrix4(shifted);
      for (const h of [p.L, p.R]) {
        h.at.applyMatrix4(shifted);
        for (const d of [h.fingers, h.palm]) d.applyQuaternion(qs);
      }
    }
    // Between tunes they look round at one another, and now and then at you.
    const round = Math.floor(t / 3.4);
    const pick = Math.abs(Math.sin(round * 12.9898 + p.n * 78.233) * 43758.5453) % 1;
    root.worldToLocal(v2.copy(eye));
    const you = clamp(Math.atan2(v2.x, v2.z), -0.9, 0.9);
    // Whoever is near gets looked at more.
    const met = !mate && pick > (v2.z > 0 && v2.length() < 4 ? 0.45 : 0.7);
    let to = met ? you : (pick - 0.35) * 1.8;
    if (mate) {
      root.worldToLocal(v4.copy(mate.folk.root.position));
      to = clamp(Math.atan2(v4.x, v4.z), -1.1, 1.1);
    }
    p.met = damp(p.met, mate ? 1 : 0, mate ? 4 : 2, dt);
    // From where the instrument holds the head, round to whoever it is.
    const aside = p.look.step(mate ? to - p.headY * p.up : to * (1 - 0.65 * p.on), dt);
    const ex = lerp(0.02, p.headX, p.up) + pulse - p.lean * 0.5 - 0.12 * p.met * p.up;
    const ey = p.headY * p.up + aside;
    const ez = p.headZ * p.up - p.side * 0.5;
    rig.get('neck').quaternion.setFromEuler(e1.set(ex * 0.4, ey * 0.4, ez * 0.4));
    rig.get('head').quaternion.setFromEuler(e1.set(ex * 0.6, ey * 0.6, ez * 0.6));
    // The eyes make up what the head does not turn; playing, they rest on the hands between looks.
    const down = met ? clamp(-0.6 * Math.atan2(v2.y - 1.05, Math.hypot(v2.x, v2.z)), -0.2, 0.25) : 0.3 * p.on * p.up * (1 - p.met);
    gaze.update(dt, t, to - ey, down, Math.max(met ? 0.7 : 0.25 + 0.3 * live, 0.95 * p.met));
    const lips = p.folk.mouth.morphTargetInfluences!;
    lips[0] = damp(lips[0], p.name === 'flute' && p.on > 0.5 ? 0 : 0.25 + 0.65 * p.met, 5, dt);
    // The flute wants a small round mouth.
    lips[2] = damp(lips[2], p.name === 'flute' ? 0.5 * p.on : 0, 8, dt);
    const brows = p.folk.brows.morphTargetInfluences!;
    const lead = turn && p.name === 'fiddle';
    brows[0] = damp(brows[0], lead ? 1 : 0.7 * p.met, 7, dt);
    // Eyes nearly shut and brows knit, for the hard bits.
    brows[1] = damp(brows[1], (1 - p.met) * p.on * smooth(0.55, 0.8, Math.sin(this.time * 0.31 + p.n * 2.1)), 3, dt);
    hair.time.value = t;

    // Feet flat in front; one of them keeps time.
    for (const S of [1, -1] as const) {
      const tap = S === (p.n % 2 ? 1 : -1) ? this.tap * (0.7 + 0.3 * p.on) : 0;
      const ank = v3.set(S * (0.12 + 0.02 * ((p.n * 3) % 2)), 0.095, 0.38 + 0.05 * S * (p.n % 2 ? 1 : -1));
      const toe = -0.3 * tap;
      ank.z -= 0.01 * tap;
      p.figure.foot(S, ank, v4.set(0.16 * S, 0.2, 1), e1.set(toe, 0.18 * S, 0));
    }
    // Hands go to what they hold.
    p.figure.hand(1, p.L);
    p.figure.hand(-1, p.R);
  }

  dispose() {
    this.spare?.removeFromParent();
    for (const o of this.offs) o();
    for (const t of this.trash) t.dispose();
  }
}
// ---- how each is held and played ---------------------------------------------------

const axis = new THREE.Vector3();
const top = new THREE.Vector3();
const cross = new THREE.Vector3();
const spot = new THREE.Vector3();
const low = new THREE.Vector3();

/** Lays a part along `along` (its +Z) with `up` as its +Y. */
function lay(o: THREE.Object3D, at: THREE.Vector3, along: THREE.Vector3, up: THREE.Vector3) {
  const z = v1.copy(along).normalize();
  const x = v2.crossVectors(up, z).normalize();
  const y = v3.crossVectors(z, x);
  o.position.copy(at);
  o.quaternion.setFromRotationMatrix(m2.makeBasis(x, y, z));
}
/** Back and forth with a quick turn at each end, once every two notes. */
const sweep = (notes: number) => {
  const t = notes * 0.5 - Math.floor(notes * 0.5);
  const tri = t < 0.5 ? t * 4 - 1 : 3 - t * 4;
  return Math.sin((tri * Math.PI) / 2) * 0.5 + tri * 0.5;
};
/** The same small choice every time for the same note. */
const chance = (n: number, k: number) => Math.abs(Math.sin(Math.floor(n) * 12.9898 + k * 78.233) * 43758.5453) % 1;

/** Slaps his knees on each beat. */
function slap(p: Player, beats: number) {
  const u = smooth(0, 1, p.on);
  p.lean = 0.06;
  p.side = 0.02;
  p.headX = 0.06;
  p.headY = 0.25 * Math.sin(beats * 0.35);
  p.headZ = 0.05 * Math.sin(beats * Math.PI) * u;
  const open = Math.sin((beats - Math.floor(beats)) * Math.PI) ** 0.7;
  for (const S of [1, -1] as const) {
    const h = S > 0 ? p.L : p.R;
    // One hand a little higher than the other, taking turns.
    const lift = open * u * (Math.floor(beats) % 2 === (S > 0 ? 0 : 1) ? 0.15 : 0.08);
    h.at.set(0.135 * S, 0.705 + lift, 0.3 - lift * 0.35);
    h.fingers.set(-0.2 * S, -0.25 + lift * 3, 0.95);
    h.palm.set(-0.1 * S, -1, -0.2);
    h.pole.set(0.7, -0.8, -0.35);
  }
  p.sound.set(0, 1, 0.3);
  toWorld(p);
}

/** What the tune does to each: how far they roll, twist and dip, and over how many beats. */
const SWAY: Record<Name, readonly [number, number, number, number]> = {
  fiddle: [0.085, 0.11, 0.03, 4],
  flute: [0.06, 0.09, 0.035, 6],
  pipes: [0.035, 0.03, 0.03, 8],
  concertina: [0.075, 0.06, 0.05, 4],
  bodhran: [0.05, 0.08, 0.04, 2],
};
/** Held up off the lap, so that it moves with the shoulders. */
const CARRIED: Name[] = ['fiddle', 'flute'];
const still = new THREE.Matrix4();
const shifted = new THREE.Matrix4();
const qs = new THREE.Quaternion();
const NONE = new THREE.Quaternion();

const INSTRUMENT: Record<Name, (p: Player, beats: number, notes: number, time: number) => void> = {
  fiddle(p, beats, notes) {
    const u = smooth(0, 1, p.up);
    p.lean = 0.02 + 0.05 * (1 - u);
    p.side = -0.03 * u;
    p.headX = 0.2;
    p.headY = 0.42;
    p.headZ = -0.2;
    // Up under the chin, or stood on the knee between tunes.
    axis
      .set(0.56, -0.1, 0.82)
      .lerp(low.set(-0.05, 1, 0.12), 1 - u)
      .normalize();
    spot.set(0.085, 1.075, 0.075).lerp(low.set(0.12, 0.62, 0.27), 1 - u);
    top.set(-0.22, 1, 0.1).lerp(low.set(-0.2, 0.05, 1), 1 - u);
    top.addScaledVector(axis, -top.dot(axis)).normalize();
    lay(p.parts.fiddle, spot, axis, top);
    p.sound.copy(spot).addScaledVector(axis, 0.15);
    const shift = (chance(beats * notes, 1) - 0.5) * 0.012 * p.on;
    p.L.at
      .copy(spot)
      .addScaledVector(axis, 0.455 + shift)
      .addScaledVector(top, -0.022);
    cross.crossVectors(top, axis).normalize(); // towards the player's left
    p.L.fingers.copy(top).addScaledVector(cross, -0.35);
    p.L.palm.copy(cross).multiplyScalar(-1).addScaledVector(axis, -0.25);
    p.L.pole.set(0.2, -1, 0);
    // The bow crosses the strings between bridge and fingerboard.
    const s = p.on * sweep(beats * notes) * lerp(0.17, 0.075, clamp((notes - 1) / 3));
    const string = Math.sin(beats * 1.9) * 0.16 * p.on;
    v4.copy(spot).addScaledVector(axis, 0.2).addScaledVector(top, 0.058);
    v5.copy(cross)
      .multiplyScalar(-1)
      .addScaledVector(top, 0.05 + string)
      .addScaledVector(axis, 0.05)
      .normalize();
    const reachOut = 0.24 + s;
    p.R.at.copy(v4).addScaledVector(v5, reachOut);
    p.R.at.lerp(low.set(-0.15, 0.68, 0.3), 1 - u);
    v5.multiplyScalar(-1)
      .lerp(low.set(0.1, 0.75, 0.65), 1 - u)
      .normalize();
    v6.copy(p.R.at);
    lay(p.parts.bow, v6, v5, top);
    p.R.fingers
      .copy(axis)
      .multiplyScalar(0.55)
      .addScaledVector(top, -0.8)
      .lerp(low.set(0.1, -0.6, 0.8), 1 - u);
    p.R.palm
      .copy(top)
      .multiplyScalar(-0.6)
      .addScaledVector(axis, -0.7)
      .lerp(low.set(0.5, -0.8, 0), 1 - u);
    p.R.pole.set(0.8, -0.6, -0.1);
    p.sound.copy(p.parts.fiddle.position);
    toWorld(p);
  },
  flute(p, beats, notes, time) {
    const u = smooth(0, 1, p.up);
    p.lean = 0.02 + 0.06 * (1 - u);
    p.side = 0.03 * u;
    p.headX = 0.12;
    p.headY = 0.32;
    p.headZ = 0.12;
    const sway = Math.sin(beats * Math.PI * 0.5) * 0.02 * p.on;
    axis
      .set(-0.93, -0.2 + sway, 0.3)
      .lerp(low.set(-0.9, 0.06, 0.25), 1 - u)
      .normalize();
    spot.set(0.062, 1.165, 0.142).lerp(low.set(0.2, 0.685, 0.3), 1 - u);
    top.set(0, 1, 0.1);
    lay(p.parts.flute, spot, axis, top);
    const note = Math.floor(beats * notes);
    const lift = (k: number) => (chance(note, k) - 0.5) * 0.16 * p.on + 0.01 * Math.sin(time);
    p.L.at.copy(spot).addScaledVector(axis, 0.24);
    p.L.at.y -= 0.004;
    p.L.fingers.set(-0.35, 0.95, -0.35 + lift(2)).lerp(low.set(-0.7, -0.35, 0.5), 1 - u);
    p.L.palm.set(-0.3, 0.1, -1).lerp(low.set(0, -1, -0.3), 1 - u);
    p.L.pole.set(0.3, -1, 0.35);
    p.R.at.copy(spot).addScaledVector(axis, 0.42);
    p.R.at.y -= 0.002;
    p.R.fingers.set(0.25, 0.75, 0.75 + lift(3)).lerp(low.set(0.1, -0.35, 0.9), 1 - u);
    p.R.palm.set(0.1, -0.6, 0.8).lerp(low.set(0, -1, -0.3), 1 - u);
    p.R.pole.set(0.7, -1, 0);
    p.sound.copy(spot);
    toWorld(p);
  },
  pipes(p, beats, notes) {
    p.lean = 0.07;
    p.side = 0;
    p.headX = 0.22;
    p.headY = -0.05;
    p.headZ = 0;
    // The bag under the left arm, the chanter down to the right knee.
    const press = 0.5 + 0.5 * Math.sin(beats * 1.3);
    p.parts.bag.position.set(0.185, 0.8, 0.05);
    p.parts.bag.scale.set(1 - 0.12 * press * p.on, 1, 1);
    spot.set(0.05, 0.93, 0.25);
    axis.set(-0.2, -0.86, 0.36).normalize();
    top.set(0, 0.3, 1);
    lay(p.parts.chanter, spot, axis, top);
    p.parts.drones.position.set(0.17, 0.69, 0.22);
    // Bellows at the right elbow, slow and steady whatever the tune does.
    const pump = 0.5 - 0.5 * Math.cos(beats * Math.PI * 0.5);
    const open = 0.1 + 0.4 * lerp(0.4, pump, p.on);
    p.parts.bellows.position.set(-0.165, 0.79, 0.02);
    p.parts.flap.position.copy(p.parts.bellows.position);
    p.parts.flap.rotation.set(0, 0, -open);
    const note = Math.floor(beats * notes);
    const lift = (k: number) => (chance(note, k) - 0.5) * 0.14 * p.on;
    p.L.at.copy(spot).addScaledVector(axis, 0.13);
    p.L.at.x += 0.006;
    p.L.fingers.set(-0.6, -0.28 + lift(4), 0.75);
    p.L.palm.set(-0.75, -0.1, -0.65);
    p.L.pole.set(1, -0.45, -0.25);
    p.R.at.copy(spot).addScaledVector(axis, 0.27);
    p.R.at.x -= 0.006;
    p.R.fingers.set(0.6, -0.3 + lift(5), 0.75);
    p.R.palm.set(0.75, -0.1, -0.65);
    p.R.pole.set(0.9 + open * 1.2, -0.75 + open * 0.8, -0.3);
    p.sound.copy(spot);
    toWorld(p);
  },
  concertina(p, beats, notes) {
    p.lean = 0.06;
    p.side = 0;
    p.headX = 0.2;
    p.headY = 0.05;
    p.headZ = 0.04;
    const pull = Math.sin(beats * Math.PI) * 0.75 + Math.sin(beats * Math.PI * 2.5) * 0.25;
    const half = 0.052 + 0.05 * p.on * (1 + 0.85 * pull);
    const fan = 0.1 + 0.16 * p.on * (0.5 + 0.5 * pull);
    spot.set(0.03, 0.735, 0.3);
    for (const S of [1, -1] as const) {
      const end = S > 0 ? p.parts.endL : p.parts.endR;
      end.position.set(spot.x + S * half, spot.y, spot.z);
      end.rotation.set(0, 0, -S * fan);
      const h = S > 0 ? p.L : p.R;
      const wig = (chance(beats * notes, S + 5) - 0.5) * 0.2 * p.on;
      h.at.set(spot.x + S * (half + 0.045), spot.y + 0.022, spot.z + 0.005);
      h.fingers.set(-S * 0.25, 0.25 + wig, 0.95);
      h.palm.set(-S, -fan * 0.5, -0.2);
      h.pole.set(0.9, -0.8, -0.35);
    }
    p.parts.bellows.position.copy(spot);
    p.parts.bellows.scale.set(half * 2, 1, 1);
    p.sound.copy(spot);
    toWorld(p);
  },
  bodhran(p, beats, notes, time) {
    p.lean = 0.05;
    p.side = 0.04;
    p.headX = 0.12;
    p.headY = -0.22;
    p.headZ = 0.06;
    // Stood on the left thigh, skin facing across the body.
    axis.set(-0.82, 0.1, 0.56).normalize();
    spot.set(0.215, 0.845, 0.27);
    top.set(0, 1, 0);
    lay(p.parts.drum, spot, axis, top);
    p.L.at.copy(spot).addScaledVector(axis, -0.055);
    p.L.at.y += 0.02 + 0.03 * Math.sin(beats * 0.8) * p.on;
    p.L.fingers.set(-0.1, 0.8, 0.6);
    p.L.palm.copy(axis);
    p.L.pole.set(1, -0.6, -0.3);
    const n = Math.max(2, notes);
    const st = Math.sin(beats * n * Math.PI) * p.on;
    // Harder on the beat than between.
    const hit = 0.6 + 0.4 * Math.cos(beats * Math.PI * 2);
    p.R.at.copy(spot).addScaledVector(axis, 0.085 + 0.012 * (1 - p.on));
    p.R.at.y += 0.03 - st * 0.035 * hit;
    p.R.at.z += 0.02;
    p.R.fingers.set(0.62, -0.3 - st * 0.55 * hit, 0.55);
    p.R.palm.set(0.6, 0.1, -0.7);
    p.R.pole.set(0.9, -0.75, -0.2);
    v5.set(0.25, -0.75 + st * 0.75 * hit, 0.62 + 0.02 * Math.sin(time));
    v5.addScaledVector(axis, -v5.dot(axis) - 0.1);
    v6.copy(p.R.at);
    lay(p.parts.tipper, v6, v5, axis);
    p.sound.copy(spot);
    toWorld(p);
  },
};
function toWorld(p: Player) {
  p.folk.root.localToWorld(p.sound);
}

/** Somebody playing the fiddle on their feet, `rise` above where a seated player has it. */
export class StandingFiddle {
  private p: Player;
  readonly fiddle: THREE.Mesh;
  readonly bow: THREE.Mesh;
  constructor(folk: Folk, material: THREE.Material, keep: Keep) {
    const made = MAKE.fiddle();
    this.fiddle = new THREE.Mesh(keep(made.fiddle), material);
    this.bow = new THREE.Mesh(keep(made.bow), material);
    this.fiddle.castShadow = true;
    folk.root.add(this.fiddle, this.bow);
    this.p = {
      folk,
      parts: { fiddle: this.fiddle, bow: this.bow },
      L: new Hold(),
      R: new Hold(),
      sound: new THREE.Vector3(),
      on: 1,
      up: 1,
    } as unknown as Player;
  }
  /** Lays the fiddle and the bow, and says where both hands go. */
  play(beats: number, notes: number, rise: number, out: number, L: Hold, R: Hold): void {
    INSTRUMENT.fiddle(this.p, beats, notes, 0);
    for (const at of [this.fiddle.position, this.bow.position, this.p.L.at, this.p.R.at]) {
      at.y += rise;
      at.z += out;
    }
    for (const [to, from] of [
      [L, this.p.L],
      [R, this.p.R],
    ])
      for (const k of ['at', 'fingers', 'palm', 'pole'] as const) to[k].copy(from[k]);
  }
  /** Slung on the back. */
  away(): void {
    this.fiddle.position.set(-0.13, 1.42, -0.2);
    this.fiddle.rotation.set(Math.PI / 2, 0, 0.35, 'YXZ');
    this.bow.position.set(0.1, 1.48, -0.21);
    this.bow.rotation.set(Math.PI / 2, 0, -0.2, 'YXZ');
  }
}

// ---- the instruments ---------------------------------------------------------------

/** Holds parts while they are made, then turns each group into one mesh. */
function workshop() {
  const scrap: { dispose(): void }[] = [];
  const keep: Keep = (t) => (scrap.push(t), t);
  const m = (c: number) => keep(new THREE.MeshStandardMaterial({ color: c }));
  const rod = rods(keep);
  const tube = (a: V3, b: V3, r0: number, r1: number, mat: THREE.Material, sides = 14) => {
    const d = v1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const o = new THREE.Mesh(keep(new THREE.CylinderGeometry(r1, r0, d.length(), sides)), mat);
    o.quaternion.setFromUnitVectors(v2.set(0, 1, 0), d.normalize());
    o.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return o;
  };
  const ball = (x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: THREE.Material) => {
    const o = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 20, 14)), mat);
    o.position.set(x, y, z);
    o.scale.set(sx, sy, sz);
    return o;
  };
  const done = (parts: Record<string, THREE.Object3D[]>) => {
    const out: Record<string, THREE.BufferGeometry> = {};
    for (const [k, list] of Object.entries(parts)) {
      const g = new THREE.Group();
      g.add(...list);
      out[k] = bake(g);
    }
    for (const s of scrap) s.dispose();
    return out;
  };
  return { keep, m, rod, tube, ball, done };
}

const MAKE: Record<Name, () => Record<string, THREE.BufferGeometry>> = {
  /** Along +Z from the chin to the scroll, strings on +Y. */
  fiddle() {
    const w = workshop();
    const varnish = w.m(0x9a4313);
    const edge = w.m(0x5d230a);
    const ebony = w.m(0x15100e);
    const string = w.m(0xd8d4cc);
    const shape = new THREE.Shape();
    // Half the outline from the button to the neck, with the corners at the waist.
    const half = new THREE.CatmullRomCurve3(
      (
        [
          [0, 0],
          [0.05, 0.004],
          [0.092, 0.036],
          [0.103, 0.08],
          [0.093, 0.118],
          [0.077, 0.135],
          [0.063, 0.15],
          [0.055, 0.185],
          [0.06, 0.222],
          [0.074, 0.236],
          [0.083, 0.262],
          [0.079, 0.305],
          [0.055, 0.338],
          [0.012, 0.351],
          [0, 0.352],
        ] as const
      ).map(([x, z]) => new THREE.Vector3(x, z, 0)),
      false,
      'centripetal',
    ).getPoints(56);
    half.forEach((q, i) => (i ? shape.lineTo(q.x, q.y) : shape.moveTo(q.x, q.y)));
    for (let i = half.length - 2; i > 0; i--) shape.lineTo(-half[i].x, half[i].y);
    const slab = (depth: number, mat: THREE.Material, y: number, s: number, bevel: number) => {
      const g = w.keep(
        new THREE.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: true,
          bevelSize: bevel,
          bevelOffset: -bevel,
          bevelThickness: bevel,
          bevelSegments: 3,
          steps: 1,
        }),
      );
      const o = new THREE.Mesh(g, mat);
      o.rotation.x = Math.PI / 2;
      o.scale.set(s, s, 1);
      o.position.set(0, y, (1 - s) * 0.178);
      return o;
    };
    const list: THREE.Object3D[] = [
      slab(0.026, edge, 0.012, 0.95, 0.002),
      slab(0.002, varnish, 0.022, 1, 0.005),
      slab(0.002, varnish, -0.014, 1, 0.005),
      w.tube([0, 0.018, 0.34], [0, 0.022, 0.505], 0.0125, 0.0105, edge),
      w.rod([0, 0.034, 0.215], [0, 0.031, 0.49], 0.0105, ebony),
      w.rod([0, 0.033, 0.02], [0, 0.034, 0.12], 0.011, ebony),
      w.ball(0.035, 0.036, 0.02, 0.04, 0.01, 0.028, ebony),
      w.rod([-0.02, 0.043, 0.158], [0.02, 0.043, 0.158], 0.004, w.m(0xd9b27a)),
      w.rod([-0.016, 0.034, 0.158], [0.016, 0.034, 0.158], 0.005, w.m(0xd9b27a)),
      // peg box and scroll
      w.tube([0, 0.02, 0.5], [0, 0.004, 0.575], 0.012, 0.009, edge),
    ];
    const curl = new THREE.Mesh(w.keep(new THREE.TorusGeometry(0.0105, 0.0055, 8, 18)), edge);
    curl.rotation.y = Math.PI / 2;
    curl.position.set(0, 0.002, 0.585);
    list.push(curl);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.0062;
      list.push(
        w.rod([x, 0.047, 0.158], [x * 0.75, 0.042, 0.49], 0.0007, string),
        w.rod([x, 0.047, 0.158], [x, 0.043, 0.1], 0.0007, string),
      );
      const e = i % 2 ? 1 : -1;
      list.push(w.rod([-0.016 * e, 0.014 - 0.004 * i, 0.515 + i * 0.013], [0.03 * e, 0.014 - 0.004 * i, 0.515 + i * 0.013], 0.0032, ebony));
    }
    // the f-holes
    for (const e of [1, -1]) list.push(w.rod([0.037 * e, 0.0268, 0.13], [0.029 * e, 0.0268, 0.187], 0.0022, ebony));
    // Along +Z from the hand at the frog to the tip.
    const stick = w.m(0x6b2a12);
    const bow = [
      w.rod([0, 0.012, -0.03], [0, 0.009, 0.3], 0.0038, stick),
      w.rod([0, 0.009, 0.3], [0, 0.017, 0.63], 0.0033, stick),
      w.rod([0, 0.017, 0.63], [0, -0.006, 0.638], 0.004, stick),
      w.rod([0, 0.004, -0.012], [0, 0.004, 0.02], 0.0085, ebony),
      w.rod([0, -0.006, 0.0], [0, -0.006, 0.635], 0.0022, w.m(0xefe8d8)),
    ];
    return w.done({ fiddle: list, bow });
  },
  /** Along +Z from the stopped end past the lips. */
  flute() {
    const w = workshop();
    const wood = w.m(0x2c160d);
    const silver = w.m(0xd3d6da);
    const list: THREE.Object3D[] = [
      w.tube([0, 0, -0.03], [0, 0, 0.17], 0.0135, 0.0135, wood),
      w.tube([0, 0, 0.17], [0, 0, 0.62], 0.0128, 0.0105, wood),
    ];
    for (const z of [-0.03, 0.172, 0.34, 0.49, 0.615]) list.push(w.tube([0, 0, z - 0.006], [0, 0, z + 0.006], 0.0148, 0.0148, silver));
    for (let i = 0; i < 6; i++) list.push(w.ball(0, 0.0118, 0.225 + i * 0.03 + (i > 2 ? 0.03 : 0), 0.0045, 0.0012, 0.0045, w.m(0x050303)));
    list.push(w.ball(0, 0.0132, 0.062, 0.005, 0.0012, 0.0065, w.m(0x050303)));
    return w.done({ flute: list });
  },
  pipes() {
    const w = workshop();
    const velvet = w.m(0x5a1722);
    const wood = w.m(0x23130c);
    const brass = w.m(0xd2a24a);
    const ivory = w.m(0xefe4c8);
    const leather = w.m(0x6b4024);
    const gold = w.m(0xc79a3c);
    const bag: THREE.Object3D[] = [
      w.ball(0, 0, 0, 0.068, 0.095, 0.165, velvet),
      w.ball(-0.035, 0.035, 0.1, 0.05, 0.062, 0.085, velvet),
      w.tube([-0.05, 0.05, 0.13], [-0.13, 0.155, 0.19], 0.036, 0.017, velvet),
    ];
    for (let i = 0; i < 9; i++) bag.push(w.ball(0.004 * i - 0.05, -0.096 + 0.0004 * i * i, -0.1 + i * 0.026, 0.007, 0.014, 0.007, gold));
    const chanter: THREE.Object3D[] = [
      w.tube([0, 0, -0.045], [0, 0, 0.0], 0.017, 0.013, wood),
      w.tube([0, 0, 0], [0, 0, 0.35], 0.0085, 0.0125, wood),
      w.tube([0, 0, -0.008], [0, 0, 0.006], 0.016, 0.016, brass),
      w.tube([0, 0, 0.35], [0, 0, 0.362], 0.0155, 0.0155, ivory),
    ];
    // Drones and regulators from one stock, lying across the thighs.
    const drones: THREE.Object3D[] = [
      w.tube([0.03, 0, -0.015], [-0.05, 0.0, 0.01], 0.031, 0.031, wood),
      w.tube([-0.045, 0, 0.008], [-0.056, 0, 0.0115], 0.034, 0.034, brass),
    ];
    [0.44, 0.36, 0.29, 0.24, 0.2].forEach((long, i) => {
      const y = i < 3 ? 0.012 : -0.014;
      const z = (i < 3 ? (i - 1) * 0.021 : (i - 3.5) * 0.024) + 0.01;
      const end: V3 = [-0.05 - long, y + 0.01, z + long * 0.3];
      const at = (t: number): V3 => [lerp(-0.05, end[0], t), lerp(y, end[1], t), lerp(z, end[2], t)];
      drones.push(w.tube(at(0), end, 0.0085, 0.0105, wood, 10));
      for (const t of [0.35, 0.7, 0.97]) drones.push(w.tube(at(t), at(t + 0.03), 0.0135, 0.0135, t > 0.9 ? ivory : brass, 10));
    });
    const board = (mat: THREE.Material, x: number) => {
      const o = new THREE.Mesh(w.keep(roundedBox(0.014, 0.17, 0.12, 0.007)), mat);
      o.position.set(x, -0.085, 0);
      return o;
    };
    const bellows: THREE.Object3D[] = [board(wood, 0)];
    const flap: THREE.Object3D[] = [
      board(wood, -0.012),
      w.ball(0.004, -0.08, 0, 0.022, 0.078, 0.052, leather),
      w.ball(-0.006, -0.1, 0, 0.026, 0.05, 0.05, leather),
    ];
    return w.done({ bag, chanter, drones, bellows, flap });
  },
  concertina() {
    const w = workshop();
    const wood = w.m(0x5b2411);
    const brass = w.m(0xd2a24a);
    const strap = w.m(0x3b2418);
    const end = (S: number) => {
      const list: THREE.Object3D[] = [
        w.tube([0, 0, 0], [0.022 * S, 0, 0], 0.088, 0.088, wood, 6),
        w.tube([0.0215 * S, 0, 0], [0.024 * S, 0, 0], 0.074, 0.074, brass, 6),
        w.rod([0.05 * S, 0.02, -0.045], [0.05 * S, 0.055, -0.045], 0.006, strap),
      ];
      for (let i = 0; i < 12; i++) {
        const row = i % 3;
        list.push(
          w.rod(
            [0.022 * S, 0.02 - row * 0.02, -0.028 + Math.floor(i / 3) * 0.018],
            [0.03 * S, 0.02 - row * 0.02, -0.028 + Math.floor(i / 3) * 0.018],
            0.0045,
            w.m(0xf0e8d4),
          ),
        );
      }
      const loop = new THREE.Mesh(w.keep(new THREE.TorusGeometry(0.042, 0.0055, 6, 20, Math.PI)), strap);
      loop.rotation.set(-Math.PI / 2, 0, S > 0 ? -Math.PI / 2 : Math.PI / 2);
      loop.position.set(0.022 * S, 0.022, 0);
      loop.scale.set(1, 1, 2.4);
      list.push(loop);
      return list;
    };
    // Folds of card and leather, one unit long, stretched as it is played.
    const leather = w.m(0x1f2f2a);
    const paper = w.m(0xc8b98f);
    const folds: THREE.Object3D[] = [];
    for (let i = 0; i < 6; i++) {
      const a = -0.5 + i / 6;
      folds.push(
        w.tube([a, 0, 0], [a + 1 / 12, 0, 0], 0.07, 0.084, i % 2 ? paper : leather, 6),
        w.tube([a + 1 / 12, 0, 0], [a + 1 / 6, 0, 0], 0.084, 0.07, leather, 6),
      );
    }
    return w.done({ endL: end(1), endR: end(-1), bellows: folds });
  },
  /** The skin looks along +Z. */
  bodhran() {
    const w = workshop();
    const ash = w.m(0x8a5a2e);
    const hoop = new THREE.Mesh(w.keep(new THREE.CylinderGeometry(0.21, 0.21, 0.1, 44, 1, true)), ash);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.z = -0.05;
    const rim = new THREE.Mesh(w.keep(new THREE.TorusGeometry(0.21, 0.0055, 8, 44)), w.m(0x5f3a1a));
    // Goatskin, darker where the tipper lands, with a painted spiral.
    const skin = w.keep(new THREE.RingGeometry(0.0001, 0.209, 56, 22));
    const p = skin.attributes.position;
    const c = new Float32Array(p.count * 3);
    const hide = new THREE.Color(0xe2cfa4);
    const worn = new THREE.Color(0xb08a55);
    const ink = new THREE.Color(0x1f4a3a);
    const col = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const r = Math.hypot(x, y);
      col.copy(hide).lerp(worn, 0.55 * smooth(0.12, 0.21, r) + 0.3 * Math.exp(-(((x - 0.03) / 0.06) ** 2) - ((y + 0.02) / 0.09) ** 2));
      col.lerp(ink, 0.85 * smooth(0.0085, 0.004, Math.abs(r - 0.168)));
      col.toArray(c, i * 3);
    }
    skin.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const list: THREE.Object3D[] = [hoop, rim, new THREE.Mesh(skin, ash)];
    for (let arm = 0; arm < 3; arm++) {
      let last: V3 | null = null;
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const a = (arm / 3) * Math.PI * 2 + t * 4.4;
        const r = 0.012 + 0.1 * t;
        const at: V3 = [Math.sin(a) * r, Math.cos(a) * r, 0.0005];
        if (last) list.push(w.rod(last, at, 0.0036 - 0.002 * t, w.m(0x1f4a3a)));
        last = at;
      }
    }
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      list.push(w.ball(Math.sin(a) * 0.212, Math.cos(a) * 0.212, -0.012, 0.0045, 0.0045, 0.0045, w.m(0xd2a24a)));
    }
    list.push(w.rod([0, -0.2, -0.085], [0, 0.2, -0.085], 0.008, w.m(0x5f3a1a)));
    const stick = w.m(0x4a2a16);
    const tipper = [
      w.rod([0, 0, -0.09], [0, 0, 0.09], 0.0068, stick),
      w.ball(0, 0, 0.095, 0.012, 0.012, 0.017, stick),
      w.ball(0, 0, -0.095, 0.011, 0.011, 0.015, stick),
    ];
    return w.done({ drum: list, tipper });
  },
};

function makeStool(): THREE.BufferGeometry {
  const w = workshop();
  const oak = w.m(0x7a5230);
  const dark = w.m(0x563518);
  const list: THREE.Object3D[] = [w.tube([0, 0.415, 0], [0, 0.45, 0], 0.165, 0.17, oak, 26)];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    list.push(
      w.tube([Math.sin(a) * 0.17, -0.06, Math.cos(a) * 0.17], [Math.sin(a) * 0.1, 0.42, Math.cos(a) * 0.1], 0.016, 0.022, dark, 10),
    );
  }
  return w.done({ stool: list }).stool;
}

/** An upturned barrel with their pints on it and a storm lamp in the middle. */
function makeTable(): THREE.BufferGeometry {
  const w = workshop();
  const oak = w.m(0x74502f);
  const iron = w.m(0x2b2d2f);
  const list: THREE.Object3D[] = [];
  const profile = [0, 0.12, 0.24, 0.36, 0.48, 0.6].map((y) => new THREE.Vector2(0.235 + 0.05 * Math.sin((y / 0.6) * Math.PI), y));
  const cask = w.keep(new THREE.LatheGeometry(profile, 32));
  const p = cask.attributes.position;
  const c = new Float32Array(p.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const stave = Math.floor(((Math.atan2(p.getX(i), p.getZ(i)) + Math.PI) / (Math.PI * 2)) * 16);
    col.setHex(0x74502f).multiplyScalar(0.8 + 0.35 * chance(stave, 9));
    col.toArray(c, i * 3);
  }
  cask.setAttribute('color', new THREE.BufferAttribute(c, 3));
  list.push(new THREE.Mesh(cask, oak), w.tube([0, 0.585, 0], [0, 0.6, 0], 0.232, 0.232, w.m(0x8b633c), 32));
  for (const y of [0.05, 0.2, 0.4, 0.55]) {
    const hoop = new THREE.Mesh(w.keep(new THREE.TorusGeometry(0.239 + 0.05 * Math.sin((y / 0.6) * Math.PI), 0.0075, 6, 36)), iron);
    hoop.rotation.x = Math.PI / 2;
    hoop.scale.z = 2;
    hoop.position.y = y;
    list.push(hoop);
  }
  const stout = w.m(0x120a07);
  const cream = w.m(0xeadcbb);
  const glass = w.m(0x9fb0ae);
  for (let i = 0; i < 5; i++) {
    const a = Math.PI + (i - 2) * -0.86;
    const x = Math.sin(a) * 0.165;
    const z = Math.cos(a) * 0.165;
    const full = 0.075 + 0.05 * chance(i, 3);
    list.push(
      w.tube([x, 0.6, z], [x, 0.606, z], 0.029, 0.029, glass, 16),
      w.tube([x, 0.606, z], [x, 0.606 + full, z], 0.029, 0.037, stout, 16),
      w.tube([x, 0.606 + full, z], [x, 0.62 + full, z], 0.0372, 0.0378, cream, 16),
    );
  }
  return w.done({ table: list }).table;
}
