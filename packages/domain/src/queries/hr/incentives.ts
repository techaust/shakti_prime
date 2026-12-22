import {
  DomainError,
  hasGrant,
  IncentiveAccrualStateSchema,
  IncentiveMonthPageDto,
  IncentiveMonthsDto,
  IncentiveOutcomeSchema,
  IncentiveReleaseSchema,
  IncentiveRuleListDto,
  IncentiveStatementDto,
  ListIncentiveMonthInput,
  ListIncentiveMonthsInput,
  ListIncentiveRulesInput,
  ReadIncentiveStatementInput,
  TargetMetricSchema,
  type IncentivePayeeKind,
  type IncentiveRuleDto,
  type IncentiveTotals,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { fromPaise, toPaise } from '../../money/paise';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

/**
 * HR3's reads (docs/03-roadmap-appendix/phase5.md §8.3): the closed months, a month's payees and a
 * payee's statement, each under the viewer's own rights on either pool. Row security decides every
 * ledger row: a person reads their own, HR and the Executive the company's. Names, a partner's
 * phone, an accrual's rule release and order number come through `app.incentive_payees()` and
 * `app.incentive_accrual_details()`, which answer only what the reader may read. Amounts are the
 * accruals' as they stand: earned is every earned accrual not cancelled, released, waiting and
 * withdrawn by each one's state now. HR4's export and RP1b's statements read the same.
 */

type QueryContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireCompany(ctx: QueryContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** A reader of statements: their own (`hr.incentive.read`) or everyone's (`hr.incentive.manage`). */
function requireReader(principal: Principal): void {
  if (
    !hasGrant(principal.permissions, 'hr.incentive.read', 'own') &&
    !hasGrant(principal.permissions, 'hr.incentive.manage', 'all')
  ) {
    checkPermission(principal, 'hr.incentive.read', 'own');
  }
}

const monthStart = (month: string): string => `${month}-01`;
const monthOfDate = (day: string): string => day.slice(0, 7);
const uuidArray = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;

/** A company's closed months, newest first, with whether HR confirmed each. */
export async function listIncentiveMonths(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<IncentiveMonthsDto> {
  const input = parseQueryInput(ListIncentiveMonthsInput, rawInput, 'hr.incentives.months');
  requireCompany(ctx, input.entityId);
  requireReader(ctx.principal);
  const c = schema.incentiveCloses;
  const rows = await ctx.tx
    .select({ month: c.month, confirmedAt: c.confirmedAt })
    .from(c)
    .where(eq(c.entityId, input.entityId))
    .orderBy(desc(c.month))
    .limit(240);
  return IncentiveMonthsDto.parse({
    entityId: input.entityId,
    months: rows.map((r) => ({ month: monthOfDate(r.month), confirmed: r.confirmedAt !== null })),
  });
}

interface AccrualRow extends Record<string, unknown> {
  id: string;
  kind: IncentivePayeeKind;
  payee: string;
  amount: string;
  outcome: string;
  state: string;
}

/**
 * Each earned or nil accrual of a company's month the reader reads, with its state now (its newest
 * row, found on `incentive_accruals_movement_unique`). `payeeAfter` keeps to payees after it, and
 * `payee` to one. Exported so the plans can be read (`tests/spike/incentives-explain.ts`).
 */
export function monthAccrualsSql(
  entityId: number,
  month: string,
  filter: { payeeAfter?: string; payee?: { kind: IncentivePayeeKind; id: string } },
) {
  const payee = sql`coalesce(a.user_id, a.partner_id)`;
  const after = filter.payeeAfter === undefined ? sql`` : sql`and ${payee} > ${filter.payeeAfter}`;
  const one =
    filter.payee === undefined
      ? sql``
      : filter.payee.kind === 'person'
        ? sql`and a.user_id = ${filter.payee.id}`
        : sql`and a.partner_id = ${filter.payee.id}`;
  return sql`
    select a.id, case when a.user_id is null then 'partner' else 'person' end as kind,
           ${payee} as payee, a.amount::text as amount, a.outcome,
           coalesce((select x.state from incentive_accruals x
                      where x.accrual_id = a.id order by x.seq desc limit 1), a.state) as state
      from incentive_accruals a
     where a.entity_id = ${entityId} and a.month = ${monthStart(month)}::date
       and a.kind = 'accrue' ${after} ${one}`;
}

/** What a payee's accruals come to: earned (not cancelled), released, waiting, withdrawn. */
function totalsOf(
  rows: readonly { amount: string; outcome: string; state: string }[],
): IncentiveTotals {
  const sum = { earned: 0n, released: 0n, waiting: 0n, withdrawn: 0n };
  for (const r of rows) {
    if (r.outcome !== 'earned' || r.state === 'cancelled') continue;
    const paise = toPaise(r.amount);
    sum.earned += paise;
    if (r.state === 'released') sum.released += paise;
    else if (r.state === 'withdrawn') sum.withdrawn += paise;
    else sum.waiting += paise;
  }
  return {
    earned: fromPaise(sum.earned),
    released: fromPaise(sum.released),
    waiting: fromPaise(sum.waiting),
    withdrawn: fromPaise(sum.withdrawn),
  };
}

interface PayeeRow extends Record<string, unknown> {
  kind: IncentivePayeeKind;
  id: string;
  name: string | null;
  left_on: string | null;
  /** The whole number, only to a reader of the partner's customer record. */
  phone: string | null;
  phone_last4: string | null;
}

/**
 * The names the reader may see of these payees (`app.incentive_payees()`), each only if it is a
 * payee of the company: a partner's phone already as the statement shows it.
 */
async function payeesOf(
  ctx: QueryContext,
  entityId: number,
  people: readonly string[],
  partners: readonly string[],
): Promise<Map<string, PayeeRow>> {
  if (people.length === 0 && partners.length === 0) return new Map();
  const rows = (await ctx.tx.execute(sql`
    select kind, id, name, left_on::text as left_on, phone, phone_last4
      from app.incentive_payees(${entityId}::smallint, ${uuidArray(people)},
                                ${uuidArray(partners)})`)) as unknown as PayeeRow[];
  return new Map(rows.map((r) => [`${r.kind}:${r.id}`, r]));
}

const MonthCursor = z.object({ payee: z.uuid() }).strict();

/**
 * A company's payees of a closed month the reader reads, with what each one's accruals come to; a
 * page at a time in payee order (`incentive_accruals_month_idx`). A person reads only themselves.
 */
export async function listIncentiveMonth(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<IncentiveMonthPageDto> {
  const input = parseQueryInput(ListIncentiveMonthInput, rawInput, 'hr.incentives.month');
  requireCompany(ctx, input.entityId);
  requireReader(ctx.principal);
  const after =
    input.cursor === undefined ? undefined : decodeCursor(MonthCursor, input.cursor).payee;
  // The payees of the page first, then all their accruals.
  const payees = (await ctx.tx.execute(sql`
    select m.kind, m.payee from (${monthAccrualsSql(input.entityId, input.month, after === undefined ? {} : { payeeAfter: after })}) m
     group by m.kind, m.payee order by m.payee limit ${input.limit + 1}`)) as unknown as {
    kind: IncentivePayeeKind;
    payee: string;
  }[];
  const page = payees.slice(0, input.limit);
  const ids = page.map((p) => p.payee);
  const accruals =
    ids.length === 0
      ? []
      : ((await ctx.tx.execute(sql`
          select m.* from (${monthAccrualsSql(input.entityId, input.month, {})}) m
           where m.payee = any (${uuidArray(ids)})`)) as unknown as AccrualRow[]);
  const names = await payeesOf(
    ctx,
    input.entityId,
    page.filter((p) => p.kind === 'person').map((p) => p.payee),
    page.filter((p) => p.kind === 'partner').map((p) => p.payee),
  );
  const last = page.at(-1);
  return IncentiveMonthPageDto.parse({
    entityId: input.entityId,
    month: input.month,
    rows: page.map((p) => {
      const named = names.get(`${p.kind}:${p.payee}`);
      return {
        kind: p.kind,
        id: p.payee,
        name: named?.name ?? null,
        leftOn: named?.left_on ?? null,
        totals: totalsOf(accruals.filter((a) => a.payee === p.payee)),
      };
    }),
    nextCursor:
      payees.length > input.limit && last !== undefined
        ? encodeCursor({ payee: last.payee })
        : null,
  });
}

const LineRow = z.object({
  id: z.string(),
  metric: TargetMetricSchema.nullable(),
  outcome: IncentiveOutcomeSchema,
  target: z.string().nullable(),
  actual: z.string().nullable(),
  slab_pct: z.string().nullable(),
  rate: z.string().nullable(),
  measure: z.string().nullable(),
  order_id: z.string().nullable(),
  amount: z.string(),
  state: IncentiveAccrualStateSchema,
});

const DetailRow = z.object({
  accrual_id: z.string(),
  release_on: IncentiveReleaseSchema.nullable(),
  so_no: z.string().nullable(),
  settled_by_credit_note: z.boolean(),
});

/**
 * One payee's statement of a closed month: every accrual with its rule's metric, the target, the
 * actual, the slab and its rate, each order with its state, and what they come to. A person reads
 * only their own; a partner's only with `hr.incentive.manage`. A payee with nothing the reader
 * reads answers an empty statement.
 */
export async function readIncentiveStatement(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<IncentiveStatementDto> {
  const input = parseQueryInput(ReadIncentiveStatementInput, rawInput, 'hr.incentives.statement');
  requireCompany(ctx, input.entityId);
  requireReader(ctx.principal);
  const payee = { kind: input.payeeKind, id: input.payeeId };
  const rows = z.array(LineRow).parse(
    await ctx.tx.execute(sql`
      select m.id, a.metric, a.outcome, a.target::text as target, a.actual::text as actual,
             a.slab_pct::text as slab_pct, a.rate::text as rate, a.measure::text as measure,
             a.sales_order_id as order_id, m.amount, m.state
        from (${monthAccrualsSql(input.entityId, input.month, { payee })}) m
        join incentive_accruals a on a.id = m.id
       order by a.metric nulls first, a.sales_order_id nulls first, m.id`),
  );
  const details = new Map(
    z
      .array(DetailRow)
      .parse(
        rows.length === 0
          ? []
          : await ctx.tx.execute(sql`
              select accrual_id, release_on, so_no, settled_by_credit_note
                from app.incentive_accrual_details(${input.entityId}::smallint,
                                                   ${uuidArray(rows.map((r) => r.id))})`),
      )
      .map((d) => [d.accrual_id, d]),
  );
  // A payee is named only on a statement with lines the reader reads.
  const names =
    rows.length === 0
      ? new Map<string, PayeeRow>()
      : await payeesOf(
          ctx,
          input.entityId,
          payee.kind === 'person' ? [payee.id] : [],
          payee.kind === 'partner' ? [payee.id] : [],
        );
  const named = names.get(`${payee.kind}:${payee.id}`);
  const c = schema.incentiveCloses;
  const [close] = await ctx.tx
    .select({ confirmedAt: c.confirmedAt })
    .from(c)
    .where(and(eq(c.entityId, input.entityId), eq(c.month, monthStart(input.month))));
  return IncentiveStatementDto.parse({
    entityId: input.entityId,
    month: input.month,
    confirmed: close?.confirmedAt !== null && close !== undefined,
    payee: {
      ...payee,
      name: named?.name ?? null,
      leftOn: named?.left_on ?? null,
      phone: named?.phone ?? null,
      phoneLast4: named?.phone_last4 ?? null,
    },
    lines: rows.map((r) => {
      const d = details.get(r.id);
      return {
        accrualId: r.id,
        metric: r.metric,
        outcome: r.outcome,
        releaseOn: d?.release_on ?? null,
        target: r.target,
        actual: r.actual,
        slabPct: r.slab_pct,
        rate: r.rate,
        measure: r.measure,
        orderId: r.order_id,
        orderNo: d?.so_no ?? null,
        amount: r.amount,
        state: r.state,
        settledByCreditNote: (d?.settled_by_credit_note ?? false) && r.state !== 'released',
      };
    }),
    totals: totalsOf(rows),
  });
}

/**
 * A company's incentive rules, every version, newest first per role and metric, with their slabs;
 * read with `hr.incentive.manage` for every company, as the rules' policy says.
 */
export async function listIncentiveRules(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<IncentiveRuleListDto> {
  const input = parseQueryInput(ListIncentiveRulesInput, rawInput, 'hr.incentives.rules');
  requireCompany(ctx, input.entityId);
  checkPermission(ctx.principal, 'hr.incentive.manage', 'all');
  const r = schema.incentiveRules;
  const s = schema.incentiveRuleSlabs;
  const rules = await ctx.tx
    .select()
    .from(r)
    .where(eq(r.entityId, input.entityId))
    .orderBy(asc(r.roleKey), asc(r.metric), desc(r.version))
    .limit(500);
  const slabs =
    rules.length === 0
      ? []
      : await ctx.tx
          .select({ ruleId: s.ruleId, fromPct: s.fromPct, perUnit: s.perUnit })
          .from(s)
          .where(
            inArray(
              s.ruleId,
              rules.map((x) => x.id),
            ),
          )
          .orderBy(asc(s.fromPct));
  const pct = (v: string): string => v.replace(/\.?0+$/, '') || '0';
  return IncentiveRuleListDto.parse({
    entityId: input.entityId,
    rules: rules.map((x): IncentiveRuleDto => ({
      id: x.id,
      entityId: x.entityId,
      roleKey: x.roleKey as IncentiveRuleDto['roleKey'],
      metric: x.metric as IncentiveRuleDto['metric'],
      version: x.version,
      effectiveFrom: monthOfDate(x.effectiveFrom),
      archived: x.archived,
      mode: x.mode as IncentiveRuleDto['mode'],
      releaseOn: x.releaseOn as IncentiveRuleDto['releaseOn'],
      slabs: slabs
        .filter((y) => y.ruleId === x.id)
        .map((y) => ({ fromPct: pct(y.fromPct), perUnit: y.perUnit })),
    })),
  });
}

/**
 * The months a company's daily close still owes, oldest first (`app.incentive_months_due()`, the
 * platform's alone): each ended month from the company's earliest rule or referral partner's
 * commission on, not closed yet.
 */
export async function incentiveMonthsDue(
  ctx: QueryContext,
  entityId: number,
  limit: number,
): Promise<string[]> {
  requireCompany(ctx, entityId);
  const [row] = (await ctx.tx.execute(
    sql`select app.incentive_months_due(${entityId}::smallint, ${limit}::int)::text[] as v`,
  )) as unknown as { v: string[] | null }[];
  return (row?.v ?? []).map(monthOfDate);
}
