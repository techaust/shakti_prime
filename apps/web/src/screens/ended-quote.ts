import type { VendorQuoteDto } from '@shakti/contracts';

/**
 * The day an item's last quote ended, of those a line of this company could have taken
 * (`quotesFor()` in `order-draft.ts` has the ones it may take now); undefined where none ended. Apart
 * from the draft, so that it comes with the lines that say it.
 */
export function lastEnded(
  quotes: readonly VendorQuoteDto[],
  itemId: string,
  entityId: number | undefined,
): string | undefined {
  return quotes
    .filter(
      (q) =>
        q.itemId === itemId &&
        q.status === 'expired' &&
        (q.entityId === entityId || q.entityId === null),
    )
    .map((q) => q.validUntil)
    .toSorted()
    .at(-1);
}
