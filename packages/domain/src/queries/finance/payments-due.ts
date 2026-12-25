import {
  CUSTOMER_DUE_REMINDERS_MAX,
  CustomerDuesDto,
  CustomerReachDto,
  DomainError,
  hasGrant,
  IdSchema,
  ListPaymentsDueInput,
  MoneySchema,
  PAYMENTS_DUE_VIEWS,
  PaymentsDuePageDto,
  ReadCustomerDuesInput,
  ReadCustomerReachInput,
  type AgeingAmountsDto,
  type PaymentsDueSumDto,
  type PaymentsDueView,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission, isAgent } from '../../command/run-command';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { callOptOutSql } from '../calls/consent';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern, phoneDigits } from '../search-text';
import { OPEN_PAYMENT } from './open-payments';

/**
 * Payments due as a list a person works from, and what one customer owes
 * (docs/runs/phase7/vs-money.md points 3 and 4). Read under the viewer's own `finance.read`, as
 * the ageing view is: a Lead Converter their own orders, a Sales Lead their team's; a customer's
 * name only where the viewer reads the customer. The ageing view stays the download.
 */

type Ctx = Pick<RequestContext, 'tx' | 'entityIds' | 'principal'>;

function requireReader(ctx: Ctx, entityId: number): void {
  if (!hasGrant(ctx.principal.permissions, 'finance.read', 'own')) {
    throw new DomainError('forbidden', 'finance.read is required');
  }
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** The village of a customer's first site, as the customers list shows it (lateral `s`). */
const villageLateral = (accountId: SQL) => sql`left join lateral (
        select cs.village from customer_sites cs
         where cs.account_id = ${accountId} and cs.archived_at is null
         order by cs.created_at, cs.id
         limit 1) s on true`;

const OldestCursor = z.object({ due: z.iso.date(), id: IdSchema }).strict();
const LargestCursor = z.object({ owed: MoneySchema, id: IdSchema }).strict();

interface DueRow {
  accountId: string;
  name: string | null;
  type: string | null;
  village: string | null;
  dealer: boolean;
  owed: string;
  oldestDueOn: string;
  daysLate: number;
  orders: number;
  orderId: string;
  soNo: string;
  lastReminderOn: string | null;
}

interface DuePage {
  totals: AgeingAmountsDto;
  late: PaymentsDueSumDto;
  views: Record<PaymentsDueView, PaymentsDueSumDto>;
  rows: DueRow[];
}

/**
 * `/finance/ageing`: a page of one company's customers who owe today in India, by their oldest
 * payment or by what they owe, with each tab's count and sum under the search and the filters, and
 * what everyone the viewer reads owes by age whatever the search. `q` finds a customer's name, a
 * contact's name, a village, the last digits of a phone or an order's number, among the customers
 * who owe, so none is left out as a search of every customer's names may do. All of it is one
 * statement, so the counts, the sums and the rows are of one moment; what a row shows beside its
 * sums is looked up for the page's rows alone. `at` is the clock.
 */
export async function listPaymentsDue(
  ctx: Ctx,
  raw: unknown,
  at: Date = new Date(),
): Promise<PaymentsDuePageDto> {
  const input = parseQueryInput(ListPaymentsDueInput, raw, 'finance.payments_due.list');
  requireReader(ctx, input.entityId);
  const asOf = istCalendarDate(at);
  const [b1, b2, b3] = WORKSHOP_DEFAULTS.finance.ageingBucketDays;

  const kind =
    input.kind === 'dealer'
      ? sql`where o.dealer`
      : input.kind === 'customer'
        ? sql`where not o.dealer`
        : sql``;
  const pattern = input.q === undefined ? null : containsPattern(input.q);
  const digits = input.q === undefined ? undefined : phoneDigits(input.q);
  // Digits are part of a phone or of an order's number; anything else may be a name or a village.
  const byCustomer =
    digits === undefined
      ? sql`exists (select 1 from accounts a where a.id = p.account_id and a.name ilike ${pattern})
          or exists (select 1 from customer_sites cs
                      where cs.account_id = p.account_id and cs.archived_at is null
                        and cs.village ilike ${pattern})
          or exists (select 1 from account_contacts ac join contacts c on c.id = ac.contact_id
                      where ac.account_id = p.account_id and c.name ilike ${pattern})`
      : sql`exists (select 1 from account_contacts ac
                      join contact_phones ph on ph.contact_id = ac.contact_id
                     where ac.account_id = p.account_id
                       and right(ph.e164, ${digits.length}::int) = ${digits})`;
  const search = pattern === null ? sql`` : sql`where p.number_found or ${byCustomer}`;

  const inView: Record<PaymentsDueView, SQL> = {
    long_late: sql`f.days > ${b1}`,
    newly_late: sql`f.days between 1 and ${b1}`,
    all: sql`true`,
  };
  const oldestFirst = input.sort === 'oldest';
  const order = oldestFirst ? sql`f.oldest_due_on, f.account_id` : sql`f.owed desc, f.account_id`;
  let after = sql``;
  if (input.cursor !== undefined && oldestFirst) {
    const c = decodeCursor(OldestCursor, input.cursor);
    after = sql`and (f.oldest_due_on, f.account_id) > (${c.due}::date, ${c.id}::uuid)`;
  } else if (input.cursor !== undefined) {
    const c = decodeCursor(LargestCursor, input.cursor);
    after = sql`and (-f.owed, f.account_id) > (-${c.owed}::numeric, ${c.id}::uuid)`;
  }

  const owedIn = (days: SQL) =>
    sql`coalesce(sum(o.owed) filter (where ${days}), 0)::numeric(14, 2)::text`;
  const views = sql.join(
    PAYMENTS_DUE_VIEWS.map(
      (v) => sql`${v}::text, jsonb_build_object(
               'customers', count(*) filter (where ${inView[v]}),
               'owed', coalesce(sum(f.owed) filter (where ${inView[v]}), 0)::numeric(14, 2)::text)`,
    ),
    sql`, `,
  );
  const [found] = (await ctx.tx.execute(sql`
    with open as (
      select so.account_id, so.account_type = 'dealer' as dealer, so.id as order_id, so.so_no,
             m.id as payment_id, m.due_on, m.amount - m.paid_amount as owed,
             ${asOf}::date - m.due_on as days
        from payment_milestones m
        join sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
       where m.entity_id = ${input.entityId}
         and ${OPEN_PAYMENT}),
    per_account as (
      select o.account_id, bool_or(o.dealer) as dealer, sum(o.owed)::numeric(14, 2) as owed,
             min(o.due_on) as oldest_due_on, count(distinct o.order_id)::int as orders,
             min(o.order_id::text) as order_id, min(o.so_no) as so_no,
             array_agg(o.payment_id) as payments,
             ${pattern === null ? sql`false` : sql`bool_or(o.so_no ilike ${pattern})`} as number_found
        from open o ${kind}
       group by o.account_id),
    found as (
      select p.*, ${asOf}::date - p.oldest_due_on as days
        from per_account p ${search}),
    page as (
      select f.*, row_number() over (order by ${order}) as place
        from found f
       where ${inView[input.view]} ${after}
       order by ${order}
       limit ${input.limit + 1}),
    shown as (
      select p.place, jsonb_build_object(
               'accountId', p.account_id, 'name', a.name, 'type', a.type, 'village', s.village,
               'dealer', p.dealer, 'owed', p.owed::text, 'oldestDueOn', p.oldest_due_on,
               'daysLate', greatest(p.days, 0), 'orders', p.orders, 'orderId', p.order_id,
               'soNo', p.so_no,
               'lastReminderOn', (select max(r.reminded_on) from payment_reminders r
                                   where r.payment_milestone_id = any (p.payments))) as row
        from page p
        left join accounts a on a.id = p.account_id
        ${villageLateral(sql`p.account_id`)})
    select jsonb_build_object(
             'first', ${owedIn(sql`o.days <= ${b1}`)},
             'second', ${owedIn(sql`o.days > ${b1} and o.days <= ${b2}`)},
             'third', ${owedIn(sql`o.days > ${b2} and o.days <= ${b3}`)},
             'beyond', ${owedIn(sql`o.days > ${b3}`)},
             'total', ${owedIn(sql`true`)}) as totals,
           jsonb_build_object(
             'customers', count(distinct o.account_id) filter (where o.days > 0),
             'owed', ${owedIn(sql`o.days > 0`)}) as late,
           (select jsonb_build_object(${views}) from found f) as views,
           (select coalesce(jsonb_agg(s.row order by s.place), '[]'::jsonb) from shown s) as rows
      from open o`)) as unknown as DuePage[];
  if (found === undefined) throw new DomainError('internal', 'the payments due were not read');
  const page = found.rows.slice(0, input.limit);
  const last = page.at(-1);
  return PaymentsDuePageDto.parse({
    entityId: input.entityId,
    kind: input.kind,
    view: input.view,
    sort: input.sort,
    asOf,
    bucketDays: [b1, b2, b3],
    totals: found.totals,
    late: found.late,
    views: found.views,
    items: page.map(({ orderId, soNo, ...row }) => ({
      ...row,
      order: row.orders === 1 ? { id: orderId, soNo } : null,
    })),
    nextCursor:
      found.rows.length > input.limit && last !== undefined
        ? encodeCursor(
            oldestFirst
              ? { due: last.oldestDueOn, id: last.accountId }
              : { owed: last.owed, id: last.accountId },
          )
        : null,
  });
}

interface CustomerRow {
  name: string | null;
  type: string | null;
  village: string | null;
}

interface OwedPaymentRow {
  id: string;
  label: string;
  amount: string;
  owed: string;
  due_on: string;
  days_late: number;
  order_id: string;
  so_no: string;
  sold_by: string | null;
}

const addMoney = (sums: readonly string[]): string =>
  moneyFromPaise(sums.reduce((total, s) => total + toPaise(s), 0n));

/**
 * `/finance/ageing/[accountId]`: what one customer owes one company today in India: the orders
 * with something owed, the oldest payment first, and the reminders sent for those payments, newest
 * first. A customer none of whose payments here the viewer reads (a colleague's, another
 * company's) is not there; one who has paid everything since is, owing nothing. `at` is the clock.
 */
export async function readCustomerDues(
  ctx: Ctx,
  raw: unknown,
  at: Date = new Date(),
): Promise<CustomerDuesDto> {
  const input = parseQueryInput(ReadCustomerDuesInput, raw, 'finance.payments_due.customer');
  requireReader(ctx, input.entityId);
  const asOf = istCalendarDate(at);
  const ofCustomer = sql`so.account_id = ${input.accountId}::uuid and so.entity_id = ${input.entityId}`;
  const [customer] = (await ctx.tx.execute(sql`
    select a.name, a.type, s.village
      from (select so.account_id from sales_orders so
              join payment_milestones m on m.sales_order_id = so.id and m.entity_id = so.entity_id
             where ${ofCustomer}
             limit 1) x
      left join accounts a on a.id = x.account_id
      ${villageLateral(sql`x.account_id`)}`)) as unknown as CustomerRow[];
  if (customer === undefined) {
    throw new DomainError('not_found', `customer ${input.accountId} owes nothing readable`, {
      reason: 'account_missing',
    });
  }
  const payments = (await ctx.tx.execute(sql`
    select m.id, m.label, m.amount::text as amount,
           (m.amount - m.paid_amount)::numeric(14, 2)::text as owed, m.due_on::text as due_on,
           greatest(${asOf}::date - m.due_on, 0) as days_late, so.id as order_id, so.so_no,
           seller.display_name as sold_by
      from sales_orders so
      join payment_milestones m on m.sales_order_id = so.id and m.entity_id = so.entity_id
      left join principals seller on seller.id = so.confirmed_by
     where ${ofCustomer} and ${OPEN_PAYMENT}
     order by m.due_on, so.so_no, m.seq`)) as unknown as OwedPaymentRow[];
  const reminders =
    payments.length === 0
      ? []
      : await ctx.tx.execute(sql`
          select r.id, r.sales_order_id as "orderId", so.so_no as "soNo", m.label,
                 r.reminded_on::text as "remindedOn", r.days_after_due as "daysAfterDue",
                 r.amount_due::text as "amountDue", r.with_upi as "withUpi"
            from payment_reminders r
            join payment_milestones m on m.id = r.payment_milestone_id
            join sales_orders so on so.id = r.sales_order_id
           where r.payment_milestone_id = any (${`{${payments.map((p) => p.id).join(',')}}`}::uuid[])
           order by r.reminded_on desc, r.id desc
           limit ${CUSTOMER_DUE_REMINDERS_MAX}`);

  // The payments come oldest first, so the orders do too.
  const orders = new Map<string, OwedPaymentRow[]>();
  for (const p of payments) orders.set(p.order_id, [...(orders.get(p.order_id) ?? []), p]);
  const lastReminderDay = Math.max(...WORKSHOP_DEFAULTS.finance.reminderDays);
  return CustomerDuesDto.parse({
    entityId: input.entityId,
    accountId: input.accountId,
    ...customer,
    asOf,
    owed: addMoney(payments.map((p) => p.owed)),
    oldestDueOn: payments[0]?.due_on ?? null,
    daysLate: payments[0]?.days_late ?? 0,
    orders: [...orders].map(([id, own]) => ({
      id,
      soNo: own[0]?.so_no,
      soldByName: own[0]?.sold_by ?? null,
      owed: addMoney(own.map((p) => p.owed)),
      payments: own.map((p) => ({
        id: p.id,
        label: p.label,
        amount: p.amount,
        owed: p.owed,
        dueOn: p.due_on,
        daysLate: p.days_late,
      })),
    })),
    reminders,
    reminderDays: [...WORKSHOP_DEFAULTS.finance.reminderDays],
    remindersOver: payments.length > 0 && payments.every((p) => p.days_late > lastReminderDay),
  });
}

/**
 * The number to ring and the chat to open for the customers of a page, under their own policies:
 * a customer the caller does not read, like one with neither, answers with nothing to press. The
 * number is one the customer's own page offers for a call, the owner contact's main number first,
 * and a customer without one is said to have none kept or not to be called;
 * the chat is the newest with the company, for whoever opens Messages (`messaging.send`). For
 * people: an agent works without customers' names and numbers (docs/07-security.md §3.3).
 */
export async function readCustomerReach(ctx: Ctx, raw: unknown): Promise<CustomerReachDto[]> {
  const input = parseQueryInput(ReadCustomerReachInput, raw, 'finance.payments_due.reach');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'customers’ numbers are for people, not agents');
  }
  requireReader(ctx, input.entityId);
  checkPermission(ctx.principal, 'crm.account.read', 'own');
  const chat = hasGrant(ctx.principal.permissions, 'messaging.send', 'own')
    ? sql`(select t.id from whatsapp_threads t
            where t.account_id = ae.account_id and t.entity_id = ae.entity_id
            order by t.last_inbound_at desc nulls last, t.id desc
            limit 1)`
    : sql`null::uuid`;
  const ids = `{${[...new Set(input.accountIds)].join(',')}}`;
  const rows = (await ctx.tx.execute(sql`
    select ae.account_id, ph.e164, ph.name, ${chat} as thread_id,
           case when ph.e164 is not null then null
                when exists (select 1 from account_contacts ac
                               join contact_phones p on p.contact_id = ac.contact_id
                              where ac.account_id = ae.account_id) then 'do_not_call'
                else 'no_number' end as no_call
      from account_entities ae
      left join lateral (
        select p.e164, c.name
          from account_contacts ac
          join contacts c on c.id = ac.contact_id
          join contact_phones p on p.contact_id = c.id
         where ac.account_id = ae.account_id and not p.is_dnd
           and not ${callOptOutSql(sql`ae.account_id`)}
         order by ac.role = 'owner' desc, p.is_primary desc, c.created_at, p.id
         limit 1) ph on true
     where ae.entity_id = ${input.entityId} and ae.account_id = any (${ids}::uuid[])`)) as unknown as {
    account_id: string;
    e164: string | null;
    name: string | null;
    thread_id: string | null;
    no_call: string | null;
  }[];
  const byAccount = new Map(rows.map((r) => [r.account_id, r]));
  return input.accountIds.map((accountId) => {
    const r = byAccount.get(accountId);
    return CustomerReachDto.parse({
      accountId,
      phone:
        r === undefined || r.e164 === null || r.name === null
          ? null
          : { e164: r.e164, contactName: r.name },
      noCall: r?.no_call ?? null,
      threadId: r?.thread_id ?? null,
    });
  });
}
