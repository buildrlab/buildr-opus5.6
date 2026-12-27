/*
 * After the week. What has happened since, a bit at a time: each of the eight has one new thing to say on each new morning, in this order, before
 * anything else. By the end the harbour, the school, the boats and the far field have all moved on, and Manus has been brought home.
 *
 * Whoever ticked `staying` has been there for all of it. Whoever ticked `leaving` has come back in the summer. Anything that isn't given under a mark has
 * to be true for both, so it says what has happened and not how long ago. Nothing may be said to have been built that cannot be seen from the road.
 */
import type { StoryLine } from '../core/types';
import type { PersonId } from './people';

const say = (...texts: string[]): StoryLine[] => texts.map((text) => ({ text, hold: Math.round((1.7 + text.length * 0.052) * 10) / 10 }));
/** By what she did in the week. The first mark she has is the one that counts. */
interface Which { by: Record<string, StoryLine[]>; else: StoryLine[] }
const by = (marks: Which['by'], otherwise: StoryLine[]): Which => ({ by: marks, else: otherwise });

const since: Record<PersonId, readonly (StoryLine[] | Which)[]> = {
  nora: [
    by({ leaving: say('You said you would come back in the summer. Everybody says the summer.', "There's your stone. I let nobody sit on it.") },
      say('You stayed. I thought I might have dreamt it, only I dream very plain things.', "That's your own stone there. It was anybody's before.")),
    say('We buried Manus where he can see the far field. Packie picked the place.', 'The half of the mainland came. Manus would have stood at the back.'),
    say("My grandfather never had a grave. Now his name is on my mother's stone.", 'It says: he got her there. The man charged by the letter, so we kept it short.'),
    say("I can whistle the first two notes. I did it this morning, and Bosun came.", 'He was very polite about it when he saw it was me.'),
    say('We light the harbour lamp every night now. We take it in turns.', 'The county wrote to ask who pays for the oil. We wrote back and said: you do.'),
  ],
  packie: [
    by({ leaving: say("You're back. The dog told the sheep, and the sheep told me.", 'I did both sides of the wall while you were away. I fell out with myself twice.') },
      say('Somebody was mending my wall in the night. It was very neat work.', "I don't know who it was. Don't tell me.")),
    say('I go up to Manus on a Sunday, and I tell him the scores.', "He doesn't answer. It's the best we ever got on."),
    say('Manus left a will, in that lovely writing. The far field is mine.', 'He put the gate in separately. He wanted me to know he remembered the gate.'),
    by({
      'packie-forty': say('I had lambs. I count them out loud now, the way you told me.', 'I got the same number twice. I had to sit down.'),
      'packie-kind': say('The ewe I bought to make you honest had twins.', "So now I'm two over. You'll have to tell a bigger lie."),
    }, say('The county wrote. They still want a number for the sheep.', 'I wrote back: more.')),
    say('A dealer came to look at the sheep. A new man, in a plain coat.', 'I showed him the gate. He said it was a good gate. I said it was better from the other side.'),
  ],
  sorcha: [
    by({ leaving: say("You're back. Good. Hold this.", 'I said to Tadhg you would be. He had a bet on it, with himself.') },
      say("Good, you're staying. So you can hold this.", "It's only for the morning. I have two boats to build after her.")),
    say("I made the box for Manus. I hadn't enough good wood.", 'Packie carried over his own planks. He was keeping them for himself. He said, let Manus go first.'),
    by({
      'boat-una': say('The big man came for his boat. He rowed home so slowly, I thought something was wrong.', 'He was only listening to her.'),
      'boat-dan': say('The first of the two boats is gone over to the mainland.', 'Nóra looked at her before she went. She said this one was a bit wide.'),
    }, say('The big man came for the Never, and he brought his wife to see her.', 'She asked him why it was called that. We all looked at the sea.')),
    say('The fish factory wrote. They said the job is still there if I want it.', 'I wrote back, and asked did they want a boat.'),
  ],
  tadhg: [
    by({ leaving: say("You're back! I saw you first. I was the first in the whole school to see you.") },
      say('You ticked stay! I saw it. You did a very small tick.', 'I would have done a big one.')),
    say("Mam says they'll keep the school if there's four of us. I'm asking everybody.", 'What age are you?'),
    say('I stopped at Manus today. I told him about the race.', "He's very good at listening. He was always good at it."),
    say("There's a family thinking of coming, and they have two girls. With me, that's three for the school.", 'I asked Mam could you be the fourth. She said you have your sums done.'),
    say('The two girls came to look at the island. One of them is faster than me.', "Only downhill. So I'm moving the race."),
    say("They're keeping the school! The teacher has to come over on the boat.", 'So I pray for big waves. Not very big. Only on Mondays.'),
  ],
  grainne: [
    by({
      'grainne-go': say("I'm home for the match. I'm in Dublin all week, in the bank. I have a chair, and it goes round.", 'I went round on it the once. The manager saw me.'),
      'grainne-stay': say('Dublin wrote again, to ask was I sure.', 'I put the letter under the ball, and I kicked the two of them over to Colm.'),
    }, say("I'm in the bank from Monday to Thursday. I sit at a window, and people try to get things past me.", "It's the same job.")),
    say('Packie has Manus\u2019s whistle now. He is a terrible referee.', 'He stopped the game to ask was everybody all right.'),
    say('The next island wants a match every year now, for Manus. There is a cup.', "It's Delia's sugar bowl. She wants it back after."),
    by({
      'grainne-go': say('I kept goal in Dublin, in front of two hundred people. It was very loud.', 'I kept looking round for Packie, asleep on the wall.'),
      'grainne-stay': say('I have Tadhg learning to keep goal. He is very fast.', 'He is so fast that he is never in it.'),
    }, say('My gloves have a hook of their own in the bank. The manager hung it himself.', 'He said the chair comes with the job, and the hook comes with me.')),
  ],
  colm: [
    by({ leaving: say('You got my letters, so. And you came anyway.', "I wrote that it was raining. I didn't want you coming for the weather.") },
      say("I've a letter for your house. It's the first in sixty years.", "It's only the county. I'm sorry. I wanted it to be something better.")),
    say('A bill came for Manus. I paid it, and I went up and told him.', 'I could nearly hear him thank me.'),
    say('I told the post office I have eight doors now. They sent me a form: which house is the new one?', 'I wrote: none of them.'),
    say('I went over to see my aunt\u2019s grave. I told her that her letter was delivered.', "Sixty years. It isn't the latest I ever saw. It's close."),
    say('They are keeping the boat. It goes every day, except when it doesn\u2019t.', 'They gave me a paper with the times on it. It is very good for lighting the fire.'),
  ],
  ingrid: [
    say('The county asked me how many live here. I said eight, and one dog, and one probable.', 'You are the probable. I may upgrade you.'),
    by({ leaving: say('I have corrected my book. You are not a probable. You are a migrant.', 'It goes away, and it comes back. It is not an insult. It is most of my favourites.') },
      say('I have corrected my book. You are not a probable any more. You are resident.', 'There are only nine of you. It is a rare thing to be.')),
    say('There are two corncrakes now in the far field. Packie left the corner long for them.', 'I went to Manus, and I read him the numbers.'),
    say('They played my tape for the judge, for Condy Boyce.', 'There is a lot of corncrake before the engine. The judge listened to it all. He asked for a copy.'),
  ],
  delia: [
    by({ leaving: say("There's your cup. I washed it every week you were gone.", "I wasn't expecting you. I was only ready.") },
      say("There's your cup. It has your own chip in it now, so you'll know it.", "That's you settled. You can't leave a chip.")),
    say('I still put out a plate for Manus, by mistake. Tadhg eats what is on it.', "So I can't call it a mistake any more."),
    say('I was over in the station, to sign a paper. My confession is up on the wall, in a frame.', 'I read it again. I was very good in it.'),
    by({
      'loom:good': say("The county man's mother saw the cloth. She wants one the same.", 'So we have an order, and I have no hands. Sit in to that loom.'),
      'loom:poor': say("The county man's mother wants one as well. She wants the hole in it.", "So don't get any better at it."),
    }, say("The county man's mother saw the cloth. She wants one the same.", "It was my father's last one. I told her she can come over and look at the loom.")),
  ],
};

/** The `n`th new thing they have to say once it is over, or nothing when they have said them all. */
export function newsFrom(who: PersonId, n: number, marks: readonly string[]): StoryLine[] | undefined {
  const it = since[who][n];
  if (!it || Array.isArray(it)) return it as StoryLine[] | undefined;
  const mark = Object.keys((it as Which).by).find((m) => marks.includes(m));
  return mark ? (it as Which).by[mark] : (it as Which).else;
}
