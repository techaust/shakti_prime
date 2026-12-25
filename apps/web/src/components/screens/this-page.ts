import { openedForHeader, type OpenedFor } from '../../opened-for';

/**
 * Whose page this tab shows and for which companies, for the code that is in no component: the live
 * updates, the company switch, and `settle()`, which hands an answer on only when it is this person's. The
 * person is the one the tab was opened for, and stays so when the server draws another's page into
 * it (docs/07-security.md §3.1). Undefined outside the BOS's own screens.
 */
let page: OpenedFor | undefined;

export function showPage(of: OpenedFor | undefined): void {
  page = of;
}

/** What a call by `fetch` outside a component says of its page, in its header. */
export const headerNow = (): Record<string, string> => openedForHeader(page);

/** The person alone, for a plain form; empty outside the BOS's own screens. */
export const personOfPage = (): string => page?.person ?? '';

/** Whether an answer was given for another person than the one whose page this is. */
export const isForAnother = (person: string | undefined): boolean =>
  person !== undefined && page !== undefined && person !== page.person;

/** What says to the frame that somebody else has signed in (`shell/use-other-person.ts`). */
export const PERSON_LOOK = 'shakti:person-look';

/** On the root while the page is covered: `globals.css` then shows nothing of it, on paper too. */
const COVERED = 'data-covered';
export const isCovered = (): boolean =>
  page !== undefined && document.documentElement.hasAttribute(COVERED);
export function coverPage(covered: boolean): void {
  document.documentElement.toggleAttribute(COVERED, covered);
}

/**
 * Somebody else has signed in on this browser: the page is covered at once, before anything is
 * asked or fetched, and the frame is told, which says who it is (`shell/other-person.tsx`). Where
 * its code is still on the way it finds the page covered.
 */
export function personChanged(): void {
  coverPage(true);
  window.dispatchEvent(new Event(PERSON_LOOK));
}
