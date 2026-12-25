/*
 * Four swans on the mountain lough, who were children once and were let keep their voices. One of them begins, the way a
 * caoineadh does, high and coming down; the others come in under her; and at the turn they hold one chord, with its sad note
 * leaning up until it is not sad any more. Ours, and made here. Nothing is made until she is near enough to need it.
 */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import type { GameEvents, GameState, World } from '../core/types';
import { midiToHz, type Render } from './dsp';
import type { Mixer } from './mixer';
import type { Music } from './music';
import { sing, type Onset, type Syllable, type Throat, type Vowel } from './throat';

/** Children have nothing to say above here, and it is two thirds of the memory. */
const RATE = 16000;
const WORK = 2.5;
/** Metres from the lough at which their song is got ready, and at which it is forgotten again. */
const READY = 230, GONE = 420;
/** Metres past the shore that a whistle carries to them. */
const CALLING = 45;

type Spot = { x: number; y: number; z: number };
type Stage = GameEvents['lir:song']['stage'];

/** Eldest to youngest. The twins are nearly the same. */
const FOUR: readonly Throat[] = [
  { size: 1.24, soft: 0.45, breath: 0.6, wander: 9, gravel: 0.02, vibrato: 20 },
  { size: 1.3, soft: 0.5, breath: 0.65, wander: 11, gravel: 0.02, vibrato: 12 },
  { size: 1.38, soft: 0.55, breath: 0.75, wander: 13, gravel: 0.02, vibrato: 8 },
  { size: 1.4, soft: 0.55, breath: 0.75, wander: 13, gravel: 0.02, vibrato: 8 },
];
const PANS = [-0.18, 0.22, -0.5, 0.52];

type Sung = readonly [midi: number, length: number, force: number, on?: Onset, vowel?: Vowel, to?: Vowel, bend?: number];
/** Notes one after another; a rest is a midi of 0. */
function line(notes: readonly Sung[], from = 0): Syllable[] {
  const out: Syllable[] = [];
  let at = from;
  let vowel: Vowel = 'o';
  for (const [midi, length, force, on = '', v, to, bend] of notes) {
    if (v) vowel = v;
    if (midi) out.push({ at, length, midi, force, on, vowel, to, bend });
    at += length;
  }
  return out;
}

/** D, with the third and the seventh low: as old as they could be made to sound. */
const CALL = line([
  [69, 1.9, 0.72, 'h', 'o'], [72, 0.45, 0.7], [74, 2.3, 0.85, '', 'a'], [76, 0.34, 0.75], [74, 0.34, 0.74], [72, 0.9, 0.72, '', 'o'], [69, 2.5, 0.68, '', 'o', 'u'], [0, 0.7, 0],
  [67, 0.8, 0.66, 'n', 'o'], [69, 0.4, 0.66], [72, 0.5, 0.7, '', 'a'], [69, 1, 0.66], [67, 0.45, 0.6, '', 'o'], [65, 0.7, 0.58], [62, 3.2, 0.56, 'l', 'o', 'u'],
]);

/** Each of the four, for the gathering of them: about twelve seconds, and another of them every few. */
const GATHER: readonly (readonly Syllable[])[] = [
  line([[69, 0.9, 0.7, 'h', 'o'], [72, 0.4, 0.7], [74, 1.5, 0.84, '', 'a'], [76, 0.4, 0.8], [77, 1.6, 0.9], [79, 0.4, 0.84], [77, 0.4, 0.8], [76, 0.6, 0.8], [74, 0.7, 0.78, '', 'o'], [72, 0.7, 0.74], [74, 5, 0.8, 'l', 'o']]),
  line([[65, 1.6, 0.6, 'n', 'a'], [67, 0.4, 0.64], [69, 1.8, 0.7], [67, 0.9, 0.66], [65, 0.6, 0.64, '', 'o'], [64, 0.8, 0.62], [69, 4.9, 0.7, 'l', 'o']], 1.5),
  line([[72, 1.2, 0.62, 'n', 'a'], [74, 1.1, 0.68], [72, 0.7, 0.64], [69, 0.6, 0.62, '', 'o'], [67, 0.5, 0.6], [65, 4.9, 0.62, 'l', 'o']], 3.6),
  line([[62, 1.1, 0.58, 'n', 'o'], [60, 1.1, 0.6], [62, 4.7, 0.64, 'l', 'o']], 5.7),
];
/** Under their breath, for as long as it takes. */
const HUM: readonly (readonly Syllable[])[] = [[74, 0], [69, 0.4], [65, 0.9], [62, 0.2]].map(([midi, at]) => [{ at: at!, length: 7.2 - at!, midi: midi!, force: 0.42, on: 'm', vowel: 'u', end: 'm' }]);
/** The F leans up into F sharp, and stays there. They breathe one at a time, so that nobody hears them do it. */
const TURN: readonly (readonly Syllable[])[] = [
  line([[74, 2.4, 0.74, 'h', 'o'], [74, 8.2, 0.92, '', 'a'], [0, 0.4, 0], [74, 5.6, 0.72, 'h', 'o']]),
  line([[69, 2.4, 0.66, 'h', 'o'], [69, 6.4, 0.82, '', 'a'], [0, 0.4, 0], [69, 7.2, 0.68, 'h', 'o']], 0.05),
  line([[77, 2.4, 0.58, 'h', 'o'], [78, 9.2, 0.74, '', 'a'], [0, 0.4, 0], [78, 4.4, 0.56, 'h', 'o']], 0.12),
  line([[62, 2.4, 0.66, 'h', 'o'], [62, 5, 0.8, '', 'a'], [0, 0.4, 0], [62, 8.6, 0.68, 'h', 'o']], 0.02),
];
/** The eldest, on her own again. */
const AFTER = line([[74, 1.4, 0.56, 'n', 'o'], [72, 0.5, 0.54], [69, 1.8, 0.54], [67, 0.6, 0.5], [62, 3.6, 0.5, 'l', 'o', 'u']]);

