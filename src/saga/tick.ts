import type { Input } from '../core/input';
import type { Wait } from '../core/script';
import { answers } from './answers';

/** What it says beside each box, in the order of what she would say: that she would stay, and that she would go. */
const PRINTED = ['We would stay.', 'We would go.'];
const TICK = '<svg viewBox="0 0 40 34" aria-hidden="true"><path pathLength="1" d="M5 18C9 20 12 25 14 30C18 18 25 9 37 3"/></svg>';

/** The county's form for one house, with a pencil. She ticks a box, looks at it, and hands it over or rubs it out. What it gives back is which. */
export function* fillIn(root: HTMLElement, input: Input, house: string, says: string[], hand: string, picked: () => void, scratch: () => void): Generator<Wait, number, void> {
  const paper = document.createElement('div');
  paper.className = 'county-form';
  paper.innerHTML = `<h4>Donegal County Council</h4><b>${house}</b>`;
  root.append(paper);
  try {
    for (;;) {
      // Each box is one of the answers, laid out on the paper.
      const box = answers(root, input, PRINTED, picked);
      const rows = root.querySelector<HTMLElement>('.answers')!;
      rows.classList.add('boxes');
      rows.setAttribute('aria-label', 'Tick one box');
      paper.append(rows);
      rows.querySelector('button')?.focus({ preventScroll: true });
      yield () => box() !== null;
      const which = box()!;
      const done = document.createElement('div');
      done.className = 'boxes ticked';
      done.innerHTML = PRINTED.map((p, i) => `<p><i>${i === which ? TICK : ''}</i>${p}</p>`).join('') + `<q>${says[which]}</q>`;
      paper.append(done);
      scratch();
      yield 0.9;
      const sure = answers(root, input, [hand, 'Rub it out'], picked);
      const two = root.querySelector<HTMLElement>('.answers')!;
      two.classList.add('hand-over');
      paper.append(two);
      two.querySelector('button')?.focus({ preventScroll: true });
      yield () => sure() !== null;
      done.remove();
      if (sure() === 0) return which;
    }
  } finally {
    paper.remove();
  }
}
