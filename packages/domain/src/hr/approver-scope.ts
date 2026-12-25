import { DomainError, hasGrant, type PermissionKey } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { onStaffSql } from './on-staff';

/**
 * The team-scope approver's rule (HR1's for leave, FN5's for expense claims): a holder of
 * `permission` for the company decides for anyone in it; at team scope the caller decides only for
 * the people they manage, whose manager (`managerId`, the employee's `employees.manager_id`, in the
 * same company by its foreign key) is the caller's own record, in post. Refused with `refusal`.
 */
export async function assertManagesEmployee(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  permission: PermissionKey,
  managerId: string | null,
  refusal: { message: string; reason: string },
): Promise<void> {
  if (hasGrant(ctx.principal.permissions, permission, 'entity')) return;
  const e = schema.employees;
  const [manager] =
    managerId === null
      ? []
      : await ctx.tx
          .select({ id: e.id })
          .from(e)
          .where(and(eq(e.id, managerId), eq(e.userId, ctx.principal.id), onStaffSql(e.leftOn)))
          .limit(1);
  if (!manager) {
    throw new DomainError('forbidden', refusal.message, { reason: refusal.reason });
  }
}
