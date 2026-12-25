import type { SentWith } from '@shakti/contracts';

/** Whose page a form stands on, and the companies in view when it was opened (`useOpenedFor()`). */
export interface OpenedFor {
  person: string;
  companies: readonly number[];
}

/**
 * How a write sent by `fetch` (a question to the assistant, the start of a talk, the token of the
 * live updates) says whose page it comes from and which companies it was opened for, as
 * `useCommand()` does for the actions: the person, then the companies' ids with commas
 * (docs/07-security.md §3.1). In a file of its own, so a screen that sends it loads nothing of the
 * server's.
 */
export const OPENED_FOR_HEADER = 'x-shakti-opened-for';

/**
 * An action's second argument: the form's key, with whose page it is on and the companies it was
 * opened for, so that neither a person who signs in nor a company chosen in another tab meanwhile
 * gets what is saved (docs/07-security.md §3.1). The key alone, or nothing, outside the BOS's own
 * screens, which the server refuses.
 */
export function sentWith(
  key: string | undefined,
  openedFor: OpenedFor | undefined,
): SentWith | string | undefined {
  if (openedFor === undefined) return key;
  const { person, companies } = openedFor;
  return { ...(key === undefined ? {} : { key }), person, openedFor: [...companies] };
}

/** The field in which a plain form of a staff page (a new password, the company switch) says it. */
export const DRAWN_FOR_FIELD = 'drawnFor';

export const openedForHeader = (openedFor: OpenedFor | undefined): Record<string, string> =>
  openedFor === undefined
    ? {}
    : { [OPENED_FOR_HEADER]: `${openedFor.person};${openedFor.companies.join(',')}` };
