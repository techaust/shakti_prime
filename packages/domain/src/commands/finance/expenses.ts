import {
  AsReadChange,
  CreateExpenseClaimInput,
  DomainError,
  ExpenseClaimDto,
  ExpenseClaimFacts,
  SubmitExpenseClaimInput,
  UpdateExpenseClaimInput,
  type ExpenseCategory,
  type ExpenseClaimLineInput,
  type ExpenseClaimState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, inArray, ne, notInArray } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertOwnUpload } from '../../files/own-upload';
import { canonicalJson } from '../../idempotency/hash';
import { ownEmployee } from '../../hr/own-employee';
import { istDay } from '../../projects/schedule';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { transition } from '../../state-machines/define-machine';
import { expenseClaimMachine } from '../../state-machines/machines/expense-claim';
import { applyPolicyLimits } from './expense-approval-limits';
import { lineOverLimit, linePolicyLimit } from './expense-limits';

/**
 * Expense claims (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07): a person's own claim,
 * made a draft (`create`), its lines changed while it is one (`finance.expense.claim.update`, the
 * whole list of lines each time, so a phone's last edit is the draft, unless the claim is no longer
 * the one the edit began from), then submitted once with a receipt on every line (`submit`). Each is
 * once by the client's ids: the claim's and each line's. The audit trail records the claim's state, total and number of lines, never a line's
 * amount. Approval and reimbursement are FN5's. People only.
 */

type ClaimRow = typeof schema.expenseClaims.$inferSelect;
type LineRow = typeof schema.expenseLines.$inferSelect;

const CLAIM_AUDIT_FIELDS = ['state', 'claimTotal', 'lineCount'] as const;

function auditedClaim(claim: ClaimRow, lineCount: number) {
  return { state: claim.state, claimTotal: claim.total, lineCount };
}

/** What the audit row records of a claim's input: its ids and how many lines, no amount. */
function auditedClaimInput(input: { id: string; entityId: number; lines?: readonly unknown[] }) {
  return {
    id: input.id,
    entityId: input.entityId,
    ...(input.lines === undefined ? {} : { lineCount: input.lines.length }),
  };
}

function toClaimDto(claim: ClaimRow, lines: readonly LineRow[]): ExpenseClaimDto {
  return {
    id: claim.id,
    entityId: claim.entityId,
    employeeId: claim.employeeId,
    state: claim.state as ExpenseClaimState,
    total: claim.total,
    submittedAt: claim.submittedAt?.toISOString() ?? null,
    createdAt: claim.createdAt.toISOString(),
    updatedAt: claim.updatedAt.toISOString(),
    lines: lines.map((l) => ({
      id: l.id,
      category: l.category as ExpenseCategory,
      spentOn: l.spentOn,
      amount: l.amount,
      description: l.description,
      receiptFileId: l.receiptFileId,
      projectId: l.projectId,
      overLimit: l.overLimit,
    })),
  };
}

async function claimLines(ctx: CommandContext, claim: ClaimRow): Promise<LineRow[]> {
  const l = schema.expenseLines;
  return ctx.tx
    .select()
    .from(l)
    .where(and(eq(l.claimId, claim.id), eq(l.entityId, claim.entityId)))
    .orderBy(asc(l.spentOn), asc(l.id));
}

/**
 * The claim by its id when it is the caller's own; refused otherwise. With `lock`, a draft is
 * locked for the change (a claim past its draft is not the caller's to lock: the update policy
 * shows only drafts, so it is answered as it stands and the change refused by its state).
 */
async function ownClaim(
  ctx: CommandContext,
  id: string,
  entityId: number,
  lock: boolean,
): Promise<{ claim: ClaimRow | undefined; employeeId: string; claimantId: string }> {
  const employee = await ownEmployee(ctx, entityId);
  const c = schema.expenseClaims;
  let [claim] = await ctx.tx.select().from(c).where(eq(c.id, id)).limit(1);
  if (claim && (claim.entityId !== entityId || claim.employeeId !== employee.id)) {
    throw new DomainError('conflict', `claim ${id} is someone else's`, {
      reason: 'record_id_taken',
    });
  }
  if (lock && claim?.state === 'draft') {
    [claim] = await ctx.tx.select().from(c).where(eq(c.id, id)).limit(1).for('update');
    if (claim?.state !== 'draft') {
      throw new DomainError('conflict', `claim ${id} changed while it was read`, {
        reason: 'concurrent_change',
      });
    }
  }
  // The claim is the caller's own staff record's, so its person is that record's user.
  return { claim, employeeId: employee.id, claimantId: employee.userId };
}

