import {
  CountExpenseClaimsInput,
  DomainError,
  EXPENSE_APPROVAL_PAGE_LIMIT,
  EXPENSE_REIMBURSEMENT_LIST_LIMIT,
  EXPENSE_REIMBURSEMENT_PREVIEW_LIMIT,
  ExpenseCategorySchema,
  ExpenseClaimCountsDto,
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
  type ExpenseReimbursementExportRow,
  type ExpenseReimbursementListDto,
  type ExpenseReimbursementPreviewDto,
  type ExpensesToPayExportDto,
  type ExportExpensesToPayInput,
  type ListExpenseReimbursementsInput,
  type MoneyChangeDto,
  type PreviewExpenseReimbursementInput,
  type ShownClaims,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { whoDecides } from '../../hr/who-decides';
import { checkPermission } from '../../command/run-command';
import {
  claimsFingerprint,
  countedClaims,
  sameClaims,
  type CountedClaim,
} from '../../finance/claims-fingerprint';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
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
    .select(PAID_CLAIM)
    .from(c)
    .where(and(eq(c.reimbursementId, run.id), eq(c.entityId, run.entityId)))
    .orderBy(asc(c.id));
  return {
    reimbursement: toReimbursementDto(run),
    fingerprint: claimsFingerprint(claims),
    rows: await exportRows(ctx, run.entityId, claims),
  };
}

const PAID_CLAIM = {
  id: schema.expenseClaims.id,
  total: schema.expenseClaims.total,
  submittedAt: schema.expenseClaims.submittedAt,
  approvedAt: schema.expenseClaims.approvedAt,
};
type PaidClaim = Pick<
  typeof schema.expenseClaims.$inferSelect,
  'id' | 'total' | 'submittedAt' | 'approvedAt'
>;

