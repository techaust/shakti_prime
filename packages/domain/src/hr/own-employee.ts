import { DomainError } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { onStaffSql } from './on-staff';

/**
 * The caller's own employee record in a company (HR1), on the staff: what a check-in and an
 * expense claim are recorded against (docs/03-roadmap-appendix/phase4.md §8.5). A person HR has
 * not added, or who has left, records neither.
 */
export async function ownEmployee(
  ctx: Pick<CommandContext, 'tx' | 'principal' | 'entityIds'>,
  entityId: number,
): Promise<{ id: string; entityId: number; userId: string }> {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  const e = schema.employees;
  const [row] = await ctx.tx
    .select({ id: e.id, entityId: e.entityId })
    .from(e)
    .where(and(eq(e.userId, ctx.principal.id), eq(e.entityId, entityId), onStaffSql(e.leftOn)))
    .limit(1);
  if (!row) {
    throw new DomainError('forbidden', `no active employee record in company ${entityId}`, {
      reason: 'own_employee_missing',
    });
  }
  // The row's `user_id`, which the lookup matched: the person the record is.
  return { ...row, userId: ctx.principal.id };
}
