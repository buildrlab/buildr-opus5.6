import type { Input } from '../core/input';

/** Two or three things she could say. Keys 1 to 3, arrows and Enter, a tap, or a gamepad. */
export function answers(root: HTMLElement, input: Input, choices: string[], picked: () => void, /** Told when the player moves to one of them, before choosing. */ weighed?: (i: number) => void): () => number | null {
  const box = document.createElement('div');
  box.className = 'answers';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'What do you say?');
  let chosen: number | null = null;
  const buttons = choices.map((text, i) => {
    const b = document.createElement('button');
    const k = document.createElement('kbd');
    k.textContent = String(i + 1);
    b.append(k, text);
    b.addEventListener('click', () => choose(i));
    b.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && weighed?.(i));
    box.append(b);
    return b;
  });
  const choose = (i: number) => {
    if (chosen !== null || !buttons[i]) return;
    chosen = i;
    removeEventListener('keydown', key, true);
    box.remove();
    input.clear();
    picked();
  };
  const move = (by: number) => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const to = (Math.max(0, at) + by + buttons.length) % buttons.length;
    buttons[to].focus({ preventScroll: true });
    weighed?.(to);
  };
  const key = (e: KeyboardEvent) => {
    if (root.querySelector('.menu')) return;
    const n = Number(e.key);
    if (n >= 1 && n <= buttons.length) choose(n - 1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') move(1);
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') move(-1);
    else if (e.code === 'KeyE') choose(Math.max(0, buttons.indexOf(document.activeElement as HTMLButtonElement)));
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  addEventListener('keydown', key, true);
  root.append(box);
  input.releaseMouse();
  input.clear();
  buttons[0].focus({ preventScroll: true });
  let held = false;
  return () => {
    // A gamepad has no keys to listen to: its stick moves and its button takes.
    if (input.device === 'gamepad' && chosen === null) {
      const y = input.move.y;
      if (Math.abs(y) > 0.5 && !held) move(y > 0 ? -1 : 1);
      held = Math.abs(y) > 0.5;
      if (input.take('jump') || input.take('use') || input.take('confirm')) choose(Math.max(0, buttons.indexOf(document.activeElement as HTMLButtonElement)));
    }
    return chosen;
  };
}
