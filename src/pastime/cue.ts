/** Shows when to press, hold and let go: a key that moves by itself, or the round touch button lit up. Shared by the island's games. */
import type { Device } from '../core/input';
import './pastime.css';

/** press, hold and go are for a strength to be held for. wait and now are for a single press at the right moment. */
export type CueState = '' | 'press' | 'hold' | 'go' | 'wait' | 'now';
const WORD: Record<CueState, string> = { '': '', press: 'Hold', hold: 'Keep holding', go: 'Let go', wait: 'Wait for it', now: 'Now!' };

export class Cue {
  readonly root = document.createElement('p');
  private key = document.createElement('kbd');
  private word = document.createElement('span');
  private last = '';
  private ui: HTMLElement | null = null;

  constructor(parent: HTMLElement) {
    this.root.className = 'cue';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.append(this.key, this.word);
    parent.append(this.root);
  }

  /** `press` is what the first word should be, where it is not holding that is wanted. */
  show(state: CueState, device: Device, press = WORD.press): void {
    const sum = `${state}|${device}|${press}`;
    if (sum === this.last) return;
    this.last = sum;
    this.ui ??= this.root.closest('#ui');
    if (this.ui) this.ui.dataset.cue = state;
    this.root.dataset.state = state;
    this.key.textContent = device === 'gamepad' ? 'X' : 'E';
    this.key.hidden = device === 'touch';
    this.word.textContent = state === 'press' ? press : WORD[state];
  }

  dispose(): void {
    if (this.ui) delete this.ui.dataset.cue;
    this.root.remove();
  }
}
