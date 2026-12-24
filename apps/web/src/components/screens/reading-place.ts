const PLACE = 'shakti:reading-place';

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

/** Goes back to where the person read, once, unless they are somewhere on the page already. */
export function backToPlace(): void {
  try {
    const noted = window.sessionStorage.getItem(PLACE);
    if (noted === null) return;
    window.sessionStorage.removeItem(PLACE);
    const [href, down] = JSON.parse(noted) as [string, number];
    if (href === window.location.href && window.scrollY === 0) window.scrollTo(0, down);
  } catch {
    // As above.
  }
}
