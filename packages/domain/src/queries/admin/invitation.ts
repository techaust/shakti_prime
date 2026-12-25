import { StaffRoleKeySchema, type StaffRoleKey } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { asc, eq } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';

/** What an invitation's email says besides the link: who invited the person, to which companies, as what. */
export interface InvitationFacts {
  /** The inviter's name as the team sees it; null for an account without one. */
  invitedBy: string | null;
  /** The companies the invited person works in, by brand name and in their order, with their role. */
  companies: { name: string; role: StaffRoleKey }[];
}

/** The facts of an invitation the caller has just sent (`admin.users.write`, as the command). */
export async function invitationFacts(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  userId: string,
): Promise<InvitationFacts> {
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const { principals, entities, roles, userEntityRoles } = schema;
  const [inviter] = await ctx.tx
    .select({ name: principals.displayName })
    .from(principals)
    .where(eq(principals.id, ctx.principal.id));
  const companies = await ctx.tx
    .select({ name: entities.brandName, role: roles.key })
    .from(userEntityRoles)
    .innerJoin(entities, eq(entities.id, userEntityRoles.entityId))
    .innerJoin(roles, eq(roles.id, userEntityRoles.roleId))
    .where(eq(userEntityRoles.userId, userId))
    .orderBy(asc(entities.id));
  return {
    invitedBy: inviter?.name ?? null,
    companies: companies.map((c) => ({ name: c.name, role: StaffRoleKeySchema.parse(c.role) })),
  };
}
