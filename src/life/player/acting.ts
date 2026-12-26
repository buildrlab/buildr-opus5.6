/**
 * What a face does with the few lines the whole week turns on. A mood is enough for most of what is said; here every line
 * has its own small score: what the eyes are on, when the brows go, when the mouth gives. Lines are known by how they begin,
 * so the story can be rewritten around them, and a line that is changed only goes back to being said in its mood.
 */
import type { AnyId } from '../../story/people';
import type { Show } from './mood';

export interface Cue extends Partial<Show> {
  /** When, as a share of the time the words take. Past 1 is in the silence after them. */
  at: number;
  /** Where the eyes go off whoever they are talking to, in radians: past the lens by so much, or below 0 to the other side of them, and down. Left out, they are on them. */
  eyes?: readonly [number, number];
  /** How far the lids are let down and kept there, 0..1. */
  shut?: number;
  /** The head, the same way round as the eyes, and leaned over. */
  head?: readonly [number, number, number?];
  /** How fast it comes, against the ordinary. */
  pace?: number;
}
export interface Score {
  cues: readonly Cue[];
  /** The hands keep out of it. */
  still?: boolean;
}
export type Actor = AnyId | 'her';

const still = (...cues: Cue[]): Score => ({ cues, still: true });
const plays = (...cues: Cue[]): Score => ({ cues });

