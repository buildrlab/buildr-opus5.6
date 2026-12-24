/* The sea, the wind, the rain and the fires: everything that never quite stops. */
import type { Rng } from '../core/rng';
import type { GameState, World } from '../core/types';
import type { Bank } from './bank';
import type { Mixer } from './mixer';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A looping noise with a colour and a level that can be leaned on. */
interface Bed { level: GainNode; colour: BiquadFilterNode; pan: StereoPannerNode; source: AudioBufferSourceNode }

const RINGS = [8, 20, 40, 70, 110, 170] as const;
const SPOKES = 12;

export class Ambience {
  private beds = new Map<string, Bed>();
  private lit: number[] = [];
  private nextWave = 0;
  private nextWild = 0;
  /** 1 at the water's edge .. 0 far inland, and which way the water is. */
  private coast = 1;
  private seaX = 0;
  private seaZ = 1;
  private spoke = 0;
  private reach = new Float32Array(SPOKES).fill(60);

  constructor(private mixer: Mixer, private bank: Bank, private rng: Rng, private world: World | undefined) {}

  braziers(index: number) { if (!this.lit.includes(index)) this.lit.push(index); }

  /** A bed starts as soon as its sound has been made. */
  private bed(name: string, loop: string, kind: BiquadFilterType, hz: number, q: number): Bed | undefined {
    const have = this.beds.get(name);
    if (have) return have;
    const buffer = this.bank.get(loop)?.[0];
    if (!buffer) return undefined;
    const { ac } = this.mixer;
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const colour = ac.createBiquadFilter();
    colour.type = kind; colour.frequency.value = hz; colour.Q.value = q;
    const level = ac.createGain();
    level.gain.value = 0;
    const pan = ac.createStereoPanner();
    source.connect(colour).connect(level).connect(pan).connect(this.mixer.weather);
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

  /** Feel outward for water, one spoke at a time. */
  private feel(x: number, z: number, tide: number) {
    const { world } = this;
    if (!world) return;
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
  update(state: GameState, hush: number) {
    const { mixer, rng } = this;
    const t = mixer.ac.currentTime;
    const { player, storm, gust, shelter } = state;
    const p = player.position;
    this.feel(p.x, p.z, state.tide);
    const height = Math.max(0, p.y);
    const quiet = 1 - 0.88 * hush;
    const pan = mixer.side(this.seaX, this.seaZ);
    const high = 1 / (1 + height / 70);

    // Sea. High up it becomes one long breath.
    // Drawn right back, it is a rumour at the edge of things.
    const back = p.y < -0.4 && state.tide < -1.5 ? 0.35 : 1;
    const sea = back * (0.15 + 0.32 * this.coast) * (0.78 + 0.42 * storm) * (0.55 + 0.45 * high);
    this.set(this.bed('sea', 'surf', 'lowpass', 900, 0.5), sea * quiet, 380 + 5200 * this.coast * high + 500 * storm, pan * 0.4, t, 0.5);

    // Wind. Three voices: the body of it, the hiss in the grass, and the note it finds on an edge.
    const blow = clamp01(Math.hypot(state.wind.x, state.wind.z) / 1.4);
    const open = 1 - 0.72 * shelter;
    const force = clamp01(0.17 + 0.48 * storm + 0.25 * blow + 0.0022 * height + 0.4 * gust * (0.4 + 0.6 * storm)) * open;
    const wide = mixer.side(state.wind.x, state.wind.z) * -0.35;
    this.set(this.bed('wind', 'noise', 'bandpass', 300, 0.55), 0.6 * force ** 1.5 * quiet, 190 + 460 * force + 160 * gust, wide, t, 0.3);
    this.set(this.bed('hiss', 'noise', 'highpass', 2600, 0.4), 0.055 * force * quiet, 2100 + 1800 * (1 - gust), -wide, t, 0.3);
    // Tuned to the music: D when it is only blowing, A when it means it.
    const song = clamp01(storm * 1.1 - 0.15 + 0.5 * gust) * open;
    this.set(this.bed('keen', 'noise', 'bandpass', 293.7, 34), 0.75 * song * song * quiet, 293.7 * (1 + 0.012 * Math.sin(t * 0.7)), 0.35, t, 0.7);
    this.set(this.bed('keen2', 'noise', 'bandpass', 440, 42), 0.6 * clamp01(gust * 1.2 - 0.2) * song * quiet, 440 * (1 + 0.02 * Math.sin(t * 0.9 + 1)), -0.4, t, 0.5);

    // A shower with the sun still out is lighter than a storm, and brings no wind of its own.
    const shower = (this.world?.object?.userData.moods as { shower?: number } | undefined)?.shower ?? 0;
    const rain = Math.max(clamp01((storm - 0.3) / 0.6), 0.85 * clamp01(shower));
    this.set(this.bed('rain', 'rain', 'lowpass', 5200, 0.4), 0.17 * rain ** 1.3 * (0.75 + 0.35 * gust) * (1 - 0.3 * shelter) * quiet, 2600 + 5200 * rain, 0, t, 0.6);

    // Air past the ears, running or flying.
    const speed = player.velocity.length();
    const air = player.mode === 'glide' ? clamp01(speed / 16) : clamp01((speed - 4) / 14) * (player.riding ? 0.75 : 0.4);
    this.set(this.bed('air', 'noise', 'bandpass', 500, 0.7), 0.42 * air * air, 340 + 62 * speed, player.roll * 0.7, t, 0.18);

    // The lantern, close to your chest, and the nearest fire.
    const flutter = player.flame * (0.035 + 0.09 * gust * (1 - 0.7 * Math.max(player.shield, shelter)));
    this.set(this.bed('lantern', 'fire', 'lowpass', 1800, 0.5), flutter * quiet, 1500 + 2500 * gust, 0.12, t, 0.12);
    const bowls = this.world?.sites.braziers;
    let best = 1e9, at = -1;
    if (bowls) for (const i of this.lit) { const b = bowls[i]; if (!b) continue; const d = mixer.distance(b.bowl); if (d < best) { best = d; at = i; } }
    if (at >= 0) {
      const b = bowls![at]!.bowl;
      this.set(this.bed('fire', 'fire', 'lowpass', 5000, 0.5), 0.5 / (1 + (best / 4.5) ** 1.7), 700 + 7000 * Math.exp(-best / 14), mixer.side(b.x - p.x, b.z - p.z) * 0.7, t, 0.3);
    }

    // Waves you can count.
    if (t > this.nextWave) {
      this.nextWave = t + (3.2 + 4.5 * rng()) * (1.15 - 0.35 * storm);
      if (this.coast > 0.12 && hush < 0.5) {
        const near = this.coast * high;
        mixer.play('wave', 0.52 * back * near ** 1.2 * (0.55 + 0.6 * storm), { rate: (0.82 + 0.3 * rng()) * (1.06 - 0.16 * storm), pan: pan * 0.55 + 0.5 * (rng() - 0.5), lowpass: 900 + 9000 * near, room: 0.12, to: mixer.weather });
      }
    }
    if (t > this.nextWild) { this.nextWild = t + 5 + 9 * rng(); if (hush < 0.5 && !state.inside) this.distant(state); }
  }

  /** Life far off, beyond anything that is drawn. It comes back light by light. */
  private distant(state: GameState) {
    const { mixer, rng } = this;
    const { x, y, z } = state.player.position;
    const a = rng() * Math.PI * 2, d = 45 + 70 * rng();
    const at = { x: x + Math.sin(a) * d, y: y + 12 * rng(), z: z + Math.cos(a) * d };
    const hour = ((state.dayTime % 1) + 1) % 1;
    const night = hour < 0.2 || hour > 0.78;
    const calm = 1 - state.storm;
    const roll = rng();
    if (night) {
      if (state.lit >= 3 && roll < 0.35 * calm) mixer.place('curlew', at, { gain: 0.5, reach: 26, room: 0.9 });
      else if (state.lit >= 3 && roll < 0.6 * calm) mixer.place('corncrake', at, { gain: 0.22, reach: 22, room: 0.3 });
      return;
    }
    if (roll < 0.4) mixer.place('gullfar', at, { gain: 0.3 + 0.12 * calm, reach: 30, room: 0.7, rate: 0.92 + 0.16 * rng() });
    else if (state.lit >= 2 && roll < 0.4 + 0.42 * calm) mixer.place('lark', { x: at.x, y: y + 45, z: at.z }, { gain: 0.2, reach: 34, room: 0.35, rate: 0.95 + 0.1 * rng() });
    else if (state.lit >= 1 && this.coast > 0.3 && roll > 0.88) mixer.place('wader', at, { gain: 0.35, reach: 26, room: 0.5 });
  }

  stop() { for (const b of this.beds.values()) { b.source.stop(); b.pan.disconnect(); } this.beds.clear(); }
}
