/** The shells on screen: laid down one after another at the end of a game, with what the next one takes. */
import type { Earned } from '../game/shells';

const RIBS = [-52, -26, 0, 26, 52].map((a) => {
  const r = (a * Math.PI) / 180;
  return `M16 27.5L${(16 + Math.sin(r) * 15).toFixed(1)} ${(19 - Math.cos(r) * 14.5).toFixed(1)}`;
}).join('');
export const SHELL = `<svg viewBox="0 0 32 32" aria-hidden="true"><path class="fan" d="M16 28.5l-4.6-1.2 1-2.6C6.4 23 2.4 18.8 2 13.2c2-.2 2.4-1.6 2.4-3.2C6.4 9.8 7.4 8.4 7.8 6.4 9.9 6.7 11.2 5.5 12 3.8c1.700 1 2.700.7 4-.8 1.300 1.500 2.300 1.800 4 .8.800 1.700 2.100 2.900 4.200 2.600.400 2 1.400 3.400 3.400 3.600 0 1.600.4 3 2.400 3.200-.4 5.600-4.400 9.800-10.400 11.500l1 2.600z"/><path class="ribs" d="${RIBS}"/></svg>`;

export const shellRow = (n: number): string => `<i class="shells" aria-label="${n} of 3 shells">${[0, 1, 2].map((i) => `<b class="${i < n ? 'got' : ''}">${SHELL}</b>`).join('')}</i>`;

export class ShellCard {
  private root = document.createElement('div');
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.root.className = 'earned';
    this.root.setAttribute('aria-live', 'polite');
    parent.append(this.root);
  }

  show({ count, fresh, next }: Earned): void {
    const what = next ? `For ${count ? 'the next' : 'a shell'}: ${next[0].toLowerCase()}${next.slice(1)}` : fresh ? 'All three. There is no more to get out of this one' : 'All three again';
    this.root.innerHTML = `${shellRow(count)}<p>${what}</p>`;
    this.root.classList.remove('on');
    void this.root.offsetWidth;
    this.root.classList.add('on');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), 9000);
  }

  hide(): void {
    clearTimeout(this.timer);
    this.root.classList.remove('on');
  }
}
