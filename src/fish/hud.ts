/** Sea fishing on screen: how tight the line is, how far out the fish, and what it turned out to be. */
import type { Input } from '../core/input';
import { bigWord } from '../pastime/word';
import { FISH, type FishId } from './kinds';
import './fish.css';

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private last: Record<string, string> = {};
  private asked: 'again' | 'leave' | null = null;
  private open = false;
  private padB = false;
  private left = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.root.className = 'fish';
    this.root.innerHTML = /* html */ `
      <p class="f-out" data-f="out"></p>
      <p class="f-shout" data-f="shout" aria-live="assertive"></p>
      <div class="f-card" data-f="card"><p class="f-name" data-f="name"></p><p class="f-kg" data-f="kg"></p><p class="f-note" data-f="note"></p></div>
      <div class="f-foot">
        <div class="f-line" data-f="line"><b data-f="fill"></b><i></i></div>
        <p class="f-tip" data-f="tip" role="status"></p>
        <ul class="f-log" data-f="log" aria-label="Caught so far"></ul>
        <div class="f-bar"><button class="main" data-ask="again"></button><button class="small" data-ask="leave"></button></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-f]').forEach((e) => (this.el[e.dataset.f!] = e));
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

  private text(k: string, t: string, html = false): void {
    if (this.last[k] === t) return;
    this.last[k] = t;
    if (html) this.el[k].innerHTML = t;
    else this.el[k].textContent = t;
  }

  out(metres: number | null): void {
    this.text('out', metres === null ? '' : `${Math.max(0, Math.round(metres))} m`);
  }

  /** The bar is the cast while `cast`, and the pull on the line otherwise. Null puts it away. */
  line(k: number | null, cast = false): void {
    const { line, fill } = this.el;
    line.classList.toggle('on', k !== null);
    if (k === null) return;
    line.classList.toggle('cast', cast);
    line.classList.toggle('tight', !cast && k > 0.8);
    fill.style.transform = `scaleX(${Math.min(1, k).toFixed(3)})`;
  }

  /** Lights the round button on a phone, where there is no key to draw. */
  prod(on: boolean): void {
    this.root.classList.toggle('prod', on);
  }

  /** What the round button does just now, on a phone. */
  word(word: string, held = ''): void {
    bigWord(this.root, word, held);
  }

  tip(html: string): void {
    this.text('tip', html, true);
  }

  shout(text: string, hold = 1.6): void {
    if (text) this.el.shout.textContent = text;
    this.el.shout.classList.toggle('on', !!text);
    this.left = hold;
  }

  update(dt: number): void {
    if (this.left > 0 && (this.left -= dt) <= 0) this.shout('', 0);
  }

  card(name: string | null, kg = '', note = ''): void {
    this.el.card.classList.toggle('on', name !== null);
    this.root.classList.toggle('over', name !== null);
    if (name === null) return;
    this.text('name', name);
    this.text('kg', kg);
    this.text('note', note);
  }

  /** The best of each kind so far. */
  log(best: Partial<Record<FishId, number>>): void {
    this.text('log', FISH.filter((f) => f.id !== 'boot').map((f) => (best[f.id] ? `<li class="got">${f.name} <b>${best[f.id]!.toFixed(1)}</b></li>` : '<li>?</li>')).join(''), true);
  }

  keys(device: Input['device']): void {
    const key = (k: string, p: string) => (device === 'keyboard' ? `<kbd>${k}</kbd> ` : device === 'gamepad' ? `<kbd>${p}</kbd> ` : '');
    const [again, leave] = this.root.querySelectorAll<HTMLElement>('[data-ask]');
    const a = `${key('E', 'X')}Cast again`;
    if (again.innerHTML !== a) again.innerHTML = a;
    const l = `${key('X', 'B')}Leave`;
    if (leave.innerHTML !== l) leave.innerHTML = l;
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
