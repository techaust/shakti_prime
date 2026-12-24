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
 *
 * This file has no React in it, so the shell can import it on every page.
 */
export function workInHand(): boolean {
  return (
    [...unsavedParts].some((part) => !part.givenUp) ||
    kept.size > 0 ||
    document.querySelector('[role="dialog"], [role="alertdialog"]') !== null ||
    [...fields].some(([field, before]) => valueOf(field) !== before)
  );
}

type Typed = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** The fields the person has been to on this page, with what each held before. */
const fields = new Map<Typed, string>();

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

const isTicked = (field: Typed): field is HTMLInputElement =>
  field.type === 'checkbox' || field.type === 'radio';

const valueOf = (field: Typed): string => (isTicked(field) ? String(field.checked) : field.value);

/** Where a field holds no work of the page: a list's filters, or a dialog, which counts itself. */
const NO_WORK = '[role="search"], [role="dialog"], [role="alertdialog"]';

/** The field an event is about, unless it only looks for something: a search box, a list's filters. */
function workField(target: EventTarget | null): Typed | undefined {
  if (!(target instanceof Element) || !target.matches('input, textarea, select')) return undefined;
  const field = target as Typed;
  return field.type === 'search' || field.closest(NO_WORK) !== null
    ? undefined
    : field;
}

/** Follows what the person types on the page, until the function it answers is called. */
export function watchFields(page: Document): () => void {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const come = (event: Event) => {
    const field = workField(event.target);
    if (field !== undefined && !fields.has(field)) fields.set(field, valueOf(field));
  };
  page.addEventListener('focusin', come, options);
  page.addEventListener('pointerdown', come, options);
  page.addEventListener(
    'input',
    (event) => {
      const field = workField(event.target);
      if (field === undefined || fields.has(field)) return;
      // Changed without being come to: a tick by its label, or the browser filled it in.
      fields.set(field, isTicked(field) ? String(!field.checked) : '');
    },
    options,
  );
  return () => {
    listeners.abort();
    fields.clear();
  };
}

/** Another page has taken the place of the one the fields were on. */
export function leftFields(): void {
  fields.clear();
}
