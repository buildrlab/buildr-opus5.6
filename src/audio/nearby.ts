/* Sounds that belong to one place: the bare seabed and its wreck, the singing stones, the birds round the last lamp. */
import type { Rng } from '../core/rng';
import type { GameState, World } from '../core/types';
import type { Mixer } from './mixer';
import { STONE_NOTES } from './score';
import { POOL_NOTE, midiToHz } from './dsp';

/** Metres at which a singing stone wakes, as its marks do. */
const WAKES = 16;
/** Half the length of the wreck, along the path. */
const WRECK = 13;
/** Pools ring in the tune's own notes. */
const POOL_NOTES = [81, 83, 86, 88, 93] as const;

/** Next to the streams, which go up to 1. */
const LOUGH_FALL = 1.35;
/** The stream at her feet. Under talk, and over the wind of an ordinary day. */
const BROOK = 0.65;

interface Grove { x: number; z: number; r: number }
interface Fall { x: number; y: number; z: number; size: number }

/** A piece of a stream: how steep it is there, 0 standing .. 1 falling, and whether it is under a road. */
interface Reach { x: number; y: number; z: number; steep: number; under: boolean }

interface Hum { level: GainNode; pan: StereoPannerNode }

export class Nearby {
  private wreck: { x: number; z: number } | undefined;
  private hums: Hum[] = [];
  private flock: { level: GainNode; pan: StereoPannerNode; colour: BiquadFilterNode } | undefined;
  private ribbons: { level: GainNode; pan: StereoPannerNode } | undefined;
  private nextDrip = 0;
  private nextWeed = 0;
  private nextPool = 0;
  private nextCreak = 0;
  private nextCry = 0;
  private leaves: { level: GainNode; pan: StereoPannerNode; colour: BiquadFilterNode } | undefined;
  private water: { level: GainNode; pan: StereoPannerNode; colour: BiquadFilterNode } | undefined;
  private weight: { level: GainNode; pan: StereoPannerNode; colour: BiquadFilterNode } | undefined;
  private brook: { level: GainNode; pan: StereoPannerNode; colour: BiquadFilterNode } | undefined;
  private reaches: Reach[] | undefined;
  private nextSong = 0;
  private nextTwig = 0;

  constructor(private mixer: Mixer, private rng: Rng, private world: World | undefined) {
    // The wreck lies across the walk, about seven tenths of the way over the part the sea covers.
    const walk = world?.sites.paths.find((p) => p.to === 'tide')?.points;
    if (!walk) return;
    const first = walk.findIndex((p) => p.y < -1.1);
    let last = walk.length - 1;
    while (last > first && walk[last]!.y >= -1.1) last--;
    if (first < 0) return;
    const a = walk[first]!, b = walk[last]!;
    const middle = 0.63 + 11.75 / Math.max(30, Math.hypot(b.x - a.x, b.z - a.z));
    const p = walk[Math.round(first + (last - first) * Math.min(1, middle))]!;
    this.wreck = { x: p.x, z: p.z };
  }

  /** True out on the sea floor with the water drawn back. */
  onSeabed(state: GameState) {
    const p = state.player.position;
    return state.tide < -1.5 && p.y < -0.4 && state.player.mode !== 'swim';
  }

  /** Ten times a second. `hush` 0..1 is the finale holding its breath. */
  update(state: GameState, hush: number) {
    const t = this.mixer.ac.currentTime;
    // Over on the mainland, everything else here is somewhere else, though it has the same numbers.
    if (this.world?.where === 'mainland') {
      for (const n of [this.leaves, this.water, this.weight, this.ribbons, this.flock, ...this.hums]) n?.level.gain.setTargetAtTime(0, t, 0.3);
      return this.stream(state, t, hush);
    }
    this.brook?.level.gain.setTargetAtTime(0, t, 0.3);
    if (this.onSeabed(state)) this.seabed(state, t);
    this.stones(state, t);
    this.birds(state, t, hush);
    this.thorn(state, t);
    this.trees(state, t, hush);
    this.falls(state, t, hush);
  }

  /** A looping noise that can be leaned on, made once its sound exists. */
  private noise(kind: BiquadFilterType, hz: number, q: number, of = 'noise') {
    const buffer = this.mixer.pick(of);
    if (!buffer) return undefined;
    const { ac } = this.mixer;
    const s = ac.createBufferSource(), colour = ac.createBiquadFilter(), level = ac.createGain(), pan = ac.createStereoPanner();
    s.buffer = buffer; s.loop = true;
    colour.type = kind; colour.frequency.value = hz; colour.Q.value = q;
    level.gain.value = 0;
    s.connect(colour).connect(level).connect(pan).connect(this.mixer.weather);
    s.start(0, this.rng() * buffer.duration);
    return { level, pan, colour };
  }

