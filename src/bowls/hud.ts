/** Road bowling on screen: which throw it is, how much road is left, and how hard this one will go. */
import { bigWord } from '../pastime/word';
import type { Input } from '../core/input';
import { Finish, type Ending } from '../pastime/finish';
import './bowls.css';

const MOST = 24;

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private marks: HTMLElement[] = [];
  private last: Record<string, string> = {};
  private asked: 'again' | 'leave' | null = null;
  private finish: Finish;
  private open = false;
  private padB = false;
  private shoutLeft = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.root.className = 'bowls';
    this.root.innerHTML = /* html */ `
      <p class="bw-throw" data-b="throw"></p>
      <p class="bw-best" data-b="best"></p>
      <div class="bw-road" data-b="road"><u data-b="rival" title="The postman"></u><b data-b="ball"></b><p class="bw-left" data-b="left"></p></div>
      <p class="bw-shout" data-b="shout" aria-live="assertive"></p>
      <div class="bw-foot">
        <div class="bw-power" data-b="power"><b data-b="fill"></b></div>
        <p class="bw-tip" data-b="tip" role="status"></p>
      </div>`;
    parent.append(this.root);
    this.finish = new Finish(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-b]').forEach((e) => (this.el[e.dataset.b!] = e));
    for (let i = 0; i < MOST; i++) {
      const dot = document.createElement('i');
      this.el.road.prepend(dot);
      this.marks.push(dot);
    }
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
      if (!b) return;
      b.blur();
      this.asked = b.dataset.ask as 'again' | 'leave';
    });
    this.onKey = (e) => {
      if (this.open && e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey) this.asked = 'leave';
    };
    addEventListener('keydown', this.onKey);
  }

  /** What is written on the big button. */
  word(word: string, held = ''): void {
    bigWord(this.root, word, held);
  }
  show(on: boolean): void {
    this.open = on;
    this.asked = null;
    this.root.classList.toggle('on', on);
    bigWord(this.root, on ? 'Throw' : '', on ? 'hold' : '');
    if (!on) this.shout('', 0);
  }

  ask(input: Input): 'again' | 'leave' | null {
    if (this.finish.open) return this.finish.ask(input) as 'again' | 'leave' | null;
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    if (b && !this.padB) this.asked = 'leave';
    this.padB = b;
    const { asked } = this;
    this.asked = null;
    return asked;
  }

  private text(k: string, t: string): void {
    if (this.last[k] === t) return;
    this.last[k] = t;
    this.el[k].textContent = t;
  }

  state(throws: number, best: string, left: number, along: number): void {
    this.text('throw', throws ? `Throw ${throws}` : '');
    this.text('best', best);
    this.text('left', left > 0 ? `${Math.ceil(left)} m to go` : 'Home');
    this.el.ball.style.left = `${(Math.min(1, Math.max(0, along)) * 100).toFixed(1)}%`;
  }

  /** Where each throw came to rest, 0..1 along the road. */
  rests(at: readonly number[]): void {
    this.marks.forEach((m, i) => {
      m.hidden = i >= at.length;
      if (!m.hidden) m.style.left = `${(at[i] * 100).toFixed(1)}%`;
    });
  }

  /** Where the postman was after this many. */
  rival(at: number): void {
    this.el.rival.style.left = `${(at * 100).toFixed(1)}%`;
  }

  /** 0..1, or null to put the bar away. */
  power(k: number | null): void {
    this.el.power.classList.toggle('on', k !== null);
    if (k !== null) this.el.fill.style.transform = `scaleX(${k.toFixed(3)})`;
  }

  /** Lights the round button on a phone, where there is no key to draw. */
  prod(on: boolean): void {
    this.root.classList.toggle('prod', on);
  }

  tip(html: string): void {
    if (this.last.tip === html) return;
    this.last.tip = html;
    this.el.tip.innerHTML = html;
  }

  shout(text: string, hold = 1.8): void {
    if (text) this.el.shout.textContent = text;
    this.el.shout.classList.toggle('on', !!text);
    this.shoutLeft = hold;
  }

  update(dt: number): void {
    if (this.shoutLeft > 0 && (this.shoutLeft -= dt) <= 0) this.shout('', 0);
  }

  /** The end of the road, or null while still on it. */
  over(ending: Ending | null): void {
    this.root.classList.toggle('over', !!ending);
    this.finish.show(ending);
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.finish.dispose();
    this.root.remove();
  }
}
