import type { SentWith } from '@shakti/contracts';

/** Whose page a form stands on, and the companies in view when it was opened (`useOpenedFor()`). */
export interface OpenedFor {
  person: string;
  companies: readonly number[];
}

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
