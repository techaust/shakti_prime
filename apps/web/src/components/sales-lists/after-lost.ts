import { mayBeSaved } from '../screens/settle';
import type { CommandFailure } from '../screens/use-command';

/**
 * How a form that sets what stands is run (`useCommand`), since an answer that never came leaves it
 * open whether it was saved. The page reads again what stands there (`readAgain`), and the key goes
 * with the last details sent: the same ones act once, and others are saved as a change of their own.
 */
export const setsWhatStands = (input: unknown, readAgain: () => void) => ({
  subject: JSON.stringify(input),
  onFailed: (failure: CommandFailure) => {
    if (mayBeSaved(failure)) readAgain();
  },
});
