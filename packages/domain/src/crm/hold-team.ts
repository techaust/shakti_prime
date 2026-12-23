import { sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';

/**
 * Holds a person's team in a company until the command commits, before the command reads the team
 * to write it on work it gives them. A change of their team (`app.move_work_to_team()`) takes the
 * same key alone: work given first is then moved with the rest, and work given after it reads the
 * new team. Taken before the lead's own row, so the two never wait on each other; two people giving
 * work to one person never wait on each other either.
 */
export async function holdPersonsTeam(
  ctx: Pick<CommandContext, 'tx'>,
  entityId: number,
  userId: string,
): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock_shared(hashtextextended(${`team-of:${String(entityId)}:${userId}`}, 0))`,
  );
}
