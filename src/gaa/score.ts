/** Goals and points, and the best each round has gone, kept in the browser. */
export type Result = 'goal' | 'point' | 'two' | 'wide' | 'short' | 'saved' | 'post';

export interface Tally { goals: number; points: number }

export const worth = (r: Result): number => (r === 'goal' ? 3 : r === 'two' ? 2 : r === 'point' ? 1 : 0);

export function add(t: Tally, r: Result): void {
  if (r === 'goal') t.goals += 1;
  else t.points += worth(r);
}

const KEY = 'skerrylight:pitch';

export function best(drill: string): number {
  try {
    return Number(JSON.parse(localStorage.getItem(KEY) ?? '{}')[drill] ?? 0);
  } catch {
    return 0;
  }
}

/** Returns true if this beats what was there. */
export function record(drill: string, score: number): boolean {
  if (score <= best(drill)) return false;
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    all[drill] = score;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch { /* storage is off: it was still a good round */ }
  return true;
}

const LAST = 'skerrylight:pitch:last:';

/** How the last match on this island finished, which stays up on the board until somebody wants it for something else. */
export function lastMatch(seed: string): [Tally, Tally] | null {
  try {
    const both = JSON.parse(localStorage.getItem(LAST + seed) ?? 'null');
    return both?.length === 2 && both.every((t: Tally) => Number.isInteger(t.goals) && Number.isInteger(t.points)) ? both : null;
  } catch {
    return null;
  }
}
export function keepMatch(seed: string, hers: Tally, theirs: Tally): void {
  try {
    localStorage.setItem(LAST + seed, JSON.stringify([hers, theirs]));
  } catch { /* storage is off */ }
}
