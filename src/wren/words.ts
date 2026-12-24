import type { PersonId } from '../story/people';

export const NAMES: Record<PersonId, string> = {
  nora: 'Nóra',
  packie: 'Packie',
  sorcha: 'Sorcha',
  tadhg: 'Tadhg',
  grainne: 'Gráinne',
  colm: 'Colm',
  ingrid: 'Ingrid',
  delia: 'Delia',
};
/** What gives each of them away, to somebody who has never met them. */
export const TELLS: Partial<Record<PersonId, string>> = {
  tadhg: '<b>Tadhg</b> is nine.',
  colm: '<b>Colm</b> is late with the post, and keeps looking at his watch.',
  grainne: '<b>Gráinne</b> has never walked anywhere she could skip.',
  packie: '<b>Packie</b> has a bad knee, and a hand to his back.',
  sorcha: '<b>Sorcha</b> rows all week. Watch the shoulders.',
};
export const WORDS = {
  start: "St Stephen's Day. The wren boys want somebody to carry the bush.",
  doors: ["Nóra's door", "Delia's door", "Ingrid's door"],
  bush: ['Raise the bush with the tune.', 'to lift it. Let go and it sinks.'],
  bushEnd: ['The wren is dizzy.', 'Up and down like a gull.', "She'd follow that bush anywhere."],
  freeze: ['Dance while the tune plays.', 'to dance. Let go the moment it stops!'],
  stop: ['Not a straw!', 'Still!', 'Hold it…', 'Nobody breathe!', 'Statues!'],
  caught: ['She saw that foot!', 'A straw moved!', 'Caught on one leg!'],
  freezeEnd: ['Delia has counted every straw.', 'Nearly statues.', 'Not a straw out of place.'],
  guess: 'Which of them is it?',
  right: ['Himself!', 'Found!', 'You know that walk!'],
  wrong: 'It was me over here!',
  late: 'Too slow! It was me.',
  join: ['Nóra has found a mask of her own.', "Delia won't be left behind.", 'Ingrid brings the camera, and a mask.'],
  next: ['On to the next door. They are all behind you.', 'One more door. Mind the wall.'],
  end: ['A small wren, and a warm fire.', 'They could hear you on the mainland.', 'The best wren in living memory.'],
};
