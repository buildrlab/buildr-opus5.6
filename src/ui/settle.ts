/** Milliseconds without a tap before one counts; how long for somebody who was tapping when it came up; and the longest that anybody is kept waiting. */
const QUIET = 1000;
const BUSY = 2100;
const LONGEST = 6500;

/** When the last finger, or mouse button, went down, and the one before it. */
let last = -Infinity;
let before = -Infinity;
if (typeof addEventListener === 'function')
  addEventListener(
    'pointerdown',
    () => {
      before = last;
      last = performance.now();
    },
    true,
  );

/**
 * Whatever comes up in the middle of a game may come up under a thumb that is still at it, and those taps were not for it.
 * `longest` is Infinity for what should not be pressed by mistake however long the tapping goes on.
 * Gives a function that says whether a click on it is one of them. Keys, and whatever presses a button without a pointer, are never kept waiting.
 */
export function settling(longest = LONGEST): (e: MouseEvent) => boolean {
  let shown = performance.now();
  const quiet = shown - last < BUSY ? BUSY : QUIET;
  // Made in the middle of a slow moment, it is not seen until that is over.
  requestAnimationFrame(() => requestAnimationFrame(() => (shown = performance.now())));
  return (e) => {
    if (e.detail === 0) return false;
    // By when the finger came down: a slow press is not a pause.
    return last < shown || (last < shown + longest && last - Math.max(shown, before) < quiet);
  };
}
