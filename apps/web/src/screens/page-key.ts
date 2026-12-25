import { isTypingTarget } from './keyboard';

/** What takes the keyboard from the page while it stands open: a dialog, a question or a menu. */
const OVER_THE_PAGE = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * Whether a key pressed on a screen that works by single keys is the screen's own: a first press,
 * since a key held a moment too long would save, skip or approve again and again; not one for a box
 * being typed in, nor one while something stands open over the page; and no key held with Ctrl, Alt
 * or the command key, which is the browser's or the palette's.
 */
export function isPageKey(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.repeat) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return !isTypingTarget(event.target) && document.querySelector(OVER_THE_PAGE) === null;
}
