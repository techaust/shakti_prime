/**
 * The error sentences every staff page carries (`ClientMessages`), so a failure can be said also
 * when the file with all of them cannot be had (`error-words.ts`): the signal is gone, the sign-in
 * has ended, too many tries, our own side failed, and one sentence for every other refusal.
 *
 * That one says nothing was saved, so the two answers that come after something was saved stand
 * here with their own words (`actions/admin.ts`, `actions/tally.ts`). An answer that got lost is
 * `connection_lost`: nobody knows then whether the change was saved, and the sentence claims
 * neither. Two ways go on from it. A form that sends its key again with every try says
 * `answer_lost`: trying again saves nothing twice (`SaveFailure`). A press on a record's page looks
 * for its answer by its key first, and says `answer_unknown` or `answer_not_saved`, what the look
 * found (`use-press.ts`, `record-watch.tsx`).
 */
export const SHORT_ERROR_KEYS = [
  'connection_lost',
  'answer_lost',
  'answer_unknown',
  'answer_not_saved',
  'unauthorized',
  'rate_limited',
  'internal',
  'not_saved',
  'invite_mail_failed',
  'tally_key_not_shown',
] as const;

const SHORT: ReadonlySet<string> = new Set(SHORT_ERROR_KEYS);

/** Whether the page has this sentence itself, whatever became of the file. */
export function isShortError(key: string): boolean {
  return SHORT.has(key);
}
