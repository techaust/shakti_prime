import { StaffRoleKeySchema, type ExpenseCategory, type StaffRoleKey } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { lineOverLimit, linePolicyLimit } from './expense-limits';

type LineRow = typeof schema.expenseLines.$inferSelect;

/** The caller's roles in a company (one per company today; the rule takes any number). */
async function ownRoles(ctx: CommandContext, entityId: number): Promise<StaffRoleKey[]> {
  const u = schema.userEntityRoles;
  const r = schema.roles;
  const rows = await ctx.tx
    .select({ key: r.key })
    .from(u)
    .innerJoin(r, eq(r.id, u.roleId))
    .where(and(eq(u.userId, ctx.principal.id), eq(u.entityId, entityId)));
  return rows.flatMap((row) => {
    const key = StaffRoleKeySchema.safeParse(row.key);
    return key.success ? [key.data] : [];
  });
}

/**
 * FN5 (docs/03-roadmap-appendix/phase5.md §8.1, HR-3): at `submit`, each line of the caller's own
 * draft takes the policy limit of its category for the caller's roles in the claim's company at
 * that moment, kept on the line (`policy_limit`) with its flag, so the approver later sees the same
 * limit whatever the defaults become. A line over it is flagged, never refused. Answers the lines
 * as they now stand.
 */
export async function applyPolicyLimits(
  ctx: CommandContext,
  entityId: number,
  lines: readonly LineRow[],
): Promise<LineRow[]> {
  const roles = await ownRoles(ctx, entityId);
  const l = schema.expenseLines;
  const out: LineRow[] = [];
  for (const line of lines) {
    const policyLimit = linePolicyLimit(line.category as ExpenseCategory, roles);
    const overLimit = lineOverLimit(line.amount, policyLimit);
    if (policyLimit === line.policyLimit && overLimit === line.overLimit) {
      out.push(line);
      continue;
    }
    const [updated] = await ctx.tx
      .update(l)
      .set({ policyLimit, overLimit, updatedBy: ctx.principal.id })
      .where(and(eq(l.id, line.id), eq(l.entityId, entityId)))
      .returning();
    out.push(updated ?? line);
  }
  return out;
}
