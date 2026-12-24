/** Today's Ten: the same ten balls and the same wind for everyone who plays on this date, and a line of marks to send to a friend. */
import { makeRng } from '../core/rng';
import { DRILLS, type Drill } from './drills';
import type { Sport } from './play';
import type { Result, Tally } from './score';

export interface TodayBall { sport: Sport; drill: Drill; wind: number; way: number }

export const TODAY = "Today's ten";
/** football or hurling, and which of its drills: they get harder as they go, and end on a penalty. */
const ORDER: [Sport, number][] = [
  ['football', 0], ['hurling', 0], ['football', 2], ['football', 0], ['hurling', 3],
  ['hurling', 0], ['football', 3], ['hurling', 2], ['football', 3], ['football', 2],
];

function day(): Date {
  return new Date();
}
export function todayKey(d = day()): string {
  return `ten-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function todaysBalls(key = todayKey()): TodayBall[] {
  const rng = makeRng('pitch', key);
  const spots: Drill['spots'] = [];
  const balls = ORDER.map(([sport, which], i) => {
    const kind = DRILLS[sport][which];
    const [x, out] = kind.spots[rng.int(0, kind.spots.length - 1)];
    const side = rng() < 0.5 ? -1 : 1;
    const open = kind.penalty ? 0 : 1;
    // Sideline balls name a line, not a distance across.
    const across = kind.strike === 'cut' ? side : x * side + (rng() - 0.5) * 3 * open;
    spots.push([across, out]);
    return {
      sport,
      drill: { ...kind, id: key, name: `${TODAY} \u00b7 ${kind.name}`, tip: i ? '' : 'Ten balls, the same for everyone today.', spots },
      wind: open * (1.5 + rng() * (2 + i * 0.55)),
      way: rng() * Math.PI * 2,
    };
  });
  return balls;
}

const MARK: Record<Result, string> = { goal: '\u{1F7E2}', point: '\u26AA', two: '\u{1F7E0}', wide: '\u2716\uFE0F', short: '\u2716\uFE0F', post: '\u2716\uFE0F', saved: '\u{1F43E}' };

export function shareText(results: Result[], t: Tally, link: string): string {
  const date = day().toLocaleDateString('en-IE', { day: 'numeric', month: 'long' });
  return `Skerrylight, today's ten, ${date}\n${results.map((r) => MARK[r]).join('')}\n${t.goals}-${String(t.points).padStart(2, '0')} (${t.goals * 3 + t.points})\n${link}`;
}
