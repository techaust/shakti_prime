import { personChanged } from './this-page';

/** What a save that was refused for the company says to the page (`useCommand()`). */
export const COMPANY_LOOK = 'shakti:company-look';

/**
 * Asks the page to look again which company is in view (`company-tabs.ts`). In a file of its own,
 * as every form carries it.
 */
export function lookAgain(): void {
  window.dispatchEvent(new Event(COMPANY_LOOK));
}

/**
 * Looks again when an answer was refused because another tab changed the company meanwhile, or
 * because somebody else signed in there.
 */
export function lookIfChanged(error: string): void {
  if (error === 'company_changed') lookAgain();
  if (error === 'person_changed') personChanged();
}

let others: readonly number[] | undefined;

/** The companies the page on the screen was drawn for, while the frame names others. */
export const drawnForOthers = (): readonly number[] | undefined => others;

/** Notes them and has the tab look; the function it answers says the page is gone or right again. */
export function pageOfOthers(companies: readonly number[]): () => void {
  others = companies;
  lookAgain();
  return () => {
    others = undefined;
  };
}
