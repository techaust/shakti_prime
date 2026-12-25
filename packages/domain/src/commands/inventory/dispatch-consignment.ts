import { IdSchema, MoneySchema, StockQtySchema } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { CommandContext } from '../../command/context';
import { consignmentShares, type PartShare } from '../../stock/consignment';
import { dispatchCall } from './dispatch-shared';

/** One order line a dispatch carries goods of, as `app.dispatch_consignment()` answers it. */
const ConsignmentFacts = z.array(
  z.strictObject({
    lineId: IdSchema,
    qty: StockQtySchema,
    total: MoneySchema,
    parts: z.array(
      z.strictObject({
        itemId: IdSchema,
        qtyNeeded: StockQtySchema,
        unitPrice: MoneySchema.nullable(),
        picked: StockQtySchema,
        before: z.array(
          z.strictObject({
            qtyPicked: StockQtySchema,
            qtyReturned: StockQtySchema,
            value: MoneySchema.nullable(),
          }),
        ),
      }),
    ),
  }),
);

/** What a picked item of an order line goes at, as `app.dispatch_ready()` takes it. */
export type LineShare = { lineId: string } & PartShare;

/**
 * What each item picked on a dispatch is worth: the order's own figures from
 * `app.dispatch_consignment()`, which locks the order and the dispatch, shared out by
 * `consignmentShares()`. None for a transfer, whose value is a cost and the ledger's. For a holder
 * of `inventory.dispatch.write`; neither the figures nor the shares leave the command.
 */
export async function dispatchShares(
  ctx: Pick<CommandContext, 'tx'>,
  dispatchId: string,
): Promise<LineShare[]> {
  const [row] = await dispatchCall<{ facts: unknown }>(
    ctx.tx,
    sql`select app.dispatch_consignment(${dispatchId}::uuid) as facts`,
  );
  return ConsignmentFacts.parse(row?.facts).flatMap(({ lineId, ...line }) =>
    consignmentShares(line).map((share) => ({ lineId, ...share })),
  );
}
