import { schema, type RequestContext } from '@shakti/db';
import { asc, eq } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';

/** What an invitation's email says besides the link: who invited the person, and to which companies. */
export interface InvitationFacts {
  /** The inviter's name as the team sees it; null for an account without one. */
  invitedBy: string | null;
  /** The companies the invited person holds a role in, by brand name, in the companies' order. */
  companies: string[];
}

/** The facts of an invitation the caller has just sent (`admin.users.write`, as the command). */
export async function invitationFacts(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  userId: string,
): Promise<InvitationFacts> {
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const { principals, entities, userEntityRoles } = schema;
  const [inviter] = await ctx.tx
    .select({ name: principals.displayName })
    .from(principals)
    .where(eq(principals.id, ctx.principal.id));
  const companies = await ctx.tx
    .selectDistinct({ id: entities.id, name: entities.brandName })
    .from(userEntityRoles)
    .innerJoin(entities, eq(entities.id, userEntityRoles.entityId))
    .where(eq(userEntityRoles.userId, userId))
    .orderBy(asc(entities.id));
  return { invitedBy: inviter?.name ?? null, companies: companies.map((c) => c.name) };
}
