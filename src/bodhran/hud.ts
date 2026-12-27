/** The drum on screen: one bar of the tune laid round its rim, and a hand going round to say where the band is. */
import { PATTERNS, type GuestKind, type Sitting, type Stick } from '../audio/guest';
import type { Device } from '../core/input';
import { ASKS } from '../game/shells';
import './bodhran.css';
import type { Grade } from './ear';
import { KINDS, LESSONS } from './words';

export type HudAsk = GuestKind | 'leave' | 'again';

const RIM = 112;
const around = (turn: number, r: number): [number, number] => [150 + Math.sin(turn * Math.PI * 2) * r, 150 - Math.cos(turn * Math.PI * 2) * r];
/** Who joins, in no particular order. */
const BAND = ['fiddle', 'flute', 'concertina', 'pipes'] as const;

export class Hud {
  readonly root = document.createElement('div');
  open = false;
  private el: Record<string, HTMLElement> = {};
  private asks: HudAsk[] = [];
  private pips = new Map<number, SVGGElement>();
  private set: Sitting | null = null;
  private level = -1;
  private unit = -1;
  private last = { tip: '', bar: '', band: '', count: '' };
  private flash = 0;
  private called = 0;
  private cue = '';
  private off: (() => void)[] = [];

  /** `strike` is called the moment a key, button or finger goes down, with when that was. 0 is whichever stroke is due. */
  constructor(parent: HTMLElement, private strike: (stick: Stick | 0, when: number) => void) {
    this.root.className = 'bod';
    this.root.innerHTML = /* html */ `
      <div class="b-top"><p class="b-title">The bodhrán</p><p class="b-band" data-b="band" aria-label="Who is playing"></p>
        <div class="b-score" aria-hidden="true"><i data-b="fill"></i>${ASKS.bodhran!.at.map((n) => `<u style="left:${n}%" data-at="${n}"></u>`).join('')}<span data-b="share"></span></div></div>
      <p class="b-word" data-b="word" aria-live="polite"></p>
      <div class="b-foot">
        <p class="b-tip" data-b="tip"></p>
        <div class="b-play">
          <button class="b-pad" data-stick="1" aria-label="Down stroke"><b>↓</b><span data-b="keyDown"></span></button>
          <svg class="b-drum" viewBox="0 0 300 300" aria-hidden="true">
            <circle class="frame" cx="150" cy="150" r="141"/><circle class="skin" data-b="skin" cx="150" cy="150" r="130"/>
            <circle class="ring" cx="150" cy="150" r="${RIM}"/>
            <g data-b="pips"></g><g class="hand" data-b="hand"><path d="M150 100V${150 - RIM + 25}"/><circle cx="150" cy="${150 - RIM}" r="23"/></g>
            <text class="count" data-b="count" x="150" y="152"></text><text class="b-call" data-b="call" x="150" y="150"></text>
          </svg>
          <button class="b-pad" data-stick="2" aria-label="Up stroke"><b>↑</b><span data-b="keyUp"></span></button>
        </div>
        <div class="b-bar" data-b="bar"></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-b]').forEach((e) => (this.el[e.dataset.b!] = e));
    for (const pad of this.root.querySelectorAll<HTMLElement>('.b-pad')) {
      pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.strike(Number(pad.dataset.stick) as Stick, e.timeStamp);
      });
      // From a keyboard or a screen reader, where there is no pointer.
      pad.addEventListener('click', (e) => e.detail === 0 && this.strike(Number(pad.dataset.stick) as Stick, e.timeStamp));
      pad.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.el.bar!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur();
      this.asks.push(b.dataset.ask as HudAsk);
    });
    const on = <K extends keyof WindowEventMap>(name: K, f: (e: WindowEventMap[K]) => void) => {
      addEventListener(name, f);
      this.off.push(() => removeEventListener(name, f));
    };
    on('keydown', (e) => {
      if (!this.live || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(Space|KeyE)$/.test(e.code)) this.strike(0, e.timeStamp);
      else if (/^(KeyF|KeyD|ArrowDown)$/.test(e.code)) this.strike(1, e.timeStamp);
      else if (/^(KeyJ|KeyK|ArrowUp)$/.test(e.code)) this.strike(2, e.timeStamp);
      else if (/^Digit[1-4]$/.test(e.code)) this.asks.push(KINDS[Number(e.code[5]) - 1]!);
      else if (e.code === 'KeyX') this.asks.push('leave');
      else if (e.code === 'Enter') this.asks.push('again');
      else return;
      e.preventDefault();
    });
    // Anywhere on the picture does as well.
    on('pointerdown', (e) => {
      if (!this.live || !(e.target instanceof HTMLCanvasElement)) return;
      if (e.button === 0) this.strike(0, e.timeStamp);
      else if (e.button === 2) this.strike(2, e.timeStamp);
    });
  }

  /** False behind a menu, where the keys mean other things. */
  private get live(): boolean {
    return this.open && !document.querySelector('.layer.on');
  }

  show(on: boolean): void {
    this.open = on;
    this.asks.length = 0;
    this.root.classList.toggle('on', on);
  }

  ask(): HudAsk | undefined {
    return this.asks.shift();
  }

  tip(html: string): void {
    if (html === this.last.tip) return;
    this.last.tip = html;
    this.el.tip!.innerHTML = html;
  }

  /** Large, in the middle: how it went. */
  word(text: string | null, small = ''): void {
    const e = this.el.word!;
    e.classList.toggle('on', !!text);
    this.root.classList.toggle('said', !!text);
    if (text) e.innerHTML = `${text}<small>${small}</small>`;
  }

  /** The share on the beat so far, against what each shell takes, and about how many seconds are left. */
  share(n: number | null, left = 0): void {
    const to = Math.ceil(left / 10) * 10;
    const text = n === null ? '' : `${n}% on the beat${to >= 10 ? `, ${to} seconds to go` : ''}`;
    if (this.el.share!.textContent === text) return;
    this.el.share!.textContent = text;
    this.el.fill!.style.width = `${n ?? 0}%`;
    this.root.querySelectorAll<HTMLElement>('.b-score u').forEach((u) => u.classList.toggle('got', (n ?? 0) >= Number(u.dataset.at)));
  }

  /** A word in the middle of the drum on the stroke just made. */
  call(text: string, good = false): void {
    this.el.call!.textContent = text;
    this.el.call!.classList.toggle('good', good);
    this.called = text ? 0.7 : 0;
  }

  /** Lights the pad that the next stroke wants: 'soon' as the hand comes to it, 'now' on the beat. */
  ready(stick: Stick | 0, now: boolean): void {
    const cue = stick ? `${stick}${now ? 'now' : 'soon'}` : '';
    if (cue === this.cue) return;
    this.cue = cue;
    for (const pad of this.root.querySelectorAll<HTMLElement>('.b-pad')) pad.dataset.cue = cue[0] === pad.dataset.stick ? cue.slice(1) : '';
  }

  busy(on: boolean): void {
    this.root.classList.toggle('busy', on);
  }
  buttons(now: GuestKind, device: Device, resting: boolean): void {
    const key = (k: string) => (device === 'keyboard' ? `<kbd>${k}</kbd>` : '');
    const html = KINDS.map((k, i) => `<button class="small${k === now ? ' now' : ''}" data-ask="${k}" aria-pressed="${k === now}">${key(String(i + 1))}${LESSONS[k].name}</button>`).join('')
      + `<button class="small leave" data-ask="leave">${device === 'gamepad' ? '<kbd>B</kbd>' : key('X')}Give it back</button>`;
    if (html === this.last.bar) return;
    this.last.bar = html;
    this.el.bar!.innerHTML = html;
    this.root.classList.toggle('resting', resting);
    this.el.keyDown!.innerHTML = device === 'keyboard' ? '<kbd>F</kbd>' : device === 'gamepad' ? '<kbd>LB</kbd>' : 'down';
    this.el.keyUp!.innerHTML = device === 'keyboard' ? '<kbd>J</kbd>' : device === 'gamepad' ? '<kbd>RB</kbd>' : 'up';
  }

  band(playing: readonly string[]): void {
    const html = BAND.map((n) => `<i class="${playing.includes(n) ? 'in' : ''}">${n}</i>`).join('');
    if (html === this.last.band) return;
    this.last.band = html;
    this.el.band!.innerHTML = html;
  }

  /** Lays out a bar of this kind of tune. */
  pattern(set: Sitting): void {
    this.set = set;
    this.level = -1;
    this.pips.clear();
    const { taps } = PATTERNS[set.kind];
    const { say } = LESSONS[set.kind];
    this.el.pips!.innerHTML = taps.map((t) => {
      const turn = set.place(t.unit) / set.width;
      const [x, y] = around(turn, RIM);
      const [sx, sy] = around(turn, t.level ? RIM - 36 : RIM - 43);
      return `<g class="pip ${t.stick === 1 ? 'down' : 'up'}${t.level ? '' : ' beat'}" data-unit="${t.unit}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${t.level ? 14 : 20}"/><text x="${x.toFixed(1)}" y="${(y + 1).toFixed(1)}">${t.stick === 1 ? '↓' : '↑'}</text><text class="b-say" x="${sx.toFixed(1)}" y="${sy.toFixed(1)}">${say[t.unit] ?? ''}</text></g>`;
    }).join('');
    this.el.pips!.querySelectorAll<SVGGElement>('.pip').forEach((p) => this.pips.set(Number(p.dataset.unit), p));
  }

  /** Where the band is, in units, and how much of the pattern she has. */
  turn(units: number, level: number): void {
    const { set } = this;
    if (!set) return;
    if (level !== this.level) {
      this.level = level;
      this.root.classList.toggle('one', level === 0);
      for (const t of PATTERNS[set.kind].taps) this.pips.get(t.unit)!.classList.toggle('on', t.level <= level);
    }
    const counting = units < set.from - 0.4;
    const inBar = ((units % set.width) + set.width) % set.width;
    this.el.hand!.setAttribute('transform', `rotate(${((inBar / set.width) * 360).toFixed(1)} 150 150)`);
    this.root.classList.toggle('counting', counting);
    const n = counting && units >= 0 ? String(1 + Math.min(3, Math.floor(units / (set.width / 2)))) : '';
    if (n !== this.last.count) this.el.count!.textContent = this.last.count = n;
    let now = -1;
    for (const unit of this.pips.keys()) if (set.place(unit) <= inBar + 0.05) now = unit;
    // The next stroke wanted, and how near it is.
    let next: Stick | 0 = 0;
    let gap = Infinity;
    // Lit for a moment after the beat too.
    const past = 0.045 / set.second;
    if (units > set.from - 1) {
      for (const t of PATTERNS[set.kind].taps) {
        if (t.level > level) continue;
        const g = (((set.place(t.unit) - inBar + past) % set.width) + set.width) % set.width;
        if (g < gap) [gap, next] = [g, t.stick];
      }
    }
    const wait = (gap - past) * set.second;
    this.ready(wait < 0.32 ? next : 0, wait < 0.07);
    if (now !== this.unit) {
      this.pips.get(this.unit)?.classList.remove('now');
      this.pips.get((this.unit = now))?.classList.add('now');
    }
  }

  hit(stick: Stick, grade: Grade): void {
    const { root } = this;
    root.dataset.hit = `${stick}`;
    root.dataset.grade = grade;
    this.flash = 0.11;
    // Two rings by turns, so that a quick stroke does not cut off the last one.
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    ring.setAttribute('class', `ripple s${stick} ${grade}`);
    ring.setAttribute('cx', '150');
    ring.setAttribute('cy', stick === 1 ? '172' : '128');
    ring.setAttribute('r', '30');
    ring.addEventListener('animationend', () => ring.remove());
    this.el.skin!.after(ring);
  }

  /** The strokes that went by without her. */
  missed(units: readonly number[]): void {
    for (const u of units) {
      const p = this.pips.get(u);
      p?.classList.remove('gone');
      void p?.getBoundingClientRect();
      p?.classList.add('gone');
    }
  }

  update(dt: number): void {
    if (this.flash > 0 && (this.flash -= dt) <= 0) delete this.root.dataset.hit;
    if (this.called > 0 && (this.called -= dt) <= 0) this.call('');
  }

  dispose(): void {
    this.off.forEach((f) => f());
    this.root.remove();
  }
}
