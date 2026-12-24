/** The long puck on screen: which puck it is, how far there is to go, the wind, and how hard this one will be struck. */
import type { Input } from '../core/input';
import './pocfada.css';

const MOST = 30;

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private marks: HTMLElement[] = [];
  private last: Record<string, string> = {};
  private asked: 'again' | 'leave' | null = null;
  private open = false;
  private padB = false;
  private shoutLeft = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement, flags: number[], sweet: [number, number]) {
    this.root.className = 'pocfada';
    this.root.innerHTML = /* html */ `
      <p class="pf-puck" data-p="puck"></p>
      <p class="pf-best" data-p="best"></p>
      <div class="pf-wind"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18"/><path data-p="vane" d="M20 6l7 12h-4.5v15h-5V18H13Z"/></svg><span data-p="wind"></span></div>
      <div class="pf-way" data-p="way">${flags.map((f) => `<em style="left:${(f * 100).toFixed(1)}%"></em>`).join('')}<b data-p="ball"></b><p class="pf-left" data-p="left"></p></div>
      <p class="pf-flag" data-p="flag"></p>
      <p class="pf-shout" data-p="shout" aria-live="assertive"></p>
      <div class="pf-foot">
        <div class="pf-power" data-p="power"><b data-p="fill"></b><i style="left:${sweet[0] * 100}%;right:${100 - sweet[1] * 100}%"></i><u data-p="notch"></u></div>
        <p class="pf-tip" data-p="tip" role="status"></p>
        <div class="pf-bar"><button class="main" data-ask="again"></button><button class="small" data-ask="leave"></button></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-p]').forEach((e) => (this.el[e.dataset.p!] = e));
    for (let i = 0; i < MOST; i++) {
      const dot = document.createElement('i');
      this.el.way.prepend(dot);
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

  show(on: boolean): void {
    this.open = on;
    this.asked = null;
    this.root.classList.toggle('on', on);
    if (!on) this.shout('', 0);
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

  private text(k: string, t: string): void {
    if (this.last[k] === t) return;
    this.last[k] = t;
    this.el[k].textContent = t;
  }

  state(puck: number, best: string, left: number, along: number): void {
    this.text('puck', puck ? `Puck ${puck}` : '');
    this.text('best', best);
    this.text('left', left > 0 ? `${Math.ceil(left)} m to go` : 'Home');
    this.el.ball.style.left = `${(Math.min(1, Math.max(0, along)) * 100).toFixed(1)}%`;
  }

  /** Where each puck came to rest, 0..1 of the way round. */
  rests(at: readonly number[]): void {
    this.marks.forEach((m, i) => {
      m.hidden = i >= at.length;
      if (!m.hidden) m.style.left = `${(at[i] * 100).toFixed(1)}%`;
    });
  }

  /** `turn` is the wind's way against the way she faces: 0 behind her, positive to the right. */
  wind(speed: number, turn: number): void {
    this.text('wind', speed < 0.5 ? 'calm' : `${Math.round(speed * 3.6)} km/h`);
    this.el.vane.style.transform = `rotate(${Math.round((turn * 180) / Math.PI)}deg)`;
  }

  /** The name over the next flag. x and y are 0..1 of the screen, or null when it is not to be shown. */
  flag(x: number | null, y = 0, text = ''): void {
    const { flag } = this.el;
    flag.classList.toggle('on', x !== null);
    if (x === null) return;
    this.text('flag', text);
    flag.style.left = `${(x * 100).toFixed(2)}%`;
    flag.style.top = `${(y * 100).toFixed(2)}%`;
  }

  /** 0..1, or null to put the bar away. */
  power(k: number | null, sweet = false): void {
    this.el.power.classList.toggle('on', k !== null);
    this.el.power.classList.toggle('sweet', sweet);
    if (k !== null) this.el.fill.style.transform = `scaleX(${k.toFixed(3)})`;
  }

  /** Where on the bar to let go to reach the flag, or null for as hard as she can. */
  notch(k: number | null): void {
    this.el.notch.hidden = k === null;
    this.el.power.classList.toggle('near', k !== null);
    if (k !== null) this.el.notch.style.left = `${(k * 100).toFixed(1)}%`;
  }

  tip(html: string): void {
    if (this.last.tip === html) return;
    this.last.tip = html;
    this.el.tip.innerHTML = html;
  }

  /** Anything after a new line goes underneath, smaller. */
  shout(text: string, hold = 1.8): void {
    if (text) {
      const [head, under] = text.split('\n');
      this.el.shout.textContent = head;
      if (under) this.el.shout.append(Object.assign(document.createElement('small'), { textContent: under }));
    }
    this.el.shout.classList.toggle('on', !!text);
    this.shoutLeft = hold;
  }

  update(dt: number): void {
    if (this.shoutLeft > 0 && (this.shoutLeft -= dt) <= 0) this.shout('', 0);
  }

  over(on: boolean, device: Input['device']): void {
    this.root.classList.toggle('over', on);
    const key = (k: string, p: string) => (device === 'keyboard' ? `<kbd>${k}</kbd> ` : device === 'gamepad' ? `<kbd>${p}</kbd> ` : '');
    const bar = `${device}`;
    if (this.last.bar === bar) return;
    this.last.bar = bar;
    const [again, leave] = this.root.querySelectorAll<HTMLElement>('[data-ask]');
    again.innerHTML = `${key('E', 'X')}Go round again`;
    leave.innerHTML = `${key('X', 'B')}Leave`;
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