/** A small bronze bell in somebody's hand, on another island. */
function bell(): Float32Array {
  const x = new Float32Array(RATE * 4);
  for (const [ratio, loud, lasts] of [[1, 1, 1.5], [1.006, 0.5, 1.3], [2.02, 0.55, 0.9], [2.74, 0.5, 0.6], [4.1, 0.25, 0.3], [5.37, 0.16, 0.18]] as const) {
    const w = (2 * Math.PI * midiToHz(86) * ratio) / RATE;
    if (w > 2.7) continue;
    for (let i = 0; i < x.length; i++) x[i]! += 0.22 * loud * Math.sin(w * i) * Math.exp(-i / RATE / lasts) * Math.min(1, i / 24);
  }
  return x;
}

type Name = `call0` | `gather${number}` | `hum${number}` | `turn${number}` | `after0` | `answer${number}`;
interface Voice { src: AudioBufferSourceNode; fade: GainNode }

export class Swans {
  readonly off: (() => void)[];
  private made = new Map<Name, AudioBuffer>();
  private wanted: { name: Name; render: () => Render }[] = [];
  private job: { name: Name; render: Render } | undefined;
  private voices = new Set<Voice>();
  private stage: Stage | undefined;
  /** The stage that has been asked for and has not been made yet. */
  private due: { stage: Stage; at: Spot; since: number } | undefined;
  private at: Spot = { x: 0, y: 0, z: 0 };
  private until = 0;
  private hums = 0;
  private nextFar = 0;
  private heard = 0;
  private answerAt = 0;
  private toll: AudioBuffer | undefined;

  constructor(events: EventBus, private desk: () => { mixer: Mixer; music: Music } | undefined, private rng: Rng, private world: World | undefined, private notes: readonly number[]) {
    this.off = [
      events.on('lir:song', ({ stage, position }) => {
        const mixer = this.desk()?.mixer;
        if (!mixer) return;
        this.prepare();
        this.due = { stage, at: position, since: mixer.ac.currentTime };
      }),
      events.on('nollaig:bell', ({ position }) => {
        const mixer = this.desk()?.mixer;
        if (!mixer) return;
        this.at = position;
        [0.2, 3.1, 6].forEach((t) => this.sound(mixer, this.bell(), 0.26, t, 160, 1.4, 2600, 0.6));
      }),
      events.on('player:whistle', () => {
        const { lough } = this.world?.sites ?? {}, now = this.desk();
        if (!lough || !now || now.music.busy || this.stage === 'gather' || this.stage === 'turn' || now.mixer.distance(lough.centre) > lough.radius + CALLING) return;
        this.prepare();
        this.at = lough.centre;
        this.answerAt = now.mixer.ac.currentTime + 2.35;
      }),
    ];
  }

