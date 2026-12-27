/*
 * What the eight say to each other when she is only going by. Nothing here has to be heard: no clue, no direction, and nothing that points at who was in the far field.
 * It is ordinary to begin with. On Thursday they stop when she comes near, and once she is cleared one or two of them are a bit too kind.
 */
import type { Chapter } from '../saga/types';
import type { PersonId } from './people';

/** Metres within which it is murmured at all, within which the words are written up, and at which those who would sooner not be heard leave off. */
export const EARSHOT = 27, WORDS = 28, SHY = 7;

/** A step of the day, as what is done and to whom: `talk:sorcha`. The second time that day is `talk:sorcha:2`. */
export type StepRef = `${string}:${string}`;

export interface Remark {
  who: PersonId;
  text: string;
  /** Seconds until whoever is next. */
  hold: number;
  /** Who laughs at it. */
  laughs?: PersonId[];
}

export interface Overheard {
  id: string;
  /** The chapter it belongs to. */
  day: string;
  /** Not until this has been done today, and not once that has. */
  after?: StepRef;
  before?: StepRef;
  /** One of these has to have happened. */
  marks?: readonly string[];
  /** Under their breath, a good deal closer together. */
  hushed?: true;
  lines: Remark[];
  /** Said out loud in place of whatever was left, when she comes within `SHY`. Then they have nothing more to say. */
  shy?: Remark;
}

type Told = readonly [who: PersonId, text: string, ...laughs: PersonId[]];
const remark = ([who, text, ...laughs]: Told): Remark => ({ who, text, hold: Math.round((1.3 + text.length * 0.052) * 10) / 10, ...(laughs.length ? { laughs } : {}) });
const between = (id: string, day: string, told: readonly Told[], more: Pick<Overheard, 'after' | 'before' | 'marks' | 'hushed'> & { shy?: Told } = {}): Overheard => {
  const { shy, ...rest } = more;
  return { id, day, ...rest, lines: told.map(remark), ...(shy ? { shy: remark(shy) } : {}) };
};

