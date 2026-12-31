/** The week as a few letters in an address, for taking it to another phone, and the marks of a day undone, for going back to one. */
import type { WeekSave } from './index';
import type { Chapter } from './types';

const MARK = /^[a-z0-9:_-]{1,40}$/i;
const whole = (n: unknown, most: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= most;

export function pack({ day, step, done, marks, morn, far }: WeekSave): string {
  const text = JSON.stringify([2, day, step, done ? 1 : 0, marks.join('.'), morn ?? [], far ?? day]);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Whatever is in an address was written by somebody: nothing but whole numbers and plain marks gets in. */
export function unpack(code: string, days: number): WeekSave | null {
  try {
    if (code.length > 6000) return null;
    const got = JSON.parse(atob(code.replace(/-/g, '+').replace(/_/g, '/'))) as unknown[];
    const [v, day, step, done, marks, morn, far] = got;
    if (v !== 2 || !whole(day, days) || !whole(step, 60) || typeof marks !== 'string') return null;
    if (!done && day >= days) return null;
    return {
      v: 2, day, step, done: !!done,
      marks: marks.split('.').filter((m) => MARK.test(m)).slice(0, 400),
      morn: Array.isArray(morn) ? morn.slice(0, days).map((n) => (whole(n, 400) ? n : null)) : [],
      far: whole(far, days) ? far : day,
    };
  } catch {
    return null;
  }
}

/** How far on one week is, to tell which of two is ahead. */
export const reach = (w: WeekSave): number => (w.done ? 1e6 : w.day * 100 + w.step);

/** Marks that no step names in so many words, and the day that leaves them. */
const LEFT: Readonly<Record<string, string>> = {
  lantern: 'flock', honest: 'field', crooked: 'field', strand: 'run', caught0: 'run', caught1: 'run', chase0: 'run', chase1: 'run', accused: 'run', mistaken: 'run', case: 'run', met: 'bignight',
};

/** What she had done and said by the morning of that day. */
export function marksBefore(week: WeekSave, chapters: readonly Chapter[], day: number): string[] {
  const count = week.morn?.[day];
  if (count !== undefined && count !== null) return week.marks.slice(0, count);
  // A week from before mornings were counted: leave out whatever belongs to that day or a later one.
  // What kind of step it is doesn't count: rowing to the pier on Monday is not Wednesday's race, and neither is a row of houses held up in a photograph.
  const said = (list: readonly Chapter[]) => JSON.stringify(list, (key, value: unknown) => (key === 'do' || key === 'show' ? undefined : value));
  const [before, after] = [said(chapters.slice(0, day)), said(chapters.slice(day))];
  // A mark is the name of a game and how it went, or what was found and what that was.
  const of = (m: string, text: string) => {
    const [name, what] = m.split(':');
    return text.includes(`"${name === 'seen' || name === 'clue' ? what : name}"`);
  };
  return week.marks.filter((m) => {
    const at = chapters.findIndex((c) => c.id === LEFT[m.split(':')[0]]);
    if (at >= 0) return at < day;
    return of(m, before) || !of(m, after);
  });
}
