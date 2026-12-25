/**
 * Who this browser's pages were last drawn for, which every tab can read at once, also one that
 * slept or hears nothing: the person's id and the time the server drew the page, never a name. It is
 * only a reason to ask the server, whose session is the truth (docs/07-security.md §3.1). It goes
 * when somebody signs out. A browser that keeps nothing has none, and the page then finds out by
 * the answers it gets (`settle()`).
 */
export const LAST_PERSON = 'shakti:last-person';

interface LastPerson {
  person: string;
  at: number;
}

export function lastPerson(): LastPerson | undefined {
  try {
    const kept = JSON.parse(window.localStorage.getItem(LAST_PERSON) ?? 'null') as unknown;
    if (typeof kept !== 'object' || kept === null) return undefined;
    const { person, at } = kept as Partial<LastPerson>;
    return typeof person === 'string' && typeof at === 'number' ? { person, at } : undefined;
  } catch {
    return undefined;
  }
}

/** Notes the person, unless a later page was already another's: a slow page tells nothing old. */
export function notePerson(person: string, at: number): void {
  const last = lastPerson();
  if (last !== undefined && last.at >= at) return;
  try {
    window.localStorage.setItem(LAST_PERSON, JSON.stringify({ person, at }));
  } catch {
    // Kept nowhere, as above.
  }
}

export function forgetPerson(): void {
  try {
    window.localStorage.removeItem(LAST_PERSON);
  } catch {
    // Nothing was kept.
  }
}
