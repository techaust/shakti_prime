import { unsavedParts } from '../screens/unsaved';

/**
 * Runs `go`, which puts another part, lead or chat in the place of one that may hold words nobody
 * saved, once the person agrees to lose them. Should `go` not get through (no signal), what stays
 * on the page is asked about again.
 *
 * The person stays on the page, so a call result that waits its ten seconds goes on waiting, with
 * its Undo: `askBeforeLeaving()`, which sends it first, is for leaving the page.
 */
export function askFirst(go: () => void): void {
  const asker = [...unsavedParts].find((part) => !part.givenUp);
  if (asker === undefined) go();
  else asker.ask(go);
}
