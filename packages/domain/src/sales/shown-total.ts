import { ShownTotal, type Money } from '@shakti/contracts';
import { assertAsRead } from '../command/as-read';
import type { CommandContext } from '../command/context';

/**
 * Holds the press that makes a quote or an order to the total its form showed. The document is priced
 * again in the press's own transaction, so a price list or a tax rate that changed since the form was
 * read gives another total: the press is then refused with the new one to read. Nothing says who
 * changed it, since the total rests on many rows. A press that sent no total is refused too.
 */
export async function assertShownTotal(
  ctx: CommandContext,
  seen: ShownTotal | undefined,
  grandTotal: Money,
): Promise<void> {
  await assertAsRead(ctx, {
    // Without its one fact it is refused as the press of an older page.
    seen: seen ?? ({} as ShownTotal),
    now: { grandTotal },
    dto: ShownTotal,
    by: {},
  });
}
