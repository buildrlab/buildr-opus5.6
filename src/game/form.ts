/** How good the others have become at a race: up a step each time she wins, down one when she is well beaten. */
const TOP = 5;
const read = (key: string): number => {
  try {
    return Math.min(TOP, Math.max(0, Number(localStorage.getItem(key)) || 0));
  } catch {
    return 0;
  }
};

/** On Pattern Day and against a friend's mark, everybody meets the same rivals. */
export const even = { on: false };

export class Form {
  private step: number;
  constructor(private key: string) {
    this.step = read(key);
  }
  /** 0 for the first time out, 1 for the best they will ever be. */
  get level(): number {
    return even.on ? 0 : this.step / TOP;
  }
  /** After a race. True if they will be quicker the next time. */
  raced(place: number, last: number): boolean {
    if (even.on) return false;
    const was = this.step;
    this.step = Math.min(TOP, Math.max(0, was + (place === 1 ? 1 : place === last ? -1 : 0)));
    try {
      localStorage.setItem(this.key, String(this.step));
    } catch { /* storage is off: it holds for this visit */ }
    return this.step > was;
  }
}
