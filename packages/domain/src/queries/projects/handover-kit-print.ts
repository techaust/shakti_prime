import {
  DomainError,
  HandoverKitForPrintSchema,
  type HandoverKitForPrint,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';

/**
 * A project's handover kit as its template prints it (J11, docs/03-roadmap-appendix/phase4.md
 * §9.1): read through `app.handover_kit_for_print()`, which only the worker principal
 * (`files.process`) may call, for a handover of the request's company: the project, its order's
 * number, the customer's name and site (no phone or email), the CMC's dates, each installed
 * serial's warranty, the items without serials and the filed certificates' masked files. Never a
 * price, rate, cost, phone number or identity digit. A handover outside the request is
 * `not_found`.
 */
export async function loadHandoverKitForPrint(
  ctx: Pick<RequestContext, 'tx'>,
  handoverId: string,
): Promise<HandoverKitForPrint> {
  let rows: { kit: unknown }[];
  try {
    rows = (await ctx.tx.execute(
      sql`select app.handover_kit_for_print(${handoverId}::uuid) as kit`,
    )) as unknown as { kit: unknown }[];
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    if ((cause as { constraint_name?: unknown }).constraint_name === 'project_handover_missing') {
      throw new DomainError('not_found', `handover ${handoverId} is not visible to the printer`, {
        reason: 'project_handover_missing',
      });
    }
    throw e;
  }
  return HandoverKitForPrintSchema.parse(rows[0]?.kit);
}
