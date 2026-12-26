/* The sea, the wind, the rain and the fires: everything that never quite stops, and the birds that sing in between. */
import type { Rng } from '../core/rng';
import type { Biome, GameState, Surface, World } from '../core/types';
import type { Bank } from './bank';
import type { Mixer } from './mixer';
import type { Cover } from './places';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A looping noise with a colour and a level that can be leaned on. */
interface Bed { level: GainNode; colour: BiquadFilterNode; pan: StereoPannerNode; source: AudioBufferSourceNode }

const RINGS = [8, 20, 40, 70, 110, 170] as const;
const SPOKES = 12;
/** Metres past which one wave can no longer be told from the next. */
const COUNTED = 75;

/** What rain sounds like coming down on each kind of ground: how soft, and how hard. Water has its own. */
const GROUND: Record<Surface, readonly [soft: number, hard: number]> = { grass: [1, 0], heather: [0.9, 0.05], sand: [0.8, 0], shingle: [0.35, 0.55], rock: [0.1, 0.9], wood: [0.2, 0.8], water: [0, 0] };

/** Times of the day, by the sun. */
type Hour = 'dawn' | 'day' | 'dusk' | 'night';
interface Call {
  key: string; gain: number; reach: number;
  /** How far off it is, and how high. */
  far: readonly [number, number]; high?: number;
  /** How likely, in each part of the day. */
  when: Partial<Record<Hour, number>>;
  /** Not until this many lamps are lit. The island comes back light by light. */
  lit?: number;
  room?: number;
}
const GULL: Call = { key: 'gullfar', gain: 0.3, reach: 30, far: [45, 115], high: 14, when: { dawn: 2, day: 2, dusk: 1 }, room: 0.7 };
const RAVEN: Call = { key: 'raven', gain: 0.24, reach: 30, far: [50, 110], high: 25, when: { day: 0.8, dusk: 0.6 }, room: 0.7 };
const LARK: Call = { key: 'lark', gain: 0.15, reach: 34, far: [30, 80], high: 45, when: { dawn: 2, day: 1.6 }, lit: 2, room: 0.35 };
const PIPIT: Call = { key: 'pipit', gain: 0.09, reach: 24, far: [18, 50], high: 8, when: { dawn: 1.5, day: 1.8, dusk: 0.3 }, room: 0.3 };
const CURLEW: Call = { key: 'curlew', gain: 0.4, reach: 26, far: [60, 130], high: 6, when: { dawn: 1.4, day: 0.3, dusk: 1.6, night: 0.8 }, lit: 1, room: 0.9 };
const SNIPE: Call = { key: 'snipe', gain: 0.17, reach: 30, far: [35, 80], high: 35, when: { dawn: 0.8, dusk: 2, night: 1 }, lit: 1, room: 0.4 };
const CRAKE: Call = { key: 'corncrake', gain: 0.17, reach: 22, far: [40, 90], when: { dusk: 0.5, night: 1.4 }, lit: 3, room: 0.3 };
const JACKDAW: Call = { key: 'jackdaw', gain: 0.17, reach: 24, far: [35, 90], high: 15, when: { dawn: 0.8, day: 1, dusk: 1.6 }, lit: 1, room: 0.5 };
const WADER: Call = { key: 'wader', gain: 0.2, reach: 26, far: [35, 90], when: { dawn: 1.5, day: 1.2, dusk: 1.2, night: 0.4 }, lit: 1, room: 0.5 };
const WREN: Call = { key: 'wren', gain: 0.07, reach: 18, far: [12, 35], high: 1, when: { dawn: 2, day: 1, dusk: 0.5 }, room: 0.25 };
const BLACKBIRD: Call = { key: 'blackbird', gain: 0.13, reach: 28, far: [25, 70], high: 6, when: { dawn: 3, day: 0.4, dusk: 2.6 }, lit: 2, room: 0.45 };
const GANNET: Call = { key: 'gannet', gain: 0.25, reach: 26, far: [50, 110], when: { day: 0.7 }, room: 0.6 };
const BEE: Call = { key: 'bee', gain: 0.07, reach: 5, far: [1.5, 4], high: 0.5, when: { day: 1.3 }, lit: 2, room: 0 };
const HOMES: Record<Biome, readonly Call[]> = {
  sea: [GULL], seabed: [GULL, WADER],
  beach: [GULL, WADER, WADER, CURLEW, WREN],
  meadow: [LARK, PIPIT, JACKDAW, BLACKBIRD, CURLEW, CRAKE, SNIPE, WREN, BEE],
  moor: [PIPIT, PIPIT, LARK, CURLEW, SNIPE, SNIPE, RAVEN, BEE],
  rock: [GULL, WREN, RAVEN, JACKDAW],
  cliff: [GULL, GULL, JACKDAW, RAVEN, GANNET],
  summit: [RAVEN, PIPIT],
};