/**
 * The receipts of `lines` that a claim other than `claimId` holds (one turned down holds none), as
 * the caller reads the claims. Two claims made at once are left to `expense_lines_receipt_unique`.
 */
async function receiptsHeldElsewhere(
  ctx: CommandContext,
  claimId: string,
  lines: readonly ExpenseClaimLineInput[],
): Promise<Set<string>> {
  const receipts = lines.flatMap((l) => (l.receiptFileId === null ? [] : [l.receiptFileId]));
  if (receipts.length === 0) return new Set();
  const l = schema.expenseLines;
  const held = await ctx.tx
    .select({ receipt: l.receiptFileId })
    .from(l)
    .where(
      and(inArray(l.receiptFileId, receipts), eq(l.receiptReleased, false), ne(l.claimId, claimId)),
    );
  return new Set(held.flatMap((h) => (h.receipt === null ? [] : [h.receipt])));
}

/**
 * Every day one that has come, every receipt one the caller uploaded for a claim and on no other
 * spend, and every project one they read. A refusal names the first line it is about by its place in the input
 * (`lines.2.receiptFileId`), so the form can say which spend; never the file's or the project's id,
 * nor the claim that holds the receipt. Whose the file is comes first, so a receipt on a stranger's
 * claim is refused as any file of theirs.
 */
async function checkLineRefs(
  ctx: CommandContext,
  claim: { id: string; entityId: number },
  lines: readonly ExpenseClaimLineInput[],
): Promise<void> {
  const { entityId } = claim;
  const used = await receiptsHeldElsewhere(ctx, claim.id, lines);
  const today = istDay(ctx.now);
  for (const [position, line] of lines.entries()) {
    // A day still to come is a slip, in the year or the month: nobody has paid it yet.
    if (line.spentOn > today) {
      throw new DomainError('validation_failed', `a spend of ${line.spentOn} is still to come`, {
        reason: 'expense_day_to_come',
        field: `lines.${String(position)}.spentOn`,
      });
    }
    if (line.receiptFileId === null) continue;
    const field = `lines.${String(position)}.receiptFileId`;
    await assertOwnUpload(
      ctx,
      line.receiptFileId,
      entityId,
      'expense_receipt',
      'expense_receipt_missing',
      field,
    );
    if (used.has(line.receiptFileId)) {
      throw new DomainError('conflict', 'a receipt is already on another spend', {
        reason: 'expense_receipt_used',
        field,
      });
    }
    // The same receipt on a later line of this claim is on another spend too.
    used.add(line.receiptFileId);
  }
  const projectIds = [
    ...new Set(lines.flatMap((l) => (l.projectId === null ? [] : [l.projectId]))),
  ];
  if (projectIds.length === 0) return;
  const p = schema.projects;
  const found = await ctx.tx
    .select({ id: p.id })
    .from(p)
    .where(and(inArray(p.id, projectIds), eq(p.entityId, entityId)));
  const read = new Set(found.map((project) => project.id));
  const position = lines.findIndex((l) => l.projectId !== null && !read.has(l.projectId));
  if (position !== -1) {
    throw new DomainError('not_found', 'a line names a project the caller does not read', {
      reason: 'expense_project_missing',
      field: `lines.${String(position)}.projectId`,
    });
  }
}

interface Spends {
  lines: readonly ExpenseClaimLineInput[];
}

/**
 * Whether two claims have the same spends, whatever their order or how an amount is written. What
 * was bought is compared as it is written: "100.50" is not "100.5".
 */
const sameSpends = (a: Spends, b: Spends): boolean =>
  canonicalJson(ExpenseClaimFacts.parse(a)) === canonicalJson(ExpenseClaimFacts.parse(b));

/**
 * Holds a press to the spends its person saw (`assertAsRead()`), which reads a description of
 * digits as a number, so one worded anew is refused here, told in the same way.
 */
async function assertSpendsAsSeen(
  ctx: CommandContext,
  claim: ClaimRow,
  lines: readonly LineRow[],
  seen: Spends,
): Promise<void> {
  const now = { lines: toClaimDto(claim, lines).lines };
  const by = lastChangeOf([claim, ...lines]);
  await assertAsRead(ctx, {
    seen: { lines: [...seen.lines] },
    now,
    dto: ExpenseClaimFacts,
    by,
  });
  if (sameSpends(now, seen)) return;
  throw new DomainError('conflict', `claim ${claim.id} is worded otherwise since`, {
    reason: 'changed_since_read',
    // A draft is changed by its own person alone.
    asRead: AsReadChange.parse({
      changed: ['lines'],
      by: by.id === ctx.principal.id ? { kind: 'self' } : null,
      at: new Date(by.at ?? claim.updatedAt).toISOString(),
      now: ExpenseClaimFacts.parse(now),
    }),
  });
}

