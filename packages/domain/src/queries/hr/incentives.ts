import {
  DomainError,
  hasGrant,
  IncentiveAccrualStateSchema,
  IncentiveMonthPageDto,
  IncentiveMonthsDto,
  IncentiveMonthSummaryDto,
  IncentiveOutcomeSchema,
  IncentivePayeePageDto,
  IncentiveReleaseSchema,
  IncentiveRuleListDto,
  IncentiveStatementDto,
  ListIncentiveMonthInput,
  ListIncentiveMonthsInput,
  ListIncentivePayeesInput,
  ListIncentiveRulesInput,
  ReadIncentiveMonthSummaryInput,
  ReadIncentiveStatementInput,
  TargetMetricSchema,
  type IncentivePayeeKind,
  type IncentiveRuleDto,
  type IncentiveTotals,
  type OwnIncentiveLinesDto,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { fromPaise, toPaise } from '../../money/paise';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { previousMonth } from './attendance';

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
 * `payee` to one and `kind` to the people or the partners. Exported so the plans can be read (`tests/spike/incentives-explain.ts`).
 */
export function monthAccrualsSql(
  entityId: number,
  month: string,
  filter: {
    payeeAfter?: string;
    payee?: { kind: IncentivePayeeKind; id: string };
    kind?: IncentivePayeeKind;
  },
) {
  const payee = sql`coalesce(a.user_id, a.partner_id)`;
  const after = filter.payeeAfter === undefined ? sql`` : sql`and ${payee} > ${filter.payeeAfter}`;
  const one =
    filter.payee === undefined
      ? sql``
      : filter.payee.kind === 'person'
        ? sql`and a.user_id = ${filter.payee.id}`
        : sql`and a.partner_id = ${filter.payee.id}`;
  const kind =
    filter.kind === undefined
      ? sql``
      : filter.kind === 'person'
        ? sql`and a.user_id is not null`
        : sql`and a.partner_id is not null`;
  return sql`
    select a.id, case when a.user_id is null then 'partner' else 'person' end as kind,
           ${payee} as payee, a.amount::text as amount, a.outcome,
           a.rule_id, a.sales_order_id as order_id,
           coalesce((select x.state from incentive_accruals x
                      where x.accrual_id = a.id order by x.seq desc limit 1), a.state) as state
      from incentive_accruals a
     where a.entity_id = ${entityId} and a.month = ${monthStart(month)}::date
       and a.kind = 'accrue' ${after} ${one} ${kind}`;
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

interface PayeeSums {
  kind: IncentivePayeeKind;
  payee: string;
  outcome: string;
  state: string;
  /** Released when HR confirms the month, not by an order's payment. */
  on_confirm: boolean;
  amount: string;
}

/** A month's accruals added up by payee, outcome, state and what releases them. */
async function monthSums(
  ctx: QueryContext,
  entityId: number,
  month: string,
  kind?: IncentivePayeeKind,
): Promise<PayeeSums[]> {
  return (await ctx.tx.execute(sql`
    select m.kind, m.payee, m.outcome, m.state,
           coalesce(r.release_on = 'month_confirmed', false) as on_confirm,
           sum(m.amount::numeric)::numeric(14, 2)::text as amount
      from (${monthAccrualsSql(entityId, month, kind === undefined ? {} : { kind })}) m
      left join incentive_rules r on r.id = m.rule_id
     group by m.kind, m.payee, m.outcome, m.state,
              coalesce(r.release_on = 'month_confirmed', false)`)) as unknown as PayeeSums[];
}

/**
 * A company's month for HR and the Executive: what everyone's accruals come to, as each statement
 * adds them, with the month before beside it, and what confirming the month would release.
 */
export async function readIncentiveMonthSummary(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<IncentiveMonthSummaryDto> {
  const input = parseQueryInput(
    ReadIncentiveMonthSummaryInput,
    rawInput,
    'hr.incentives.month_summary',
  );
  requireCompany(ctx, input.entityId);
  checkPermission(ctx.principal, 'hr.incentive.manage', 'all');
  const before = previousMonth(input.month);
  const c = schema.incentiveCloses;
  const closes = await ctx.tx
    .select({ month: c.month, confirmedAt: c.confirmedAt })
    .from(c)
    .where(
      and(
        eq(c.entityId, input.entityId),
        inArray(c.month, [monthStart(input.month), monthStart(before)]),
      ),
    );
  const closeOf = (month: string) => closes.find((x) => monthOfDate(x.month) === month);
  const rows = await monthSums(ctx, input.entityId, input.month);
  const payees = (kind: IncentivePayeeKind) =>
    new Set(rows.filter((r) => r.kind === kind).map((r) => r.payee)).size;
  const onConfirm = rows.filter(
    (r) => r.on_confirm && r.outcome === 'earned' && r.state === 'accrued',
  );
  const close = closeOf(input.month);
  return IncentiveMonthSummaryDto.parse({
    month: input.month,
    closed: close !== undefined,
    confirmed: close !== undefined && close.confirmedAt !== null,
    totals: totalsOf(rows),
    before:
      closeOf(before) === undefined
        ? null
        : { month: before, totals: totalsOf(await monthSums(ctx, input.entityId, before)) },
    payees: { person: payees('person'), partner: payees('partner') },
    onConfirm: {
      people: new Set(onConfirm.map((r) => r.payee)).size,
      amount: totalsOf(onConfirm).waiting,
    },
  });
}

const PayeeNameCursor = z.object({ name: z.string(), id: z.uuid() }).strict();

/** What a page's payees still wait for, from the accruals not yet released. */
async function waitsOf(
  ctx: QueryContext,
  entityId: number,
  month: string,
  kind: IncentivePayeeKind,
  payees: readonly string[],
): Promise<Map<string, { month: boolean; orders: Set<string>; settled: Set<string> }>> {
  const waits = new Map(
    payees.map((p) => [p, { month: false, orders: new Set<string>(), settled: new Set<string>() }]),
  );
  if (payees.length === 0) return waits;
  // An accrual withdrawn is released again once its order is paid again, so it waits too.
  const rows = (await ctx.tx.execute(sql`
    with waiting as materialized (
      select m.id, m.payee, m.order_id from (${monthAccrualsSql(entityId, month, { kind })}) m
       where m.payee = any (${uuidArray(payees)}) and m.outcome = 'earned'
         and m.state in ('accrued', 'withdrawn'))
    select w.payee, w.order_id, d.release_on, d.settled_by_credit_note as settled
      from app.incentive_accrual_details(${entityId}::smallint,
             (select coalesce(array_agg(id), '{}') from waiting)) d
      join waiting w on w.id = d.accrual_id`)) as unknown as {
    payee: string;
    order_id: string | null;
    release_on: string | null;
    settled: boolean;
  }[];
  for (const r of rows) {
    const w = waits.get(r.payee);
    if (w === undefined) continue;
    if (r.release_on === 'month_confirmed') w.month = true;
    else if (r.order_id !== null) (r.settled ? w.settled : w.orders).add(r.order_id);
  }
  return waits;
}

/**
 * The people or the partners of a company's month by name, a page at a time, each with what their
 * accruals come to and what they wait for: HR confirming the month, or so many orders still to be
 * paid. For HR and the Executive. An order is counted, never named here nor its customer.
 */
export async function listIncentivePayees(
  ctx: QueryContext,
  rawInput: unknown,
): Promise<IncentivePayeePageDto> {
  const input = parseQueryInput(ListIncentivePayeesInput, rawInput, 'hr.incentives.payees');
  requireCompany(ctx, input.entityId);
  checkPermission(ctx.principal, 'hr.incentive.manage', 'all');
  const sums = new Map<string, PayeeSums[]>();
  for (const r of await monthSums(ctx, input.entityId, input.month, input.kind)) {
    sums.set(r.payee, [...(sums.get(r.payee) ?? []), r]);
  }
  const ids = [...sums.keys()];
  const names = await payeesOf(
    ctx,
    input.entityId,
    input.kind === 'person' ? ids : [],
    input.kind === 'partner' ? ids : [],
  );
  const wanted = input.q?.toLowerCase();
  // By name, then id: one order on every page, whatever a payee's month comes to meanwhile.
  const order = (a: { name: string; id: string }, b: { name: string; id: string }) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const found = ids
    .map((id) => {
      const named = names.get(`${input.kind}:${id}`);
      const name = named?.name ?? '';
      return { id, name: name.toLowerCase(), shown: name, leftOn: named?.left_on ?? null };
    })
    .filter((p) => wanted === undefined || p.name.includes(wanted))
    .sort(order);
  const after =
    input.cursor === undefined ? undefined : decodeCursor(PayeeNameCursor, input.cursor);
  const rest = after === undefined ? found : found.filter((p) => order(p, after) > 0);
  const page = rest.slice(0, input.limit);
  const waits = await waitsOf(
    ctx,
    input.entityId,
    input.month,
    input.kind,
    page.map((p) => p.id),
  );
  const last = page.at(-1);
  return IncentivePayeePageDto.parse({
    count: found.length,
    rows: page.map((p) => {
      const w = waits.get(p.id);
      return {
        id: p.id,
        name: p.shown,
        leftOn: p.leftOn,
        totals: totalsOf(sums.get(p.id) ?? []),
        waitsFor: {
          month: w?.month ?? false,
          orders: w?.orders.size ?? 0,
          settled: w?.settled.size ?? 0,
        },
      };
    }),
    nextCursor:
      rest.length > input.limit && last !== undefined
        ? encodeCursor({ name: last.name, id: last.id })
        : null,
  });
}

/** Whether the caller has any line of their own in the request's companies' incentive ledger. */
export async function readOwnIncentiveLines(ctx: QueryContext): Promise<OwnIncentiveLinesDto> {
  requireReader(ctx.principal);
  const a = schema.incentiveAccruals;
  const [line] = await ctx.tx
    .select({ id: a.id })
    .from(a)
    .where(and(eq(a.userId, ctx.principal.id), inArray(a.entityId, [...ctx.entityIds])))
    .limit(1);
  return { any: line !== undefined };
}

/**
 * The newest closed month a person has a line in, with what it comes to, or null; for a reader of
 * their statement (`readPersonFigures`).
 */
export async function newestIncentives(
  tx: RequestTx,
  entityId: number,
  userId: string,
): Promise<{ month: string; confirmed: boolean; totals: IncentiveTotals } | null> {
  const a = schema.incentiveAccruals;
  const c = schema.incentiveCloses;
  const [newest] = await tx
    .select({ month: c.month, confirmedAt: c.confirmedAt })
    .from(a)
    .innerJoin(c, and(eq(c.entityId, a.entityId), eq(c.month, a.month)))
    .where(and(eq(a.userId, userId), eq(a.entityId, entityId), eq(a.kind, 'accrue')))
    .orderBy(desc(a.month))
    .limit(1);
  if (newest === undefined) return null;
  const month = monthOfDate(newest.month);
  const rows = (await tx.execute(
    monthAccrualsSql(entityId, month, { payee: { kind: 'person', id: userId } }),
  )) as unknown as AccrualRow[];
  return { month, confirmed: newest.confirmedAt !== null, totals: totalsOf(rows) };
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
 * The versions of a company's incentive rules, of one role and metric or of all, newest first in
 * each, with their slabs. Under the caller's own rights, for whoever has checked the company.
 */
export async function readIncentiveRules(
  tx: RequestTx,
  of: { entityId: number; roleKey?: string; metric?: string },
): Promise<IncentiveRuleDto[]> {
  const r = schema.incentiveRules;
  const s = schema.incentiveRuleSlabs;
  const rules = await tx
    .select()
    .from(r)
    .where(
      and(
        eq(r.entityId, of.entityId),
        of.roleKey === undefined ? undefined : eq(r.roleKey, of.roleKey),
        of.metric === undefined ? undefined : eq(r.metric, of.metric),
      ),
    )
    .orderBy(asc(r.roleKey), asc(r.metric), desc(r.version))
    .limit(500);
  const slabs =
    rules.length === 0
      ? []
      : await tx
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
  return rules.map((x): IncentiveRuleDto => ({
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
  }));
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
  return IncentiveRuleListDto.parse({
    entityId: input.entityId,
    rules: await readIncentiveRules(ctx.tx, { entityId: input.entityId }),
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
