import { askBeforeLeaving, heldPresses, unsavedParts } from '../screens/unsaved';

/**
 * Leaves the page from a menu of the shell, or from the search box: at once when nothing on the page
 * is unsaved or still to be sent, and otherwise once that is settled (`askBeforeLeaving`). The
 * question waits until the menu it came from has closed and given the focus back: Radix does that in
 * a timer of its own, so this takes one more, and "Keep editing" returns the focus to the menu's
 * button.
 *
 * `close` is for a menu that would otherwise stay open under the question, as the phone's does.
 */
export function leavePage(go: (stayed: () => void) => void, close?: () => void): void {
  if (unsavedParts.size === 0 && heldPresses.size === 0) {
    askBeforeLeaving(go);
    return;
  }
  close?.();
  setTimeout(() => {
    setTimeout(() => {
      askBeforeLeaving(go);
    });
  });
}