function lineValues(line: ExpenseClaimLineInput) {
  // FN5: a draft's line carries its category's limit for anyone; `submit` sets the person's own.
  const policyLimit = linePolicyLimit(line.category, []);
  return {
    category: line.category,
    spentOn: line.spentOn,
    amount: line.amount,
    description: line.description,
    receiptFileId: line.receiptFileId,
    projectId: line.projectId,
    policyLimit,
    overLimit: lineOverLimit(line.amount, policyLimit),
  };
}

function totalOf(lines: readonly { amount: string }[]): string {
  return moneyFromPaise(lines.reduce((sum, l) => sum + toPaise(l.amount), 0n));
}

/**
 * The machine's record of a claim with its lines as they now stand. `claimantId` is the claim's
 * person (its `employees.user_id`), never simply the one acting: an approver (FN5) is not the
 * claimant, and the machine's `notOwnClaim` reads it.
 */
function machineRecord(claim: ClaimRow | null, claimantId: string, lines: readonly LineRow[]) {
  return {
    state: (claim?.state ?? null) as ExpenseClaimState | null,
    claimantId,
    managerApproverId: claim?.managerApprovedBy ?? null,
    lineCount: lines.length,
    receiptsComplete: lines.every((l) => l.receiptFileId !== null),
  };
}

const CONSTRAINT_REASONS = {
  expense_lines_receipt_unique: 'expense_receipt_used',
  expense_lines_pkey: 'record_id_taken',
  // A claim id already used by a claim the caller cannot read (someone else's).
  expense_claims_pkey: 'record_id_taken',
};

/** `finance.expense.claim.create` (machine `create`): a draft claim with its lines so far. */
export const createExpenseClaim = defineCommand({
  name: 'finance.expense.claim.create',
  permission: 'finance.expense.submit',
  minScope: 'own',
  peopleOnly: true,
  input: CreateExpenseClaimInput,
  output: ExpenseClaimDto,
  auditFields: CLAIM_AUDIT_FIELDS,
  auditInput: auditedClaimInput,
  constraintReasons: CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const {
      claim: already,
      employeeId,
      claimantId,
    } = await ownClaim(ctx, input.id, input.entityId, false);
    if (already) {
      // The same claim sent again: the one already recorded, as it now stands. With other spends it
      // is another claim, never answered as if they were kept.
      const kept = toClaimDto(already, await claimLines(ctx, already));
      if (sameSpends(kept, input)) return kept;
      throw new DomainError('conflict', `claim ${already.id} is stored with other lines`, {
        reason: 'expense_claim_lines_differ',
      });
    }
    const actor = { kind: 'principal' as const, principal: ctx.principal };
    transition(expenseClaimMachine, machineRecord(null, claimantId, []), 'create', {
      actor,
      now: ctx.now,
      params: {},
    });
    await checkLineRefs(ctx, input, input.lines);
    const [claim] = await ctx.tx
      .insert(schema.expenseClaims)
      .values({
        id: input.id,
        entityId: input.entityId,
        employeeId,
        state: 'draft',
        total: totalOf(input.lines),
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!claim) throw new DomainError('internal', 'claim insert returned no row');
    if (input.lines.length > 0) {
      await ctx.tx.insert(schema.expenseLines).values(
        input.lines.map((line) => ({
          id: line.id,
          entityId: input.entityId,
          claimId: claim.id,
          ...lineValues(line),
          createdBy: ctx.principal.id,
        })),
      );
    }
    ctx.audit({
      aggregateType: 'expense_claim',
      aggregateId: claim.id,
      entityId: claim.entityId,
      before: null,
      after: auditedClaim(claim, input.lines.length),
    });
    return toClaimDto(claim, await claimLines(ctx, claim));
  },
});

/**
 * `finance.expense.claim.update`: the draft's lines as the person now has them; a line left out is
 * removed, a new one added, the rest changed. A claim no longer a draft answers
 * `expense_claim_not_draft`; one with other spends than the change began from (`seen`), changed on
 * the website or another phone since, `changed_since_read` with the claim as it stands.
 */
