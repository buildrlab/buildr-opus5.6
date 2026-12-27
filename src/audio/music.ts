/* Decides what is played and when, and plays it. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import { LIGHT_IDS, type GameEvents, type GameState, type Sites, type Tale, type World } from '../core/types';
import type { Bank } from './bank';
import { LAMP_CATCHES, WHISTLE_LAST } from './dsp';
import type { Mixer } from './mixer';
import {
  PARTS, ROUND_CHORDS, arrival, bigRound, comingHome, crossing, gathering, landing, lastRound, listening, recognised, remembering, round, soar, whistleNotes,
  type Instrument, type Note, type Part, type Piece, type Player,
} from './score';
import { Maker, phrases, type Phrase } from './lines';
import type { Singer } from './throat';
import type { GuestKind, Sitting } from './guest';
import { Company, type Hush } from './company';
import { allIn, carol } from './song';
import { TIME, TUNES, lilt, playSet, type Band, type Kind } from './trad';
import { Hum } from './hum';
import { arrival as firstSight, dawn, type Arrival, type Dawn } from './scenes';
import { chase, through } from './chase';
import { LIFTED, ashore, gale, lift } from './gale';

/** How each player sits in the mix. `tail` is how long the sound takes to leave when the note
 * stops; `early` makes up for how slowly bows and voices begin. */
const SEATS: Record<'piano' | 'drum' | Part | Player | Singer, { gain: number; pan: number; room: number; tail: number; held: boolean; early: number; /** Speaks at once, so it can be played fast. */ snap?: boolean }> = {
  piano: { gain: 0.5, pan: 0, room: 0.42, tail: 0.3, held: false, early: 0 },
  concertina: { gain: 0.24, pan: -0.32, room: 0.4, tail: 0.07, held: true, early: 0.03 },
  harp: { gain: 0.35, pan: 0.36, room: 0.45, tail: 0.5, held: false, early: 0 },
  cello: { gain: 0.18, pan: -0.14, room: 0.5, tail: 0.13, held: true, early: 0.06 },
  glass: { gain: 0.32, pan: 0.5, room: 0.8, tail: 0.6, held: false, early: 0 },
  voice: { gain: 0.26, pan: 0.1, room: 0.85, tail: 0.2, held: true, early: 0.1 },
  drum: { gain: 0.55, pan: 0, room: 0.4, tail: 0.3, held: false, early: 0 },
  // The session sits closer together than the keepers do: a corner of a kitchen, not five towers.
  tin: { gain: 0.15, pan: 0.16, room: 0.5, tail: 0.022, held: true, early: 0.008, snap: true },
  fiddle: { gain: 0.2, pan: -0.24, room: 0.42, tail: 0.03, held: true, early: 0.015, snap: true },
  flute: { gain: 0.19, pan: -0.08, room: 0.42, tail: 0.028, held: true, early: 0.012, snap: true },
  pipes: { gain: 0.15, pan: 0.3, room: 0.42, tail: 0.016, held: true, early: 0.004, snap: true },
  drones: { gain: 0.1, pan: 0.22, room: 0.4, tail: 0.25, held: true, early: 0.1 },
  bouzouki: { gain: 0.2, pan: -0.36, room: 0.34, tail: 0.12, held: false, early: 0 },
  lead: { gain: 0.2, pan: -0.06, room: 0.36, tail: 0.05, held: true, early: 0 },
  bass: { gain: 0.15, pan: 0.32, room: 0.4, tail: 0.05, held: true, early: 0 },
  alto: { gain: 0.11, pan: -0.42, room: 0.45, tail: 0.05, held: true, early: 0 },
  high: { gain: 0.09, pan: 0.46, room: 0.5, tail: 0.05, held: true, early: 0 },
  bodhran: { gain: 0.36, pan: 0.06, room: 0.24, tail: 0.1, held: false, early: 0 },
};
type Seat = keyof typeof SEATS;

/** What is under each picture of the old story: [note, second, how long or how hard]. */
const TALE: Record<Tale, { low: readonly (readonly [midi: number, at: number, length: number, force?: number])[]; harp: readonly (readonly [midi: number, at: number, force?: number])[] }> = {
  tory: { low: [[38, 0.4, 6]], harp: [[50, 0.8], [57, 1.7], [62, 2.6], [65, 3.5], [64, 4.4]] },
  // The one note, and the note beside it, once the lid is up.
  eye: { low: [[38, 2.2, 5, 0.46], [39, 2.6, 4, 0.3]], harp: [[62, 0.5, 0.3], [63, 3.2], [62, 4.1], [57, 5]] },
  foretold: { low: [[38, 0.1, 2.2, 0.3], [41, 2.1, 2, 0.4], [43, 4, 3, 0.52]], harp: [[57, 0.6, 0.34], [62, 1.7, 0.38], [65, 2.8, 0.42], [67, 3.9, 0.46]] },
  // Round and round, and nobody to hear it.
  tower: { low: [[45, 0.3, 6, 0.26]], harp: [[74, 0.7, 0.36], [72, 1.5, 0.34], [69, 2.3, 0.34], [67, 3.1, 0.32], [69, 3.9, 0.32], [74, 5, 0.34]] },
  robbed: { low: [[38, 0.2, 3], [43, 3.2, 3]], harp: [[62, 0.5], [64, 0.9, 0.34], [65, 1.3], [67, 2.1], [69, 2.9], [67, 3.7, 0.36], [65, 4.1, 0.34], [62, 4.5]] },
  over: { low: [[43, 0.2, 3.4], [48, 3.4, 3.2]], harp: [[69, 0.6], [72, 1.5], [74, 2.4, 0.44], [76, 3.5, 0.44], [74, 4.6]] },
  // On the hammer, and between it.
  forge: { low: [[38, 0.6, 5.5]], harp: [[50, 0.6, 0.44], [57, 1.35], [62, 2.1, 0.44], [65, 2.85], [62, 3.6, 0.44], [57, 4.35]] },
  stranger: { low: [[45, 0.3, 6.4, 0.4]], harp: [[62, 1, 0.4], [60, 2.5, 0.4], [57, 4, 0.42]] },
  iron: { low: [[38, 1.25, 5.5, 0.5], [45, 1.25, 5.5, 0.3]], harp: [[57, 0.2, 0.36], [62, 3.4, 0.36], [50, 4.6, 0.36]] },
  afraid: { low: [[33, 0.3, 6.4, 0.5], [45, 0.5, 6, 0.24]], harp: [[65, 2, 0.32], [64, 3.2, 0.32], [62, 4.6, 0.3]] },
  home: { low: [[38, 0.2, 6]], harp: [[74, 0.6], [71, 1.5, 0.36], [69, 2.4], [66, 3.3], [62, 4.2, 0.42], [50, 4.25, 0.36]] },
  dan: { low: [[45, 0.2, 3, 0.4], [46, 2.6, 3.6, 0.42]], harp: [[57, 1], [62, 2], [65, 3, 0.44], [70, 4, 0.46]] },
  boards: { low: [[38, 0.4, 6, 0.26]], harp: [[69, 0.9, 0.34], [65, 2.3, 0.34], [62, 3.8, 0.32], [57, 5.4, 0.3]] },
  turned: { low: [[38, 0.3, 6.4]], harp: [[62, 0.7, 0.36], [57, 1.5, 0.32]] },
};
/** Thursday, when Manus Friel is found. */
const MOURNING = 4;

interface Take {
  piece: Piece;
  start: number;
  /** Seconds per beat. */
  beat: number;
  next: number;
  /** How many of its tunes have been announced. */
  named: number;
  /** How many of its beats have gone out. */
  pulse: number;
  /** The next beat that could carry a low note under it. */
  under: number;
  /** What the melody players play, a phrase at a time, and the next one due. */
  phrases: Phrase[];
  due: number;
  /** Notes of phrases that were not ready, which are struck one by one like anything else. */
  loose: Set<Note>;
  ending?: 'last' | 'home';
}

const LOOKAHEAD = 0.4;
/** Seconds of tune kept ready. In the boat the pace is hers, so no more than the next pull. */
const AHEAD = 9, AHEAD_ROWING = 2.4;

/** The thatched pub on the path to the moor. */
interface Spot { x: number; y: number; z: number }

/** The five outside it at the end, left to right. */
/** Seconds from the slip to the first note of the air: as long as it takes Nóra to count to three and go home. */
const ASHORE = 17;
const FIVE = ['fiddle', 'flute', 'concertina', 'bodhran', 'pipes'] as const;
export type Players = Partial<Record<(typeof FIVE)[number], { x: number; z: number }>>;
/** What the title plays, in turn: old ones that people know. */
const TITLE_SETS = [['The Kesh', 'The Swallowtail'], ['Drowsy Maggie', 'The Wind that Shakes the Barley'], ['The Breeches Full of Stitches'], ['The Harvest Home']] as const;
const YARD_SETS: readonly Kind[] = ['jig', 'reel', 'highland', 'air', 'barndance', 'reel', 'jig', 'highland', 'polka'];

/** Seconds from the first flare going up to the first pull. */
const CLIMBED = 2.7;

/** Slower than they'd go by themselves. They are being kind. */
const GUEST_PACE: Record<GuestKind, number> = { jig: 0.82, reel: 0.8, polka: 0.86, hornpipe: 0.88 };

/** The shape of the tune as whoever leads it plays it: a point to a beat, with the corners taken off. */
function contour(piece: Piece, beat: number, from: number): { unit: number; high: number }[] {
  const lead = piece.melody?.[0], notes = piece.notes.filter((n) => n.part === lead && n.line);
  const at: number[] = [], pitch: number[] = [];
  for (let u = from; u < piece.length; u += beat) {
    let sum = 0, long = 0;
    for (const n of notes) { const over = Math.min(u + beat, n.at + n.length) - Math.max(u, n.at); if (over > 0) { sum += n.midi * over; long += over; } }
    if (!long && !pitch.length) continue;
    at.push(u + beat / 2); pitch.push(long ? sum / long : pitch[pitch.length - 1]!);
  }
  const soft = pitch.map((p, i) => ((pitch[i - 1] ?? p) + 2 * p + (pitch[i + 1] ?? p)) / 4);
  const low = Math.min(...soft), span = Math.max(1, Math.max(...soft) - low);
  return at.map((unit, i) => ({ unit, high: (soft[i]! - low) / span }));
}

export class Music {
  private hum: Hum;
  private seats = new Map<Seat, { bus: GainNode; send: GainNode; pan: StereoPannerNode }>();
  private take: Take | undefined;
  /** The outermost gain of each note still ringing, so whatever has already started can be faded. */
  private sounding = new Set<GainNode>();
  private maker: Maker;
  /** Phrases in the air, so they can be taken up again after a pause. */
  private airing = new Set<{ phrase: Phrase; at: number; src: AudioBufferSourceNode; fade: GainNode }>();
  /** Everybody has their head down until then. */
  private hushed = 0;
  private rest = 0;
  private turn = 0;
  private lit = 0;
  private storm = 1;
  private holding = false;
  private phase: 'play' | 'last' | 'waiting' | 'answered' | 'home' | 'after' = 'play';
  private resolveAt = 0;
  private nudgeAt = 0;
  private before = 0;
  private quiet = false;
  /** Beams caught by the great lens so far. */
  private gathered = 0;
  /** A lamp has just been lit, so the music may stand in front instead of behind. */
  private ceremony = false;
  private only: string | undefined;

  constructor(private mixer: Mixer, private bank: Bank, private rng: Rng, private events: EventBus, private tune: readonly number[], private sites: Sites | undefined, private world?: World) {
    const { ac } = mixer;
    for (const [name, s] of Object.entries(SEATS) as [Seat, (typeof SEATS)[Seat]][]) {
      const bus = ac.createGain();
      const pan = ac.createStereoPanner();
      const send = ac.createGain();
      pan.pan.value = s.pan;
      bus.gain.value = s.gain;
      send.gain.value = s.room;
      bus.connect(pan).connect(mixer.music);
      pan.connect(send).connect(mixer.musicRoom);
      this.seats.set(name, { bus, send, pan });
    }
    this.hum = new Hum(mixer, rng);
    this.maker = new Maker(bank.rate, () => rng());
    this.rest = ac.currentTime + 0.7;
  }

  /** True while the finale is waiting for the player. */
  get waiting() { return this.phase === 'waiting'; }
  get busy() { return this.phase !== 'play' && this.phase !== 'after'; }

  private begin(piece: Piece, start: number, ending?: Take['ending']) {
    piece.notes.sort((a, b) => a.at - b.at);
    const beat = 60 / piece.bpm;
    // With somebody new on the drum, players come and go between lines.
    const fold = this.guest && piece.session ? TIME[piece.session].bar * 2 : undefined;
    this.take = { piece, start, beat, next: 0, named: 0, pulse: 0, under: 0, phrases: phrases(piece, beat, fold), due: 0, loose: new Set(), ending };
    if (this.mood === 'pub' && piece.session && !this.galloping && !this.ceremony) this.indoors = this.take;
    if (this.mood === 'yard' && piece.pulses && !ending && !this.galloping) this.yardTake = this.take;
  }

  /** Take a piece up again at a beat in the middle of it. */
  private resume(piece: Piece, at: number, start: number) {
    this.begin(piece, start);
    const t = this.take!;
    t.start -= at * t.beat;
    t.next = Math.max(0, piece.notes.findIndex((n) => n.at >= at));
    // Half a phrase is no phrase.
    for (; t.phrases[t.due] && t.phrases[t.due]!.at < at - 0.1; t.due++) for (const n of t.phrases[t.due]!.notes) t.loose.add(n);
    t.under = Math.max(0, (piece.pulses ?? []).findIndex((p) => p.at >= at));
    t.named = (piece.titles ?? []).filter((title) => title.at < at).length;
  }

  private fade(seconds: number) {
    const now = this.mixer.ac.currentTime;
    this.held = undefined;
    for (const v of this.sounding) { v.gain.cancelScheduledValues(now); v.gain.setTargetAtTime(0, now, seconds / 4); }
    this.sounding.clear();
    this.take = undefined;
  }

  /** Where each part last was, so bows and voices can slide from note to note. */
  private from = new Map<Instrument, { midi: number; end: number }>();

  /** Public so the trailer can be scored note by note. */
  /** Notes that are not part of any tune: a flourish, a gate, a goal. The company may be down to one whistle, and these are still heard. */
  ring(n: Note, at: number) { this.strike(n, at, 1, this.apart(n.part as Seat)); }

  private solos = new Map<Seat, GainNode>();
  private apart(name: Seat): GainNode {
    let bus = this.solos.get(name);
    if (!bus) {
      const { ac } = this.mixer, s = SEATS[name], pan = ac.createStereoPanner(), send = ac.createGain();
      bus = ac.createGain();
      bus.gain.value = s.gain; pan.pan.value = s.pan; send.gain.value = s.room;
      bus.connect(pan).connect(this.mixer.music);
      pan.connect(send).connect(this.mixer.musicRoom);
      this.solos.set(name, bus);
    }
    return bus;
  }

