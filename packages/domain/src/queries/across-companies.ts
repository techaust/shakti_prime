import { hasGrant, type PermissionKey, type Principal } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';

/**
 * Runs a read in the caller's request context, narrowed to `entityIds` when they are given:
 * `executeQuery()` or `withRequestContext()` with the caller's principal bound.
 */
export type CompanyRead = <T>(
  scope: { entityIds?: readonly number[] },
  fn: (ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>) => Promise<T>,
) => Promise<T>;

/**
 * Reads a list for a whole request. A team belongs to one company, so a request for several
 * companies carries none, and a team reader would see only their own rows under "All companies"
 * (AUDIT M24). Their list is therefore read once per company, each read narrowed to it as a list of
 * one company is, so row security applies the team they lead there and the list shows exactly what
 * the lists of their companies show. Everyone else's list stays one read. `permissions` are those
 * the list's rows are read under; the caller merges the parts (`mergeParts()`). A list asked of one
 * company (`entityId`) is one read narrowed to it.
 */
export async function readAcrossCompanies<T>(
  principal: Principal,
  permissions: readonly PermissionKey[],
  entityId: number | undefined,
  read: CompanyRead,
  fn: Parameters<typeof read<T>>[1],
): Promise<T[]> {
  if (entityId !== undefined) return [await read({ entityIds: [entityId] }, fn)];
  if (!readsTeamsApart(principal, permissions)) return [await read({}, fn)];
  return Promise.all(principal.entityIds.map((id) => read({ entityIds: [id] }, fn)));
}

/**
 * The scope of a read or a change of one customer in one company. A row of a list read company by
 * company opens only in a request narrowed to its company, since the whole request carries no team;
 * so the readers `readsTeamsApart()` picks out are narrowed to it. Everyone else keeps the whole
 * request, which also shows the customer's other companies, and a company outside the request
 * narrows nothing: the read answers that the customer is not there.
 */
export function customerScope(
  principal: Principal,
  entityId: number | undefined,
): { entityIds?: readonly number[] } {
  return companyScope(principal, ['crm.account.read', 'crm.lead.read'], entityId);
}

/**
 * The scope of a customer's chats in one company: as the customer's, and by the right to write to
 * them as well, which also reads a chat (`whatsapp_threads_read`).
 */
export function chatScope(
  principal: Principal,
  entityId: number | undefined,
): { entityIds?: readonly number[] } {
  return companyScope(principal, ['crm.account.read', 'crm.lead.read', 'messaging.send'], entityId);
}

/**
 * The scope of a call about one record of a known company, allowed under `permissions`: narrowed to
 * the company for the readers `readsTeamsApart()` picks out, the whole request for everyone else.
 */
export function companyScope(
  principal: Principal,
  permissions: readonly PermissionKey[],
  entityId: number | undefined,
): { entityIds?: readonly number[] } {
  return entityId !== undefined &&
    principal.entityIds.includes(entityId) &&
    readsTeamsApart(principal, permissions)
    ? { entityIds: [entityId] }
    : {};
}

/**
 * A team reader with a team in one or more of the several companies they act for: the one reader
 * whose request for several companies shows less than those companies do one by one.
 */
export function readsTeamsApart(
  principal: Principal,
  permissions: readonly PermissionKey[],
): boolean {
  return (
    principal.entityIds.length > 1 &&
    principal.teamId === undefined &&
    (principal.entityTeams ?? []).some((t) => principal.entityIds.includes(t.entityId)) &&
    permissions.some(
      (p) =>
        hasGrant(principal.permissions, p, 'team') && !hasGrant(principal.permissions, p, 'entity'),
    )
  );
}
