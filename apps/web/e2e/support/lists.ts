import type { Locator, Page } from '@playwright/test';

/** The two lists of Papers and approvals, as each is named. */
export const TO_DO = 'For you to do, the longest waiting first';
export const WAITING = 'Waiting for others, the longest waiting first';

/** The lines of a list by its name: the rows of a table on a computer, cards on a phone. */
export function linesOf(page: Page, name: string | RegExp): Locator {
  return page
    .getByRole('table', { name })
    .getByRole('row')
    .or(page.getByRole('list', { name }).getByRole('listitem'));
}
