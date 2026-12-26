/*
 * What the week is for: eight houses, and on Sunday each is asked whether it would go or stay. She gives them reasons to stay, one after another.
 * A house is won when the day that belongs to it is over. The row of eight is on screen all week, large on the card for each day, and by name in the menu.
 */
export interface House {
  id: string;
  name: string;
  /** The chapter that wins it. */
  day: string;
  /** What they have now that they had not before. */
  why: string;
}

/** In the order she wins them. */
export const HOUSES: readonly House[] = [
  { id: 'una', name: 'Yours', day: 'home', why: 'It was Una\u2019s. The fire is lit in it.' },
  { id: 'packie', name: 'Packie', day: 'flock', why: 'His sheep are down on the near grass, and not for sale.' },
  { id: 'delia', name: 'Delia', day: 'flock', why: 'There is somebody to sit in to the loom.' },
  { id: 'sorcha', name: 'Sorcha and Tadhg', day: 'boat', why: 'She has built a boat that other people want.' },
  { id: 'ingrid', name: 'Ingrid', day: 'run', why: 'The corncrake has its corner of the far field, for good.' },
  { id: 'grainne', name: 'Gráinne', day: 'match', why: 'There is a team to keep goal for.' },
  { id: 'nora', name: 'Nóra', day: 'balor', why: 'After sixty years, she knows that Una lived.' },
  { id: 'colm', name: 'Colm', day: 'gale', why: 'The letter is delivered.' },
];

/** The ones won once `day` is over, for the card of the morning after. */
export const wonOn = (day: string | undefined): House[] => HOUSES.filter((h) => h.day === day);

const house = '<svg viewBox="0 0 20 18" aria-hidden="true"><path class="wall" d="M2 8.2 10 2l8 6.2V17H2Z"/><path class="pane" d="M7.4 10.2h5.2v4H7.4Z"/><path class="stack" d="M14 5.1V1.6h2v5"/></svg>';

/** A row of eight, `lit` of them with a light in the window, and the last `fresh` of those lighting up now. */
export const row = (lit: number, fresh = 0): string =>
  `<div class="houses" role="img" aria-label="${lit} of ${HOUSES.length} houses have a reason to stay">${HOUSES.map((_, i) => `<i class="${i < lit ? 'on' : ''}${i < lit && i >= lit - fresh ? ' fresh' : ''}" style="--i:${Math.max(0, i - (lit - fresh))}">${house}</i>`).join('')}</div>`;

/** Before the first day. The last of them is over the far field, as it gets dark. */
export const OPENING: readonly string[] = [
  'Donegal, 1980. Your gran came from a small island, out past the last of the land. She never said why she left it.',
  'There are eight houses on that island. On Sunday the county will ask each of them: would you go, or would you stay?',
  'One of the eight is yours. You have a week to give the others a reason to stay.',
  'But by Thursday a man will be lying dead in the far field, and it is you they will come for.',
];
/** While the rest of Donegal is got ready, and it is dark. */
export const CROSSING: readonly string[] = ['First you have to get there. It is a long way, on foot, by bicycle and by boat, and it starts at the cliffs of Slieve League.'];
/** Before the case, for somebody who has come only for that. */
export const CASE_OPENING: readonly string[] = [
  'Donegal, 1980. There is an island with eight houses and one farm. You came on Monday, to the house your gran was taken from as a child.',
  'The county wants everybody to leave it. A dealer is buying the hill, one field after another.',
  'You will meet two men before Thursday.',
  'One of them will be dead, and you will be the one they find beside him.',
];
/** For the pause menu: what the week is for, and how it stands. */
export const homes = (days: ReadonlySet<string>): string => {
  const won = HOUSES.filter((h) => days.has(h.day));
  return `<div class="homes">${row(won.length)}<p>On Sunday the county asks each of the eight houses: go, or stay? Give them reasons to stay.</p>${won.length ? `<ul>${won.map((h) => `<li><b>${h.name}</b> ${h.why}</li>`).join('')}</ul>` : ''}</div>`;
};

export const PREMISE = 'Your gran came from an island with eight houses left on it. On Sunday the county asks each of them: go, or stay? You have a week to give them a reason to stay, and to find out who killed Manus Friel.';
