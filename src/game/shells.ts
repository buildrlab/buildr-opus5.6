/** Three shells for each of the games: what they are given for, and the most she has had for each. */
import { even } from './form';

/** The score out of 100 that each one takes, and what that asks of her. */
interface Asks { at: [number, number, number]; to: [string, string, string] }

export const ASKS: Readonly<Record<string, Asks>> = {
  race: { at: [40, 75, 100], to: ['Finish the race', 'Come second', 'Win it three times, as the others get quicker'] },
  row: { at: [45, 70, 100], to: ['Finish the race', 'Come second', 'Win it three times, as the others get quicker'] },
  callout: { at: [45, 70, 100], to: ['Bring one of them home', 'Bring two of them home', 'Bring all three home three times, as the nights get colder, with none of their bars under half'] },
  puca: { at: [25, 55, 82], to: ['Ride through a few of the lights', 'Ride through most of the lights', 'Every light, and quickly'] },
  pitch: { at: [34, 67, 100], to: ['Earn a shell in any of the games on the field', 'Earn two shells in any one of them', 'Earn all three in any one of them'] },
  pocfada: { at: [25, 64, 100], to: ['Get home over the moor', "Get within three pucks of Packie's best", "Beat Packie's best"] },
  bowls: { at: [25, 64, 100], to: ['Get to the end of the road', 'Get within three throws of the postman', 'Beat the postman, and then match him when he has been out at dawn'] },
  alley: { at: [20, 64, 84], to: ['Get a third of the points', 'Win the game', 'Win by a distance, when you have beaten Colm once'] },
  bike: { at: [35, 68, 92], to: ['Get to the bottom with some of the letters', 'Get down with most of the letters, in fair time', 'Every letter, or near it, and as quick as Colm'] },
  trial: { at: [30, 60, 85], to: ['Get them round a gate or two', 'Get 60 out of 100', 'Get 85 out of 100, with livelier sheep'] },
  bodhran: { at: [45, 70, 90], to: ['Stay with the tune, 45% on the beat', '70% on the beat', '90% on the beat'] },
  loom: { at: [45, 72, 90], to: ['Finish a cloth that holds together, 45 out of 100', '72 out of 100, with most of the turns', '90 out of 100, on a harder pattern'] },
  dance: { at: [45, 72, 90], to: ['45% in time', '72% in time', '90% in time, on the quickest steps'] },
  fish: { at: [40, 65, 88], to: ['Land one over a kilo', 'Land one over three kilos', 'Land one over eight kilos'] },
  sea: { at: [20, 60, 100], to: ['Lift one lobster pot', 'Lift three of the lobster pots', 'Lift all five'] },
  wren: { at: [30, 55, 83], to: ['Get 30 out of 100', 'Get 55 out of 100', 'Get 83 out of 100'] },
};

const KEY = 'skerrylight:shells';
let kept: Record<string, number> | null = null;
const all = (): Record<string, number> => {
  if (kept) return kept;
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    kept = {};
  }
  return kept!;
};

export const shellsFor = (id: string): number => all()[id] ?? 0;
export const shellsIn = (ids: readonly string[]): number => ids.reduce((n, id) => n + (id in ASKS ? shellsFor(id) : 0), 0);
export const allShells = (): number => shellsIn(Object.keys(ASKS));

/** What a score is worth in shells, and what the next one asks, without keeping it. */
export function worthOf(id: string, score: number): { shells: number; next: string | null } {
  const { to } = ASKS[id]!;
  const shells = worth(id, score);
  return { shells, next: to[shells] ?? null };
}
/** How many shells a score is worth. */
export const worth = (id: string, score: number): number => ASKS[id].at.filter((n) => score >= n - 0.5).length;

/** The third shell is the test. A go that was made easy for her, or that anybody would win, stops just short of it. */
export const upTo = (id: string, score: number, tested: boolean): number => (tested || even.on ? score : Math.min(score, ASKS[id].at[2] - 1));

export interface Earned { count: number; /** How many of them she never had before. */ fresh: number; next: string | null }

/** What a finished game has earned, kept if it is the most yet. */
export function earn(id: string, score: number): Earned | null {
  const asks = ASKS[id];
  if (!asks) return null;
  // A hair under still counts: the scores are rounded for show.
  const count = worth(id, score);
  const had = shellsFor(id);
  if (count > had) {
    all()[id] = count;
    try {
      localStorage.setItem(KEY, JSON.stringify(all()));
    } catch { /* storage is off: they are hers for this visit */ }
  }
  return { count, fresh: Math.max(0, count - had), next: asks.to[count] ?? null };
}
