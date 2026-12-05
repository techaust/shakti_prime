import {
  AgentHomeDto,
  AgentsOverviewDto,
  CallerHomeDto,
  CashHomeDto,
  CashTotalDto,
  CreditHomeDto,
  DomainError,
  hasGrant,
  ManagerSlaDto,
  PipelineStagesDto,
  ResponseTimeDto,
  SalesBySegmentHomeDto,
  SalesHomeDto,
  SalesTotalDto,
  SegmentSalesDto,
  SegmentSchema,
  type Segment,
  type SlaFigureDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { fromPaise, moneyFromPaise, toPaise } from '../../money/paise';
import { QUOTE_EXPIRY_NOTICE_MS } from '../../notifications/push-plan';
import { istCalendarDate } from '../../numbering/financial-year';
import { remindBefore } from '../../stock/reserve';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { AGENT_DEFAULTS } from '../../ai/agent-defaults';
import { shareOf } from '../../ai/shares';
import { loadPromotionReport } from '../agents/promotion-report';
import { readAgentSpend } from '../agents/spend';
import { readAgeing } from '../finance/ageing';
import { creditStanding } from '../../sales/credit-check';
import { periodBounds, periodStartOn } from '../../sales/targets';
import { teamQueueCountsSql } from '../calls/call-queue';
import { targetActualsSql } from '../sales/targets';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The segments in the pipelines' order. */
const SEGMENTS = SegmentSchema.options;

/** The home pages are for people; an agent has none. */
function requirePerson(ctx: Ctx): void {
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'the home pages are for people, not agents');
  }
}

const idList = (ids: readonly number[]) => sql`${`{${ids.join(',')}}`}::int[]`;

/**
 * The caller's home: per company of the request, how many leads wait in their queue, how many of
 * those are due and how many first calls are late (the queue's own count, `calls.log` at own
 * scope), and the calls they logged today, counted by the database whether or not they can still
 * read the lead (`app.target_actuals()`).
 */
export async function homeCaller(ctx: Ctx, now: Date = new Date()): Promise<CallerHomeDto[]> {
  requirePerson(ctx);
  checkPermission(ctx.principal, 'calls.log', 'own');
  const me = ctx.principal.id;
  const counts = (await ctx.tx.execute(
    teamQueueCountsSql([me], ctx.entityIds, now),
  )) as unknown as { entity_id: number; waiting: number; due: number; late: number }[];
  const { from, to } = periodBounds('day', periodStartOn('day', now));
  const out: CallerHomeDto[] = [];
  for (const entityId of ctx.entityIds) {
    const [today] = (await ctx.tx.execute(
      targetActualsSql(entityId, from, to, [me]),
    )) as unknown as { calls_n: number }[];
    const c = counts.find((x) => x.entity_id === entityId);
    out.push(
      CallerHomeDto.parse({
        entityId,
        waiting: c?.waiting ?? 0,
        due: c?.due ?? 0,
        late: c?.late ?? 0,
        callsToday: today?.calls_n ?? 0,
      }),
    );
  }
  return out;
}

/**
 * The pipeline by stage per company (the General Manager's and Executive's homes): the open
 * leads in each stage of each pipeline, in the stages' order. RLS decides which leads are counted;
 * `crm.lead.read` at company scope is the reader's grant.
 */
export function pipelineByStageSql(entityIds: readonly number[]) {
  return sql`
    select o.entity_id, pl.id as pipeline_id, pl.name as pipeline_name, ps.id as stage_id,
           ps.name as stage_name, ps.position, count(*)::int as leads
      from opportunities o
      join pipeline_stages ps on ps.id = o.stage_id
      join pipelines pl on pl.id = o.pipeline_id
     where o.entity_id = any(${idList(entityIds)}) and o.state = 'open' and o.archived_at is null
     group by o.entity_id, pl.id, pl.name, ps.id, ps.name, ps.position
     order by o.entity_id, pl.name, pl.id, ps.position`;
}

