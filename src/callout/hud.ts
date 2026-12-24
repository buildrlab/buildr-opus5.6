/** A call-out on screen: the clock, the three of them and how long they can last, and a line of help. */
import type { Input } from '../core/input';
import { clock } from '../race/hud';
import './callout.css';

export type Fate = 'water' | 'aboard' | 'gone';

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private people: HTMLElement[];
  private asked: 'again' | 'leave' | null = null;
  private open = false;
  private padB = false;
  private tenths = -1;
  /** The big button was tapped or clicked. */
  pressed = false;

  constructor(parent: HTMLElement, names: string[]) {
    this.root.className = 'callout';
    this.root.innerHTML = /* html */ `
      <p class="o-clock" data-r="clock"></p>
      <ul class="o-people">${names.map((n) => `<li><span>${n}</span><i><b></b></i></li>`).join('')}</ul>
      <p class="o-shout" data-r="shout" aria-live="assertive"></p>
      <div class="o-foot">
        <button class="o-reach main" data-r="reach" hidden></button>
        <p class="o-tip" data-r="tip"></p>
        <div class="o-bar"><button class="main" data-ask="again"></button><button data-ask="leave"></button></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-r]').forEach((e) => (this.el[e.dataset.r!] = e));
    this.people = [...this.root.querySelectorAll('li')];
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
      if (b) this.asked = b.dataset.ask as 'again' | 'leave';
    });
    this.el.reach.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.pressed = true;
    });
    addEventListener('keydown', this.onKey);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (this.open && e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey) this.asked = 'leave';
  };

  show(on: boolean): void {
    this.open = on;
    this.asked = null;
    this.pressed = false;
    this.root.classList.toggle('on', on);
    if (!on) return;
    this.over(null);
    this.shout('');
    this.reach(null);
    this.tenths = -1;
  }

  ask(input: Input, over: boolean): 'again' | 'leave' | null {
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    if (b && !this.padB) this.asked = 'leave';
    this.padB = b;
    if (over && (input.take('use') || input.take('confirm'))) this.asked = 'again';
    const { asked } = this;
    this.asked = null;
    return asked;
  }

  time(seconds: number): void {
    const tenths = Math.floor(seconds * 10);
    if (tenths === this.tenths) return;
    this.tenths = tenths;
    this.el.clock.textContent = clock(tenths / 10);
  }

  /** `left` 1..0 of their strength. */
  person(i: number, fate: Fate, left: number): void {
    const e = this.people[i];
    if (e.dataset.fate !== fate) e.dataset.fate = fate;
    e.classList.toggle('weak', fate === 'water' && left < 0.3);
    (e.lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${(fate === 'aboard' ? 1 : left).toFixed(3)})`;
  }

  reach(html: string | null): void {
    const e = this.el.reach;
    e.hidden = html === null;
    if (html !== null && e.innerHTML !== html) e.innerHTML = html;
  }

  tip(html: string): void {
    if (this.el.tip.innerHTML !== html) this.el.tip.innerHTML = html;
  }

  shout(text: string): void {
    const e = this.el.shout;
    if (text) e.textContent = text;
    e.classList.toggle('on', !!text);
  }

  over(device: Input['device'] | null): void {
    this.root.classList.toggle('over', !!device);
    if (!device) return;
    const key = (k: string, p: string) => (device === 'keyboard' ? `<kbd>${k}</kbd> ` : device === 'gamepad' ? `<kbd>${p}</kbd> ` : '');
    const [again, leave] = this.root.querySelectorAll<HTMLElement>('[data-ask]');
    again.innerHTML = `${key('E', 'X')}Another call`;
    leave.innerHTML = `${key('X', 'B')}Back to the pier`;
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
