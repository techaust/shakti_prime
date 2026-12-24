import { askBeforeLeaving } from '../screens/unsaved';

/**
 * Runs `go`, which puts another part, lead or chat in the place of one that may hold words nobody
 * saved, once the person agrees to lose them. Should `go` not get through (no signal), what stays
 * on the page is asked about again.
 */
export function askFirst(go: () => void): void {
  askBeforeLeaving((stayed) => {
    stayed();
    go();
  });
}