const SAID: Record<string, Score> = {
  /* Thursday. She has found him. */
  'He is dead.': still(
    { at: 0, glad: 0, knit: 0.1, grieve: 0.45, fall: 0.3, press: 0, lid: -0.05, squint: 0, cry: 0.7, bow: 0 },
    { at: 0.88, grieve: 0.85, fall: 0.6, press: 0.5, eyes: [-0.12, 0.3], head: [-0.1, 0.08] },
  ),
  'The moss is on the wrong side.': still(
    { at: 0, knit: 0.75, grieve: 0.3, fall: 0.15, press: 0, lid: 0.02, cry: 0.6, eyes: [-0.36, 0.26], head: [-0.16, 0.08] },
    { at: 0.62, knit: 0.55, grieve: 0.5, lift: 0.25, lid: -0.12, press: 0.1, bow: -0.02, pace: 1.6 },
  ),

  /* That night on the pier. He comes apart a little at a time. */
  "I'm sorry for your trouble, Sergeant": plays(
    { at: 0, glad: 0.55, lift: 0.4, grieve: 0.45, press: 0, squint: 0.2, away: 0, bow: 0.04, head: [0, 0.05, 0.1] },
    { at: 0.45, glad: 0.8, lift: 0.5, grieve: 0.25, squint: 0.35, eyes: [0.36, 0.08], head: [0.2, 0.02, 0.05] },
    { at: 0.9, glad: 0.7, lift: 0.3, grieve: 0.1, squint: 0.1 },
  ),
  'Me? God love her.': plays(
    { at: 0, glad: 0.9, lift: 0.75, grieve: 0, press: 0, lid: -0.12, squint: 0, bow: -0.05, haste: 1.6, pace: 2 },
    { at: 0.3, glad: 0.75, lift: 0.4, grieve: 0.3, squint: 0.3, lid: 0, eyes: [0.3, 0.05], head: [0.12, 0, 0.08] },
    // The smile is still there when nothing else of it is.
    { at: 0.82, glad: 0.55, lift: 0.12, grieve: 0, squint: 0, press: 0.35 },
  ),
  'I was at home in my bed': still(
    { at: 0, glad: 0.5, lift: 0.45, press: 0.2, squint: 0, haste: 2.6, eyes: [0.34, -0.08], head: [0.1, -0.03] },
    { at: 0.4, glad: 0.45, lift: 0.2, press: 0.45, haste: 2.6 },
    { at: 0.84, glad: 0.3, lift: 0.3, knit: 0.2, press: 0.65, lid: -0.1, haste: 2.8 },
  ),
  'All right. I came over': still(
    {
      at: 0,
      glad: 0,
      lift: 0,
      knit: 0.5,
      press: 0.6,
      fall: 0.2,
      lid: 0.1,
      eyes: [0.22, 0.3],
      head: [0.12, 0.1],
      shoulders: -0.012,
      pace: 1.6,
    },
    { at: 0.3, glad: 0.25, lift: 0.4, knit: 0.15, grieve: 0.35, press: 0.1, lid: -0.06, haste: 2.4 },
    { at: 0.75, glad: 0.4, lift: 0.3, grieve: 0.4, press: 0.3, haste: 2.6, eyes: [0.34, 0.04] },
  ),
  'How would I know? It was dark': still(
    // It is out before he hears what he has said.
    { at: 0, glad: 0.1, lift: 0.6, knit: 0.3, press: 0, lid: -0.18, open: 0.05, haste: 1.4, pace: 1.8 },
    { at: 0.84, glad: 0, lift: 0.75, knit: 0.35, grieve: 0.55, draw: 0.4, open: 0.24, lid: -0.32, haste: 0.3, pace: 2 },
    {
      at: 1.09,
      glad: 0,
      lift: 0.5,
      knit: 0.4,
      grieve: 0.7,
      draw: 0.3,
      press: 0.4,
      open: 0,
      lid: -0.2,
      eyes: [0.42, 0.16],
      head: [0.18, 0.05],
    },
  ),
  'He was alive when I left him': still(
    {
      at: 0,
      glad: 0,
      lift: 0.35,
      knit: 0.7,
      grieve: 0.75,
      draw: 0.45,
      press: 0,
      squint: 0,
      lid: -0.3,
      haste: 0.4,
      bow: -0.02,
      shoulders: 0.02,
      pace: 1.5,
    },
    { at: 0.5, lift: 0.3, knit: 0.85, grieve: 0.85, draw: 0.6, fall: 0.3, lid: -0.34, haste: 0.3, shoulders: 0.028 },
    { at: 0.86, glad: 0, lift: 0.2, knit: 0.6, grieve: 0.9, press: 0.7, fall: 0.5, lid: -0.12, eyes: [0.3, 0.32], head: [0.1, 0.12] },
  ),
  'He laughed at me.': still(
    // Not a man at all, for as long as it takes to say it.
    {
      at: 0,
      glad: 0,
      lift: 0.1,
      knit: 0.55,
      grieve: 1,
      fall: 0.75,
      press: 0,
      squint: 0,
      lid: 0.05,
      cry: 0.8,
      eyes: [0.14, 0.36],
      head: [0.12, 0.16],
      shoulders: -0.02,
    },
    { at: 0.82, lift: 0, knit: 1.05, grieve: 0.55, fall: 0.6, press: 0.35, cry: 1, lid: -0.1, haste: 0.4, shoulders: 0 },
  ),
  'I offered him twice': plays(
    { at: 0, glad: 0, knit: 1.2, grieve: 0.25, sneer: 0.45, squint: 0.4, draw: 0.2, fall: 0.3, cry: 1, bow: 0.04, haste: 0.5 },
    { at: 0.6, knit: 1.3, sneer: 0.65, draw: 0.35, squint: 0.5, fall: 0.3, cry: 1, bow: 0.06, haste: 0.4 },
  ),
  'And he laughed, and he went to close the gate': still(
    { at: 0, glad: 0, knit: 0.9, grieve: 0.5, sneer: 0.25, fall: 0.4, cry: 1, lid: -0.05 },
    // He is not on the pier any more.
    {
      at: 0.42,
      lift: 0.4,
      knit: 0.3,
      grieve: 0.85,
      draw: 0.3,
      sneer: 0,
      open: 0.12,
      lid: -0.28,
      cry: 1,
      haste: 0.2,
      eyes: [0.3, -0.02],
      head: [0.26, -0.02],
    },
    {
      at: 0.9,
      lift: 0.1,
      knit: 0.5,
      grieve: 1,
      fall: 0.8,
      open: 0.1,
      cry: 1,
      lid: 0.05,
      haste: 1,
      eyes: [0.2, 0.36],
      head: [0.16, 0.16],
      shoulders: -0.025,
    },
  ),
  'You were all going!': plays(
    { at: 0, glad: 0, lift: 0.2, knit: 1.2, grieve: 0.6, draw: 0.7, sneer: 0.3, lid: -0.32, cry: 1, bow: -0.02, haste: 0.4, pace: 2.2 },
    { at: 0.45, lift: 0.25, knit: 0.6, grieve: 1, draw: 0.35, fall: 0.6, lid: -0.1, cry: 1, eyes: [0.3, 0.1], head: [0.14, 0.04] },
    {
      at: 0.82,
      lift: 0,
      knit: 0.5,
      grieve: 1,
      fall: 1,
      open: 0.1,
      cry: 1,
      lid: 0.12,
      eyes: [0.16, 0.38],
      head: [0.12, 0.22],
      shoulders: -0.035,
    },
  ),

  /* Friday night at the fire. */
  'Is he with you? Tell me he is with you': still(
    {
      at: 0,
      glad: 0,
      lift: 0.6,
      knit: 0.35,
      grieve: 0.8,
      draw: 0.35,
      open: 0.18,
      lid: -0.32,
      bow: -0.05,
      haste: 0.4,
      eyes: [0.3, 0.12],
      head: [0.12, 0],
      pace: 2,
    },
    { at: 0.36, lift: 0.4, knit: 0.55, grieve: 1, draw: 0.3, open: 0.12, lid: -0.3, cry: 0.6, bow: -0.06, haste: 0.3 },
    { at: 0.84, lift: 0.5, knit: 0.5, grieve: 1, draw: 0.2, open: 0.2, lid: -0.34, cry: 0.8, bow: -0.06, haste: 0.2 },
  ),
  'Tadhg. His bed is empty': plays(
    { at: 0, glad: 0, lift: 0.2, knit: 0.5, grieve: 1, fall: 0.65, lid: 0, cry: 0.8, haste: 1 },
    { at: 0.24, lift: 0.45, knit: 0.45, grieve: 0.9, draw: 0.5, lid: -0.28, cry: 0.8, haste: 1.6, eyes: [0.42, 0], head: [0.22, 0] },
    { at: 0.62, lift: 0.4, knit: 0.55, grieve: 1, draw: 0.6, lid: -0.3, open: 0.14, cry: 1, haste: 0.6 },
  ),
  "We haven't got a black horse": still(
    { at: 0, glad: 0, lift: 0.15, knit: 0.6, grieve: 0.4, draw: 0, press: 0, lid: -0.05, cry: 0.8, haste: 0.3 },
    // And then she hears it.
    {
      at: 0.82,
      lift: 0.7,
      knit: 0.2,
      grieve: 0.9,
      draw: 0.3,
      open: 0.26,
      lid: -0.36,
      cry: 1,
      haste: 0.1,
      shoulders: 0.028,
      bow: -0.04,
      pace: 0.7,
    },
    { at: 1.14, lift: 0.5, knit: 0.35, grieve: 1, draw: 0.5, open: 0.18, lid: -0.3, cry: 1, eyes: [0.44, 0], head: [0.3, 0], pace: 1.5 },
  ),
  "I'll take the shore. You take the lough": plays(
    { at: 0, glad: 0, lift: 0, knit: 0.95, grieve: 0.35, press: 0.3, squint: 0.15, lid: -0.1, cry: 0.8, bow: 0.02, haste: 0.4, pace: 1.6 },
    { at: 0.84, knit: 0.7, grieve: 0.75, press: 0.7, lid: -0.12, cry: 1, haste: 0.4 },
  ),

  /* Friday night, in the tomb. */
  'She lived. She was sixty-eight': plays(
    { at: 0, glad: 0.55, lift: 0.2, grieve: 0.7, squint: 0.15, lid: -0.1, cry: 0.6, bow: 0, haste: 0.5 },
    { at: 0.5, glad: 0.85, grieve: 0.7, squint: 0.3, lid: -0.04, cry: 0.8, haste: 0.7 },
  ),
  'He got her there, Nóra.': still({ at: 0, glad: 0.3, lift: 0.1, knit: 0.15, grieve: 0.9, lid: -0.1, press: 0.1, cry: 0.9, haste: 0.3 }),
  'I know. I knew on Monday': still(
    {
      at: 0,
      glad: 0.85,
      lift: 0.1,
      grieve: 0.55,
      fall: 0,
      press: 0.2,
      squint: 0.35,
      lid: 0,
      cry: 0.9,
      away: 0,
      bow: 0,
      head: [0, 0, 0.05],
    },
    { at: 0.42, glad: 0.4, grieve: 0.7, squint: 0.2, cry: 1, eyes: [0.2, 0.3], head: [0.08, 0.1] },
    { at: 0.68, glad: 0.6, lift: 0.15, grieve: 1, knit: 0.2, squint: 0.15, lid: -0.06, cry: 1, haste: 0.5 },
  ),
  'He got her there.': still(
    { at: 0, glad: 0, knit: 0.25, grieve: 0.9, fall: 0.3, press: 0, cry: 1, shut: 1, head: [0, 0.08], pace: 1.4 },
    { at: 0.5, glad: 0.9, lift: 0.1, knit: 0.1, grieve: 1, fall: 0, squint: 0.4, cry: 1, bow: -0.02, haste: 0.4, pace: 0.7 },
  ),
  'And then he turned round, to come home': still(
    {
      at: 0,
      glad: 0.12,
      knit: 0.2,
      grieve: 0.85,
      fall: 0.2,
      squint: 0.15,
      lid: 0,
      cry: 1,
      bow: 0,
      eyes: [0.3, -0.03],
      head: [0.24, -0.03],
      haste: 0.4,
      pace: 0.8,
    },
    { at: 0.72, glad: 0, knit: 0.4, grieve: 1, fall: 0.9, press: 0.4, cry: 1, eyes: [0.24, 0.3], head: [0.2, 0.1] },
  ),
  "Well. That's said now": still(
    { at: 0, glad: 0.1, lift: 0.25, grieve: 0.5, press: 0.3, cry: 0.9, shut: 0.9, bow: -0.04, shoulders: 0.012 },
    { at: 0.4, glad: 0.75, lift: 0.05, grieve: 0.45, squint: 0.3, press: 0.1, cry: 0.9, shoulders: -0.03, haste: 0.6, pace: 0.7 },
  ),

  /* Saturday, on the pier, with the letter. */
  "I haven't my glasses": still(
    {
      at: 0,
      glad: 0,
      lift: 0.15,
      knit: 0.7,
      grieve: 0.5,
      squint: 0.65,
      press: 0.2,
      lid: 0.02,
      cry: 0.8,
      haste: 1.8,
      eyes: [0, 0.36],
      head: [0, 0.14],
    },
    { at: 0.46, lift: 0.2, knit: 0.35, grieve: 0.95, fall: 0.6, squint: 0.35, cry: 1, haste: 2.4, eyes: [0, 0.32], head: [0, 0.1] },
    { at: 0.8, lift: 0.3, knit: 0.25, grieve: 1, fall: 0.45, squint: 0.1, lid: -0.12, open: 0.08, cry: 1, bow: -0.03, haste: 0.5 },
  ),
  'He knew you would be.': still({ at: 0, glad: 0.45, lift: 0.1, grieve: 0.85, lid: -0.06, squint: 0.15, cry: 0.8, haste: 0.4 }),
  'Nóra would be at the slip.': still(
    {
      at: 0,
      glad: 0,
      lift: 0.1,
      knit: 0,
      grieve: 0.3,
      fall: 0,
      press: 0,
      squint: 0,
      lid: -0.05,
      cry: 0.9,
      away: 0,
      haste: 0.2,
      eyes: [0.3, -0.02],
      head: [0.24, -0.04],
      bow: 0,
    },
    { at: 0.88, grieve: 0.75, fall: 0.5, press: 0.6, knit: 0.2, lid: 0, cry: 1, haste: 0.4, eyes: [0.38, 0.02], head: [0.22, 0] },
  ),
  'I was. I was there till they carried me in': still(
    { at: 0, glad: 0, knit: 0.3, grieve: 0.9, fall: 0.3, press: 0, lid: -0.08, cry: 1, bow: 0, haste: 0.4 },
    { at: 0.35, knit: 0.35, grieve: 1, fall: 0.6, cry: 1, eyes: [0.38, 0.06], head: [0.2, 0.02], haste: 0.6 },
    { at: 0.84, knit: 0.5, grieve: 1, fall: 1, press: 0.6, squint: 0.4, cry: 1, shut: 1, head: [0.1, 0.14], shoulders: -0.03 },
  ),
  "I've been there since, mostly": plays(
    { at: 0, glad: 0.1, lift: 0.1, grieve: 0.7, press: 0.1, cry: 1, lid: 0, eyes: [0.16, 0.3], head: [0.06, 0.08] },
    // Sixty years of it, and it is nearly funny.
    { at: 0.55, glad: 0.9, lift: 0.4, grieve: 0.6, squint: 0.3, cry: 1, head: [0, 0, 0.09], haste: 0.7 },
  ),
  'He did. He knew.': still(
    { at: 0, glad: 0.4, lift: 0.5, grieve: 0.8, open: 0.08, lid: -0.2, cry: 1, bow: -0.03, haste: 0.2 },
    { at: 0.45, glad: 0.95, lift: 0.05, grieve: 1, squint: 0.55, cry: 1, shut: 1, head: [0, 0.1, 0.06], shoulders: -0.03, pace: 0.8 },
    { at: 1, glad: 0.8, grieve: 0.95, squint: 0.35, cry: 1, shut: 0, haste: 0.5 },
  ),
  "I don't know what I'll do now": still(
    {
      at: 0,
      glad: 0,
      lift: 0.5,
      knit: 0.2,
      grieve: 0.7,
      press: 0,
      lid: -0.14,
      cry: 0.8,
      bow: 0,
      haste: 0.4,
      eyes: [0.3, 0.02],
      head: [0.2, 0],
    },
    { at: 0.66, lift: 0.3, knit: 0.3, grieve: 1, fall: 0.35, lid: 0, cry: 1, eyes: [0.12, 0.34], head: [0.06, 0.12], shoulders: -0.024 },
    { at: 0.88, lift: 0.4, knit: 0.25, grieve: 1, fall: 0.3, lid: -0.14, cry: 1, bow: -0.02, haste: 0.4 },
  ),
  'Leave the lamp lit.': still(
    { at: 0, glad: 0.15, knit: 0.1, grieve: 0.6, press: 0.3, lid: 0, cry: 0.9, bow: 0, haste: 0.4 },
    { at: 0.88, glad: 0.65, grieve: 0.7, press: 0.35, cry: 0.9, haste: 0.4 },
  ),

  /* Sunday. */
  'I have it read.': still(
    { at: 0, glad: 0, lift: 0, knit: 0.15, grieve: 0.25, press: 0.5, fall: 0.15, lid: 0.04, eyes: [0, 0.36], head: [0, 0.12] },
    { at: 0.9, lift: 0.12, knit: 0.1, grieve: 0.35, press: 0.85, fall: 0.2, lid: -0.03, bow: 0, haste: 0.3 },
  ),
  'I was never staying, you know': still(
    // The plainest she has ever looked at anybody.
    {
      at: 0,
      glad: 0.08,
      lift: 0.12,
      knit: 0,
      grieve: 0.42,
      fall: 0,
      press: 0,
      squint: 0,
      lid: -0.1,
      cry: 0.45,
      away: 0,
      bow: -0.02,
      haste: 0.15,
    },
    { at: 0.36, glad: 0, lift: 0.3, grieve: 0.7, lid: -0.08, cry: 0.8, haste: 0.3, eyes: [0.3, -0.03], head: [0.26, -0.04], pace: 0.8 },
    { at: 0.72, glad: 0.75, lift: 0.3, grieve: 0.75, squint: 0.25, press: 0.2, cry: 0.9, head: [0, 0.02, 0.07], haste: 0.5 },
  ),
  "And he's in. You read it to me yourself": still(
    { at: 0, glad: 0.8, lift: 0.1, grieve: 0.8, squint: 0.35, cry: 0.9, bow: 0, haste: 0.5 },
    {
      at: 0.5,
      glad: 0,
      lift: 0.1,
      knit: 0.25,
      grieve: 1,
      fall: 0.7,
      cry: 1,
      lid: 0.02,
      eyes: [0.14, 0.36],
      head: [0.08, 0.14],
      shoulders: -0.03,
    },
    { at: 0.86, lift: 0.3, knit: 0.2, grieve: 1, fall: 0.5, press: 0.2, lid: -0.12, cry: 1, bow: -0.02, haste: 0.4 },
  ),
  'Say nothing to them.': still(
    { at: 0, glad: 0.1, lift: 0.1, knit: 0.35, grieve: 0.4, press: 0.3, cry: 0.7, bow: 0.02, haste: 0.4 },
    { at: 0.5, glad: 0.9, lift: 0.1, grieve: 0.65, squint: 0.4, cry: 0.9, eyes: [0.42, 0], head: [0.26, 0], haste: 0.5 },
  ),
};

