/** A call-out on screen: the clock, the three of them and how long they can last, and a line of help. */
import type { Input } from '../core/input';
import { Finish, type Ending } from '../pastime/finish';
import { Nudge } from '../pastime/nudge';
import { clock } from '../race/hud';
import './callout.css';

export type Fate = 'water' | 'aboard' | 'gone';

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private people: HTMLElement[];
  private asked: 'again' | 'leave' | null = null;
  private finish: Finish;
  readonly nudge: Nudge;
  private tags: HTMLElement[];
  /** What the card at the end will say. */
  ending: Ending | null = null;
  private open = false;
  private padB = false;
  private tenths = -1;
  /** The big button was tapped or clicked. */
  pressed = false;
  /** And is still being held. */
  holding = false;

  constructor(parent: HTMLElement, names: string[]) {
    this.root.className = 'callout';
    this.root.innerHTML = /* html */ `
      <p class="o-clock" data-r="clock"></p>
      <ul class="o-people">${names.map((n) => `<li><span>${n}</span><i><b></b></i></li>`).join('')}</ul>
      ${names.map((n) => `<b class="o-tag" aria-hidden="true">${n}</b>`).join('')}
      <p class="o-shout" data-r="shout" aria-live="assertive"></p>
      <div class="o-foot">
        <p class="o-water" data-r="water" hidden><span>Water in the boat</span><i><b></b></i></p>
        <button class="o-reach main" data-r="reach" hidden></button>
        <p class="o-tip" data-r="tip"></p>
      </div>`;
    parent.append(this.root);
    this.finish = new Finish(this.root);
    this.nudge = new Nudge(this.root);
    this.root.querySelector('.o-tip')!.before(this.nudge.root);
    this.root.querySelectorAll<HTMLElement>('[data-r]').forEach((e) => (this.el[e.dataset.r!] = e));
    this.people = [...this.root.querySelectorAll('li')];
    this.tags = [...this.root.querySelectorAll<HTMLElement>('.o-tag')];
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]:not(.finish *)');
      if (b) this.asked = b.dataset.ask as 'again' | 'leave';
    });
    this.el.reach.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.pressed = this.holding = true;
    });
    for (const name of ['pointerup', 'pointercancel', 'blur'] as const) addEventListener(name, this.onUp);
    addEventListener('keydown', this.onKey);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (this.open && e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey) this.asked = 'leave';
  };

  private onUp = (): void => {
    this.holding = false;
  };

  show(on: boolean): void {
    this.open = on;
    this.asked = null;
    this.pressed = this.holding = false;
    this.root.classList.toggle('on', on);
    if (!on) return;
    this.over(false);
    this.shout('');
    this.reach(null);
    this.bail(null);
    this.scene('');
    this.tenths = -1;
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

  /** A name over somebody too small to make out, at `x` and `y` in px. */
  tag(i: number, on: boolean, x: number, y: number): void {
    const e = this.tags[i];
    e.classList.toggle('on', on);
    if (on) e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  /** `full` is how much of it is done, for something that has to be held. */
  reach(html: string | null, full = 0): void {
    const e = this.el.reach;
    e.style.setProperty('--k', full.toFixed(3));
    e.hidden = html === null;
    if (html !== null && e.innerHTML !== html) e.innerHTML = html;
  }

  tip(html: string): void {
    if (this.el.tip.innerHTML !== html) this.el.tip.innerHTML = html;
  }

  /** 0..1 full, or null when she is dry. */
  bail(level: number | null): void {
    this.el.water.hidden = level === null;
    if (level !== null) (this.el.water.lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${level.toFixed(3)})`;
  }

  /** Which of the big moments is on, for the layout. */
  scene(name: string): void {
    this.root.dataset.scene = name;
  }

  shout(text: string): void {
    const e = this.el.shout;
    if (text) e.textContent = text;
    e.classList.toggle('on', !!text);
  }

  over(on: boolean): void {
    this.root.classList.toggle('over', on);
    this.finish.show(on ? this.ending : null);
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    for (const name of ['pointerup', 'pointercancel', 'blur'] as const) removeEventListener(name, this.onUp);
    this.finish.dispose();
    this.root.remove();
  }
}
