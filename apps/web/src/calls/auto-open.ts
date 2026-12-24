import { unsavedParts } from '../components/screens/unsaved';

/**
 * Where the screen-pop may open a page by itself (docs/03-roadmap-appendix/phase2.md §7.4): only
 * on a page that is no form (home, the customer and lead lists, a customer's Account 360, a lead's
 * own page), and only while the person has typed nothing into a field there, no question or dialog
 * is open and the page holds nothing that would go with it (`keepPage`). Anywhere else the card
 * shows the call with its Open buttons, so a call never moves away from, or fills into, what the
 * person is doing.
 */

const QUIET_PAGES: readonly RegExp[] = [
  /^\/home$/,
  /^\/customers$/,
  // A customer's Account 360, not a form below it.
  /^\/customers\/[^/]+$/,
  /^\/leads$/,
  /^\/leads\/board$/,
  // A lead's own page, `/leads/<company>/<lead>`.
  /^\/leads\/[^/]+\/[^/]+$/,
];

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

/** Whether nothing on the page is typed and not saved, and no question or dialog is open. */
export function nothingInHand(): boolean {
  return (
    unsavedParts.size === 0 &&
    document.querySelector('[role="dialog"], [role="alertdialog"]') === null
  );
}

/** Whether the call may open its page on arrival, from this page in this state. */
export function opensOnArrival(pathname: string, typedHere: boolean): boolean {
  if (typedHere || held.size > 0 || !nothingInHand()) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return QUIET_PAGES.some((page) => page.test(path));
}

const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Whether an `input` event came from something the person types or chooses in (a box, a list, a
 * tick box, an editable area) outside the screen-pop's own card.
 */
export function isTyping(target: EventTarget | null, card: Node | null): boolean {
  if (target === null) return false;
  if (card?.contains(target as Node) === true) return false;
  const field = target as { tagName?: unknown; isContentEditable?: unknown };
  return (
    (typeof field.tagName === 'string' && FIELDS.has(field.tagName)) ||
    field.isContentEditable === true
  );
}