  strike(n: Note, at: number, beat: number, to?: AudioNode) {
    if (n.part === 'far-whistle' || n.part === 'whistle') {
      if (this.phase === 'home') this.events.emit('whistle:answered', {});
      this.mixer.play('far-whistle', 0.075 * n.force, { delay: at - this.mixer.ac.currentTime, pan: 0.35, room: 0.55, lowpass: 3200 });
      return;
    }
    const seat = this.seats.get(n.part)!;
    const shape = SEATS[n.part];
    const { ac } = this.mixer;
    let buffer: AudioBuffer | undefined, rate = 1;
    if (n.part === 'bodhran') { buffer = this.mixer.pick(`bodhran${n.midi}`); rate = (0.97 + 0.06 * this.rng()) * 2 ** ((n.slide ?? 0) / 12); }
    else if (n.part === 'drum') { buffer = this.mixer.pick('drum'); rate = 0.96 + 0.08 * this.rng(); }
    else {
      const s = this.bank.note(n.part, n.midi);
      if (s) { buffer = s.buffer; rate = 2 ** ((n.midi - s.root + (this.rng() - 0.5) * 0.04) / 12); }
    }
    if (!buffer) return;
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const quick = shape.held && !shape.snap && n.length * beat < 0.8;
    if (n.slide && n.part !== 'bodhran') {
      src.playbackRate.setValueAtTime(rate * 2 ** (n.slide / 12), at);
      src.playbackRate.exponentialRampToValueAtTime(rate, at + 0.085);
    }
    if (n.part === 'cello' || n.part === 'voice') {
      const last = this.from.get(n.part);
      const leap = last ? n.midi - last.midi : 0;
      if (last && leap && Math.abs(leap) <= 5 && Math.abs(at - last.end) < 0.15) {
        src.playbackRate.setValueAtTime(rate * 2 ** ((-leap * 0.4) / 12), at);
        src.playbackRate.exponentialRampToValueAtTime(rate, at + 0.075);
      }
      this.from.set(n.part, { midi: n.midi, end: at + n.length * beat });
    }
    const tone = ac.createBiquadFilter();
    tone.type = 'lowpass'; tone.Q.value = 0.4;
    tone.frequency.value = 700 + 9500 * n.force ** 1.6;
    const g = ac.createGain();
    const fade = ac.createGain();
    const v = n.force ** 1.35;
    const len = Math.min(n.length * beat, buffer.duration / rate - 0.05);
    const end = at + len;
    // A quick note starts part-way into its own beginning, or it would be over before it spoke.
    if (shape.snap) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.007); if (len > 0.9) g.gain.linearRampToValueAtTime(v * 0.82, end); }
    else if (quick) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.05); }
    else if (shape.held && len > 1) {
      g.gain.setValueAtTime(v * 0.78, at);
      g.gain.linearRampToValueAtTime(v, at + len * 0.45);
      g.gain.linearRampToValueAtTime(v * 0.8, end);
    } else g.gain.setValueAtTime(v, at);
    g.gain.setTargetAtTime(0, end, shape.tail);
    src.connect(tone).connect(g).connect(fade).connect(to ?? seat.bus);
    this.sounding.add(fade);
    src.onended = () => { fade.disconnect(); this.sounding.delete(fade); };
    src.start(at, quick ? 0.11 : shape.snap ? 0.018 : 0);
    src.stop(end + shape.tail * 7);
  }

  /** Put a finished phrase in the air, `from` seconds into it. */
  private air(phrase: Phrase, at: number, from = 0) {
    const { ac } = this.mixer;
    const src = ac.createBufferSource();
    src.buffer = phrase.buffer!;
    const fade = ac.createGain();
    if (at < this.hushed) { fade.gain.setValueAtTime(0.25, at); fade.gain.setTargetAtTime(1, this.hushed, 0.25); }
    src.connect(fade).connect(this.seats.get(phrase.part)!.bus);
    const now = ac.currentTime + 0.003, begin = at - phrase.before;
    const late = Math.max(0, now - begin);
    // Taken up in the middle of a note, it must not begin with a click.
    if (from > 0 && at >= this.hushed) { fade.gain.setValueAtTime(0, Math.max(now, begin)); fade.gain.linearRampToValueAtTime(1, Math.max(now, begin) + 0.012); }
    src.start(Math.max(now, begin), from + late);
    this.sounding.add(fade);
    const entry = { phrase, at: at - from, src, fade };
    this.airing.add(entry);
    src.onended = () => { fade.disconnect(); this.sounding.delete(fade); this.airing.delete(entry); };
  }

  /** The clock went on while the game stood still: whatever was in the air is taken up where it broke off. */
  private pickUp(before: number, missed: number) {
    for (const a of [...this.airing]) {
      a.src.onended = null;
      a.src.stop();
      a.fade.disconnect();
      this.sounding.delete(a.fade); this.airing.delete(a);
      const from = Math.max(0, before - a.at);
      if (this.take && this.take.phrases.includes(a.phrase) && from < a.phrase.buffer!.duration - 0.1) this.air(a.phrase, a.at + missed + from, from);
    }
  }

  /** Everybody has stopped dead, at this moment, with these phrases half played. */
  private held: { at: number; phrases: { phrase: Phrase; at: number }[] } | undefined;

  /** Stop in the middle of a note, and then go on from the middle of it. The clock stands still in between. */
  hold(on: boolean) {
    const { take: t, held } = this;
    const now = this.mixer.ac.currentTime;
    if (!t || on === !!held) return;
    if (on) {
      this.held = { at: now, phrases: [...this.airing].filter((a) => t.phrases.includes(a.phrase)).map(({ phrase, at }) => ({ phrase, at })) };
      for (const g of this.sounding) { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, 0.009); }
      this.sounding.clear();
      for (const a of this.airing) a.src.stop(now + 0.08);
      this.airing.clear();
      // Whatever had been handed out and not yet heard is handed out again.
      while (t.next > 0 && t.start + t.piece.notes[t.next - 1]!.at * t.beat > now) t.next--;
      return;
    }
    this.held = undefined;
    const gone = now - held!.at;
    t.start += gone;
    for (const { phrase, at } of held!.phrases) {
      const from = Math.max(0, held!.at - at + phrase.before);
      if (from < phrase.buffer!.duration - 0.05) this.air(phrase, at + gone + from, from);
    }
  }

  /** Phrases that are due, and the making of the ones to come. */
  private lines(t: Take, now: number) {
    const { ac } = this.mixer;
    const at = (now - t.start) / t.beat;
    const ahead = (t.piece.session === 'row' ? AHEAD_ROWING : AHEAD) / t.beat;
    const soon = t.phrases[t.due];
    if (soon) this.maker.work(t.phrases, t.due, at + ahead, t.beat, ac instanceof OfflineAudioContext ? Infinity : (soon.at - at) * t.beat < 1.5 ? 5 : 1.6);
    for (let p = t.phrases[t.due]; p; p = t.phrases[++t.due]) {
      const when = t.start + p.at * t.beat;
      if (when > now + LOOKAHEAD) break;
      p.heard ??= t !== this.guest?.take || this.guestHears(p.notes[0]!);
      if (!p.heard) continue;
      if (p.buffer) { this.air(p, when); continue; }
      // There is still a moment.
      if (when > now + 0.07) break;
      for (const n of p.notes) {
        t.loose.add(n);
        const then = t.start + n.at * t.beat; if (then < now + LOOKAHEAD && then > now - 0.05) this.strike(n, Math.max(now + 0.005, then), t.beat);
      }
    }
    for (let i = Math.max(0, t.due - 12); i < t.due - 8; i++) t.phrases[i]!.buffer = undefined;
  }

  /** Play a whole piece into a recording, for the trailer and for checks. Everything is made before anything sounds. */
  perform(ac: OfflineAudioContext, piece: Piece, start: number, beat = 60 / piece.bpm) {
    piece.notes.sort((a, b) => a.at - b.at);
    const list = phrases(piece, beat);
    this.maker.work(list, 0, Infinity, beat, Infinity);
    // A second at a time, as thousands of waiting notes slow the recording to a crawl.
    const between = (from: number, to: number) => {
      const due = (at: number) => { const t = start + at * beat; return t >= from + 0.1 && t < to + 0.1; };
      for (const p of list) if (due(p.at)) this.air(p, start + p.at * beat);
      for (const n of piece.notes) if (!n.line && due(n.at)) this.strike(n, start + n.at * beat, beat);
    };
    between(-Infinity, 1.05);
    for (let t = 1.05; t < ac.length / ac.sampleRate; t++) void ac.suspend(t).then(() => { between(t, t + 1); void ac.resume(); });
  }

  solo(part?: string) { this.only = part; }

  private parts(): Part[] { return PARTS.slice(0, this.lit) as Part[]; }

  /** What the island feels like just now, as a musician would put it. */
  private mood: 'still' | 'shore' | 'open' | 'match' | 'pub' | 'yard' | 'sea' | 'title' | 'room' = 'still';
  private pubAt = Infinity;
  /** The set being played in the pub, which stays there when the player walks on. */
  private indoors: Take | undefined;

  /** The five keepers outside the pub, and where each of them is sitting. */
  private yard: { x: number; z: number; seats: Partial<Record<Seat, { x: number; z: number }>> } | undefined;
  private yardAt = Infinity;
  private yardTake: Take | undefined;
  private yardSets = 0;

  onSession(at: { x: number; z: number }, players?: Players) {
    const seats: Partial<Record<Seat, { x: number; z: number }>> = {};
    FIVE.forEach((part, i) => {
      const a = (i / (FIVE.length - 1)) * Math.PI;
      seats[part] = players?.[part] ?? { x: at.x + Math.cos(a) * 2.2, z: at.z + Math.sin(a) * 2.2 };
    });
    seats.drones = seats.pipes;
    // Nobody puts down an instrument to sing. They only open their mouths.
    seats.lead = seats.concertina; seats.bass = seats.bodhran; seats.alto = seats.fiddle; seats.high = seats.flute;
    this.leaving = 0;
    this.yard = { x: at.x, z: at.z, seats };
  }

  private carrying = false;
  /** On the big night they play all evening, and are heard from one end of the island to the other. */
  carry(on: boolean) {
    if (this.carrying && !on) this.mixer.afar(0);
    this.carrying = on;
  }
  /** What is left of them out where she is: more of it when the wind is that way. */
  private thread(time: number) { return 0.2 + 0.07 * Math.sin(time * 0.41) + 0.05 * Math.sin(time * 0.97 + 1); }

  /** When the five of them got up, or 0. They may only be moving indoors, so nobody stops playing yet. */
  private leaving = 0;
  offSession() { if (this.yard) this.leaving = this.mixer.ac.currentTime; }

  private stopSession() {
    this.leaving = 0;
    if (this.yardTake && this.take === this.yardTake) { this.fade(3); this.rest = this.mixer.ac.currentTime + 5; }
    this.yard = undefined;
  }

  /** Only what the five of them have in their hands. The first set is always the same one: theirs. */
  private yardSet(): Piece {
    const n = this.yardSets++;
    if (n % 4 === 1) return allIn(FIVE, this.rng);
    if (n % 8 === 2 && this.season !== 'none') return carol(FIVE, this.rng);
    const kind = YARD_SETS[n % YARD_SETS.length]!;
    const tunes = n === 0 ? ['The Lamp on the Strand', 'The Kesh'].map((name) => TUNES.find((t) => t.name === name)!) : this.tunes(kind, kind === 'jig' || kind === 'reel' ? 2 : 1);
    const all: Instrument[] = ['concertina', 'fiddle', 'flute', 'pipes'];
    // The fiddle's own tunes are started by the fiddle, and its lament is left to it.
    const own = tunes[0]!.fiddle;
    const melody = own ? kind === 'air' ? (['fiddle'] as Instrument[]) : (['fiddle', 'flute', 'concertina', 'pipes'] as Instrument[]) : all.map((_, i) => all[(i + n) % all.length]!);
    return playSet(tunes, { band: { melody, drum: true, strings: false, harp: false, drones: !(own && kind === 'air'), reeds: false }, times: kind === 'air' ? 1 : kind === 'polka' || kind === 'highland' || kind === 'barndance' ? 3 : 2 }, this.rng);
  }

  private titled = false;
  private titleSets = 0;
  /** The title: the five of them on a fine evening. Then the story begins, in the dark, with one whistle. */
  private onTitle(on: boolean, now: number) {
    if (on !== this.titled) {
      this.titled = on;
      if (on && this.dawning) { this.fade(1); this.dawned(); }
      if (!on) { this.fade(2.4); this.mood = 'still'; this.rest = now + 1.6; return; }
      this.rest = now;
    }
    if (!on || this.take || now < this.rest) return;
    const names = this.season !== 'none' && this.titleSets % TITLE_SETS.length === 0 ? [this.season === 'wren' ? 'Hunt the Wren' : 'Apples in Winter', 'The Kesh'] : TITLE_SETS[this.titleSets % TITLE_SETS.length]!;
    const all: Instrument[] = ['fiddle', 'flute', 'concertina', 'pipes'];
    const melody = all.map((_, i) => all[(i + this.titleSets) % all.length]!);
    // Nobody lifts a bow until there is something to play. The first set needs only the two who start it; the rest are made while they do.
    const first = this.titleSets === 0;
    if (!(first ? melody.slice(0, 1) : melody).every((p) => this.bank.plays(p))) return;
    this.titleSets++;
    this.begin(playSet(names.map((name) => TUNES.find((t) => t.name === name)!), { band: { melody, drum: true, strings: false, harp: false, drones: true, reeds: false }, times: 2, quick: first }, this.rng), now + 0.1);
    this.yardTake = this.take;
  }

  /* ---------- somebody new on the drum ---------- */

  private inside = false;
  /** Through the pub door. Until the ending the music stops when the latch lifts, and takes itself up again when it drops. */
  private onInside(state: GameState, now: number) {
    const on = !!state.inside;
    if (on === this.inside) return;
    this.inside = on;
    this.wasAt = undefined;
    this.matchFor = 0;
    this.feel(state);
    if (this.busy || this.quiet || state.title) return;
    this.galloping = this.flying = this.ceremony = false;
    this.left = undefined;
    // After it, they play on, whichever side of the door she is.
    if (this.take && this.take === this.yardTake && this.mood === 'yard') return;
    this.mixer.behindDoor(this.mood === 'room');
    const caught = this.take && this.take === this.indoors;
    if (this.take) this.fade(on && caught ? 0.16 : 0.7);
    this.rest = now + (this.mood === 'yard' ? 0.9 : 2);
  }

  /** Somebody in the back kitchen, going over an old one to themselves. */
  private alone(): Piece {
    const who = (['concertina', 'fiddle', 'flute'] as const)[this.hummed++ % 3]!;
    // Only the old ones. Una's is not theirs to hum until she is home.
    let tune = this.tunes('air', 1)[0]!;
    if (tune.name === "Una's Boat") tune = this.tunes('air', 1)[0]!;
    return playSet([tune], { band: { melody: [tune.fiddle ? 'fiddle' : who], drum: false, strings: false, harp: false, drones: false, reeds: false }, times: 1, pace: 0.86 }, this.rng);
  }
  private hummed = 0;

  /** She has the drum, or is dancing to them. */
  get seated() { return !!this.guest?.take; }
  private guest: { take?: Take; /** At somebody's door, on Wren Day. */ door?: boolean; drive: number; players: number; decide: number; phrase: number; seat: { x: number; z: number } | null } | undefined;

  /** The pub's own four, and a drum in somebody else's hands. */
  guestSet(kind: GuestKind, door = false): Sitting | null {
    const all: Instrument[] = ['fiddle', 'flute', 'concertina', 'pipes'];
    if (this.busy || !all.every((p) => this.bank.note(p, 74)) || !this.bank.get('bodhran3')) return null;
    this.guest ??= { drive: 0, players: 1, decide: 0, phrase: 0, seat: null };
    const { guest } = this;
    const now = this.mixer.ac.currentTime;
    this.fade(0.8);
    const n = this.guestSets++;
    const melody = door ? (['tin', 'fiddle'] as Instrument[]) : all.map((_, i) => all[(i + n) % all.length]!);
    const tunes = door && kind === 'jig' ? [TUNES.find((t) => t.name === 'Hunt the Wren')!] : this.tunes(kind, !door && (kind === 'jig' || kind === 'reel') ? 2 : 1);
    const piece = playSet(tunes, { band: { melody, drum: door, strings: false, harp: false, drones: true, reeds: false }, times: tunes.length > 1 ? 1 : 2, pace: door ? 0.92 : GUEST_PACE[kind], guest: true }, this.rng);
    this.begin(piece, now + 1.1);
    Object.assign(guest, { take: this.take, door, players: door ? melody.length : 1, decide: 0, phrase: TIME[kind].bar * 4 });
    // Out in the road they have nothing to do with anybody sitting outside the pub.
    this.yardTake = door ? undefined : this.take;
    this.guestOrder = melody;
    const width = TIME[kind].bar, line = contour(piece, TIME[kind].beat, width * 2), downs = piece.pulses!.filter((p) => p.beat === 0);
    return { kind, tunes: tunes.map((t) => t.name), width, second: 60 / piece.bpm, place: (u) => lilt(kind, u), from: width * 2, to: downs[downs.length - 1]!.at, line };
  }
  private guestOrder: Instrument[] = [];
  private guestSets = 0;

  guestStop() {
    if (!this.guest) return;
    if (this.take && this.take === this.guest.take) { this.fade(2.5); this.rest = this.mixer.ac.currentTime + 4; }
    this.guest = undefined;
  }

  set guestSeat(at: { x: number; z: number } | null) { if (at) this.guest ??= { drive: 0, players: 1, decide: 0, phrase: 0, seat: null }; if (this.guest) this.guest.seat = at; }
  get guestPlayers() { return this.guest?.players ?? 0; }
  set guestDrive(v: number) { if (this.guest) this.guest.drive = v; }
  get guestDrive() { return this.guest?.drive ?? 0; }

  /** Beats into her set at this moment on the audio clock, or null. */
  guestBeat(at: number): number | null {
    const t = this.guest?.take;
    if (!t || t !== this.take) return null;
    // Coming back from a pause, the music has not moved yet but the clock has.
    const missed = Math.max(0, this.mixer.ac.currentTime - this.before - 0.3);
    return ((this.held ? Math.min(at, this.held.at) : at - missed) - t.start) / t.beat;
  }

  /** Whether this note is heard: players come in and go out at the end of a line, never in the middle of one. */
  private guestHears(n: Note): boolean {
    const g = this.guest!;
    if (g.door) return true;
    while (n.at >= g.decide - 0.5) {
      if (g.decide > 0) g.players = Math.max(1, Math.min(4, Math.floor(1 + g.drive * 3.6)));
      g.decide = g.decide ? g.decide + g.phrase : g.phrase * 1.5;
    }
    const i = this.guestOrder.indexOf(n.part === 'drones' ? 'pipes' : n.part);
    return i < g.players;
  }

  private company = new Company();
  private leantAt = 0;
  onHush(hush: Hush) { this.company.onHush(hush); }

  /** Is this a set that follows her about, and what sort of place is she in? */
  private get place(): 'out' | 'match' | 'other' {
    const t = this.take;
    if (!t?.piece.session || t === this.indoors || t === this.yardTake || this.galloping || this.taken || this.guest) return 'other';
    return this.mood === 'match' ? 'match' : this.mood === 'open' || this.mood === 'shore' || this.mood === 'still' ? 'out' : 'other';
  }

  /** The top of a climb, with the island laid out below. */
  private onView(now: number) {
    if (this.busy || this.quiet || this.holding || this.guest || this.taken || this.galloping || this.flying || this.ceremony) return;
    const open = this.mood === 'open' || this.mood === 'shore' || this.mood === 'still';
    if (!open || this.take) return;
    this.begin(this.session('air', 1), now + 0.4);
  }

  /** Long low notes under the tune: when the weather closes in, and when the island opens out. */
  private under(t: Take, now: number) {
    const { pulses, titles } = t.piece;
    if (!pulses || !titles) return;
    for (let p = pulses[t.under]; p && t.start + p.at * t.beat < now + LOOKAHEAD; p = pulses[++t.under]) {
      if (p.beat || p.bar % 2 !== 1 || this.place !== 'out') continue;
      const { brooding, swell } = this.company;
      if (brooding < 0.4 && swell < 0.25) continue;
      const at = t.start + p.at * t.beat;
      if (at < now) continue;
      const next = pulses.find((q) => q.bar === p.bar + 2 && !q.beat)?.at ?? t.piece.length;
      const length = (next - p.at) * 1.04;
      const home = titles.filter((title) => title.at <= p.at + 0.01).pop()?.home ?? 38;
      const force = 0.3 + 0.16 * Math.max(brooding * 0.8, swell);
      this.strike({ at: 0, part: 'cello', midi: home, length, force }, at, t.beat);
      if (swell < 0.25) continue;
      this.strike({ at: 0, part: 'cello', midi: home + 7, length, force: force * 0.8 }, at + 0.03, t.beat);
      this.strike({ at: 0, part: 'voice', midi: home + 24 + (home < 45 ? 12 : 0), length, force: 0.26 + 0.14 * swell }, at + 0.06, t.beat);
    }
  }

  private feel(state: GameState) {
    const p = state.player.position;
    const pitch = this.sites?.pitch;
    const hour = ((state.dayTime % 1) + 1) % 1;
    const pub = this.world?.object?.userData.pub as Spot | undefined;
    this.pubAt = pub ? Math.hypot(pub.x - p.x, pub.z - p.z) : Infinity;
    this.yardAt = this.yard ? Math.hypot(this.yard.x - p.x, this.yard.z - p.z) : Infinity;
    if (state.title) this.mood = 'title';
    else if (state.inside) this.mood = this.yard ? 'yard' : 'room';
    else if (this.yardAt < 70 || (this.carrying && this.yard)) this.mood = 'yard';
    else if (state.player.boat) this.mood = 'sea';
    else if (pitch && Math.hypot(p.x - pitch.position.x, p.z - pitch.position.z) < pitch.length * 0.62) this.mood = 'match';
    // Nobody is in there until the first lamp is lit, nor on the Saturday, when three of them are out in the gale.
    else if (this.week === MOURNING) this.mood = 'still';
    else if (this.heads > 0 && this.pubAt < 45 && this.week !== 6) this.mood = 'pub';
    else if (this.heads === 0 || state.storm > 0.55 || hour < 0.22 || hour > 0.78) this.mood = 'still';
    else this.mood = p.y < 5 ? 'shore' : 'open';
  }

  /** How many have come in to play. A lamp brings somebody, and so does a day of the week, which begins with one fiddle. */
  private get heads(): number { return this.week === undefined ? this.lit : [1, 1, 2, 2, 1, 3, 3, 4, 4][this.week] ?? 4; }
  /** Which day of the week it is: see GameState. */
  private week: number | undefined;

  /** Each light, or each day, sends somebody down to the kitchen. */
  private band(kind: Kind, fiddle = false): Band {
    const all = this.everybody(kind, fiddle), melody = all.melody.filter((p) => this.bank.plays(p));
    // In the first minute some of them are still being got ready. Nobody is given a tune who would only sit there with it.
    return melody.length ? { ...all, melody } : { ...all, melody: ['fiddle'] };
  }
  private everybody(kind: Kind, fiddle: boolean): Band {
    if (fiddle || this.week !== undefined) {
      const heads = this.mood === 'pub' ? Math.max(3, this.heads) : this.heads;
      const others: Instrument[] = heads < 2 ? [] : heads < 3 ? ['tin'] : heads < 4 ? ['tin', 'concertina'] : ['tin', 'concertina', 'pipes'];
      // Whoever else is in, the fiddle is in front two times in three.
      const lead = fiddle || !others.length || this.turn % 3 ? 0 : this.rng.int(1, others.length);
      const all: Instrument[] = ['fiddle', ...others];
      const order = [all[lead]!, ...all.filter((_, i) => i !== lead)];
      const air = kind === 'air', alone = heads < 2 || (air && fiddle);
      return { melody: alone ? ['fiddle'] : order.slice(0, air ? 2 : 3), drum: !alone, strings: !alone, harp: heads >= 3 && !alone, drones: heads >= 4 && !alone, reeds: heads >= 3 && !alone && !order.slice(0, air ? 2 : 3).includes('concertina') };
    }
    // Whoever has or has not come home yet, there is always a full table in the pub.
    const lit = this.mood === 'pub' ? Math.max(3, this.lit) : this.lit;
    // Before there is a lamp there is one player out in the rain: a whistle first, and pipes the next time.
    if (lit === 0 && kind === 'air' && this.turn > 1 && this.turn % 4 === 3 && this.bank.note('pipes', 74)) return { melody: ['pipes'], drum: false, strings: false, harp: false, drones: true, reeds: false };
    const melody: Instrument[] = ['tin'];
    if (lit >= 1) melody.push('concertina');
    if (lit >= 2) melody.push('fiddle');
    if (lit >= 4) melody.push('pipes');
    // A different one starts it each time.
    const first = this.rng.int(0, melody.length - 1);
    const order = [melody[first]!, ...melody.filter((_, i) => i !== first)];
    return {
      melody: kind === 'air' ? order.slice(0, 2) : order.slice(0, 3),
      drum: lit >= 1 || kind !== 'air', strings: lit >= 1 || kind !== 'air', harp: lit >= 2, drones: lit >= 4,
      reeds: lit >= 1 && !order.slice(0, kind === 'air' ? 2 : 3).includes('concertina'),
    };
  }

  /** Tunes not yet played, so nothing comes round again until everything has been round. */
  private unplayed = new Map<Kind, (typeof TUNES)[number][]>();
  private latest = new Map<Kind, (typeof TUNES)[number]>();
  private tunes(kind: Kind, count: number) {
    const out: (typeof TUNES)[number][] = [];
    while (out.length < count) {
      let left = this.unplayed.get(kind);
      if (!left?.length) this.unplayed.set(kind, left = TUNES.filter((t) => t.kind === kind && !t.kept));
      // A fresh bag must not open with the tune that emptied the last one.
      const fresh = left.filter((t) => !out.includes(t) && !(left.length > 1 && t === this.latest.get(kind)));
      if (!fresh.length) break;
      // The very first thing anybody hears is an old one.
      const old = this.latest.size ? fresh : fresh.filter((t) => t.name !== "Una's Boat");
      const next = old[this.rng.int(0, old.length - 1)]!;
      left.splice(left.indexOf(next), 1);
      this.latest.set(kind, next);
      out.push(next);
    }
    return out;
  }

  private polka = false;
  private lamented = false;
  /** When they last had the song in the pub. */
  private sang = -9;
  /** After a slow one, a quick one. */
  private slowLast = true;

  private session(kind: Kind, pace = 1, times = 2): Piece {
    this.slowLast = kind === 'air';
    const pair = kind === 'jig' || kind === 'reel';
    const tunes = this.tunes(kind, pair ? 2 : 1);
    return playSet(tunes, { band: this.band(kind, tunes[0]!.fiddle), times: kind === 'air' ? 1 : kind === 'polka' || kind === 'highland' || kind === 'barndance' ? 3 : times, pace }, this.rng);
  }

  /** What comes next when nobody has asked for anything. */
  private choose(): Piece {
    const { rng } = this;
    const n = this.turn++;
    this.ceremony = false;
    if (this.mood === 'yard') return this.yardSet();
    if (this.mood === 'room') return this.alone();
    // Out in the boat: the rowing song, then Una's own air taken at the same pull, turn about.
    if (this.mood === 'sea') {
      const ours = this.rowed++ % 2 ? "Una's Boat" : 'The Five Pots';
      const tune = TUNES.find((t) => t.name === ours)!;
      return playSet([{ ...tune, kind: 'row' }], { band: this.band('row'), times: 2 }, rng);
    }
    // The first sound on the cliffs, and the one at the tomb on Friday night.
    if (this.week === 0 && n < 1 || this.week === 5 && this.mood === 'still' && !this.lamented) { this.lamented = this.week === 5; return this.named("Niel Gow's Lament for the Death of His Second Wife", 1); }
    // And the first with her feet moving: Donegal's own way with a strathspey, on Donegal's own instrument.
    if (this.settingOut) { this.settingOut = false; return this.named('Moneymusk', 3); }
    // Nobody is going to play a jig.
    if (this.week === MOURNING) return this.session('air', 0.9);
    const festive = this.festive();
    if (festive) return festive;
    if (this.mood === 'match' || this.mood === 'pub') {
      // Nobody hears the song until the five of them have somebody to sing it to.
      if (this.mood === 'pub' && this.phase === 'after' && this.sang < n - 3 && rng() < 0.4) { this.sang = n; return allIn(this.band('jig').melody, rng); }
      // Never two polkas running: they are for getting up on the floor.
      this.polka = !this.polka && rng() < 0.4;
      if (this.polka && rng() < 0.6) return this.session(rng() < 0.6 ? 'highland' : 'barndance', 1.04);
      return this.session(this.polka ? 'polka' : rng() < 0.5 ? 'reel' : 'jig', 1.04);
    }
    // Mostly the old tunes. Every third time the keepers' own, so nobody forgets it before the end.
    // In the week it is only half remembered, and nobody hears it to the end until Sunday.
    if (this.week !== undefined && this.lit === 0 ? n % 5 === 3 : n % 3 === (this.lit === 0 ? 1 : 2)) return this.keepers(Math.floor(n / 3));
    if (this.mood === 'still') return this.session('air', 0.96);
    const roll = rng() * (this.slowLast ? 0.8 : 1);
    if (this.mood === 'shore') return this.session(roll < 0.6 ? 'hornpipe' : roll < 0.8 ? 'jig' : 'air');
    if (this.week !== undefined) return this.session(roll < 0.3 ? 'highland' : roll < 0.5 ? 'jig' : roll < 0.64 ? 'reel' : roll < 0.8 ? 'barndance' : 'air');
    return this.session(roll < 0.4 ? 'jig' : roll < 0.54 ? 'polka' : roll < 0.66 ? 'highland' : roll < 0.74 ? 'barndance' : roll < 0.84 ? 'hornpipe' : 'air');
  }

  private season: 'none' | 'christmas' | 'wren' = 'none';
  /** The carol out of doors, the carol in the pub, and what they have had since. */
  private carolled = false;
  private carolledAt = -1e9;
  private sungCarol = false;
  private feasts = 0;
  private feastAt = -9;

  /** What the time of year asks for, if it asks for anything. */
  private festive(): Piece | undefined {
    if (this.season === 'none' || this.mood === 'match') return undefined;
    const { rng, mood } = this;
    if (mood === 'pub') {
      // Not on the heels of the first time she heard it.
      if (!this.sungCarol && this.mixer.ac.currentTime - this.carolledAt > 240) { this.sungCarol = true; this.feastAt = this.turn; return carol(this.band('jig').melody, rng); }
    } else if (!this.carolled) {
      // The first quiet thing she hears.
      this.carolled = true;
      this.carolledAt = this.mixer.ac.currentTime;
      this.feastAt = this.turn;
      this.slowLast = true;
      return this.named('The Wexford Carol', 1);
    }
    // After that, one in every few. On the day of the wren it is mostly the wren.
    const wren = this.season === 'wren';
    if (mood === 'still' || this.turn - this.feastAt < (wren ? (this.feasts ? 3 : 1) : 4)) return undefined;
    this.feastAt = this.turn;
    this.slowLast = false;
    const n = this.feasts++;
    if (wren && n % 3 !== 2) return this.named('Hunt the Wren', 2);
    return n % 2 ? this.named('Apples in Winter', 2) : this.named('Christmas Eve', 2);
  }

  private named(name: string, times: number): Piece {
    const tune = TUNES.find((t) => t.name === name)!;
    const band = this.band(tune.kind, tune.fiddle), bag = this.unplayed.get(tune.kind);
    // It has had its turn, if it is one they play all year.
    if (bag?.includes(tune)) bag.splice(bag.indexOf(tune), 1);
    return playSet([tune], { band: name === 'Hunt the Wren' ? { ...band, drum: true } : band, times, pace: tune.kind === 'air' ? 0.94 : 1 }, this.rng);
  }

  private keepers(n: number): Piece {
    const { rng } = this;
    if (this.lit === 0) return remembering(rng, n);
    const parts = this.parts();
    // The newest arrival leads first, then they take turns, and now and then the piano has it to itself.
    const order: Instrument[] = [...parts].reverse();
    order.push('piano');
    const lead = order[n % order.length]!;
    const fullness = Math.min(1, 0.25 + this.lit * 0.15) * (1 - 0.45 * this.storm) * (0.75 + 0.35 * rng());
    const plan = { parts: this.some(parts, lead, fullness), lead, fullness, dressed: 0.4, bpm: 66 + 4 * rng(), home: this.phase === 'after' };
    if (this.lit >= 2 && n % 2 === 1) return crossing({ ...plan, bpm: 63 }, rng);
    const piece = round(plan, rng);
    if (this.phase === 'after') piece.notes.push({ at: piece.gap! + 0.3, part: 'far-whistle', midi: 1, length: 3, force: 0.7 });
    return piece;
  }

  private matchFor = 0;
  /** Walk onto the pitch and somebody strikes up. */
  private match(dt: number, now: number) {
    // Too far down the road to hear them any more.
    if (!this.inside && !this.guest && (this.indoors && this.indoors === this.take && this.pubAt > 75 || this.yard && this.yardTake && this.yardTake === this.take && this.yardAt > 95 && !this.carrying)) { this.fade(3); this.rest = now + 3; }
    this.matchFor = this.mood === 'match' || this.mood === 'pub' || this.mood === 'yard' || this.mood === 'sea' ? this.matchFor + dt : 0;
    if (this.guest || this.taken || this.perilAt !== undefined || now < this.sceneUntil || now - this.slipAt < ASHORE + 15) return;
    if (this.matchFor < 1.5 || !this.tuned || this.busy || this.quiet || this.galloping || this.flying) return;
    const kind = this.take?.piece.session;
    if (this.mood === 'sea' && this.take ? kind === 'row' : this.mood === 'yard' && this.take ? this.take === this.yardTake : this.mood === 'pub' && this.take ? this.take === this.indoors : this.take ? kind && kind !== 'air' : now < this.rest && this.rest - now < 4) return;
    if (this.ceremony && this.take && now - this.take.start < 14) return;
    this.fade(1.5);
    this.begin(this.choose(), now + 0.6);
  }

  /** A hand drawn across the harp as a place says its name: open fifths, so it sits on whatever else is playing. */
  onPlace() {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime + 0.1;
    [38, 45, 50, 57, 62, 69, 74, 81, 86].forEach((midi, i) => this.ring({ at: 0, part: 'harp', midi, length: 3.4 - i * 0.1, force: 0.5 + 0.035 * i }, now + i * 0.085 + i * i * 0.004));
  }

  /** Something has come up out of the ground: a question, and then the answer to it. */
  onFind() {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime + 0.12;
    ([[69, 0], [74, 0.14], [73, 0.28], [76, 0.62], [81, 0.76]] as const).forEach(([midi, t], i) => this.ring({ at: 0, part: 'harp', midi, length: 2.6, force: 0.5 + 0.05 * i }, now + t));
    this.ring({ at: 0, part: 'glass', midi: 86, length: 2.6, force: 0.42 }, now + 0.92);
  }

  /** The board on Pattern Day: a fiddler calling people in from the fields. It climbs a step for each game done. */
  onBoard(done: number, total: number) {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime + 0.12, unit = 0.115, over = total > 0 && done >= total;
    const run = over ? [62, 66, 69, 74, 78, 76, 74, 78, 81, 86] : done % 2 ? [74, 73, 74, 76, 78] : [69, 71, 73, 74, 81];
    this.hushed = now + run.length * unit + 0.9;
    for (const g of this.sounding) { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0.3, now - 0.05, 0.05); g.gain.setTargetAtTime(1, this.hushed, 0.3); }
    run.forEach((midi, i) => {
      const last = i === run.length - 1;
      for (const part of ['fiddle', 'tin'] as const) this.ring({ at: 0, part, midi: midi + (part === 'tin' && midi < 80 ? 12 : 0), length: last ? 0.9 : unit * 0.96, force: last ? 0.8 : 0.64 }, now + lilt('jig', i) * unit);
    });
    const land = now + lilt('jig', run.length - 1) * unit;
    [38, 57, 62, 66].forEach((midi, i) => this.ring({ at: 0, part: 'bouzouki', midi, length: 1.6, force: 0.55 }, land + i * 0.014));
    for (const [t, stick] of [[0, 2], [3 * unit, 2]] as const) this.ring({ at: 0, part: 'bodhran', midi: stick, length: 1, force: 0.4 }, now + t);
    this.ring({ at: 0, part: 'bodhran', midi: 1, length: 1, force: 0.75 }, land);
  }

  /** The first sight of a place, with music made to the length of it. Whoever is still being got ready in the first minute is played by somebody who is here. */
  private arrive(at: Arrival) {
    const { bank, mixer } = this, now = mixer.ac.currentTime;
    this.fade(0.5);
    this.galloping = this.flying = false;
    this.ceremony = true;
    const piece = firstSight(at);
    const stand: Partial<Record<Instrument, Instrument>> = { voice: 'concertina', harp: 'concertina', bouzouki: 'concertina' };
    piece.notes = piece.notes.flatMap((n) => {
      if (n.line || n.part === 'bodhran' || bank.note(n.part, n.midi)) return [n];
      if (n.part === 'drum') return [{ ...n, part: 'bodhran' as const, midi: 1 }];
      const part = stand[n.part];
      return part && bank.note(part, n.midi) ? [{ ...n, part, force: n.force * 0.6 }] : [];
    });
    this.begin(piece, now + 0.12);
    this.arriving = this.take;
  }
  private arriving: Take | undefined;

  /** The morning after the week, a line of the air to each picture. */
  private dawning: { line: number; of: Dawn; since: number; far: boolean } | undefined;
  private onDawn(name: 'house' | 'chimneys' | 'net' | 'wall' | 'door' | 'away') {
    const now = this.mixer.ac.currentTime, was = this.dawning;
    if (!was) {
      // From the boat, or from her own door.
      this.dawning = { line: 0, of: 'house', since: now, far: name === 'away' };
      this.fade(1.2);
      this.galloping = this.flying = false;
      this.taken = 'dawn';
      this.ceremony = true;
      this.begin(dawn('house', 0, false, false, this.rng), now + 1);
      return;
    }
    if (name === 'away') { this.toward(was.far ? 'wait' : 'home', 0.05, true); return; }
    if (name !== 'door') was.line++;
    this.toward(name, 0.05);
  }

  /** On to the next picture, from the next beat. Whoever is in the middle of a phrase leaves it as somebody else comes in. */
  private toward(of: Dawn, wait: number, short = false) {
    const { dawning, take: t } = this, now = this.mixer.ac.currentTime + wait;
    if (!dawning) return;
    dawning.of = of; dawning.since = now;
    const start = t && now < t.start + t.piece.length * t.beat ? t.start + Math.ceil(Math.max(0, now - t.start) / t.beat) * t.beat : now;
    for (const { fade } of this.airing) { fade.gain.cancelScheduledValues(start); fade.gain.setTargetAtTime(0, start, of === 'door' || of === 'wait' ? 0.5 : 0.22); }
    this.begin(dawn(of, dawning.line, false, short, this.rng), start);
  }

  /** Somebody has whistled back. From the pier it is all of them, and then the tune can go home. */
  onAnswered(all: boolean) { if (all && this.dawning) this.toward('home', 3.6); }

  private dawned() {
    this.dawning = undefined;
    this.taken = undefined;
    this.ceremony = false;
    this.hush(14);
  }

  private arrived: Arrival | undefined;
  /** The first walk of all. */
  private settingOut = false;
  /** When somebody last had something to say to her. */
  private spokeAt = -99;

  /** The gale, seen from far off. The band stops for the sea. Under Nóra, one fiddle plays the old tune as far as it goes, and it stops where it always stops. */
  onShot(of: GameEvents['saga:shot']['of']) {
    const now = this.mixer.ac.currentTime;
    if (this.busy) return;
    if (of === 'slieveleague' || of === 'glengesh' || of === 'maghera') { this.arrived = of; this.arrive(of); return; }
    if (of === 'house' || of === 'chimneys' || of === 'net' || of === 'wall' || of === 'door' || of === 'away') { this.onDawn(of); return; }
    if (of === 'sea') { this.fade(1.4); this.rest = now + 40; return; }
    if (of === 'over') {
      // The last note is left to ring over the first steps, whenever they went on.
      if (this.arriving && this.take === this.arriving) this.fade(3.4);
      this.arriving = undefined;
      this.ceremony = false;
      // The walk up the cliffs is under a minute, and wants a tune from near the start of it.
      this.rest = now + (this.arrived === 'slieveleague' ? 2.5 : 4);
      this.settingOut = this.arrived === 'slieveleague';
      this.arrived = undefined;
      return;
    }
    // Monday's two notes again, from the same fiddle, as she knows whose they were. The third would be the one that answers them, and it does not come.
    if (of === 'knot') { this.sceneUntil = now + 40; this.fade(0.9); this.hush(60); this.cue([['fiddle', 57, 0.9, 0.42, 1.4], ['fiddle', 62, 2.3, 0.44, 3.4]]); return; }
    // Past the gate, and there is no mistaking it. One low note, and then the one beside it.
    if (of === 'him') { this.hush(60); this.cue([['drum', 1, 1.5, 0.42, 3], ['cello', 38, 1.5, 0.5, 8], ['cello', 39, 5.2, 0.3, 4]]); return; }
    // And on her knees beside him, nothing at all. The fiddle comes when there is only her face, and it comes down.
    // Nobody plays while he sits out there in it.
    if (of === 'boat') { this.hush(45); return; }
    if (of === 'hers') { this.wept = now; this.grieve(); return; }
    if (of !== 'nora') return;
    ([[59, 1.4, 1], [62, 2.4, 1], [66, 3.4, 1.05], [64, 4.5, 3.2]] as const).forEach(([midi, at, length], i) => this.ring({ at: 0, part: 'fiddle', midi, length, force: [0.6, 0.56, 0.58, 0.52][i]! }, now + at));
  }

  /**
   * The old story, a phrase to a picture: one harp, low down, with a bow under it. It walks up out of D as the trouble does, and stops off the note at the stranger in the door.
   * What she says to it decides where it comes down. Whoever was playing before stops for it.
   */
  onTale(of: GameEvents['saga:tale']['of']) {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime;
    this.rest = this.stillUntil = now + 30;
    this.sceneUntil = now + 14;
    if (!of) {
      // Somebody has put in a word, or she has been asked something, and it is kept warm. Once it has come down it is left alone.
      const over = this.taleAt === 'iron' || this.taleAt === 'afraid' || this.taleAt === 'home' || this.taleAt === 'turned';
      if (!over) this.cue([['cello', this.taleAt === 'stranger' ? 45 : 38, 0.4, 0.42, 6]], 1);
      return;
    }
    this.fade(1.6);
    this.taleAt = of;
    const { low, harp } = TALE[of];
    this.cue([...low.map(([midi, at, length, force = 0.36]) => ['cello', midi, at, force * 1.6, length] as const), ...harp.map(([midi, at, force = 0.4]) => ['harp', midi, at, force * 1.6, 3.2] as const)], 1);
    // Una's whistle, as far as he got.
    if (of === 'turned') whistleNotes(this.tune).slice(0, 3).forEach((midi, i) => this.ring({ at: 0, part: 'tin', midi, length: i === 2 ? 1.1 : 0.5, force: 0.6 }, now + 2.4 + 0.62 * i));
  }
  private taleAt: Tale | undefined;

  /** The filmed moments that want something under them, or want everybody else to stop. */
  onBeat(of: GameEvents['saga:beat']['of']) {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime;
    // The wind has the pier to itself, but for a box of matches.
    if (of === 'strike' || of === 'lit') this.quieten(1.4, 40);
    // Sunday, from out on the water. The end of what one hand could half remember a week ago, with somebody else playing it now, and Una's four notes over it, very small.
    if (of === 'offshore' && this.week === 7) {
      this.hush(30);
      this.sceneUntil = now + 14;
      this.cue([
        ['cello', 43, 0.2, 0.5, 4.2], ['fiddle', 71, 0.3, 0.44, 1.3], ['fiddle', 74, 1.5, 0.5, 1.4], ['fiddle', 76, 2.8, 0.52, 0.7], ['fiddle', 78, 3.4, 0.56, 1.8],
        ['cello', 45, 4.2, 0.48, 2.6], ['harp', 69, 4.3, 0.42, 3], ['fiddle', 76, 5, 0.48, 0.8], ['fiddle', 73, 5.7, 0.42, 0.9], ['fiddle', 74, 6.6, 0.52, 5.5],
        ['cello', 38, 6.6, 0.6, 7], ['harp', 62, 6.7, 0.5, 4], ['harp', 66, 6.95, 0.44, 4], ['harp', 69, 7.2, 0.42, 4], ['piano', 50, 6.6, 0.5, 6], ['glass', 86, 8.6, 0.36, 4],
      ]);
      whistleNotes(this.tune).forEach((midi, i) => this.ring({ at: 0, part: 'tin', midi, length: i === 3 ? 2.2 : 0.55, force: 0.42 }, now + 8 + 0.6 * i));
      return;
    }
    if (of === 'offshore') this.cue([['cello', 38, 0.3, 0.6, 7], ['cello', 45, 0.6, 0.44, 7], ['harp', 69, 0.8, 0.6, 3], ['harp', 74, 1.7, 0.6, 3], ['glass', 86, 2.6, 0.5, 4]]);
    if (of === 'horse') { this.quieten(1.2, 40); this.cue([['cello', 38, 0.2, 0.5, 6.5], ['cello', 39, 2.4, 0.34, 5]]); }
    if (of === 'hand') { this.quieten(0.6, 40); this.cue([['harp', 62, 0.3, 0.4, 3], ['harp', 63, 1.9, 0.36, 3], ['cello', 38, 0.2, 0.4, 6.5]]); }
    if (of === 'rear') this.cue([['drum', 1, 0, 1, 3], ['cello', 38, 0, 0.8, 3], ['cello', 44, 0, 0.6, 3], ['bodhran', 1, 0, 0.9, 1], ['bodhran', 1, 0.42, 0.7, 1], ['bodhran', 1, 0.78, 0.8, 1], ['bodhran', 1, 1.1, 0.95, 1]]);
    // Not a tune for dancing, over a field where a man is going to be found. What there is of it stops with their voices.
    if (of === 'eight') { this.quieten(2, 60); this.rest = now + 60; this.sceneUntil = now + 45; this.cue([['cello', 38, 0.8, 0.4, 6.5], ['harp', 74, 2.2, 0.4, 3], ['harp', 69, 4.6, 0.36, 3], ['cello', 45, 6.8, 0.32, 6]]); }
    if (of === 'hill') this.cue([['cello', 38, 0.3, 0.42, 7], ['harp', 62, 4.4, 0.3, 3]]);
    if (of === 'stick') this.cue([['cello', 38, 0.5, 0.5, 7], ['cello', 39, 3.2, 0.36, 5.5]]);
    if (of === 'calls') this.quieten(1.2, 40);
    if (of === 'sheep') this.quieten(1.2, 14);
    if (of === 'engine' || of === 'engine-stops') this.quieten(1.4, 14);
    if (of === 'bird-stops') this.quieten(0.8, 14);
    if (of === 'call') this.quieten(0.5, 40);
    if (of === 'dark') this.quieten(2.4, 45);
    // There is nothing to hear but him, for as long as he is at it. And then he is not.
    if (of === 'snore') { if (this.take) this.fade(1.2); this.hush(20); this.sceneUntil = now + 8; }
    if (of === 'wakes') { this.sceneUntil = now + 6; this.cue([['cello', 38, 0.5, 0.7, 5], ['cello', 50, 0.5, 0.5, 5]]); }
    // The old tune, as much of it as one hand can remember.
    if (of === 'lamp') {
      this.sceneUntil = now + 14;
      this.cue([['glass', 86, 0.5, 0.5, 4], ['cello', 38, 0.9, 0.36, 6.4], ['piano', 69, 1.2, 0.62, 3], ['piano', 71, 2.55, 0.52, 1.6], ['piano', 74, 3, 0.62, 3], ['piano', 76, 4.4, 0.66, 3], ['piano', 74, 5.75, 0.52, 1.6], ['piano', 71, 6.2, 0.56, 3], ['cello', 43, 6.2, 0.32, 5], ['piano', 69, 8, 0.5, 5]]);
      this.hush(30);
    }
  }
  /** Whoever is playing stops, and nothing on the hill sings until it is over. */
  private quieten(over: number, seconds: number) {
    this.fade(over);
    this.hush(seconds);
    this.sceneUntil = this.mixer.ac.currentTime + Math.min(12, seconds);
  }

  /** 0..1, how near the guards are, as it is heard: quick to rise, and slow to believe that they have gone. */
  private near = 0;
  private nearing = 0;
  private toldAt = -9;
  private heat: 0 | 1 = 0;
  private chases = 0;
  /** On the pier there are no guards to be near. It goes by how much of his story is left. */
  private trial = false;
  private confessed = new Set<string>();
  private confessing = false;

  /** They are out looking for her. Sent all the while they are, and when it stops coming, so do they. */
  /** The moment in each chase that is staged. While he is on her wall there is hardly anything, and a heart in it when Bosun stirs. When they all see her it stops dead, and starts again with her. */
  onTurn(of: GameEvents['chase:turn']['of']) {
    if (this.taken !== 'chase' || this.trial) return;
    const now = this.mixer.ac.currentTime, shares = { comes: 0, sits: 0, stir: 0.75, hush: 0.1, missed: 1, settles: 0.15, goes: 0, seen: 0, away: 0.35 };
    if (of === 'run') {
      this.press(1, 0.03);
      this.near = this.nearing = 1;
      this.sat = undefined;
      this.rushUntil = now + 15;
    } else if (of === 'match' || of === 'draw') { if (this.sat) this.sat.until = now + 15; }
    else {
      this.rushUntil = -9;
      this.sat = { heart: shares[of], until: now + (of === 'goes' ? 4 : of === 'seen' ? 4 : of === 'away' ? 6 : 15), low: of === 'seen' ? 0.8 : of === 'away' ? 0.4 : 0.17 };
    }
    this.snapAt = now;
  }
  /** What happens along the way. The band gives ground for as long as she has to listen, and nothing is left of it but her own heart. */
  onStalk(of: string) {
    if (this.taken !== 'chase' || this.trial) return;
    const now = this.mixer.ac.currentTime;
    if (of === 'race:cut') {
      this.near = this.nearing = 1;
      this.sat = undefined;
      this.rushUntil = Math.max(this.rushUntil, now + 7);
    } else {
      const quiet = ({ 'pass:stops': [1, 0.15, 6], 'pass:goes': [0.3, 0.17, 4], 'line:over': [0.9, 0.15, 6.5], 'sheep:up': [1, 0.12, 4], 'sheep:drawn': [0, 0.3, 4], 'door:knocks': [0.5, 0.17, 9] } as Record<string, [number, number, number]>)[of];
      if (!quiet) return;
      this.sat = { heart: quiet[0], low: quiet[1], until: now + quiet[2] };
    }
    this.snapAt = now;
  }
  private sat: { heart: number; low: number; until: number } | undefined;
  private rushUntil = -9;
  private snapAt = -9;
  /** What is let through of each of them, chasing. */
  private chasing(part: string, time: number) {
    if (this.sat && time > this.sat.until) this.sat = undefined;
    const { sat } = this;
    if (sat) return part === 'cello' ? sat.low * (1 + sat.heart * 0.8) : part === 'bodhran' ? 0.9 * sat.heart : 0;
    return through(part, this.near) * (time < this.rushUntil ? (part === 'drum' || part === 'bodhran' ? 1.4 : 1.2) : 1);
  }

  onChase(level: number) {
    const now = this.mixer.ac.currentTime;
    this.toldAt = now;
    this.nearing = Math.min(1, Math.max(0, level));
    if (this.taken || this.busy) return;
    this.trial = false;
    this.press(Math.min(1, this.chases++) as 0 | 1, 0.5);
  }

  private press(heat: 0 | 1, wait: number) {
    const now = this.mixer.ac.currentTime;
    this.fade(0.5);
    this.galloping = this.flying = false;
    this.taken = 'chase';
    this.ceremony = true;
    this.heat = heat;
    this.near = 0;
    this.begin(chase(heat, this.rng), now + wait);
  }

  private easedAt = 0;
  private pressing(time: number) {
    const dt = Math.min(0.5, Math.max(0, time - this.easedAt));
    this.easedAt = time;
    this.near += (this.nearing - this.near) * Math.min(1, dt * (this.nearing > this.near ? 3.2 : 0.5));
    if (!this.trial && time - this.toldAt > 2) this.letGo(1.2, 5);
  }

  private letGo(over: number, rest: number) {
    if (this.taken !== 'chase') return;
    this.fade(over);
    this.taken = undefined;
    this.ceremony = this.trial = false;
    this.slowLast = true;
    this.rest = this.mixer.ac.currentTime + rest;
  }

  /** Nobody plays while she has her ear to a tape, nor straight after it. */
  listening() {
    const now = this.mixer.ac.currentTime;
    if (this.take && !this.taken && !this.busy) this.fade(0.8);
    this.rest = Math.max(this.rest, now + 12);
  }

  /** How the case stands. */
  private wept = -99;
  private grieve() { this.cue([['cello', 38, 0.3, 0.5, 6], ['cello', 45, 0.5, 0.34, 6], ['fiddle', 65, 1.2, 0.5, 1.4], ['fiddle', 64, 2.6, 0.46, 1.4], ['fiddle', 57, 4, 0.42, 3.4]]); }

  /** He has told them why. Nóra says there was somebody in it, and one fiddle has the whole of what Manus used to whistle, which has been left off in the middle since Monday. */
  private owned = false;
  onOwned() {
    if (!this.owned) return;
    this.owned = false;
    this.cue([['fiddle', 57, 1.4, 0.44, 1], ['fiddle', 62, 2.3, 0.46, 1], ['fiddle', 66, 3.2, 0.46, 1.2], ['fiddle', 64, 4.3, 0.4, 2.6], ['cello', 38, 1.4, 0.3, 6]]);
  }

  /** He runs for it. It is over before it has properly got going, as he is. */
  onFlight() {
    this.owned = false;
    const u = 0.17;
    this.cue([['cello', 38, 0, 0.6, 1.4], ...Array.from({ length: 24 }, (_, i) => ['bodhran', i % 3 ? 2 : 1, i * u, (i % 3 ? 0.36 : 0.66) + 0.012 * i, 1] as const), ...[62, 65, 62, 67, 62, 68, 69, 74].map((midi, i) => ['fiddle', midi, 3 * i * u, 0.4 + 0.03 * i, 2.6 * u] as const)]);
  }

  onCase(to: GameEvents['case:turn']['to']) {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime;
    this.confessing = to === 'confess';
    if (to === 'found') {
      this.letGo(1, 0);
      this.hush(60);
      // Unless it has just been played to her face.
      if (now - this.wept > 30) { this.fade(1.2); this.grieve(); }
    } else if (to === 'taken') {
      this.fade(0.6);
      this.hush(400);
      this.cue([['drum', 1, 1, 0.8, 3], ['cello', 38, 1, 0.6, 5]]);
    } else if (to === 'confess') {
      this.fade(0.8);
      this.confessed.clear();
      this.hush(400);
    } else if (to === 'cell') {
      this.fade(1);
      this.chases = 0;
      this.hush(28);
    } else if (to === 'out') this.hush(20);
    else if (to === 'proof' || to === 'wrong') {
      if (this.taken !== 'chase') { this.press(0, 0.1); this.trial = true; this.nearing = 0.12; }
      if (to === 'wrong') { this.nearing = Math.max(0.1, this.nearing - 0.08); this.cue([['cello', 39, 0, 0.5, 1.6], ['bodhran', 1, 0, 0.7, 1]]); return; }
      // Each time there is less of him to hide behind.
      const step = this.nearing < 0.3 ? 0 : this.nearing < 0.6 ? 1 : 2;
      this.nearing = [0.42, 0.7, 1][step]!;
      const [low, high] = ([[38, 74], [41, 77], [45, 81]] as const)[step]!;
      this.cue([['drum', 1, 0, 0.95, 3], ['bodhran', 1, 0, 0.95, 1], ['cello', low, 0, 0.7, 2.6], ['cello', low + 7, 0, 0.5, 2.6], ['fiddle', high, 0, 0.66, 1.5], ['voice', high - 12, 0.05, 0.4, 2.4]]);
    } else if (to === 'over') {
      // Everything stops, and he is standing there in it.
      this.trial = false;
      this.owned = true;
      this.letGo(0.06, 50);
      this.hush(50);
      this.sceneUntil = now + 45;
      this.cue([['drum', 1, 0, 1, 3], ['cello', 38, 0, 0.62, 4.5]]);
    }
  }

  /** The old tune has eight bars to its first part. Each of the eight who own up to it brings one. */
  onConfession(who: string) {
    if (!this.confessing || this.confessed.has(who) || this.confessed.size >= 8) return;
    const n = this.confessed.size;
    this.confessed.add(who);
    const { bass, tones } = ROUND_CHORDS[n]!, low = bass < 36 ? bass + 12 : bass;
    const last = n === 7;
    this.cue([
      ['cello', low, 0.1, 0.34 + 0.02 * n, 7],
      ...tones.map((midi, i) => ['harp', midi, 0.1 + 0.12 * i, 0.4 + 0.02 * n, 4] as const),
      ...(n > 2 ? [['concertina', tones[tones.length - 1]!, 0.4, 0.3, 6] as const] : []),
      ...(n > 4 ? [['voice', tones[0]! + 12, 0.6, 0.26, 6] as const] : []),
      // The last is Nóra's, and somebody lifts a fiddle to it.
      ...(last ? [['fiddle', tones[tones.length - 1]! + 12, 1.2, 0.36, 5] as const, ['drum', 1, 0.1, 0.4, 3] as const] : []),
    ], 1);
  }

  onSunrise() {
    if (this.busy) return;
    this.fade(2.5);
    this.galloping = false;
    const now = this.mixer.ac.currentTime + 0.4;
    this.rest = now + 24;
    const long: [Instrument, number, number, number, number][] = [
      ['cello', 38, 0, 9, 0.36], ['cello', 45, 2.5, 9, 0.32], ['cello', 38, 8.6, 9, 0.44], ['cello', 50, 9, 8.4, 0.34],
      ['voice', 62, 5, 5, 0.3], ['voice', 69, 9.2, 7.6, 0.4], ['voice', 74, 11.4, 5.6, 0.34],
    ];
    for (const [part, midi, t, length, force] of long) this.ring({ at: 0, part, midi, length, force }, now + t);
    // One stone after another catches it.
    [50, 57, 62, 66, 69, 74, 78, 81, 86].forEach((midi, i) => this.ring({ at: 0, part: 'harp', midi, length: 4, force: 0.34 + 0.035 * i }, now + 6 + 0.42 * i));
    for (const [midi, t] of [[81, 7.2], [86, 9.8], [90, 12.2]] as const) this.ring({ at: 0, part: 'glass', midi, length: 3.4, force: 0.42 }, now + t);
  }

  /** The first picture of somebody. Three notes on the harp, going up, like a page being turned to. */
  onPage(wait = 0.3) {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime + wait;
    [62, 69, 74, 81].forEach((midi, i) => this.ring({ at: 0, part: 'harp', midi, length: 2.6, force: 0.55 + 0.05 * i }, now + i * 0.11));
    this.ring({ at: 0, part: 'glass', midi: 86, length: 2.4, force: 0.4 }, now + 0.44);
  }

  get playing() { return !!this.take; }
  /** Nobody is playing just now. */
  get resting() { return !this.take && !this.busy; }

  /** Somebody else has the floor for this many seconds. Nothing that belongs to a lamp or the ending gives way. */
  makeWay(seconds: number, whatever = false) {
    if (this.busy || this.quiet) return;
    const until = this.mixer.ac.currentTime + seconds;
    if (this.take && (whatever || !this.ceremony && !this.guest && !this.taken && this.mood !== 'room' && this.mood !== 'yard' && this.mood !== 'pub')) this.fade(2);
    if (!this.take) this.rest = Math.max(this.rest, until);
  }

  private racingUntil = -1;
  /** Somebody is alongside, and it matters. */
  onRace(on: boolean) { this.racingUntil = on ? this.mixer.ac.currentTime + 9 : -1; }

  private rowed = 0;
  private pulledAt = -1e9;
  private pull = 1.9;
  /** Each time the oars catch. The band leans toward the rower, never the other way about. */
  onStroke() {
    const now = this.mixer.ac.currentTime;
    const gap = now - this.pulledAt;
    this.pulledAt = now;
    if (gap > 1.2 && gap < 3) this.pull += (gap - this.pull) * 0.55;
    // Down with the oars, and a tick on the rim half way to where they go down again.
    const racing = now < this.racingUntil;
    if (this.taken !== 'sea') this.ring({ at: 0, part: 'bodhran', midi: 1, length: 1, force: racing ? 0.62 : 0.34 }, now + 0.004);
    if (racing && !this.busy) this.ring({ at: 0, part: 'bodhran', midi: 3, length: 1, force: 0.34 }, now + this.pull / 2);
    const t = this.take;
    if (!t || (t.piece.session !== 'row' && this.taken !== 'sea') || now < t.start) return;
    const at = (now - t.start) / t.beat;
    // How far off the beginning of a bar the pull fell: -0.5 to 0.5.
    const off = ((at / 6 + 0.5) % 1) - 0.5;
    const beat = (Math.min(2.3, Math.max(1.3, this.pull)) / 6) * (1 + 0.5 * off);
    t.beat = beat;
    t.start = now - at * beat;
  }

  /** Away from the pier: the song starts with the first pull. */
  onLaunch() {
    this.mood = 'sea';
    if (this.busy || this.quiet || this.perilAt !== undefined) return;
    this.fade(1);
    this.galloping = false;
    this.begin(this.choose(), this.mixer.ac.currentTime + 0.5);
  }

  /** Up on the stones again. */
  onLand() {
    this.mood = 'open';
    this.matchFor = 0;
    if (this.take?.piece.session !== 'row') return;
    this.fade(5);
    this.rest = this.mixer.ac.currentTime + 6;
  }

  private cheeredAt = -1e9;
  /** A few bars of nothing but showing off. */
  onScore(kind: 'point' | 'two' | 'goal') {
    this.company.onScore();
    const { ac } = this.mixer;
    if (this.busy || ac.currentTime - this.cheeredAt < 1) return;
    this.cheeredAt = ac.currentTime;
    // A goal waits for the net: the picture slows down, and so may they.
    const at = ac.currentTime + (kind === 'goal' ? 0.6 : 0.12), unit = 0.092;
    const run = kind === 'goal' ? [62, 66, 69, 74, 73, 74, 76, 78, 81, 78, 81, 86] : kind === 'two' ? [69, 73, 74, 76, 78, 81] : [74, 76, 78, 81];
    // Whatever is playing keeps its head down for a moment.
    this.hushed = at + run.length * unit + 1.1;
    for (const g of this.sounding) { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(0.25, at - 0.05, 0.04); g.gain.setTargetAtTime(1, at + run.length * unit + 1.1, 0.25); }
    const players: Instrument[] = this.heads >= 2 || kind === 'goal' ? ['tin', 'fiddle'] : ['tin'];
    run.forEach((midi, i) => {
      const last = i === run.length - 1;
      for (const part of players) this.ring({ at: 0, part, midi: midi + (part === 'tin' && midi < 80 ? 12 : 0), length: last ? 1.1 : unit * 0.96, force: last ? 0.95 : 0.8 }, at + i * unit);
      if (i % 2 === 0) this.ring({ at: 0, part: 'bodhran', midi: 2, length: 1, force: 0.4 + 0.04 * i }, at + i * unit);
    });
    const land = at + (run.length - 1) * unit;
    [38, 50, 57, 62, 66].forEach((midi, i) => this.ring({ at: 0, part: 'bouzouki', midi, length: 1.8, force: 0.7 }, land + i * 0.014));
    this.ring({ at: 0, part: 'bodhran', midi: 1, length: 1, force: 1 }, land);
  }

  /** Not everybody plays every time; that is what keeps half an hour of it fresh. */
  private some(parts: Part[], lead: Instrument, fullness: number) {
    const came = parts.filter((p) => p === lead || this.rng() < 0.35 + 0.65 * fullness);
    const newest = parts[parts.length - 1]!;
    return came.some((p) => p !== lead) || newest === lead ? came : [...came, newest];
  }

  onLit(index: number) {
    this.lit = Math.max(this.lit, index + 1);
    if (this.busy) return;
    this.fade(2);
    this.galloping = false;
    this.turn = 1;
    this.ceremony = true;
    const now = this.mixer.ac.currentTime;
    this.begin(arrival(index, this.rng), now + LAMP_CATCHES);
    // After the last lamp nothing plays until everybody does.
    this.quiet = index === PARTS.length - 1;
  }

  private flying = false;
  private landedAt = -1e9;

  /** Off the gallery and into the air: the music goes too. A hop off a wall does not count. */
  onGlide(on: boolean, height: number) {
    const now = this.mixer.ac.currentTime;
    if (on) {
      if (this.lit === 0 || this.busy || this.quiet || height < 12 || now - this.landedAt < 5) return;
      this.fade(1);
      this.galloping = false;
      this.ceremony = true;
      this.flying = true;
      this.begin(soar({ parts: this.parts(), lead: PARTS[this.lit - 1]!, fullness: 1, bpm: 88 }, this.rng), now + 0.35);
    } else if (this.flying) {
      this.flying = false;
      this.landedAt = now;
      this.fade(3);
      this.begin(landing(this.parts(), this.rng), now + 0.25);
    }
  }

  /** Seconds the pony has been flat out, or has not been. */
  private fast = 0;
  private slow = 0;
  private galloping = false;
  private settledAt = -1e9;

  /** The reel a gallop was cut short in, and how far they had got. */
  private left: { piece: Piece; at: number } | undefined;

  /** The pony stretches out and the band goes with it; it eases up and they hold on a while, in case it goes again. */
  private wasAt: { x: number; z: number } | undefined;
  /** Set down in another part of the island, by the menu or a door on the title. The tune they were playing back there stays there. */
  /** Until then it stays quiet, however far she is moved meanwhile. A new place usually brings a new tune with it, but not in a cell. */
  private stillUntil = 0;
  private hush(seconds: number) { this.rest = this.stillUntil = this.mixer.ac.currentTime + seconds; }

  private elsewhere(state: GameState, now: number) {
    const { x, z } = state.player.position;
    const far = this.wasAt && Math.hypot(x - this.wasAt.x, z - this.wasAt.z) > 40;
    this.wasAt = { x, z };
    if (!far || state.title || this.busy || this.quiet || this.taken || this.guest || this.perilAt !== undefined || now < this.stillUntil || now - this.slipAt < ASHORE + 15) return;
    this.galloping = false;
    this.left = undefined;
    // Unless somebody has just struck up for where she is now.
    if (this.take && this.take.start > now) return;
    this.ceremony = false;
    if (this.take) this.fade(1);
    this.rest = Math.max(now + 1.2, Math.min(this.rest, now + 3));
  }

  private ride(state: GameState, dt: number, now: number) {
    if (this.taken) { this.fast = this.slow = 0; return; }
    const { player } = state;
    const speed = player.riding ? Math.hypot(player.velocity.x, player.velocity.z) : 0;
    this.fast = speed > 9 ? this.fast + dt : 0;
    this.slow = speed < 7 ? this.slow + dt : 0;
    if (!this.galloping) {
      if (this.mood === 'yard' || this.fast < 1.1 || this.busy || this.quiet || this.holding || this.flying || now - this.settledAt < 5) return;
      // A lamp that has just been lit is worth more than a horse.
      if (this.ceremony && this.take && now - this.take.start < 14) return;
      this.fade(1.2);
      this.ceremony = true;
      this.galloping = true;
      // Off again soon after: the same reel, from the start of the phrase they had reached.
      if (this.left && now - this.settledAt < 45) this.resume(this.left.piece, Math.floor(this.left.at / 32) * 32, now + 0.15);
      else this.begin(this.session('reel', 1.16, 1), now + 0.15);
    } else if (this.busy || this.quiet) this.galloping = false;
    else if (this.slow > (player.riding ? 6 : 4)) {
      const t = this.take;
      this.left = t?.piece.session === 'reel' ? { piece: t.piece, at: (now - t.start) / t.beat } : undefined;
      this.galloping = false;
      this.settledAt = now;
      this.fade(3.5);
      this.begin(landing(this.parts(), this.rng), now + 0.5);
    }
  }

  /** On the back of something that was never a horse. */
  private taken: 'puca' | 'sea' | 'chase' | 'dawn' | undefined;
  onPuca() {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime;
    this.fade(0.5);
    this.galloping = this.flying = false;
    this.left = undefined;
    this.taken = 'puca';
    this.ceremony = true;
    // It rears first. Then it goes.
    this.begin(this.darkReel(), now + 1.6);
  }

  /** The darkest reel they know, too fast, over a note that will not move. */
  private darkReel(): Piece {
    const reel = TUNES.find((t) => t.name === 'Drowsy Maggie')!;
    const piece = playSet([reel], { band: { melody: ['fiddle', 'pipes', 'flute'], drum: true, strings: true, harp: false, drones: false, reeds: false }, times: 3, pace: 1.2, quick: true }, this.rng);
    const second = piece.bpm / 60;
    for (const p of piece.pulses!) {
      if (p.beat) continue;
      piece.notes.push({ part: 'drum', midi: 1, at: p.at, length: 2, force: p.bar % 4 === 1 ? 0.85 : 0.5 });
      if (p.bar % 2 === 1) for (const [midi, force] of [[40, 0.6], [47, 0.42]] as const) piece.notes.push({ part: 'cello', midi, at: p.at, length: 16.4, force });
      if (p.bar > 16 && p.bar % 8 === 1) piece.notes.push({ part: 'voice', midi: 76, at: p.at, length: 5 * second, force: 0.45 });
    }
    return piece;
  }

  /** A few notes that must be heard over whatever is playing: the band leans back for them, and no longer than that. */
  cue(notes: readonly (readonly [part: Instrument, midi: number, at: number, force: number, length: number])[], lean = 0.3) {
    if (this.busy) return;
    const at = this.mixer.ac.currentTime + 0.02, over = at + Math.max(...notes.map((n) => n[2])) + 0.45;
    for (const g of this.sounding) { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(lean, at - 0.02, 0.03); g.gain.setTargetAtTime(1, over, 0.22); }
    for (const [part, midi, t, force, length] of notes) {
      this.ring({ at: 0, part, midi, length, force }, at + t);
      // A phone has nothing below the middle of a cello. The same note an octave up says where the low one is.
      if (part === 'cello' && midi < 48 && !notes.some((n) => n[0] === 'cello' && n[1] === midi + 12 && Math.abs(n[2] - t) < 0.3)) this.ring({ at: 0, part, midi: midi + 12, length, force: force * 0.6 }, at + t + 0.02);
    }
  }

  /** The end of a game, said so that nobody has to read it: up and home, or simply home, or nearly home, and never mind. */
  onResult(how: 'won' | 'done' | 'lost') {
    const { ac } = this.mixer;
    if (this.busy || ac.currentTime - this.cheeredAt < 1.5) return;
    this.cheeredAt = ac.currentTime;
    const line: readonly (readonly [midi: number, at: number])[] = how === 'won' ? [[69, 0], [74, 0.14], [78, 0.28], [81, 0.42], [79, 0.62], [78, 0.76], [81, 0.9], [86, 1.12]]
      : how === 'done' ? [[78, 0], [76, 0.2], [74, 0.4], [71, 0.62], [74, 0.92]] : [[74, 0], [71, 0.3], [69, 0.6], [66, 0.98], [64, 1.45]];
    const at = ac.currentTime + 0.35, land = at + line[line.length - 1]![1];
    this.hushed = land + 1.6;
    for (const g of this.sounding) { g.gain.cancelScheduledValues(at - 0.05); g.gain.setTargetAtTime(0.22, at - 0.05, 0.06); g.gain.setTargetAtTime(1, land + 1.6, 0.4); }
    for (const [midi, t] of line) {
      const last = at + t === land;
      this.ring({ at: 0, part: 'harp', midi, length: last ? 3 : 1.6, force: how === 'lost' ? 0.6 : 0.8 }, at + t);
      if (how === 'won') this.ring({ at: 0, part: 'tin', midi: midi < 80 ? midi + 12 : midi, length: last ? 1.1 : 0.13, force: 0.7 }, at + t);
    }
    // Home for the first two. The third stops on the step outside, where there is always another go.
    const chord = how === 'lost' ? [45, 52, 57, 61] : [38, 50, 57, 62, 66];
    chord.forEach((midi, i) => this.ring({ at: 0, part: 'bouzouki', midi, length: 2.4, force: how === 'won' ? 0.75 : 0.5 }, land + i * (how === 'won' ? 0.014 : 0.04)));
    if (how === 'won') this.ring({ at: 0, part: 'bodhran', midi: 1, length: 1, force: 1 }, land);
  }

  onPucaOver(how: 'thrown' | 'home' | 'best') {
    if (this.taken !== 'puca') return;
    this.taken = undefined;
    this.ceremony = false;
    const now = this.mixer.ac.currentTime;
    this.settledAt = now;
    if (how === 'thrown') { this.fade(0.12); this.rest = now + 8; return; }
    this.fade(0.7);
    this.rest = now + 9;
    // One bar of it, slowly, in the light: the same notes, and then the door left open into the major.
    const at = now + 0.35;
    const down: [number, number][] = [[76, 0], [71, 0.32], [74, 0.6], [71, 0.95], [69, 1.35], [66, 1.8], [64, 2.35]];
    for (const [midi, t] of down) this.ring({ at: 0, part: 'harp', midi, length: 2.6, force: 0.62 }, at + t);
    for (const midi of [40, 52]) this.ring({ at: 0, part: 'cello', midi, length: 4.6, force: 0.5 }, at);
    [52, 59, 64, 68, 71, 76].forEach((midi, i) => this.ring({ at: 0, part: 'harp', midi, length: 3.4, force: 0.55 }, at + 3.1 + i * 0.09));
    if (how === 'best') [80, 83, 88].forEach((midi, i) => this.ring({ at: 0, part: 'glass', midi, length: 3, force: 0.6 }, at + 3.7 + i * 0.14));
  }

  /* ---------- fog, tide and an empty seat ---------- */

  /** When something last happened in one of them. Until it is over nobody strikes up anything of their own. If nothing happens for a good while, she has gone in by the menu. */
  private perilAt: number | undefined;
  private slipAt = -1e9;
  private sitting = 0;

  onPeril(id: GameEvents['peril:beat']['id'], beat: GameEvents['peril:beat']['beat']) {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime;
    this.perilAt = now;
    // Before his whistle, and once they are in under the hill. While the seats fill, there is a gale to talk over.
    if (id === 'crew') this.lulled = { by: 0.4, from: now };
    else if (id === 'adrift' && beat === 'light') this.lulled = { by: 0.62, from: now };
    else if (beat === 'tow') this.lulled = { by: 0.6, from: now + 7 };
    else if (beat === 'throw' || beat === 'out' || beat === 'start') this.lulled = undefined;
    if (id === 'adrift') {
      if (beat === 'out') { this.fade(2); this.rest = now + 120; }
      else if (beat === 'turn') { this.fade(1.5); this.rest = now + 120; this.cue([['cello', 38, 0, 0.4, 5], ['cello', 39, 1.8, 0.34, 4], ['bodhran', 1, 2.4, 0.4, 1], ['bodhran', 1, 3.6, 0.5, 1]]); }
      else if (beat === 'oar') {
        this.fade(0.1);
        this.galloping = this.flying = false;
        this.left = undefined;
        this.taken = 'sea';
        this.ceremony = true;
        this.saved = this.gone = 0;
        this.outSince = this.pulledAt = now;
        this.cue([['drum', 1, 0.15, 0.9, 3], ['cello', 38, 0.15, 0.6, 3], ['cello', 44, 0.15, 0.4, 3]]);
        this.begin(this.gale(now), now + 2.2);
      } else if (beat === 'bail') this.outSince = Math.min(this.outSince, now - 140);
      else if (beat === 'light') { this.fade(1.1); this.becalmed(120); }
      // A fiddle, going up. On Thursday, beside him, it will come down again.
      else if (beat === 'tow') { this.becalmed(60); this.cue([['cello', 38, 0.2, 0.42, 7], ['cello', 45, 0.6, 0.32, 7], ['fiddle', 57, 1.4, 0.44, 1.3], ['fiddle', 62, 2.7, 0.48, 1.3], ['fiddle', 66, 4, 0.52, 2], ['fiddle', 64, 6, 0.46, 3.4]]); }
      else if (beat === 'home') {
        // Nothing at all while Nóra counts them. Then one fiddle, for the man with the coat.
        this.becalmed(0);
        this.fade(1);
        this.perilAt = undefined;
        this.slipAt = now;
        const air = TUNES.find((t) => t.name === 'The South Wind')!;
        this.begin(playSet([air], { band: { melody: ['fiddle'], drum: false, strings: false, harp: true, drones: false, reeds: false }, times: 1, pace: 0.9 }, this.rng), now + ASHORE);
      }
    } else if (id === 'roof') {
      // Nobody plays while she is listening. At the end two notes of his, on one fiddle: she hears the other two in the boat on Wednesday.
      if (beat === 'start') { this.fade(1.5); this.rest = now + 400; this.cue([['cello', 38, 1, 0.24, 6]]); }
      if (beat === 'away') this.perilAt = now + 300;
      if (beat === 'out') { this.perilAt = undefined; this.becalmed(30); this.cue([['fiddle', 57, 1.6, 0.34, 1.4], ['fiddle', 62, 3, 0.36, 3.2]]); }
    } else if (id === 'fog') {
      // There is no music in fog. It would only be somewhere else to walk to.
      if (beat === 'start') { this.fade(2.2); this.rest = now + 400; this.cue([['cello', 38, 0.5, 0.3, 7], ['glass', 74, 1.4, 0.2, 5]]); }
      if (beat === 'edge') this.cue([['drum', 1, 0, 0.7, 3], ['cello', 38, 0, 0.6, 1.8], ['cello', 39, 0, 0.5, 1.8]]);
      if (beat === 'found') { this.rest = now + 400; this.cue([['cello', 38, 0, 0.5, 6], ['cello', 44, 0.4, 0.36, 6], ['bodhran', 1, 0, 0.5, 1]]); }
      if (beat === 'home') { this.perilAt = undefined; this.becalmed(12); this.cue([['cello', 43, 0.2, 0.4, 5], ['harp', 62, 0.4, 0.4, 4], ['harp', 67, 0.7, 0.42, 4], ['harp', 71, 1, 0.44, 4]]); }
    } else if (id === 'strand') {
      // What was chasing her stops dead, and there is one low note, and his boot. The note goes up a half step when he does what she was afraid of.
      if (beat === 'start') { this.fade(0.8); this.rest = now + 240; this.cue([['cello', 38, 0.6, 0.36, 8]]); this.lulled = { by: 0.5, from: now }; }
      if (beat === 'covered') this.cue([['drum', 1, 0, 0.6, 3], ['cello', 38, 0, 0.42, 5]]);
      if (beat === 'edge') this.cue([['cello', 39, 0, 0.46, 7], ['cello', 38, 0.3, 0.4, 7], ['bodhran', 1, 1, 0.34, 1], ['bodhran', 1, 1.9, 0.36, 1], ['bodhran', 1, 2.8, 0.4, 1], ['bodhran', 1, 3.6, 0.44, 1]]);
      if (beat === 'away') { this.perilAt = undefined; this.lulled = undefined; this.becalmed(40); this.cue([['cello', 38, 0, 0.36, 5]]); }
    } else {
      if (beat === 'start') { this.fade(1.5); this.rest = now + 240; this.sitting = 0; this.cue([['cello', 38, 0.2, 0.4, 8]]); }
      if (beat === 'seat') {
        // Everybody who sits in brings a part with them.
        const more = ([[['cello', 45, 0.1, 0.44, 7], ['bouzouki', 57, 0.1, 0.5, 3]], [['fiddle', 62, 0.1, 0.46, 5], ['concertina', 66, 0.2, 0.34, 6]], [['cello', 50, 0.1, 0.44, 7], ['flute', 69, 0.2, 0.44, 5]]] as const)[Math.min(2, this.sitting++)]!;
        this.cue([['bodhran', 1, 0, 0.5, 1], ...more]);
      }
      // A place left for one.
      if (beat === 'empty') this.cue([['cello', 38, 0, 0.32, 5], ['fiddle', 66, 1, 0.36, 1.2], ['fiddle', 64, 2.2, 0.34, 2.6]]);
      if (beat === 'away') { this.perilAt = undefined; this.becalmed(30); this.cue([['drum', 1, 0, 0.8, 3], ['cello', 38, 0, 0.6, 4], ['cello', 45, 0, 0.5, 4], ['bodhran', 1, 0, 0.8, 1], ['bodhran', 2, 0.5, 0.5, 1], ['bodhran', 1, 0.75, 0.7, 1], ['bouzouki', 62, 0, 0.6, 2], ['fiddle', 69, 0.75, 0.56, 2.4]]); }
    }
  }

  /** Whether something is happening to her that wants everything else kept out of it. */
  /** A picture with music made to it. Whatever is roaring on the hill can wait until it is over. */
  get staged() { return this.taken === 'chase' || !!this.dawning || !!this.arriving || this.trial || this.mixer.ac.currentTime < this.sceneUntil; }
  private sceneUntil = 0;
  get inPeril() { return this.perilAt !== undefined; }

  /** 0..1: how far wind and sea stand back, for what has to be heard over them. A swell goes on for a minute after its storm, and nobody would hear an old man over that. */
  get lull(): number {
    const now = this.mixer.ac.currentTime;
    if (this.taken === 'sea' && this.harking) return 0.55;
    if (this.perilAt !== undefined) return this.lulled && now > this.lulled.from ? this.lulled.by : 0;
    return now - this.slipAt < ASHORE + 25 ? 0.6 : 0;
  }
  private lulled: { by: number; from: number } | undefined;

  /** The sea has let go of her. */
  private becalmed(rest: number) {
    if (this.taken === 'sea') { this.taken = undefined; this.ceremony = false; }
    this.rest = this.mixer.ac.currentTime + rest;
  }

  /* ---------- the call-out ---------- */

  private saved = 0;
  private gone = 0;
  private outSince = 0;

  private gale(now: number): Piece {
    return gale({ saved: this.saved, home: this.saved + this.gone >= 3, late: Math.min(1, Math.max(0, (now - this.outSince - 50) / 90)) }, this.rng);
  }

  /** Whatever they were playing, they have put it down and gone to the window. */
  onBell() {
    if (this.busy) return;
    this.fade(0.6);
    this.rest = this.mixer.ac.currentTime + 9;
  }

  /** The first flare, from the boat. */
  onCallOut() {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime;
    this.fade(0.8);
    this.galloping = this.flying = false;
    this.left = undefined;
    this.taken = 'sea';
    this.ceremony = true;
    this.saved = this.gone = 0;
    this.harking = this.eased = false;
    this.outSince = now;
    this.pulledAt = now;
    this.begin(this.gale(now), now + CLIMBED);
  }

  onSaved() {
    if (this.taken !== 'sea') return;
    this.harking = false;
    this.saved++;
    const now = this.mixer.ac.currentTime + 0.05;
    this.fade(0.7);
    for (const n of lift(this.saved)) this.strike(n, now + n.at, 1);
    this.pulledAt = now;
    this.begin(this.gale(now), now + LIFTED);
  }

  /** What happens between one of them and the next. */
  onRescue(what: GameEvents['callout:beat']['what']) {
    if (this.taken !== 'sea') return;
    const now = this.mixer.ac.currentTime;
    this.harking = what === 'quiet';
    this.eased = what === 'relief';
    if (what === 'slip') this.cue([['cello', 50, 0, 0.55, 0.6], ['cello', 49, 0.3, 0.55, 1.4]]);
    // They have all seen it, and nobody is playing anything. From here until the last of them is found, there is only the sea and what is in it.
    if (what === 'sea') { this.fade(1); this.rest = now + 400; this.cue([['cello', 38, 0.3, 0.6, 5], ['cello', 50, 0.3, 0.4, 5], ['cello', 39, 3.2, 0.66, 5], ['cello', 51, 3.2, 0.46, 5], ['drum', 1, 0.3, 0.6, 3], ['drum', 1, 2.4, 0.7, 3], ['drum', 1, 4, 0.85, 3], ['drum', 1, 5.2, 0.95, 3]]); }
    if (what === 'over') this.cue([['cello', 43, 0.9, 0.6, 3], ['cello', 50, 0.9, 0.5, 3], ['fiddle', 62, 0, 0.56, 0.3], ['fiddle', 67, 0.28, 0.6, 0.3], ['fiddle', 71, 0.56, 0.66, 0.36], ['fiddle', 74, 0.9, 0.7, 2], ['harp', 67, 0.9, 0.6, 3], ['harp', 74, 0.98, 0.6, 3], ['harp', 79, 1.06, 0.6, 3], ['drum', 1, 0.9, 0.9, 3]]);
    if (what === 'filled') this.cue([['drum', 1, 0, 1, 3], ['cello', 38, 0, 0.8, 3], ['cello', 44, 0, 0.6, 3]]);
    if (what === 'dry') this.cue([['cello', 45, 0, 0.4, 2.4], ['cello', 50, 0.1, 0.34, 2.4]]);
  }
  /** One whistle, a long way off: wind and sea stand back for it. */
  private harking = false;
  /** All aboard, and nobody in any hurry. */
  private eased = false;

  /** The lifeboat has one of them. A step down, and on, unless that was the last. */
  onGone() {
    if (this.taken !== 'sea') return;
    this.gone++;
    this.harking = false;
    const now = this.mixer.ac.currentTime + 0.05;
    const over = this.saved + this.gone >= 3;
    if (over) this.fade(1.6);
    ([[50, 0], [48, 0.7], [45, 1.4]] as const).forEach(([midi, t]) => this.ring({ at: 0, part: 'cello', midi, length: t > 1 ? 2.4 : 0.8, force: 0.5 }, now + t));
    if (over) this.begin(this.gale(now), now + 3.4);
  }

  /** The pier, and then the morning: an air for whoever is standing on it. */
  onAshore(saved: number) {
    if (this.taken !== 'sea') return;
    this.taken = undefined;
    const now = this.mixer.ac.currentTime + 0.05;
    this.fade(0.6);
    for (const n of ashore(saved)) this.strike(n, now + n.at, 1);
    this.slowLast = true;
    const tune = TUNES.find((t) => t.name === 'The Maids of Mourne Shore')!;
    // One of them starts it. As many join in as came home.
    const melody = (['tin', 'fiddle', 'concertina'] as const).slice(0, Math.max(1, saved));
    this.begin(playSet([tune], { band: { melody, drum: false, strings: saved > 0, harp: saved > 1, drones: false, reeds: false }, times: 1, pace: 0.96 }, this.rng), now + 3.4);
  }

  /** She has gone in by the menu. The others will see to it. */
  offCallOut() {
    if (this.taken !== 'sea') return;
    this.taken = undefined;
    this.ceremony = false;
    this.fade(1.5);
    this.rest = this.mixer.ac.currentTime + 6;
  }

  onTide() {
    if (this.busy) return;
    this.fade(0.8);
    this.galloping = false;
    this.ceremony = true;
    // After the last stone has had its say.
    this.begin(recognised(this.tune, this.parts(), this.rng), this.mixer.ac.currentTime + 1.4);
  }

  /** A beam has found its mark. */
  onCaught() {
    if (this.busy) return;
    const now = this.mixer.ac.currentTime + 0.02;
    const summit = this.sites?.lighthouses[PARTS.length - 1];
    if (this.lit < PARTS.length - 1 || !summit || this.mixer.distance(summit.lamp) > 40) {
      // Out on a gallery: whoever is here plays the open chord the tune starts from.
      for (const n of gathering(3)) if (n.part === 'piano' || this.parts().includes(n.part as Part)) this.strike({ ...n, length: 3.5, force: n.force * 0.85 }, now + n.at, 1);
      this.ring({ at: 0, part: 'piano', midi: 57, length: 4, force: 0.45 }, now + 0.1);
      return;
    }
    if (!this.quiet) { this.fade(3); this.quiet = true; }
    for (const n of gathering(Math.min(3, this.gathered++))) this.strike(n, now + n.at, 1);
  }

  onLastRound() {
    // On the big night it is the eight who live there, and not the keepers of five lamps.
    this.island = this.week === 7;
    this.lit = PARTS.length;
    this.fade(2.5);
    this.phase = 'last';
    // Packie, with the whistle that Manus wanted back on Friday. One long blast, as he had it out in the tide race, and they are off.
    if (this.island) this.mixer.play('referee', 0.2, { delay: 0.6, pan: -0.35, room: 0.45 });
    this.begin((this.island ? bigRound : lastRound)(this.rng), this.mixer.ac.currentTime + 2.2, 'last');
  }

  private island = false;
  private closed = false;

  /** Called when the player whistles, with the moment the first note sounds. */
  onWhistle(at: number) {
    const t = this.take;
    const landing = at + WHISTLE_LAST;
    if (this.phase === 'waiting') {
      this.phase = 'answered';
      this.resolveAt = landing;
      this.begin(comingHome(this.tune, this.rng, this.island), landing, 'home');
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

  private tone: { level: GainNode; voices: OscillatorNode[] } | undefined;
  private reaching = 0;

  /** A wet finger on the rim of a glass, rising while the beam is held on its mark. 0..1 */
  reach(amount: number) {
    if (amount === this.reaching && amount === 0) return;
    this.reaching = amount;
    const { ac } = this.mixer;
    if (!this.tone) {
      const level = ac.createGain();
      level.gain.value = 0;
      level.connect(this.mixer.music);
      level.connect(this.mixer.musicRoom);
      const voices = [1, 1.5, 2.004].map((ratio, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.frequency.value = 146.8 * ratio;
        g.gain.value = [0.6, 0.35, 0.4][i]!;
        o.connect(g).connect(level);
        o.start();
        return o;
      });
      this.tone = { level, voices };
    }
    const t = ac.currentTime;
    this.tone.level.gain.setTargetAtTime(0.075 * amount ** 0.8, t, amount ? 0.06 : 0.25);
    // Up an octave, D to D, so it arrives where the chord begins.
    if (amount > 0) this.tone.voices.forEach((o, i) => o.frequency.setTargetAtTime(146.8 * [1, 1.5, 2.004][i]! * 2 ** amount, t, 0.05));
  }

  /** Every frame. */
  update(state: GameState) {
    const now = this.mixer.ac.currentTime;
    // The game was paused: pick the music up where it stopped.
    const missed = now - this.before - 0.3;
    // A hitch is not a pause: the phrases in the air carried everybody over it.
    if (this.before && missed > (this.airing.size ? 1.2 : 0)) {
      if (this.take) this.take.start += missed;
      if (this.held) this.held.at += missed; else this.pickUp(this.before, missed);
      this.rest += missed; this.nudgeAt += missed;
    }
    const dt = Math.min(0.1, Math.max(0, now - this.before));
    this.before = now;
    this.season = state.wrenDay ? 'wren' : state.christmas ? 'christmas' : 'none';
    this.onTitle(!!state.title, now);
    if (this.leaving && now - this.leaving > 0.5) this.stopSession();
    this.onInside(state, now);
    this.elsewhere(state, now);
    this.ride(state, dt, now);
    this.match(dt, now);
    this.reach(state.catching);
    this.storm = state.storm;
    this.week = state.weekDay;
    // In the week the lamps are all lit and beside the point. Until Sunday night nobody has the whole of the old tune.
    if (this.phase === 'play' && this.week !== undefined && this.week < 8) this.lit = 0;
    else if (this.phase === 'play' || this.phase === 'after') this.lit = Math.max(this.lit, Math.min(PARTS.length, state.lit));

    if (this.phase === 'answered' && now >= this.resolveAt) { this.phase = 'home'; this.events.emit('ending:resolved', {}); }
    if (this.mixer.spokenTo) this.spokeAt = now;
    this.hum.update(state, !this.take && !this.busy && !this.quiet && this.perilAt === undefined);
    const t = this.take;
    if (this.held) return;
    if (t) {
      const { notes, titles, session } = t.piece;
      const title = titles?.[t.named];
      if (title && session && now >= t.start + title.at * t.beat) { t.named++; this.events.emit('music:tune', { name: title.name, kind: t.piece.song ? 'song' : session === 'row' ? 'rowing song' : session }); }
      const { pulses } = t.piece;
      if ((t === this.yardTake || t === this.guest?.take || t.ending) && pulses) {
        for (let p = pulses[t.pulse]; p && now >= t.start + p.at * t.beat; p = pulses[++t.pulse]) this.events.emit('music:beat', { bar: p.bar, beat: p.beat, strength: p.strength, playing: t === this.guest?.take && !this.guest.door ? p.playing.filter((who) => this.guestOrder.indexOf(who) < this.guest!.players) : p.playing });
      }
      while (t.next < notes.length) {
        const n = notes[t.next]!;
        const at = t.start + n.at * t.beat;
        if (at > now + LOOKAHEAD) break;
        t.next++;
        if (n.line && !t.loose.has(n)) continue;
        if (at < now - 0.2 || (!n.line && t === this.guest?.take && !this.guestHears(n))) continue;
        const early = n.part in SEATS ? SEATS[n.part as Seat].early : 0;
        this.strike(n, Math.max(now + 0.005, at - early + (n.at === 0 ? 0 : (this.rng() - 0.4) * 0.018)), t.beat);
      }
      this.under(t, now);
      this.lines(t, now);
      if (now > t.start + t.piece.length * t.beat) {
        this.take = undefined;
        if (t.ending === 'last') { this.phase = 'waiting'; this.nudgeAt = now + 11; this.events.emit('ending:gap', {}); }
        else if (t.ending === 'home') { this.phase = 'after'; this.quiet = false; this.turn = 1; this.rest = now + 6; }
        else if (this.taken === 'dawn') {
          const d = this.dawning;
          // Nobody holds a note for ever. She may have gone back to the title.
          if (!d || d.of === 'home' || now - d.since > 75) this.dawned();
          else {
            // A picture that is looked at for long gets the next line of it as well, and after that only the ground it stands on.
            const more = d.of !== 'door' && d.of !== 'wait' && now - d.since < 15;
            if (more) d.line++;
            this.begin(dawn(d.of, d.line, !more, false, this.rng), t.start + t.piece.length * t.beat);
          }
        }
        else if (this.taken) this.begin(this.taken === 'sea' ? this.gale(now) : this.taken === 'chase' ? chase(this.heat, this.rng) : this.darkReel(), t.start + t.piece.length * t.beat);
        else if (this.galloping) this.begin(this.session('reel', 1.16, 1), t.start + t.piece.length * t.beat);
        else {
          const out = this.mood === 'open' || this.mood === 'shore' || this.mood === 'still';
          const hers = out && session && !this.ceremony && !this.holding ? this.hum.offer(titles![titles!.length - 1]!.name) : 0;
          // Time to draw breath and no more. Nobody should have to wonder whether it is broken.
          this.rest = now + Math.max(hers, this.mood === 'match' || this.mood === 'pub' || this.mood === 'yard' ? 1.5 + 1.5 * this.rng() : this.mood === 'room' ? 4 + 3 * this.rng() : this.heads === 0 ? 1 + 2 * this.rng() : 2.5 + 2.5 * this.rng());
        }
      }
    } else if (this.phase === 'waiting') {
      // One glass, very quietly, on the note the tune stopped on.
      if (now > this.nudgeAt) { this.nudgeAt = now + 9; this.ring({ at: 0, part: 'glass', midi: 88, length: 3, force: 0.32 }, now + 0.02); }
    } else if (this.holding && !this.quiet) { if (now > this.rest) this.begin(listening(this.parts(), this.rng), now + 0.1); }
    else if (now > this.rest && !this.quiet && !state.title && !this.guest && this.perilAt === undefined && this.phase !== 'answered' && this.tuned && this.mayStart(state, now)) this.begin(this.choose(), now + 0.1);
  }

  private quietSince = Infinity;
  private enter = -99;

  /** Somebody has a fiddle in tune. */
  private get tuned() { return this.bank.plays('fiddle'); }

  /** Not on top of the last thing that was said. But some people never stop talking, and after a while somebody plays away under them, low. Later in the week, when there is more in what is said, they wait. */
  private mayStart(state: GameState, now: number) {
    if (now - this.spokeAt > (this.week === MOURNING ? 7 : 1.5)) return true;
    // Straight to a game from the title: whoever is there talks over it, as they would in any field.
    if (this.week === undefined && !state.cinematic) return true;
    return this.week !== MOURNING && !state.grave && (!state.cinematic || (this.week ?? 9) < 3) && now - Math.max(this.rest, this.quietSince) > 5;
  }

  /** Ten times a second: lean toward the lighthouse you are standing at, and make room for the stones. */
  balance(state: GameState, time: number) {
    this.feel(state);
    const { sites, place } = this;
    if (this.company.update(state, time, Math.min(0.5, Math.max(0, time - this.leantAt)), this.take || this.mood === 'match' ? place : 'out')) this.onView(time);
    this.leantAt = time;
    let level = (1 - 0.1 * state.storm) * (this.galloping ? (this.slow > 1.5 ? 0.72 : 1) : state.title ? 0.92 : this.mood === 'match' ? 1.2 : this.flying ? 1.05 : this.ceremony ? 1 : this.heads === 0 ? 1.15 : 1.1);
    if (this.guest?.door) level = 1.35;
    if (this.arriving) level = 1.25;
    // Out in the gale they have to be heard over it, until everybody is found and it is only the way home.
    if (this.perilAt !== undefined && time - this.perilAt > 60) { this.fade(1.5); this.perilAt = undefined; this.becalmed(8); }
    if (this.taken === 'sea') level *= this.saved + this.gone < 3 ? 1.85 : 1.25;
    if (this.taken === 'chase') { level = 1.15; this.pressing(time); }
    if (place !== 'other') level *= 1 + 0.5 * this.company.swell;
    // One or two of them, slowly, are further down than a jig is.
    if (place === 'out' && this.take?.piece.session === 'air') level *= 1.25;
    this.holding = false;
    const inside = !!this.take && this.take === this.indoors;
    // From the road it is only a thread of it. At the door it is the whole room.
    if (inside) level = 0.88 / (1 + (Math.max(0, this.pubAt - 6) / 22) ** 2);
    if (state.inside && this.mood === 'room') level = 0.5;
    const pub = this.world?.object?.userData.pub as Spot | undefined;
    const lean = state.inside && this.mood === 'room' ? 0.7 : inside && pub ? this.mixer.side(pub.x - this.mixer.at.x, pub.z - this.mixer.at.z) * Math.min(1, this.pubAt / 25) : 0;
    const outside = !!this.take && this.take === this.yardTake;
    // Nobody strikes up at full strength into a quiet that has gone on for a while. It is low when they begin, and up by the end of the first line.
    if (!this.take && !this.taken && !this.ceremony && !this.guest && !state.title) this.quietSince = Math.min(this.quietSince, time); else if (this.quietSince < Infinity) { this.enter = time - this.quietSince > 1.5 ? time : -99; this.quietSince = Infinity; }
    if (this.quietSince < Infinity) level *= 0.55;
    else if (!this.ceremony && !this.taken && !this.guest) level *= 0.55 + 0.45 * Math.min(1, (time - this.enter) / 2.5);
    if (this.busy) level = 1;
    else if (sites) {
      if (state.lit === 3 && state.tide > -1 && sites.chimes[0]) {
        const near = Math.max(0, 1 - this.mixer.distance(sites.chimes[0].position) / 60);
        if (!this.ceremony) level *= 1 - 0.5 * Math.min(1, near * 2.2);
        this.holding = near > 0.25;
        // Whatever was playing on the way here bows out.
        if (this.holding && (this.take?.piece.gap !== undefined || this.take?.piece.session) && !this.ceremony) { this.fade(4); this.rest = time + 2; }
      }
    }
    // The big night is filmed from among the players, and from right across the yard. In among them it is wood and gut, and hardly any yard.
    const yard = this.island && this.busy ? sites?.cottage?.position : undefined;
    const close = yard ? Math.min(1, Math.max(0, (7.6 - this.mixer.distance(yard)) / 3.4)) : 0;
    // Looking at them, and not along the faces with the band behind her.
    const front = close && yard ? close * Math.max(0, this.mixer.front(yard.x - this.mixer.at.x, yard.z - this.mixer.at.z)) : 0;
    for (const [name, seat] of this.seats) {
      if (yard || this.closed) seat.send.gain.setTargetAtTime(SEATS[name].room * (1 - 0.6 * front), time, 0.12);
      const i = PARTS.indexOf(name as Part);
      const site = i < 0 ? undefined : sites?.lighthouses[i];
      const near = site && !this.busy ? Math.max(0, 1 - this.mixer.distance(site.lamp) / 130) * state.lights[LIGHT_IDS[i]!].lit : 0;
      const heard = (!this.only || this.only === name ? 1 : 0) * (this.take?.piece.melody && (name !== 'cello' && name !== 'voice') ? this.company.heard(name, this.take.piece.melody, place) : 1);
      const chair = name === 'bodhran' && this.guest?.seat ? this.guest.seat : outside ? this.yard?.seats[name] : undefined;
      // Resting on the oars to listen: the drum and the strings listen too.
      const oars = this.taken === 'sea' && this.eased ? (name === 'bodhran' || name === 'drum' || name === 'bouzouki' ? 0.4 : 1.1) : this.taken === 'sea' && (name === 'bodhran' || name === 'bouzouki' || name === 'fiddle' || name === 'drum') && time - this.pulledAt > 2.6 ? 0.22 : this.taken === 'chase' ? this.chasing(name, time) : 1;
      if (chair) {
        // Out in the open, each of them is heard from where they sit.
        const { at } = this.mixer;
        const d = Math.hypot(chair.x - at.x, chair.z - at.z);
        // In the room, but still sitting where they sat outside: put them round the fire instead.
        const lost = state.inside && d > 14, near = 1 / (1 + (lost ? 0 : Math.max(0, d - 5) / 20) ** 2);
        if (this.carrying && name === 'fiddle') this.mixer.afar(Math.min(1, Math.max(0, (d - 25) / 200)));
        seat.pan.pan.setTargetAtTime(lost ? SEATS[name].pan * 1.5 : this.mixer.side(chair.x - at.x, chair.z - at.z) * 0.75, time, 0.2);
        seat.bus.gain.setTargetAtTime((SEATS[name].gain * (!this.guest ? 1.7 : name === 'bodhran' ? 1.9 : 1.05)) * (this.carrying ? Math.max(near, this.thread(time)) : near), time, 0.3);
        continue;
      }
      seat.pan.pan.setTargetAtTime(SEATS[name].pan * (1 - Math.abs(lean)) + lean * 0.7, time, 0.3);
      seat.bus.gain.setTargetAtTime(SEATS[name].gain * level * (1 + 0.4 * near) * heard * oars * (1 + (name === 'bodhran' ? 0.9 : 0.45) * front), time, yard ? 0.12 : this.taken === 'chase' && time - this.snapAt < 1.2 ? 0.1 : 0.5);
    }
    this.closed = !!yard;
  }
}