export const updateExpenseClaim = defineCommand({
  name: 'finance.expense.claim.update',
  permission: 'finance.expense.submit',
  minScope: 'own',
  peopleOnly: true,
  input: UpdateExpenseClaimInput,
  output: ExpenseClaimDto,
  auditFields: CLAIM_AUDIT_FIELDS,
  auditInput: auditedClaimInput,
  constraintReasons: CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const { claim } = await ownClaim(ctx, input.id, input.entityId, true);
    if (!claim) {
      throw new DomainError('not_found', `claim ${input.id} is not readable`, {
        reason: 'expense_claim_missing',
      });
    }
    if (claim.state !== 'draft') {
      throw new DomainError('conflict', `claim ${claim.id} is ${claim.state}`, {
        reason: 'expense_claim_not_draft',
        state: claim.state,
      });
    }
    const before = await claimLines(ctx, claim);
    if (input.seen !== undefined) {
      // The same change again, its first answer lost, finds the claim as it wants it: held to.
      if (sameSpends(toClaimDto(claim, before), input)) ctx.heldToPage?.();
      else await assertSpendsAsSeen(ctx, claim, before, input.seen);
    }
    await checkLineRefs(ctx, claim, input.lines);
    const l = schema.expenseLines;
    const keep = input.lines.map((line) => line.id);
    await ctx.tx
      .delete(l)
      .where(
        and(
          eq(l.claimId, claim.id),
          eq(l.entityId, claim.entityId),
          ...(keep.length > 0 ? [notInArray(l.id, keep)] : []),
        ),
      );
    const existing = new Set(before.map((line) => line.id));
    for (const line of input.lines) {
      if (existing.has(line.id)) {
        await ctx.tx
          .update(l)
          .set({ ...lineValues(line), updatedBy: ctx.principal.id })
          .where(and(eq(l.id, line.id), eq(l.claimId, claim.id)));
      } else {
        await ctx.tx.insert(l).values({
          id: line.id,
          entityId: claim.entityId,
          claimId: claim.id,
          ...lineValues(line),
          createdBy: ctx.principal.id,
        });
      }
    }
    const c = schema.expenseClaims;
    const [after] = await ctx.tx
      .update(c)
      .set({ total: totalOf(input.lines), updatedBy: ctx.principal.id })
      .where(eq(c.id, claim.id))
      .returning();
    if (!after) throw new DomainError('internal', 'claim update returned no row');
    ctx.audit({
      aggregateType: 'expense_claim',
      aggregateId: claim.id,
      entityId: claim.entityId,
      before: auditedClaim(claim, before.length),
      after: auditedClaim(after, input.lines.length),
    });
    return toClaimDto(after, await claimLines(ctx, after));
  },
});

/**
 * `finance.expense.claim.submit` (machine `submit`): the draft goes for approval, refused with
 * `expense_receipts_missing` unless it has at least one line and a receipt on every line, and with
 * `changed_since_read` when its spends are not the ones the person saw as they sent it (`seen`): a
 * claim sent for approval cannot be changed any more.
 */
export const submitExpenseClaim = defineCommand({
  name: 'finance.expense.claim.submit',
  permission: 'finance.expense.submit',
  minScope: 'own',
  peopleOnly: true,
  input: SubmitExpenseClaimInput,
  output: ExpenseClaimDto,
  auditFields: CLAIM_AUDIT_FIELDS,
  auditInput: auditedClaimInput,
  async handler(ctx, input) {
    const { claim, claimantId } = await ownClaim(ctx, input.id, input.entityId, true);
    if (!claim) {
      throw new DomainError('not_found', `claim ${input.id} is not readable`, {
        reason: 'expense_claim_missing',
      });
    }
    const drafted = await claimLines(ctx, claim);
    if (input.seen !== undefined && claim.state === 'draft') {
      await assertSpendsAsSeen(ctx, claim, drafted, input.seen);
    }
    transition(expenseClaimMachine, machineRecord(claim, claimantId, drafted), 'submit', {
      actor: { kind: 'principal', principal: ctx.principal },
      now: ctx.now,
      params: {},
    });
    // FN5 (docs/03-roadmap-appendix/phase5.md §8.1): each line's policy limit from the person's
    // roles in the claim's company now, kept on the line with its flag.
    const lines = await applyPolicyLimits(ctx, claim.entityId, drafted);
    const c = schema.expenseClaims;
    const [after] = await ctx.tx
      .update(c)
      .set({
        state: 'submitted',
        submittedAt: ctx.now,
        total: totalOf(lines),
        updatedBy: ctx.principal.id,
      })
      .where(eq(c.id, claim.id))
      .returning();
    if (!after) throw new DomainError('internal', 'claim submit returned no row');
    ctx.audit({
      aggregateType: 'expense_claim',
      aggregateId: claim.id,
      entityId: claim.entityId,
      before: auditedClaim(claim, lines.length),
      after: auditedClaim(after, lines.length),
    });
    return toClaimDto(after, lines);
  },
});