interface Spot { x: number; y: number; z: number }

export class Ambience {
  private beds = new Map<string, Bed>();
  private lit: number[] = [];
  private nextWave = 0;
  private nextWild = 0;
  /** Something is happening that no bird should sing over. */
  still = false;
  private nextLap = 0;
  private nextDrop = 0;
  /** 1 at the water's edge .. 0 far inland, and which way the water is. */
  private coast = 1;
  private seaX = 0;
  private seaZ = 1;
  private spoke = 0;
  private feltX = 0;
  private feltZ = 0;
  private reach = new Float32Array(SPOKES).fill(60);
  /** The sea hears about a storm late, and is the last to let it go. */
  private swell = -1;
  /** How much the last storm is still being listened for. */
  private after = 0;
  private worst = 0;
  /** A breeze is not a constant: it gets up, and it lies down again. */
  private breeze = 0.5;
  private breezeTo = 0.5;
  private nextBreeze = 0;
  /** Birds sing by turns and then, all at once, do not. */
  private lively = true;
  private nextSpell = 20;
  private then = 0;
  private soft = 1;
  private hard = 0;

  constructor(private mixer: Mixer, private bank: Bank, private rng: Rng, private world: World | undefined) {}

  /** 0..1: how much of the fire is left while a story is up in the smoke of it. */
  dim = 1;

  braziers(index: number) { if (!this.lit.includes(index)) this.lit.push(index); }

  /** A bed starts as soon as its sound has been made. */
  private bed(name: string, loop: string, kind: BiquadFilterType, hz: number, q: number, rate = 1, to: AudioNode = this.mixer.weather): Bed | undefined {
    const have = this.beds.get(name);
    if (have) return have;
    const buffer = this.bank.get(loop)?.[0];
    if (!buffer) return undefined;
    const { ac } = this.mixer;
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = rate;
    const colour = ac.createBiquadFilter();
    colour.type = kind; colour.frequency.value = hz; colour.Q.value = q;
    const level = ac.createGain();
    level.gain.value = 0;
    const pan = ac.createStereoPanner();
    source.connect(colour).connect(level).connect(pan).connect(to);
    source.start(0, this.rng() * buffer.duration);
    const bed = { level, colour, pan, source };
    this.beds.set(name, bed);
    return bed;
  }

  private set(bed: Bed | undefined, level: number, hz: number, pan: number, t: number, ease = 0.25) {
    if (!bed) return;
    bed.level.gain.setTargetAtTime(level, t, ease);
    bed.colour.frequency.setTargetAtTime(hz, t, ease);
    bed.pan.pan.setTargetAtTime(pan, t, ease * 1.6);
  }

