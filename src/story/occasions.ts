/*
 * What they have to say on the days when their ordinary talk will not do: the morning nobody slept, the day after Manus was found, the gale, and
 * the big night. Nobody asks a favour on any of them. Nothing here is a clue, and nothing tells her what she has not been told.
 */
import type { StoryLine } from '../core/types';
import type { PersonId } from './people';

export type Occasion = 'thursday' | 'friday' | 'gale' | 'party';

const say = (...texts: string[]): StoryLine[] => texts.map((text) => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10 }));

/** One after another, and round again. */
const occasions: Record<Occasion, Record<PersonId, StoryLine[][]>> = {
  thursday: {
    nora: [say('I slept badly. So did the wind.')],
    packie: [say("Don't mind me. I was up counting.")],
    sorcha: [say("My hands are at it this morning, and my head isn't.")],
    tadhg: [say("I was awake the whole night. I'm only saying it in case you thought I wasn't.")],
    grainne: [say("I couldn't stop one this morning. My eyes are only half open.")],
    colm: [say('No post for you. I would tell you. I would tell you if there was.')],
    ingrid: [say('I have written nothing down yet. I am still on yesterday.')],
    delia: [say("You're out early, love. Did you eat? You did not.")],
  },
  friday: {
    nora: [
      say('Your gran sat in front of him at school, and I sat behind him.', "There's nobody in front of me now."),
      say("I'm not mending today. I'm only holding it."),
    ],
    packie: [
      say('I went up and put a stone on his side. In the daylight.', 'It felt very strange.'),
      say('I said good morning to his side of the wall. I was nine years late with it.'),
    ],
    sorcha: [
      say("I'm to make the box for him. It's the only thing I ever built that isn't meant to float."),
      say("If you see Tadhg sitting still, tell me. I'd want to know."),
    ],
    tadhg: [say('Mam says I can be sad and run at the same time.'), say('I ran past his house. I went slower than usual.')],
    grainne: [
      say('He blew for a foul on himself once. He ran into me, and he was very cross about it.'),
      say('Shake hands with everybody today, win or lose. He always watched for that.'),
    ],
    colm: [
      say('I walked up as far as his gate this morning, with the bag. I had nothing for him. It was only habit.'),
      say("They're all at their doors, and nobody has a word to say. I'm bringing that round to people."),
    ],
    ingrid: [
      say('The corner of his field is not cut. I went and thanked him. I was late.'),
      say('In my book he is under: kind, at a distance.'),
    ],
    delia: [say('Everybody is to eat. That is the only rule today.'), say('I have a plate too many out. I keep doing that.')],
  },
  gale: {
    nora: [say("Whisht. I'm watching."), say("If you see a light out there, don't shout. Only point.")],
    packie: [say("I'm dry on the one side. Give me a minute, and I'll turn round."), say('I never liked the sea. I told it so, today.')],
    sorcha: [
      say('Every boat I have is tied twice. Then I went back and tied them again.'),
      say("I tell Tadhg that wind is only air in a hurry. It's no help to either of us."),
    ],
    tadhg: [say("I'm to stay where Mam can see me. She can see me."), say('I can hear the roof breathing.')],
    grainne: [say("That wind took a ball off me. It hasn't brought it back."), say("I'd sooner be doing something. Is there nothing to be done?")],
    colm: [say("Everything in this bag is wet. I'll have to go round and read it out to people."), say('I still have my clips on. Well. The one of them.')],
    ingrid: [say('The bird was fine. I would like that written down.'), say('I am never cold. This is something else.')],
    delia: [say("There's more tea. There's always more tea. It's what I do."), say("Get in out of that. You're no use to anybody wet.")],
  },
  party: {
    nora: [say('Go on back down to them. I can hear it from here.'), say('My feet know that tune. The rest of me is staying where it is.')],
    packie: [say("My knee wants to dance. It hasn't asked the rest of me."), say('I told the sheep there would be music. They said they would see.')],
    sorcha: [say('I put down the hammer. I keep looking for it.'), say('Look at him go. He got that from nobody.')],
    tadhg: [say("I'm not going to bed. There's no box for it."), say('I went down to look at the county man. He waved. I think he was getting sick.')],
    grainne: [say("Mind your toes. I'm only used to boots."), say('I danced with Colm. He went to the wrong door twice.')],
    colm: [say("I'm off duty. If you have a letter on you, I can't see it."), say('I know all the steps. I only know them in the order of the houses.')],
    ingrid: [say('I have had three buns. I am told this is called mingling.'), say('At home we would be sitting down by now. This is better. Do not tell them.')],
    delia: [say("Did you eat? That wasn't a question."), say("If anybody says they're full, they're only being polite.")],
  },
};

/** What kind of a day it is to be stopping somebody for a chat, if it is not an ordinary one. `weekDay` is as in GameState. */
export function occasion({ weekDay, storm }: { weekDay?: number; storm: number }, party: boolean): Occasion | null {
  if (party) return 'party';
  return weekDay === 4 ? 'thursday' : weekDay === 5 ? 'friday' : weekDay === 6 && storm > 0.45 ? 'gale' : null;
}

/** The `turn`th thing they say on it. */
export function onOccasion(of: Occasion, who: PersonId, turn: number): StoryLine[] {
  const all = occasions[of][who];
  return all[Math.max(0, turn) % all.length];
}
