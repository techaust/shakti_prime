import { unsavedParts } from '../components/screens/unsaved';

// What a page holds that a customer who rings (`auto-open.ts`) must not take away, and that a read
// of the page by itself must not change under the person. In a file of its own, as the calling
// screens carry it in their first load.

/** What pages hold now that leaving them would take away. */
const held = new Set<object>();

/**
 * Says that the page must not be left by itself: a call without its result, an outcome that waits
 * to be sent. Answers what takes it back.
 */
export function keepPage(): () => void {
  const one = {};
  held.add(one);
  return () => {
    held.delete(one);
  };
}

/** Whether a page is kept so now. */
export const pageKept = (): boolean => held.size > 0;

/** Whether nothing on the page is typed and not saved, and no question or dialog is open. */
export function nothingInHand(): boolean {
  return (
    unsavedParts.size === 0 &&
    document.querySelector('[role="dialog"], [role="alertdialog"]') === null
  );
}
