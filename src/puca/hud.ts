/** The ride on screen: the clock, a row of lights, and when to leap. */
import type { Input } from '../core/input';
import './puca.css';

export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private lamps: HTMLElement[];
  private asked: 'again' | 'leave' | null = null;
  private onKey: (e: KeyboardEvent) => void;
  private open = false;
  private padB = false;
  private tenths = -1;
  private cue = -1;
  private next = -1;
  private shouting = 0;

  constructor(parent: HTMLElement, lights: number) {
    this.root.className = 'puca';
    this.root.innerHTML = /* html */ `
      <p class="p-clock" data-p="clock"></p>
      <p class="p-best" data-p="best"></p>
      <div class="p-lights" data-p="lights" aria-hidden="true">${'<i></i>'.repeat(lights)}</div>
      <p class="p-shout" data-p="shout" aria-live="polite"></p>
      <p class="p-leap" data-p="leap"></p>
      <div class="p-foot">
        <p class="p-tip" data-p="tip"></p>
        <div class="p-bar"><button class="main" data-ask="again"></button><button data-ask="leave"></button></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-p]').forEach((e) => (this.el[e.dataset.p!] = e));
    this.lamps = [...this.el.lights.children] as HTMLElement[];
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
      if (b) this.asked = b.dataset.ask as 'again' | 'leave';
    });
    this.onKey = (e) => {
      if (this.open && e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey) this.asked = 'leave';
    };
    addEventListener('keydown', this.onKey);
  }

  show(on: boolean): void {
    this.open = on;
    this.asked = null;
    this.root.classList.toggle('on', on);
  }

  /** Everything out and the clock at nothing. */
  reset(best: number): void {
    this.over(null);
    this.shout('');
    this.leap(0, 'keyboard');
    this.tenths = this.next = -1;
    this.time(0);
    this.el.best.textContent = best < Infinity ? `Best ${clock(best)}` : '';
    for (const e of this.lamps) e.className = '';
  }

  /** What they have chosen since last asked. */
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

  time(t: number): void {
    const tenths = Math.floor(t * 10);
    if (tenths === this.tenths) return;
    this.tenths = tenths;
    this.el.clock.textContent = clock(tenths / 10);
  }

  light(i: number, how: 'got' | 'clean' | 'lost'): void {
    this.lamps[i].className = how === 'clean' ? 'got clean' : how;
  }
  making(i: number): void {
    if (i === this.next) return;
    this.lamps[this.next]?.classList.remove('near');
    this.lamps[i]?.classList.add('near');
    this.next = i;
  }

  /** 0 nothing to leap, 1 soon, 2 now. */
  leap(cue: 0 | 1 | 2, device: Input['device']): void {
    if (cue === this.cue) return;
    this.cue = cue;
    const e = this.el.leap;
    e.classList.toggle('on', cue > 0);
    e.classList.toggle('now', cue === 2);
    if (cue) e.innerHTML = `${device === 'touch' ? '' : `<kbd>${device === 'gamepad' ? 'A' : 'Space'}</kbd> `}Leap`;
  }

  tip(html: string): void {
    if (this.el.tip.innerHTML !== html) this.el.tip.innerHTML = html;
  }

  shout(text: string, hold = 1.3): void {
    const e = this.el.shout;
    if (text) e.textContent = text;
    e.classList.toggle('on', !!text);
    this.shouting = text ? hold : 0;
  }
  update(dt: number): void {
    if (this.shouting > 0 && (this.shouting -= dt) <= 0) this.shout('');
  }

  /** The end, with what to do next, or null while the ride is on. */
  over(device: Input['device'] | null): void {
    this.root.classList.toggle('over', !!device);
    if (!device) return;
    const key = (k: string, p: string) => (device === 'keyboard' ? `<kbd>${k}</kbd> ` : device === 'gamepad' ? `<kbd>${p}</kbd> ` : '');
    const [again, leave] = this.root.querySelectorAll<HTMLElement>('[data-ask]');
    again.innerHTML = `${key('E', 'X')}Ride again`;
    leave.innerHTML = `${key('X', 'B')}Let it go`;
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
