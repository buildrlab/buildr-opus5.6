/** Score, wind, power and the choice of drill, on screen. */
import { bigWord } from '../pastime/word';
import type { Input } from '../core/input';
import { Cue } from '../pastime/cue';
import { shellRow } from '../ui/shells';
import './gaa.css';
import type { Stray } from './astray';
import type { Result, Tally } from './score';

export type HudAsk = 'games' | 'leave';

const SHOUT: Record<Result, string> = {
  goal: 'Goal!\n3 points', point: 'Over the bar\n1 point', two: 'Two points!\nFrom outside the arc', wide: 'Wide', short: 'Dropped short', saved: 'Saved by Bosun', post: 'Off the post',
};

/** Goals, a dash and points, as every scoreboard in the country has it, with what they come to for those who are new to it. */
const tally = (t: Tally) => `${t.goals}-${String(t.points).padStart(2, '0')}${t.goals ? `<small>${t.goals * 3 + t.points}</small>` : ''}`;

export class Hud {
  readonly root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private asks: HudAsk[] = [];
  private onKey: (e: KeyboardEvent) => void;
  private shoutLeft = 0;
  private padB = false;
  private last = { power: -1, wind: '', tip: '', score: '', bar: '', paint: '', goal: '', point: 0 };
  readonly cue: Cue;

  constructor(parent: HTMLElement) {
    this.root.className = 'gaa';
    this.root.innerHTML = /* html */ `
      <div class="g-top">
        <p class="g-title" data-g="title"></p>
        <p class="g-score" data-g="score" role="status"></p>
        <p class="g-dots" data-g="dots" aria-hidden="true"></p>
        <p class="g-goal" data-g="goal"></p>
      </div>
      <div class="g-wind" data-g="wind"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18"/><path data-g="vane" d="M20 6l7 12h-4.5v15h-5V18H13Z"/></svg><span data-g="windText"></span></div>
      <p class="g-shout" data-g="shout" aria-live="assertive"></p>
      <div class="g-again"><i></i><p><b data-g="whose"></b><span data-g="stands"></span></p></div>
      <p class="g-point" data-g="point" aria-hidden="true"><svg viewBox="0 0 60 60"><path d="M30 4l24 26H40v26H20V30H6Z"/></svg></p>
      <p class="g-stray" data-g="stray"><svg viewBox="0 0 60 60" aria-hidden="true"><path data-g="strayWay" d="M30 4l24 26H40v26H20V30H6Z"/></svg><b data-g="strayText"></b></p>
      <button class="g-tap" data-g="tap" type="button">Solo</button>
      <div class="g-foot">
        <p class="g-tip" data-g="tip"></p>
        <div class="g-meter" data-g="meter"><i data-g="power"></i></div>
        <div class="g-bar" data-g="bar"></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-g]').forEach((e) => (this.el[e.dataset.g!] = e));
    this.cue = new Cue(this.root.querySelector('.g-foot')!);
    this.el.meter.before(this.cue.root);
    this.el.bar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur();
      this.asks.push(b.dataset.ask as HudAsk);
    });
    this.el.tap.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.tapped = true;
    });
    addEventListener('pointerdown', this.onTouch, { capture: true, passive: true });
    this.onKey = (e) => {
      if (!this.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!/^(Arrow|Key[WASD]$|Shift|Escape)/.test(e.code)) this.any = true;
      if (e.code === 'KeyX') this.asks.push('leave');
    };
    addEventListener('keydown', this.onKey);
  }

  open = false;
  show(on: boolean): void {
    this.open = on;
    this.asks.length = 0;
    this.root.classList.toggle('on', on);
    if (!on) this.first('');
  }

  /** She is between the posts. */
  goalie(yes: boolean): void {
    this.root.classList.toggle('goalie', yes);
  }

  /** Leaves only the score and the wind while a ball is being struck. */
  clear(yes: boolean): void {
    if (yes === this.bare) return;
    this.bare = yes;
    this.root.classList.toggle('bare', yes);
  }
  private bare = false;

  /** What the player has chosen since last asked. */
  ask(input: Input): HudAsk | null {
    if (input.take('whistle')) return 'games';
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    const pressed = b && !this.padB;
    this.padB = b;
    if (pressed) return 'leave';
    return this.asks.shift() ?? null;
  }

  /** The way to the other games, and the way out. */
  bar(device: Input['device']): void {
    if (device === this.last.bar) return;
    this.last.bar = device;
    const key = (k: string, pad: string) => (device === 'keyboard' ? `<kbd>${k}</kbd>` : device === 'gamepad' ? `<kbd>${pad}</kbd>` : '');
    this.el.bar.innerHTML = `<button class="small" data-ask="games">${key('Q', 'Y')}Games</button><button class="small" data-ask="leave">${key('X', 'B')}Leave</button>`;
  }

  /** What is being played for: the shells already sure of, and what the next one takes. */
  goal(have: number | null, text: string): void {
    const html = (have === null ? '' : shellRow(have)) + text;
    if (html === this.last.goal) return;
    this.last.goal = html;
    this.el.goal.innerHTML = html;
  }

  /** Which way the ball is going, for somebody new in goal: -1 left, 1 right, 0 to put it away. */
  point(way: number): void {
    if (way === this.last.point) return;
    this.last.point = way;
    this.el.point.className = `g-point${way ? (way < 0 ? ' on left' : ' on right') : ''}`;
  }

  private strayed = '';
  /** The ball is out of the picture: which way it is, and what to do about it. */
  stray(s: Stray | null): void {
    const sum = s ? `${s.x},${s.y},${s.deg},${s.text}` : '';
    if (sum === this.strayed) return;
    this.strayed = sum;
    this.el.stray.classList.toggle('on', !!s);
    if (!s) return;
    this.el.stray.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%)`;
    this.el.strayWay.style.transform = `rotate(${s.deg}deg)`;
    this.el.strayText.textContent = s.text;
  }

