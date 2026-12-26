/** What the big round button does, written on it: a word, and under it what holding it does. On a phone it is the only thing that can say so. No word puts the hand back. */
export function bigWord(from: Element, word = '', held = ''): void {
  const big = from.closest('#ui')?.querySelector<HTMLElement>('.t-use');
  if (!big) return;
  for (const [name, text] of [
    ['word', word],
    ['held', held],
  ] as const) {
    if ((big.dataset[name] ?? '') === text) continue;
    if (text) big.dataset[name] = text;
    else delete big.dataset[name];
  }
}
