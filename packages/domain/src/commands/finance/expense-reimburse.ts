import {
  DomainError,
  ExpenseReimbursementDto,
  ExpenseReimbursementExportDto,
  ExportExpenseReimbursementInput,
  newId,
  ReimburseExpensesInput,
  type ExpenseClaimState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { istCalendarDate } from '../../numbering/financial-year';
import {
  readReimbursement,
  readReimbursementExport,
  toReimbursementDto,
} from '../../queries/finance/expense-approval';
import { monthEndOf } from '../../queries/finance/stock-valuation';
import { transition } from '../../state-machines/define-machine';
import { expenseClaimMachine } from '../../state-machines/machines/expense-claim';

/**
 * FN5 the monthly reimbursement (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07): Accounts
 * (`finance.payment.write`) pays a company's month once it is over in India. Every claim approved
 * before the next month began and not yet paid goes into the month's one run, in one transaction
 * (`app.expense_reimburse_month()`): a claim approved after its month's run goes into the next
 * month's, and two runs of one month at once give one. The run is the BOS's record that Accounts
 * pays the claims, not a `payments` row. Its file lists each of its claims once. People only; no
 * event (HR4 reads the runs).
 */

/** `finance.expense.reimburse` (machine `reimburse`, per claim): a company's month's run. */
export const reimburseExpenses = defineCommand({
  name: 'finance.expense.reimburse',
  permission: 'finance.payment.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ReimburseExpensesInput,
  output: ExpenseReimbursementDto,
  auditFields: ['monthEnd', 'claimCount', 'reimbursementTotal', 'state', 'claimTotal'],
  constraintReasons: { expense_reimbursements_entity_month_unique: 'expense_month_reimbursed' },
  async handler(ctx, input) {
    if (!ctx.entityIds.includes(input.entityId)) {
      throw new DomainError('forbidden', 'company outside the request scope', {
        reason: 'config_company_scope',
      });
    }
    const monthEnd = monthEndOf(input.month);
    if (monthEnd >= istCalendarDate(ctx.now)) {
      throw new DomainError('validation_failed', `month ${input.month} is not over`, {
        reason: 'expense_month_open',
      });
    }
    const paid = (await ctx.tx.execute(sql`
      select reimbursement_id::text as reimbursement_id, claim_id::text as claim_id
        from app.expense_reimburse_month(${input.entityId}::smallint, ${monthEnd}::date)
    `)) as unknown as { reimbursement_id: string; claim_id: string }[];
    const runId = paid[0]?.reimbursement_id;
    if (runId === undefined) {
      throw new DomainError('conflict', `no approved claim waits for month ${input.month}`, {
        reason: 'expense_reimburse_none',
      });
    }
    const run = await readReimbursement(ctx, runId, input.entityId);
    const c = schema.expenseClaims;
    const claims = await ctx.tx
      .select()
      .from(c)
      .where(and(eq(c.reimbursementId, run.id), eq(c.entityId, run.entityId)))
      .orderBy(asc(c.id));
    if (claims.length !== paid.length) {
      throw new DomainError('internal', `run ${run.id} paid claims the caller does not read`);
    }
    for (const claim of claims) {
      // Each claim moves from approved through the machine; the definer wrote the move.
      transition(
        expenseClaimMachine,
        {
          state: 'approved' as ExpenseClaimState,
          claimantId: claim.createdBy,
          managerApproverId: claim.managerApprovedBy,
          lineCount: 0,
          receiptsComplete: true,
        },
        'reimburse',
        { actor: { kind: 'principal', principal: ctx.principal }, now: ctx.now, params: {} },
      );
      ctx.audit({
        aggregateType: 'expense_claim',
        aggregateId: claim.id,
        entityId: claim.entityId,
        before: { state: 'approved', claimTotal: claim.total },
        after: { state: claim.state, claimTotal: claim.total },
      });
    }
    ctx.audit({
      aggregateType: 'expense_reimbursement',
      aggregateId: run.id,
      entityId: run.entityId,
      before: null,
      after: { monthEnd: run.monthEnd, claimCount: run.claimCount, reimbursementTotal: run.total },
    });
    return toReimbursementDto(run);
  },
});

/**
 * `finance.expense.reimbursement.export` (RPT-02): one run as a file, one row per claim; the CSV is
 * made in the browser from the answer (`csvText()`), as the ageing download is. A command so that
 * every download is on the audit trail with the company, the month and the row count, never an
 * amount. `reports.export` with `finance.payment.write`; people only.
 */
export const exportExpenseReimbursement = defineCommand({
  name: 'finance.expense.reimbursement.export',
  permission: 'reports.export',
  minScope: 'team',
  alsoRequires: [{ permission: 'finance.payment.write', minScope: 'entity' }],
  peopleOnly: true,
  input: ExportExpenseReimbursementInput,
  output: ExpenseReimbursementExportDto,
  auditFields: ['monthEnd', 'rowCount'],
  async handler(ctx, input) {
    const file = await readReimbursementExport(ctx, input);
    ctx.audit({
      aggregateType: 'expense_reimbursement_export',
      aggregateId: newId(),
      entityId: input.entityId,
      after: { monthEnd: file.reimbursement.monthEnd, rowCount: file.rows.length },
    });
    return file;
  },
});
