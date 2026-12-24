# Story outline (owner: music and story thread)

## In one breath
Your grandmother left you her dog, Bosun, and a three-note whistle to call him by. Neither of you knows
that the whistle is the missing piece of a tune five lighthouse keepers played across this island every night.
You have been carrying the ending since the first minute of the game.

## What happened (the player pieces this together)
- Five keepers, five lights. At lighting-up each keeper played one part of a tune over the water, so that
  the other four knew they were all right. They called it **the round**.
- One child lived on the island, Una. Her mother died, so the five raised her. At the end of every round
  all five stopped for **three beats**, and Una, wherever she was, whistled three notes: I'm in, I'm safe.
  Then the night's page in the watch book was closed with two words: **"All in."**
- 20 January: Una has a fever. Dan Coyle takes her to the mainland in a storm, all five lamps burning to see them
  across. Her dog, Bosun, jumps in after her.
- In spring, boards from the boat come ashore. No word ever does. The keepers never write "All in" again, and
  never close the gap in the tune.
- The lights are shut down by order. The five play it once more, leave the space, and go.
- What only the player knows: she lived. Dan landed her, went back to tell them, and was lost doing it. The fever took
  the island from her and left her two things: a dog's name and a whistle. She named every dog she ever had
  Bosun. She thought the whistle was how you call a dog. She was your gran.

## Ending
Fifth light. The storm breaks and all five parts play the round together for the first time. It reaches the gap, and
**the music stops and waits for you**. The only prompt is the whistle key you've used all game. You whistle. The
tune comes home (it has never once resolved until now), the wildlife answers, dawn. You write the last
line in the watch book: "All in."

## What this needs from gameplay
1. **Exactly five lighthouses**, any order. Site index 0-4 picks the keeper.
2. **A whistle button from the first 30 seconds** (suggest Q or a touch button) that calls the dog. Emit
   `player:whistle`; audio plays the three notes. This is the whole trick, so teach it before anything else.
3. The dog is **Bosun**. Name him in the opening. The second light reveals that Una's dog was Bosun too.
4. Each lighting shows two short cards: the **keeper's own page** (depends on which lighthouse) and then the **watch
   book page** (depends on how many are lit, 1-5). The plot is in the second, so it builds in the right order whatever
   the route.
5. About ten optional small finds at ruins, the beach and paths. None is needed to understand the ending.
6. At five lit: cards, then `ending:gap` (audio holds, UI shows only the whistle key), player whistles,
   `ending:resolved`, dawn, last card.
7. The island is **Inishfan** on every seed. "No two charts of it agree" explains why everyone's differs.
8. A reward for the curious: if the player whistles inside the gap at any time earlier, audio emits
   `whistle:answered`. World and life could answer it: grass bows, birds lift, the dog sits up.

## The five lights (index: light, keeper, their part)
| # | Light | Keeper | Part | Flash |
|---|---|---|---|---|
| 0 | The Landing Light | Josie Breen | concertina | one long every 6 s |
| 1 | The Blind Light | Peg Gannon | harp | two quick every 8 s |
| 2 | The Norwegian's Light | Matthias Holm | cello | one slow every 10 s |
| 3 | The Glass Light | Fintan Moy | tuned lamp glasses | three quick every 9 s |
| 4 | The Singing Light | Brid Lacey | her voice | long, short every 8 s |
