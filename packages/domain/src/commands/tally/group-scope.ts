import { DomainError } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';

/**
 * Refuses a change to a connector or a release from a request that does not act for every active
 * company (ADR 0016). Either serves the whole group, so an Executive acting in one company must
 * not turn off, or replace, what the others' records come through. The definers behind the
 * commands hold the same rule; mapping a Tally company needs only that company.
 */
export async function assertTallyGroupScope(ctx: Pick<CommandContext, 'tx'>): Promise<void> {
  const covered = (await ctx.tx.execute(
    sql`select app.request_covers_group() as ok`,
  )) as unknown as { ok: boolean }[];
  if (covered[0]?.ok !== true) {
    throw new DomainError('forbidden', 'a connector or release needs every company in scope', {
      reason: 'tally_needs_all_companies',
    });
  }
}
