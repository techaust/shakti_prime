import type { ActionResult } from '../../actions/result';
import { errorWords } from '../../i18n/error-words';
import type { ErrorKey } from '../../i18n/types';
import { isCovered, isForAnother, personChanged } from './this-page';

/**
 * Whether a call was rejected because the connection dropped: `fetch` rejects with a `TypeError`
 * in every browser. Anything else came from our side (the release changed under an open page, the
 * server broke off).
 */
export function connectionDropped(e: unknown): boolean {
  // Only `false` says so: outside a browser the field is not there.
  const online = typeof navigator === 'undefined' ? undefined : navigator.onLine;
  return e instanceof TypeError || online === false;
}

/**
 * Whether nobody knows what became of a call: its answer never arrived (`settle()`), so the change
 * may have been saved. The server never fails as `internal` without a reference.
 */
export function answerLost({
  error,
  reference,
}: {
  error: string;
  reference?: string | undefined;
}): boolean {
  return error === 'connection_lost' || (error === 'internal' && reference === undefined);
}

/** Whether the change may have been saved although the person sees a failure. */
export function mayBeSaved(failure: { error: string }): boolean {
  return failure.error === 'internal' || failure.error === 'connection_lost';
}

/** The answer to a page whose person is not the one signed in. */
const NOT_ITS_PERSONS = { ok: false, error: 'person_changed' } as const;

/**
 * Waits for a server action's answer. An action never throws (it answers an `ActionResult`), so a
 * rejected call means the answer never arrived: the connection dropped (`connection_lost`), or the
 * deployment changed under an open page (`internal`). That is shown as a sentence in place of the
 * screen's error boundary, and the person can try again.
 *
 * A failure is handed on once it can be said: `errorWords.ready()` waits a moment for the file of
 * sentences when the failure comes before it. So a form, a toast and an upload each say a failure
 * the moment they hear of it.
 *
 * An answer for another person than the one whose page this is, who signed in on this browser
 * since, is never handed on (`person_changed`): neither what was read nor why it was refused is
 * this page's to show. The frame is told, and covers the page (`shell/other-person.tsx`).
 */
export async function settle<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  // Under the cover nothing is sent: it would be asked as the second person, and an answer can bring
  // their page with it, in place of the one kept here.
  if (isCovered()) return NOT_ITS_PERSONS;
  let result: ActionResult<T>;
  try {
    result = await call();
  } catch (e) {
    const error: ErrorKey = connectionDropped(e) ? 'connection_lost' : 'internal';
    return { ok: false, error };
  }
  // For somebody else, or for nobody, whose sign-in ended while the page was being covered: it waits
  // for its own person then, and does not go to sign-in.
  if (isForAnother(result.person) || (result.person === undefined && isCovered())) {
    personChanged();
    return NOT_ITS_PERSONS;
  }
  if (!result.ok) await errorWords.ready(result.error);
  return result;
}
