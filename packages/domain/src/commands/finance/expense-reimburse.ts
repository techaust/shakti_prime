import {
  DomainError,
  ExpenseReimbursementDto,
  ExpenseReimbursementExportDto,
  ExpensesToPayExportDto,
  ExportExpenseReimbursementInput,
  ExportExpensesToPayInput,
  newId,
  ReimburseExpensesInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { raced } from '../../command/raced';
import { istCalendarDate } from '../../numbering/financial-year';
import { countedClaims, sameClaims } from '../../finance/claims-fingerprint';
import {
  claimsPaidMeanwhile,
  claimsToPay,
  monthChanged,
  readExpensesToPayExport,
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
 * month's, and two runs of one month at once give one. What is paid is what the person was shown
 * (`shown`: the claims' fingerprint, their count and sum), or nothing is paid and the refusal says
 * what changed; the run's claims never change again, so its file works out the same fingerprint,
 * and the audit row keeps the one confirmed. The run is the BOS's record that Accounts
 * pays the claims, not a `payments` row. Its file lists each of its claims once. People only; no
 * event (HR4 reads the runs).
 */

/** A company's month is paid once: the second of two at once is told what the first paid. */
const RUN_UNIQUE = 'expense_reimbursements_entity_month_unique';

/** `finance.expense.reimburse` (machine `reimburse`, per claim): a company's month's run. */
export const reimburseExpenses = defineCommand({
  name: 'finance.expense.reimburse',
  permission: 'finance.payment.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ReimburseExpensesInput,
  output: ExpenseReimbursementDto,
  auditFields: [
    'monthEnd',
    'claimCount',
    'reimbursementTotal',
    'claimsFingerprint',
    'state',
    'claimTotal',
  ],
  constraintReasons: { [RUN_UNIQUE]: 'expense_month_reimbursed' },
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
    const month = { entityId: input.entityId, monthEnd };
    const paidAlready = async () => {
      const left = await claimsToPay(ctx, input.entityId, monthEnd);
      const changed = await claimsPaidMeanwhile(ctx, month, input.shown, left);
      return new DomainError('conflict', `month ${input.month} is already paid`, {
        reason: 'expense_month_reimbursed',
        ...(changed === undefined ? {} : { changed }),
      });
    };
    const [already] = await ctx.tx
      .select({ id: schema.expenseReimbursements.id })
      .from(schema.expenseReimbursements)
      .where(
        and(
          eq(schema.expenseReimbursements.entityId, input.entityId),
          eq(schema.expenseReimbursements.monthEnd, monthEnd),
        ),
      )
      .limit(1);
    if (already !== undefined) throw await paidAlready();
    // The definer takes the month's claims under their locks, in the order of their ids, and pays
    // them. What it paid is compared with what the person was shown while it can still be taken
    // back: a claim a colleague's payment took meanwhile is not among them, and nothing stays paid.
    const paid = await raced(
      ctx,
      RUN_UNIQUE,
      async () =>
        (await ctx.tx.execute(sql`
          select reimbursement_id::text as reimbursement_id, claim_id::text as claim_id
            from app.expense_reimburse_month(${input.entityId}::smallint, ${monthEnd}::date)
        `)) as unknown as { reimbursement_id: string; claim_id: string }[],
      paidAlready,
    );
    const runId = paid[0]?.reimbursement_id;
    if (runId === undefined) {
      if (input.shown.claimCount > 0) throw await monthChanged(ctx, month, input.shown, []);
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
    const taken = countedClaims(claims);
    if (!sameClaims(input.shown, taken)) {
      throw await monthChanged(ctx, month, input.shown, claims, run.id);
    }
    for (const claim of claims) {
      // Each claim moves from approved through the machine; the definer wrote the move.
      transition(
        expenseClaimMachine,
        {
          state: 'approved',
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
      after: {
        monthEnd: run.monthEnd,
        claimCount: run.claimCount,
        reimbursementTotal: run.total,
        claimsFingerprint: taken.fingerprint,
      },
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

/**
 * `finance.expense.to_pay.export`: the list a month is paid from, before it is paid, as the file of
 * a paid month has it. It holds the claims the person was shown or none, and its fingerprint is the
 * one the month's own file has once those claims are paid. Audited as the other file is.
 */
export const exportExpensesToPay = defineCommand({
  name: 'finance.expense.to_pay.export',
  permission: 'reports.export',
  minScope: 'team',
  alsoRequires: [{ permission: 'finance.payment.write', minScope: 'entity' }],
  peopleOnly: true,
  input: ExportExpensesToPayInput,
  output: ExpensesToPayExportDto,
  auditFields: ['monthEnd', 'rowCount', 'claimsFingerprint'],
  async handler(ctx, input) {
    const file = await readExpensesToPayExport(ctx, input, ctx.now);
    if (file.rows.length === 0) {
      throw new DomainError('conflict', `no approved claim waits for month ${input.month}`, {
        reason: 'expense_reimburse_none',
      });
    }
    ctx.audit({
      aggregateType: 'expense_reimbursement_export',
      aggregateId: newId(),
      entityId: input.entityId,
      after: {
        monthEnd: file.monthEnd,
        rowCount: file.rows.length,
        claimsFingerprint: file.fingerprint,
      },
    });
    return file;
  },
});
