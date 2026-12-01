import {
  DomainError,
  ExpenseCategorySchema,
  type ExpenseCategory,
  type ExpenseReimbursementDto,
  type ExpenseReimbursementExportDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type Tx = QueryContext['tx'];

/**
 * FN5 expense approval (docs/03-roadmap-appendix/phase5.md §8.1): the reads the approvers and
 * Accounts make, each under the caller's own row security. The person behind a claim (their
 * sign-in, their manager's record, their name) comes from `app.expense_claimants()`, which answers
 * only for a claim the caller reads; `employees_read` carries the phone and stays as it is.
 */

export interface Claimant {
  claimId: string;
  employeeId: string;
  /** The person's sign-in: the machine's claimant. */
  userId: string | null;
  /** Their manager's employee record in the claim's company. */
  managerId: string | null;
  name: string;
}

/** The person behind each claim the caller reads, by claim id. */
export async function readClaimants(tx: Tx, claimIds: readonly string[]) {
  const out = new Map<string, Claimant>();
  if (claimIds.length === 0) return out;
  const rows = (await tx.execute(sql`
    select claim_id::text as claim_id, employee_id::text as employee_id, user_id::text as user_id,
           manager_id::text as manager_id, name
      from app.expense_claimants(string_to_array(${claimIds.join(',')}, ',')::uuid[])
  `)) as unknown as {
    claim_id: string;
    employee_id: string;
    user_id: string | null;
    manager_id: string | null;
    name: string;
  }[];
  for (const row of rows) {
    out.set(row.claim_id, {
      claimId: row.claim_id,
      employeeId: row.employee_id,
      userId: row.user_id,
      managerId: row.manager_id,
      name: row.name,
    });
  }
  return out;
}

type ReimbursementRow = typeof schema.expenseReimbursements.$inferSelect;

export function toReimbursementDto(row: ReimbursementRow): ExpenseReimbursementDto {
  return {
    id: row.id,
    entityId: row.entityId,
    monthEnd: row.monthEnd,
    claimCount: row.claimCount,
    total: row.total,
    createdAt: row.createdAt.toISOString(),
  };
}

/** One company's run by its id, read with `finance.payment.write`; refused when not readable. */
export async function readReimbursement(
  ctx: QueryContext,
  id: string,
  entityId: number,
): Promise<ReimbursementRow> {
  const r = schema.expenseReimbursements;
  const [row] = await ctx.tx
    .select()
    .from(r)
    .where(and(eq(r.id, id), eq(r.entityId, entityId)))
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', `reimbursement ${id} is not readable`, {
      reason: 'expense_reimbursement_missing',
    });
  }
  return row;
}

/**
 * A run's file (PRD FIN-07, RPT-02): one row per claim it paid, each once, in id order, with the
 * person, the company, the claim's submitted and approved days (IST), its total and its lines'
 * categories. `expense_claims_reimbursement_idx` serves the claims, `expense_lines_claim_idx`
 * their lines.
 */
export async function readReimbursementExport(
  ctx: QueryContext,
  input: { id: string; entityId: number },
): Promise<ExpenseReimbursementExportDto> {
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  const run = await readReimbursement(ctx, input.id, input.entityId);
  const c = schema.expenseClaims;
  const claims = await ctx.tx
    .select({
      id: c.id,
      total: c.total,
      submittedAt: c.submittedAt,
      approvedAt: c.approvedAt,
    })
    .from(c)
    .where(and(eq(c.reimbursementId, run.id), eq(c.entityId, run.entityId)))
    .orderBy(asc(c.id));
  const ids = claims.map((claim) => claim.id);
  const l = schema.expenseLines;
  const lines =
    ids.length === 0
      ? []
      : await ctx.tx
          .selectDistinct({ claimId: l.claimId, category: l.category })
          .from(l)
          .where(and(inArray(l.claimId, ids), eq(l.entityId, run.entityId)));
  const categories = new Map<string, ExpenseCategory[]>();
  for (const line of lines) {
    const parsed = ExpenseCategorySchema.parse(line.category);
    categories.set(line.claimId, [...(categories.get(line.claimId) ?? []), parsed]);
  }
  const people = await readClaimants(ctx.tx, ids);
  const e = schema.entities;
  const [company] = await ctx.tx
    .select({ name: e.brandName })
    .from(e)
    .where(eq(e.id, run.entityId))
    .limit(1);
  return {
    reimbursement: toReimbursementDto(run),
    rows: claims.map((claim) => {
      if (claim.submittedAt === null || claim.approvedAt === null) {
        throw new DomainError('internal', `claim ${claim.id} was paid without its approval`);
      }
      return {
        claimId: claim.id,
        person: people.get(claim.id)?.name ?? '',
        company: company?.name ?? '',
        submittedOn: istCalendarDate(claim.submittedAt),
        approvedOn: istCalendarDate(claim.approvedAt),
        total: claim.total,
        categories: (categories.get(claim.id) ?? []).sort(),
      };
    }),
  };
}
