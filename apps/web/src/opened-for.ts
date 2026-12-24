/**
 * How a write sent by `fetch` (a question to the assistant, the start of a talk) says which
 * companies its page was drawn for, as `useCommand()` does for the actions: their ids with commas
 * (docs/07-security.md §3.1). In a file of its own, so a screen that sends it loads nothing of the
 * server's.
 */
export const OPENED_FOR_HEADER = 'x-shakti-opened-for';

export const openedForHeader = (companies: readonly number[]): Record<string, string> =>
  companies.length === 0 ? {} : { [OPENED_FOR_HEADER]: companies.join(',') };
