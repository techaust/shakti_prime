import { DiscomPackForPrintSchema, DomainError, type DiscomPackForPrint } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';

/**
 * A DISCOM pack as its template prints it (J10, docs/03-roadmap-appendix/phase4.md §8.3): read
 * through `app.discom_pack_for_print()`, which only the worker principal (`files.process`) of the
 * pack's company may call, from the project's records alone: no price, rate or cost, and a
 * document by its requirement and when it was filed, never its content or digits. A pack outside
 * the request is `not_found`.
 */
export async function loadDiscomPackForPrint(
  ctx: Pick<RequestContext, 'tx'>,
  packId: string,
): Promise<DiscomPackForPrint> {
  let rows: { pack: unknown }[];
  try {
    rows = (await ctx.tx.execute(
      sql`select app.discom_pack_for_print(${packId}::uuid) as pack`,
    )) as unknown as { pack: unknown }[];
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    if ((cause as { constraint_name?: unknown }).constraint_name === 'discom_pack_missing') {
      throw new DomainError('not_found', `DISCOM pack ${packId} is not visible to the printer`, {
        reason: 'discom_pack_missing',
      });
    }
    throw e;
  }
  return DiscomPackForPrintSchema.parse(rows[0]?.pack);
}
