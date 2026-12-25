import { DomainError, hasGrant, SalespersonDto, type Principal } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, isNull, or, type SQL } from 'drizzle-orm';
import { checkPerson } from '../../command/run-command';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The most people the choice offers; it is a choice, not a directory. */
const MOST = 200;

/** Whether the lists of quotes and orders hold other people's too, and so offer whose to show. */
export function seesOthersSales(principal: Principal): boolean {
  return hasGrant(principal.permissions, 'crm.lead.read', 'team');
}

/** The choice itself, unexecuted so its plan can be read (`tests/spike/orders-explain.ts`). */
export function salespeopleQuery(ctx: Ctx) {
  const uer = schema.userEntityRoles;
  const rp = schema.rolePermissions;
  const p = schema.principals;
  return ctx.tx
    .selectDistinct({ id: p.id, name: p.displayName })
    .from(uer)
    .innerJoin(p, and(eq(p.id, uer.userId), eq(p.kind, 'user'), isNull(p.archivedAt)))
    .innerJoin(rp, and(eq(rp.roleId, uer.roleId), eq(rp.permissionKey, 'sales.quote.create')))
    .where(and(inArray(uer.entityId, [...ctx.entityIds]), ofTheirTeams(ctx)))
    .orderBy(asc(p.displayName), asc(p.id))
    .limit(MOST);
}

/**
 * Whose quotes and orders a list may be kept to: the people whose role makes quotes in the request's
 * companies, by name; a team reader's are those of the teams they lead. Someone who left stays out of
 * the choice, and their quotes stay in the list.
 */
export async function listSalespeople(ctx: Ctx): Promise<SalespersonDto[]> {
  const query = 'sales.salespeople';
  checkPerson(ctx.principal, query);
  if (!seesOthersSales(ctx.principal)) {
    throw new DomainError('forbidden', `${query} needs crm.lead.read for a team or wider`);
  }
  const rows = await salespeopleQuery(ctx);
  return rows.map((row) => SalespersonDto.parse(row));
}

/** The teams a team reader leads, each in its company; nothing narrows a reader of the company. */
function ofTheirTeams(ctx: Ctx): SQL | undefined {
  if (hasGrant(ctx.principal.permissions, 'crm.lead.read', 'entity')) return undefined;
  const uer = schema.userEntityRoles;
  const listed = (ctx.principal.entityTeams ?? []).map((t) =>
    and(eq(uer.entityId, t.entityId), eq(uer.teamId, t.teamId)),
  );
  const own = eq(uer.userId, ctx.principal.id);
  return ctx.principal.teamId === undefined
    ? or(own, ...listed)
    : or(own, eq(uer.teamId, ctx.principal.teamId), ...listed);
}
