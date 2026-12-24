import {
  DecideExpenseClaimInput,
  DomainError,
  ExpenseClaimDecisionDto,
  RejectExpenseClaimInput,
  type ExpenseClaimState,
  type ExpenseClaimStep,
  type MoneyChangeDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, count, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertManagesEmployee } from '../../hr/approver-scope';
import {
  principalNames,
  readClaimants,
  type Claimant,
} from '../../queries/finance/expense-approval';
import { transition } from '../../state-machines/define-machine';
import {
  expenseClaimMachine,
  type ExpenseClaimEvent,
} from '../../state-machines/machines/expense-claim';

/**
 * FN5 expense approval (docs/03-roadmap-appendix/phase5.md §8.1, PRD FIN-07): a submitted claim's
 * manager step (`finance.expense.approve`: the people the caller manages at team scope, anyone in
 * the company at entity scope), then Accounts' step (`finance.expense.verify`) by someone other
 * than the manager approver, which writes the claim's project lines as job cost entries; or its
 * rejection with a reason at either step. Nobody decides their own claim: the machine's claimant
 * is the claim's person (their `employees.user_id`), read here, never the one acting. The whole
 * claim is decided, never one line, and at the step the person was shown it at: one that has moved
 * on is refused with where it stands (`expense_claim_moved`), not decided as something else. The
 * database holds the same rules for any write (`app.expense_claims_guard()`). Audited with the
 * claim's state, total and the reason, never a line's amount or a cost. People only; no event.
 */

type ClaimRow = typeof schema.expenseClaims.$inferSelect;

const DECISION_AUDIT_FIELDS = ['state', 'claimTotal', 'rejectionReason'] as const;

function auditedDecision(claim: ClaimRow) {
  return {
    state: claim.state,
    claimTotal: claim.total,
    rejectionReason: claim.rejectionReason,
  };
}

export function toDecisionDto(claim: ClaimRow): ExpenseClaimDecisionDto {
  return {
    id: claim.id,
    entityId: claim.entityId,
    employeeId: claim.employeeId,
    state: claim.state as ExpenseClaimState,
    total: claim.total,
    submittedAt: claim.submittedAt?.toISOString() ?? null,
    managerApprovedAt: claim.managerApprovedAt?.toISOString() ?? null,
    approvedAt: claim.approvedAt?.toISOString() ?? null,
    rejectedAt: claim.rejectedAt?.toISOString() ?? null,
    rejectionReason: claim.rejectionReason,
    reimbursedAt: claim.reimbursedAt?.toISOString() ?? null,
  };
}

interface ClaimForDecision {
  claim: ClaimRow;
  claimant: Claimant;
  lineCount: number;
  receiptsComplete: boolean;
}

/**
 * The claim by its id in the input's company, as the caller reads it, locked when the caller may
 * change it; with its person and its lines' count. A claim the caller does not read is not found.
 * The lock finds nothing when the caller may not change the claim, and also when a colleague decided
 * it while the lock was waited for: it is then read again, so the answer goes by what it is now, and
 * only one who may not decide it is told so.
 */
async function claimForDecision(
  ctx: CommandContext,
  input: { id: string; entityId: number },
): Promise<ClaimForDecision> {
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  const c = schema.expenseClaims;
  const where = and(eq(c.id, input.id), eq(c.entityId, input.entityId));
  const [seen] = await ctx.tx.select().from(c).where(where).limit(1);
  if (!seen) {
    throw new DomainError('not_found', `claim ${input.id} is not readable`, {
      reason: 'expense_claim_missing',
    });
  }
  const [locked] = await ctx.tx.select().from(c).where(where).limit(1).for('update');
  const claim = locked ?? (await ctx.tx.select().from(c).where(where).limit(1))[0] ?? seen;
  const claimant = (await readClaimants(ctx.tx, [claim.id])).get(claim.id);
  if (!claimant) {
    throw new DomainError('not_found', `claim ${input.id} is not readable`, {
      reason: 'expense_claim_missing',
    });
  }
  const l = schema.expenseLines;
  const [lines] = await ctx.tx
    .select({
      lineCount: count(),
      missing: sql<number>`count(*) filter (where ${l.receiptFileId} is null)`.mapWith(Number),
    })
    .from(l)
    .where(and(eq(l.claimId, claim.id), eq(l.entityId, claim.entityId)));
  return {
    claim,
    claimant,
    lineCount: lines?.lineCount ?? 0,
    receiptsComplete: (lines?.missing ?? 0) === 0,
  };
}

/** Who took the claim's last step, by its state; a submitted claim has had none. */
function lastDecidedBy(claim: ClaimRow): string | null {
  switch (claim.state) {
    case 'manager_approved':
      return claim.managerApprovedBy;
    case 'approved':
      return claim.approvedBy;
    case 'rejected':
      return claim.rejectedBy;
    default:
      return null;
  }
}

/**
 * Refuses a decision on a claim that is not at the step the person was shown it at, saying
 * where it stands now and who took it there: they decided about something else. Nobody is refused
 * this way who might not have decided it at that step either (`mayDecide`, and never their own).
 */
async function assertStep(
  ctx: CommandContext,
  found: ClaimForDecision,
  step: ExpenseClaimStep,
  mayDecide: () => Promise<void> = () => Promise.resolve(),
): Promise<void> {
  const { claim, claimant } = found;
  if (claim.state === step) return;
  if ((claimant.userId ?? claim.createdBy) === ctx.principal.id) {
    throw new DomainError('forbidden', 'nobody decides their own claim', {
      reason: 'expense_self_approval',
    });
  }
  await mayDecide();
  const by = lastDecidedBy(claim);
  const name = by === null ? undefined : (await principalNames(ctx, [by])).get(by);
  const changed: MoneyChangeDto = {
    what: 'claim',
    state: claim.state as ExpenseClaimState,
    by: name ?? null,
  };
  throw new DomainError('conflict', `claim ${claim.id} is not at ${step}`, {
    reason: 'expense_claim_moved',
    changed,
  });
}

