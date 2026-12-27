/** The steps on screen: they come down the lane, and each lands as it reaches the ring. */
import type { GuestKind } from '../audio/guest';
import type { Device, Input } from '../core/input';
import { Finish, type Choice, type Ending } from '../pastime/finish';
import './dance.css';
import type { Call, Grade, Step } from './steps';

export type Ask = GuestKind | 'leave';
export const TUNES: readonly GuestKind[] = ['reel', 'jig', 'polka', 'hornpipe'];
export const NAMES: Record<GuestKind, string> = { reel: 'Reel', jig: 'Jig', polka: 'Polka', hornpipe: 'Hornpipe' };
const KEYS: Record<string, Step> = { KeyA: 1, ArrowLeft: 1, KeyD: 2, ArrowRight: 2, KeyW: 3, ArrowUp: 3, KeyS: 4, ArrowDown: 4 };
const TURN: Record<Step, number> = { 1: -90, 2: 90, 3: 0, 4: 180 };
const arrow = (s: Step): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path transform="rotate(${TURN[s]} 12 12)" d="M12 2l8.5 10h-5.2v10H8.7V12H3.5Z"/></svg>`;
const NOTES = 14;
/** Seconds from the end of the lane to the ring. */
const AHEAD = 2.3;

export class Hud {
  readonly root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private notes: { el: HTMLElement; call: Call | null; step: number }[] = [];
  private asks: Ask[] = [];
  private open = false;
  private flash = 0;
  private last: Record<string, string> = {};
  private off: (() => void)[] = [];
  private width = 700;
  private ring = 74;
  private finish: Finish;

  /** `hit` is called the moment a key, button or finger goes down, with when that was. */
  constructor(parent: HTMLElement, private hit: (step: Step | 0, when: number) => void) {
    const pad = (s: Step, name: string) => `<button class="s-pad k${s}" data-step="${s}" aria-label="${name}">${arrow(s)}</button>`;
    this.root.className = 'step';
    this.root.innerHTML = /* html */ `
      <div class="s-top"><p class="s-title" data-s="title"></p><p class="s-run" data-s="run"></p></div>
      <p class="s-word" data-s="word" aria-live="polite"></p>
      <div class="s-foot">
        <p class="s-tip" data-s="tip"></p>
        <div class="s-lane" data-s="lane"><div class="s-ring" data-s="ring"></div></div>
        <div class="s-pads"><div>${pad(3, 'Up')}${pad(1, 'Left foot')}</div><div>${pad(4, 'Stamp')}${pad(2, 'Right foot')}</div></div>
        <div class="s-bar" data-s="bar"></div>
      </div>`;
    parent.append(this.root);
    this.finish = new Finish(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-s]').forEach((e) => (this.el[e.dataset.s!] = e));
    for (let i = 0; i < NOTES; i++) {
      const el = document.createElement('div');
      el.className = 's-note';
      el.hidden = true;
      this.el.lane.append(el);
      this.notes.push({ el, call: null, step: 0 });
    }
    for (const b of this.root.querySelectorAll<HTMLElement>('.s-pad')) {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.hit(Number(b.dataset.step) as Step, e.timeStamp);
      });
      b.addEventListener('click', (e) => e.detail === 0 && this.hit(Number(b.dataset.step) as Step, e.timeStamp));
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.el.lane.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.hit(0, e.timeStamp);
    });
    this.el.bar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur();
      this.asks.push(b.dataset.ask as Ask);
    });
    const key = (e: KeyboardEvent) => {
      if (!this.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = KEYS[e.code];
      // The card has its own keys.
      if (this.finish.open) return;
      if (step) {
        e.preventDefault();
        return this.hit(step, e.timeStamp);
      }
      if (e.code === 'Space' || e.code === 'KeyE') {
        e.preventDefault();
        return this.hit(0, e.timeStamp);
      }
      if (e.code === 'KeyX') this.asks.push('leave');
      else if (/^Digit[1-4]$/.test(e.code)) this.asks.push(TUNES[Number(e.code[5]) - 1]);
    };
    addEventListener('keydown', key, true);
    this.off.push(() => removeEventListener('keydown', key, true));
  }

  show(on: boolean): void {
    this.open = on;
    this.over(null);
    this.asks.length = 0;
    this.root.classList.toggle('on', on);
    this.clear();
    if (on) this.measure();
  }

  private measure(): void {
    this.width = this.el.lane.clientWidth || 700;
    this.ring = this.el.ring.offsetLeft + this.el.ring.offsetWidth / 2 + parseFloat(getComputedStyle(this.el.ring).marginLeft) * -0;
  }

  ask(): Ask | undefined {
    return this.asks.shift();
  }

  over(ending: Ending | null): void {
    this.root.classList.toggle('over', !!ending);
    this.finish.show(ending);
  }

  /** What was chosen on the card. */
  chosen(input: Input): Choice | null {
    return this.finish.ask(input);
  }

  private clear(): void {
    for (const n of this.notes) {
      n.el.hidden = true;
      n.call = null;
    }
  }

  /** Moves every step down the lane. `units` is where the tune is, and `second` the seconds in a unit. */
  lane(calls: readonly Call[], units: number, second: number, beat: number): void {
    const reach = this.width - this.ring + 40;
    let i = 0;
    for (let c = calls.length - 1; c >= 0 && i < NOTES; c--) {
      const call = calls[c];
      const left = (call.at - units) * second;
      if (left > AHEAD) continue;
      if (left < -0.5) break;
      if (call.done && call.done !== 'miss') continue;
      const n = this.notes[i++];
      if (n.step !== call.step) {
        n.step = call.step;
        n.el.innerHTML = arrow(call.step);
      }
      n.el.className = `s-note k${call.step}${call.done === 'miss' ? ' miss' : ''}`;
      n.el.hidden = false;
      n.el.style.transform = `translateX(${(this.ring + (left / AHEAD) * reach).toFixed(1)}px)`;
    }
    for (; i < NOTES; i++) this.notes[i].el.hidden = true;
    this.el.ring.style.setProperty('--beat', beat.toFixed(2));
  }

  /** In the thick of it there are only the steps to press. */
  busy(on: boolean): void {
    this.root.classList.toggle('busy', on);
  }

  hitting(grade: Grade): void {
    this.el.ring.className = `s-ring ${grade}`;
    this.flash = 0.16;
  }

  private text(k: string, t: string, html = false): void {
    if (this.last[k] === t) return;
    this.last[k] = t;
    if (html) this.el[k].innerHTML = t;
    else this.el[k].textContent = t;
  }
  title(t: string): void { this.text('title', t); }
  run(n: number): void { this.text('run', n >= 8 ? `${n} steps in a row` : ''); }
  tip(html: string): void { this.text('tip', html, true); }
  word(text: string | null, small = ''): void {
    this.el.word.classList.toggle('on', text !== null);
    if (text !== null) this.el.word.innerHTML = `${text}${small && `<small>${small}</small>`}`;
  }

  buttons(kind: GuestKind, device: Device): void {
    const key = (k: string) => (device === 'keyboard' ? `<kbd>${k}</kbd>` : '');
    this.text('bar', `${TUNES.map((t, i) => `<button class="small${t === kind ? ' now' : ''}" data-ask="${t}">${key(String(i + 1))}${NAMES[t]}</button>`).join('')}<button class="small" data-ask="leave">${device === 'gamepad' ? '<kbd>B</kbd>' : key('X')}Leave</button>`, true);
  }

  update(dt: number): void {
    if (this.flash > 0 && (this.flash -= dt) <= 0) this.el.ring.className = 's-ring';
    if (this.el.lane.clientWidth !== this.width) this.measure();
  }

  dispose(): void {
    this.off.forEach((f) => f());
    this.finish.dispose();
    this.root.remove();
  }
}