  /** Feel outward for water, one spoke at a time. Somewhere else altogether, all of them at once. */
  private feel(x: number, z: number, tide: number) {
    const { world } = this;
    if (!world) return;
    const jumped = Math.hypot(x - this.feltX, z - this.feltZ) > 25;
    this.feltX = x; this.feltZ = z;
    if (jumped) { this.coast = 0; this.nextWave = 0; for (let i = 0; i < SPOKES * 2; i++) this.spokeAt(world, x, z, tide); }
    else this.spokeAt(world, x, z, tide);
  }

  private spokeAt(world: World, x: number, z: number, tide: number) {
    const a = (this.spoke / SPOKES) * Math.PI * 2;
    const dx = Math.sin(a), dz = Math.cos(a);
    let d = 260;
    for (const r of RINGS) if (world.heightAt(x + dx * r, z + dz * r) < tide) { d = r; break; }
    this.reach[this.spoke] = d;
    this.spoke = (this.spoke + 1) % SPOKES;
    let near = 260, sx = 0, sz = 0;
    for (let i = 0; i < SPOKES; i++) {
      const v = this.reach[i]!;
      near = Math.min(near, v);
      const w = 1 / (v + 10);
      sx += Math.sin((i / SPOKES) * Math.PI * 2) * w;
      sz += Math.cos((i / SPOKES) * Math.PI * 2) * w;
    }
    this.coast += (1 / (1 + (near / 34) ** 1.3) - this.coast) * 0.25;
    const l = Math.hypot(sx, sz) || 1;
    this.seaX = sx / l; this.seaZ = sz / l;
  }

