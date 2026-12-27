/** The loom on screen: the paper with the pattern on it, two keys to press by turns, and what each throw was like. */
import type { Device, Input } from '../core/input';
import { Finish, type Choice, type Ending } from '../pastime/finish';
import { PICKS, PLAIN, TWILL } from './weave';
import { ASKS, YARNS } from './yarns';
import './loom.css';

const key = (device: Device, k: string, pad: string) =>
  device === 'keyboard' ? `<kbd>${k}</kbd>` : device === 'gamepad' ? `<kbd>${pad}</kbd>` : '';

export class Hud {
  private root = document.createElement('div');
  private el: Record<string, HTMLElement> = {};
  private finish: Finish;
  private padB = true;
  private leaving = false;
  private open = false;
  private device: Device | null = null;
  private wordFor = 0;
  private swatch = -1;
  private onKey: (e: KeyboardEvent) => void;
  /** Pressed on screen since last asked. */
  private taps = { throw: false, beat: false, left: false, right: false, take: false, yarn: -1 };

  constructor(parent: HTMLElement) {
    this.root.className = 'loom';
    this.root.innerHTML = /* html */ `
      <div class="lm-paper"><p><b data-l="part"></b><span data-l="left"></span></p><svg viewBox="0 0 320 34" preserveAspectRatio="none" aria-hidden="true"><path data-l="line"/><path class="done" data-l="done"/></svg><i data-l="here"></i></div>
      <p class="lm-word" data-l="word" aria-live="polite"></p>
      <div class="lm-foot"><p class="lm-tip" data-l="tip"></p>
        <div class="lm-keys">
          <button class="lm-turn" data-tap="left" aria-label="Turn the pattern left"><b>◀︎</b></button>
          <button class="lm-key" data-tap="throw"><i></i><span data-l="kThrow"></span><b>Throw</b></button>
          <button class="lm-key" data-tap="beat"><i></i><span data-l="kBeat"></span><b>Beat</b></button>
          <button class="lm-turn" data-tap="right" aria-label="Turn the pattern right"><b>▶︎</b></button>
        </div></div>
      <div class="lm-choose"><h2 data-l="ask"></h2><p data-l="why"></p>
        <div class="lm-yarns">${YARNS.map((y, i) => `<button data-yarn="${i}" aria-label="${y.name}" style="--y:#${y.hex.toString(16).padStart(6, '0')}"></button>`).join('')}</div>
        <p class="lm-name" data-l="name"></p><button class="main" data-tap="take" data-l="take"></button></div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-l]').forEach((e) => (this.el[e.dataset.l!] = e));
    this.finish = new Finish(this.root);
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-tap], [data-yarn]')) {
      const hit = () => {
        if (b.dataset.yarn) this.taps.yarn = Number(b.dataset.yarn);
        else this.taps[b.dataset.tap as 'throw'] = true;
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        hit();
      });
      b.addEventListener('click', (e) => e.detail === 0 && hit());
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    this.onKey = (e) => {
      if (this.open && e.code === 'KeyX' && !e.repeat && !e.ctrlKey && !e.metaKey) this.leaving = true;
    };
    addEventListener('keydown', this.onKey);
  }

  show(on: boolean): void {
    this.open = on;
    this.leaving = false;
    this.padB = true;
    this.device = null;
    this.root.classList.toggle('on', on);
    this.over(null);
    this.word('');
    this.tip('');
  }
  over(ending: Ending | null): void {
    this.finish.show(ending);
    this.root.classList.toggle('over', !!ending);
  }
  mode(mode: 'choose' | 'weave' | 'look'): void {
    this.root.dataset.mode = mode;
  }

  ask(input: Input): Choice | null {
    if (this.finish.open) return this.finish.ask(input);
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    const b = !!pad?.buttons[1]?.pressed;
    const leave = this.leaving || (b && !this.padB);
    this.padB = b;
    this.leaving = false;
    return leave ? 'leave' : null;
  }
  tapped(): typeof this.taps {
    const { taps } = this;
    this.taps = { throw: false, beat: false, left: false, right: false, take: false, yarn: -1 };
    return taps;
  }

  keys(device: Device): void {
    if (device === this.device) return;
    this.device = device;
    this.root.dataset.device = device;
    this.el.kThrow.innerHTML = key(device, 'E', 'X');
    this.el.kBeat.innerHTML = key(device, 'E', 'X');
    this.el.take.innerHTML = `${key(device, 'E', 'X')}Take it`;
  }

  /** The pattern drawn small: flat where it is plain, and a line that climbs, and turns where it is to be turned. */
  paper(turns: ReadonlySet<number>): void {
    let y = 24;
    let up = true;
    let d = `M0 17H${(PLAIN / PICKS) * 320}`;
    const at = (p: number) => ((p / PICKS) * 320).toFixed(1);
    d += `M${at(PLAIN)} 27`;
    for (let p = PLAIN; p < PICKS; p++) {
      if (p < TWILL) {
        // One line after another, all the one way.
        if ((p - PLAIN) % 6 === 0) d += `M${at(p)} 27L${at(Math.min(TWILL, p + 6))} 7`;
        if (p === TWILL - 1) y = 27;
        continue;
      }
      if (turns.has(p)) {
        d += `M${at(p)} ${y.toFixed(1)}`;
        up = p === TWILL ? true : !up;
      }
      const step = 20 / this.reach(turns, p);
      if (p === TWILL) d += `M${at(p)} ${(y = up ? 27 : 7)}`;
      y += up ? -step : step;
      d += `L${at(p + 1)} ${y.toFixed(1)}`;
    }
    this.el.line.setAttribute('d', d);
    this.el.done.setAttribute('d', d);
  }
  /** Throws between the turns either side of this one. */
  private reach(turns: ReadonlySet<number>, p: number): number {
    const all = [...turns, PICKS].sort((a, b) => a - b);
    const next = all.find((t) => t > p) ?? PICKS;
    const last = [...all].reverse().find((t) => t <= p) ?? TWILL;
    return Math.max(1, next - last);
  }

  along(picks: number, part: string): void {
    const share = (picks / PICKS).toFixed(4);
    const left = PICKS - picks;
    if (this.el.here.dataset.at === share && this.el.part.textContent === part) return;
    this.root.dataset.part = picks >= TWILL ? 'turns' : '';
    this.el.here.dataset.at = share;
    this.el.here.style.left = `calc(16px + ${share} * (100% - 32px))`;
    this.el.done.style.clipPath = `inset(-9px ${(100 - (picks / PICKS) * 100).toFixed(1)}% -9px 0)`;
    this.el.part.textContent = part;
    this.el.left.textContent = left ? `${left} throw${left === 1 ? '' : 's'} to go` : 'Done';
  }

  /** Which key is wanted, how near its moment is (0 far .. 1 now), and which way to turn first, if the paper says so. */
  want(which: 'throw' | 'beat' | null, near: number, now: boolean, turn: 1 | -1 | 0): void {
    for (const b of this.root.querySelectorAll<HTMLElement>('.lm-key')) {
      // One thing at a time: feet first, where there is a turn.
      const mine = !turn && b.dataset.tap === which;
      b.dataset.state = mine ? (now ? 'now' : 'soon') : '';
      b.style.setProperty('--near', mine ? near.toFixed(3) : '0');
    }
    const { dataset } = this.root;
    const t = turn ? (turn > 0 ? 'right' : 'left') : '';
    if (dataset.turn !== t) dataset.turn = t;
    const ui = this.root.closest<HTMLElement>('#ui');
    if (ui) ui.dataset.loom = turn ? 'turn' : which ? `${which}-${now ? 'now' : 'soon'}` : '';
  }

  yarn(ask: number, which: number): void {
    this.root.dataset.ask = String(ask);
    this.el.ask.textContent = ASKS[ask].title;
    this.el.why.textContent = ASKS[ask].say;
    this.el.name.textContent = YARNS[which].name;
    if (this.swatch !== which) this.root.querySelectorAll('[data-yarn]').forEach((b, i) => b.classList.toggle('on', i === which));
    this.swatch = which;
  }

  /** Under the name of what is to be picked. */
  why(html: string): void {
    if (this.el.why.innerHTML !== html) this.el.why.innerHTML = html;
  }

  word(text: string, good = false): void {
    const e = this.el.word;
    e.classList.toggle('on', !!text);
    if (!text) return;
    e.textContent = text;
    e.classList.toggle('good', good);
    this.wordFor = 0.95;
  }
  tip(html: string): void {
    if (this.el.tip.innerHTML !== html) this.el.tip.innerHTML = html;
  }
  update(dt: number): void {
    if (this.wordFor > 0 && (this.wordFor -= dt) <= 0) this.word('');
  }

  dispose(): void {
    removeEventListener('keydown', this.onKey);
    this.finish.dispose();
    this.root.remove();
  }
}
