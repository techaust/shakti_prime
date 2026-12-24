import { pressedSince } from './pause';

const PLACE = 'shakti:reading-place';
/** How long a list may take to come. */
const LIST_MS = 10_000;

/**
 * Loads the page again and notes how far down the person was. The browser brings them back there
 * by itself, but not always on a list that comes a moment after the page (`backToPlace()`).
 */
export function reloadInPlace(): void {
  const { href } = window.location;
  try {
    window.sessionStorage.setItem(PLACE, JSON.stringify([href, window.scrollY]));
  } catch {
    // Storage switched off: the browser's own way back is left.
  }
  window.location.reload();
}

/**
 * Goes back to where the person read, once. A page whose list is still on its way is too short for
 * it, so it goes on as the page grows, until the person moves or presses something themselves.
 */
export function backToPlace(): void {
  let href: string;
  let down: number;
  try {
    const noted = window.sessionStorage.getItem(PLACE);
    if (noted === null) return;
    window.sessionStorage.removeItem(PLACE);
    [href, down] = JSON.parse(noted) as [string, number];
  } catch {
    // As above.
    return;
  }
  const start = performance.now();
  // Whether there is nothing more to do.
  const there = () => {
    if (href !== window.location.href || pressedSince(start)) return true;
    if (window.scrollY < down) window.scrollTo(0, down);
    // A place can be a part of a pixel, which the browser may round.
    return window.scrollY >= down - 1;
  };
  if (there()) return;
  const grows = new ResizeObserver(() => {
    if (there()) grows.disconnect();
  });
  grows.observe(document.body);
  setTimeout(() => {
    grows.disconnect();
  }, LIST_MS);
}
