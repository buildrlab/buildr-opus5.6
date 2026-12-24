/** The currach race on screen: place, clock, how far everybody has gone, and a ring that closes on the moment to pull. */
import type { Input } from '../core/input';
import './row.css';

const PLACE = ['1<small>st</small>', '2<small>nd</small>', '3<small>rd</small>'];
/** The gunwales' colours. The last is hers. */
const BOATS = ['#2f9e57', '#d9423c', '#f2b632'];

export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private dots: HTMLElement[];
  private asked: 'again' | 'leave' | null = null;
  private open = false;
  private padB = false;
  private last = { place: -1, tenths: -1 };
  private said = 0;
  /** The ring itself was pressed, by finger or mouse. */
  pressed = false;

  constructor(parent: HTMLElement) {
    this.root.className = 'rowing';
    this.root.innerHTML = /* html */ `
      <p class="w-place" data-r="place"></p>
      <p class="w-clock" data-r="clock"></p>
      <p class="w-gap" data-r="gap"></p>
      <div class="w-track" data-r="track" aria-hidden="true">${BOATS.map((c) => `<i style="--c:${c}"></i>`).join('')}<b data-r="wisp" hidden></b></div>
      <p class="w-shout" data-r="shout" aria-live="assertive"></p>
      <button class="w-ring" data-r="ring" aria-label="Pull"><i data-r="closing"></i><b data-r="word"></b></button>
      <div class="w-foot">
        <p class="w-tip" data-r="tip"></p>
        <div class="w-bar"><button class="main" data-ask="again"></button><button data-ask="leave"></button></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-r]').forEach((e) => (this.el[e.dataset.r!] = e));
    this.dots = [...this.el.track.querySelectorAll('i')];
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
      if (b) this.asked = b.dataset.ask as 'again' | 'leave';
    });
    this.el.ring.addEventListener('pointerdown', (e) => {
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
    this.last.place = this.last.tenths = -1;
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

  race(place: number, time: number, along: readonly number[]): void {
    const { last, el } = this;
    if (place !== last.place) {
      last.place = place;
      el.place.innerHTML = PLACE[place];
      el.place.classList.toggle('first', place === 0);
    }
    const tenths = Math.floor(time * 10);
    if (tenths !== last.tenths) {
      last.tenths = tenths;
      el.clock.textContent = clock(tenths / 10);
    }
    along.forEach((k, i) => (this.dots[i].style.left = `${(Math.min(1, Math.max(0, k)) * 100).toFixed(1)}%`));
  }

  /** `left` is how much of the wait for the next catch is still to come, 1..0. */
  ring(dt: number, left: number, on: boolean): void {
    const { closing, ring, word } = this.el;
    ring.classList.toggle('live', on);
    closing.style.transform = `scale(${(1 + left * 1.7).toFixed(3)})`;
    closing.style.opacity = on ? String(Math.min(1, (1 - left) * 1.6).toFixed(2)) : '0';
    if (this.said > 0 && (this.said -= dt) <= 0) word.className = '';
  }

  /** What came of the last press. */
  stroke(text: string, kind: 'clean' | 'fair' | 'crab'): void {
    const { word, ring } = this.el;
    word.textContent = text;
    word.className = `on ${kind}`;
    this.said = 0.7;
    ring.classList.remove('hit', 'miss');
    void ring.offsetWidth; // starts the pulse again
    ring.classList.add(kind === 'crab' ? 'miss' : 'hit');
  }

  /** How far on the wisp is, 0..1, or null if there is none. */
  wisp(along: number | null, gap = ''): void {
    const { wisp, gap: e } = this.el;
    wisp.hidden = along === null;
    if (along !== null) wisp.style.left = `${(Math.min(1, along) * 100).toFixed(1)}%`;
    if (e.textContent !== gap) e.textContent = gap;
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
    again.innerHTML = `${key('E', 'X')}Row again`;
    leave.innerHTML = `${key('X', 'B')}Back to the pier`;
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
