/** What is on the screen while the wren boys are out. */
import type * as THREE from 'three';
import type { Device } from '../core/input';
import './wren.css';

/** Seconds of the tune that show ahead of the bush, and behind it. */
const AHEAD = 3.4;
const BEHIND = 0.9;

export class Hud {
  readonly root = document.createElement('div');
  /** The big button is down. */
  held = false;
  private el: Record<string, HTMLElement> = {};
  private picks: HTMLButtonElement[];
  private asks: string[] = [];
  private last: Record<string, string> = {};
  private open = false;
  private paint: CanvasRenderingContext2D;
  private key: (e: KeyboardEvent) => void;
  private wordLeft = 0;
  private over = [0, 0, 0];

  constructor(parent: HTMLElement) {
    this.root.className = 'wren';
    this.root.innerHTML = /* html */ `
      <div class="w-veil" data-w="veil"></div><div class="w-flash" data-w="flash"></div>
      <div class="w-point" data-w="point" hidden></div>
      ${[1, 2, 3].map((n) => `<button class="w-pick" data-ask="${n}" aria-label="Number ${n}" hidden>${n}</button>`).join('')}
      <div class="w-top"><p class="w-title" data-w="title"></p><div class="w-dots" data-w="dots"></div></div>
      <p class="w-word" data-w="word" aria-live="polite"></p>
      <div class="w-foot">
        <p class="w-tip" data-w="tip"></p>
        <canvas class="w-lane" data-w="lane" hidden></canvas>
        <button class="w-hold" data-w="hold" hidden>Hold</button>
        <div class="w-bar" data-w="bar"></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-w]').forEach((e) => (this.el[e.dataset.w!] = e));
    this.picks = [...this.root.querySelectorAll<HTMLButtonElement>('.w-pick')];
    this.paint = (this.el.lane as HTMLCanvasElement).getContext('2d')!;
    const { hold } = this.el;
    const down = (on: boolean) => (e: Event) => {
      e.preventDefault();
      this.held = on;
      hold.classList.toggle('down', on);
    };
    hold.addEventListener('pointerdown', down(true));
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) hold.addEventListener(k, down(false));
    hold.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ask]');
      if (!b) return;
      b.blur();
      this.asks.push(b.dataset.ask!);
    });
    this.key = (e) => {
      if (!this.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyX') this.asks.push('leave');
      const n = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
      if (n) this.asks.push(n[1]);
    };
    addEventListener('keydown', this.key);
  }

  show(on: boolean): void {
    this.open = on;
    this.asks.length = 0;
    this.root.classList.toggle('on', on);
    if (on) return;
    this.busy(false);
    this.word(null);
    this.tip('');
    this.veil(0);
    this.point(null);
    this.lane(null, 0, 0, false);
    this.marks(null);
    this.hold(null);
  }
  /** The game has the screen to itself, rather than a walk between two doors. */
  busy(on: boolean): void {
    this.root.classList.toggle('busy', on);
  }
  ask(): string | undefined {
    return this.asks.shift();
  }
  private html(k: string, t: string): void {
    if (this.last[k] === t) return;
    this.last[k] = t;
    this.el[k].innerHTML = t;
  }
  title(t: string): void {
    this.html('title', t);
  }
  tip(t: string): void {
    this.html('tip', t);
  }
  dots(all: readonly (boolean | null)[]): void {
    this.html('dots', all.map((d) => `<i class="${d === null ? '' : d ? 'good' : 'bad'}"></i>`).join(''));
  }
  word(t: string | null, small = '', seconds = Infinity): void {
    this.el.word.classList.toggle('on', t !== null);
    this.wordLeft = seconds;
    if (t !== null) this.html('word', `${t}${small && `<small>${small}</small>`}`);
  }
  veil(k: number): void {
    this.el.veil.style.opacity = k.toFixed(3);
  }
  flash(k: number): void {
    this.el.flash.style.opacity = k.toFixed(3);
  }
  /** What the big button says on a phone, or null for no button. */
  hold(label: string | null): void {
    this.el.hold.hidden = label === null;
    if (label !== null) this.html('hold', label);
    else this.held = false;
    this.el.hold.classList.toggle('down', this.held);
  }
  bar(device: Device): void {
    const key = device === 'keyboard' ? '<kbd>X</kbd>' : device === 'gamepad' ? '<kbd>B</kbd>' : '';
    this.html('bar', `<button class="small" data-ask="leave">${key}Leave</button>`);
  }
  /** The next door: where it is on screen, held to the edges, or null. */
  point(at: THREE.Vector3 | null): void {
    const { point } = this.el;
    point.hidden = !at;
    if (!at) return;
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    const behind = at.z > 1;
    const x = Math.max(-0.88, Math.min(0.88, behind ? (at.x > 0 ? -1 : 1) : at.x));
    const y = Math.max(-0.55, Math.min(0.75, behind ? -0.4 : at.y));
    point.style.transform = `translate(${((x + 1) * 0.5 * w).toFixed(1)}px, ${((1 - y) * 0.5 * h).toFixed(1)}px)`;
  }
  /** The numbers over three heads, and which is chosen. */
  marks(at: readonly THREE.Vector3[] | null, now = -1): void {
    const wide = this.root.clientWidth;
    if (at) {
      at.forEach((p, i) => (this.over[i] = (Math.max(-0.9, Math.min(0.9, p.x)) + 1) * 0.5 * wide));
      // Never one on top of another: two that would touch move apart.
      for (let n = 0; n < 4; n++)
        for (let i = 0; i < 3; i++)
          for (let k = i + 1; k < 3; k++) {
            const gap = this.over[k] - this.over[i];
            const push = (58 - Math.abs(gap)) / 2;
            if (push <= 0) continue;
            this.over[i] -= gap < 0 ? -push : push;
            this.over[k] += gap < 0 ? -push : push;
          }
    }
    this.picks.forEach((b, i) => {
      b.hidden = !at;
      if (!at) return;
      b.style.transform = `translate(${this.over[i].toFixed(1)}px, ${((1 - Math.min(0.76, at[i].y)) * 0.5 * this.root.clientHeight).toFixed(1)}px)`;
      b.classList.toggle('now', i === now);
    });
  }

  /** The tune as a line to follow. `high` says how high it is so many seconds in; `bush` is where she has it. */
  lane(high: ((t: number) => number) | null, t: number, bush: number, on: boolean, until = Infinity): void {
    const c = this.el.lane as HTMLCanvasElement;
    c.hidden = !high;
    if (!high) return;
    const scale = Math.min(2, devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * scale) || c.height !== Math.round(h * scale)) {
      c.width = Math.round(w * scale);
      c.height = Math.round(h * scale);
    }
    const g = this.paint;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, w, h);
    const X = (s: number) => ((s + BEHIND) / (AHEAD + BEHIND)) * w;
    const Y = (k: number) => h - 20 - k * (h - 40);
    g.lineCap = g.lineJoin = 'round';
    const line = (from: number, to: number, width: number, style: string) => {
      g.beginPath();
      for (let s = from; s <= to; s += 0.06) {
        if (t + s < 0 || t + s > until) continue;
        g.lineTo(X(s), Y(high(t + s)));
      }
      g.lineWidth = width;
      g.strokeStyle = style;
      g.stroke();
    };
    line(-BEHIND, 0, 22, 'rgb(255 190 80 / 0.12)');
    line(0, AHEAD, 26, 'rgb(255 211 106 / 0.24)');
    line(0, AHEAD, 5, '#ffd36a');
    const x = X(0);
    const y = Y(bush);
    g.strokeStyle = 'rgb(255 250 240 / 0.35)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x, h);
    g.lineTo(x, y);
    g.stroke();
    // The bush, with the wren on top.
    if (on) {
      g.fillStyle = 'rgb(255 211 106 / 0.45)';
      g.beginPath();
      g.arc(x, y, 23, 0, 7);
      g.fill();
    }
    g.fillStyle = '#1f7a3c';
    g.beginPath();
    for (let i = 0; i <= 22; i++) {
      const r = i % 2 ? 11.5 : 16.5;
      g.lineTo(x + Math.sin((i / 11) * Math.PI) * r, y + Math.cos((i / 11) * Math.PI) * r);
    }
    g.fill();
    g.fillStyle = '#e2352c';
    for (const [a, b] of [
      [-5, 3],
      [5, 4],
      [0, -4],
      [-3, -9],
      [7, -4],
    ]) {
      g.beginPath();
      g.arc(x + a, y + b, 2.4, 0, 7);
      g.fill();
    }
  }

  update(dt: number): void {
    if (this.wordLeft < Infinity && (this.wordLeft -= dt) <= 0) this.word(null);
  }
  dispose(): void {
    removeEventListener('keydown', this.key);
    this.root.remove();
  }
}