  /** Leaves: a long hush that swells with each gust, and small birds who have opinions once the storm has thinned. */
  private trees(state: GameState, t: number, hush: number) {
    const groves = this.world?.object?.userData.groves as Grove[] | undefined;
    if (!groves?.length) return;
    const p = state.player.position;
    // How far into the trees, 0..1, and which way most of them are.
    let among = 0, best: Grove | undefined, px = 0, pz = 0;
    for (const g of groves) {
      const d = Math.max(0, Math.hypot(g.x - p.x, g.z - p.z) - g.r);
      if (d > 70) continue;
      const near = 1 / (1 + (d / 13) ** 1.6);
      px += (g.x - p.x) * near; pz += (g.z - p.z) * near;
      if (near > among) { among = near; best = g; }
    }
    if (!best && !this.leaves) return;
    this.leaves ??= this.noise('bandpass', 3000, 0.45);
    if (this.leaves) {
      const blow = Math.min(1, 0.25 + 0.4 * state.storm + 0.55 * state.gust);
      this.leaves.level.gain.setTargetAtTime(0.85 * among * blow ** 1.4 * (1 - 0.85 * hush), t, 0.35);
      this.leaves.colour.frequency.setTargetAtTime(2300 + 2600 * blow, t, 0.35);
      this.leaves.pan.pan.setTargetAtTime(this.mixer.side(px, pz) * 0.5 * (1 - 0.6 * among), t, 0.4);
    }
    if (!best || among < 0.3 || hush > 0.3) return;
    const perch = () => {
      const a = this.rng() * Math.PI * 2, d = best!.r * Math.sqrt(this.rng());
      const x = best!.x + Math.sin(a) * d, z = best!.z + Math.cos(a) * d;
      return { x, y: (this.world?.heightAt(x, z) ?? p.y) + 3 + 4 * this.rng(), z };
    };
    if (t > this.nextTwig) {
      this.nextTwig = t + (5 + 9 * this.rng()) / (0.5 + state.storm);
      if (state.storm > 0.35) this.mixer.place('timber', perch(), { gain: 0.16, reach: 9, rate: 1.3 + 0.5 * this.rng(), room: 0.2 });
    }
    if (t > this.nextSong) {
      const calm = 1 - state.storm;
      this.nextSong = t + (2.5 + 6 * this.rng()) / Math.max(0.35, calm);
      const hour = ((state.dayTime % 1) + 1) % 1;
      const night = hour < 0.2 || hour > 0.8;
      if (this.rng() > calm * 1.2) return;
      const who = this.rng();
      const [key, gain, reach] = night ? (['robin', 0.06, 13] as const) : who < 0.45 ? (['robin', 0.12, 15] as const) : who < 0.8 ? (['finch', 0.1, 17] as const) : (['pigeon', 0.13, 20] as const);
      if (!night || who < 0.3) this.mixer.place(key, perch(), { gain, reach, rate: 0.94 + 0.12 * this.rng(), room: 0.35 });
    }
  }

