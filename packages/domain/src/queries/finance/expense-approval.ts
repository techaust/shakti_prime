import {
  DomainError,
  EXPENSE_APPROVAL_PAGE_LIMIT,
  EXPENSE_REIMBURSEMENT_LIST_LIMIT,
  EXPENSE_REIMBURSEMENT_PREVIEW_LIMIT,
  ExpenseCategorySchema,
  hasGrant,
  IdSchema,
  ListExpenseClaimsInput,
  ReadExpenseClaimInput,
  type ExpenseApprovalClaimDto,
  type ExpenseApprovalPageDto,
  type ExpenseCategory,
  type ExpenseClaimState,
  type ExpenseReimbursementDto,
  type ExpenseReimbursementExportDto,
  type ExpenseReimbursementListDto,
  type ExpenseReimbursementPreviewDto,
  type ListExpenseReimbursementsInput,
  type PreviewExpenseReimbursementInput,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  notInArray,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import type { z } from 'zod';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import { monthEndOf } from './stock-valuation';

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

function requireCompany(ctx: QueryContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
}

/** The caller's own employee records in a company: their own claims are never theirs to decide. */
async function ownEmployeeIds(ctx: QueryContext, entityId: number): Promise<string[]> {
  const e = schema.employees;
  const rows = await ctx.tx
    .select({ id: e.id })
    .from(e)
    .where(and(eq(e.userId, ctx.principal.id), eq(e.entityId, entityId)));
  return rows.map((r) => r.id);
}

/** What the caller may decide at all, by their grants (row security narrows a team approver). */
function deciderGrants(ctx: QueryContext) {
  return {
    manager: hasGrant(ctx.principal.permissions, 'finance.expense.approve', 'team'),
    verify: hasGrant(ctx.principal.permissions, 'finance.expense.verify', 'entity'),
  };
}

type ClaimListRow = Pick<
  typeof schema.expenseClaims.$inferSelect,
  'id' | 'entityId' | 'employeeId' | 'state' | 'submittedAt' | 'total'
> & {
  /** `submitted_at` in UTC to the microsecond, fixed width: the sort key and the cursor's. */
  submittedKey: string;
};

/**
 * The submitted time to the microsecond, as the list orders it: a `Date` holds milliseconds
 * only, so a cursor or merge built on one would put claims sent within one millisecond out of
 * the database's order, and repeat or skip them at a page boundary.
 */
const submittedKey = (column: SQLWrapper) =>
  sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const SUBMITTED_KEY_FORM = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;

function encodeCursor(row: ClaimListRow): string {
  return `${row.submittedKey}|${row.id}`;
}

function decodeCursor(cursor: string | null): { at: string; id: string } | undefined {
  if (cursor === null) return undefined;
  const [at, id] = cursor.split('|');
  if (
    id === undefined ||
    !IdSchema.safeParse(id).success ||
    at === undefined ||
    !SUBMITTED_KEY_FORM.test(at) ||
    Number.isNaN(new Date(at).getTime())
  ) {
    throw new DomainError('validation_failed', 'not a page of this list', {
      reason: 'list_cursor_invalid',
    });
  }
  return { at, id };
}

/** Fixed-width keys and lower-case uuids sort as their text does, as Postgres sorts them. */
const compareKeys = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Finance › Expense claims (FN5): a company's claims past their draft, a page at a time, under the
 * caller's own row security. `waiting` holds the submitted claims when the caller decides the
 * manager step and the manager-approved ones another person approved when they hold
 * `finance.expense.verify`, never their own, oldest first; a state's view is newest first. The
 * index `(entity_id, state, submitted_at, id)` serves each state, and the waiting list reads its
 * two states apart and merges them.
 */
export async function listExpenseClaims(
  ctx: QueryContext,
  rawInput: z.input<typeof ListExpenseClaimsInput>,
): Promise<ExpenseApprovalPageDto> {
  const input = ListExpenseClaimsInput.parse(rawInput);
  requireCompany(ctx, input.entityId);
  const after = decodeCursor(input.cursor);
  const limit = EXPENSE_APPROVAL_PAGE_LIMIT;
  const own = await ownEmployeeIds(ctx, input.entityId);
  const c = schema.expenseClaims;
  const columns = {
    id: c.id,
    entityId: c.entityId,
    employeeId: c.employeeId,
    state: c.state,
    submittedAt: c.submittedAt,
    submittedKey: submittedKey(c.submittedAt),
    total: c.total,
  };
  const notMine = own.length === 0 ? [] : [notInArray(c.employeeId, own)];
  // A team approver alone reads the people they manage (and their own claims): the list names
  // those people first, so the claims' employee index serves it rather than a check per claim.
  const teamOnly =
    !hasGrant(ctx.principal.permissions, 'finance.expense.approve', 'entity') &&
    !hasGrant(ctx.principal.permissions, 'finance.expense.verify', 'entity') &&
    !hasGrant(ctx.principal.permissions, 'finance.payment.write', 'entity');
  const managedIds = teamOnly
    ? (
        (await ctx.tx.execute(
          sql`select id::text as id from app.expense_managed_employees() as id`,
        )) as unknown as { id: string }[]
      ).map((r) => r.id)
    : [];
  // An empty list names nobody: `false`, so a team approver who manages no one sees only their own.
  const managed = managedIds.length === 0 ? sql`false` : inArray(c.employeeId, managedIds);
  const people = (withOwn: boolean): SQL[] =>
    !teamOnly
      ? []
      : withOwn && own.length > 0
        ? [sql`(${managed} or ${inArray(c.employeeId, own)})`]
        : [managed];
  let rows: ClaimListRow[];
  if (input.view === 'waiting') {
    const can = deciderGrants(ctx);
    const page = (state: string, extra: SQL[]) =>
      ctx.tx
        .select(columns)
        .from(c)
        .where(
          and(
            eq(c.entityId, input.entityId),
            eq(c.state, state),
            ...notMine,
            ...people(false),
            ...extra,
            ...(after === undefined
              ? []
              : [
                  sql`(${c.submittedAt}, ${c.id}) > (${after.at}::text::timestamptz, ${after.id}::uuid)`,
                ]),
          ),
        )
        .orderBy(asc(c.submittedAt), asc(c.id))
        .limit(limit + 1);
    const [submitted, managed] = await Promise.all([
      can.manager ? page('submitted', []) : Promise.resolve([]),
      can.verify
        ? page('manager_approved', [
            sql`${c.managerApprovedBy} is distinct from ${ctx.principal.id}::uuid`,
          ])
        : Promise.resolve([]),
    ]);
    rows = [...submitted, ...managed]
      .sort((a, b) => compareKeys(a.submittedKey, b.submittedKey) || compareKeys(a.id, b.id))
      .slice(0, limit + 1);
  } else {
    rows = await ctx.tx
      .select(columns)
      .from(c)
      .where(
        and(
          eq(c.entityId, input.entityId),
          eq(c.state, input.view),
          ...people(true),
          ...(after === undefined
            ? []
            : [
                sql`(${c.submittedAt}, ${c.id}) < (${after.at}::text::timestamptz, ${after.id}::uuid)`,
              ]),
        ),
      )
      .orderBy(desc(c.submittedAt), desc(c.id))
      .limit(limit + 1);
  }
  const more = rows.length > limit;
  const shown = rows.slice(0, limit);
  const ids = shown.map((r) => r.id);
  const names = await readClaimants(ctx.tx, ids);
  const l = schema.expenseLines;
  const over =
    ids.length === 0
      ? []
      : await ctx.tx
          .select({ claimId: l.claimId, n: count() })
          .from(l)
          .where(
            and(inArray(l.claimId, ids), eq(l.entityId, input.entityId), eq(l.overLimit, true)),
          )
          .groupBy(l.claimId);
  const overBy = new Map(over.map((o) => [o.claimId, o.n]));
  const last = shown[shown.length - 1];
  return {
    items: shown.map((row) => ({
      id: row.id,
      entityId: row.entityId,
      person: names.get(row.id)?.name ?? '',
      state: row.state as ExpenseClaimState,
      submittedAt: (row.submittedAt ?? new Date(0)).toISOString(),
      total: row.total,
      overLimitLines: overBy.get(row.id) ?? 0,
      mine: own.includes(row.employeeId),
    })),
    nextCursor: more && last !== undefined ? encodeCursor(last) : null,
  };
}

async function principalNames(ctx: QueryContext, ids: readonly (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map<string, string>();
  const p = schema.principals;
  const rows = await ctx.tx
    .select({ id: p.id, name: p.displayName })
    .from(p)
    .where(inArray(p.id, wanted));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/**
 * `/finance/expenses/[id]` (FN5): one claim past its draft as the caller reads it, with its lines
 * (each over-limit line with the limit it had and by how much it is over), who took each step and
 * when, and the steps the caller may take now: never on their own claim, the manager step and a
 * rejection in their scope, Accounts' step never by the manager approver.
 */
export async function readExpenseClaim(
  ctx: QueryContext,
  rawInput: ReadExpenseClaimInput,
): Promise<ExpenseApprovalClaimDto> {
  const input = ReadExpenseClaimInput.parse(rawInput);
  requireCompany(ctx, input.entityId);
  const c = schema.expenseClaims;
  const [claim] = await ctx.tx
    .select()
    .from(c)
    .where(and(eq(c.id, input.id), eq(c.entityId, input.entityId)))
    .limit(1);
  const claimant =
    claim === undefined ? undefined : (await readClaimants(ctx.tx, [claim.id])).get(claim.id);
  if (
    claim === undefined ||
    claim.state === 'draft' ||
    claimant === undefined ||
    claim.submittedAt === null
  ) {
    throw new DomainError('not_found', `claim ${input.id} is not readable`, {
      reason: 'expense_claim_missing',
    });
  }
  const l = schema.expenseLines;
  const lines = await ctx.tx
    .select()
    .from(l)
    .where(and(eq(l.claimId, claim.id), eq(l.entityId, claim.entityId)))
    .orderBy(asc(l.spentOn), asc(l.id));
  const projectIds = [
    ...new Set(lines.flatMap((line) => (line.projectId === null ? [] : [line.projectId]))),
  ];
  const p = schema.projects;
  const projects =
    projectIds.length === 0
      ? []
      : await ctx.tx
          .select({ id: p.id, projectNo: p.projectNo })
          .from(p)
          .where(and(inArray(p.id, projectIds), eq(p.entityId, claim.entityId)));
  const projectNo = new Map(projects.map((row) => [row.id, row.projectNo]));
  const names = await principalNames(ctx, [
    claim.managerApprovedBy,
    claim.approvedBy,
    claim.rejectedBy,
  ]);
  const own = await ownEmployeeIds(ctx, claim.entityId);
  const mine = own.includes(claim.employeeId);
  const grants = deciderGrants(ctx);
  const inScope =
    hasGrant(ctx.principal.permissions, 'finance.expense.approve', 'entity') ||
    (grants.manager && claimant.managerId !== null && own.includes(claimant.managerId));
  const step = (by: string | null, at: Date | null) =>
    by === null || at === null ? null : { by: names.get(by) ?? '', at: at.toISOString() };
  const rejection = step(claim.rejectedBy, claim.rejectedAt);
  return {
    id: claim.id,
    entityId: claim.entityId,
    person: claimant.name,
    state: claim.state as ExpenseClaimState,
    total: claim.total,
    submittedAt: claim.submittedAt.toISOString(),
    managerApproval: step(claim.managerApprovedBy, claim.managerApprovedAt),
    accountsApproval: step(claim.approvedBy, claim.approvedAt),
    rejection: rejection === null ? null : { ...rejection, reason: claim.rejectionReason ?? '' },
    reimbursedAt: claim.reimbursedAt?.toISOString() ?? null,
    mine,
    can: {
      managerApprove: !mine && claim.state === 'submitted' && grants.manager && inScope,
      accountsApprove:
        !mine &&
        claim.state === 'manager_approved' &&
        grants.verify &&
        claim.managerApprovedBy !== ctx.principal.id,
      reject:
        !mine &&
        (claim.state === 'submitted' || claim.state === 'manager_approved') &&
        grants.manager &&
        inScope,
    },
    lines: lines.map((line) => {
      const over =
        line.overLimit && line.policyLimit !== null
          ? moneyFromPaise(toPaise(line.amount) - toPaise(line.policyLimit))
          : null;
      return {
        id: line.id,
        category: ExpenseCategorySchema.parse(line.category),
        spentOn: line.spentOn,
        amount: line.amount,
        description: line.description,
        receiptFileId: line.receiptFileId,
        project:
          line.projectId === null
            ? null
            : { id: line.projectId, projectNo: projectNo.get(line.projectId) ?? null },
        overLimit: line.overLimit,
        policyLimit: line.policyLimit,
        overBy: over,
      };
    }),
  };
}

/** `/finance/expenses/reimbursements`: a company's runs, newest first. */
export async function listExpenseReimbursements(
  ctx: QueryContext,
  input: ListExpenseReimbursementsInput,
): Promise<ExpenseReimbursementListDto> {
  requireCompany(ctx, input.entityId);
  const r = schema.expenseReimbursements;
  const rows = await ctx.tx
    .select()
    .from(r)
    .where(eq(r.entityId, input.entityId))
    .orderBy(desc(r.monthEnd))
    .limit(EXPENSE_REIMBURSEMENT_LIST_LIMIT);
  return { runs: rows.map(toReimbursementDto) };
}

/**
 * What paying a company's month would take (FN5): the approved claims not yet paid that were
 * approved before the next month began in India, with their count and total, as
 * `app.expense_reimburse_month()` selects them; whether the month is still running or already
 * paid. Read under the caller's own row security (`finance.payment.write` for the company).
 */
export async function previewExpenseReimbursement(
  ctx: QueryContext,
  input: PreviewExpenseReimbursementInput,
  now: Date,
): Promise<ExpenseReimbursementPreviewDto> {
  requireCompany(ctx, input.entityId);
  const monthEnd = monthEndOf(input.month);
  const c = schema.expenseClaims;
  const until = sql`((${monthEnd}::date + 1)::timestamp at time zone 'Asia/Kolkata')`;
  const where = and(
    eq(c.entityId, input.entityId),
    eq(c.state, 'approved'),
    sql`${c.approvedAt} < ${until}`,
  );
  const [totals] = await ctx.tx
    .select({ n: count(), total: sql<string>`coalesce(sum(${c.total}), 0)::numeric(14, 2)::text` })
    .from(c)
    .where(where);
  const claims = await ctx.tx
    .select({ id: c.id, approvedAt: c.approvedAt, total: c.total })
    .from(c)
    .where(where)
    .orderBy(asc(c.approvedAt), asc(c.id))
    .limit(EXPENSE_REIMBURSEMENT_PREVIEW_LIMIT);
  const people = await readClaimants(
    ctx.tx,
    claims.map((claim) => claim.id),
  );
  const r = schema.expenseReimbursements;
  const [run] = await ctx.tx
    .select({ id: r.id })
    .from(r)
    .where(and(eq(r.entityId, input.entityId), eq(r.monthEnd, monthEnd)))
    .limit(1);
  return {
    entityId: input.entityId,
    month: input.month,
    monthEnd,
    open: monthEnd >= istCalendarDate(now),
    paid: run !== undefined,
    claimCount: totals?.n ?? 0,
    total: totals?.total ?? '0.00',
    claims: claims.map((claim) => ({
      id: claim.id,
      person: people.get(claim.id)?.name ?? '',
      approvedAt: (claim.approvedAt ?? new Date(0)).toISOString(),
      total: claim.total,
    })),
  };
}
