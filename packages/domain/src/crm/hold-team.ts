import { schema } from '@shakti/db';
import { and, eq, sql } from 'drizzle-orm';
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

/**
 * The caller's own team in the company as their role names it now, held until the command commits:
 * for work they give themselves. A request that began before their team was changed still carries
 * the old one (`principal.teamId`), and the change has already moved what it found. Somebody with no
 * role row there keeps the team of the request.
 */
export async function holdOwnTeam(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  entityId: number,
): Promise<string | null> {
  await holdPersonsTeam(ctx, entityId, ctx.principal.id);
  const uer = schema.userEntityRoles;
  const [role] = await ctx.tx
    .select({ teamId: uer.teamId })
    .from(uer)
    .where(and(eq(uer.userId, ctx.principal.id), eq(uer.entityId, entityId)))
    .limit(1);
  return role === undefined ? (ctx.principal.teamId ?? null) : role.teamId;
}