  /** Ten times a second. `hush` 0..1 is the finale holding its breath. */
  update(state: GameState, hush: number, cover: Cover) {
    const { mixer, rng, world } = this;
    const t = mixer.ac.currentTime, dt = Math.min(0.5, Math.max(0, t - this.then));
    this.then = t;
    const { player, storm, gust } = state;
    const p = player.position;
    this.feel(p.x, p.z, state.tide);
    const height = Math.max(0, p.y);
    const quiet = 1 - 0.88 * hush;
    const high = 1 / (1 + height / 70);
    /** Out from under everything. */
    const sky = (1 - 0.93 * cover.tomb) * (1 - 0.8 * cover.cave);
    const shelter = Math.max(state.shelter, 0.25 * cover.alley);

    if (this.swell < 0) this.swell = storm;
    this.swell += (storm - this.swell) * Math.min(1, dt / (storm > this.swell ? 14 : 55));
    const { swell } = this;
    this.worst = Math.max(storm, this.worst - dt / 40);
    this.after = Math.max(this.worst > 0.55 ? this.worst * (1 - storm) : 0, this.after - dt / 70);
    if (t > this.nextBreeze) { this.nextBreeze = t + 5 + 11 * rng(); this.breezeTo = rng() ** 1.4; }
    this.breeze += (this.breezeTo - this.breeze) * Math.min(1, dt / 2.6);

    // The far sea: one long breath, from the side it is on, and duller the more island is in the way.
    // Drawn right back, it is a rumour at the edge of things.
    const back = p.y < -0.4 && state.tide < -1.5 ? 0.35 : 1;
    const facing = mixer.front(this.seaX, this.seaZ);
    const pan = mixer.side(this.seaX * 8, this.seaZ * 8);
    // A scene set right out on the water has nothing else to listen to.
    // With her chin on it the far sea is behind a hill of water, and the near sea is at both ears.
    const swims = player.mode === 'swim' && !state.cinematic && !state.title;
    const out = state.cinematic && !state.title && this.reach.every((r) => r === RINGS[0]) ? 1.9 : 1;
    const sea = out * back * (0.06 + 0.42 * this.coast) * (0.5 + 1.15 * swell) * (0.55 + 0.45 * high) * (1 - 0.95 * cover.tomb) * (1 - 0.3 * cover.cave) * (swims ? 0.62 : 1);
    this.set(this.bed('sea', 'surf', 'lowpass', 900, 0.4), sea * quiet, (230 + 2700 * this.coast ** 1.4 * high + 700 * swell) * (0.8 + 0.2 * facing) * (1 - 0.6 * cover.cave) * (swims ? 0.55 : 1), pan * 0.55 * (1 - 0.5 * this.coast), t, 0.5);

    if (swims || this.beds.has('close')) this.set(this.bed('close', 'surf', 'bandpass', 640, 0.5, 0.62), swims ? 0.3 * quiet * (0.75 + 0.25 * Math.sin(t * 1.1)) : 0, 560 + 160 * Math.sin(t * 0.83), 0.3 * Math.sin(t * 0.37), t, 0.3);
    this.gusts(state, t, quiet * sky);

    // Wind. How hard it blows here: by the weather, by the height of the ground, and by what stands in front of her.
    const blow = clamp01(Math.hypot(state.wind.x, state.wind.z) / 1.4);
    const up = clamp01(height / 110);
    const open = (1 - 0.78 * shelter) * sky * (swims ? 0.7 : 1);
    const force = clamp01((0.05 + 0.13 * blow + 0.16 * this.breeze) * (1 - 0.5 * storm) + 0.6 * storm + 0.2 * up * (0.5 + 0.5 * this.breeze) + gust * (0.1 + 0.3 * storm)) * open;
    const wide = mixer.side(-state.wind.x * 8, -state.wind.z * 8);
    // The weight of it, which is most of it; then the tearing edge of a gust, which arrives after and from one side.
    this.set(this.bed('wind', 'air', 'lowpass', 300, 0.3), (0.05 + 1.3 * force ** 1.75) * quiet * (0.12 + 0.88 * sky), 170 + 2900 * force ** 1.5 + 500 * up * open, wide * 0.3, t, 0.4);
    const edge = clamp01(0.3 * force + gust * (0.25 + 0.75 * storm)) * open;
    this.set(this.bed('edge', 'air', 'bandpass', 700, 0.5, 1.37), 0.72 * edge ** 1.8 * quiet, 480 + 900 * edge, wide * 0.65, t, 0.28);
    // The grass, combed.
    const lawn = this.soft * (player.mode === 'glide' ? 0 : 1);
    this.set(this.bed('hiss', 'noise', 'bandpass', 3200, 0.5), (0.012 + 0.085 * force ** 1.2 * (0.5 + 0.7 * gust)) * lawn * open * quiet, 2500 + 1300 * force, -wide * 0.3, t, 0.35);
    // Tuned to the music: D when it is only blowing, A when it means it.
    const song = clamp01(storm * 1.1 - 0.15 + 0.5 * gust + 0.2 * up) * open;
    this.set(this.bed('keen', 'noise', 'bandpass', 293.7, 34), 0.5 * song * song * quiet, 293.7 * (1 + 0.03 * Math.sin(t * 0.7) * gust), 0.35, t, 0.7);
    this.set(this.bed('keen2', 'noise', 'bandpass', 440, 42), 0.42 * clamp01(gust * 1.2 - 0.2) * song * quiet, 440 * (1 + 0.045 * Math.sin(t * 0.9 + 1)), -0.4, t, 0.5);

    this.rain(state, t, quiet, sky, cover);

    // Air past the ears, running or flying.
    const speed = player.velocity.length();
    const air = player.mode === 'glide' ? clamp01(speed / 16) : clamp01((speed - 4) / 14) * (player.riding ? 0.75 : 0.4);
    this.set(this.bed('rush', 'air', 'bandpass', 500, 0.4, 1.8), 1.25 * air * air, 300 + 70 * speed, player.roll * 0.7, t, 0.18);

    // The lantern, close to your chest, and the nearest fire.
    const flutter = player.flame * (0.022 + 0.09 * gust * (1 - 0.7 * Math.max(player.shield, shelter)));
    this.set(this.bed('lantern', 'fire', 'lowpass', 1800, 0.5), flutter * quiet, 1500 + 2500 * gust, 0.12, t, 0.12);
    // In the week the story lights them, and only the world knows which.
    const burning = world?.object?.userData.burning as (() => readonly Spot[]) | undefined;
    const bowls = burning?.() ?? this.lit.flatMap((i) => world?.sites.braziers[i]?.bowl ?? []);
    let best = 1e9, b: Spot | undefined;
    for (const bowl of bowls) { const d = mixer.distance(bowl); if (d < best) { best = d; b = bowl; } }
    // One that has gone out is let die.
    if (!b) { if (this.beds.has('fire')) this.set(this.beds.get('fire'), 0, 900, 0, t, 0.6); }
    else {
      this.set(this.bed('fire', 'fire', 'lowpass', 5000, 0.5), (0.5 * this.dim) / (1 + (best / 4.5) ** 1.7), 700 + 7000 * Math.exp(-best / 14), mixer.side(b.x - p.x, b.z - p.z) * 0.7, t, 0.3);
    }

    if (hush < 0.5 && !state.inside) {
      this.waves(state, t, back, cover);
      this.wild(state, t, cover);
    }
    // What the trees and the walls are still letting go of.
    if (t > this.nextDrop) {
      this.nextDrop = t + 0.3 + 2.4 * rng() ** 2 / Math.max(0.2, this.after);
      if (this.after > 0.12 && storm < 0.4 && !state.inside && !cover.tomb && !cover.cave) {
        const a = rng() * Math.PI * 2, d = 1.5 + 5 * rng();
        mixer.place('drip', { x: p.x + Math.sin(a) * d, y: p.y, z: p.z + Math.cos(a) * d }, { gain: 0.07 * this.after * (0.5 + rng()), reach: 6, rate: 1 + 0.9 * rng(), room: 0.1 });
      }
    }
  }