export const overheard: readonly Overheard[] = [
  /* ---------- Monday: somebody is off the boat ---------- */
  between('visitor', 'home', [
    ['delia', "There's a woman off the boat. With a dog."],
    ['packie', 'Is the dog from the county?'],
    ['delia', 'He had no papers with him.', 'packie'],
  ]),
  between('hen', 'home', [
    ['grainne', 'Your hen is on the pitch again, Delia.'],
    ['delia', 'Is she any good?'],
    ['grainne', "She's better than Packie. She comes off her line.", 'delia'],
  ]),
  between('gate', 'home', [
    ['sorcha', 'Whose turn is it to shut that gate?'],
    ['tadhg', 'Yours.'],
    ['sorcha', 'And who was last through it?'],
    ['tadhg', "That's a different question."],
  ]),
  between('debt', 'home', [
    ['packie', 'I owe you two pounds since Easter.'],
    ['sorcha', 'It was three.'],
    ['packie', 'I was hoping you had it down as one.', 'sorcha'],
  ]),
  between('nine', 'home', [
    ['ingrid', 'I have counted the new one. She makes nine.'],
    ['delia', "She's only visiting."],
    ['ingrid', 'I was also only visiting.'],
  ]),
  between('form', 'home', [
    ['grainne', 'What did you do with your form?'],
    ['sorcha', 'I have it under the glue tin.'],
    ['grainne', 'And what does it say?'],
    ['sorcha', "It says the bench isn't level.", 'grainne'],
  ], { after: 'read:' }),

  /* ---------- Tuesday: two chimneys, and then three ---------- */
  between('socks', 'flock', [
    ['nora', 'Packie lit his fire.'],
    ['delia', 'He says it was to dry his socks.'],
    ['nora', 'Which one of them?', 'delia'],
  ], { after: 'talk:packie' }),
  // Everybody knows who goes round the roofs, and nobody is let say it.
  between('ladder', 'flock', [
    ['sorcha', 'Somebody had my ladder out last night.'],
    ['packie', 'Is it back?'],
    ['sorcha', 'It is. With the mud wiped off it.'],
    ['packie', 'Then you never saw it go.'],
  ]),
  between('price', 'flock', [
    ['packie', 'What would you give for my old ewe?'],
    ['grainne', 'Are you selling her?'],
    ['packie', "I am not. I'd like to be able to tell her.", 'grainne'],
  ]),
  between('scone', 'flock', [
    ['colm', 'One of your scones came back, Delia.'],
    ['delia', 'Who sent it back?'],
    ['colm', 'The dentist.', 'colm'],
  ]),
  between('bed', 'flock', [
    ['tadhg', 'I saw something last night.'],
    ['sorcha', 'You were in bed last night.'],
    ['tadhg', "That's where I saw it from."],
  ]),
  between('cloth', 'flock', [
    ['nora', 'Is she any use at the loom?'],
    ['delia', "She is. Hers is straighter than mine."],
    ['nora', 'Will you tell her that?'],
    ['delia', 'I will not. She might stop.', 'nora'],
  ], { after: 'play:loom', marks: ['loom:good'] }),
  between('holes', 'flock', [
    ['nora', 'What net is that on your loom, Delia?'],
    ['delia', "It's cloth. It's her first."],
    ['nora', 'Pity. I could have caught something in it.', 'delia'],
  ], { after: 'play:loom', marks: ['loom:poor'] }),

  /* ---------- Wednesday: the boat ---------- */
  between('coat', 'boat', [
    ['nora', 'You passed Manus on the road.'],
    ['packie', 'I passed a coat.'],
    ['nora', 'Did you say anything?'],
    ['packie', 'I said it to the wall.'],
  ], { before: 'scene:adrift' }),
  between('pot', 'boat', [
    ['sorcha', 'Did you ever get back the big pot?'],
    ['delia', 'I got back the lid.'],
    ['sorcha', 'And the rest of it?'],
    ['delia', "Colm says it's in the post.", 'sorcha'],
  ]),
  // Said out loud, in front of anybody. On Thursday it will sound different.
  between('corner', 'boat', [
    ['ingrid', 'If Manus mows the corner with the nest, I will kill him.'],
    ['delia', 'Did you tell him that?'],
    ['ingrid', 'Twice. The second time he took off his hat.', 'delia'],
  ], { before: 'scene:adrift' }),
  between('net', 'boat', [
    ['tadhg', 'Is the net finished yet, Nóra?'],
    ['nora', 'Nearly.'],
    ['tadhg', 'You said that when I was six.'],
    ['nora', 'I was nearer then.'],
  ]),
  between('list', 'boat', [
    ['grainne', 'Are we all in your book, or is it only birds?'],
    ['ingrid', 'You are under: noisy, on grass.', 'grainne'],
  ]),
  between('called-una', 'boat', [
    ['packie', 'What did she call the boat?'],
    ['delia', 'The Una.'],
    ['packie', 'Has anybody told Nóra?'],
    ['delia', "I'm baking first."],
  ], { after: 'talk:sorcha:2', marks: ['boat-una'], before: 'scene:adrift' }),
  between('called-dan', 'boat', [
    ['packie', 'The Dan Coyle. Are we let say that now?'],
    ['delia', 'The tar is wet. Say it quietly.'],
  ], { after: 'talk:sorcha:2', marks: ['boat-dan'], before: 'scene:adrift' }),
  between('called-late', 'boat', [
    ['packie', 'Better Late. Is that the boat, or the county?'],
    ['delia', "It's yourself, Packie. Your tea is cold.", 'packie'],
  ], { after: 'talk:sorcha:2', marks: ['boat-late'], before: 'scene:adrift' }),
  between('race-won', 'boat', [
    ['tadhg', 'She beat two men!'],
    ['grainne', 'She did. Shut your mouth, now, till they pass.'],
    ['tadhg', "It's shut. It's only smiling.", 'grainne'],
  ], { after: 'play:row', marks: ['row:good'] }),
  between('race-lost', 'boat', [
    ['tadhg', 'There were two of them. That is cheating.'],
    ['grainne', "It isn't. It's only bad manners."],
  ], { after: 'play:row', marks: ['row:poor'] }),
  between('lantern', 'boat', [
    ['nora', 'Packie left a lantern out for Manus.'],
    ['delia', "He'll say he forgot it there."],
    ['nora', 'He has said it already. Twice.', 'delia'],
  ], { after: 'talk:manus' }),

  /* ---------- Thursday, early: nobody slept, and nobody will say why. Each of them was up to something harmless ---------- */
  between('counting', 'field', [
    ['delia', 'You were out late, Packie.'],
    ['packie', 'I was counting.'],
    ['delia', 'You went the wrong way for sheep.'],
    ['packie', 'They might have moved.'],
  ], { before: 'search:farfield', hushed: true, shy: ['packie', 'Soft morning.'] }),
  between('reading', 'field', [
    ['sorcha', 'Your lamp was lit till all hours, Colm.'],
    ['colm', 'I was reading.'],
    ['sorcha', 'What were you reading?'],
    ['colm', 'An envelope.'],
  ], { before: 'search:farfield', hushed: true, shy: ['colm', 'Is that the time?'] }),
  between('whispering', 'field', [
    ['tadhg', 'Why is everybody whispering?'],
    ['grainne', "Nobody's whispering."],
    ['tadhg', 'You are. That was one.'],
  ], { before: 'search:farfield', hushed: true, shy: ['grainne', 'Morning. Lovely morning.'] }),
  between('feet', 'field', [
    ['grainne', 'I heard feet on the road last night.'],
    ['delia', 'Everybody heard feet. Nobody had any.'],
    ['grainne', 'Did you look out?'],
    ['delia', 'I looked at the curtain.'],
  ], { before: 'search:farfield', hushed: true, shy: ['delia', "There you are, love. You're up early."] }),
  between('nothing', 'field', [
    ['nora', 'You have the look of no sleep.'],
    ['ingrid', 'No sleep is my work.'],
    ['nora', "It isn't mine."],
  ], { before: 'search:farfield', hushed: true, shy: ['ingrid', 'Good morning. We were saying nothing.'] }),

  /* ---------- Thursday: she is brought down the hill past them ---------- */
  between('hands', 'field', [
    ['delia', "That's her, with the sergeant."],
    ['packie', "Don't look."],
    ['delia', "I'm not. What has she on her hands?"],
    ['packie', 'Clay. The same as myself.'],
  ], { after: 'talk:sergeant', hushed: true, shy: ['delia', 'Has nobody a coat for that girl?'] }),
  between('canvas', 'field', [
    ['grainne', 'What do we know about her?'],
    ['sorcha', 'She can hold canvas.'],
    ['grainne', "That isn't what they'll ask."],
  ], { after: 'talk:sergeant', hushed: true, shy: ['sorcha', 'Mind your step there. It is wet.'] }),
  between('they', 'field', [
    ['colm', "They're saying she was up there on her own."],
    ['nora', 'Who is they?'],
    ['colm', 'Well. Myself.'],
    ['nora', 'Then they can stop.'],
  ], { after: 'talk:sergeant', hushed: true, shy: ['nora', 'Keep your back straight. You are nearly down.'] }),

  /* ---------- Thursday night: from the windows, as she goes by in the dark ---------- */
  between('window', 'run', [
    ['sorcha', 'Come away from that window.'],
    ['tadhg', "I'm not at it."],
    ['sorcha', 'Then who is breathing on it?'],
  ], { after: 'scene:out', before: 'search:keel', hushed: true }),
  between('running', 'run', [
    ['delia', 'Is that her?'],
    ['packie', "That's a gate."],
    ['delia', 'The gate is running, Packie.'],
  ], { after: 'scene:out', before: 'search:keel', hushed: true }),
  between('cabbages', 'run', [
    ['grainne', "There's a guard in my cabbages."],
    ['sorcha', 'Which one?'],
    ['grainne', 'The one who keeps saying sorry.', 'sorcha'],
  ], { after: 'scene:out', before: 'search:keel', hushed: true }),
  between('plate', 'run', [
    ['delia', 'Will I leave a scone out on the wall?'],
    ['nora', 'For her, or for the guards?'],
    ['delia', 'I have enough made.'],
  ], { after: 'scene:out', before: 'search:keel', hushed: true }),
  between('dark', 'run', [
    ['nora', 'Put out that lamp, Colm.'],
    ['colm', "I'm reading."],
    ['nora', "You're looking. So am I. Put it out."],
  ], { after: 'scene:out', before: 'search:keel', hushed: true }),

  /* ---------- Friday, first thing: it was not her ---------- */
  between('spoons', 'run', [
    ['delia', 'I never thought it. Not for one minute.'],
    ['grainne', 'You hid the good spoons.'],
    ['delia', 'I was cleaning them.'],
  ], { after: 'talk:sergeant', shy: ['delia', "There she is! You're very thin, love."] }),
  between('minded', 'run', [
    ['tadhg', 'Was she arrested, or was she not?'],
    ['nora', 'She was minded.'],
    ['tadhg', 'I get minded. I never got a sergeant.', 'nora'],
  ], { after: 'talk:sergeant' }),
  between('say-nothing', 'run', [
    ['colm', 'What would you say to her?'],
    ['sorcha', 'Sorry.'],
    ['colm', 'And after that?'],
    ['sorcha', "I'd wait and see if that worked."],
  ], { after: 'talk:sergeant', shy: ['colm', 'You are looking very well. For a person.'] }),

  /* ---------- Friday: games for Manus, and a great deal of baking ---------- */
  between('dozen', 'match', [
    ['sorcha', 'Nine scones? For the one woman?'],
    ['delia', 'I locked my door on Thursday night.'],
    ['sorcha', 'We all did.'],
    ['delia', "That's one for every hour of it."],
  ], { shy: ['delia', 'You will have a scone. You will have two.'] }),
  between('gift', 'match', [
    ['packie', 'Would she like a sheep, do you think?'],
    ['nora', 'What would she do with a sheep?'],
    ['packie', 'She could look at it. I find it a help.'],
  ], { shy: ['packie', 'You can stand on my grass any time.'] }),
  between('beetle', 'match', [
    ['tadhg', 'I told the sergeant I saw her. It was to help.'],
    ['grainne', 'She knows that.'],
    ['tadhg', "I'm giving her my beetle."],
    ['grainne', 'The busy one?'],
  ]),
  between('catalogue', 'match', [
    ['colm', "There's post here for Manus."],
    ['nora', 'What is it?'],
    ['colm', 'Seeds.'],
    ['nora', 'Then somebody had better plant them.'],
  ]),
  between('mowing', 'match', [
    ['ingrid', 'Who will mow the far field now?'],
    ['packie', 'I will. I know where he stopped.'],
    ['ingrid', 'Thank you. I am saying it this time.'],
  ]),
  between('match-won', 'match', [
    ['ingrid', 'I have added up the scores. Twice.'],
    ['tadhg', 'Did we win?'],
    ['ingrid', 'Both times.', 'tadhg'],
  ], { after: 'play:match', marks: ['match:good'] }),
  between('match-lost', 'match', [
    ['tadhg', 'We only lost by the scores.'],
    ['ingrid', 'That is how it is counted.'],
    ['tadhg', 'Who decided that?'],
  ], { after: 'play:match', marks: ['match:poor'] }),

  /* ---------- Friday night: the story ---------- */
  between('eye', 'balor', [
    ['tadhg', 'Nóra does the eye wrong.'],
    ['grainne', 'How does it go?'],
    ['tadhg', 'Like this.'],
    ['grainne', "That's only you being tired.", 'grainne'],
  ], { before: 'talk:sorcha' }),
  between('puca', 'balor', [
    ['colm', 'Do you believe in the Púca, Ingrid?'],
    ['ingrid', 'No.'],
    ['colm', 'Would you go past the lough at night?'],
    ['ingrid', 'Also no.', 'colm'],
  ], { before: 'talk:sorcha' }),
  between('frighten', 'balor', [
    ['sorcha', "You'll only frighten him, with that story."],
    ['nora', "It's not him I'm trying to frighten."],
    ['sorcha', 'I was only asking.', 'nora'],
  ], { before: 'talk:nora' }),
  between('egg', 'balor', [
    ['sorcha', 'I told her I never believed it.'],
    ['delia', 'And did you?'],
    ['sorcha', 'For as long as it takes to boil an egg.'],
    ['delia', 'Hard or soft?'],
  ], { before: 'talk:sorcha', shy: ['sorcha', 'Eggs. We were talking about eggs.'] }),
  between('breath', 'balor', [
    ['delia', 'You blew it well today.'],
    ['packie', 'I had no breath left after.'],
    ['delia', "It wasn't the whistle did that."],
  ], { before: 'talk:sorcha' }),

  /* ---------- Saturday: the gale, with three of them out in it ---------- */
  between('floor', 'gale', [
    ['sorcha', 'Did you wash that floor again, Delia?'],
    ['delia', 'It was dirty.'],
    ['sorcha', 'There is hardly any of it left.'],
  ], { before: 'play:callout' }),
  between('middling', 'gale', [
    ['tadhg', 'Is it a bad one?'],
    ['delia', "It's a middling one. Go in and eat."],
    ['tadhg', 'You said that the last time.'],
    ['delia', "And you're still here. Go in and eat."],
  ], { before: 'play:callout' }),
  between('swim', 'gale', [
    ['grainne', "Packie can't swim."],
    ['sorcha', "Good. He'll stay in the boat."],
  ], { before: 'play:callout' }),
  between('fastest', 'gale', [
    ['tadhg', 'I could row out. I am the fastest.'],
    ['grainne', 'You are. Who would mind the dog?'],
    ['tadhg', 'I suppose.'],
  ], { before: 'play:callout' }),
  between('prayers', 'gale', [
    ['packie', 'I was not frightened.'],
    ['ingrid', 'You said eleven prayers. I counted.'],
    ['packie', 'Two of them were for you.'],
  ], { after: 'play:callout' }),
  between('clip', 'gale', [
    ['colm', 'I lost a bicycle clip out there.'],
    ['delia', 'The sea can have it.'],
    ['colm', 'It has only the one. It will be back.', 'delia'],
  ], { after: 'play:callout' }),
  between('heaviest', 'gale', [
    ['packie', 'She came out in that for me.'],
    ['sorcha', 'There were three of you in it.'],
    ['packie', 'I was the heaviest.', 'sorcha'],
  ], { after: 'play:callout', shy: ['packie', 'Is the wind at you there? I can build you a wall.'] }),

  /* ---------- Sunday: the big night ---------- */
  between('householders', 'bignight', [
    ['colm', 'You put down all the sheep, Packie.'],
    ['packie', 'They live here.'],
    ['colm', 'It says householders.'],
    ['packie', 'They have all been in the house.', 'colm'],
  ]),
  between('buns', 'bignight', [
    ['sorcha', 'How is the county man getting on?'],
    ['delia', 'He had a bun.'],
    ['sorcha', 'And?'],
    ['delia', "He had another bun. We're winning.", 'sorcha'],
  ], { before: 'talk:colm:2' }),
  between('longer', 'bignight', [
    ['tadhg', 'What did you put on your form?'],
    ['ingrid', 'I wrote: a little longer.'],
    ['tadhg', 'How long is that?'],
    ['ingrid', 'Six years, so far.'],
  ]),
  between('knee', 'bignight', [
    ['sorcha', 'Packie is looking for somebody to dance with.'],
    ['grainne', 'What about the bad knee?'],
    ['sorcha', "He's asking it as well.", 'grainne'],
  ]),
  between('goal', 'bignight', [
    ['packie', 'Who will keep goal when she goes?'],
    ['delia', 'You will.'],
    ['packie', 'I have a knee.'],
    ['delia', 'You have two.'],
  ], { after: 'talk:grainne', marks: ['grainne-go'] }),
  between('fridays', 'bignight', [
    ['packie', 'Both, she told them. Dublin and here.'],
    ['delia', 'I never knew you were let say both.'],
    ['packie', 'I had two dinners once. It was grand.', 'delia'],
  ], { after: 'talk:grainne', marks: ['grainne-both'] }),
  between('ask-the-dog', 'bignight', [
    ['tadhg', 'Is she staying?'],
    ['sorcha', "You're not to ask her."],
    ['tadhg', 'I was only going to ask the dog.'],
  ], { before: 'talk:colm:2', shy: ['tadhg', 'Hello, Bosun. No reason.'] }),
  between('fuss', 'bignight', [
    ['delia', "Don't be making a fuss of her."],
    ['colm', "I'm not."],
    ['delia', 'You sent her a card. She lives up the road.'],
  ], { shy: ['colm', "There's no fuss here. Will you have my coat?"] }),
];

