/* Cuts a piece into the phrases its players play, and has each one ready before it is due. */
import { PREROLL, phrase, type Line, type Sung } from './player';
import type { Random, Render } from './dsp';
import { INTAKE, SINGERS, isSinger, sing, type Singer } from './throat';
import type { Note, Piece } from './score';

export interface Phrase {
  part: Line | Singer;
  /** Seconds of the recording before its first note. */
  before: number;
  notes: Note[];
  /** Beats from the start of the piece. */
  at: number;
  buffer?: AudioBuffer;
  /** Whether anybody is to hear it, once that is known. */
  heard?: boolean;
}

/** Seconds of tune in a phrase, about. */
const BREATH = 2.1;

/** `fold` in beats: phrases never cross a multiple of it. */
export function phrases(piece: Piece, beat: number, fold?: number): Phrase[] {
  const open = new Map<string, Phrase>();
  const out: Phrase[] = [];
  for (const n of piece.notes) {
    if (!n.line) continue;
    const p = open.get(n.part);
    const last = p?.notes[p.notes.length - 1];
    const folds = !!fold && !!last && Math.floor((n.at + 0.5) / fold) !== Math.floor((last.at + 0.5) / fold);
    if (p && last && !folds && (n.at - last.at - last.length) * beat < 0.3 && (n.join || (n.at - p.at) * beat < BREATH)) { p.notes.push(n); continue; }
    const fresh: Phrase = { part: n.part as Phrase['part'], before: isSinger(n.part) ? INTAKE : PREROLL, notes: [n], at: n.at };
    open.set(n.part, fresh);
    out.push(fresh);
  }
  return out.sort((a, b) => a.at - b.at);
}

export class Maker {
  private job: { of: Phrase; render: Render } | undefined;
  constructor(private rate: number, private rnd: Random) {}

  private start({ part, notes, at }: Phrase, beat: number): Render {
    const timed = notes.map((n) => ({ ...n, at: (n.at - at) * beat, length: n.length * beat }));
    if (!isSinger(part)) {
      // Nobody lands on the beat to the millisecond, and nobody misses it by the same amount twice.
      let loose = 0;
      const late = timed.map((n) => (loose = loose * 0.72 + (this.rnd() - 0.5) * (n.join ? 0.004 : 0.0105)));
      const played: Sung[] = timed.map((n, i) => ({ ...n, at: Math.max(-0.012, n.at + late[i]!), length: Math.max(0.03, n.length - late[i]! + (late[i + 1] ?? late[i]!)) }));
      return phrase(part, played, this.rate, this.rnd);
    }
    return sing(SINGERS[part], timed.map(({ say, ...n }) => ({ ...n, on: say?.on ?? 'd', vowel: say?.vowel ?? 'a', to: say?.to, end: say?.end })), this.rate, this.rnd);
  }

  /** Make what is due before `until` (in beats), soonest first, for up to `ms`. True when all of it is made. */
  work(list: readonly Phrase[], from: number, until: number, beat: number, ms: number): boolean {
    const stop = performance.now() + ms;
    for (let i = from; i < list.length; i++) {
      const p = list[i]!;
      if (p.at > until) return true;
      if (p.buffer || p.heard === false) continue;
      if (this.job?.of !== p) this.job = { of: p, render: this.start(p, beat) };
      for (;;) {
        const r = this.job.render.next();
        if (r.done) {
          const x = r.value[0]!;
          p.buffer = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: this.rate });
          p.buffer.copyToChannel(x as Float32Array<ArrayBuffer>, 0);
          this.job = undefined;
          break;
        }
        if (performance.now() > stop) return false;
      }
    }
    return true;
  }
}

export { PREROLL };
