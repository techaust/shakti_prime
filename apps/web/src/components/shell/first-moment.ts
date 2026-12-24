/** How long after a question appears a key is still taken as meant for what was there before it. */
export const FIRST_MOMENT_MS = 700;

const inQuestion = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[role="alertdialog"]') !== null;

/**
 * Looks after the moment in which a question nobody asked for appears over what the person is
 * doing: a key pressed in it was meant for the page. `putAway` takes the question away at once, and
 * the focus goes back to where it was, so that the key lands there and answers nothing. Escape goes
 * nowhere: there it could close a dialog with work in it.
 */
export function firstMoment(putAway: () => void): {
  /** Whether the question has only just appeared, or is not here yet. */
  isNow: () => boolean;
  stop: () => void;
} {
  const from = document.activeElement;
  let since: number | undefined;
  const isNow = () => since === undefined || performance.now() - since < FIRST_MOMENT_MS;
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  document.addEventListener(
    'focusin',
    (event) => {
      if (inQuestion(event.target)) since ??= performance.now();
    },
    options,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (!isNow() || !inQuestion(event.target)) return;
      const back = from instanceof HTMLElement && from !== document.body && from.isConnected;
      if (back && event.key !== 'Escape') {
        putAway();
        from.focus();
      } else {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    options,
  );
  return {
    isNow,
    stop: () => {
      listeners.abort();
    },
  };
}
