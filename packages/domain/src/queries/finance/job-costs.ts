import {
  DomainError,
  GetJobCostInput,
  JOB_COST_SHEET_ENTRIES_MAX,
  JOB_COST_TYPES,
  type JobCostGroupDto,
  JobCostPageDto,
  type JobCostRollupDto,
  JobCostSheetDto,
  JobCostSummaryDto,
  JobCostSummaryInput,
  JobsOverBudgetPageDto,
  ListJobCostsInput,
  ListJobsOverBudgetInput,
  MoneySchema,
  type JobCostType,
  type Principal,
  type Scope,
} from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import {
  rollupJobCost,
  rollupJobCosts,
  voucherTaxableValue,
  type JobCostGroup,
  type JobCostRollup,
} from '../../finance/job-cost';
import { fromPaise, moneyFromPaise, toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { orderSegmentSql } from '../sales/order-segment';
import { containsPattern } from '../search-text';

/**
 * FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2, PRD FIN-05, RPT-01's margins): a
 * company's jobs (sales orders confirmed in a period, with their projects) with their cost by
 * type, budget, revenue and margin; one job's sheet; and the period's jobs added up by company,
 * segment or engineer, which RP1b's Executive home and job-cost variance call.
 *
 * Each refuses before reading without `finance.cost.read` and `finance.read` for the company (the
 * Executive and Accounts hold both; no agent, the workers principal or a voice session holds the
 * first). Row security decides every row under the viewer's own grants: the costs and budgets with
 * `finance.cost.read`, the revenue vouchers and their links with `finance.read` over the order,
 * the orders, projects, visits and sources with their own read rules. No definer widens a read.
 */

export interface JobCostReadContext {
  tx: RequestTx;
  principal: Principal;
  entityIds: readonly number[];
}

function requireJobCostReader(ctx: JobCostReadContext, entityIds: readonly number[], scope: Scope) {
  checkPermission(ctx.principal, 'finance.cost.read', scope);
  checkPermission(ctx.principal, 'finance.read', scope);
  for (const entityId of entityIds) {
    if (!ctx.entityIds.includes(entityId)) {
      throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
    }
  }
}

/** The period's IST days: as given, else this month in India. */
function periodOf(input: { from?: string | undefined; to?: string | undefined }, at: Date) {
  if (input.from !== undefined && input.to !== undefined) return { from: input.from, to: input.to };
  const today = istCalendarDate(at);
  const month = today.slice(0, 7);
  const [year, mon] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year ?? 1970, mon ?? 1, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

/**
 * The jobs of a period, for every list, count and total of them: the orders (`so`) confirmed from
 * the start of `from` to the end of `to`, both IST days. An order cancelled before anything was
 * spent on it or invoiced is no job (W46): its budget will never be used, so it would only swell
 * the totals. A cancelled one with a cost or a revenue stays, with its state beside it.
 */
function jobsOf(period: { from: string; to: string }): SQL {
  return sql`so.confirmed_at >= (${period.from}::date)::timestamp at time zone 'Asia/Kolkata'
         and so.confirmed_at < ((${period.to}::date + 1))::timestamp at time zone 'Asia/Kolkata'
         and (so.state <> 'cancelled'
              or exists (select 1 from job_cost_entries e
                          where e.so_id = so.id and e.entity_id = so.entity_id)
              or exists (select 1 from projects pr
                           join job_cost_entries e on e.project_id = pr.id and e.entity_id = pr.entity_id
                          where pr.sales_order_id = so.id and pr.entity_id = so.entity_id)
              or exists (select 1 from reconciliation_links l
                           join tally_vouchers v on v.id = l.tally_voucher_id and v.entity_id = l.entity_id
                          where l.sales_order_id = so.id and ${STANDING_REVENUE}))`;
}

/** A link (`l`) of a voucher (`v`) that is an order's revenue now: `readRevenueVouchers()`. */
const STANDING_REVENUE = sql`l.reverses_id is null
       and not exists (select 1 from reconciliation_links r
                        where r.reverses_id = l.id and r.reverses_id is not null)
       and v.type in ('sales', 'credit_note')
       and v.state not in ('tombstoned', 'reversed')
       and not v.is_cancelled and not v.is_optional`;

const uuidArray = (ids: readonly string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;
const intArray = (ids: readonly number[]) => sql`${`{${ids.join(',')}}`}::int[]`;

/** A job's entries added up by type, on the order and on each project of it (lateral `c`). */
function costsLateral(order: string): SQL {
  const so = sql.raw(order);
  const sums = JOB_COST_TYPES.map(
    (t) =>
      sql`coalesce(sum(x.amount) filter (where x.type = ${t}), 0)::numeric(14, 2)::text as ${sql.raw(t)}`,
  );
  return sql`left join lateral (
      select ${sql.join(sums, sql`, `)}
        from (select e.type, e.amount from job_cost_entries e
               where e.so_id = ${so}.id and e.entity_id = ${so}.entity_id
              union all
              select e.type, e.amount from projects pr
                join job_cost_entries e on e.project_id = pr.id and e.entity_id = pr.entity_id
               where pr.sales_order_id = ${so}.id and pr.entity_id = ${so}.entity_id) x) c on true`;
}

type CostColumns = Record<JobCostType, string>;

interface BudgetColumns {
  budget_amount: string | null;
  uncosted_items: number | null;
}

interface RevenueRow {
  sales_order_id: string;
  id: string;
  type: 'sales' | 'credit_note';
  voucher_no: string;
  voucher_date: string;
  amount: string;
  ledger: { ledgerName: string; amount: string }[] | null;
}

/**
 * The revenue vouchers of the orders: the sales vouchers and credit notes whose link to the order
 * stands (no later row undoes it), neither tombstoned nor reversed, cancelled or optional in
 * Tally. A receipt is never revenue; a purchase or debit note is not in this table. `r.reverses_id
 * is not null` changes no row, and no time at the volume measured: it is a guard. It tells the
 * planner how few links undo another, against a plan that works out every readable order a second
 * time for them.
 */
async function readRevenueVouchers(
  tx: RequestTx,
  orderIds: readonly string[],
): Promise<RevenueRow[]> {
  if (orderIds.length === 0) return [];
  return (await tx.execute(sql`
    select l.sales_order_id, v.id, v.type, v.voucher_no, v.voucher_date::text as voucher_date,
           v.amount::text as amount, v.payload_json -> 'ledgerEntries' as ledger
      from reconciliation_links l
      join tally_vouchers v on v.id = l.tally_voucher_id and v.entity_id = l.entity_id
     where l.sales_order_id = any(${uuidArray(orderIds)})
       and ${STANDING_REVENUE}
     order by v.voucher_date, v.voucher_no, v.id`)) as unknown as RevenueRow[];
}

function signedTaxable(row: RevenueRow): { taxable: bigint; signed: bigint } {
  const taxable = voucherTaxableValue({ amount: row.amount, ledgerEntries: row.ledger ?? [] });
  return { taxable, signed: row.type === 'credit_note' ? -taxable : taxable };
}

function revenueByOrder(rows: readonly RevenueRow[]): Map<string, bigint[]> {
  const out = new Map<string, bigint[]>();
  for (const row of rows) {
    const list = out.get(row.sales_order_id) ?? [];
    list.push(signedTaxable(row).signed);
    out.set(row.sales_order_id, list);
  }
  return out;
}

/** The people who visited each order's projects: J5's visits not cancelled, each crew as it stands. */
async function readEngineers(
  tx: RequestTx,
  orderIds: readonly string[],
): Promise<{ sales_order_id: string; person_id: string; name: string | null }[]> {
  if (orderIds.length === 0) return [];
  return (await tx.execute(sql`
    select distinct pr.sales_order_id, v.person_id, p.display_name as name
      from projects pr
      join schedule_slots s on s.project_id = pr.id and s.entity_id = pr.entity_id
      left join crew_members cm on s.engineer_id is null and cm.crew_id = s.crew_id
                               and cm.entity_id = s.entity_id
      cross join lateral (select coalesce(s.engineer_id, cm.person_id) as person_id) v
      left join principals p on p.id = v.person_id
     where pr.sales_order_id = any(${uuidArray(orderIds)})
       and s.state <> 'cancelled' and v.person_id is not null
     order by pr.sales_order_id, p.display_name, v.person_id`)) as unknown as {
    sales_order_id: string;
    person_id: string;
    name: string | null;
  }[];
}

function rollupOf(
  costs: CostColumns,
  budget: BudgetColumns,
  revenue: readonly bigint[],
): JobCostRollup {
  return rollupJobCost({
    entries: JOB_COST_TYPES.map((type) => ({ type, amount: toPaise(costs[type]) })),
    budget:
      budget.budget_amount === null
        ? null
        : { amount: toPaise(budget.budget_amount), uncostedItems: budget.uncosted_items ?? 0 },
    revenue,
  });
}

function costsDto(costs: Readonly<Record<JobCostType, bigint>>) {
  return Object.fromEntries(JOB_COST_TYPES.map((t) => [t, fromPaise(costs[t])])) as Record<
    JobCostType,
    string
  >;
}

function rollupDto(r: JobCostRollup): JobCostRollupDto {
  return {
    costs: costsDto(r.costs),
    totalCost: fromPaise(r.totalCost),
    budget: r.budget === null ? null : moneyFromPaise(r.budget),
    variance: r.variance === null ? null : fromPaise(r.variance),
    revenue: fromPaise(r.revenue),
    margin: fromPaise(r.margin),
    marginShareBp: r.marginShareBp,
    noRevenue: r.noRevenue,
    credited: r.credited,
    budgetIncomplete: r.budgetIncomplete,
  };
}

function groupDto(g: JobCostGroup, name: string | null): JobCostGroupDto {
  return {
    key: g.key,
    name,
    jobs: g.jobs,
    costs: costsDto(g.costs),
    totalCost: fromPaise(g.totalCost),
    budget: moneyFromPaise(g.budget),
    budgetedMaterial: fromPaise(g.budgetedMaterial),
    variance: fromPaise(g.variance),
    revenue: fromPaise(g.revenue),
    margin: fromPaise(g.margin),
    marginShareBp: g.marginShareBp,
    noRevenueJobs: g.noRevenueJobs,
    creditedJobs: g.creditedJobs,
    budgetIncompleteJobs: g.budgetIncompleteJobs,
  };
}

const ListCursor = z.object({ at: z.iso.datetime({ offset: true }), id: z.uuid() }).strict();

interface JobRow extends CostColumns, BudgetColumns {
  id: string;
  entity_id: number;
  so_no: string;
  state: string;
  confirmed_at: string;
  project_id: string | null;
  project_no: string | null;
  customer_name: string | null;
  segment: string | null;
}

type JobFilters = Pick<
  z.output<typeof ListJobCostsInput>,
  'entityId' | 'segment' | 'engineerId' | 'state' | 'q'
>;

/**
 * One company's jobs (`so`) of the period (`jobsOf()`), by segment, engineer and the order's state,
 * and by part of the order's number or of its customer's name, as the viewer reads customers.
 */
function jobFilters(input: JobFilters, period: { from: string; to: string }): SQL {
  const segment = orderSegmentSql('so');
  const pattern = input.q === undefined ? undefined : containsPattern(input.q);
  const visited = (who: SQL) => sql`exists (
      select 1 from projects pr
        join schedule_slots s on s.project_id = pr.id and s.entity_id = pr.entity_id
        left join crew_members cm on s.engineer_id is null and cm.crew_id = s.crew_id
                                 and cm.entity_id = s.entity_id
       where pr.sales_order_id = so.id and pr.entity_id = so.entity_id and s.state <> 'cancelled'
         and ${who})`;
  return sql.join(
    [
      sql`so.entity_id = ${input.entityId}`,
      jobsOf(period),
      ...(input.state === undefined ? [] : [sql`so.state = ${input.state}`]),
      ...(pattern === undefined
        ? []
        : [
            sql`(so.so_no ilike ${pattern}
                 or exists (select 1 from accounts a
                             where a.id = so.account_id and a.name ilike ${pattern}))`,
          ]),
      ...(input.segment === undefined
        ? []
        : input.segment === 'none'
          ? [sql`${segment} is null`]
          : [sql`${segment} = ${input.segment}`]),
      ...(input.engineerId === undefined
        ? []
        : input.engineerId === 'none'
          ? [sql`not ${visited(sql`coalesce(s.engineer_id, cm.person_id) is not null`)}`]
          : [visited(sql`coalesce(s.engineer_id, cm.person_id) = ${input.engineerId}::uuid`)]),
    ],
    sql` and `,
  );
}

/** The jobs (`so`) a clause picks, newest first, with their costs by type and their budget. */
async function readJobRows(tx: RequestTx, where: SQL, limit: number): Promise<JobRow[]> {
  return (await tx.execute(sql`
    with page as (
      select so.id, so.entity_id, so.so_no, so.state, so.confirmed_at, so.account_id,
             ${orderSegmentSql('so')} as segment
        from sales_orders so
       where ${where}
       order by so.confirmed_at desc, so.id desc
       limit ${limit})
    select so.id, so.entity_id, so.so_no, so.state,
           to_json(so.confirmed_at)#>>'{}' as confirmed_at, so.segment,
           pj.id as project_id, pj.project_no, a.name as customer_name,
           b.amount::text as budget_amount, b.uncosted_items, c.*
      from page so
      left join lateral (select pr.id, pr.project_no from projects pr
                          where pr.sales_order_id = so.id and pr.entity_id = so.entity_id
                          order by pr.state = 'cancelled', pr.created_at desc, pr.id desc
                          limit 1) pj on true
      left join accounts a on a.id = so.account_id
      left join job_budgets b on b.sales_order_id = so.id and b.entity_id = so.entity_id
      ${costsLateral('so')}
     order by so.confirmed_at desc, so.id desc`)) as unknown as JobRow[];
}

/** The rows of a page, each job's roll-up with its revenue. */
async function jobCostRows(tx: RequestTx, page: readonly JobRow[]) {
  const revenue = revenueByOrder(
    await readRevenueVouchers(
      tx,
      page.map((r) => r.id),
    ),
  );
  return page.map((r) => ({
    orderId: r.id,
    entityId: r.entity_id,
    soNo: r.so_no,
    state: r.state,
    confirmedAt: new Date(r.confirmed_at).toISOString(),
    projectId: r.project_id,
    projectNo: r.project_no,
    customerName: r.customer_name,
    segment: r.segment,
    rollup: rollupDto(rollupOf(r, r, revenue.get(r.id) ?? [])),
  }));
}

/**
 * `/finance/job-costs`: one company's jobs confirmed in the period (this month in India by
 * default, at most a year), newest first, 50 a page (keyset on the confirmation and the order),
 * filtered by segment, engineer and the order's state, and searched by the order or the customer.
 */
export async function listJobCosts(
  ctx: JobCostReadContext,
  rawInput: unknown,
  at: Date = new Date(),
): Promise<JobCostPageDto> {
  const input = parseQueryInput(ListJobCostsInput, rawInput, 'finance.job_costs.list');
  requireJobCostReader(ctx, [input.entityId], 'entity');
  const period = periodOf(input, at);
  const after = input.cursor === undefined ? undefined : decodeCursor(ListCursor, input.cursor);
  const filters = jobFilters(input, period);
  const rows = await readJobRows(
    ctx.tx,
    after === undefined
      ? filters
      : sql`${filters} and (so.confirmed_at, so.id) < (${after.at}::timestamptz, ${after.id}::uuid)`,
    input.limit + 1,
  );
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return JobCostPageDto.parse({
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    items: await jobCostRows(ctx.tx, page),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.confirmed_at, id: last.id })
        : null,
  });
}

const OverCursor = z.object({ over: MoneySchema, id: z.uuid() }).strict();

/**
 * `/finance/job-costs`, over budget: the jobs of the period and filters that used more material
 * than their full budget (`overBudget()`), the furthest over first, 50 a page (keyset on how far
 * and the order), with how many there are and how many jobs they are among. The choice adds up the
 * material of the jobs that have a full budget and nothing else, in one statement with the counts;
 * the page's jobs alone are then rolled up as the list rolls them up.
 */
export async function listJobsOverBudget(
  ctx: JobCostReadContext,
  rawInput: unknown,
  at: Date = new Date(),
): Promise<JobsOverBudgetPageDto> {
  const input = parseQueryInput(ListJobsOverBudgetInput, rawInput, 'finance.job_costs.over_budget');
  requireJobCostReader(ctx, [input.entityId], 'entity');
  const period = periodOf(input, at);
  const after = input.cursor === undefined ? undefined : decodeCursor(OverCursor, input.cursor);
  const [found] = (await ctx.tx.execute(sql`
    with jobs as materialized (
      select so.id from sales_orders so where ${jobFilters(input, period)}),
    budgets as materialized (
      select b.sales_order_id as id, b.amount from job_budgets b
       where b.entity_id = ${input.entityId} and b.uncosted_items = 0
         and b.sales_order_id in (select j.id from jobs j)),
    entries as (
      select e.so_id as id, e.amount from job_cost_entries e
       where e.entity_id = ${input.entityId} and e.type = 'material'
         and e.so_id in (select b.id from budgets b)
      union all
      select pr.sales_order_id, e.amount from projects pr
        join job_cost_entries e on e.project_id = pr.id and e.entity_id = pr.entity_id
       where pr.entity_id = ${input.entityId} and e.type = 'material'
         and pr.sales_order_id in (select b.id from budgets b)),
    over as (
      select b.id, sum(e.amount) - b.amount as over
        from budgets b join entries e on e.id = b.id
       group by b.id, b.amount
      having sum(e.amount) > b.amount),
    page as (
      select o.id, o.over from over o
       ${
         after === undefined
           ? sql``
           : sql`where (o.over, o.id) < (${after.over}::numeric, ${after.id}::uuid)`
       }
       order by o.over desc, o.id desc
       limit ${input.limit + 1})
    select (select count(*)::int from jobs) as jobs,
           (select count(*)::int from over) as "jobsOver",
           (select coalesce(jsonb_agg(jsonb_build_object(
                      'id', p.id, 'over', p.over::numeric(14, 2)::text) order by p.over desc, p.id desc),
                    '[]'::jsonb) from page p) as page`)) as unknown as {
    jobs: number;
    jobsOver: number;
    page: { id: string; over: string }[];
  }[];
  if (found === undefined) throw new DomainError('internal', 'the jobs over budget were not read');
  const page = found.page.slice(0, input.limit);
  const ids = page.map((p) => p.id);
  const rows =
    ids.length === 0
      ? []
      : await readJobRows(ctx.tx, sql`so.id = any (${uuidArray(ids)})`, ids.length);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const last = page.at(-1);
  return JobsOverBudgetPageDto.parse({
    entityId: input.entityId,
    from: period.from,
    to: period.to,
    jobsOver: found.jobsOver,
    jobs: found.jobs,
    items: await jobCostRows(
      ctx.tx,
      ids.flatMap((id) => byId.get(id) ?? []),
    ),
    nextCursor:
      found.page.length > input.limit && last !== undefined
        ? encodeCursor({ over: last.over, id: last.id })
        : null,
  });
}

interface EntryRow {
  id: string;
  type: JobCostType;
  amount: string;
  incurred_on: string;
  ref_type: string;
  ref_id: string;
  project_id: string | null;
  dispatch_no: number | null;
  charge_kind: string | null;
  charge_note: string | null;
  reversal: boolean;
  claim_no: string | null;
  expense_claim_id: string | null;
  expense_category: string | null;
}

/** `/finance/job-costs/[orderId]`: one job's roll-up, its entries with their sources, budget and revenue. */
export async function getJobCost(
  ctx: JobCostReadContext,
  rawInput: unknown,
): Promise<JobCostSheetDto> {
  const input = parseQueryInput(GetJobCostInput, rawInput, 'finance.job_costs.get');
  requireJobCostReader(ctx, [input.entityId], 'entity');
  const [order] = (await ctx.tx.execute(sql`
    select so.id, so.entity_id, so.so_no, so.state,
           to_json(so.confirmed_at)#>>'{}' as confirmed_at, a.name as customer_name,
           ${orderSegmentSql('so')} as segment,
           b.amount::text as budget_amount, b.uncosted_items,
           to_json(b.taken_at)#>>'{}' as taken_at, c.*
      from sales_orders so
      left join accounts a on a.id = so.account_id
      left join job_budgets b on b.sales_order_id = so.id and b.entity_id = so.entity_id
      ${costsLateral('so')}
     where so.id = ${input.orderId} and so.entity_id = ${input.entityId}`)) as unknown as (CostColumns &
    BudgetColumns & {
      id: string;
      entity_id: number;
      so_no: string;
      state: string;
      confirmed_at: string | null;
      customer_name: string | null;
      segment: string | null;
      taken_at: string | null;
    })[];
  if (order === undefined) {
    throw new DomainError('not_found', 'order not found', { reason: 'order_missing' });
  }
  const projects = (await ctx.tx.execute(sql`
    select pr.id, pr.project_no, pr.state from projects pr
     where pr.sales_order_id = ${order.id} and pr.entity_id = ${order.entity_id}
     order by pr.created_at, pr.id`)) as unknown as {
    id: string;
    project_no: string;
    state: string;
  }[];
  // The costs listed, oldest first, one more than shown to tell whether the list is cut; the
  // figures come from the order's own sums above, as the list and the totals take them. Entries
  // one transaction wrote share their time and their ids differ only at random, so the kind and
  // the amount come before the id: rows that could still swap look the same.
  const listed = (await ctx.tx.execute(sql`
    select e.id, e.type, e.amount::text as amount, e.incurred_on::text as incurred_on, e.ref_type,
           e.ref_id, e.project_id, d.dispatch_no, l.kind as charge_kind, l.note as charge_note,
           coalesce(l.reverses_id is not null, false) as reversal, w.claim_no,
           x.claim_id as expense_claim_id, x.category as expense_category
      from (select e.* from job_cost_entries e
             where e.so_id = ${order.id} and e.entity_id = ${order.entity_id}
            union all
            select e.* from projects pr
              join job_cost_entries e on e.project_id = pr.id and e.entity_id = pr.entity_id
             where pr.sales_order_id = ${order.id} and pr.entity_id = ${order.entity_id}) e
      left join stock_movements m on e.ref_type = 'stock_movement' and m.id = e.ref_id
      left join dispatches d on m.ref_type = 'dispatch' and d.id = m.ref_id
      left join project_cost_lines l on e.ref_type = 'project_cost_line' and l.id = e.ref_id
      left join warranty_claims w on e.ref_type in ('warranty_replacement', 'warranty_credit')
                                 and w.id = e.ref_id
      left join expense_lines x on e.ref_type = 'expense_line' and x.id = e.ref_id
     order by e.incurred_on, e.created_at, e.type, e.amount, e.id
     limit ${JOB_COST_SHEET_ENTRIES_MAX + 1}`)) as unknown as EntryRow[];
  const entries = listed.slice(0, JOB_COST_SHEET_ENTRIES_MAX);
  const [vouchers, engineers] = await Promise.all([
    readRevenueVouchers(ctx.tx, [order.id]),
    readEngineers(ctx.tx, [order.id]),
  ]);
  const rollup = rollupOf(
    order,
    order,
    vouchers.map((v) => signedTaxable(v).signed),
  );
  return JobCostSheetDto.parse({
    orderId: order.id,
    entityId: order.entity_id,
    soNo: order.so_no,
    state: order.state,
    confirmedAt: order.confirmed_at === null ? null : new Date(order.confirmed_at).toISOString(),
    customerName: order.customer_name,
    segment: order.segment,
    projects: projects.map((p) => ({ id: p.id, projectNo: p.project_no, state: p.state })),
    engineers: engineers.map((e) => ({ id: e.person_id, name: e.name })),
    budget:
      order.budget_amount === null || order.taken_at === null
        ? null
        : {
            amount: order.budget_amount,
            uncostedItems: order.uncosted_items ?? 0,
            takenAt: new Date(order.taken_at).toISOString(),
          },
    entries: entries.map((e) => ({
      id: e.id,
      type: e.type,
      amount: e.amount,
      incurredOn: e.incurred_on,
      source: e.ref_type,
      sourceId: e.ref_id,
      projectId: e.project_id,
      dispatchNo: e.dispatch_no,
      chargeKind: e.charge_kind,
      chargeNote: e.charge_note,
      reversal: e.reversal,
      warrantyClaimNo: e.claim_no,
      expenseClaimId: e.expense_claim_id,
      expenseCategory: e.expense_category,
    })),
    entriesCut: listed.length > JOB_COST_SHEET_ENTRIES_MAX,
    vouchers: vouchers.map((v) => ({
      id: v.id,
      kind: v.type,
      voucherNo: v.voucher_no,
      voucherDate: v.voucher_date,
      taxableValue: moneyFromPaise(signedTaxable(v).taxable),
    })),
    rollup: rollupDto(rollup),
  });
}

interface SummaryRow extends CostColumns, BudgetColumns {
  id: string;
  entity_id: number;
  segment: string | null;
}

/**
 * The period's jobs added up by company, segment or engineer, for one company (`entityId`), or for
 * every company of the request when the viewer reads at `all` scope. Each job counts once in its
 * company's and its segment's group; under engineers it counts in full under each engineer who
 * visited it (point 14 (d)), and a job no engineer visited is under `none`.
 */
export async function readJobCostSummary(
  ctx: JobCostReadContext,
  rawInput: unknown,
  at: Date = new Date(),
): Promise<JobCostSummaryDto> {
  const input = parseQueryInput(JobCostSummaryInput, rawInput, 'finance.job_costs.summary');
  const entityIds = input.entityId === undefined ? [...ctx.entityIds] : [input.entityId];
  requireJobCostReader(ctx, entityIds, input.entityId === undefined ? 'all' : 'entity');
  const period = periodOf(input, at);
  // The segment takes a look at each order's lead and projects, so only its own view asks for it.
  const segment = input.by === 'segment' ? orderSegmentSql('so') : sql`null::text`;
  const rows = (await ctx.tx.execute(sql`
    select so.id, so.entity_id, ${segment} as segment,
           b.amount::text as budget_amount, b.uncosted_items, c.*
      from sales_orders so
      left join job_budgets b on b.sales_order_id = so.id and b.entity_id = so.entity_id
      ${costsLateral('so')}
     where so.entity_id = any(${intArray(entityIds)}) and ${jobsOf(period)}`)) as unknown as SummaryRow[];
  const ids = rows.map((r) => r.id);
  const [vouchers, engineers] = await Promise.all([
    readRevenueVouchers(ctx.tx, ids),
    input.by === 'engineer' ? readEngineers(ctx.tx, ids) : Promise.resolve([]),
  ]);
  const revenue = revenueByOrder(vouchers);
  const visitors = new Map<string, string[]>();
  const names = new Map<string, string | null>();
  for (const e of engineers) {
    visitors.set(e.sales_order_id, [...(visitors.get(e.sales_order_id) ?? []), e.person_id]);
    names.set(e.person_id, e.name);
  }
  const jobs = rows.map((r) => {
    const rollup = rollupOf(r, r, revenue.get(r.id) ?? []);
    const groups =
      input.by === 'company'
        ? [String(r.entity_id)]
        : input.by === 'segment'
          ? [r.segment ?? 'none']
          : (visitors.get(r.id) ?? ['none']);
    return { rollup, groups };
  });
  const groups = rollupJobCosts(jobs).sort((a, b) =>
    a.margin === b.margin ? a.key.localeCompare(b.key) : a.margin < b.margin ? 1 : -1,
  );
  const [total] = rollupJobCosts(jobs.map((j) => ({ rollup: j.rollup, groups: ['total'] })));
  return JobCostSummaryDto.parse({
    entityId: input.entityId ?? null,
    entityIds,
    from: period.from,
    to: period.to,
    by: input.by,
    groups: groups.map((g) =>
      groupDto(g, input.by === 'engineer' ? (names.get(g.key) ?? null) : null),
    ),
    total: groupDto(total ?? emptyGroup('total'), null),
  });
}

function emptyGroup(key: string): JobCostGroup {
  const costs = Object.fromEntries(JOB_COST_TYPES.map((t) => [t, 0n])) as Record<
    JobCostType,
    bigint
  >;
  return {
    key,
    jobs: 0,
    costs,
    totalCost: 0n,
    budget: 0n,
    budgetedMaterial: 0n,
    variance: 0n,
    revenue: 0n,
    margin: 0n,
    marginShareBp: null,
    noRevenueJobs: 0,
    creditedJobs: 0,
    budgetIncompleteJobs: 0,
  };
}
