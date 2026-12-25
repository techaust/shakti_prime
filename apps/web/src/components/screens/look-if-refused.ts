import { lookIfChanged } from './opened-for';
import { personChanged } from './this-page';

/**
 * `lookIfChanged()` for what does not come through `settle()`, which would have covered the page: a
 * question or a talk sent by `fetch`, a plain form, the company switch.
 */
export function lookIfRefused(error: string): void {
  if (error === 'person_changed') personChanged();
  else lookIfChanged(error);
}
