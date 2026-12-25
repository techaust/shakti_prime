import type { ActionResult } from '../../actions/result';
import { errorWords } from '../../i18n/error-words';
import type { ErrorKey } from '../../i18n/types';
import { SITE_CLOSED } from '../../site-shut';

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
 * What a call that brought no answer is said with: the site is shut (`closed-answer.ts` gives the
 * failed call this word), so nothing was saved and what was typed still stands; the connection
 * dropped; or our own side failed.
 */
export function noAnswerKey(e: unknown): 'site_closed_save' | 'connection_lost' | 'internal' {
  if (e instanceof Error && e.message === SITE_CLOSED) return 'site_closed_save';
  return connectionDropped(e) ? 'connection_lost' : 'internal';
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

/**
 * Waits for a server action's answer. An action never throws (it answers an `ActionResult`), so a
 * rejected call means the answer never arrived: the site is shut (`site_closed_save`), the connection
 * dropped (`connection_lost`), or the deployment changed under an open page (`internal`). That is shown as a sentence in place of the
 * screen's error boundary, and the person can try again.
 *
 * A failure is handed on once it can be said: `errorWords.ready()` waits a moment for the file of
 * sentences when the failure comes before it. So a form, a toast and an upload each say a failure
 * the moment they hear of it.
 */
export async function settle<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  let result: ActionResult<T>;
  try {
    result = await call();
  } catch (e) {
    const error: ErrorKey = noAnswerKey(e);
    return { ok: false, error };
  }
  if (!result.ok) await errorWords.ready(result.error);
  return result;
}
