/** What is under the turf, with an ink drawing of each. The drawings are strokes on a 120 by 90 sheet. */
export interface Thing { id: string; title: string; text: string; from: string; art: string }

export const things: readonly Thing[] = [
  {
    id: 'penny', title: 'A silver penny', from: 'Pingin airgid',
    text: "A king's face, or a potato with a grievance. Sitric Silkbeard struck the first coins in Ireland, in Dublin, a thousand years ago. This one got as far as here and was dropped.",
    art: '<circle cx="60" cy="45" r="31"/><circle cx="60" cy="45" r="27" stroke-dasharray="1.5 4"/><path d="M50 62v-9c-6-4-8-12-5-19 3-8 13-11 20-7 6 3 7 9 6 14l4 6-5 2v5c-2 3-7 1-9 1v7"/><circle cx="62" cy="39" r="1.6"/><path d="M46 33c5-3 8-9 16-9M45 38c4-2 6-5 8-9"/>',
  },
  {
    id: 'pin', title: 'A ringed pin', from: 'Dealg fáinneach',
    text: 'Bronze, to hold a cloak shut in weather. You stick the pin through the wool and turn the ring under it. It still works. You check.',
    art: '<circle cx="60" cy="22" r="14"/><circle cx="60" cy="22" r="10"/><path d="M58 34 56 40l3 43 2 0 3-43-2-6zM57 46h6M57 50h6"/><path d="M70 12c3-2 6-1 7 2"/>',
  },
  {
    id: 'pipe', title: 'A clay pipe', from: 'Dúidín',
    text: "Teeth marks on the stem. They were handed out at wakes, filled, one to every caller, and it was thought bad manners to leave yours after you.\n\nSomebody left theirs after them.",
    art: '<path d="M20 58l58-9c4 0 5-3 6-8l4-19c6-4 16-3 20 1l-6 26c-3 11-13 14-22 11l-60 5z"/><path d="M88 22c5 3 14 4 20 1M92 30l3 12M99 31l-1 12M95 36c-4 0-4 4 0 5"/><path d="M24 57v6"/>',
  },
  {
    id: 'butter', title: 'A firkin of butter', from: 'Im portaigh',
    text: "People put butter down in wet ground to keep, and some of them forgot where. Hundreds of years on, it is still butter. In the sense that it is not anything else.\n\nBosun has had a lick. You did not see how long a lick.",
    art: '<path d="M34 30c0 18 3 36 7 46 10 6 28 6 38 0 4-10 7-28 7-46"/><ellipse cx="60" cy="30" rx="26" ry="9"/><path d="M42 27c4-9 11-12 18-12s15 4 19 12M36 46c14 6 34 6 48 0M38 60c12 6 32 6 44 0M47 38v36M60 39v39M73 38v36"/>',
  },
  {
    id: 'crotal', title: 'A bronze rattle', from: 'Crotal',
    text: 'Hollow, with a pebble or something like it shut up inside. It is nearly three thousand years old. Nobody alive knows what it was for.\n\nYou shake it. A cow, somewhere, looks up.',
    art: '<path d="M60 26c-20 2-24 28-12 44 6 9 18 9 24 0 12-16 8-42-12-44z"/><circle cx="60" cy="17" r="7"/><path d="M60 24v4M50 40c-3 8-2 18 3 25M60 34v36M70 40c3 8 2 18-3 25"/>',
  },
  {
    id: 'float', title: 'A glass float', from: 'Snámhán gloine',
    text: "Green glass, blown in Norway and tied to a net, until it wasn't. It has crossed the North Sea by itself and been buried by a storm. There is a little of the glassblower's breath in it still.",
    art: '<circle cx="60" cy="47" r="29"/><path d="M53 19c2-5 12-5 14 0M41 34c3-6 8-9 13-10M39 42l1-3"/><path d="M33 40c18 9 36 9 54 0M33 55c18 9 36 9 54 0M48 21c-7 17-7 35 0 52M72 21c7 17 7 35 0 52" stroke-dasharray="4 2"/>',
  },
  {
    id: 'sliotar', title: 'A ball of cow hair', from: 'Sliotar',
    text: 'Matted cow hair with a plait of horsehair round it. Balls like this come out of the bogs of Kerry and Sligo, and some of them are eight hundred years old.\n\nSo somebody stood in this field and lost the ball. You know exactly how they felt.',
    art: '<circle cx="60" cy="45" r="28"/><path d="M34 36c16-6 36-4 52 10M33 41c17-6 36-4 51 11M52 18c-8 16-6 38 6 55M57 17c-8 17-6 38 6 55"/><path d="M42 29l4 3M74 26l-3 4M44 60l4-3M78 62l-4-3M68 34l4 1M48 45l4 2M66 60l3 3"/>',
  },
  {
    id: 'button', title: 'A brass button', from: 'Cnaipe práis',
    text: "A lighthouse, a star, and a thread of navy wool still through the back. It came off a keeper's coat.\n\nThere is a coat at the back of a door in O'Malley's with one button that doesn't match.",
    art: '<circle cx="60" cy="45" r="30"/><circle cx="60" cy="45" r="25"/><path d="M53 63l4-27h6l4 27zM55 50h10M56 43h8M56 36v-6h8v6M58 30l2-5 2 5"/><path d="M42 40l3-1M42 32l4 2M78 40l-3-1M78 32l-4 2M44 66c5-3 9 2 16-1 6 3 10-2 16 1"/>',
  },
];
