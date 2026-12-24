/** Pattern Day: a saint's day of games from morning to night, on an island that is the same for everyone that day. */
import { even } from '../game/form';
import type { EventBus } from '../core/events';
import type { Scene } from '../core/script';
import type { Pastime, StoryLine } from '../core/types';
import { Board } from './board';
import { bestOf, dateOf, keep, programme, running, shareText, total, verdict, type Entry } from './days';

/** How long a finished game is left to enjoy itself before the programme comes out. */
const SAVOUR = 3.2;

export interface PatternDeps {
  events: EventBus;
  day: string;
  link: string;
  pastimes: Pastime[];
  board: Board;
  /** Takes her to a game in the dark and brings up the light on it, not yet begun. */
  goTo(id: string, hour: number): Scene;
  /** Between games: she can't move, and nothing prompts. */
  hold(on: boolean): void;
  say(lines: StoryLine[]): void;
  settle(): void;
}

export class PatternDay {
  /** While it runs, the menu can't take her anywhere else. */
  on = false;
  private list: Entry[];
  private heard: { id: string; score: number; note: string } | null = null;

  constructor(private deps: PatternDeps) {
    this.list = programme(deps.day, deps.pastimes.map((p) => p.id));
    deps.events.on('sport:result', (r) => {
      if (this.on) this.heard ??= r;
    });
  }

  /** On the title, over the island. Resolves to true for the games and false for the story. */
  open(): Promise<boolean> {
    const { board, day } = this.deps;
    const best = bestOf(day);
    const n = running(day);
    const note = [best === null ? '' : `Your best today is ${best}.`, n > 1 ? `${n} days running.` : ''].join(' ').trim();
    this.deps.events.emit('pattern:board', { done: 0, total: this.list.length });
    return new Promise((done) => {
      board.show({
        title: 'Pattern Day', date: dateOf(day), list: this.list, next: 0, note,
        text: 'On the islands a saint’s day was called a pattern: games from morning to night, and a dance at the end of it. Everyone gets the same island and the same games today.',
        buttons: [{ label: best === null ? 'Begin' : 'Play it again', go: () => done(true) }, { label: 'The story instead', go: () => done(false) }],
      });
    });
  }

  *run(): Scene {
    const { deps, list } = this;
    this.on = even.on = true;
    for (const e of list) {
      e.score = null;
      e.note = '';
    }
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      const { sport } = deps.pastimes.find((p) => p.id === e.id)!;
      let again = true;
      yield* deps.goTo(e.id, e.hour);
      while (again) {
        again = false;
        this.heard = null;
        deps.hold(false);
        sport.begin?.(e.how);
        yield () => !!this.heard || !sport.active;
        const got = this.heard as { score: number; note: string } | null;
        if (got) yield SAVOUR;
        sport.stop();
        yield () => !sport.active;
        deps.hold(true);
        yield 0.7;
        e.score = got ? Math.round(got.score) : 0;
        e.note = got ? got.note : 'Left early';
        const last = i === list.length - 1;
        let pick = '';
        deps.events.emit('pattern:board', { done: i + 1, total: list.length + 1 });
        deps.board.show({
          title: e.name, date: got ? got.note : 'You left before the end', list, next: i + 1, just: i, note: '', text: '',
          buttons: [
            { label: last ? 'How did I do?' : `Next: ${lower(list[i + 1].name)}`, go: () => (pick = 'next') },
            // Only for a game that was walked out of. What's played is played.
            ...(got ? [] : [{ label: 'Go back to it', go: () => (pick = 'again') }]),
          ],
        });
        yield () => pick !== '';
        if (pick === 'again') again = true;
      }
    }
    yield* this.finish();
  }

  private *finish(): Scene {
    const { deps, list } = this;
    const score = total(list);
    const before = bestOf(deps.day);
    const best = keep(deps.day, score);
    const n = running(deps.day);
    let pick = '';
    deps.events.emit('pattern:board', { done: list.length, total: list.length });
    deps.board.show({
      title: `${score} of ${list.length * 100}`, date: dateOf(deps.day), list, next: list.length, text: verdict(score, list.length * 100),
      note: [before === null ? '' : best ? `Better than your ${before} earlier.` : `Your best today is ${before}.`, n > 1 ? `${n} days running.` : '', 'There’s a new one tomorrow.'].join(' ').trim(),
      share: shareText(deps.day, list, deps.link),
      buttons: [{ label: 'Stay on the island', go: () => (pick = 'stay') }, { label: 'Play it again', go: () => (pick = 'again') }],
    });
    yield () => pick !== '';
    if (pick === 'again') {
      yield* this.run();
      return;
    }
    this.on = even.on = false;
    deps.settle();
  }
}

const lower = (s: string): string => s[0].toLowerCase() + s.slice(1);
