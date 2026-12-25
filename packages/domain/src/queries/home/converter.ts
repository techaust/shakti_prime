import { HomeQuotesTodayDto, type HomeWaitingDto } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { OPEN_PAYMENT } from '../finance/open-payments';
import { leadWords } from './calls';
import { lane, MARK, readLane, type LaneRow } from './lanes';
import {
  at,
  byId,
  homeToday,
  isoOf,
  oneCompany,
  readSet,
  waiting,
  waitingPage,
  waitingParts,
  type HomeCtx,
} from './waiting';

// The Lead Converter's part of Home's day: the leads handed to them, the quotes of their leads and
// the payments late on their orders. Each line is the person's own, whatever wider rights they hold.

/**
 * The person's open leads handed over and not yet called by them: the hand-over's lock still runs
 * (`locked_until`) and no call on the lead is theirs, by when the lock ends.
 */
const handedOverSql = (entityId: number, personId: string, now: Date): SQL => sql`
  select o.id, o.locked_until as at from opportunities o
   where o.entity_id = ${entityId} and o.owner_id = ${personId}::uuid and o.state = 'open'
     and o.archived_at is null and o.locked_until > ${at(now)}
     and not exists (select 1 from calls c
                      where c.opportunity_id = o.id and c.caller_id = ${personId}::uuid)`;

export async function homeLeadsHandedOver(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.leads_handed_over');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const set = await readSet(ctx, handedOverSql(entityId, ctx.principal.id, now), page);
  const words = await leadWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  return waiting(
    'leads_handed_over',
    entityId,
    set,
    (r) => ({
      name: words.get(r.id)?.name ?? null,
      place: words.get(r.id)?.place ?? null,
      accountId: words.get(r.id)?.account_id ?? null,
    }),
    { time: 'until' },
  );
}

/** The quotes of the person's own leads, over the alias `q`. */
const quotesOf = (entityId: number, personId: string): SQL => sql`
  from quotes q
  join opportunities o on o.id = q.opportunity_id and o.owner_id = ${personId}::uuid
                      and o.archived_at is null
 where q.entity_id = ${entityId}`;

/** Quotes not yet answered whose last day is today in India and that still hold. */
const endsToday = (now: Date): SQL => sql`q.state in ('draft', 'sent')
   and q.valid_until > ${at(now)} and q.valid_until < ${at(homeToday(now).to)}`;

const quotesTodaySql = (entityId: number, personId: string, now: Date): SQL => sql`
  select q.id, q.valid_until as at ${quotesOf(entityId, personId)} and ${endsToday(now)}`;

/** Sent quotes with no answer that hold past today, by when each was sent. */
const quotesUnansweredSql = (entityId: number, personId: string, now: Date): SQL => sql`
  select q.id, coalesce(q.sent_at, q.created_at) as at ${quotesOf(entityId, personId)}
     and q.state = 'sent' and q.valid_until >= ${at(homeToday(now).to)}`;

interface QuoteWords {
  id: string;
  number: string;
  name: string | null;
  place: string | null;
  amount: string;
}

async function quoteWords(ctx: HomeCtx, ids: readonly string[]) {
  const rows = await byId<QuoteWords>(
    ctx,
    ids,
    (list) => sql`
      select q.id, q.quote_no as number, a.name, cs.village as place,
             q.grand_total::numeric(14, 2)::text as amount
        from quotes q
        left join accounts a on a.id = q.account_id
        left join customer_sites cs on cs.id = q.site_id
       where q.id = any(${list})`,
  );
  return ({ id }: { id: string }) => {
    const w = rows.get(id);
    return {
      number: w?.number ?? null,
      name: w?.name ?? null,
      place: w?.place ?? null,
      amount: w?.amount ?? null,
    };
  };
}

/** The quotes of the person's own leads that end today, on the line and as a waiting line. */
export async function homeQuotesToday(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeQuotesTodayDto> {
  const page = waitingPage(rawInput, 'home.quotes_today');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const ending = quotesTodaySql(entityId, ctx.principal.id, now);
  const day = await readLane<LaneRow>(
    ctx,
    sql`select e.id, e.at as starts_at, false as done from (${ending}) e`,
  );
  const set = await readSet(ctx, ending, page);
  const words = await quoteWords(ctx, [
    ...new Set([...day.rows.map((r) => r.id), ...set.rows.map((r) => r.id)]),
  ]);
  return HomeQuotesTodayDto.parse({
    entityId,
    lane: lane(
      'quotes',
      entityId,
      day.rows.map((r) => {
        const { number, name, place } = words(r);
        return {
          ...MARK,
          id: r.id,
          opens: r.id,
          startsAt: isoOf(r.starts_at),
          tone: 'to_come' as const,
          number,
          name,
          place,
        };
      }),
      day.total,
    ),
    waiting: waitingParts('quotes_lapsing_today', entityId, set, words, { time: 'until' }),
  });
}

/** The person's sent quotes still waiting for an answer; those that end today are the other line. */
export async function homeQuotesUnanswered(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.quotes_unanswered');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  const set = await readSet(ctx, quotesUnansweredSql(entityId, ctx.principal.id, now), page);
  const words = await quoteWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  return waiting('quotes_unanswered', entityId, set, words);
}

/**
 * The person's own orders with a payment past its due date (the ageing view's open payments,
 * `readAgeing`): the orders of their leads, and those of the dealers they look after; what is late
 * of each, by the end of its earliest due date.
 */
const paymentsLateSql = (entityId: number, personId: string, day: string): SQL => sql`
  select so.id, (min(m.due_on) + 1)::timestamp at time zone 'Asia/Kolkata' as at,
         sum(m.amount - m.paid_amount)::numeric(14, 2)::text as owed,
         ${day}::date - min(m.due_on) as days
    from payment_milestones m
    join sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
   where m.entity_id = ${entityId} and ${OPEN_PAYMENT} and m.due_on < ${day}::date
     and case when so.opportunity_id is not null
              then exists (select 1 from opportunities o
                            where o.id = so.opportunity_id and o.owner_id = ${personId}::uuid)
              else exists (select 1 from account_entities ae
                            where ae.account_id = so.account_id and ae.entity_id = so.entity_id
                              and ae.owner_id = ${personId}::uuid) end
   group by so.id`;

export async function homeOrdersPaymentLate(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.orders_payment_late');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'finance.read', 'own');
  const set = await readSet<{ id: string; at: Date | string; owed: string; days: number }>(
    ctx,
    paymentsLateSql(entityId, ctx.principal.id, homeToday(now).day),
    page,
  );
  const words = await orderWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  return waiting('orders_payment_late', entityId, set, (r) => ({
    ...words(r),
    amount: r.owed,
    days: r.days,
  }));
}

/** Orders' printed numbers, customers and villages, for a reader of the orders. */
export async function orderWords(ctx: HomeCtx, ids: readonly string[]) {
  const rows = await byId<Omit<QuoteWords, 'amount'>>(
    ctx,
    ids,
    (list) => sql`
      select so.id, so.so_no as number, a.name, cs.village as place
        from sales_orders so
        left join accounts a on a.id = so.account_id
        left join customer_sites cs on cs.id = so.site_id
       where so.id = any(${list})`,
  );
  return ({ id }: { id: string }) => {
    const w = rows.get(id);
    return { number: w?.number ?? null, name: w?.name ?? null, place: w?.place ?? null };
  };
}
