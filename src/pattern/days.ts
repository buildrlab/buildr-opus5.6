/** Pattern Day: which five games it is today, what they are worth, and the days she has come. The same for everyone on the same date. */
import { makeRng } from '../core/rng';

const ISLAND = 'pattern';
const KEY = 'skerrylight:pattern';
export const FULL = 500;

interface Event {
  id: string;
  name: string;
  /** Handed to the game, for those that have a short way of being played. */
  how?: string;
  about: string;
  /** The time of day it is held, 0..1. */
  hour: number;
  mark: string;
}

/** In the order of the day. */
const EVENTS: Event[] = [
  { id: 'trial', name: 'The sheepdog trial', about: 'Five sheep, two gates and a pen', hour: 0.33, mark: '\u{1F411}' },
  { id: 'race', name: 'The strand race', about: 'First home takes the hundred', hour: 0.38, mark: '\u{1F3C7}' },
  { id: 'row', name: 'The currach race', about: 'Out round the buoy and home', hour: 0.4, mark: '\u{1F6A3}' },
  { id: 'pitch', name: 'Ten balls at the pitch', about: 'Ten marks for every score', how: 'ten', hour: 0.43, mark: '\u{1F3D1}' },
  { id: 'bowls', name: 'Three throws on the road', about: 'As far as three will take you', how: 'three', hour: 0.52, mark: '\u{1F3B3}' },
  { id: 'pocfada', name: 'Three long pucks', about: 'As far over the moor as three will go', how: 'three', hour: 0.6, mark: '\u{1F94E}' },
  { id: 'alley', name: 'Handball, first to three', about: 'Win, and win well', how: 'three', hour: 0.63, mark: '\u{270B}' },
  { id: 'fish', name: 'One fish', about: 'The first one you land. Three lost and it’s over', hour: 0.71, mark: '\u{1F3A3}' },
  { id: 'bodhran', name: 'One tune on the bodhrán', about: 'As near the beat as you can', hour: 0.785, mark: '\u{1F941}' },
  { id: 'dance', name: 'One dance on the half-door', about: 'Every step in time', hour: 0.795, mark: '\u{1F483}' },
  { id: 'puca', name: 'A ride on the Púca', about: 'For the lights, and for the clock', hour: 0.9, mark: '\u{1F40E}' },
  { id: 'callout', name: 'The call-out', about: 'Three in the water, and one boat', hour: 0.925, mark: '\u{1F6DF}' },
];
/** Games that came later, and the first day they can be on: a day's five never change once it has begun. */
const SINCE: Record<string, string> = { row: '2026-12-25', callout: '2026-12-26', pocfada: '2026-12-26', alley: '2026-12-26' };
const ALWAYS = ['race', 'pitch'];

/** `picked` rings the better of two. */
export interface Entry extends Event { score: number | null; note: string; picked?: boolean }
/** A game that has a short, fair way of being played by two people on different days. */
export const eventFor = (id: string): Event | undefined => (id === 'pitch' ? undefined : EVENTS.find((e) => e.id === id));

const two = (n: number): string => String(n).padStart(2, '0');
export const today = (d = new Date()): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** The twelve days, and the wren boys' own one. `?date=2026-12-24` in the address tries a day out. */
export function christmas(): { christmas: boolean; wrenDay: boolean } {
  const day = (new URLSearchParams(location.search).get('date') ?? today()).slice(5);
  return { christmas: day >= '12-24' || day <= '01-06', wrenDay: day === '12-26' };
}
/** `#pattern` is always today's; the island itself is named for the date. */
export const isPattern = (address: string | null): boolean => address === ISLAND;
export const islandOf = (day: string): string => `${ISLAND}-${day}`;
export const PATTERN = ISLAND;

export function programme(day: string, held: string[]): Entry[] {
  const rng = makeRng('pattern', day);
  const can = EVENTS.filter(({ id }) => held.includes(id) && day >= (SINCE[id] ?? ''));
  const chosen = new Set(ALWAYS);
  const others = can.filter(({ id }) => !chosen.has(id));
  while (others.length && chosen.size < 5) chosen.add(others.splice(rng.int(0, others.length - 1), 1)[0].id);
  return can.filter(({ id }) => chosen.has(id)).map((e) => ({ ...e, score: null, note: '' }));
}

export const total = (list: Entry[]): number => list.reduce((n, e) => n + (e.score ?? 0), 0);

export function verdict(score: number, of: number): string {
  const share = score / of;
  if (share >= 0.9) return 'There will be a song about it.';
  if (share >= 0.75) return 'They’ll be telling this one at the pub.';
  if (share >= 0.55) return 'A grand day out.';
  if (share >= 0.3) return 'You were seen to enjoy yourself.';
  return 'Bosun had a lovely time.';
}

/** Best score by date. */
type Past = Record<string, number>;
function past(): Past {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Past) ?? {};
  } catch {
    return {};
  }
}
export function bestOf(day: string): number | null {
  return past()[day] ?? null;
}
/** Keeps it if it is the day's best. True if it is. */
export function keep(day: string, score: number): boolean {
  const all = past();
  if (all[day] !== undefined && all[day] >= score) return false;
  all[day] = score;
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).sort().slice(-60))));
  } catch { /* storage is off: it was still a grand day */ }
  return true;
}
/** Days running, up to and including this one if it has been played. */
export function running(day: string): number {
  const all = past();
  const at = new Date(`${day}T12:00:00`);
  let n = 0;
  if (all[day] === undefined) at.setDate(at.getDate() - 1);
  while (all[today(at)] !== undefined) {
    n++;
    at.setDate(at.getDate() - 1);
  }
  return n;
}

export const dateOf = (day: string): string => new Date(`${day}T12:00:00`).toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' });

export function shareText(day: string, list: Entry[], link: string): string {
  const date = new Date(`${day}T12:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long' });
  return `Skerrylight, Pattern Day, ${date}\n${list.map((e) => `${e.mark} ${e.score ?? 0}`).join('  ')}\n${total(list)} of ${list.length * 100}\n${link}`;
}
