/* Decides what is played and when, and plays it. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import { LIGHT_IDS, type GameState, type Sites } from '../core/types';
import type { Bank } from './bank';
import { WHISTLE_LAST } from './dsp';
import type { Mixer } from './mixer';
import { PARTS, comingHome, crossing, drift, lastRound, remembering, round, type Instrument, type Note, type Part, type Piece } from './score';

/** How each player sits in the mix. `tail` is how long the sound takes to leave when the note stops. */
const SEATS: Record<'piano' | 'drum' | Part, { gain: number; pan: number; room: number; tail: number; held: boolean }> = {
  piano: { gain: 0.5, pan: 0, room: 0.42, tail: 0.3, held: false },
  concertina: { gain: 0.24, pan: -0.32, room: 0.4, tail: 0.07, held: true },
  harp: { gain: 0.35, pan: 0.36, room: 0.45, tail: 0.5, held: false },
  cello: { gain: 0.18, pan: -0.14, room: 0.5, tail: 0.13, held: true },
  glass: { gain: 0.32, pan: 0.5, room: 0.8, tail: 0.6, held: false },
  voice: { gain: 0.26, pan: 0.1, room: 0.85, tail: 0.2, held: true },
  drum: { gain: 0.55, pan: 0, room: 0.4, tail: 0.3, held: false },
};
type Seat = keyof typeof SEATS;

interface Take {
  piece: Piece;
  start: number;
  /** Seconds per beat. */
  beat: number;
  next: number;
  ending?: 'last' | 'home';
}

const LOOKAHEAD = 0.4;

export class Music {
  private seats = new Map<Seat, { bus: GainNode; send: GainNode }>();
  private take: Take | undefined;
  /** The outermost gain of each note still ringing, so whatever has already started can be faded. */
  private sounding = new Set<GainNode>();
  private rest = 0;
  private turn = 0;
  private lit = 0;
  private storm = 1;
  private holding = false;
  private phase: 'play' | 'last' | 'waiting' | 'answered' | 'home' | 'after' = 'play';
  private resolveAt = 0;
  private nudgeAt = 0;
  private quiet = false;
  private only: string | undefined;

  constructor(private mixer: Mixer, private bank: Bank, private rng: Rng, private events: EventBus, private tune: readonly number[], private sites: Sites | undefined) {
    const { ac } = mixer;
    for (const [name, s] of Object.entries(SEATS) as [Seat, (typeof SEATS)[Seat]][]) {
      const bus = ac.createGain();
      const pan = ac.createStereoPanner();
      const send = ac.createGain();
      pan.pan.value = s.pan;
      bus.gain.value = s.gain;
      send.gain.value = s.room;
      bus.connect(pan).connect(mixer.music);
      pan.connect(send).connect(mixer.room);
      this.seats.set(name, { bus, send });
    }
    this.rest = ac.currentTime + 7;
  }

  /** True while the finale is waiting for the player. */
  get waiting() { return this.phase === 'waiting'; }
  get busy() { return this.phase !== 'play' && this.phase !== 'after'; }

  private begin(piece: Piece, start: number, ending?: Take['ending']) {
    piece.notes.sort((a, b) => a.at - b.at);
    this.take = { piece, start, beat: 60 / piece.bpm, next: 0, ending };
  }

  private fade(seconds: number) {
    const now = this.mixer.ac.currentTime;
    for (const v of this.sounding) { v.gain.cancelScheduledValues(now); v.gain.setTargetAtTime(0, now, seconds / 4); }
    this.sounding.clear();
    this.take = undefined;
  }

