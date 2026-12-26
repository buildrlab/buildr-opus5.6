/** A challenge: one game, one island and one mark to beat, all of it carried in the link. */
import { even } from '../game/form';
import type { EventBus } from '../core/events';
import type { Input } from '../core/input';
import type { Scene } from '../core/script';
import type { Pastime } from '../core/types';
import { day as inTheDay } from '../pastime/finish';
import { isRun } from '../race/chase';
import { send, type Board } from './board';
import { eventFor, type Entry } from './days';

export interface Mark { id: string; score: number; note: string; run?: string }

const seconds = (note: string): number => {
  const m = /(\d+):(\d\d(?:\.\d)?)/.exec(note);
  return m ? +m[1] * 60 + +m[2] : NaN;
};
/** Above 0 if `a` is the better of the two. A better place wins, and then a better time. */
export function compare(a: Mark, b: Mark): number {
  const by = Math.round(a.score) - Math.round(b.score);
  if (by) return by;
  const time = seconds(b.note) - seconds(a.note);
  return Number.isNaN(time) ? 0 : time;
}

/** What the address asks for. Anybody can write one, so it only ever holds a known game and a short, plain note. */
export function challengeFromAddress(): Mark | null {
  const q = new URLSearchParams(location.search);
  const id = q.get('play') ?? '';
  const score = Number(q.get('score'));
  const note = (q.get('mark') ?? '').replace(/[^\p{L}\p{N} .,:%'’-]/gu, '').slice(0, 48).trim();
  return eventFor(id) && q.has('score') && score >= 0 && score <= 100 && note ? { id, score, note, run: isRun(q.get('run') ?? '') ? q.get('run')! : undefined } : null;
}

/** Back to the plain address, so that a reload or another island doesn't start it over. */
function clearAddress(): void {
  const q = new URLSearchParams(location.search);
  for (const key of ['play', 'score', 'mark', 'run']) q.delete(key);
  const rest = q.toString();
  history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
}

/** `link` is the island's own address. */
export function dare(mark: Mark, link: string): string {
  const [page, seed] = link.split('#');
  const q = new URLSearchParams({ play: mark.id, score: String(Math.round(mark.score)), mark: mark.note });
  if (mark.run) q.set('run', mark.run);
  const game = eventFor(mark.id)!.name.replace(/^(The|A|One) /, (w) => w.toLowerCase());
  return `Skerrylight, ${game}: ${mark.note}. Your turn.\n${page}?${q}#${seed}`;
}

export interface ChallengeDeps {
  events: EventBus;
  link: string;
  pastimes: Pastime[];
  board: Board;
  goTo(id: string, hour: number): Scene;
  hold(on: boolean): void;
  settle(): void;
}

export class Challenge {
  on = false;
  private heard: Mark | null = null;
  constructor(private deps: ChallengeDeps, private theirs: Mark) {
    deps.events.on('sport:result', (r) => {
      if (this.on) this.heard ??= r;
    });
    clearAddress();
  }

  /** Not every island has room for every game, and an old link may be to one that has gone. */
  get possible(): boolean {
    return this.deps.pastimes.some((p) => p.id === this.theirs.id);
  }

  private card(name: string, note: string, picked = false): Entry {
    return { ...eventFor(this.theirs.id)!, name, about: note, score: null, note, picked };
  }

  /** On the title, over the island. */
  open(): Promise<boolean> {
    const { theirs, deps } = this;
    const { name, about } = eventFor(theirs.id)!;
    return new Promise((done) => {
      deps.board.show({
        title: 'You’ve been challenged', date: name, text: `${about}. ${theirs.run ? 'They have left you a flame to chase: it goes round exactly as they did.' : 'Same island, same game: beat their mark.'}`, note: '', list: [this.card('Theirs', theirs.note)], next: -1,
        buttons: [{ label: 'Take it on', go: () => done(true) }, { label: 'The story instead', go: () => done(false) }],
      });
    });
  }

  *run(): Scene {
    const { deps, theirs } = this;
    const { how, hour, name } = eventFor(theirs.id)!;
    const { sport } = deps.pastimes.find((p) => p.id === theirs.id)!;
    this.on = even.on = true;
    if (theirs.run) sport.chase?.(theirs.run);
    yield* deps.goTo(theirs.id, hour);
    let best: Mark | null = null;
    for (;;) {
      this.heard = null;
      deps.hold(false);
      sport.begin?.(how);
      yield () => !!this.heard || !sport.active;
      const got = this.heard as Mark | null;
      if (got) yield 3.2;
      sport.stop();
      yield () => !sport.active;
      deps.hold(true);
      yield 0.6;
      if (got && (!best || compare(got, best) > 0)) best = got;
      const by = best ? compare(best, theirs) : -1;
      let pick = '';
      deps.board.show({
        title: by > 0 ? 'You have it' : by === 0 ? 'Dead level' : got ? 'Not this time' : 'You left before the end', date: name, text: '', note: '', next: -1,
        list: [this.card('Theirs', theirs.note, by < 0), this.card('Yours', best?.note ?? 'Nothing yet', by > 0)],
        share: best ? dare(best, deps.link) : undefined, shareLabel: by > 0 ? 'Send it back to them' : 'Send yours to a friend',
        buttons: [{ label: by > 0 ? 'Better it again' : 'Try again', go: () => (pick = 'again') }, { label: 'Stay on the island', go: () => (pick = 'stay') }],
      });
      yield () => pick !== '';
      if (pick === 'stay') break;
    }
    this.on = even.on = false;
    sport.chase?.(null);
    deps.settle();
  }
}

/** After any game that keeps a mark: a small button, for a while, that dares a friend to beat it. */
export class Dare {
  private button = document.createElement('button');
  private left = 0;
  private text = '';
  private shown = false;
  constructor(private screen: HTMLElement, events: EventBus, input: Input, link: string, private free: () => boolean, playing: () => boolean) {
    this.button.className = 'dare';
    this.button.hidden = true;
    screen.append(this.button);
    this.button.addEventListener('click', () => {
      events.emit('ui:click', {});
      this.left = 8;
      void send(this.text, this.button, input);
    });
    events.on('sport:result', (r) => {
      // The pitch has its own way of sharing the day's ten.
      if (!free() || inTheDay.on || r.id === 'pitch' || !eventFor(r.id) || r.score <= 0) return;
      this.text = dare(r, link);
      this.button.textContent = 'Challenge a friend';
      this.left = 16;
      this.shown = false;
    });
    this.playing = playing;
  }
  private playing: () => boolean;

  update(dt: number): void {
    if (this.left <= 0) {
      this.button.hidden = true;
      return;
    }
    // It comes with the card, and not over whatever passes between them first; and it goes as soon as she plays again.
    const card = !!this.screen.querySelector('.finish.on');
    if (this.playing() && !card) {
      if (this.shown) this.left = 0;
      this.button.hidden = true;
      return;
    }
    this.shown = true;
    // It stays as long as the result does.
    if (!(this.playing() && this.left < 6)) this.left -= dt;
    this.button.hidden = this.left <= 0 || !this.free();
  }
}
