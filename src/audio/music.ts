/* Decides what is played and when, and plays it. */
import type { EventBus } from '../core/events';
import type { Rng } from '../core/rng';
import { LIGHT_IDS, type GameState, type Sites } from '../core/types';
import type { Bank } from './bank';
import { LAMP_CATCHES, WHISTLE_LAST } from './dsp';
import type { Mixer } from './mixer';
import {
  PARTS, arrival, comingHome, crossing, drift, gallop, gathering, landing, lastRound, listening, recognised, remembering, round, soar,
  type Instrument, type Note, type Part, type Piece,
} from './score';

/** How each player sits in the mix. `tail` is how long the sound takes to leave when the note
 * stops; `early` makes up for how slowly bows and voices begin. */
const SEATS: Record<'piano' | 'drum' | Part, { gain: number; pan: number; room: number; tail: number; held: boolean; early: number }> = {
  piano: { gain: 0.5, pan: 0, room: 0.42, tail: 0.3, held: false, early: 0 },
  concertina: { gain: 0.24, pan: -0.32, room: 0.4, tail: 0.07, held: true, early: 0.03 },
  harp: { gain: 0.35, pan: 0.36, room: 0.45, tail: 0.5, held: false, early: 0 },
  cello: { gain: 0.18, pan: -0.14, room: 0.5, tail: 0.13, held: true, early: 0.06 },
  glass: { gain: 0.32, pan: 0.5, room: 0.8, tail: 0.6, held: false, early: 0 },
  voice: { gain: 0.26, pan: 0.1, room: 0.85, tail: 0.2, held: true, early: 0.1 },
  drum: { gain: 0.55, pan: 0, room: 0.4, tail: 0.3, held: false, early: 0 },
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
  private before = 0;
  private quiet = false;
  /** Beams caught by the great lens so far. */
  private gathered = 0;
  /** A lamp has just been lit, so the music may stand in front instead of behind. */
  private ceremony = false;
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
      pan.connect(send).connect(mixer.musicRoom);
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

  /** Where each part last was, so bows and voices can slide from note to note. */
  private from = new Map<Instrument, { midi: number; end: number }>();

  /** Public so the trailer can be scored note by note. */
  strike(n: Note, at: number, beat: number) {
    if (n.part === 'far-whistle' || n.part === 'whistle') {
      if (this.phase === 'home') this.events.emit('whistle:answered', {});
      this.mixer.play('far-whistle', 0.075 * n.force, { delay: at - this.mixer.ac.currentTime, pan: 0.35, room: 0.55, lowpass: 3200 });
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
    const quick = shape.held && n.length * beat < 0.8;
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
    if (quick) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.05); }
    else if (shape.held && len > 1) {
      g.gain.setValueAtTime(v * 0.78, at);
      g.gain.linearRampToValueAtTime(v, at + len * 0.45);
      g.gain.linearRampToValueAtTime(v * 0.8, end);
    } else g.gain.setValueAtTime(v, at);
    g.gain.setTargetAtTime(0, end, shape.tail);
    src.connect(tone).connect(g).connect(fade).connect(seat.bus);
    this.sounding.add(fade);
    src.onended = () => { fade.disconnect(); this.sounding.delete(fade); };
    src.start(at, quick ? 0.11 : 0);
    src.stop(end + shape.tail * 7);
  }

  solo(part?: string) { this.only = part; }

  private parts(): Part[] { return PARTS.slice(0, this.lit) as Part[]; }

  /** What comes next when nobody has asked for anything. */
  private choose(): Piece {
    const { rng } = this;
    const n = this.turn++;
    this.ceremony = false;
    if (this.lit === 0) return remembering(rng, n);
    const parts = this.parts();
    // The newest arrival leads first, then they take turns, and now and then the piano has it to itself.
    const order: Instrument[] = [...parts].reverse();
    order.push('piano');
    const lead = order[Math.floor(n / 2) % order.length]!;
    const fullness = Math.min(1, 0.25 + this.lit * 0.15) * (1 - 0.45 * this.storm) * (0.75 + 0.35 * rng());
    const plan = { parts: this.some(parts, lead, fullness), lead, fullness, dressed: 0.4, bpm: 66 + 4 * rng(), home: this.phase === 'after' };
    if (n % 2 === 1) return drift({ ...plan, bpm: 58 }, rng);
    if (this.lit >= 2 && n % 4 === 2) return crossing({ ...plan, bpm: 63 }, rng);
    const piece = round(plan, rng);
    if (this.phase === 'after') piece.notes.push({ at: piece.gap! + 0.3, part: 'far-whistle', midi: 1, length: 3, force: 0.7 });
    return piece;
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
    this.laps = -1;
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
      this.laps = -1;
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

  /** Seconds the pony has been flat out, or has not been, and how often this tune has come round. */
  private fast = 0;
  private slow = 0;
  private laps = -1;
  private settledAt = -1e9;
  private get galloping() { return this.laps >= 0; }

  /** The pony stretches out and the band goes with it; it eases up and they let it. */
  private ride(state: GameState, dt: number, now: number) {
    const { player } = state;
    const speed = player.riding ? Math.hypot(player.velocity.x, player.velocity.z) : 0;
    this.fast = speed > 9 ? this.fast + dt : 0;
    this.slow = speed < 7 ? this.slow + dt : 0;
    if (!this.galloping) {
      if (this.fast < 1.1 || this.busy || this.quiet || this.holding || this.flying || now - this.settledAt < 5) return;
      // A lamp that has just been lit is worth more than a horse.
      if (this.ceremony && this.take && now - this.take.start < 14) return;
      this.fade(1.2);
      this.ceremony = true;
      this.laps = 0;
      this.begin(gallop(this.parts(), this.rng, 0), now + 0.15);
    } else if (this.busy || this.quiet) this.laps = -1;
    else if (!player.riding || this.slow > 1.6) {
      this.laps = -1;
      this.settledAt = now;
      this.fade(3.5);
      this.begin(landing(this.parts(), this.rng), now + 0.5);
    }
  }

  onTide() {
    if (this.busy) return;
    this.fade(0.8);
    this.laps = -1;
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
      this.strike({ at: 0, part: 'piano', midi: 57, length: 4, force: 0.45 }, now + 0.1, 1);
      return;
    }
    if (!this.quiet) { this.fade(3); this.quiet = true; }
    for (const n of gathering(Math.min(3, this.gathered++))) this.strike(n, now + n.at, 1);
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
    if (this.phase === 'waiting') {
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
    if (this.before && missed > 0) {
      if (this.take) this.take.start += missed;
      this.rest += missed; this.nudgeAt += missed;
    }
    const dt = Math.min(0.1, Math.max(0, now - this.before));
    this.before = now;
    this.ride(state, dt, now);
    this.reach(state.catching);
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
        const early = n.part in SEATS ? SEATS[n.part as Seat].early : 0;
        this.strike(n, Math.max(now + 0.005, at - early + (n.at === 0 ? 0 : (this.rng() - 0.4) * 0.018)), t.beat);
      }
      if (now > t.start + t.piece.length * t.beat) {
        this.take = undefined;
        if (t.ending === 'last') { this.phase = 'waiting'; this.nudgeAt = now + 11; this.events.emit('ending:gap', {}); }
        else if (t.ending === 'home') { this.phase = 'after'; this.quiet = false; this.turn = 1; this.rest = now + 6; }
        else if (this.galloping) this.begin(gallop(this.parts(), this.rng, ++this.laps), t.start + t.piece.length * t.beat);
        else this.rest = now + (this.lit === 0 ? 9 + 8 * this.rng() : 7 + 11 * this.rng() + 6 * state.storm);
      }
    } else if (this.phase === 'waiting') {
      // One glass, very quietly, on the note the tune stopped on.
      if (now > this.nudgeAt) { this.nudgeAt = now + 9; this.strike({ at: 0, part: 'glass', midi: 88, length: 3, force: 0.32 }, now + 0.02, 1); }
    } else if (this.holding && !this.quiet) { if (now > this.rest) this.begin(listening(this.parts(), this.rng), now + 0.1); }
    else if (now > this.rest && !this.quiet && this.phase !== 'answered') this.begin(this.choose(), now + 0.1);
  }

  /** Ten times a second: lean toward the lighthouse you are standing at, and make room for the stones. */
  balance(state: GameState, time: number) {
    const { sites } = this;
    let level = (1 - 0.1 * state.storm) * (this.galloping ? 0.68 : this.flying ? 0.84 : this.ceremony || state.lit === 0 ? 1 : 0.76);
    this.holding = false;
    if (this.busy) level = 1;
    else if (sites) {
      if (state.lit === 3 && state.tide > -1 && sites.chimes[0]) {
        const near = Math.max(0, 1 - this.mixer.distance(sites.chimes[0].position) / 60);
        if (!this.ceremony) level *= 1 - 0.5 * Math.min(1, near * 2.2);
        this.holding = near > 0.25;
        // Whatever was playing on the way here bows out.
        if (this.holding && this.take?.piece.gap !== undefined && !this.ceremony) { this.fade(4); this.rest = time + 2; }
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
