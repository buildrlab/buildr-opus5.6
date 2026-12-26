/** Clock, points, what to do next and the four orders. */
import type { Input } from '../core/input';
import { ASKS } from '../game/shells';
import { Finish, type Ending } from '../pastime/finish';
import type { Order } from './flock';
import { PARTS, type Part } from './score';
import './trial.css';

export type Way = 'left' | 'right' | 'up' | 'down';
export type Ask = Way | 'leave';

const NAMES: Record<Part, string> = { outrun: 'Go round them', lift: 'Start them moving', fetch: 'Through the first gate', drive: 'Through the second gate', pen: 'Into the pen', time: 'Penned' };
const KEYS: Record<Way, string> = { left: 'A', up: 'W', down: 'S', right: 'D' };
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7.5 9h-4.6v9H9.1v-9H4.5Z"/></svg>';

export class Hud {
  private root = document.createElement('div');
  readonly finish: Finish;
  private el: Record<string, HTMLElement> = {};
  private asks: Ask[] = [];
  private open = false;
  private last: Record<string, string> = {};
  private shoutLeft = 0;
  private rested = true;
  private pushed = [0, 0];
  private padB = false;
  private step = -1;
  private onKey: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.root.className = 'trial';
    const button = (w: Way) =>
      `<button class="t-order ${w}" data-ask="${w}" data-t="${w}"><i>${ARROW}</i><b data-t="${w}Name"></b><kbd>${KEYS[w]}</kbd></button>`;
    this.root.innerHTML = /* html */ `
      <div class="t-top"><p class="t-part" data-t="part"></p><p class="t-steps" data-t="steps" aria-hidden="true">${'<i></i>'.repeat(5)}</p><p class="t-clock" data-t="clock"></p><p class="t-points" data-t="points"></p><p class="t-tip" data-t="tip" role="status"></p></div>
      <div class="t-ease" data-t="ease"><span>Fright</span><div><i data-t="fear"></i></div></div>
 <p class="t-tag" data-t="sheep" aria-hidden="true">Sheep</p><p class="t-tag" data-t="dog" aria-hidden="true">Bosun</p><p class="t-tag" data-t="pen" aria-hidden="true">Pen</p>
      <p class="t-shout" data-t="shout" aria-live="assertive"></p>
      <div class="t-foot"><div class="t-orders" data-t="orders">${button('left')}${button('up')}${button('down')}${button('right')}</div>
        <button class="small t-leave" data-ask="leave"><kbd>X</kbd>Leave</button></div>`;
    parent.append(this.root);
    this.finish = new Finish(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-t]').forEach((e) => (this.el[e.dataset.t!] = e));
    this.root.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.t-order');
      if (b) this.asks.push(b.dataset.ask as Way);
    });
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b) return;
      b.blur();
      // A press from the keyboard has no pointer before it.
      if (!b.classList.contains('t-order') || (e as PointerEvent).detail === 0) this.asks.push(b.dataset.ask as Ask);
    });
    this.onKey = (e) => {
      if (this.open && !this.finish.open && !e.repeat && e.code === 'KeyX' && !e.ctrlKey && !e.metaKey) this.asks.push('leave');
    };
    addEventListener('keydown', this.onKey);
    this.text('upName', 'Walk up');
    this.text('downName', 'Lie down');
  }

  show(on: boolean): void {
    this.open = on;
    this.asks.length = 0;
    this.rested = false;
    this.root.classList.toggle('on', on);
    if (on) this.card(null);
  }

  private text(k: string, t: string): void {
    if (this.last[k] === t) return;
    this.last[k] = t;
    this.el[k].textContent = t;
  }

  /** 1 or -1 in the frame that a key or the stick is pushed that way, else 0. */
  private push(axis: 0 | 1, v: number): number {
    const way = Math.abs(v) > 0.6 ? Math.sign(v) : Math.abs(v) < 0.35 ? 0 : this.pushed[axis];
    const news = way !== this.pushed[axis];
    this.pushed[axis] = way;
    return news && this.rested ? way : 0;
  }

  /** The end card is up, and has the buttons. */
  choose(input: Input): 'again' | 'leave' | null {
    const choice = this.finish.ask(input);
    this.asks.length = 0;
    this.rested = false;
    return choice === 'next' ? 'again' : choice;
  }

  /** What has been asked for since last time. The stick or the keys count once for each push. */
  ask(input: Input): Ask | null {
    // Each way on its own, so that rolling from one key to the next loses nothing.
    const { x, y } = input.move;
    const lean = (v: number, other: number) => (Math.abs(v) < Math.abs(other) - 0.05 ? 0 : v);
    const ways = [this.push(0, lean(x, y)), this.push(1, lean(y, x))];
    // A key still held from before the trial is no order.
    if (!x && !y) this.rested = true;
    if (ways[0]) this.asks.push(ways[0] < 0 ? 'left' : 'right');
    if (ways[1]) this.asks.push(ways[1] > 0 ? 'up' : 'down');
    // The big button is a stop whistle.
    if ([input.take('use'), input.take('confirm'), input.take('jump')].some(Boolean)) this.asks.push('down');
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    if (b && !this.padB) this.asks.push('leave');
    this.padB = b;
    return this.asks.shift() ?? null;
  }

  /** `turn` is which way each flank would take him on the screen, radians from straight up. */
  orders(now: Order, left: Order, right: Order, turnLeft: number, turnRight: number, advice: Order | null): void {
    this.text('leftName', left === 'come by' ? 'Come by' : 'Away');
    this.text('rightName', right === 'come by' ? 'Come by' : 'Away');
    const is: Record<Way, boolean> = { left: now === left, right: now === right, up: now === 'walk up', down: now === 'lie down' };
    for (const w of Object.keys(is) as Way[]) this.el[w].classList.toggle('now', is[w]);
    // The one to press next, unless he is at it already.
    const next = !advice || advice === now ? null : advice === left ? 'left' : advice === right ? 'right' : advice === 'walk up' ? 'up' : 'down';
    for (const w of Object.keys(is) as Way[]) this.el[w].classList.toggle('next', w === next);
    const spin = (w: Way, a: number) => {
      const deg = `rotate(${Math.round((a * 180) / Math.PI / 5) * 5}deg)`;
      if (this.last[w] === deg) return;
      this.last[w] = deg;
      (this.el[w].firstElementChild as HTMLElement).style.transform = deg;
    };
    spin('left', turnLeft);
    spin('right', turnRight);
  }

  state(part: Part, left: number, points: number, fear: number): void {
    this.text('part', NAMES[part]);
    const step = PARTS.indexOf(part);
    if (this.step !== step) {
      this.step = step;
      [...this.el.steps.children].forEach((e, i) => (e.className = i < step ? 'done' : i === step ? 'now' : ''));
    }
    const s = Math.ceil(left);
    this.text('clock', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    this.el.clock.classList.toggle('late', left < 20);
    const next = ASKS.trial.at.find((n) => points < n - 0.5);
    this.text('points', next ? `${points} points. Next shell at ${next}` : `${points} points`);
    const f = `scaleX(${(Math.round(fear * 40) / 40).toFixed(3)})`;
    if (this.last.fear !== f) {
      this.last.fear = f;
      this.el.fear.style.transform = f;
      this.el.ease.classList.toggle('hot', fear > 0.5);
    }
  }

  /** A name over something too small to make out, at `x` and `y` in px, or none. */
  tag(k: 'sheep' | 'dog' | 'pen', on: boolean, x: number, y: number): void {
    const e = this.el[k];
    e.classList.toggle('on', on);
    if (on) e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  tip(t: string): void {
    this.text('tip', t);
  }
  say(t: string, good = true, hold = 1.9): void {
    const e = this.el.shout;
    e.textContent = t;
    e.className = `t-shout${good ? '' : ' poor'}`;
    void e.offsetWidth; // starts the animation again
    e.classList.add('on');
    this.shoutLeft = hold;
  }

  /** The card at the end, or null to put it away. */
  card(ending: Ending | null): void {
    this.root.classList.toggle('over', !!ending);
    this.finish.show(ending);
  }

  update(dt: number): void {
    if (this.shoutLeft > 0 && (this.shoutLeft -= dt) <= 0) this.el.shout.classList.remove('on');
  }
  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.finish.dispose();
    this.root.remove();
  }
}
