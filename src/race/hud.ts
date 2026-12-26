/** The race on screen: place, clock, how far everybody has gone, and the pony's wind. */
import type { Input } from '../core/input';
import { Finish, type Ending } from '../pastime/finish';
import './race.css';

const PLACE = ['1<small>st</small>', '2<small>nd</small>', '3<small>rd</small>', '4<small>th</small>'];
/** The silks, as the riders wear them. The last is hers. */
const SILKS = ['#2f9e57', '#d9423c', '#2f6fb5', '#f2b632'];

export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private dots: HTMLElement[];
  private asked: 'again' | 'leave' | null = null;
  private finish: Finish;
  /** What the card at the end will say. */
  ending: Ending | null = null;
  private onKey: (e: KeyboardEvent) => void;
  private open = false;
  private padB = false;
  private last = { place: -1, tenths: -1, blown: false, tucked: false };

  constructor(parent: HTMLElement) {
    this.root.className = 'race';
    this.root.innerHTML = /* html */ `
      <p class="r-place" data-r="place"></p>
      <p class="r-clock" data-r="clock"></p>
      <p class="r-gap" data-r="gap"></p>
      <div class="r-track" data-r="track" aria-hidden="true">${SILKS.map((c) => `<i style="--c:${c}"></i>`).join('')}<b data-r="wisp" hidden></b></div>
      <p class="r-left" data-r="left" aria-hidden="true"></p>
      <p class="r-shout" data-r="shout" aria-live="assertive"></p>
      <div class="r-foot">
        <p class="r-tip" data-r="tip"></p>
        <div class="r-wind" data-r="wind"><span>Wind</span><div><b data-r="breath"></b></div></div>
      </div>`;
    parent.append(this.root);
    this.finish = new Finish(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-r]').forEach((e) => (this.el[e.dataset.r!] = e));
    this.dots = [...this.el.track.querySelectorAll('i')];
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]:not(.finish *)');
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
    if (on) {
      this.over(false);
      this.shout('');
      this.last.place = this.last.tenths = -1;
    }
  }

  /** What they have chosen since last asked. */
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

  race(place: number, lap: string, time: number, along: readonly number[], wind: number, blown: boolean, tucked: boolean): void {
    const { last, el } = this;
    if (place !== last.place) {
      last.place = place;
      el.place.innerHTML = PLACE[place];
      el.place.classList.toggle('first', place === 0);
    }
    const tenths = Math.floor(time * 10);
    if (tenths !== last.tenths) {
      last.tenths = tenths;
      el.clock.textContent = clock(tenths / 10) + (lap && `  ${lap}`);
    }
    along.forEach((k, i) => (this.dots[i].style.left = `${(Math.min(1, Math.max(0, k)) * 100).toFixed(1)}%`));
    el.breath.style.transform = `scaleX(${wind.toFixed(3)})`;
    if (blown !== last.blown) {
      last.blown = blown;
      el.wind.classList.toggle('blown', blown);
    }
    if (tucked !== last.tucked) {
      last.tucked = tucked;
      el.wind.classList.toggle('tucked', tucked);
      el.wind.firstElementChild!.textContent = tucked ? 'Out of the wind' : 'Wind';
    }
  }

  /** How far on the wisp is, 0..1, or null if there is none. */
  wisp(along: number | null, gap = ''): void {
    const { wisp, gap: e } = this.el;
    wisp.hidden = along === null;
    if (along !== null) wisp.style.left = `${(Math.min(1, along) * 100).toFixed(1)}%`;
    if (e.textContent !== gap) e.textContent = gap;
  }

  /** Lights the round button on a phone, where there is no key to draw. */
  prod(on: boolean): void {
    this.root.classList.toggle('prod', on);
  }

  /** How many metres are left of a close one, or null. */
  left(metres: number | null): void {
    const text = metres === null ? '' : `${metres} m`;
    if (this.el.left.textContent !== text) this.el.left.textContent = text;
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

  /** The end of a race, with what to do next, or null while one is on. */
  over(on: boolean): void {
    this.root.classList.toggle('over', on);
    this.finish.show(on ? this.ending : null);
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.finish.dispose();
    this.root.remove();
  }
}