  score(title: string, t: Tally, dots: Result[], total: number): void {
    this.el.title.textContent = title;
    this.el.score.innerHTML = tally(t);
    this.el.score.setAttribute('aria-label', `${t.goals} goals and ${t.points} points, ${t.goals * 3 + t.points} in all`);
    const mark = (r?: Result) => `<i class="${r ?? ''}"></i>`;
    this.el.dots.innerHTML = total ? Array.from({ length: total }, (_, i) => mark(dots[i])).join('') : '';
  }

  /** Keeping goal: how many she has stopped, and a mark for each. */
  saves(title: string, results: Result[], total: number): void {
    const n = results.filter((r) => r !== 'goal').length;
    this.el.title.textContent = title;
    this.el.score.textContent = `${n} saved`;
    this.el.score.removeAttribute('aria-label');
    this.el.dots.innerHTML = Array.from({ length: total }, (_, i) => `<i class="${results[i] ? (results[i] === 'goal' ? 'wide' : 'goal') : ''}"></i>`).join('');
  }

  /** The shoot-out: goals each, and a row of kicks for each side. Five to begin with, more if it comes to it. */
  duel(hers: Result[], theirs: Result[]): void {
    const goals = (l: Result[]) => l.filter((r) => r === 'goal').length;
    const [h, t] = [goals(hers), goals(theirs)];
    this.el.title.textContent = 'Shoot-out';
    this.el.score.textContent = `${h} \u2013 ${t}`;
    this.el.score.setAttribute('aria-label', `You ${h}, islanders ${t}`);
    const n = Math.max(5, hers.length, theirs.length);
    const row = (name: string, l: Result[]) => `<span><b>${name}</b>${Array.from({ length: n }, (_, i) => `<i class="${l[i] ?? ''}"></i>`).join('')}</span>`;
    this.el.dots.innerHTML = `<span class="sides">${row('You', hers)}${row('Islanders', theirs)}</span>`;
  }

