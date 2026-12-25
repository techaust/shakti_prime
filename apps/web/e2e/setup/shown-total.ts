import type {
  CreateQuoteInput,
  CreateSalesOrderInput,
  Principal,
  QuoteDraftInput,
  SalesOrderDraftInput,
} from '@shakti/contracts';
import { executeQuery, previewQuote, previewSalesOrder } from '@shakti/domain';

/** A quote as its form sends it: with the total worked out for this person before the press. */
export async function shownQuote(
  person: Principal,
  draft: QuoteDraftInput,
): Promise<CreateQuoteInput> {
  const { totals } = await executeQuery(person, { entityIds: [draft.entityId] }, (ctx) =>
    previewQuote(ctx, draft),
  );
  return { ...draft, seen: { grandTotal: totals.grandTotal } };
}

/** The same of a dealer's order. */
export async function shownOrder(
  person: Principal,
  draft: SalesOrderDraftInput,
): Promise<CreateSalesOrderInput> {
  const { totals } = await executeQuery(person, { entityIds: [draft.entityId] }, (ctx) =>
    previewSalesOrder(ctx, draft),
  );
  return { ...draft, seen: { grandTotal: totals.grandTotal } };
}
