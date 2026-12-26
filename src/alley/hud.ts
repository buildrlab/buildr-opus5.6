/** Handball on screen: the score, how long the rally has gone, and what to do next. */
import { bigWord } from '../pastime/word';
import type { Input } from '../core/input';
import { Cue } from '../pastime/cue';
import './alley.css';

export class Hud {
  readonly root = document.createElement('div');
  readonly cue: Cue;
  private el: Record<string, HTMLElement> = {};
  private last: Record<string, string> = {};
  private asked: 'leave' | null = null;
  private open = false;
  private padB = false;
  private shoutLeft = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.root.className = 'alley';
    this.root.innerHTML = /* html */ `
      <div class="al-board">
        <p data-p="her"><span>You</span><b data-p="own">0</b></p>
        <p data-p="him"><b data-p="other">0</b><span data-p="who"></span></p>
        <small data-p="to"></small>
      </div>
      <p class="al-rally" data-p="rally"></p>
      <p class="al-shout" data-p="shout" aria-live="assertive"></p>
      <p class="al-call" data-p="call" aria-hidden="true"></p>
      <div class="al-foot">
        <p class="al-tip" data-p="tip" role="status"></p>
        <div class="al-bar"><button class="small" data-ask="leave"></button></div>
      </div>`;
    parent.append(this.root);
    this.root.querySelectorAll<HTMLElement>('[data-p]').forEach((e) => (this.el[e.dataset.p!] = e));
    this.cue = new Cue(this.root.querySelector('.al-foot')!);
    this.el.tip.before(this.cue.root);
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
    if (!on) this.shout('', 0);
    if (!on) bigWord(this.root);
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

  score(own: number, other: number, who: string, to: number, serving: 'her' | 'him'): void {
    this.text('own', String(own));
    this.text('other', String(other));
    this.text('who', who);
    // One more and it is over, with nothing in it.
    const close = Math.max(own, other) === to - 1 && Math.abs(own - other) < 3;
    this.text('to', close ? (own === other ? 'Next point wins' : 'Match point') : `First to ${to}`);
    this.root.classList.toggle('close', close);
    this.el.her.classList.toggle('serves', serving === 'her');
    this.el.him.classList.toggle('serves', serving === 'him');
  }

  rally(n: number, best: number): void {
    this.text('rally', n < 4 ? '' : n > best && best > 3 ? `${n} hits, your longest yet` : `${n} hits`);
  }

  /** One word on how she struck it. */
  call(word: string, kind: 'good' | 'fair' | 'poor'): void {
    const { call } = this.el;
    call.textContent = word;
    call.className = `al-call ${kind}`;
    // Starts it over.
    void call.offsetWidth;
    call.classList.add('go');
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
