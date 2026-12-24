/** How long nobody has pressed or typed anything before the page may be taken from under them. */
export const PAUSE_MS = 1_500;

const PRESSES = ['keydown', 'pointerdown', 'input', 'wheel', 'touchmove'];

let last = -Infinity;
const pressed = () => {
  last = performance.now();
};

/** Notes each press, until the function it answers is called. */
export function watchPresses(): () => void {
  for (const type of PRESSES) {
    window.addEventListener(type, pressed, { capture: true, passive: true });
  }
  return () => {
    for (const type of PRESSES) window.removeEventListener(type, pressed, true);
  };
}

/** Whether something was pressed after `time` (`performance.now()`). */
export const pressedSince = (time: number): boolean => last > time;

/**
 * Runs `then` once the person has paused, which is at once when they have pressed nothing lately.
 * The function it answers calls it off.
 */
export function afterPause(then: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    const left = last + PAUSE_MS - performance.now();
    if (left <= 0) then();
    else timer = setTimeout(wait, left);
  };
  wait();
  return () => {
    clearTimeout(timer);
  };
}
