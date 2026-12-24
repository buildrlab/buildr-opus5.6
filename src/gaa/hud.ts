/** Score, wind, power and the choice of drill, on screen. */
import type { Input } from '../core/input';
import './gaa.css';
import type { Result, Tally } from './score';
import type { Sport } from './play';

export type HudAsk = { drill: number } | 'swap' | 'leave';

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
  private last = { power: -1, wind: '', tip: '', score: '' };

  constructor(parent: HTMLElement) {
    this.root.className = 'gaa';
    this.root.innerHTML = /* html */ `
      <div class="g-top">
        <p class="g-title" data-g="title"></p>
        <p class="g-score" data-g="score" role="status"></p>
        <p class="g-dots" data-g="dots" aria-hidden="true"></p>
      </div>
      <div class="g-wind" data-g="wind"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18"/><path data-g="vane" d="M20 6l7 12h-4.5v15h-5V18H13Z"/></svg><span data-g="windText"></span></div>
      <p class="g-shout" data-g="shout" aria-live="assertive"></p>
      <p class="g-again" data-g="again"><i></i><span data-g="skip"></span></p>
      <button class="g-tap" data-g="tap" type="button">Solo</button>
      <div class="g-foot">
        <p class="g-tip" data-g="tip"></p>
        <div class="g-meter" data-g="meter"><i data-g="power"></i></div>
        <div class="g-bar" data-g="bar"></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-g]').forEach((e) => (this.el[e.dataset.g!] = e));
    this.el.bar.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur();
      const { ask } = b.dataset;
      if (ask === 'share') return void this.send();
      this.asks.push(ask === 'swap' || ask === 'leave' ? ask : { drill: Number(ask) });
    });
    this.el.tap.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.tapped = true;
    });
    this.onKey = (e) => {
      if (!this.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^Digit[1-9]$/.test(e.code)) this.asks.push({ drill: Number(e.code[5]) - 1 });
      if (e.code === 'KeyC' && this.result) void this.send();
      if (e.code === 'KeyX') this.asks.push('leave');
    };
    addEventListener('keydown', this.onKey);
  }

  open = false;
  show(on: boolean): void {
    this.open = on;
    this.asks.length = 0;
    this.root.classList.toggle('on', on);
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
    if (input.take('whistle')) return 'swap';
    if (input.take('jump')) return { drill: -1 };
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    const pressed = b && !this.padB;
    this.padB = b;
    if (pressed) return 'leave';
    return this.asks.shift() ?? null;
  }

  private result: string | null = null;
  private bar = '';
  private keys = false;
  /** Offers the round to be sent to a friend, or takes the offer away. */
  share(text: string | null): void {
    if (text === this.result) return;
    this.result = text;
    this.drawBar();
  }
  private drawBar(note = 'Share your ten'): void {
    this.el.bar.innerHTML = (this.result ? `<button class="small now" data-ask="share">${this.keys ? '<kbd>C</kbd>' : ''}${note}</button>` : '') + this.bar;
    // On a phone the row is longer than the screen.
    const now = this.el.bar.querySelector<HTMLElement>('.now');
    this.el.bar.scrollLeft = now ? now.offsetLeft - this.el.bar.offsetLeft - 60 : 0;
  }
  private async send(): Promise<void> {
    const text = this.result;
    if (!text) return;
    try {
      if (!this.keys && navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        this.drawBar('Copied, ready to paste');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.tip(text.replace(/\n/g, '<br>'));
    }
  }

  drills(sport: Sport, names: string[], now: number, device: Input['device']): void {
    const key = (k: string, pad = '') => (device === 'keyboard' ? `<kbd>${k}</kbd>` : device === 'gamepad' && pad ? `<kbd>${pad}</kbd>` : '');
    // On a gamepad, A steps to the next drill.
    const next = (now + 1) % names.length;
    this.keys = device === 'keyboard';
    this.bar = names.map((n, i) => `<button class="small${i === now ? ' now' : ''}" data-ask="${i}" aria-pressed="${i === now}">${key(String(i + 1), i === next ? 'A' : '')}${n}</button>`).join('')
      + `<button class="small swap" data-ask="swap">${key('Q', 'Y')}${sport === 'football' ? 'Switch to hurling' : 'Switch to football'}</button>`
      + `<button class="small swap" data-ask="leave">${key('X', 'B')}Leave</button>`;
    this.drawBar();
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
  /** The second touch button has been pressed since last asked. */
  takeTap(): boolean {
    const t = this.tapped;
    this.tapped = false;
    return t;
  }
  /** A goal is being shown again. */
  again(on: boolean, how = ''): void {
    this.root.classList.toggle('again', on);
    if (on) this.el.skip.innerHTML = `Replay ${how}`;
  }
  second(word: string): void {
    if (this.el.tap.textContent !== word) this.el.tap.textContent = word;
  }
  private board = '';
  /** Three-a-side: the clock and both scores. `on` puts everything but the way out of sight. */
  game(on: boolean, clock = 0, hers?: Tally, theirs?: Tally, steps = 0): void {
    this.root.classList.toggle('game', on);
    if (!hers || !theirs) return;
    const s = Math.ceil(clock);
    const line = (t: Tally) => `${t.goals}-${String(t.points).padStart(2, '0')}`;
    const left = steps < 0 ? -1 : Math.max(0, 4 - Math.floor(steps));
    const sum = `${s}|${line(hers)}|${line(theirs)}|${left}`;
    if (sum === this.board) return;
    this.board = sum;
    this.el.title.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    this.el.score.innerHTML = `<span class="pair"><b>You</b><span>${tally(hers)}</span><em></em><span>${tally(theirs)}</span><b>Islanders</b></span>`;
    this.el.score.setAttribute('aria-label', `You ${line(hers)}, islanders ${line(theirs)}`);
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

  power(p: number, over: boolean): void {
    if (p === this.last.power) return;
    this.last.power = p;
    this.el.meter.classList.toggle('on', p > 0);
    this.el.meter.classList.toggle('over', over);
    this.el.power.style.transform = `scaleX(${p.toFixed(3)})`;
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
    removeEventListener('keydown', this.onKey);
    this.root.remove();
  }
}
