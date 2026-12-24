/** The programme for the day: five pictures, a mark on each as it is played, and the sum of them. */
import type { Input } from '../core/input';
import type { Entry } from './days';
import './pattern.css';

export interface Page {
  title: string;
  date: string;
  text: string;
  note: string;
  list: Entry[];
  /** The one to play next, and the one just played. */
  next: number;
  just?: number;
  /** Shown as a button that hands it to a friend. */
  share?: string;
  shareLabel?: string;
  buttons: { label: string; go(): void }[];
}

export interface BoardDeps {
  input: Input;
  /** Opens a layer over the game with this inside, and what closes it. */
  open(name: string, html: string): HTMLElement;
  close(): void;
  picture(id: string): string;
  click(): void;
}

export class Board {
  constructor(private deps: BoardDeps) {}

  show(page: Page): void {
    const { deps } = this;
    const { list, next, just } = page;
    deps.input.releaseMouse();
    deps.input.clear();
    const sum = list.reduce((n, e) => n + (e.score ?? 0), 0);
    const box = deps.open('pattern-layer', /* html */ `
      <section class="pattern" role="dialog" aria-label="${page.title}">
        <header><h2>${page.title}</h2><p class="when">${page.date}</p></header>
        ${page.text ? `<p class="about${page.share ? ' told' : ''}">${page.text}</p>` : ''}
        <ol>${list.map((e, i) => `
          <li class="${e.score === null ? (i === next || e.picked ? 'next' : '') : i === just ? 'done just' : 'done'}">
            ${deps.picture(e.id)}
            <div><b>${e.name}</b><small>${e.score === null ? e.about : e.note}</small></div>
            <strong>${e.score === null ? '' : e.score}</strong>
          </li>`).join('')}
        </ol>
        ${just === undefined ? '' : `<p class="sum">${sum} so far</p>`}
        <div class="row">${page.buttons.map((b, i) => `<button${i ? '' : ' class="main"'} data-i="${i}">${b.label}</button>`).join('')}${page.share ? `<button data-a="share">${page.shareLabel ?? 'Send it to a friend'}</button>` : ''}</div>
        ${page.note ? `<p class="note">${page.note}</p>` : ''}
      </section>`);
    page.buttons.forEach((b, i) => {
      box.querySelector(`[data-i="${i}"]`)!.addEventListener('click', () => {
        deps.click();
        deps.close();
        deps.input.clear();
        b.go();
      });
    });
    const share = box.querySelector<HTMLButtonElement>('[data-a=share]');
    share?.addEventListener('click', () => {
      deps.click();
      void send(page.share!, share, deps.input);
    });
    const mark = just === undefined ? null : box.querySelector<HTMLElement>('.just strong');
    if (mark) this.count(mark, list[just!].score ?? 0);
    box.querySelector<HTMLButtonElement>('.main')?.focus({ preventScroll: true });
  }

  /** The mark runs up to what it is. */
  private count(el: HTMLElement, to: number): void {
    const from = performance.now();
    const tick = () => {
      if (!el.isConnected) return;
      const k = Math.min(1, (performance.now() - from) / 900);
      el.textContent = String(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(tick);
    };
    tick();
  }
}

/** Hands words to whatever the phone shares with, or puts them on the clipboard. The button says which. */
export async function send(text: string, button: HTMLButtonElement, input: Input): Promise<void> {
  if (input.device === 'touch' && navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied, ready to paste';
  } catch {
    button.textContent = 'This browser won’t copy it';
  }
}