/** The rows of a file of claims, in the order given: the paid month's, or the one to be paid. */
async function exportRows(
  ctx: QueryContext,
  entityId: number,
  claims: readonly PaidClaim[],
): Promise<ExpenseReimbursementExportRow[]> {
  const ids = claims.map((claim) => claim.id);
  const l = schema.expenseLines;
  const lines =
    ids.length === 0
      ? []
      : await ctx.tx
          .selectDistinct({ claimId: l.claimId, category: l.category })
          .from(l)
          .where(and(inArray(l.claimId, ids), eq(l.entityId, entityId)));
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
    .where(eq(e.id, entityId))
    .limit(1);
  return claims.map((claim) => {
    if (claim.submittedAt === null || claim.approvedAt === null) {
      throw new DomainError('internal', `claim ${claim.id} is to be paid without its approval`);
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
  });
}

/** When a company's month ends in India: a claim approved before it is the month's to pay. */
const monthsClaims = (monthEnd: string): SQL =>
  sql`${schema.expenseClaims.approvedAt} < ((${monthEnd}::date + 1)::timestamp at time zone 'Asia/Kolkata')`;

/**
 * The claims paying a company's month would take, as `app.expense_reimburse_month()` selects them:
 * approved before the next month began in India and not yet paid, the first approved first.
 */
export async function claimsToPay(
  ctx: QueryContext,
  entityId: number,
  monthEnd: string,
): Promise<PaidClaim[]> {
  const c = schema.expenseClaims;
  return ctx.tx
    .select(PAID_CLAIM)
    .from(c)
    .where(and(eq(c.entityId, entityId), eq(c.state, 'approved'), monthsClaims(monthEnd)))
    .orderBy(asc(c.approvedAt), asc(c.id));
}

/** The most payments looked back through for claims that left a list while it was open. */
const PAYMENTS_LOOKED_THROUGH = EXPENSE_REIMBURSEMENT_LIST_LIMIT;

/**
 * Why the claims to be paid are not those a person was shown: the claims the newest payments of the
 * company took, when those and what is left are exactly the ones shown (their fingerprint), with
 * their sum and who paid them. Undefined for any other change. `except` is a payment under way that
 * is about to be taken back.
 */
export async function claimsPaidMeanwhile(
  ctx: QueryContext,
  month: { entityId: number; monthEnd: string },
  shown: ShownClaims,
  left: readonly CountedClaim[],
  except?: string,
): Promise<Extract<MoneyChangeDto, { what: 'claims_paid' }> | undefined> {
  const r = schema.expenseReimbursements;
  const c = schema.expenseClaims;
  const runs = await ctx.tx
    .select({ id: r.id, by: r.createdBy })
    .from(r)
    .where(
      and(
        eq(r.entityId, month.entityId),
        except === undefined ? undefined : sql`${r.id} <> ${except}::uuid`,
      ),
    )
    .orderBy(desc(r.createdAt), desc(r.id))
    .limit(PAYMENTS_LOOKED_THROUGH);
  const paid: CountedClaim[] = [];
  const payers = new Set<string>();
  for (const run of runs) {
    const claims = await ctx.tx
      .select({ id: c.id, total: c.total })
      .from(c)
      .where(
        and(
          eq(c.reimbursementId, run.id),
          eq(c.entityId, month.entityId),
          monthsClaims(month.monthEnd),
        ),
      );
    if (claims.length > 0) payers.add(run.by);
    paid.push(...claims);
    if (left.length + paid.length > shown.claimCount) return undefined;
    if (claims.length === 0 || !sameClaims(shown, countedClaims([...left, ...paid]))) continue;
    const [payer] = payers;
    const by =
      payers.size === 1 && payer !== undefined
        ? (await principalNames(ctx, [payer])).get(payer)
        : undefined;
    return {
      what: 'claims_paid',
      claims: paid.length,
      total: countedClaims(paid).total,
      by: by ?? null,
    };
  }
  return undefined;
}

/** The refusal of a payment, or of its list, whose claims are not the ones the person was shown. */
export async function monthChanged(
  ctx: QueryContext,
  month: { entityId: number; monthEnd: string },
  shown: ShownClaims,
  left: readonly CountedClaim[],
  except?: string,
): Promise<DomainError> {
  const changed = await claimsPaidMeanwhile(ctx, month, shown, left, except);
  return new DomainError('conflict', `the claims of ${month.monthEnd} are not those shown`, {
    reason: 'expense_month_changed',
    ...(changed === undefined ? {} : { changed }),
  });
}

/**
 * A month's list before it is paid (`finance.expense.to_pay.export`): the claims the person was
 * shown, as the file of a paid month has them, with their fingerprint; refused when they are others.
 */
export async function readExpensesToPayExport(
  ctx: QueryContext,
  input: ExportExpensesToPayInput,
  now: Date,
): Promise<ExpensesToPayExportDto> {
  checkPermission(ctx.principal, 'finance.payment.write', 'entity');
  requireCompany(ctx, input.entityId);
  const monthEnd = monthEndOf(input.month);
  if (monthEnd >= istCalendarDate(now)) {
    throw new DomainError('validation_failed', `month ${input.month} is not over`, {
      reason: 'expense_month_open',
    });
  }
  const claims = await claimsToPay(ctx, input.entityId, monthEnd);
  const found = countedClaims(claims);
  if (!sameClaims(input.shown, found)) {
    throw await monthChanged(ctx, { entityId: input.entityId, monthEnd }, input.shown, claims);
  }
  return {
    entityId: input.entityId,
    month: input.month,
    monthEnd,
    ...found,
    rows: await exportRows(ctx, input.entityId, claims),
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

function encodeCursor(row: ClaimListRow): string {
  return `${row.submittedKey}|${row.id}`;
}

function decodeCursor(cursor: string | null): { at: string; id: string } | undefined {
  if (cursor === null) return undefined;
  const [rawAt, rawId] = cursor.split('|');
  const at = CursorTimeSchema.safeParse(rawAt);
  const id = IdSchema.safeParse(rawId);
  if (!at.success || !id.success) {
    throw new DomainError('validation_failed', 'not a page of this list', {
      reason: 'list_cursor_invalid',
    });
  }
  return { at: at.data, id: id.data };
}

/** Fixed-width keys and lower-case uuids sort as their text does, as Postgres sorts them. */
const compareKeys = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The states a claim waits in, each decided by someone else: the manager, then Accounts. */
const OPEN_CLAIM_STATES = ['submitted', 'manager_approved'] as const;
type OpenClaimState = (typeof OPEN_CLAIM_STATES)[number];

/** Which claims of a company are the caller's to read and to decide, as conditions over a claim. */
interface ClaimScope {
  own: string[];
  /** The claims the caller reads; row security decides it, this only names a team's people. */
  readable: SQL;
  /** The claims of one state that wait for the caller, and those that wait for someone else. */
  waiting: Record<OpenClaimState, SQL>;
  others: Record<OpenClaimState, SQL>;
  /** The claims of the people searched for; every claim without a search. */
  named: SQL;
}

/**
 * The people whose name holds the text, among those with a claim the caller reads. The names come
 * from `app.expense_claimants()`, as a list's own do, so it is asked about one claim of each
 * person, chosen under the caller's row security.
 */
async function peopleNamed(ctx: QueryContext, entityId: number, readable: SQL, q: string) {
  const c = schema.expenseClaims;
  const rows = (await ctx.tx.execute(sql`
    select x.employee_id::text as id
      from app.expense_claimants(array(
             select distinct on (${c.employeeId}) ${c.id} from ${c}
              where ${c.entityId} = ${entityId} and ${c.state} <> 'draft' and ${readable}
              order by ${c.employeeId})) x
     where x.name ilike ${containsPattern(q)}`)) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

/**
 * What waits for the caller: the submitted claims when they decide the manager step, and the
 * manager-approved ones another person approved when they hold `finance.expense.verify`; never
 * their own. Everything else not yet decided that they read waits for someone else.
 */
async function claimScope(
  ctx: QueryContext,
  entityId: number,
  q: string | undefined,
): Promise<ClaimScope> {
  const c = schema.expenseClaims;
  const own = await ownEmployeeIds(ctx, entityId);
  const mine = own.length === 0 ? sql`false` : inArray(c.employeeId, own);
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
  const readable = teamOnly ? sql`(${managed} or ${mine})` : sql`true`;
  const can = deciderGrants(ctx);
  const decides = teamOnly ? sql`(${managed} and not ${mine})` : sql`not ${mine}`;
  const waiting = {
    submitted: can.manager ? decides : sql`false`,
    manager_approved: can.verify
      ? sql`(${decides} and ${c.managerApprovedBy} is distinct from ${ctx.principal.id}::uuid)`
      : sql`false`,
  };
  const people = q === undefined ? undefined : await peopleNamed(ctx, entityId, readable, q);
  return {
    own,
    named:
      people === undefined
        ? sql`true`
        : people.length === 0
          ? sql`false`
          : sql`${c.employeeId} = any (${`{${people.join(',')}}`}::uuid[])`,
    readable,
    waiting,
    others: {
      submitted: sql`(${readable} and not ${waiting.submitted})`,
      manager_approved: sql`(${readable} and not ${waiting.manager_approved})`,
    },
  };
}

/**
 * Finance › Expense claims (FN5): a company's claims past their draft, a page at a time, under the
 * caller's own row security. `waiting` holds the claims that wait for the caller and `others` those
 * that wait for someone else (`claimScope()`), oldest first; a state's view is newest first. The
 * index `(entity_id, state, submitted_at, id)` serves each state, and the two lists of claims not
 * yet decided read their two states apart and merge them. A search finds the claims of the people
 * whose name holds the text.
 */
export async function listExpenseClaims(
  ctx: QueryContext,
  rawInput: z.input<typeof ListExpenseClaimsInput>,
): Promise<ExpenseApprovalPageDto> {
  const input = ListExpenseClaimsInput.parse(rawInput);
  requireCompany(ctx, input.entityId);
  const after = decodeCursor(input.cursor);
  const limit = EXPENSE_APPROVAL_PAGE_LIMIT;
  const scope = await claimScope(ctx, input.entityId, input.q);
  const c = schema.expenseClaims;
  const columns = {
    id: c.id,
    entityId: c.entityId,
    employeeId: c.employeeId,
    state: c.state,
    submittedAt: c.submittedAt,
    submittedKey: microsecondText(c.submittedAt),
    total: c.total,
  };
  let rows: ClaimListRow[];
  if (input.view === 'waiting' || input.view === 'others') {
    const chosen = scope[input.view];
    const pages = await Promise.all(
      OPEN_CLAIM_STATES.map((state) =>
        ctx.tx
          .select(columns)
          .from(c)
          .where(
            and(
              eq(c.entityId, input.entityId),
              eq(c.state, state),
              chosen[state],
              scope.named,
              after === undefined
                ? undefined
                : sql`(${c.submittedAt}, ${c.id}) > (${cursorTime(after.at)}, ${after.id}::uuid)`,
            ),
          )
          .orderBy(asc(c.submittedAt), asc(c.id))
          .limit(limit + 1),
      ),
    );
    rows = pages
      .flat()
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
          scope.readable,
          scope.named,
          after === undefined
            ? undefined
            : sql`(${c.submittedAt}, ${c.id}) < (${cursorTime(after.at)}, ${after.id}::uuid)`,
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
  const spends =
    ids.length === 0
      ? []
      : await ctx.tx
          .select({
            claimId: l.claimId,
            categories: sql<string[]>`array_agg(distinct ${l.category})`,
            over: sql<number>`(count(*) filter (where ${l.overLimit}))::int`,
            within: sql<boolean>`bool_and(${l.policyLimit} is not null and not ${l.overLimit})`,
          })
          .from(l)
          .where(and(inArray(l.claimId, ids), eq(l.entityId, input.entityId)))
          .groupBy(l.claimId);
  const spendsOf = new Map(spends.map((s) => [s.claimId, s]));
  const last = shown[shown.length - 1];
  return {
    items: shown.map((row) => {
      const spent = spendsOf.get(row.id);
      return {
        id: row.id,
        entityId: row.entityId,
        person: names.get(row.id)?.name ?? '',
        state: row.state as ExpenseClaimState,
        submittedAt: (row.submittedAt ?? new Date(0)).toISOString(),
        total: row.total,
        categories: ExpenseCategorySchema.options.filter((k) => spent?.categories.includes(k)),
        overLimitLines: spent?.over ?? 0,
        withinLimits: spent?.within ?? false,
        mine: scope.own.includes(row.employeeId),
      };
    }),
    nextCursor: more && last !== undefined ? encodeCursor(last) : null,
  };
}

/**
 * The three tabs of Finance › Expense claims: how many claims `listExpenseClaims` lists in each for
 * the caller and what they come to, by the same conditions, in one statement.
 */
export async function countExpenseClaims(
  ctx: QueryContext,
  rawInput: z.input<typeof CountExpenseClaimsInput>,
): Promise<ExpenseClaimCountsDto> {
  const input = parseQueryInput(CountExpenseClaimsInput, rawInput, 'finance.expense.claims.count');
  requireCompany(ctx, input.entityId);
  const { readable, waiting, others, named } = await claimScope(ctx, input.entityId, input.q);
  const c = schema.expenseClaims;
  const open = (by: Record<OpenClaimState, SQL>) =>
    sql.join(
      OPEN_CLAIM_STATES.map((state) => sql`(${c.state} = ${state} and ${by[state]})`),
      sql` or `,
    );
  const sum = (where: SQL) => sql<{ claims: number; total: string }>`jsonb_build_object(
      'claims', count(*) filter (where ${where}),
      'total', coalesce(sum(${c.total}) filter (where ${where}), 0)::numeric(14, 2)::text)`;
  const [row] = await ctx.tx
    .select({
      waiting: sum(open(waiting)),
      others: sum(open(others)),
      toPay: sum(sql`${c.state} = 'approved'`),
    })
    .from(c)
    .where(
      and(
        eq(c.entityId, input.entityId),
        inArray(c.state, [...OPEN_CLAIM_STATES, 'approved']),
        readable,
        named,
      ),
    );
  return ExpenseClaimCountsDto.parse({ entityId: input.entityId, ...row });
}

/** The names of the people who took a step, as the caller reads people. */
export async function principalNames(ctx: QueryContext, ids: readonly (string | null)[]) {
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
  const deciders =
    claim.state === 'submitted'
      ? await whoDecides(ctx.tx, 'finance.expense.approve', [claim.employeeId])
      : undefined;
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
    goesTo: (deciders?.get(claim.employeeId) ?? []).map((d) => d.name),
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
  const due = await claimsToPay(ctx, input.entityId, monthEnd);
  const claims = due.slice(0, EXPENSE_REIMBURSEMENT_PREVIEW_LIMIT);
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
    ...countedClaims(due),
    claims: claims.map((claim) => ({
      id: claim.id,
      person: people.get(claim.id)?.name ?? '',
      approvedAt: (claim.approvedAt ?? new Date(0)).toISOString(),
      total: claim.total,
    })),
  };
}
