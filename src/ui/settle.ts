/** Milliseconds without a tap before one counts, and the longest that anybody is kept waiting for that. */
const QUIET = 1100;
const LONGEST = 6000;

/**
 * Whatever comes up in the middle of a game may come up under a thumb that is still at it, and those taps were not for it.
 * Gives a function that says whether a click on it is one of them. Keys, and whatever presses a button without a pointer, are never kept waiting.
 */
export function settling(): (e: MouseEvent) => boolean {
  const shown = performance.now();
  let ready = shown + QUIET;
  return (e) => {
    const now = performance.now();
    if (e.detail === 0 || now >= ready) return false;
    ready = Math.min(shown + LONGEST, now + QUIET);
    return true;
  };
}