  private bell(): AudioBuffer {
    if (!this.toll) { const x = bell(); this.toll = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: RATE }); this.toll.copyToChannel(x as Float32Array<ArrayBuffer>, 0); }
    return this.toll;
  }

  private prepare() {
    if (this.made.size || this.wanted.length || this.job) return;
    const add = (name: string, who: number, part: readonly Syllable[]) => this.wanted.push({ name: name as Name, render: () => sing(FOUR[who]!, part, RATE, this.rng) });
    // The last two notes of her own whistle, and the rest of them agreeing with it.
    const [from, home] = [this.notes[2]!, this.notes[3]!];
    add('answer0', 0, line([[from, 0.5, 0.7, 'h', 'o'], [home, 2.8, 0.76, '', 'o', 'u']]));
    add('answer1', 1, line([[69, 2.3, 0.5, 'n', 'o', 'u']], 0.75));
    add('answer3', 3, line([[62, 2.2, 0.5, 'n', 'o', 'u']], 0.9));
    add('call0', 0, CALL);
    GATHER.forEach((p, i) => add(`gather${i}`, i, p));
    TURN.forEach((p, i) => add(`turn${i}`, i, p));
    HUM.forEach((p, i) => add(`hum${i}`, i, p));
    add('after0', 0, AFTER);
  }

  private work(ac: BaseAudioContext) {
    const stop = ac instanceof OfflineAudioContext ? Infinity : performance.now() + WORK;
    while (performance.now() < stop) {
      if (!this.job) {
        // Whatever she is waiting for comes first.
        const urgent = this.due ? this.wanted.findIndex((w) => w.name.startsWith(this.due!.stage)) : -1;
        const [next] = this.wanted.splice(Math.max(0, urgent), 1);
        if (!next) return;
        this.job = { name: next.name, render: next.render() };
      }
      const r = this.job.render.next();
      if (!r.done) continue;
      const x = r.value[0]!;
      // As loud as each other, whatever size they are, and nobody over the top.
      let sum = 0, peak = 0;
      for (const v of x) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
      const even = Math.min(0.5 / (peak || 1), 0.15 / Math.sqrt(sum / x.length || 1));
      for (let i = 0; i < x.length; i++) x[i]! *= even;
      const buffer = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: RATE });
      buffer.copyToChannel(x as Float32Array<ArrayBuffer>, 0);
      this.made.set(this.job.name, buffer);
      this.job = undefined;
    }
  }

  private ready(stage: string, count: number) {
    for (let i = 0; i < count; i++) if (!this.made.has(`${stage}${i}` as Name)) return false;
    return true;
  }

  /** `reach` is how far off it is still half as loud. */
  private voice(name: Name, gain: number, { delay = 0, reach = 45, room = 0.75, dull = 7000, pan = 0 } = {}) {
    const buffer = this.made.get(name), mixer = this.desk()?.mixer;
    if (!buffer || !mixer) return 0;
    this.sound(mixer, buffer, gain, delay, reach, room, dull, pan);
    return buffer.duration;
  }

  private sound(mixer: Mixer, buffer: AudioBuffer, gain: number, delay: number, reach: number, room: number, dull: number, pan: number) {
    const { ac } = mixer, { at } = this, d = mixer.distance(at);
    const src = ac.createBufferSource(), tone = ac.createBiquadFilter(), fade = ac.createGain(), side = ac.createStereoPanner(), send = ac.createGain();
    src.buffer = buffer;
    tone.type = 'lowpass'; tone.Q.value = 0.4; tone.frequency.value = dull;
    fade.gain.value = gain / (1 + (d / reach) ** 1.4);
    side.pan.value = Math.max(-1, Math.min(1, mixer.side(at.x - mixer.at.x, at.z - mixer.at.z) * 0.6 + pan * 0.7));
    send.gain.value = room;
    src.connect(tone).connect(fade).connect(side).connect(mixer.open);
    side.connect(send).connect(mixer.room);
    const v: Voice = { src, fade };
    this.voices.add(v);
    src.onended = () => { side.disconnect(); this.voices.delete(v); };
    src.start(ac.currentTime + 0.01 + delay);
  }

  private quieten(seconds: number) {
    const ac = this.desk()?.mixer.ac;
    if (!ac) return;
    for (const { src, fade } of this.voices) { fade.gain.cancelScheduledValues(ac.currentTime); fade.gain.setTargetAtTime(0, ac.currentTime, seconds / 4); src.stop(ac.currentTime + seconds * 1.6); }
    this.voices.clear();
  }

  private begin(stage: Stage, at: Spot, now: number, music: Music) {
    this.stage = stage;
    this.at = at;
    this.hums = 0;
    this.answerAt = 0;
    const rest = (seconds: number) => music.makeWay(seconds, true);
    if (stage === 'call') { this.quieten(0.8); this.until = now + this.voice('call0', 0.62); rest(24); }
    else if (stage === 'gather') {
      this.quieten(1.2);
      // First they give her back the end of her own whistle, as soon as she has finished it.
      for (const i of [0, 1, 3]) this.voice(`answer${i}`, i ? 0.4 : 0.54, { delay: 2, pan: PANS[i], room: 0.95 });
      for (let i = 0; i < 4; i++) this.until = Math.max(this.until, now + 4.9 + this.voice(`gather${i}`, 0.38, { delay: 4.9, pan: PANS[i] }));
      rest(30);
    } else if (stage === 'turn') { this.quieten(1.4); for (let i = 0; i < 4; i++) this.until = now + this.voice(`turn${i}`, 0.35, { delay: 0.25, room: 1, pan: PANS[i] }); rest(30); }
    else {
      this.quieten(3.5);
      const mixer = this.desk()!.mixer, toll = this.bell();
      // Three, each a little further away than the last, as if whoever has it were walking. Then the eldest, on her own.
      [0.3, 3, 5.9].forEach((t, i) => this.sound(mixer, toll, 0.24 - 0.05 * i, t, 60, 1.4, 2800 - 500 * i, 0.6));
      this.until = now + 4.4 + this.voice('after0', 0.46, { delay: 4.4, room: 0.95 });
      rest(22);
    }
  }

  /** Every frame. */
  update(state: GameState) {
    const now = this.desk(), { lough } = this.world?.sites ?? {};
    if (!now) return;
    const { mixer, music } = now, t = mixer.ac.currentTime;
    if (lough) {
      const d = mixer.distance(lough.centre);
      if (d < READY && !state.title) this.prepare();
      else if (d > GONE && !this.voices.size && !this.due) { this.wanted = []; this.job = undefined; this.made.clear(); }
    }
    if (this.wanted.length || this.job) this.work(mixer.ac);
    if (this.due) {
      const { stage, at, since } = this.due;
      if (this.ready(stage, stage === 'gather' || stage === 'turn' ? 4 : 1)) { this.due = undefined; this.begin(stage, at, t, music); }
      else if (t - since > 6) this.due = undefined;
    }
    // Still waiting for the light: they keep it going between them.
    if (this.stage === 'gather' && !this.due && t > this.until - 1.6 && this.hums < 8 && this.ready('hum', 4)) {
      this.hums++;
      for (let i = 0; i < 4; i++) this.until = t + this.voice(`hum${i}`, 0.4, { pan: PANS[i] });
      music.makeWay(12);
    }
    // Nobody has answered her yet, so she asks again.
    if (this.stage === 'call' && !this.due && t > this.until + 1.5 && this.hums < 2) { this.hums++; this.until = t + this.voice('call0', 0.5); music.makeWay(24, true); }
    if (this.stage && t > this.until + 3 && this.stage !== 'gather') this.stage = undefined;
    if (this.answerAt && t >= this.answerAt && this.ready('answer', 1)) {
      this.answerAt = 0;
      music.makeWay(8);
      for (const [i, delay] of [[0, 0], [1, 0], [3, 0]] as const) this.voice(`answer${i}`, i ? 0.36 : 0.5, { delay, pan: PANS[i], room: 0.95 });
    } else if (this.answerAt && t > this.answerAt + 4) this.answerAt = 0;
    if (lough) this.far(state, lough, t, music, mixer);
  }

  /** At dusk, over the hill, a piece of it. She has to go up to hear the rest. */
  private far(state: GameState, lough: { centre: Spot; radius: number }, t: number, music: Music, mixer: Mixer) {
    const hour = ((state.dayTime % 1) + 1) % 1, d = mixer.distance(lough.centre);
    if (hour < 0.7 || hour > 0.82 || (state.lit === 0 && state.weekDay === undefined) || state.storm > 0.5 || state.title || state.inside || state.cinematic || state.player.riding || this.stage || d < lough.radius + 30 || d > 380) { if (this.nextFar < t + 3) this.nextFar = t + 3; return; }
    if (t < this.nextFar) return;
    // They wait for a gap in whatever else is being played.
    if (!music.resting) { this.nextFar = t + 1; return; }
    this.prepare();
    if (!this.ready('call', 1)) { this.nextFar = t + 0.5; return; }
    this.at = lough.centre;
    const near = 1 - d / 460;
    this.voice('call0', 0.34, { reach: 210, room: 1.5, dull: 900 + 1500 * near });
    music.makeWay(17);
    this.nextFar = t + 55 + 25 * this.heard++ + 20 * this.rng();
  }
}
