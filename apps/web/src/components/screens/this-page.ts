import { createContext, useContext, useState } from 'react';
import type { OpenedFor } from '../../opened-for';

/**
 * Whose page this tab shows and for which companies, for the code that is in no component: the live
 * updates, the company switch, and `settle()`, which hands an answer on only when it is this person's. The
 * person is the one the tab was opened for, and stays so when the server draws another's page into
 * it (docs/07-security.md §3.1). Undefined until a first screen of the BOS stands.
 */
let page: OpenedFor | undefined;

export function showPage(of: OpenedFor | undefined): void {
  page = of;
}

/** For a call or a form outside a component to say whose page it is. */
export const thisPage = (): OpenedFor | undefined => page;

/** Whether an answer was given for another person than the one whose page this is. */
export const isForAnother = (person: string | undefined): boolean =>
  person !== undefined && page !== undefined && person !== page.person;

/** What a refused save, or a page drawn for others, says to the frame. */
export const LOOK = 'shakti:look';

/**
 * Asks the frame to look again which company is in view (`company-tabs.ts`), and, on a covered page,
 * who is signed in (`shell/use-other-person.ts`).
 */
export function lookAgain(): void {
  window.dispatchEvent(new Event(LOOK));
}

let covered = false;
export const isCovered = (): boolean => covered;

/** Marks the root, for which `globals.css` shows nothing of the page, on paper neither. */
export function coverPage(on: boolean): void {
  covered = on;
  document.documentElement.toggleAttribute('data-covered', on);
}

/**
 * Somebody else has signed in on this browser: the page is covered at once, before anything is
 * asked or fetched, and the frame is told, which says who it is (`shell/other-person.tsx`). Where
 * its code is still on the way it finds the page covered.
 */
export function personChanged(): void {
  coverPage(true);
  lookAgain();
}

/** Whose page it is, for what is drawn in it (`PageOfProvider`). */
export const PageOf = createContext<OpenedFor | undefined>(undefined);

/**
 * Whose page this form stands on, and the companies in view when it was opened. They stay the
 * form's own while it is open: when another tab changes the company or the person and the page is
 * drawn again around what was typed, the form still says what it was opened for, and the server
 * refuses to save it anywhere else (docs/07-security.md §3.1). Undefined outside the BOS's own
 * screens.
 */
export function useOpenedFor(): OpenedFor | undefined {
  const page = useContext(PageOf);
  return useState(page)[0];
}

/** Looks again when an answer was refused because another tab changed the company meanwhile. */
export function lookIfChanged(error: string): void {
  if (error === 'company_changed') lookAgain();
}
