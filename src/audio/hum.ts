/* She has had their tune in her ears all the way up the hill, and when they stop she goes on with it, under her breath, as you would. */
import type { Rng } from '../core/rng';
import type { GameState } from '../core/types';
import type { Render } from './dsp';
import type { Mixer } from './mixer';
import { INTAKE, sing, type Syllable, type Throat } from './throat';
import { TIME, TUNES, lilt, read } from './trad';

const RATE = 16000;
const WORK = 1.5;
/** Hers, with her mouth mostly shut. */
const HER: Throat = { size: 1.15, soft: 0.7, breath: 0.5, wander: 12, gravel: 0.05, vibrato: 7 };
/** The longest she goes on for, in seconds, before something else takes her eye. */
const LONGEST = 5;

export class Hum {
  private render: Render | undefined;
  private ready: AudioBuffer | undefined;
  private startAt = 0;
  private now: { src: AudioBufferSourceNode; level: GainNode } | undefined;
  private last = '';

  constructor(private mixer: Mixer, private rng: Rng) {}

  /** The band has stopped. Returns how long she wants, or 0 if she does not feel like it. */
  offer(name: string): number {
    const tune = TUNES.find((t) => t.name === name);
    // Not twice running, and not most of the time.
    if (!tune || this.last === name || this.rng() > 0.4) return 0;
    this.last = name;
    const { bar, pace } = TIME[tune.kind], unit = 60 / (pace * (tune.kind === 'air' ? 0.92 : 0.72));
    const line: Syllable[] = [];
    let at = 0;
    for (const text of tune.parts[0]!.bars.split('|')) {
      const steps = read(text, tune.sharps), end = steps[steps.length - 1]!, width = Math.max(bar, end.at + end.length);
      if ((at + width) * unit > LONGEST) break;
      for (const s of steps) {
        const from = (at + lilt(tune.kind, s.at)) * unit, to = (at + lilt(tune.kind, s.at + s.length)) * unit;
        const down = s.at % TIME[tune.kind].beat === 0;
        line.push({ at: from, length: to - from, midi: s.midi - 12, force: (down ? 0.62 : 0.5) * (0.92 + 0.16 * this.rng()), on: down ? 'm' : '', vowel: 'u' });
      }
      at += width;
    }
    if (line.length < 6) return 0;
    // And then she forgets that she was doing it.
    const keep = line.slice(0, line.length - Math.floor(3 * this.rng()));
    keep.slice(-4).forEach((s, i) => { s.force *= 0.86 - 0.16 * i; });
    keep[keep.length - 1]!.end = 'm';
    this.render = sing(HER, keep, RATE, this.rng);
    this.startAt = this.mixer.ac.currentTime + 0.8 + 0.6 * this.rng();
    const over = keep[keep.length - 1]!;
    return this.startAt - this.mixer.ac.currentTime + over.at + over.length + 1;
  }

  /** Every frame. `free` is false while anything else has her attention. */
  update(state: GameState, free: boolean) {
    const { ac } = this.mixer, t = ac.currentTime, { player } = state;
    const able = free && player.mode === 'walk' && !player.riding && !player.boat && !state.cinematic && !state.inside && !state.title && state.storm < 0.5;
    if (!able) {
      this.render = this.ready = undefined;
      if (this.now) { this.now.level.gain.setTargetAtTime(0, t, 0.09); this.now.src.stop(t + 0.5); this.now = undefined; }
      return;
    }
    if (this.render) {
      const stop = ac instanceof OfflineAudioContext ? Infinity : performance.now() + WORK;
      do {
        const r = this.render.next();
        if (!r.done) continue;
        const x = r.value[0]!;
        let sum = 0;
        for (const v of x) sum += v * v;
        const even = 0.12 / Math.sqrt(sum / x.length || 1);
        for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * even);
        this.ready = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: RATE });
        this.ready.copyToChannel(x as Float32Array<ArrayBuffer>, 0);
        this.render = undefined;
        break;
      } while (performance.now() < stop);
    }
    if (!this.ready || t < this.startAt - INTAKE) return;
    const src = ac.createBufferSource(), level = ac.createGain(), tone = ac.createBiquadFilter(), send = ac.createGain();
    src.buffer = this.ready;
    tone.type = 'lowpass'; tone.frequency.value = 2600; tone.Q.value = 0.4;
    level.gain.value = 0.3; send.gain.value = 0.14;
    src.connect(tone).connect(level).connect(this.mixer.open);
    level.connect(send).connect(this.mixer.room);
    const now = this.now = { src, level };
    src.onended = () => { level.disconnect(); if (this.now === now) this.now = undefined; };
    src.start();
    this.ready = undefined;
  }
}
