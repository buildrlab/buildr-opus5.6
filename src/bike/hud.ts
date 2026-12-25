/** The ride on screen: letters in the bag, the clock, how far down she is with the postman's own pace beside her, and when to brake. */
import type { Device, Input } from '../core/input';
import { Cue, type CueState } from '../pastime/cue';
import { Finish, type Ending } from '../pastime/finish';
import { Nudge } from '../pastime/nudge';
import './bike.css';

export const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

const ENVELOPE = '<svg viewBox="0 0 24 17" aria-hidden="true"><path d="M1.5 1.5h21v14h-21z"/><path d="M1.5 2l10.500 8 10.500-8"/></svg>';

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private asked: 'again' | 'leave' | null = null;
  private finish: Finish;
  readonly nudge: Nudge;
  private cue: Cue;
  ending: Ending | null = null;
  private onKey: (e: KeyboardEvent) => void;
  private open = false;
  private padB = false;
  private last = { letters: -1, second: -1, speed: -1, cue: '' };

  constructor(parent: HTMLElement) {
    this.root.className = 'bike';
    this.root.innerHTML = /* html */ `
      <p class="b-letters">${ENVELOPE}<b data-b="letters"></b><span data-b="of"></span></p>
      <p class="b-clock"><b data-b="clock"></b> <span data-b="par"></span></p>
      <div class="b-track" aria-hidden="true"><i class="him" data-b="him"><em>Colm</em></i><i class="her" data-b="her"></i></div>
      <p class="b-shout" data-b="shout" aria-live="assertive"></p>
      <div class="bk-foot"><p class="bk-tip" data-b="tip"></p></div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-b]').forEach((e) => (this.el[e.dataset.b!] = e));
    this.cue = new Cue(this.root.querySelector<HTMLElement>('.bk-foot')!);
    this.finish = new Finish(this.root);
    this.nudge = new Nudge(this.root);
    this.root.querySelector('.bk-tip')!.before(this.nudge.root);
    this.onKey = (e) => {
      if (this.open && e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey) this.asked = 'leave';
    };
    addEventListener('keydown', this.onKey);
  }

  show(on: boolean): void {
    this.open = on;
    this.asked = null;
    this.root.classList.toggle('on', on);
    this.over(false);
    this.shout('');
    this.tip('');
    this.sign('', 'keyboard');
    this.nudge.show('', 'keyboard');
    this.last.letters = this.last.second = -1;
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

  ride(letters: number, all: number, time: number, par: number, her: number, him: number): void {
    const { el, last } = this;
    if (letters !== last.letters) {
      el.letters.textContent = String(letters);
      el.of.textContent = ` of ${all}`;
      if (last.letters > letters) {
        const row = el.letters.parentElement!;
        row.classList.remove('lost');
        void row.offsetWidth;
        row.classList.add('lost');
      }
      last.letters = letters;
    }
    const second = Math.floor(time);
    if (second !== last.second) {
      last.second = second;
      el.clock.textContent = clock(time);
      el.par.textContent = `Colm takes ${clock(par)}`;
    }
    el.her.style.left = `${(her * 100).toFixed(1)}%`;
    el.him.style.left = `${(him * 100).toFixed(1)}%`;
  }

  /** What to do with the brakes, or nothing. */
  sign(state: CueState, device: Device): void {
    this.cue.show(state, device, 'Brake');
  }
  tip(html: string): void {
    if (this.el.tip.innerHTML !== html) this.el.tip.innerHTML = html;
  }
  shout(text: string, small = false): void {
    const e = this.el.shout;
    if (text) e.textContent = text;
    e.classList.toggle('small', small);
    e.classList.toggle('on', !!text);
  }
  over(on: boolean): void {
    this.root.classList.toggle('over', on);
    this.finish.show(on ? this.ending : null);
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.cue.dispose();
    this.finish.dispose();
    this.root.remove();
  }
}