/** Where in the day a step is, or -1. */
export function stepAt(day: Chapter, ref: StepRef): number {
  const [act, to, nth = '1'] = ref.split(':');
  let left = Number(nth);
  return day.steps.findIndex((s) => {
    const its = 'to' in s ? s.to : 'id' in s ? s.id : 'at' in s ? s.at : '';
    return s.do === act && its === to && --left === 0;
  });
}

/**
 * What could be said just now, those that belong to this moment first. `step` is the one she is on, and `marks` are the week's:
 * put `heard:<id>` among them once one has been started, and it will not come round again.
 */
export function toOverhear(day: Chapter, step: number, marks: readonly string[]): Overheard[] {
  const id = day.id.replace('before-', '');
  const rank = (o: Overheard) => (o.after ? 2 : 0) + (o.marks ? 1 : 0);
  return overheard
    .filter((o) => {
      if (o.day !== id || marks.includes(`heard:${o.id}`) || (o.marks && !o.marks.some((m) => marks.includes(m)))) return false;
      const from = o.after ? stepAt(day, o.after) : -1, to = o.before ? stepAt(day, o.before) : -1;
      return (!o.after || (from >= 0 && step > from)) && (to < 0 || step < to);
    })
    .sort((a, b) => rank(b) - rank(a));
}
