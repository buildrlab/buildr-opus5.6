/** What is on screen in the tide race: how to do it, one big button, and the water in the bottom of the boat. */
import '../callout/callout.css';
import './adrift.css';

export class Hud {
  private root = document.createElement('div');
  private tipped: HTMLElement;
  private button: HTMLButtonElement;
  private water: HTMLElement;
  private level: HTMLElement;
  /** The button was tapped or clicked since this was last cleared. */
  pressed = false;

  constructor(parent: HTMLElement) {
    this.root.className = 'callout adrift';
    this.root.innerHTML = /* html */ `
      <div class="o-foot">
        <p class="a-water" hidden><span>Water in the boat</span><i><b></b></i></p>
        <button class="o-reach main" hidden></button>
        <p class="o-tip"></p>
      </div>`;
    parent.append(this.root);
    this.tipped = this.root.querySelector('.o-tip')!;
    this.button = this.root.querySelector('button')!;
    this.water = this.root.querySelector('.a-water')!;
    this.level = this.water.querySelector('b')!;
    this.button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.pressed = true;
    });
  }

  show(on: boolean): void {
    this.root.classList.toggle('on', on);
    this.tip('');
    this.reach(null);
    this.bail(null);
    this.busy(false);
    this.pressed = false;
  }

  /** While her hands are full, what is said goes up out of the way. */
  busy(on: boolean): void {
    this.root.classList.toggle('busy', on);
  }

  tip(html: string): void {
    if (this.tipped.innerHTML !== html) this.tipped.innerHTML = html;
  }

  reach(html: string | null): void {
    this.button.hidden = html === null;
    if (html !== null && this.button.innerHTML !== html) this.button.innerHTML = html;
  }

  /** 0..1 full, or null when it is not to be shown. */
  bail(level: number | null): void {
    this.water.hidden = level === null;
    if (level === null) return;
    this.level.style.transform = `scaleX(${level.toFixed(3)})`;
    this.water.classList.toggle('deep', level > 0.7);
  }

  dispose(): void {
    this.root.remove();
  }
}