/** And what it does to whoever it is said to. */
const HEARD: Record<string, Partial<Record<Actor, Score>>> = {
  'A man rang the barracks in the dark': {
    her: still(
      { at: 0, knit: 0.5, grieve: 0.5, press: 0.1, lid: 0, cry: 0.6 },
      // The word.
      {
        at: 0.62,
        glad: 0,
        lift: 0.7,
        knit: 0.3,
        grieve: 0.8,
        open: 0.22,
        lid: -0.34,
        draw: 0.2,
        press: 0,
        cry: 0.8,
        haste: 0.1,
        bow: -0.04,
        pace: 2,
      },
      { at: 0.92, lift: 0.4, knit: 0.55, grieve: 1, open: 0.12, lid: -0.24, cry: 1, haste: 0.4, eyes: [-0.36, 0.3], head: [-0.2, 0.1] },
    ),
  },
  'Take your hands out of your pockets': {
    condy: still(
      { at: 0, glad: 0, lift: 0.45, knit: 0.35, grieve: 0.8, open: 0.14, lid: -0.32, draw: 0.2, haste: 0.1, pace: 2 },
      { at: 0.84, lift: 0.2, knit: 0.55, grieve: 1, press: 0.6, fall: 0.5, lid: 0, eyes: [0.1, 0.4], head: [0.08, 0.16] },
    ),
  },
  'Both of them.': {
    condy: still(
      { at: 0, glad: 0, knit: 0.6, grieve: 0.95, press: 0.7, fall: 0.6, cry: 0.4, shut: 1, head: [0.06, 0.14] },
      { at: 1.01, lift: 0.1, knit: 0.5, grieve: 1, fall: 0.7, press: 0.3, cry: 0.6, eyes: [0.1, 0.38], head: [0.08, 0.16] },
    ),
  },
  'There was somebody in it.': {
    condy: still({ at: 0.6, glad: 0, knit: 0.5, grieve: 1, fall: 1, press: 0.5, cry: 1, shut: 1, head: [0.05, 0.26], shoulders: -0.04 }),
  },
  'You told me it never comes off.': {
    condy: still({ at: 0, glad: 0, knit: 0.5, grieve: 0.95, fall: 0.6, press: 0.4, cry: 0.6, eyes: [0.1, 0.4], head: [0.08, 0.18] }),
  },
  'He said he saw a horse': {
    sorcha: still({ at: 0.3, glad: 0, lift: 0.1, knit: 0.7, grieve: 0.7, press: 0.1, lid: -0.18, cry: 0.8, haste: 0.3 }),
  },
  'She lived. She was sixty-eight': {
    nora: still(
      { at: 0.08, glad: 0, lift: 0.5, grieve: 0.8, open: 0.14, lid: -0.24, cry: 0.7, haste: 0.1, bow: -0.03, pace: 1.6 },
      { at: 0.55, glad: 0.75, lift: 0.1, grieve: 1, press: 0.2, squint: 0.4, cry: 1, shut: 1, head: [0, 0.1], shoulders: -0.025 },
      { at: 0.84, glad: 0.8, grieve: 0.8, squint: 0.35, cry: 1, haste: 0.5 },
    ),
  },
  'He got her there, Nóra.': {
    nora: still({ at: 0.3, glad: 0.05, lift: 0.25, grieve: 1, fall: 0.3, press: 0.5, lid: -0.1, cry: 1, haste: 0.2 }),
  },
  'This is for you.': {
    nora: still(
      { at: 0, glad: 0, knit: 0.35, grieve: 0.4, lid: 0, eyes: [0, 0.34], head: [0, 0.12] },
      { at: 0.6, lift: 0.55, knit: 0.2, grieve: 0.9, open: 0.14, lid: -0.22, cry: 0.7, haste: 0.1, eyes: [0, 0.32], head: [0, 0.1] },
    ),
  },
  'He knew you would be.': {
    nora: still({ at: 0.4, glad: 0.1, lift: 0.55, grieve: 0.85, open: 0.12, lid: -0.24, cry: 1, haste: 0.1, bow: -0.03 }),
  },
};
/** Scenes with nobody to say anything to: on her knees beside him, and then only her face. Counted in seconds. */
export const ALONE: Record<'kneel' | 'hers', Score> = {
  kneel: still(
    { at: 0, glad: 0, lift: 0.45, knit: 0.25, grieve: 0.8, open: 0.12, lid: -0.1, head: [0, 0.1] },
    { at: 3, lift: 0.1, knit: 0.35, grieve: 1, fall: 0.6, press: 0.4, cry: 0.8, head: [0, 0.16] },
  ),
  hers: still(
    // Nothing at all, to begin with.
    {
      at: 0,
      glad: 0,
      lift: 0.15,
      knit: 0.05,
      grieve: 0.4,
      fall: 0.1,
      open: 0.07,
      lid: -0.05,
      cry: 0.8,
      haste: 0.2,
      eyes: [0, 0.2],
      head: [0, 0.06],
    },
    {
      at: 1.7,
      glad: 0,
      lift: 0.1,
      knit: 0.35,
      grieve: 1,
      fall: 0.5,
      open: 0.03,
      cry: 1,
      haste: 1.2,
      eyes: [0, 0.24],
      head: [0, 0.08],
      pace: 0.7,
    },
    { at: 3, knit: 0.55, grieve: 1, fall: 0.95, press: 0.75, squint: 0.35, cry: 1, shut: 1, head: [0, 0.14], shoulders: -0.02, pace: 0.8 },
    { at: 4.3, lift: 0.2, knit: 0.35, grieve: 1, fall: 0.7, press: 0.5, lid: 0, cry: 1, haste: 0.4, eyes: [0.3, 0], head: [0.14, 0.02] },
  ),
};

const find = <T>(from: Record<string, T>, text: string): T | null => {
  const plain = text.replace(/\u2019/g, "'");
  for (const start in from) if (plain.startsWith(start)) return from[start];
  return null;
};
export const scoreOf = (text: string): Score | null => find(SAID, text);
export const heardBy = (text: string): Partial<Record<Actor, Score>> | null => find(HEARD, text);
/** How long the words of a line take, in seconds, as the lips have it. */
export const lasting = (text: string): number => 1.1 + text.length * 0.052;
