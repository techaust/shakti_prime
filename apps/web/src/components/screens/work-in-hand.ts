import { fields, heldBy, type Held } from './typed-fields';
import { unsavedParts } from './unsaved';

/**
 * Whether something on the page would be lost if the page were loaded again now, asked when another
 * tab has changed the company (`shell/other-tab-company.tsx`). In doubt it says yes: the person is
 * then asked, where a wrong no would throw their work away. It counts
 *
 *  - what a screen says is unsaved (`useLeaveGuard()`);
 *  - an open dialog or side sheet, whatever was chosen in it so far;
 *  - a field that holds something else than when the person came to it, also where the form no
 *    longer shows it (an earlier step), but not a list's own search and filters;
 *  - what a screen holds that is in no field, as a live talk is (`keepTab()`).
 */
export function workInHand(): boolean {
  return (
    [...unsavedParts].some((part) => !part.givenUp) ||
    kept.size > 0 ||
    document.querySelector('[role="dialog"], [role="alertdialog"]') !== null ||
    [...fields].some(([field, before]) => field instanceof Element && changed(field, before))
  );
}

/** Where a field holds no work of the page: a list's filters, or a dialog, which counts itself. */
const NO_WORK = '[type="search"], [role="search"], [role="dialog"], [role="alertdialog"]';

function changed(field: Element, before: Held | undefined): boolean {
  // A field that is gone still stands in the dialog it went with.
  if (!field.matches('input, textarea, select') || field.closest(NO_WORK) !== null) return false;
  const [value, checked] = heldBy(field);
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