  private ear = 1;
  /** A fair-day gust going over the water, dark where it is. From the shore it is next to nothing: a long breath in, out there, and gone along. */
  private gusts(state: GameState, t: number, quiet: number) {
    const { mixer } = this, p = state.player.position, afloat = state.player.boat || state.player.mode === 'swim';
    const paw = this.world?.object?.userData.gustAt as ((x: number, z: number) => number) | undefined;
    let most = 0, side = 0;
    if (paw && this.coast > 0.25 && p.y - state.tide < 22 && !state.inside) for (const [out, turn] of [[0, 0], [22, 0], [45, 0.5], [45, -0.5]] as const) {
      if (!out && !afloat) continue;
      const c = Math.cos(turn), s = Math.sin(turn), dx = (this.seaX * c + this.seaZ * s) * out, dz = (this.seaZ * c - this.seaX * s) * out;
      const here = paw(p.x + dx, p.z + dz) * (out ? 1 : 1.5);
      if (here > most) { most = here; side = out ? mixer.side(dx, dz) : 0; }
    }
    this.set(this.bed('paw', 'noise', 'bandpass', 1500, 0.7, 0.8), (afloat ? 0.05 : 0.028) * most * this.coast * quiet, 1150 + 900 * most, side * 0.6, t, 0.9);
  }

