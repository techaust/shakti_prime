import en from '../../messages/en.json';
import type { ActionResult } from '../actions/result';
import type { CommandFailure } from '../components/screens/use-command';

/**
 * The first failed answer among a page's reads, as the failure message shows it. The page carries
 * its sentence, so the person reads it with the page and waits for no file. For the server only:
 * it holds the whole catalogue.
 */
export function firstFailure(
  ...results: readonly ActionResult<unknown>[]
): CommandFailure | undefined {
  for (const result of results) {
    if (!result.ok) {
      return {
        error: result.error,
        sentence: en.errors[result.error],
        reference: result.reference,
        field: result.field,
        attempt: 0,
      };
    }
  }
  return undefined;
}