/** Fires `event` through the machine, with the claim's person as its claimant. */
function fire(
  ctx: CommandContext,
  found: ClaimForDecision,
  event: ExpenseClaimEvent,
  reason?: string,
) {
  return transition(
    expenseClaimMachine,
    {
      state: found.claim.state as ExpenseClaimState,
      // The claim's person; a claim is made by its person (F4's insert policy), so its maker
      // stands in should their sign-in have been taken off the staff record since.
      claimantId: found.claimant.userId ?? found.claim.createdBy,
      managerApproverId: found.claim.managerApprovedBy,
      lineCount: found.lineCount,
      receiptsComplete: found.receiptsComplete,
    },
    event,
    {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: reason === undefined ? {} : { reason },
    },
  );
}

/** The approver's scope over the claim's person (HR1's team rule, shared). */
function assertScope(ctx: CommandContext, found: ClaimForDecision): Promise<void> {
  return assertManagesEmployee(ctx, 'finance.expense.approve', found.claimant.managerId, {
    message: 'the claim is outside the approver scope',
    reason: 'expense_outside_scope',
  });
}

/** Writes a decision on a claim the caller may change; refused when the write reaches nothing. */
async function writeDecision(
  ctx: CommandContext,
  claim: ClaimRow,
  values: Partial<typeof schema.expenseClaims.$inferInsert>,
): Promise<ClaimRow> {
  const c = schema.expenseClaims;
  const [after] = await ctx.tx
    .update(c)
    .set({ ...values, updatedBy: ctx.principal.id })
    .where(and(eq(c.id, claim.id), eq(c.entityId, claim.entityId), eq(c.state, claim.state)))
    .returning();
  if (!after) {
    throw new DomainError('forbidden', `claim ${claim.id} is not the caller's to decide`, {
      reason: 'expense_outside_scope',
    });
  }
  ctx.audit({
    aggregateType: 'expense_claim',
    aggregateId: after.id,
    entityId: after.entityId,
    before: auditedDecision(claim),
    after: auditedDecision(after),
  });
  return after;
}

/** `finance.expense.claim.manager_approve` (machine `manager.approve`): the manager step. */
export const managerApproveExpenseClaim = defineCommand({
  name: 'finance.expense.claim.manager_approve',
  permission: 'finance.expense.approve',
  minScope: 'team',
  peopleOnly: true,
  input: DecideExpenseClaimInput,
  output: ExpenseClaimDecisionDto,
  auditFields: DECISION_AUDIT_FIELDS,
  async handler(ctx, input) {
    const found = await claimForDecision(ctx, input);
    await assertStep(ctx, found, 'submitted', () => assertScope(ctx, found));
    const { to } = fire(ctx, found, 'manager.approve');
    await assertScope(ctx, found);
    const after = await writeDecision(ctx, found.claim, {
      state: to,
      managerApprovedBy: ctx.principal.id,
      managerApprovedAt: ctx.now,
    });
    return toDecisionDto(after);
  },
});

/**
 * `finance.expense.claim.accounts_approve` (machine `accounts.approve`): Accounts' step, by
 * someone other than the manager approver. Its effect `cost_entry`: each line with a project
 * becomes one `expense` job cost entry (`app.expense_claim_cost_entries()`, once per line); a
 * line with none is overhead and is read from the approved lines themselves.
 */
export const accountsApproveExpenseClaim = defineCommand({
  name: 'finance.expense.claim.accounts_approve',
  permission: 'finance.expense.verify',
  minScope: 'entity',
  peopleOnly: true,
  input: DecideExpenseClaimInput,
  output: ExpenseClaimDecisionDto,
  auditFields: DECISION_AUDIT_FIELDS,
  async handler(ctx, input) {
    const found = await claimForDecision(ctx, input);
    // Before its manager's step the machine refuses it: it has gone past nothing.
    if (found.claim.state !== 'submitted') await assertStep(ctx, found, 'manager_approved');
    const { to } = fire(ctx, found, 'accounts.approve');
    const after = await writeDecision(ctx, found.claim, {
      state: to,
      approvedBy: ctx.principal.id,
      approvedAt: ctx.now,
    });
    await ctx.tx.execute(sql`select app.expense_claim_cost_entries(${after.id}::uuid)`);
    return toDecisionDto(after);
  },
});

/**
 * `finance.expense.claim.reject` (machine `reject`): the whole claim, at either step, with the
 * reason the person reads on My expenses. Final: the person makes a new claim, which may carry the
 * receipts this one lets go (`app.expense_receipts_release()`).
 */
export const rejectExpenseClaim = defineCommand({
  name: 'finance.expense.claim.reject',
  permission: 'finance.expense.approve',
  minScope: 'team',
  peopleOnly: true,
  input: RejectExpenseClaimInput,
  output: ExpenseClaimDecisionDto,
  auditFields: DECISION_AUDIT_FIELDS,
  async handler(ctx, input) {
    const found = await claimForDecision(ctx, input);
    await assertStep(ctx, found, input.step, () => assertScope(ctx, found));
    const { to } = fire(ctx, found, 'reject', input.reason);
    await assertScope(ctx, found);
    const after = await writeDecision(ctx, found.claim, {
      state: to,
      rejectedBy: ctx.principal.id,
      rejectedAt: ctx.now,
      rejectionReason: input.reason,
    });
    return toDecisionDto(after);
  },
});
