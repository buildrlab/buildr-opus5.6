/** One stray tap on Leave, or an X hit by a child, is not the end of a game. The button asks once more. */
import './pastime.css';

const HOLD = 3000;
/** Two in one flurry are still only the one stray tap. */
const APART = 280;
const OUT = '[data-ask=leave], .quit';

let button: HTMLElement | null = null;
let at = -Infinity;
let timer = 0;

const back = (): void => {
  clearTimeout(timer);
  button?.classList.remove('sure');
  button = null;
};
/** True if she had already been asked, and has said so again. */
function sure(b: HTMLElement): boolean {
  const now = performance.now();
  const flurry = now - at < APART;
  at = now;
  if (button === b) {
    if (flurry) return false;
    back();
    return true;
  }
  back();
  button = b;
  b.classList.add('sure');
  timer = window.setTimeout(back, HOLD);
  return false;
}
/** The end card asks for itself: there is nothing to lose by then. */
const leaving = (b: HTMLElement): boolean => !b.closest('.finish') && b.offsetWidth > 0;

/** Anything else pressed, and she never meant it. */
const other = (e: Event): void => {
  if (!button) return;
  if (e instanceof KeyboardEvent ? e.code !== 'KeyX' : !button.contains(e.target as Node)) back();
};
for (const name of ['pointerdown', 'keydown'] as const) addEventListener(name, other, { capture: true, passive: true });
addEventListener(
  'click',
  (e) => {
    const b = (e.target as Element | null)?.closest?.<HTMLElement>(OUT);
    if (b && leaving(b) && !sure(b)) e.stopImmediatePropagation();
  },
  true,
);
addEventListener(
  'keydown',
  (e) => {
    if (e.code !== 'KeyX' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.finish.on')) return;
    const b = [...document.querySelectorAll<HTMLElement>(OUT)].find(leaving);
    if (b && !sure(b)) e.stopImmediatePropagation();
  },
  true,
);
