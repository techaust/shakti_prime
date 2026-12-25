import { fields, heldBy, type Held } from './typed-fields';
import { unsavedParts } from './unsaved';

/**
 * Whether something on the page would be lost if the page were loaded again now, asked when another
 * tab has changed the company (`shell/other-tab-company.tsx`). In doubt it says yes: the person is
 * then asked, where a wrong no would throw their work away. It counts
 *
 *  - what a screen says is unsaved (`useLeaveGuard()`);
 *  - an open dialog or side sheet, whatever was chosen in it so far;
 *  - a file on its way, or uploaded and still shown by its uploader, wherever that stands;
 *  - a field that holds something else than when the person came to it, also where the form no
 *    longer shows it (an earlier step), but not a search or a filter the page's address holds, as
 *    the page opens with it again;
 *  - what a screen holds that is in no field, as a live talk is (`keepTab()`).
 */
export function workInHand(): boolean {
  return (
    [...unsavedParts].some((part) => !part.givenUp) ||
    kept.size > 0 ||
    document.querySelector(`${DIALOG}, [data-holds-file]`) !== null ||
    [...fields].some(([field, before]) => field instanceof Element && changed(field, before))
  );
}

/** A dialog counts itself while it is open, and nothing of it once it is closed. */
const DIALOG = '[role="dialog"], [role="alertdialog"]';
const FILTER = '[type="search"], [role="search"]';

/** Whether the page's address holds the filter. An empty one is nothing lost. */
function inAddress(value: string): boolean {
  const text = value.trim();
  return text === '' || [...new URLSearchParams(window.location.search).values()].includes(text);
}

function changed(field: Element, before: Held | undefined): boolean {
  // A field that is gone still stands in the dialog it went with.
  if (!field.matches('input, textarea, select') || field.closest(DIALOG) !== null) return false;
  const [value, checked] = heldBy(field);
  if (field.closest(FILTER) !== null && inAddress(value)) return false;
  if (before === undefined) return isTicked(field) || value !== '';
  return value !== before[0] || checked !== before[1];
}

/** A tick set by its label counts, whichever way it went. */
const isTicked = (field: Element) => field.matches('[type="checkbox"], [type="radio"]');

/** What a screen holds that is in no field. */
const kept = new Set<object>();

/** Keeps the tab from being loaded again until the function it answers is called. */
export function keepTab(): () => void {
  const part = {};
  kept.add(part);
  return () => {
    kept.delete(part);
  };
}