  private strike(n: Note, at: number, beat: number) {
    if (n.part === 'far-whistle' || n.part === 'whistle') {
      this.mixer.play('far-whistle', 0.05 * n.force, { delay: at - this.mixer.ac.currentTime, pan: 0.35, room: 0.55, lowpass: 3200 });
      return;
    }
    const seat = this.seats.get(n.part)!;
    const shape = SEATS[n.part];
    const { ac } = this.mixer;
    let buffer: AudioBuffer | undefined, rate = 1;
    if (n.part === 'drum') { buffer = this.mixer.pick('drum'); rate = 0.96 + 0.08 * this.rng(); }
    else {
      const s = this.bank.note(n.part, n.midi);
      if (s) { buffer = s.buffer; rate = 2 ** ((n.midi - s.root + (this.rng() - 0.5) * 0.04) / 12); }
    }
    if (!buffer) return;
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const tone = ac.createBiquadFilter();
    tone.type = 'lowpass'; tone.Q.value = 0.4;
    tone.frequency.value = 700 + 9500 * n.force ** 1.6;
    const g = ac.createGain();
    const fade = ac.createGain();
    const v = n.force ** 1.35;
    const len = Math.min(n.length * beat, buffer.duration / rate - 0.05);
    const end = at + len;
    if (shape.held && len > 1) {
      g.gain.setValueAtTime(v * 0.78, at);
      g.gain.linearRampToValueAtTime(v, at + len * 0.45);
      g.gain.linearRampToValueAtTime(v * 0.8, end);
    } else g.gain.setValueAtTime(v, at);
    g.gain.setTargetAtTime(0, end, shape.tail);
    src.connect(tone).connect(g).connect(fade).connect(seat.bus);
    this.sounding.add(fade);
    src.onended = () => { fade.disconnect(); this.sounding.delete(fade); };
    src.start(at);
    src.stop(end + shape.tail * 7);
  }

  solo(part?: string) { this.only = part; }

  private parts(): Part[] { return PARTS.slice(0, this.lit) as Part[]; }

  /** What comes next when nobody has asked for anything. */
  private choose(): Piece {
    const { rng } = this;
    const n = this.turn++;
    if (this.lit === 0) return remembering(rng, n);
    const parts = this.parts();
    // The newest arrival leads first, then they take turns, and now and then the piano has it to itself.
    const order: Instrument[] = [...parts].reverse();
    order.push('piano');
    const lead = order[Math.floor(n / 2) % order.length]!;
    const fullness = Math.min(1, 0.25 + this.lit * 0.15) * (1 - 0.45 * this.storm) * (0.75 + 0.35 * rng());
    const plan = { parts: this.some(parts, lead, fullness), lead, fullness, bpm: 66 + 4 * rng(), home: this.phase === 'after' };
    if (n % 2 === 1) return drift({ ...plan, bpm: 58 }, rng);
    if (this.lit >= 2 && n % 4 === 2) return crossing({ ...plan, bpm: 63 }, rng);
    const piece = round(plan, rng);
    if (this.phase === 'after') piece.notes.push({ at: piece.gap! + 0.3, part: 'far-whistle', midi: 1, length: 3, force: 0.7 });
    return piece;
  }

  /** Not everybody plays every time; that is what keeps half an hour of it fresh. */
  private some(parts: Part[], lead: Instrument, fullness: number) {
    return parts.filter((p) => p === lead || this.rng() < 0.35 + 0.65 * fullness);
  }

  onLit(index: number) {
    this.lit = Math.max(this.lit, index + 1);
    if (this.busy) return;
    this.fade(2);
    this.turn = 0;
    const now = this.mixer.ac.currentTime;
    if (index >= PARTS.length - 1) {
      // The last keeper hums the first line by herself. The rest is being saved.
      const alone = round({ parts: ['voice'], lead: 'voice', fullness: 0, bpm: 60 }, this.rng);
      alone.notes = alone.notes.filter((n) => n.at < 12);
      alone.length = 16; alone.gap = undefined;
      this.begin(alone, now + 4.5);
      this.quiet = true;
      return;
    }
    this.begin(round({ parts: this.parts(), lead: PARTS[index]!, fullness: 0.3 + 0.17 * index, bpm: 68 }, this.rng), now + 3.2);
  }

  onLastRound() {
    this.lit = PARTS.length;
    this.fade(2.5);
    this.phase = 'last';
    this.begin(lastRound(this.rng), this.mixer.ac.currentTime + 2.2, 'last');
  }

