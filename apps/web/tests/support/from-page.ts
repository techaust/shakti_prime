import type { Principal, SentWith } from '@shakti/contracts';

/**
 * What a page of the BOS drawn for this person sends beside an input: whose it is, the companies in
 * view, and the form's key when a repeat may act once (`sentWith()`).
 */
export const fromPageOf = (
  person: Pick<Principal, 'id' | 'entityIds'> | undefined,
  key?: string,
): SentWith => ({
  ...(key === undefined ? {} : { key }),
  person: person?.id ?? '',
  openedFor: [...(person?.entityIds ?? [])],
});
