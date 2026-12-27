/*
 * The main game: a week on an island off Donegal in 1980, one chapter a day. The words are in src/story/saga.ts, and
 * src/saga/index.ts plays them. A chapter is a list of steps, and each step is something she does.
 */
import type { StoryLine } from '../core/types';
import type { AnyId, PersonId } from '../story/people';

/** Where a step can send her. A person's id means wherever that person is. */
export type SagaPlace = PersonId | 'pen' | 'landing' | 'hull' | 'pier' | 'pub' | 'pitch' | 'tomb' | 'lough' | 'wreck' | 'bench' | 'well' | 'castle' | 'summit' | 'launch' | 'fire' | 'farfield' | 'keel' | 'lockup' | 'cell' | 'cell-door' | 'cell-window' | 'cell-under' | 'ingrid-door' | 'loom'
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

/** A page of her notebook, for the far field. */
export type ClueId = 'stick' | 'moss' | 'raddle' | 'docket' | 'hand' | 'sworn' | 'tape' | 'keel';
export interface Clue {
  id: ClueId;
  /** Two or three words, on the button. */
  name: string;
  /** What she wrote down, in her own words. Under twenty of them. */
  note: string;
}

/** Somebody she could name, and what comes of naming the wrong one: a hurt answer, or a good one. */
export interface Suspect { id: AnyId; name: string; wrong?: StoryLine[] }

/** Something he says for himself, and the page that will not let him. */
export interface Claim {
  /** What he says, and what she has to show, over the notebook while she looks for it. */
  lie: string;
  says: StoryLine[];
  /** Any of these will do. */
  proof: ClueId[];
  /** When she has him. */
  broken: StoryLine[];
  /** His easy answer to a page that does not fit, and to any that has none of its own. */
  wrong: Partial<Record<ClueId, StoryLine[]>>;
  otherwise: StoryLine[];
}

export type Step =
  /** She is led to them, then the camera comes in close. A line without `who` is theirs; `who: 'You'` is hers. */
  | { do: 'talk'; to: AnyId; goal: string; lines: StoryLine[] | If; replies?: Reply[]; /** The replies are the boxes of the county's form for this house, and she puts the tick in one herself. */ form?: string; last?: StoryLine[] | If; /** Goes in the notebook. */ clue?: ClueId; /** It begins by itself, straight out of the scene before. */ now?: true; near?: number; /** The label on E, when she would not know their name yet. */ act?: string }
  | { do: 'go'; to: SagaPlace; goal: string; /** What she says there. */ lines?: StoryLine[]; /** The label on E, if she has to press it. */ act?: string; /** What she says on the way there, spread along the walk. */ way?: StoryLine[][]; /** Over ground she has only just crossed: the picture dips, and she has this many metres left to walk. */ near?: number }
  /** One of the games. It counts however it goes, and the words after it know how it went (0..100, `good` from 60). */
  | { do: 'play'; id: string; goal: string; near?: number; how?: string; good: StoryLine[]; poor: StoryLine[]; from?: PersonId }
  /** Puts people round a place, out of sight. They stay there till the next `gather` or the end of the day. */
  | { do: 'gather'; at: SagaPlace; who: Partial<Record<AnyId, 'stand' | 'sit' | 'sleep' | 'away' | 'lie' | 'bun'>>; leave?: Chapter['leaves']; /** Who is in the pub's doorway, looking out. */ door?: AnyId; /** The hour and the storm the sky has moved on to, a while after this. A day with an hour here goes only by these. */ hour?: number; storm?: number }
  | { do: 'read'; title: string; irish?: string; body: string; /** Somewhere outside, while she reads it. */ hear?: 'bird-stops'; /** In crayon, by somebody of nine, with a picture. */ look?: 'crayon' }
  /** Things to find about a place, in any order. She has to look at each. */
  | { do: 'search'; at: SagaPlace; goal: string; finds: { /** Where, too, for the four in the field and the keel. */ clue?: ClueId; /** In the cell, where there is no clue. */ spot?: 'wall' | 'bunk' | 'window' | 'door'; act: string; lines: StoryLine[] }[]; /** Once she has the last of them. */ done?: StoryLine[] }
  /** Across a table from the sergeant. Each answer weighs on her, 0 (straight) to 3 (a lie, and he knows it). */
  | { do: 'question'; opening: StoryLine[]; asks: { lines: StoryLine[] | If; replies: (Reply & { weight: 0 | 1 | 2 | 3 })[]; clue?: ClueId }[]; /** What he says at the end, by how it went. */ straight: StoryLine[]; crooked: StoryLine[]; /** Those who come in to say it was them, in order. `who` is whoever speaks. */ confess: { who: PersonId; lines: StoryLine[] }[]; last: StoryLine[] }
  /** She goes after somebody with a lantern, up the hill at night, without being seen. `lines` are hers, spread along the way, `looks` is what she thinks each time he stops and turns,
   *  `near` is for when she is too close, and `lost` for when his light goes out at the end of it. It can't be failed: he covers his light and waits until he hears nothing. */
  | { do: 'follow'; to: string; goal: string; how: string; lines: StoryLine[]; looks: StoryLine[][]; near: StoryLine[]; lost: StoryLine[] }
  /** Over the island in the dark with the guards after her: see src/chase. */
  | { do: 'chase'; to: SagaPlace; goal: string; how: string; /** Said when they get her, one lot at a time, before she slips them again. */ caught: StoryLine[][]; good: StoryLine[]; poor: StoryLine[]; /** 0 the first time, 1 once they are stirred up. */ heat: 0 | 1 }
  /** Ingrid's recorder: she winds through the night and stops it where something is wrong. */
  | { do: 'tape'; goal: string; how: string; /** Stopped at the wrong place. */ wrong: StoryLine[]; /** Or after it, where there is only the sea. */ quiet: StoryLine[]; right: StoryLine[] | If; clue: ClueId }
  /** Who, and then how she knows. */
  | { do: 'accuse'; to: AnyId; goal: string; opening: StoryLine[]; ask: string; suspects: Suspect[]; right: AnyId; named: StoryLine[]; claims: Claim[]; confess: StoryLine[] }
  | { do: 'scene'; id: 'boat' | 'gale' | 'dawn' | 'bignight' | 'cell' | 'out' | 'taken' | 'slieveleague' | 'glengesh' | 'maghera' | 'fog' | 'roof' | 'morning' | 'adrift' | 'crew' | 'strand' }
  /** The last of Sunday. The goal is for whoever comes back to it. */
  | { do: 'scene'; id: 'lamp'; goal: string };

export interface Chapter {
  id: string;
  /** Dé Luain and so on, over the title. */
  day: string;
  title: string;
  irish: string;
  /** Whose day it is. */
  who: AnyId;
  /** The hour it opens at, 0..1 with noon at 0.5, and how wild it is. */
  hour: number;
  storm?: number;
  steps: Step[];
  /** What is different on the island from the next morning. Drawn by src/world, by name. */
  leaves?: 'smoke' | 'flock' | 'boats' | 'colours' | 'fire' | 'light' | 'music';
}
