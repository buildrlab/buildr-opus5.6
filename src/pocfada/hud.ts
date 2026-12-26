/** The long puck on screen: which puck it is, how far there is to go, the wind, and how hard this one will be struck. */
import { bigWord } from '../pastime/word';
import type { Input } from '../core/input';
import { Cue } from '../pastime/cue';
import './pocfada.css';

const MOST = 30;

export class Hud {
  readonly root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private marks: HTMLElement[] = [];
  private last: Record<string, string> = {};
  private asked: 'leave' | null = null;
  readonly cue: Cue;
  private open = false;
  private padB = false;
  private shoutLeft = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement, flags: number[]) {
    this.root.className = 'pocfada';
    this.root.innerHTML = /* html */ `
      <p class="pf-puck" data-p="puck"></p>
      <p class="pf-best" data-p="best"></p>
      <div class="pf-wind"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18"/><path data-p="vane" d="M20 6l7 12h-4.5v15h-5V18H13Z"/></svg><span data-p="wind"></span></div>
      <div class="pf-way" data-p="way">${flags.map((f) => `<em style="left:${(f * 100).toFixed(1)}%"></em>`).join('')}<b data-p="ball"></b><p class="pf-left" data-p="left"></p></div>
      <p class="pf-flag" data-p="flag"></p>
      <p class="pf-shout" data-p="shout" aria-live="assertive"></p>
      <div class="pf-foot">
        <div class="pf-power" data-p="power"><i data-p="zone"></i><b data-p="fill"></b></div>
        <p class="pf-tip" data-p="tip" role="status"></p>
        <div class="pf-bar"><button class="small" data-ask="leave"></button></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-p]').forEach((e) => (this.el[e.dataset.p!] = e));
    this.cue = new Cue(this.root.querySelector('.pf-foot')!);
    this.el.power.before(this.cue.root);
    for (let i = 0; i < MOST; i++) {
      const dot = document.createElement('i');
      this.el.way.prepend(dot);
      this.marks.push(dot);
    }
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
      if (!b) return;
      b.blur();
      this.asked = b.dataset.ask as 'leave';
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
    bigWord(this.root, on ? 'Puck' : '', on ? 'hold' : '');
    if (!on) this.shout('', 0);
  }

  ask(): 'leave' | null {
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

  /** How hard, 0..1, or null to put the bar away. */
  power(k: number | null): void {
    this.el.power.classList.toggle('on', k !== null);
    if (k !== null) this.el.fill.style.left = `${(k * 100).toFixed(1)}%`;
  }

  /** The stretch of the bar to let go in. */
  zone([from, to]: readonly [number, number]): void {
    const { zone } = this.el;
    zone.style.left = `${(from * 100).toFixed(1)}%`;
    zone.style.right = `${(100 - to * 100).toFixed(1)}%`;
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

  bar(device: Input['device']): void {
    if (this.last.bar === device) return;
    this.last.bar = device;
    this.root.querySelector('[data-ask]')!.innerHTML =
      `${device === 'keyboard' ? '<kbd>X</kbd> ' : device === 'gamepad' ? '<kbd>B</kbd> ' : ''}Leave`;
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.cue.dispose();
    this.root.remove();
  }
}
