/** How far she has come: shells for each kind of practice, and how hard it should be now. Kept in the browser. */
import { best } from './score';

/** What one, two and three shells take. Points, but for keeping goal, where it is saves. */
const AIMS: Record<string, [number, number, number]> = {
  frees: [4, 8, 12],
  hands: [5, 10, 15],
  pens: [3, 6, 12],
  twos: [2, 4, 8],
  keep: [1, 3, 4],
  'h-frees': [3, 6, 10],
  'h-hands': [5, 10, 15],
  'h-pens': [3, 6, 12],
  'h-cuts': [1, 3, 5],
  'h-keep': [1, 3, 4],
  ten: [4, 8, 13],
};
/** One thing to do first, and then where each leads. */
export const ORDER = ['frees', 'pens', 'threes', 'keep', 'hands', 'duel', 'twos'];

const KEY = 'skerrylight:pitch:way';
interface Kept {
  struck: number;
  shells: Record<string, number>;
  level: Record<string, number>;
  /** Times running that it has gone badly, up to three. */
  poor?: Record<string, number>;
  /** She has been run about in a game. */
  ran?: boolean;
}

export class Way {
  private kept: Kept = { struck: 0, shells: {}, level: {} };

  constructor() {
    try {
      this.kept = { ...this.kept, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    } catch {
      /* storage is off, or somebody has been at it */
    }
  }
  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.kept));
    } catch {
      /* storage is off */
    }
  }

  /** The first few balls ever: nothing wanders, and nothing can be fluffed. */
  get fresh(): boolean {
    return this.kept.struck < 3;
  }
  /** Has the hang of when to press and when to let go. */
  get handy(): boolean {
    return this.kept.struck >= 7;
  }
  struck(): void {
    if (this.kept.struck > 20) return;
    this.kept.struck += 1;
    this.save();
  }

  /** Knows how to run her about: nobody who does needs telling. */
  get ran(): boolean {
    return !!this.kept.ran;
  }
  running(): void {
    if (this.kept.ran) return;
    this.kept.ran = true;
    this.save();
  }

  aims(id: string): [number, number, number] | undefined {
    return AIMS[id.startsWith('ten') ? 'ten' : id];
  }
  earned(id: string, score: number): number {
    return this.aims(id)?.filter((n) => score >= n).length ?? 0;
  }
  shells(id: string): number {
    return Math.max(this.kept.shells[id] ?? 0, this.earned(id, best(id)));
  }

  /** 0 to 3. Up when it goes well, and down when it does not. */
  level(id: string): number {
    return this.kept.level[id] ?? Math.min(2, this.shells(id));
  }
  /** How much help is owed at this one. */
  help(id: string): number {
    return this.kept.poor?.[id] ?? 0;
  }
  done(id: string, shells: number): void {
    const level = this.level(id);
    this.kept.poor = { ...this.kept.poor, [id]: shells > 1 ? 0 : Math.min(3, this.help(id) + (shells ? 0 : 1)) };
    this.kept.shells[id] = Math.max(this.shells(id), shells);
    this.kept.level[id] = Math.max(0, Math.min(3, level + (shells > 1 || (shells && !level) ? 1 : shells ? 0 : -1)));
    this.save();
  }

  /** What to try after this one: the first without a shell, and then whichever has fewest. */
  next(now: string, ids: string[]): string {
    const others = ids.filter((i) => i !== now);
    const rank = (i: string) => ORDER.indexOf(i.replace(/^h-/, '')) + 1 || ORDER.length + 1;
    return others.sort((a, b) => this.shells(a) - this.shells(b) || rank(a) - rank(b))[0]!;
  }
}
