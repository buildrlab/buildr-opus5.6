/** How a game ends: the result, shells, the best so far, one thing to try, and the way on. The same card and buttons for all of the island's games. */
import type { Device, Input } from '../core/input';
import { even } from '../game/form';
import { worthOf } from '../game/shells';
import { shellRow } from '../ui/shells';
import './pastime.css';

export interface Ending {
  title: string;
  /** The result, large. */
  result: string;
  /** 0 to 3, or left out where there are none. */
  shells?: number;
  /** Such as "Your best yet". */
  best?: string;
  /** One thing to try next time. */
  hint?: string;
  again?: string;
  /** The name of another game to go on to. */
  next?: string;
  /** Text that can be sent to a friend. */
  share?: string;
}
/** On while a game is part of somebody's day in the week: then the way on is the day, and once is enough. */
export const day = { on: false };
export type Choice = 'again' | 'next' | 'leave';

/** The shells for a score out of 100 in one of the games that has three of its own, and what the next would take. */
export function reward(
  id: string,
  score: number,
  all = 'All three shells. There is no more to get out of this one.',
): Pick<Ending, 'shells' | 'hint'> {
  const { shells, next } = worthOf(id, score);
  return { shells, hint: next ? `${shells ? 'Next shell' : 'For a shell'}: ${next[0].toLowerCase()}${next.slice(1)}.` : all };
}

/** Milliseconds without a press before one counts as an answer, and the longest that the card holds out for them. */
const QUIET = 1000;
const LONGEST = 3200;
/** The same for a tap on one of the card's own buttons, which may have come up under a thumb that was still at the game. */
const SETTLE = 700;

const plain = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export class Finish {
  readonly root = document.createElement('div');
  private ending: Ending | null = null;
  private asked: Choice | null = null;
  private device: Device | null = null;
  private padB = true;
  private shownAt = 0;
  private readyAt = 0;
  private tapAt = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.root.className = 'finish';
    this.root.setAttribute('role', 'status');
    parent.append(this.root);
    // The card goes when its game does, however that came about. Left up, it was not seen but still took every tap.
    new MutationObserver(() => {
      if (this.ending && !parent.classList.contains('on')) this.show(null);
    }).observe(parent, { attributes: true, attributeFilter: ['class'] });
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b || !this.ending) return;
      b.blur();
      const now = performance.now();
      if (now < this.tapAt) {
        this.tapAt = Math.min(this.shownAt + LONGEST, now + SETTLE);
        return;
      }
      if (b.dataset.ask === 'share') void this.send(b);
      else this.asked = b.dataset.ask as Choice;
    });
    this.onKey = (e) => {
      if (!this.ending || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyX') this.asked = 'leave';
      if (e.code === 'KeyC' && this.ending.share) void this.send(this.root.querySelector('[data-ask=share]')!);
    };
    addEventListener('keydown', this.onKey);
  }

  get open(): boolean {
    return !!this.ending;
  }

  show(ending: Ending | null): void {
    this.ending = ending;
    this.asked = null;
    this.device = null;
    this.padB = true;
    this.shownAt = performance.now();
    this.readyAt = this.shownAt + QUIET;
    this.tapAt = this.shownAt + SETTLE;
    this.root.classList.toggle('on', !!ending);
  }

  /** What the player chose, asked every frame while it is open. */
  ask(input: Input): Choice | null {
    const { ending } = this;
    if (!ending) return null;
    if (input.device !== this.device) this.draw(ending, (this.device = input.device));
    // Any of these is a yes, whichever the last game used.
    const yes = [input.take('use'), input.take('confirm'), input.take('jump')].some(Boolean);
    const on = input.take('whistle');
    // Whoever was pressing in time to something is still at it when the card comes up. Those presses were for the game just over, and it waits until they stop.
    const now = performance.now();
    const ready = now >= this.readyAt;
    if (!ready && yes) this.readyAt = Math.max(this.readyAt, Math.min(this.shownAt + LONGEST, now + QUIET));
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    if (b && !this.padB) this.asked = 'leave';
    this.padB = b;
    // In a string of games it is not for this card to say what comes next.
    if (even.on) this.asked = this.asked === 'leave' ? 'leave' : null;
    else if (ready && !this.asked) this.asked = day.on ? (yes ? 'leave' : on ? 'again' : null) : on && ending.next ? 'next' : yes ? 'again' : null;
    const { asked } = this;
    this.asked = null;
    return asked;
  }

  private draw(e: Ending, device: Device): void {
    const key = (k: string, p: string) => (device === 'keyboard' ? `<kbd>${k}</kbd>` : device === 'gamepad' && p ? `<kbd>${p}</kbd>` : '');
    this.root.innerHTML = `<h2>${plain(e.title)}</h2>${e.shells === undefined ? '' : shellRow(e.shells)}<p class="f-result">${plain(e.result)}</p>${e.best ? `<p class="f-best">${plain(e.best)}</p>` : ''}${e.hint ? `<p class="f-hint">${plain(e.hint)}</p>` : ''}
      ${even.on ? '' : day.on ? `<div class="f-row"><button class="main" data-ask="leave">${key('E', 'X')}On with the day</button><button data-ask="again">${key('Q', 'Y')}${plain(e.again ?? 'Again')}</button></div>` : `<div class="f-row"><button class="main" data-ask="again">${key('E', 'X')}${plain(e.again ?? 'Again')}</button>${e.next ? `<button data-ask="next">${key('Q', 'Y')}${plain(e.next)}</button>` : ''}${e.share ? `<button data-ask="share">${key('C', '')}Share</button>` : ''}<button data-ask="leave">${key('X', 'B')}Leave</button></div>`}`;
  }

  private async send(button: HTMLElement): Promise<void> {
    const text = this.ending?.share;
    if (!text) return;
    try {
      if (this.device !== 'keyboard' && navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') button.textContent = 'Could not copy';
    }
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
