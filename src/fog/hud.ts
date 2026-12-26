/** What she can hear, for whoever has the sound off: the side he whistled on. And what she is to do. */
import './fog.css';

export class Hud {
  private root = document.createElement('div');
  private tip: HTMLElement;
  private call: HTMLElement;
  private was = '';

  constructor(parent: HTMLElement, goal: string) {
    this.root.className = 'fogged';
    this.root.innerHTML = `<p class="fg-goal"></p><p class="fg-tip" aria-live="polite"></p>
      <div class="fg-call"><svg viewBox="0 0 72 72" aria-hidden="true"><path d="M27 30q9-7 18 0"/><path d="M20 21q16-12 32 0"/><path d="M13 12q23-17 46 0"/></svg><b>Packie</b></div>`;
    parent.append(this.root);
    this.root.firstElementChild!.textContent = goal;
    this.tip = this.root.querySelector('.fg-tip')!;
    this.call = this.root.querySelector('.fg-call')!;
  }
  show(on: boolean): void {
    this.root.classList.toggle('on', on);
  }
  say(text: string, halt = false): void {
    if (text !== this.was) {
      this.was = text;
      if (text) this.tip.textContent = text;
      this.tip.classList.toggle('on', !!text);
    }
    this.tip.classList.toggle('halt', halt);
  }
  /** He whistled: `turn` radians to the right of where she looks. */
  whistle(turn: number): void {
    const { call } = this;
    call.classList.remove('on');
    void call.offsetWidth;
    call.classList.add('on');
    this.aim(turn);
  }
  /** Kept on the side it came from as she turns to it; from behind her, still clear of the words under the picture. */
  aim(turn: number): void {
    const x = Math.sin(turn);
    const y = -Math.cos(turn);
    this.call.style.transform = `translate(${(50 + x * 42).toFixed(2)}cqw, ${(44 + y * (y > 0 ? 17 : 27)).toFixed(2)}cqh)`;
    (this.call.firstElementChild as SVGElement).style.rotate = `${turn.toFixed(3)}rad`;
  }
  dispose(): void {
    this.root.remove();
  }
}
