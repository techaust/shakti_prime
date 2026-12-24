/** What a save that was refused for the company says to the page (`useCommand()`). */
export const COMPANY_LOOK = 'shakti:company-look';

/**
 * Asks the page to look again which company is in view (`company-tabs.ts`). In a file of its own,
 * as every form carries it.
 */
export function lookAgain(): void {
  window.dispatchEvent(new Event(COMPANY_LOOK));
}
