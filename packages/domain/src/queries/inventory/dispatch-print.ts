import { ChallanForPrintSchema, DomainError, type ChallanForPrint } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';

/**
 * A delivery challan as its template prints it (D2, docs/03-roadmap-appendix/phase3.md §8.1):
 * read through `app.challan_for_print()`, which only the worker principal (`files.process`) may
 * call: the dispatch, its order's customer and site, the vehicle, the latest e-way bill, and its
 * lines by order line, a kit as the order's kit line with its value and its components under it,
 * each at its own; where a kit has no values a part, only what the whole kit is worth; a transfer
 * with no value. A challan outside the request is `not_found`.
 */
export async function loadChallanForPrint(
  ctx: Pick<RequestContext, 'tx'>,
  challanId: string,
): Promise<ChallanForPrint> {
  let rows: { challan: unknown }[];
  try {
    rows = (await ctx.tx.execute(
      sql`select app.challan_for_print(${challanId}::uuid) as challan`,
    )) as unknown as { challan: unknown }[];
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    if ((cause as { constraint_name?: unknown }).constraint_name === 'dispatch_missing') {
      throw new DomainError('not_found', `challan ${challanId} is not visible to the printer`, {
        reason: 'dispatch_missing',
      });
    }
    throw e;
  }
  return ChallanForPrintSchema.parse(rows[0]?.challan);
}