export async function homePipeline(ctx: Ctx): Promise<PipelineStagesDto[]> {
  requirePerson(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  const rows = (await ctx.tx.execute(pipelineByStageSql(ctx.entityIds))) as unknown as {
    entity_id: number;
    pipeline_id: string;
    pipeline_name: string;
    stage_id: string;
    stage_name: string;
    position: number;
    leads: number;
  }[];
  const out = new Map<string, PipelineStagesDto>();
  for (const r of rows) {
    const key = `${String(r.entity_id)}|${r.pipeline_id}`;
    let pipeline = out.get(key);
    if (pipeline === undefined) {
      pipeline = {
        entityId: r.entity_id,
        pipelineId: r.pipeline_id,
        pipelineName: r.pipeline_name,
        stages: [],
      };
      out.set(key, pipeline);
    }
    pipeline.stages.push({
      stageId: r.stage_id,
      stageName: r.stage_name,
      position: r.position,
      leads: r.leads,
    });
  }
  return [...out.values()].map((p) => PipelineStagesDto.parse(p));
}

/**
 * First-call response times per company (the General Manager's home): the open leads whose
 * pipeline sets a first-contact limit that have waited past it with no call, and the leads of the
 * last 30 days whose first call came after the limit. `crm.lead.read` at company scope.
 */
export function responseTimeSql(entityIds: readonly number[], now: Date) {
  const at = now.toISOString();
  return sql`
    select e.id as entity_id,
           coalesce(s.waiting_past_limit, 0)::int as waiting_past_limit,
           coalesce(s.called_late, 0)::int as called_late,
           (select count(*)::int from pipelines p2
             where p2.first_contact_sla_minutes is not null and p2.archived_at is null
               and (p2.entity_id is null or p2.entity_id = e.id)) as pipelines_with_limit
      from unnest(${idList(entityIds)}) as e(id)
      left join lateral (
        select count(*) filter (where fc.first_call is null and o.state = 'open'
                                  and o.created_at + make_interval(mins => pl.first_contact_sla_minutes)
                                      <= ${at}::timestamptz) as waiting_past_limit,
               count(*) filter (where fc.first_call is not null
                                  and fc.first_call > o.created_at + make_interval(mins => pl.first_contact_sla_minutes)
                                  and o.created_at >= ${at}::timestamptz - interval '30 days') as called_late
          from opportunities o
          join pipelines pl on pl.id = o.pipeline_id and pl.first_contact_sla_minutes is not null
          left join lateral (select min(c.started_at) as first_call from calls c
                              where c.opportunity_id = o.id) fc on true
         where o.entity_id = e.id and o.archived_at is null
           and (o.state = 'open' or o.created_at >= ${at}::timestamptz - interval '30 days')
      ) s on true`;
}

export async function homeResponseTimes(
  ctx: Ctx,
  now: Date = new Date(),
): Promise<ResponseTimeDto[]> {
  requirePerson(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  const rows = (await ctx.tx.execute(responseTimeSql(ctx.entityIds, now))) as unknown as {
    entity_id: number;
    waiting_past_limit: number;
    called_late: number;
    pipelines_with_limit: number;
  }[];
  return ctx.entityIds.map((entityId) => {
    const r = rows.find((x) => x.entity_id === entityId);
    return ResponseTimeDto.parse({
      entityId,
      limitSet: (r?.pipelines_with_limit ?? 0) > 0,
      waitingPastLimit: r?.waiting_past_limit ?? 0,
      calledLate: r?.called_late ?? 0,
    });
  });
}

/**
 * Quotes and orders per company this month in IST (the Executive's home): quotes sent and still
 * waiting for an answer, quotes accepted this month, orders confirmed this month and their total.
 * Sales figures only, no cost or margin. `crm.lead.read` at company scope; RLS decides the rows.
 */
export function salesThisMonthSql(entityIds: readonly number[], from: Date, to: Date) {
  const f = from.toISOString();
  const t = to.toISOString();
  return sql`
    select e.id as entity_id,
           (select count(*)::int from quotes q where q.entity_id = e.id and q.state = 'sent') as quotes_sent,
           (select count(*)::int from quotes q where q.entity_id = e.id and q.state = 'accepted'
               and q.state_changed_at >= ${f}::timestamptz and q.state_changed_at < ${t}::timestamptz) as quotes_accepted,
           (select count(*)::int from sales_orders so where so.entity_id = e.id and so.state <> 'cancelled'
               and so.confirmed_at >= ${f}::timestamptz and so.confirmed_at < ${t}::timestamptz) as orders_confirmed,
           (select coalesce(sum(so.grand_total), 0)::numeric(14, 2)::text from sales_orders so
             where so.entity_id = e.id and so.state <> 'cancelled'
               and so.confirmed_at >= ${f}::timestamptz and so.confirmed_at < ${t}::timestamptz) as orders_value
      from unnest(${idList(entityIds)}) as e(id)`;
}

export async function homeSales(ctx: Ctx, now: Date = new Date()): Promise<SalesHomeDto[]> {
  requirePerson(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  const { from, to } = periodBounds('month', periodStartOn('month', now));
  const rows = (await ctx.tx.execute(salesThisMonthSql(ctx.entityIds, from, to))) as unknown as {
    entity_id: number;
    quotes_sent: number;
    quotes_accepted: number;
    orders_confirmed: number;
    orders_value: string;
  }[];
  return rows.map((r) =>
    SalesHomeDto.parse({
      entityId: r.entity_id,
      quotesSent: r.quotes_sent,
      quotesAccepted: r.quotes_accepted,
      ordersConfirmed: r.orders_confirmed,
      ordersValue: r.orders_value,
    }),
  );
}

/**
 * The group's total of the companies' sales figures (the Executive's home), which are read one
 * company at a time. The order values are added in paise, so the total is exact.
 */
export function salesGroupTotal(companies: readonly SalesHomeDto[]): SalesTotalDto {
  let quotesSent = 0;
  let quotesAccepted = 0;
  let ordersConfirmed = 0;
  let ordersValue = 0n;
  for (const c of companies) {
    quotesSent += c.quotesSent;
    quotesAccepted += c.quotesAccepted;
    ordersConfirmed += c.ordersConfirmed;
    ordersValue += toPaise(c.ordersValue);
  }
  return SalesTotalDto.parse({
    quotesSent,
    quotesAccepted,
    ordersConfirmed,
    ordersValue: moneyFromPaise(ordersValue),
  });
}

/**
 * Orders held for credit per company of the request (Accounts' home, and the General Manager's
 * service figures), with when the longest held was held: drafts only, since a cancelled order is
 * not held (DOM-5).
 */
export function heldOrdersSql(entityIds: readonly number[]) {
  return sql`
    select e.id as entity_id, h.held_orders, h.oldest_held_at
      from unnest(${idList(entityIds)}) as e(id)
      cross join lateral (
        select count(*)::int as held_orders, min(so.credit_held_at) as oldest_held_at
          from sales_orders so
         where so.entity_id = e.id and ${HELD_FOR_CREDIT}) h`;
}

/**
 * An order held for credit, over the alias `so`: shared by `heldOrdersSql` and the Chief of
 * Staff's names of the people whose orders are held (AG3), so both count the same orders.
 */
export const HELD_FOR_CREDIT = sql`so.state = 'draft' and so.credit_held_at is not null`;

/**
 * Each live dealer's credit position in each company of the request
 * (`app.dealer_credit_position()`), which `creditStanding()` reads as the confirmation does.
 */
export function dealerPositionsSql(entityIds: readonly number[]) {
  return sql`
    select e.id as entity_id,
           p.credit_limit::numeric(14, 2)::text as credit_limit, p.credit_days,
           p.outstanding::numeric(14, 2)::text as outstanding,
           p.confirmed_unpaid::numeric(14, 2)::text as confirmed_unpaid,
           p.oldest_unpaid_invoice_date::text as oldest_unpaid_invoice_date
      from unnest(${idList(entityIds)}) as e(id)
      join account_entities ae on ae.entity_id = e.id
      join accounts a on a.id = ae.account_id
      cross join lateral app.dealer_credit_position(e.id::smallint, a.id, null) p
     where a.type = 'dealer' and a.archived_at is null`;
}

/**
 * Dealer credit per company (Accounts' home): orders held for credit, dealers whose exposure is
 * over their limit, and dealers whose oldest unpaid invoice is older than their credit days today
 * in IST. Each dealer is read by `creditStanding()`, the one place the exposure and the overdue
 * test are worked out (ARCH-5), so the home counts what the confirmation would hold;
 * `sales.credit.write` at company scope, for the companies of the request.
 */
export async function homeCredit(ctx: Ctx, now: Date = new Date()): Promise<CreditHomeDto[]> {
  requirePerson(ctx);
  checkPermission(ctx.principal, 'sales.credit.write', 'entity');
  const held = (await ctx.tx.execute(heldOrdersSql(ctx.entityIds))) as unknown as {
    entity_id: number;
    held_orders: number;
  }[];
  const positions = (await ctx.tx.execute(dealerPositionsSql(ctx.entityIds))) as unknown as {
    entity_id: number;
    credit_limit: string | null;
    credit_days: number | null;
    outstanding: string;
    confirmed_unpaid: string;
    oldest_unpaid_invoice_date: string | null;
  }[];
  return held.map((r) => {
    let overLimit = 0;
    let overdue = 0;
    for (const p of positions) {
      if (p.entity_id !== r.entity_id) continue;
      const standing = creditStanding(
        {
          creditLimit: p.credit_limit,
          creditDays: p.credit_days,
          outstanding: p.outstanding,
          confirmedUnpaid: p.confirmed_unpaid,
          oldestUnpaidInvoiceDate: p.oldest_unpaid_invoice_date,
        },
        '0.00',
        now,
      );
      if (standing.overLimit) overLimit += 1;
      if (standing.overdue) overdue += 1;
    }
    return CreditHomeDto.parse({
      entityId: r.entity_id,
      heldOrders: r.held_orders,
      dealersOverLimit: overLimit,
      overdueInvoices: overdue,
    });
  });
}

// RP1a: the Executive's sales by segment, cash and collections, and agents; the General
// Manager's service figures (docs/03-roadmap-appendix/phase6.md §5, PRD RPT-01).

/**
 * Orders confirmed this month in IST per company and segment (the Executive's home): the segment
 * of the order's lead's pipeline, and `dealer_wholesale` for a dealer's order with no lead. Never
 * cancelled orders; sales figures only, no cost or margin. RLS decides the orders.
 */
export function salesBySegmentSql(entityIds: readonly number[], from: Date, to: Date) {
  return sql`
    select so.entity_id,
           case when so.opportunity_id is null then 'dealer_wholesale' else pl.segment end as segment,
           count(*)::int as orders,
           coalesce(sum(so.grand_total), 0)::numeric(14, 2)::text as orders_value
      from sales_orders so
      left join opportunities o on o.id = so.opportunity_id and o.entity_id = so.entity_id
      left join pipelines pl on pl.id = o.pipeline_id
     where so.entity_id = any(${idList(entityIds)}) and so.state <> 'cancelled'
       and so.confirmed_at >= ${from.toISOString()}::timestamptz
       and so.confirmed_at < ${to.toISOString()}::timestamptz
     group by 1, 2`;
}

/**
 * Sales by company and segment this month (the Executive's home), read as `homeSales` reads the
 * orders: `crm.lead.read` at company scope. One entry per company, its segments in the list's
 * order; a segment with no order is left out.
 */
export async function homeSalesBySegment(
  ctx: Ctx,
  now: Date = new Date(),
): Promise<SalesBySegmentHomeDto[]> {
  requirePerson(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  const { from, to } = periodBounds('month', periodStartOn('month', now));
  const rows = (await ctx.tx.execute(salesBySegmentSql(ctx.entityIds, from, to))) as unknown as {
    entity_id: number;
    segment: Segment | null;
    orders: number;
    orders_value: string;
  }[];
  return ctx.entityIds.map((entityId) =>
    SalesBySegmentHomeDto.parse({
      entityId,
      segments: SEGMENTS.flatMap((segment) => {
        const r = rows.find((x) => x.entity_id === entityId && x.segment === segment);
        return r === undefined ? [] : [{ segment, orders: r.orders, ordersValue: r.orders_value }];
      }),
    }),
  );
}

/** The group's sales per segment, the companies' values added in paise so the total is exact. */
export function salesBySegmentGroupTotal(
  companies: readonly SalesBySegmentHomeDto[],
): SegmentSalesDto[] {
  return SEGMENTS.flatMap((segment) => {
    let orders = 0;
    let value = 0n;
    for (const c of companies) {
      for (const s of c.segments) {
        if (s.segment !== segment) continue;
        orders += s.orders;
        value += toPaise(s.ordersValue);
      }
    }
    return orders === 0
      ? []
      : [SegmentSalesDto.parse({ segment, orders, ordersValue: moneyFromPaise(value) })];
  });
}

/**
 * The money received this month in India per company (TC3's part): the Tally receipts linked to
 * the company's orders (`payments`, `tally_receipt`), by their voucher dates, a receipt's undoing
 * (its negative row, dated as the receipt) taken off. A credit note pays a milestone but brings in
 * no money, so it is left out. Read under `payments_read` (`finance.read` over the order).
 */
export function receivedThisMonthSql(entityIds: readonly number[], now: Date) {
  const monthStart = `${istCalendarDate(now).slice(0, 8)}01`;
  const [year = 0, month = 1] = monthStart.split('-').map(Number);
  const next = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  return receivedBetweenSql(entityIds, monthStart, next);
}

/**
 * The money received per company from `from` up to the day before `to` (calendar dates in
 * India), as `receivedThisMonthSql` counts it, with the receipts counted: this month's figure, and
 * the Chief of Staff's last seven days (AG3).
 */
export function receivedBetweenSql(entityIds: readonly number[], from: string, to: string) {
  return sql`
    select p.entity_id, coalesce(sum(p.amount), 0)::numeric(14, 2)::text as received,
           count(*) filter (where p.amount > 0)::int as receipts
      from payments p
     where p.entity_id = any(${idList(entityIds)}) and p.source = 'tally_receipt'
       and p.paid_on >= ${from}::date
       and p.paid_on < ${to}::date
     group by p.entity_id`;
}

/**
 * Cash and collections per company (the Executive's home): what is still to come in today and
 * the part past the ageing's last bucket, from the ageing view's own totals (`readAgeing`, FN3,
 * under the viewer's `finance.read`), so the home and `/finance/ageing` never disagree; and the
 * money received this month (`receivedThisMonthSql`, TC3).
 */
export async function homeCash(ctx: Ctx, now: Date = new Date()): Promise<CashHomeDto[]> {
  requirePerson(ctx);
  const out: CashHomeDto[] = [];
  for (const entityId of ctx.entityIds) {
    const ageing = await readAgeing(ctx, { entityId }, now);
    out.push(
      CashHomeDto.parse({
        entityId,
        outstanding: ageing.totals.total,
        beyond: ageing.totals.beyond,
        beyondDays: ageing.bucketDays[2],
        receivedThisMonth: '0.00',
      }),
    );
  }
  const received = (await ctx.tx.execute(receivedThisMonthSql(ctx.entityIds, now))) as unknown as {
    entity_id: number;
    received: string;
  }[];
  return out.map((c) => ({
    ...c,
    receivedThisMonth: received.find((r) => r.entity_id === c.entityId)?.received ?? '0.00',
  }));
}

/** The group's cash figures, added in paise. */
export function cashGroupTotal(companies: readonly CashHomeDto[]): CashTotalDto {
  let outstanding = 0n;
  let beyond = 0n;
  let received = 0n;
  for (const c of companies) {
    outstanding += toPaise(c.outstanding);
    beyond += toPaise(c.beyond);
    received += toPaise(c.receivedThisMonth);
  }
  return CashTotalDto.parse({
    outstanding: moneyFromPaise(outstanding),
    beyond: moneyFromPaise(beyond),
    beyondDays: WORKSHOP_DEFAULTS.finance.ageingBucketDays[2],
    receivedThisMonth: fromPaise(received),
  });
}

/**
 * Agents this month per company (the Executive's home): each agent's runs and its AI spend today
 * and this month, as Integration health reads them (`readAgentSpend`), under the agent controls'
 * row security: the viewer pauses agents or sets their autonomy for the company. AU1's part: each
 * agent's suggestions people decided in the promotion window, those approved as proposed and that
 * share, added up over its action types from the promotion report (`loadPromotionReport`, called
 * per company); null where the report does not open for the viewer (it asks an agent control for
 * every company).
 */
export async function homeAgents(ctx: Ctx, now: Date = new Date()): Promise<AgentHomeDto[]> {
  requirePerson(ctx);
  const perms = ctx.principal.permissions;
  if (
    !hasGrant(perms, 'agents.autonomy.write', 'entity') &&
    !hasGrant(perms, 'agents.killswitch', 'entity')
  ) {
    throw new DomainError('forbidden', 'the agent controls are required', {
      permission: 'agents.killswitch',
      scope: 'entity',
    });
  }
  const spend = await readAgentSpend(ctx, now);
  const reports =
    hasGrant(perms, 'agents.killswitch', 'all') || hasGrant(perms, 'agents.autonomy.write', 'all')
      ? await Promise.all(
          ctx.entityIds.map((entityId) => loadPromotionReport(ctx, { entityId }, { now })),
        )
      : null;
  return spend.byAgent.map((a) => {
    const rows =
      reports
        ?.find((r) => r.entityId === a.entityId)
        ?.rows.filter((r) => r.agent === `agent:${a.agent}`) ?? null;
    const decided = rows?.reduce((n, r) => n + r.decided, 0) ?? null;
    const unedited = rows?.reduce((n, r) => n + r.unedited, 0) ?? null;
    return AgentHomeDto.parse({
      entityId: a.entityId,
      agent: a.agent,
      runsMonthToDate: a.runsMonthToDate,
      spendToday: a.today,
      spendMonthToDate: a.monthToDate,
      decided,
      unedited,
      uneditedShare: decided === null || unedited === null ? null : shareOf(unedited, decided),
    });
  });
}

/** Every company's agents and the group's spend today and this month, added in paise. */
export function agentsOverview(agents: readonly AgentHomeDto[]): AgentsOverviewDto {
  let today = 0n;
  let month = 0n;
  for (const a of agents) {
    today += toPaise(a.spendToday);
    month += toPaise(a.spendMonthToDate);
  }
  return AgentsOverviewDto.parse({
    agents,
    decisionDays: AGENT_DEFAULTS.promotion.windowDays,
    spendToday: moneyFromPaise(today),
    spendMonthToDate: moneyFromPaise(month),
  });
}

/**
 * A quote lapsing within the expiry notice's window (`QUOTE_EXPIRY_NOTICE_MS`), over the alias
 * `q`: shared by the General Manager's figure and the Chief of Staff's names (AG3).
 */
export function quoteLapsingWhere(now: Date) {
  return sql`q.state in ('draft', 'sent')
         and q.valid_until > ${now.toISOString()}::timestamptz
         and q.valid_until <= ${new Date(now.getTime() + QUOTE_EXPIRY_NOTICE_MS).toISOString()}::timestamptz`;
}

/** The quotes lapsing per company, with the first to lapse (`n`, `at`). */
export function quotesLapsingSql(entityIds: readonly number[], now: Date) {
  return sql`
      select q.entity_id, count(*)::int as n, min(q.valid_until) as at
        from quotes q
       where q.entity_id = any(${idList(entityIds)}) and ${quoteLapsingWhere(now)}
       group by q.entity_id`;
}

/**
 * The Tally vouchers waiting in the review queue per company, with when the oldest began to wait
 * (`n`, `at`): TC3's `unlinked_vouchers`, read under `finance.read`.
 */
export function vouchersWaitingSql(entityIds: readonly number[]) {
  return sql`
      select v.entity_id, count(*)::int as n, min(v.state_changed_at) as at
        from unlinked_vouchers v
       where v.entity_id = any(${idList(entityIds)})
       group by v.entity_id`;
}

interface SlaRow {
  entity_id: number;
  n: number;
  at: Date | string | null;
}

const slaOf = (rows: readonly SlaRow[] | null, entityId: number): SlaFigureDto | null => {
  if (rows === null) return null;
  const r = rows.find((x) => x.entity_id === entityId);
  return {
    count: r?.n ?? 0,
    at: r?.at === null || r?.at === undefined ? null : new Date(r.at).toISOString(),
  };
};

/**
 * The General Manager's service figures per company (docs/runs/phase6/rp1a-reports.md point 7):
 * only limits that already exist, each a count with the oldest (or the first to lapse), and each
 * only where the viewer's grants read it (null otherwise). RLS decides the rows.
 * - callbacks due now: open callbacks whose time has come (`calls.log`, the calling queue's);
 * - orders held for credit (`heldOrdersSql`, with the lead's or customer's grant);
 * - quotes lapsing within the expiry notice's window (`QUOTE_EXPIRY_NOTICE_MS`);
 * - reservations lapsing within `WORKSHOP_DEFAULTS.stock.reservationReminderDays`;
 * - purchase orders past their expected date by `WORKSHOP_DEFAULTS.procurement.overdueAfterDays`;
 * - (D2) dispatches ready above the e-way bill threshold with no e-way bill recorded, the oldest by
 *   when it became ready: `app.dispatch_needs_eway()` answers yes or no without the value (a
 *   transfer's is a cost), for whoever reads the dispatches by their stock or dispatches them;
 * - (TC3) the Tally vouchers waiting in the review queue (`unlinked_vouchers`: unmatched, or gone
 *   from Tally and not yet undone), the oldest by when it began to wait, for a holder of
 *   `finance.read` for the company, under whose rights the view reads the Tally mirror (a purchase
 *   only with `procurement.rate.read`). A count and a date, never an amount.
 */
export async function homeSlas(ctx: Ctx, now: Date = new Date()): Promise<ManagerSlaDto[]> {
  requirePerson(ctx);
  const perms = ctx.principal.permissions;
  const ids = idList(ctx.entityIds);
  const at = now.toISOString();
  const run = async (allowed: boolean, query: ReturnType<typeof sql>) =>
    allowed ? ((await ctx.tx.execute(query)) as unknown as SlaRow[]) : null;
  const leads = hasGrant(perms, 'crm.lead.read', 'own');
  const stock = hasGrant(perms, 'inventory.stock.read', 'entity');
  const purchasing = stock || hasGrant(perms, 'procurement.po.write', 'entity');
  const callbacks = await run(
    hasGrant(perms, 'calls.log', 'own') && leads,
    sql`
      select t.entity_id, count(*)::int as n, min(t.due_at) as at
        from tasks t
       where t.entity_id = any(${ids}) and t.state = 'open' and t.kind = 'callback'
         and t.due_at <= ${at}::timestamptz
       group by t.entity_id`,
  );
  const held = await run(
    leads || hasGrant(perms, 'crm.account.read', 'own'),
    sql`select h.entity_id, h.held_orders as n, h.oldest_held_at as at
          from (${heldOrdersSql(ctx.entityIds)}) h`,
  );
  const quotes = await run(leads, quotesLapsingSql(ctx.entityIds, now));
  const reservations = await run(
    stock,
    sql`
      select r.entity_id, count(*)::int as n, min(r.expires_at) as at
        from reservations r
       where r.entity_id = any(${ids}) and r.state = 'active'
         and r.expires_at > ${at}::timestamptz
         and r.expires_at <= ${remindBefore(now).toISOString()}::timestamptz
       group by r.entity_id`,
  );
  // Overdue from the start of the day after the expected date plus the workshop's days, in India
  // (`purchaseOrderOverdue()`).
  const overdueSince = sql`((p.expected_at + ${WORKSHOP_DEFAULTS.procurement.overdueAfterDays}::int + 1)::timestamp at time zone 'Asia/Kolkata')`;
  const orders = await run(
    purchasing,
    sql`
      select p.entity_id, count(*)::int as n, min(${overdueSince}) as at
        from purchase_orders p
       where p.entity_id = any(${ids}) and p.state in ('approved', 'sent', 'partially_received')
         and p.expected_at is not null
         and p.expected_at + ${WORKSHOP_DEFAULTS.procurement.overdueAfterDays}::int < ${istCalendarDate(now)}::date
       group by p.entity_id`,
  );
  const eway = await run(
    stock || hasGrant(perms, 'inventory.dispatch.write', 'entity'),
    sql`
      select d.entity_id, count(*)::int as n, min(d.state_changed_at) as at
        from dispatches d
       where d.entity_id = any(${ids}) and d.state = 'ready'
         and not exists (select 1 from eway_bills e where e.dispatch_id = d.id)
         and app.dispatch_needs_eway(d.id)
       group by d.entity_id`,
  );
  const vouchers = await run(
    hasGrant(perms, 'finance.read', 'entity'),
    vouchersWaitingSql(ctx.entityIds),
  );
  return ctx.entityIds.map((entityId) =>
    ManagerSlaDto.parse({
      entityId,
      callbacksDue: slaOf(callbacks, entityId),
      ordersHeld: slaOf(held, entityId),
      quotesLapsing: slaOf(quotes, entityId),
      reservationsLapsing: slaOf(reservations, entityId),
      purchaseOrdersOverdue: slaOf(orders, entityId),
      ewayBillsMissing: slaOf(eway, entityId),
      vouchersUnlinked: slaOf(vouchers, entityId),
    }),
  );
}
