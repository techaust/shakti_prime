import type { SentWith } from '@shakti/contracts';
import { openedForHeader, sentWith, type OpenedFor } from '../../opened-for';

/**
 * Whose page this tab shows and for which companies, for the code that is in no component: what is
 * sent outside a form, and `settle()`, which hands an answer on only when it is this person's. The
 * person is the one the tab was opened for, and stays so when the server draws another's page into
 * it (docs/07-security.md §3.1). Undefined outside the BOS's own screens.
 */
let page: OpenedFor | undefined;

export function showPage(of: OpenedFor | undefined): void {
  page = of;
}

/** What a press outside a form sends beside its input: the page as it stands now, and a key. */
export const sentNow = (key?: string): SentWith | string | undefined => sentWith(key, page);

/** The same for a call by `fetch`, in its header. */
export const headerNow = (): Record<string, string> => openedForHeader(page);

/** The person alone, for a plain form; empty outside the BOS's own screens. */
export const personOfPage = (): string => page?.person ?? '';

/** Whether an answer was given for another person than the one whose page this is. */
export const isForAnother = (person: string | undefined): boolean =>
  person !== undefined && page !== undefined && person !== page.person;

/** What an answer for another person says to the frame (`shell/other-person.tsx`). */
export const PERSON_LOOK = 'shakti:person-look';

/** Tells the frame that somebody else has signed in on this browser. */
export function personChanged(): void {
  window.dispatchEvent(new Event(PERSON_LOOK));
}

/** The same for a call by `fetch`, whose refusal says why: `error` is its reason. */
export function noteRefusal(error: string): void {
  if (error === 'person_changed') personChanged();
}
