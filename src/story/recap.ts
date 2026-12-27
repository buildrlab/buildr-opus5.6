/*
 * The story so far, for whoever comes back to the week after a while: on the title screen and in the pause menu.
 * Each entry holds from the start of its day, or from the moment its goal is behind her, until the next one.
 * No entry may tell her anything she has not seen yet.
 */
import type { Chapter } from '../saga/types';

const SO_FAR: { day: string; past?: string; text: string }[] = [
  { day: 'road', text: 'You are crossing Donegal to the island your gran left as a child. A postcard with no name on it told you to come this week.' },
  { day: 'home', text: 'You have crossed to Inishfan, where your gran was born. A postcard with no name on it told you to come.' },
  { day: 'home', past: 'Say hello', text: 'You have met Nóra, who has the only fire left on the island. On Sunday the county asks every house on the island to go or to stay.' },
  { day: 'flock', text: 'You lit a fire in your gran’s house, and somebody was up on the roof in the night. This morning there is smoke at Packie’s as well.' },
  { day: 'flock', past: 'Talk to the man in the good coat', text: 'You brought Packie’s sheep down with Bosun. Condy Boyce, a dealer in a good coat, has come over to price them.' },
  { day: 'boat', text: 'Packie’s sheep are counted and not for sale. Sorcha is on the beach, building a boat.' },
  { day: 'boat', past: 'Talk to Manus at the slip', text: 'Manus Friel has asked you up to the far field in the morning. He has something to show you before Sunday.' },
  { day: 'field', text: 'Manus Friel has asked you up to the far field this morning. He has something to show you before Sunday.' },
  { day: 'field', past: 'Go up to Manus', text: 'Manus Friel is lying dead in the far field, beside his own wall. Something about it is not right.' },
  { day: 'field', past: 'Turn round', text: 'Manus Friel is dead, and the sergeant found you beside him with the stone in your hands. He thinks you did it.' },
  { day: 'run', text: 'Manus Friel is dead, and the sergeant thinks you killed him. Your neighbours all confessed, to save you. You are in the lock-up till morning.' },
  { day: 'run', past: 'Lift the cell door', text: 'You are out of the lock-up with the guards after you. You have until morning to prove who killed Manus Friel.' },
  { day: 'run', past: 'Tell the sergeant', text: 'You proved who killed Manus Friel. It was Condy Boyce, for his field.' },
  { day: 'match', text: 'Condy Boyce killed Manus Friel for his field, and you proved it. This evening the match is played for Manus.' },
  { day: 'balor', text: 'The match has been played for Manus. Tonight there is a fire, and Nóra has an old story to tell.' },
  { day: 'balor', past: 'Sit at the fire', text: 'Nóra told the old story at the fire, and sent young Tadhg to his bed.' },
  { day: 'balor', past: 'Somebody is calling', text: 'Tadhg is not in his bed. He is nine, it is dark, and he said he saw a black horse by the lough.' },
  { day: 'gale', text: 'You found Tadhg safe at the old tomb, and told Nóra that your gran had lived. Then the wind went round.' },
  { day: 'gale', past: 'Ask Delia about the three', text: 'There is a gale, and Colm, Packie and Ingrid are out in it.' },
  { day: 'gale', past: 'Row out', text: 'You rowed out into the gale, and everybody is home. Colm has a letter that is sixty years late.' },
  { day: 'bignight', text: 'Everybody came home from the gale. The county man is at the pier, and tonight every house gives its answer.' },
  { day: 'bignight', past: 'Go over to Nóra', text: 'Every house would stay, and Nóra was the last to say so. It is Sunday, and there is no lamp in your window yet.' },
];

const goalOf = (step: Chapter['steps'][number] | undefined): string | undefined => step && 'goal' in step ? step.goal : undefined;

/** What has happened up to this step of this day, and what she was about to do. */
export function recap(chapters: readonly Chapter[], day: number, step: number): { sofar: string; next: string } {
  let sofar = '';
  for (const it of SO_FAR) {
    const d = chapters.findIndex((c) => c.id === it.day);
    if (d < 0 || d > day) continue;
    const at = it.past ? chapters[d].steps.findIndex((s) => goalOf(s)?.startsWith(it.past!)) + 1 : 0;
    if (d < day || at <= step) sofar = it.text;
  }
  const rest = chapters[day]?.steps.slice(step) ?? [];
  return { sofar, next: goalOf(rest.find((s) => goalOf(s))) ?? '' };
}
