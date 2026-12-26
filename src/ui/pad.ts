/**
 * Lets a gamepad work the title, the menus and anything else laid over the game: the stick or the cross moves, A presses, B goes back.
 * The arrow keys move about in the same way, and Enter begins from the title without having to find the button first.
 */
import type { Input } from '../core/input';

const FIRST = 0.42;
const NEXT = 0.15;
type Way = 'up' | 'down' | 'left' | 'right';
const ARROWS: Record<string, Way> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export class PadMenu {
  private down: boolean[] = [];
  private way: Way | null = null;
  private again = 0;
  /** What was last laid over the game, so that a new one starts at its own first button. */
  private shown = '';

  constructor(private layer: HTMLElement, private input: Input) {
    addEventListener('keydown', (e) => this.key(e));
  }

  private key(e: KeyboardEvent): void {
    const { classList } = this.layer;
    if (e.ctrlKey || e.metaKey || e.altKey || !classList.contains('on') || classList.contains('card-layer') || classList.contains('photo-layer')) return;
    const on = this.focused();
    const way = ARROWS[e.code];
    if (way) {
      // In a line of text these move along it, and a slider slides by itself.
      if (on instanceof HTMLInputElement && (way === 'left' || way === 'right')) return;
      e.preventDefault();
      this.move(way);
    } else if (!on && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space')) {
      e.preventDefault();
      const [first] = this.items();
      first?.focus();
      if (classList.contains('title-layer')) first?.click();
      // The same press must not also move the story on.
      this.input.take('confirm');
      this.input.take('jump');
    }
  }

  update(dt: number): void {
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    if (!pad) return;
    const hit = (i: number): boolean => {
      const now = !!pad.buttons[i]?.pressed;
      const fresh = now && !this.down[i];
      this.down[i] = now;
      return fresh;
    };
    const [a, b, start] = [hit(0), hit(1), hit(9)];
    const { layer, input } = this;
    const { classList } = layer;
    const name = classList.contains('on') ? layer.className.replace(' pad', '') : '';
    if (name !== this.shown) {
      this.shown = name;
      this.way = null;
    }
    // A page is put away by the game itself, and the camera needs the sticks.
    if (!name || classList.contains('card-layer')) return;
    const title = classList.contains('title-layer');
    if (classList.contains('photo-layer')) {
      if (b) input.press('pause');
      return;
    }
    const [x, y] = pad.axes;
    const way: Way | null = pad.buttons[12]?.pressed || y < -0.55 ? 'up' : pad.buttons[13]?.pressed || y > 0.55 ? 'down'
      : pad.buttons[14]?.pressed || x < -0.55 ? 'left' : pad.buttons[15]?.pressed || x > 0.55 ? 'right' : null;
    if (a || b || way) {
      input.onPad();
      classList.add('pad');
    }
    if ((b || start) && !title) {
      const close = layer.querySelector<HTMLElement>('[data-a=close], [data-a=back]');
      if (close) close.click();
      else input.press('pause');
      input.swallowPad();
      return;
    }
    if (a) {
      const on = this.focused();
      if (on) {
        on.click();
        // The same press must not also make her jump.
        input.swallowPad();
      }
      else this.items()[0]?.focus();
      return;
    }
    if (way !== this.way) {
      this.way = way;
      this.again = FIRST;
    } else if (way) {
      this.again -= dt;
      if (this.again > 0) return;
      this.again = NEXT;
    }
    if (way) this.move(way);
  }

  private items(): HTMLElement[] {
    return [...this.layer.querySelectorAll<HTMLElement>('button:not([data-turn]), a[href], input, select')]
      .filter((e) => !(e as HTMLButtonElement).disabled && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
  }

  private focused(): HTMLElement | null {
    const on = document.activeElement as HTMLElement | null;
    return on && this.layer.contains(on) ? on : null;
  }

  private move(way: Way): void {
    const on = this.focused();
    if (!on) {
      this.items()[0]?.focus();
      return;
    }
    const side = way === 'left' || way === 'right';
    const step = way === 'right' || way === 'down' ? 1 : -1;
    if (side && on instanceof HTMLInputElement && on.type === 'range') {
      on.value = String(Number(on.value) + step * ((Number(on.max || 100) - Number(on.min || 0)) / 20));
      on.dispatchEvent(new Event('input', { bubbles: true }));
      on.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    if (side && on instanceof HTMLSelectElement) {
      on.selectedIndex = Math.max(0, Math.min(on.options.length - 1, on.selectedIndex + step));
      on.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    // The nearest one that way, counting what lies to the side as further than what lies ahead.
    const from = on.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let cost = Infinity;
    for (const e of this.items()) {
      if (e === on) continue;
      const to = e.getBoundingClientRect();
      const dx = Math.max(to.left - from.right, from.left - to.right, 0);
      const dy = Math.max(to.top - from.bottom, from.top - to.bottom, 0);
      const ahead = side ? step * (to.left + to.width / 2 - from.left - from.width / 2) : step * (to.top + to.height / 2 - from.top - from.height / 2);
      const across = side ? dy : dx;
      if (ahead < 4 || (side && dy > from.height)) continue;
      // Sideways, anything in the same row comes before anything out of it.
      const c = ahead + across * 2.5 + (side && dy > 0 ? 2000 : 0);
      if (c < cost) [best, cost] = [e, c];
    }
    best?.focus();
    best?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