  private tapped = false;
  private touched = false;
  private readonly onTouch = (e: PointerEvent) => {
    this.any = true;
    if (!(e.target as HTMLElement | null)?.closest?.('button, a')) this.touched = true;
  };
  /** Anywhere on the screen has been tapped since last asked, for hurrying a picture along. */
  takeTouch(): boolean {
    const t = this.touched;
    this.touched = false;
    return t;
  }
  /** The second touch button has been pressed since last asked. */
  takeTap(): boolean {
    const t = this.tapped;
    this.tapped = false;
    return t;
  }
  private any = false;
  /** Any button, or any key but those she runs with, since last asked. */
  takeAny(): boolean {
    const a = this.any;
    this.any = false;
    return a;
  }
  /** A score is being shown again: whose it was, and between the film bars nothing else but how things stand. */
  again(whose: string | null): void {
    this.root.classList.toggle('again', whose !== null);
    if (whose === null) return;
    this.any = this.touched = this.tapped = false;
    this.el.whose.textContent = whose;
    const duel = !!this.el.dots.querySelector('.sides');
    this.el.stands.innerHTML = duel ? `You ${this.el.score.innerHTML} Islanders` : this.el.score.innerHTML;
  }
  second(word: string): void {
    if (this.el.tap.textContent !== word) this.el.tap.textContent = word;
  }
  /** She is here in the course of the week, and not from the list of games. */
  get told(): boolean {
    return !!this.root.closest('#ui.week');
  }
  /** A whole match, and not a drill: in the week there is no list of games to go back to from it. */
  whole(yes: boolean): void {
    this.root.classList.toggle('whole', yes);
  }
  /** The word on the big button, and under it what holding it does. Nothing puts the hand back. The second button goes when it would only do the same. */
  first(word: string, held = '', alone = false): void {
    bigWord(this.root, word, held);
    this.root.classList.toggle('alone', alone);
  }
  /** The end of a close one: the clock comes up in size, and beats for the last ten. */
  tight(on: boolean, clock = 99): void {
    this.root.classList.toggle('tight', on);
    this.root.classList.toggle('last', on && clock <= 10 && clock > 0);
  }
  private board = '';
  /** Three-a-side: the clock and both scores. `on` puts everything but the way out of sight. */
  game(on: boolean, clock = 0, hers?: Tally, theirs?: Tally, steps = 0, them = 'Islanders', half = ''): void {
    this.root.classList.toggle('game', on);
    if (!on) this.first('');
    if (!hers || !theirs) return;
    const s = Math.ceil(clock);
    const line = (t: Tally) => `${t.goals}-${String(t.points).padStart(2, '0')}`;
    const left = steps < 0 ? -1 : Math.max(0, 4 - Math.floor(steps));
    const sum = `${s}|${line(hers)}|${line(theirs)}|${left}|${them}|${half}`;
    if (sum === this.board) return;
    this.board = sum;
    this.el.title.textContent = `${half ? `${half} \u00b7 ` : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    this.el.score.innerHTML = `<span class="pair"><b>You</b><span>${tally(hers)}</span><em></em><span>${tally(theirs)}</span><b${half ? ' class="away"' : ''}>${them}</b></span>`;
    this.el.score.setAttribute('aria-label', `You ${line(hers)}, ${them} ${line(theirs)}`);
    this.el.dots.innerHTML = left < 0 ? '' : Array.from({ length: 4 }, (_, i) => `<i class="${i < left ? 'point' : 'wide'}"></i>`).join('');
  }

  tip(html: string): void {
    if (html === this.last.tip) return;
    this.last.tip = html;
    this.el.tip.innerHTML = html;
  }

  /** `turn` is the wind's way against the way you face: 0 behind you, positive to the right. */
  wind(speed: number, turn: number): void {
    const text = speed < 0.5 ? 'calm' : `${Math.round(speed * 3.6)} km/h`;
    const deg = Math.round((turn * 180) / Math.PI / 4) * 4;
    const sum = `${text}${deg}`;
    if (sum === this.last.wind) return;
    this.last.wind = sum;
    this.el.windText.textContent = text;
    this.el.vane.style.transform = `rotate(${deg}deg)`;
    this.el.wind.classList.toggle('calm', speed < 0.5);
  }

  /** Colours the meter by what each strength would do, in the colours of the ring. */
  paint(css: string): void {
    if (css === this.last.paint) return;
    this.last.paint = css;
    this.el.meter.style.setProperty('--paint', css);
  }

  /** Below nothing, there is no meter to be seen. */
  power(p: number, over: boolean): void {
    if (p === this.last.power) return;
    this.last.power = p;
    this.el.meter.classList.toggle('on', p >= 0);
    p = Math.max(0, p);
    this.el.meter.classList.toggle('over', over);
    this.el.power.style.transform = `translateX(${(p * 100).toFixed(1)}%)`;
  }

  shout(r: Result, text?: string): void {
    this.say(text ?? SHOUT[r], r, r === 'goal' ? 2.6 : 1.9);
  }
  say(text: string, kind: string, hold: number): void {
    const e = this.el.shout;
    // Anything after a new line goes underneath, smaller.
    const [head, under] = text.split('\n');
    e.textContent = head;
    if (under) e.append(Object.assign(document.createElement('small'), { textContent: under }));
    e.className = `g-shout ${kind}`;
    void e.offsetWidth; // starts the animation again
    e.classList.add('on');
    this.shoutLeft = hold;
  }

  update(dt: number): void {
    if (this.shoutLeft > 0 && (this.shoutLeft -= dt) <= 0) this.el.shout.classList.remove('on');
  }

  dispose(): void {
    removeEventListener('pointerdown', this.onTouch, { capture: true });
    removeEventListener('keydown', this.onKey);
    this.cue.dispose();
    this.root.remove();
  }
}
