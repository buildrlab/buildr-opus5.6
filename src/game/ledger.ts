/** How much of the island she has seen and done, for the menu, and for what it earns her. */
import { FISH } from '../fish/kinds';
import { allShells, shellsIn } from './shells';

export interface Line { what: string; have: number; of: number; hint: string }

const read = <T>(key: string, other: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? other;
  } catch {
    return other;
  }
};

export const MARKS = 9;
const SWIMMERS = FISH.filter((f) => f.id !== 'boot');

export const marksBeaten = (): number => Math.min(MARKS, read<string[]>('skerrylight:slate', []).length);
/** Hers for good once every mark there was had gone. */
export const cupWon = (): boolean => read('skerrylight:cup', false) || marksBeaten() >= MARKS;
const fishCaught = (): Record<string, number> => read('skerrylight:fish', {});
/** What happens at an old place, if she waits for it. */
export type Wonder = 'dawn' | 'lir' | 'eve' | 'cave';
export const seen = (wonder: Wonder): boolean => read(`skerrylight:${wonder}`, false);
/** True the first time. */
export function see(wonder: Wonder): boolean {
  if (seen(wonder)) return false;
  try {
    localStorage.setItem(`skerrylight:${wonder}`, 'true');
  } catch { /* storage is off: she still saw it */ }
  return true;
}
/** Two thirds of all there are. */
export const ENOUGH_SHELLS = 24;
export const shellCoat = (): boolean => allShells() >= ENOUGH_SHELLS;
export const landedSalmon = (): boolean => 'salmon' in fishCaught();

/** What belongs to this island comes in from the game; the rest she carries from one island to the next. */
export function ledger(island: { /** Days of the week behind her, or null in the old story. */ days: [number, number] | null; lit: number; pages: number; fires: [number, number]; places: [number, number]; pots: [number, number]; album: [number, number]; favours: [number, number]; dug: [number, number]; games: string[] }): Line[] {
  const caught = fishCaught();
  return [
    island.days ? { what: 'Days', have: island.days[0], of: island.days[1], hint: 'One for everybody on the island' } : { what: 'Lamps', have: island.lit, of: 5, hint: 'Light all five' },
    { what: 'Fires', have: island.fires[0], of: island.fires[1], hint: 'Stone bowls by the paths' },
    { what: 'Lost pages', have: island.pages, of: 10, hint: 'Bosun can smell them' },
    { what: 'Places', have: island.places[0], of: island.places[1], hint: 'Walk up to anything old' },
    { what: 'Animals', have: island.album[0], of: island.album[1], hint: 'Photograph them' },
    { what: 'Lobster pots', have: island.pots[0], of: island.pots[1], hint: 'Out in the currach' },
    { what: 'Fish', have: SWIMMERS.filter((f) => f.id in caught).length, of: SWIMMERS.length, hint: 'Off the rocks' },
    { what: 'Favours', have: island.favours[0], of: island.favours[1], hint: 'Ask anybody you meet' },
    { what: 'Dug up', have: island.dug[0], of: island.dug[1], hint: 'Follow Bosun when he smells something' },
    { what: 'Shells', have: shellsIn(island.games), of: 3 * island.games.length, hint: 'Three for every game on the island' },
    { what: 'Marks beaten', have: marksBeaten(), of: MARKS, hint: "On the slate in O'Malley's" },
  ].filter((l) => l.of > 0);
}

/** 0..100, every line counting the same. It says 100 only when it is all done. */
export function share(lines: readonly Line[]): number {
  return Math.floor((lines.reduce((n, l) => n + Math.min(1, l.have / l.of), 0) / lines.length) * 100 + 1e-6);
}
