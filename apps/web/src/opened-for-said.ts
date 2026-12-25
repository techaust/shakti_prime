import type { OpenedFor } from './opened-for';

// How a page says whose it is where no action carries it (`sentWith()`), apart from that, which
// every page of the BOS loads.

/**
 * The header of a call by `fetch` (a question to the assistant, the start of a talk, the token of
 * the live updates): the person, then the companies' ids with commas (docs/07-security.md §3.1).
 */
export const OPENED_FOR_HEADER = 'x-shakti-opened-for';

export const openedForHeader = (openedFor: OpenedFor | undefined): Record<string, string> =>
  openedFor === undefined
    ? {}
    : { [OPENED_FOR_HEADER]: `${openedFor.person};${openedFor.companies.join(',')}` };

/** The field in which a plain form or an address of a page says it: a new password, a download. */
export const DRAWN_FOR_FIELD = 'drawnFor';