  /** Called when the player whistles, with the moment the first note sounds. */
  onWhistle(at: number) {
    const t = this.take;
    const landing = at + WHISTLE_LAST;
    if (this.phase === 'waiting' || (this.phase === 'last' && t && at > t.start + t.piece.gap! * t.beat - 0.6)) {
      if (this.phase === 'last') this.events.emit('ending:gap', {});
      this.phase = 'answered';
      this.resolveAt = landing;
      this.begin(comingHome(this.tune, this.rng), landing, 'home');
      return;
    }
    if (!t || t.piece.gap === undefined || t.ending) return;
    const gap = t.start + t.piece.gap * t.beat;
    if (at < gap - 0.6 || landing > gap + 5.5 * t.beat) return;
    // Someone has come in. The tune goes home, just this once.
    const answer = round({ parts: this.parts(), lead: 'piano', fullness: 1, bpm: t.piece.bpm, home: true }, this.rng);
    const from = answer.gap! + 4;
    answer.notes = answer.notes.filter((n) => n.at >= from).map((n) => ({ ...n, at: n.at - from }));
    answer.length = 8; answer.gap = undefined;
    this.begin(answer, landing);
    this.events.emit('whistle:answered', {});
  }

  /** Every frame. */
  update(state: GameState) {
    const now = this.mixer.ac.currentTime;
    this.storm = state.storm;
    if (this.phase === 'play' || this.phase === 'after') this.lit = Math.max(this.lit, Math.min(PARTS.length, state.lit));

    if (this.phase === 'answered' && now >= this.resolveAt) { this.phase = 'home'; this.events.emit('ending:resolved', {}); }
    const t = this.take;
    if (t) {
      const { notes } = t.piece;
      while (t.next < notes.length) {
        const n = notes[t.next]!;
        const at = t.start + n.at * t.beat;
        if (at > now + LOOKAHEAD) break;
        t.next++;
        if (at < now - 0.2) continue;
        this.strike(n, Math.max(now + 0.005, at + (n.at === 0 ? 0 : (this.rng() - 0.4) * 0.018)), t.beat);
      }
      if (now > t.start + t.piece.length * t.beat) {
        this.take = undefined;
        if (t.ending === 'last') { this.phase = 'waiting'; this.nudgeAt = now + 11; this.events.emit('ending:gap', {}); }
        else if (t.ending === 'home') { this.phase = 'after'; this.quiet = false; this.turn = 1; this.rest = now + 6; }
        else this.rest = now + (this.lit === 0 ? 9 + 8 * this.rng() : 7 + 11 * this.rng() + 6 * state.storm);
      }
    } else if (this.phase === 'waiting') {
      // One glass, very quietly, on the note the tune stopped on.
      if (now > this.nudgeAt) { this.nudgeAt = now + 9; this.strike({ at: 0, part: 'glass', midi: 88, length: 3, force: 0.32 }, now + 0.02, 1); }
    } else if (now > this.rest && !this.quiet && !this.holding && this.phase !== 'answered') this.begin(this.choose(), now + 0.1);
  }

  /** Ten times a second: lean toward the lighthouse you are standing at, and make room for the stones. */
  balance(state: GameState, time: number) {
    const { sites } = this;
    let level = 1 - 0.22 * state.storm;
    this.holding = false;
    if (this.busy) level = 1;
    else if (sites) {
      if (state.lit === 3 && state.tide > -1 && sites.chimes[0]) {
        const near = Math.max(0, 1 - this.mixer.distance(sites.chimes[0].position) / 60);
        level *= 1 - 0.85 * Math.min(1, near * 2.2);
        this.holding = near > 0.25;
      }
    }
    for (const [name, seat] of this.seats) {
      const i = PARTS.indexOf(name as Part);
      const site = i < 0 ? undefined : sites?.lighthouses[i];
      const near = site && !this.busy ? Math.max(0, 1 - this.mixer.distance(site.lamp) / 130) * state.lights[LIGHT_IDS[i]!].lit : 0;
      const heard = !this.only || this.only === name ? 1 : 0;
      seat.bus.gain.setTargetAtTime(SEATS[name].gain * level * (1 + 0.4 * near) * heard, time, 0.5);
    }
  }
}