  /** The burn down Glengesh, all of it that is near enough to hear: a chatter where it is level, and white water where it falls. */
  private stream(state: GameState, t: number, hush: number) {
    const land = this.world?.mainland as (NonNullable<World['mainland']> & { burn?: { x: number; y: number; z: number }[] }) | undefined, burn = land?.burn;
    if (!burn?.length) return;
    this.reaches ??= burn.map((p, i) => {
      const a = burn[Math.max(0, i - 3)]!, b = burn[Math.min(burn.length - 1, i + 3)]!;
      const steep = Math.min(1, Math.max(0, (a.y - b.y) / Math.max(1, Math.hypot(a.x - b.x, a.z - b.z)) / 0.5));
      return { x: p.x, y: p.y, z: p.z, steep, under: !!land?.road?.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 5) };
    });
    let talk = 0, white = 0, px = 0, pz = 0, near = 1e9;
    const p = state.player.position;
    for (const r of this.reaches) {
      const d = this.mixer.distance(r);
      if (d > 120) continue;
      near = Math.min(near, d);
      // What falls carries further than what runs.
      const heard = (r.under ? 0.55 : 1) / (1 + (d / (5 + 6 * r.steep)) ** 2);
      talk += heard * (0.55 + 0.45 * r.steep); white += heard * r.steep ** 1.5;
      px += (r.x - p.x) * heard; pz += (r.z - p.z) * heard;
    }
    if (!talk && !this.brook) return;
    const quiet = 1 - 0.8 * hush, side = this.mixer.side(px, pz) * 0.75;
    this.brook ??= this.noise('lowpass', 5200, 0.4, 'brook');
    if (this.brook) {
      // Seven or so of them make the whole of what is beside her.
      this.brook.level.gain.setTargetAtTime(BROOK * Math.min(1.25, Math.sqrt(talk / 6)) * (talk > 0.02 ? 1 : 0) * quiet, t, 0.3);
      this.brook.pan.pan.setTargetAtTime(side, t, 0.3);
      this.brook.colour.frequency.setTargetAtTime(1300 + 3900 * Math.exp(-near / 22), t, 0.4);
    }
    if (white > 0.02) this.water ??= this.noise('bandpass', 1100, 0.35);
    if (!this.water) return;
    this.water.level.gain.setTargetAtTime(0.6 * Math.min(1.2, Math.sqrt(white / 5)) * quiet, t, 0.3);
    this.water.colour.frequency.setTargetAtTime(700 + 700 * Math.exp(-near / 25), t, 0.4);
    this.water.pan.pan.setTargetAtTime(side, t, 0.3);
  }

  /** The nearest falling water. */
  private falls(state: GameState, t: number, hush: number) {
    const streams = (this.world?.object?.userData.falls as Fall[] | undefined) ?? [], lough = this.world?.sites.lough?.fall;
    const falls = lough ? [...streams, { x: lough.x, y: lough.y, z: lough.z, size: LOUGH_FALL }] : streams;
    if (!falls.length) return;
    let at: Fall | undefined, d = 90;
    for (const f of falls) { const x = this.mixer.distance(f); if (x < d) { d = x; at = f; } }
    if (!at && !this.water) return;
    this.water ??= this.noise('bandpass', 1100, 0.35);
    if (!this.water) return;
    const size = at?.size ?? 0;
    this.water.level.gain.setTargetAtTime(at ? ((0.25 + 0.75 * size) * (1 - 0.8 * hush)) / (1 + (d / (6 + 12 * size)) ** 1.7) : 0, t, 0.3);
    // Weight, for one that has any: felt in the chest close by, and gone by the time you are round the shore.
    if (size > 1) this.weight ??= this.noise('lowpass', 150, 0.6);
    this.weight?.level.gain.setTargetAtTime(at && size > 1 ? (1.5 * (1 - 0.8 * hush)) / (1 + (d / 13) ** 2.2) : 0, t, 0.3);
    if (!at) return;
    const p = state.player.position;
    this.water.colour.frequency.setTargetAtTime((1500 - 700 * size) * (0.6 + 0.8 * Math.exp(-d / 25)), t, 0.4);
    this.water.pan.pan.setTargetAtTime(this.mixer.side(at.x - p.x, at.z - p.z) * 0.7, t, 0.3);
  }

  private around(state: GameState, near: number, far: number, y = 0) {
    const a = this.rng() * Math.PI * 2, d = near + (far - near) * this.rng();
    const p = state.player.position;
    return { x: p.x + Math.sin(a) * d, y: p.y + y, z: p.z + Math.cos(a) * d };
  }

  private seabed(state: GameState, t: number) {
    const { mixer, rng } = this;
    if (t > this.nextDrip) {
      this.nextDrip = t + 0.25 + 1.1 * rng() ** 2;
      mixer.place('drip', this.around(state, 2, 14), { gain: 0.13 + 0.12 * rng(), reach: 8, rate: 0.75 + 0.6 * rng(), room: 0.9 });
    }
    if (t > this.nextWeed) {
      this.nextWeed = t + 1.2 + 2.6 * rng();
      mixer.place('weed', this.around(state, 1.5, 7), { gain: 0.2, reach: 6, rate: 0.85 + 0.35 * rng(), room: 0.1 });
    }
    if (t > this.nextPool) {
      this.nextPool = t + 4 + 6 * rng();
      mixer.place('pool', this.around(state, 4, 14), { gain: 0.15, reach: 9, rate: 2 ** ((rng.pick(POOL_NOTES) - POOL_NOTE) / 12), room: 1.4 });
    }
    const { wreck } = this;
    if (!wreck || t < this.nextCreak) return;
    const p = state.player.position;
    const d = Math.hypot(p.x - wreck.x, p.z - wreck.z);
    if (d > WRECK + 12) return;
    // She only complains while somebody is moving about in her.
    const walking = Math.min(1, state.player.velocity.length() / 3);
    this.nextCreak = t + (1.6 + 3.4 * rng()) * (1.6 - 0.8 * walking);
    const inside = d < WRECK;
    mixer.place('timber', this.around(state, 3, 6, 2.5), { gain: inside ? 0.42 : 0.24, reach: 9, rate: 0.72 + 0.4 * rng(), room: 0.6 });
  }

  /** Each stone keeps its own note under its breath. */
  private stones(state: GameState, t: number) {
    const chimes = this.world?.sites.chimes;
    if (!chimes) return;
    const p = state.player.position;
    const { ac } = this.mixer;
    chimes.forEach((stone, i) => {
      const d = Math.hypot(stone.top.x - p.x, stone.top.z - p.z);
      let hum = this.hums[i];
      if (!hum) {
        if (d > WAKES + 6) return;
        const level = ac.createGain();
        const pan = ac.createStereoPanner();
        level.gain.value = 0;
        // Its note, the octave under it, and a second voice a hair sharp so it breathes.
        for (const [ratio, amount] of [[0.5, 0.7], [1, 0.5], [1.004, 0.35]] as const) {
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.frequency.value = midiToHz(STONE_NOTES[i]!) * ratio;
          g.gain.value = amount;
          o.connect(g).connect(level);
          o.start();
        }
        level.connect(pan).connect(this.mixer.open);
        pan.connect(this.mixer.room);
        hum = this.hums[i] = { level, pan };
      }
      const near = Math.max(0, Math.min(1, (WAKES - d) / 12));
      hum.level.gain.setTargetAtTime(0.02 * near ** 1.4 * (0.8 + 0.2 * Math.sin(t * (0.7 + i * 0.13))), t, 0.5);
      hum.pan.pan.setTargetAtTime(this.mixer.side(stone.top.x - p.x, stone.top.z - p.z) * 0.8, t, 0.3);
    });
  }

  /** The wishing thorn: a whisper of ribbons that lifts with the gusts. */
  private thorn(state: GameState, t: number) {
    const at = (this.world?.object?.userData.thorn as { position: { x: number; y: number; z: number } } | undefined)?.position;
    if (!at) return;
    const d = this.mixer.distance(at);
    if (!this.ribbons) {
      const buffer = d < 45 ? this.mixer.pick('ribbons') : undefined;
      if (!buffer) return;
      const { ac } = this.mixer;
      const s = ac.createBufferSource();
      const level = ac.createGain();
      const pan = ac.createStereoPanner();
      s.buffer = buffer; s.loop = true;
      level.gain.value = 0;
      s.connect(level).connect(pan).connect(this.mixer.open);
      s.start();
      this.ribbons = { level, pan };
    }
    const p = state.player.position;
    this.ribbons.level.gain.setTargetAtTime(d > 60 ? 0 : (0.05 + 0.13 * state.gust) / (1 + (d / 9) ** 1.8), t, 0.2);
    this.ribbons.pan.pan.setTargetAtTime(this.mixer.side(at.x - p.x, at.z - p.z) * 0.7, t, 0.3);
  }

  /** Seventy pairs of wings, turning slowly round the last lamp. */
  private birds(state: GameState, t: number, hush: number) {
    const summit = this.world?.sites.lighthouses[4];
    if (!summit) return;
    const here = Math.max(0, Math.min(1, (state.finale - 0.12) * 4));
    const { ac } = this.mixer;
    if (!this.flock) {
      const buffer = here > 0 ? this.mixer.pick('flock') : undefined;
      if (!buffer) return;
      const s = ac.createBufferSource();
      const colour = ac.createBiquadFilter();
      const level = ac.createGain();
      const pan = ac.createStereoPanner();
      s.buffer = buffer; s.loop = true;
      colour.type = 'lowpass'; colour.frequency.value = 3000;
      level.gain.value = 0;
      s.connect(colour).connect(level).connect(pan).connect(this.mixer.open);
      s.start();
      this.flock = { level, pan, colour };
    }
    const d = this.mixer.distance(summit.lamp);
    const turn = t * 0.21;
    // The side of the wheel that is passing close is the side you hear.
    const pass = 0.72 + 0.28 * Math.sin(turn * 2);
    this.flock.level.gain.setTargetAtTime(0.3 * here * (1 - 0.9 * hush) * pass * (60 / (60 + d)), t, 0.5);
    this.flock.pan.pan.setTargetAtTime(0.6 * Math.sin(turn), t, 0.5);
    this.flock.colour.frequency.setTargetAtTime(1200 + 4200 * Math.exp(-d / 90), t, 0.5);
    if (here > 0.3 && hush < 0.3 && t > this.nextCry) {
      this.nextCry = t + 3 + 5 * this.rng();
      const a = turn + this.rng();
      this.mixer.place('gullfar', { x: summit.lamp.x + Math.sin(a) * 30, y: summit.lamp.y + 8, z: summit.lamp.z + Math.cos(a) * 30 }, { gain: 0.2, reach: 34, room: 0.9, rate: 0.95 + 0.2 * this.rng() });
    }
  }
}
