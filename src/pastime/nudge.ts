/** Which way to steer, drawn: three keys with the one to press going down, or a thumb pushing a stick. Shared by the games that are steered. */
import type { Device } from '../core/input';
import './pastime.css';

export type Way = '' | 'left' | 'right' | 'up' | 'sides';

export class Nudge {
  readonly root = document.createElement('div');
  private last = '';

  constructor(parent: HTMLElement) {
    this.root.className = 'nudge';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = '<kbd>\u25C2</kbd><kbd>\u25B4</kbd><kbd>\u25B8</kbd><b></b>';
    parent.append(this.root);
  }

  /** `sides` is either way, for steering that has no right answer. */
  show(way: Way, device: Device): void {
    const sum = way && `${way}|${device}`;
    if (sum === this.last) return;
    this.last = sum;
    this.root.dataset.way = way;
    this.root.classList.toggle('thumb', device !== 'keyboard');
  }
}

/** `off` is how far round the thing is, in radians, left of straight ahead being positive. */
export const wayTo = (off: number, near = 0.12): Way => (Math.abs(off) < near ? 'up' : off > 0 ? 'left' : 'right');