  /** It is not the rain you hear but what it lands on. */
  private rain(state: GameState, t: number, quiet: number, sky: number, cover: Cover) {
    const { mixer, world } = this, { storm, gust, player } = state, p = player.position;
    // A shower with the sun still out is lighter than a storm, and brings no wind of its own.
    const moods = world?.object?.userData.moods as { shower?: number; snow?: number } | undefined;
    const fall = Math.max(clamp01((storm - 0.3) / 0.6), 0.85 * clamp01(moods?.shower ?? 0)) * (1 - 0.95 * clamp01(moods?.snow ?? 0));
    const [soft, hard] = GROUND[world?.surfaceAt(p.x, p.z) ?? 'grass'];
    this.soft += (soft - this.soft) * 0.12; this.hard += (hard - this.hard) * 0.12;
    const sea = clamp01(1.25 * this.coast - 0.2) * (1 / (1 + Math.max(0, p.y) / 14));
    // In sheets, when there is wind to make sheets of it.
    const loud = fall ** 1.3 * (0.72 + 0.45 * gust + 0.12 * Math.sin(t * 0.63) * storm) * (1 - 0.35 * state.shelter) * quiet * (0.05 + 0.95 * sky);
    const muffled = 1 - 0.75 * Math.max(cover.cave, cover.tomb);
    this.set(this.bed('rain-soft', 'rain-soft', 'lowpass', 4200, 0.4), 0.3 * loud * (0.35 + 0.65 * this.soft), (1500 + 3300 * fall) * muffled, 0, t, 0.5);
    this.set(this.bed('rain-hard', 'rain', 'lowpass', 5200, 0.4), 0.42 * loud * this.hard, (3000 + 2600 * fall) * muffled, 0, t, 0.5);
    this.set(this.bed('rain-water', 'rain-water', 'lowpass', 4800, 0.4), 0.42 * loud * sea, (2600 + 2400 * fall) * muffled, mixer.side(this.seaX * 8, this.seaZ * 8) * 0.4 * (1 - sea), t, 0.5);
    // On her own hood, close; or on two feet of thatch.
    const hood = player.mode === 'swim' || state.title ? 0 : 1;
    this.set(this.bed('hood', 'hood', 'lowpass', 3000, 0.4), 0.34 * fall * quiet * sky * hood, 1400 + 1500 * fall, 0, t, 0.4);
    if (state.inside || this.beds.has('thatch')) this.set(this.bed('thatch', 'hood', 'lowpass', 700, 0.4, 0.72, mixer.effects), state.inside ? 0.3 * fall : 0, 560, 0, t, 0.3);
  }

  /** Waves you can count, each arriving somewhere along the actual shore. */
  private waves(state: GameState, t: number, back: number, cover: Cover) {
    const { mixer, rng, world, swell } = this, p = state.player.position;
    if (t > this.nextWave) {
      this.nextWave = t + (4.4 + 4.6 * rng()) * (1.1 - 0.42 * swell);
      // Nearer water is likelier, and louder with it.
      let sum = 0;
      const chance = (i: number) => (this.reach[i]! > COUNTED ? 0 : 1 / (this.reach[i]! + 6));
      for (let i = 0; i < SPOKES; i++) sum += chance(i);
      let roll = rng() * sum, i = 0;
      if (sum > 0) {
        while (i < SPOKES - 1 && (roll -= chance(i)) > 0) i++;
        const a = ((i + (rng() - 0.5) * 0.9) / SPOKES) * Math.PI * 2, d = this.reach[i]!;
        const at = { x: p.x + Math.sin(a) * d, y: state.tide, z: p.z + Math.cos(a) * d };
        const inland = Math.max(1, d - 7);
        const shore = world?.surfaceAt(p.x + Math.sin(a) * inland, p.z + Math.cos(a) * inland) ?? 'sand';
        const steep = (world?.heightAt(p.x + Math.sin(a) * inland, p.z + Math.cos(a) * inland) ?? 0) - state.tide > 5;
        const wall = (shore !== 'sand' && shore !== 'shingle' && steep) || (shore === 'rock' && rng() < 0.5);
        const far = mixer.distance(at), size = 0.42 + 0.75 * swell;
        const lone = cover.tomb > 0.5 ? 0 : back * (1 - 0.5 * cover.cave);
        const took = mixer.place(wall ? 'breaker' : 'wave', at, { gain: (wall ? 0.95 : 0.8) * size * lone, reach: 24, rate: (0.85 + 0.28 * rng()) * (1.08 - 0.2 * swell), room: 0.1, delay: far / 343, to: mixer.weather });
        // Stones, dragged back down after it.
        if (shore === 'shingle' && took && far < 45) for (let k = 0; k < 4; k++) mixer.place('shingle', at, { gain: 0.16 * size * lone, reach: 12, rate: 0.62 + 0.2 * rng(), delay: 2.4 + 0.24 * k + 0.1 * rng(), room: 0, to: mixer.weather });
      }
    }
    // Between the waves, at the very edge, small water has its own small say.
    if (t > this.nextLap) {
      const swims = state.player.mode === 'swim' && !state.cinematic && !state.title;
      this.nextLap = t + (swims ? 0.45 + 0.9 * rng() : 0.7 + 1.9 * rng());
      if (swims) { this.ear = -this.ear; mixer.play('at-ear', (0.12 + 0.1 * rng()) * (1 + 0.4 * swell), { rate: 0.85 + 0.35 * rng(), pan: this.ear * (0.5 + 0.35 * rng()) }); return; }
      if (this.coast > 0.72 && p.y - state.tide < 3 && state.player.mode !== 'glide' && !cover.tomb) mixer.play('lap', 0.11 * (0.4 + 0.6 * rng()) * back * (1 - 0.5 * swell), { rate: 0.8 + 0.5 * rng(), pan: clamp01(0.5 + 0.5 * mixer.side(this.seaX * 8, this.seaZ * 8) + 0.5 * (rng() - 0.5)) * 1.4 - 0.7, room: 0.05 });
    }
  }

