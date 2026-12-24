/**
 * Keys that show what to do with them: one to hold sinks and fills, one to press taps, and all of them light up under a real finger.
 * It works on whatever is written on the screen, so the games need only write "Hold <kbd>Space</kbd>".
 */
const NAMES: Record<string, string> = {
  Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift', Enter: 'Enter', Escape: 'Esc', Tab: 'Tab',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
};
const nameOf = (code: string): string => NAMES[code] ?? (code.startsWith('Key') ? code.slice(3) : '');

export class LiveKeys {
  private watch: MutationObserver;
  private down = new Set<string>();

  constructor(private root: HTMLElement) {
    this.watch = new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const n of addedNodes) if (n instanceof HTMLElement) this.dress(n);
    });
    this.watch.observe(root, { childList: true, subtree: true });
    addEventListener('keydown', this.onDown);
    addEventListener('keyup', this.onUp);
    addEventListener('blur', this.onBlur);
  }

  private dress(within: HTMLElement): void {
    const keys: Iterable<HTMLElement> = within.tagName === 'KBD' ? [within] : within.querySelectorAll('kbd');
    for (const key of keys) {
      const before = key.previousSibling?.nodeType === Node.TEXT_NODE ? key.previousSibling.textContent! : '';
      if (/\bhold\s*$/i.test(before)) key.classList.add('k-hold');
      else if (/\b(press|tap)\s*$/i.test(before)) key.classList.add('k-tap');
      if (this.down.has(key.textContent!)) key.classList.add('k-down');
    }
  }
  private light(name: string, on: boolean): void {
    if (!name) return;
    if (on) this.down.add(name);
    else this.down.delete(name);
    for (const key of this.root.querySelectorAll('kbd')) if (key.textContent === name) key.classList.toggle('k-down', on);
  }
  private onDown = (e: KeyboardEvent): void => {
    if (!e.repeat) this.light(nameOf(e.code), true);
  };
  private onUp = (e: KeyboardEvent): void => this.light(nameOf(e.code), false);
  private onBlur = (): void => [...this.down].forEach((name) => this.light(name, false));

  dispose(): void {
    this.watch.disconnect();
    removeEventListener('keydown', this.onDown);
    removeEventListener('keyup', this.onUp);
    removeEventListener('blur', this.onBlur);
  }
}
