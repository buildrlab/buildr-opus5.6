/*
 * The main game: a week on an island off Donegal in 1980, one chapter a day. The words are in src/story/saga.ts, and
 * src/saga/index.ts plays them. A chapter is a list of steps, and each step is something she does.
 */
import type { StoryLine } from '../core/types';
import type { PersonId } from '../story/people';

/** Where a step can send her. A person's id means wherever that person is. */
export type SagaPlace = PersonId | 'landing' | 'pier' | 'pub' | 'pitch' | 'tomb' | 'lough' | 'wreck' | 'bench' | 'well' | 'castle' | 'summit' | 'launch' | 'fire'
  /** On the mainland. */
  | 'cliffs-end' | 'glen-top' | 'strand' | 'cave' | 'boat';

/** One of two or three things she can answer. */
export interface Reply {
  /** On the button, as she would say it. At most about 45 letters. */
  say: string;
  then: StoryLine[];
  /** Remembered for the rest of the week, for a later `If`. */
  mark?: string;
}

/** Lines that change with what was done or said earlier. The first whose mark is held is used, and `else` otherwise. */
export interface If {
  marks: Record<string, StoryLine[]>;
  else: StoryLine[];
}

export type Step =
  /** She is led to them, then the camera comes in close. A line without `who` is theirs; `who: 'You'` is hers. */
  | { do: 'talk'; to: PersonId; goal: string; lines: StoryLine[] | If; replies?: Reply[]; last?: StoryLine[] }
  | { do: 'go'; to: SagaPlace; goal: string; /** What she says there. */ lines?: StoryLine[]; /** The label on E, if she has to press it. */ act?: string; /** What she says on the way there, spread along the walk. */ way?: StoryLine[][] }
  /** One of the games. It counts however it goes, and the words after it know how it went (0..100, `good` from 60). */
  | { do: 'play'; id: string; goal: string; how?: string; good: StoryLine[]; poor: StoryLine[]; from?: PersonId }
  /** Puts people round a place, out of sight. They stay there till the next `gather` or the end of the day. */
  | { do: 'gather'; at: SagaPlace; who: Partial<Record<PersonId, 'stand' | 'sit' | 'sleep' | 'away'>>; leave?: Chapter['leaves'] }
  | { do: 'read'; title: string; irish?: string; body: string }
  | { do: 'scene'; id: 'boat' | 'gale' | 'dawn' | 'bignight' | 'slieveleague' | 'glengesh' | 'maghera' };

export interface Chapter {
  id: string;
  /** Dé Luain and so on, over the title. */
  day: string;
  title: string;
  irish: string;
  /** Whose day it is. */
  who: PersonId;
  /** The hour it opens at, 0..1 with noon at 0.5, and how wild it is. */
  hour: number;
  storm?: number;
  steps: Step[];
  /** What is different on the island from the next morning. Drawn by src/world, by name. */
  leaves?: 'smoke' | 'flock' | 'boats' | 'colours' | 'fire' | 'light' | 'music';
}