  /** Whoever lives here, at this hour, when they feel like it. */
  private wild(state: GameState, t: number, cover: Cover) {
    const { mixer, rng, world } = this;
    if (t > this.nextSpell) { this.lively = !this.lively; this.nextSpell = t + (this.lively ? 22 + 30 * rng() : 9 + 16 * rng()); }
    if (t < this.nextWild || this.still) return;
    const h = ((state.dayTime % 1) + 1) % 1;
    const hour: Hour = h < 0.2 || h > 0.83 ? 'night' : h < 0.33 ? 'dawn' : h > 0.7 ? 'dusk' : 'day';
    this.nextWild = t + (this.lively ? 2.6 + 6 * rng() : 9 + 9 * rng()) * (hour === 'dawn' ? 0.6 : hour === 'night' ? 2 : 1);
    if (cover.tomb > 0.4 || cover.cave > 0.6) return;
    // Nothing sings in a gale, and after one it is a while before anybody goes first.
    if (rng() < Math.max(1.35 * state.storm, 0.95 * this.after)) return;
    const { x, y, z } = state.player.position;
    const home = HOMES[world?.biomeAt(x, z) ?? 'meadow'];
    const chance = (c: Call) => (state.weekDay === undefined && state.lit < (c.lit ?? 0) ? 0 : (c.when[hour] ?? 0));
    let roll = rng() * Math.max(2.5, home.reduce((n, c) => n + chance(c), 0));
    const who = home.find((c) => (roll -= chance(c)) < 0);
    if (!who || (who.key === 'bee' && (state.gust > 0.4 || y > 60))) return;
    const a = rng() * Math.PI * 2, d = who.far[0] + (who.far[1] - who.far[0]) * rng();
    const at = { x: x + Math.sin(a) * d, y: y + (who.high ?? 1) * (0.6 + 0.6 * rng()), z: z + Math.cos(a) * d };
    const call = { gain: who.gain, reach: who.reach, room: who.room, rate: 0.94 + 0.12 * rng() };
    const took = mixer.place(who.key, at, call);
    // Now and then somebody answers.
    if (took && rng() < 0.3 && who.key !== 'bee') mixer.place(who.key, { x: at.x + 50 * (rng() - 0.5), y: at.y, z: at.z + 50 * (rng() - 0.5) }, { ...call, gain: who.gain * 0.6, rate: 0.94 + 0.12 * rng(), delay: took + 0.4 + 1.5 * rng() });
  }

  stop() { for (const b of this.beds.values()) { b.source.stop(); b.pan.disconnect(); } this.beds.clear(); }
}
