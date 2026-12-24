/** All there is to play on the pitch, on one card: football or hurling, what each is about, and the shells so far. */
import type { Device, Input } from '../core/input';
import { shellRow } from '../ui/shells';
import { DRILLS } from './drills';
import type { Sport } from './play';
import { TODAY } from './today';
import type { Way } from './way';

export interface Pick {
  sport: Sport;
  drill: number;
}

export class Games {
  readonly root = document.createElement('div');
  open = false;
  private at: Pick = { sport: 'football', drill: 0 };
  private asked: Pick | 'close' | null = null;
  private device: Device = 'keyboard';
  private pushed = [0, 0];
  private padB = true;
  private onKey: (e: KeyboardEvent) => void;

  constructor(
    parent: HTMLElement,
    private way: Way,
  ) {
    this.root.className = 'g-games';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Choose a game');
    parent.append(this.root);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b) return;
      if (b.dataset.sport) {
        this.at = { sport: b.dataset.sport as Sport, drill: 0 };
        this.draw();
      } else this.asked = b.dataset.drill ? { sport: this.at.sport, drill: Number(b.dataset.drill) } : 'close';
    });
    this.onKey = (e) => {
      if (!this.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyX') this.asked = 'close';
      const n = /^Digit([1-9])$/.exec(e.code);
      if (n && Number(n[1]) <= this.length) this.asked = { sport: this.at.sport, drill: Number(n[1]) - 1 };
    };
    addEventListener('keydown', this.onKey);
  }

  private get length(): number {
    return DRILLS[this.at.sport].length + 1;
  }

  show(now: Pick | null, device: Device = this.device): void {
    this.open = !!now;
    this.asked = null;
    this.padB = true;
    // A key still held from the game does not choose anything.
    this.pushed = [2, 2];
    this.root.classList.toggle('on', this.open);
    if (!now) return;
    this.at = { ...now };
    this.device = device;
    this.draw();
  }

  /** 1 or -1 in the frame a key or the stick is pushed that way. */
  private push(axis: 0 | 1, v: number): number {
    const way = Math.abs(v) > 0.6 ? Math.sign(v) : Math.abs(v) < 0.35 ? 0 : this.pushed[axis];
    const news = way !== this.pushed[axis] && this.pushed[axis] !== 2;
    if (way === 0 || news) this.pushed[axis] = way;
    return news ? way : 0;
  }

  ask(input: Input): Pick | 'close' | null {
    if (input.device !== this.device) {
      this.device = input.device;
      this.draw();
    }
    const over = this.push(0, input.move.x);
    const down = -this.push(1, input.move.y);
    if (over) {
      const sport = this.at.sport === 'football' ? 'hurling' : 'football';
      this.at = { sport, drill: Math.min(this.at.drill, DRILLS[sport].length) };
    }
    if (down) this.at.drill = (this.at.drill + down + this.length) % this.length;
    if (over || down) this.draw();
    const yes = [input.take('use'), input.take('confirm'), input.take('jump')].some(Boolean);
    if (yes) this.asked ??= { ...this.at };
    if (input.take('whistle')) this.asked = 'close';
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    if (b && !this.padB) this.asked = 'close';
    this.padB = b;
    const { asked } = this;
    this.asked = null;
    return asked;
  }

  private draw(): void {
    const { at, way, device } = this;
    const key = (k: string, p = '') => (device === 'keyboard' ? `<kbd>${k}</kbd>` : device === 'gamepad' && p ? `<kbd>${p}</kbd>` : '');
    const tab = (s: Sport, name: string) =>
      `<button data-sport="${s}" class="${at.sport === s ? 'now' : ''}" aria-pressed="${at.sport === s}">${name}</button>`;
    const row = (id: string, name: string, brief: string, i: number) =>
      `<button data-drill="${i}" class="g-row${i === at.drill ? ' now' : ''}"><b>${name}</b>${shellRow(way.shells(id))}<small>${brief}</small></button>`;
    this.root.innerHTML = `<div class="g-tabs">${tab('football', 'Football')}${tab('hurling', 'Hurling')}</div>
      <div class="g-list">${DRILLS[at.sport].map((d, i) => row(d.id, d.name, d.brief, i)).join('')}${row('ten', TODAY, 'The same ten balls for everyone today', this.length - 1)}</div>
      <button class="small" data-close>${key('X', 'B')}Back</button>`;
    this.root.querySelector('.g-row.now')?.scrollIntoView({ block: 'nearest' });
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
