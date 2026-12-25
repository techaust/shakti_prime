import {
  hasGrant,
  HOME_WHO_TO_ASK_ROWS,
  HomeMoneyWorkDto,
  HomeWaitingDto,
  HomeWhoToAskDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { istMidnight } from '../../projects/schedule';
import { countExpenseClaims, readClaimants } from '../finance/expense-approval';
import { countMoneyToGiveBack, GIVE_BACK_SINCE, moneyToGiveBack } from '../finance/give-back';
import { countCreditNotesDue, CREDIT_NOTE_ROW, creditNotesDue } from '../finance/goods-credited';
import { listPaymentsDue } from '../finance/payments-due';
import { requireQueue } from '../finance/reconciliation';
import { decodeCursor, encodeCursor } from '../parse-input';
import { judgedDealers } from '../sales/dealer-credit';
import { areaPage } from './area-list';
import {
  homeToday,
  isoOf,
  oneCompany,
  readSet,
  waiting,
  waitingPage,
  type HomeCtx,
} from './waiting';

// Accounts' part of the homes of the work (docs/runs/phase7/vs-home-work.md, point 17): what Tally
// brought that has no order, its records held back, the claims to pay, who to ask first, the day's
// sums and the dealers over their limit. Payments come from Tally, which stays read-only: nothing
// here says that one can be entered.

/**
 * The records from Tally that no order has, the longest waiting first: the rows of the page that
 * matches them (`unlinked_vouchers`), for who matches them (`finance.recon.write`). A receipt's
 * amount is shown; a sale's, a credit note's and a purchase's are left to that page.
 */
export async function homeTallyUnmatched(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.tally_records_unmatched');
  const entityId = oneCompany(ctx);
  requireQueue(ctx, entityId);
  const set = await readSet<{
    id: string;
    at: Date | string;
    number: string | null;
    name: string | null;
    amount: string | null;
  }>(
    ctx,
    sql`select v.id, v.state_changed_at as at, v.voucher_no as number, v.party_name as name,
               case when v.type = 'receipt' then v.amount::numeric(14, 2)::text end as amount
          from unlinked_vouchers v where v.entity_id = ${entityId}`,
    page,
  );
  return waiting('tally_records_unmatched', entityId, set, ({ number, name, amount }) => ({
    number,
    name,
    amount,
  }));
}

/**
 * The daily checks of Tally that were held back because too many records had gone at once, the
 * first held first (`finance.recon.write`): the rows of Daily check. `missing` is how many had gone.
 */
export async function homeTallyHeld(ctx: HomeCtx, rawInput: unknown = {}): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.tally_checks_held');
  const entityId = oneCompany(ctx);
  requireQueue(ctx, entityId);
  const set = await readSet<{ id: string; at: Date | string; missing: number; name: string }>(
    ctx,
    sql`select s.id, s.created_at as at, s.tally_company as name,
               cardinality(s.held_guids) as missing
          from tally_snapshots s where s.entity_id = ${entityId} and s.state = 'held'`,
    page,
  );
  return waiting('tally_checks_held', entityId, set, ({ name, missing }) => ({ name, missing }));
}

/**
 * The claims approved and not paid yet, the first approved first, for who pays them
 * (`finance.payment.write`): the rows of *To be paid*. Their sum is `homeMoneyWork()`'s.
 */
export async function homeClaimsToPay(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.claims_to_pay');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'finance.payment.write', 'entity');
  const set = await readSet<{ id: string; at: Date | string; amount: string }>(
    ctx,
    sql`select c.id, c.approved_at as at, c.total::numeric(14, 2)::text as amount
          from expense_claims c where c.entity_id = ${entityId} and c.state = 'approved'`,
    page,
  );
  const people = await readClaimants(
    ctx.tx,
    set.rows.map((r) => r.id),
  );
  return waiting('claims_to_pay', entityId, set, (r) => ({
    name: people.get(r.id)?.name ?? null,
    amount: r.amount,
  }));
}

/**
 * The orders whose customer is owed money back, the longest waiting first, for who settles it
 * (`finance.payment.write`): the rows of *To give back*. An order with more settled than was paid
 * stands there too, with no amount to give.
 */
export async function homeMoneyToGiveBack(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.money_to_give_back');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'finance.payment.write', 'entity');
  const set = await readSet<{
    id: string;
    at: Date | string;
    number: string;
    name: string | null;
    amount: string | null;
  }>(
    ctx,
    sql`select so.id, ${GIVE_BACK_SINCE} as at, so.so_no as number, a.name,
               case when b.owed > 0 then b.owed::text end as amount
          ${moneyToGiveBack(entityId, undefined)}`,
    page,
  );
  return waiting('money_to_give_back', entityId, set, ({ number, name, amount }) => ({
    number,
    name,
    amount,
  }));
}

/**
 * The credit notes to write in Tally, the longest waiting first, for who sees to payments
 * (`finance.payment.write`): the rows of *Credit notes*.
 */
export async function homeCreditNotesToWrite(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.credit_notes_to_write');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'finance.payment.write', 'entity');
  const set = await readSet<{
    id: string;
    at: Date | string;
    number: string;
    name: string | null;
    amount: string;
  }>(
    ctx,
    sql`select ${CREDIT_NOTE_ROW} as id, d.since as at, so.so_no as number, a.name,
               d.amount::text as amount
          ${creditNotesDue(entityId, undefined)}`,
    page,
  );
  return waiting('credit_notes_to_write', entityId, set, ({ number, name, amount }) => ({
    number,
    name,
    amount,
  }));
}

/**
 * Who to ask first: the first five of Payments due by their oldest payment (`listPaymentsDue()`),
 * as far as they are past their date, with how many such customers there are and what of their money
 * is late. Under the viewer's own `finance.read`, as that page.
 */
export async function homeWhoToAsk(ctx: HomeCtx, now: Date = new Date()): Promise<HomeWhoToAskDto> {
  const entityId = oneCompany(ctx);
  const due = await listPaymentsDue(
    ctx,
    { entityId, view: 'all', sort: 'oldest', limit: HOME_WHO_TO_ASK_ROWS },
    now,
  );
  return HomeWhoToAskDto.parse({
    entityId,
    customers: due.late.customers,
    pastDue: due.late.owed,
    // The oldest payment comes first, so whoever is not late yet stands after all who are.
    rows: due.items
      .filter((i) => i.daysLate > 0)
      .map((i) => ({
        accountId: i.accountId,
        name: i.name,
        order: i.order,
        orders: i.orders,
        oldestDueOn: i.oldestDueOn,
        daysLate: i.daysLate,
        lastReminderOn: i.lastReminderOn,
        owed: i.owed,
      })),
  });
}

/**
 * The day's sums for Accounts (`finance.recon.write`): the claims to check and to pay as their
 * tabs count them (`countExpenseClaims()`), the credit notes to write, the money to give
 * back, the receipts of Tally with no order, and the reminders
 * sent today in India. Only receipts are added up: a purchase's amount is a supplier's rate.
 */
export async function homeMoneyWork(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<HomeMoneyWorkDto> {
  const entityId = oneCompany(ctx);
  requireQueue(ctx, entityId);
  const claims = await countExpenseClaims(ctx, { entityId });
  const settles = hasGrant(ctx.principal.permissions, 'finance.payment.write', 'entity');
  const notes = settles ? await countCreditNotesDue(ctx, entityId) : { notes: 0, amount: '0.00' };
  const back = settles ? await countMoneyToGiveBack(ctx, entityId) : { orders: 0, owed: '0.00' };
  const [row] = (await ctx.tx.execute(sql`
    select v.count, v.total, r.sent, r.first_at, r.last_at
      from (select count(*)::int as count, coalesce(sum(v.amount), 0)::numeric(14, 2)::text as total
              from tally_vouchers v
             where v.entity_id = ${entityId} and v.state = 'unlinked' and v.type = 'receipt') v
      cross join (
            select count(*)::int as sent, min(r.created_at) as first_at, max(r.created_at) as last_at
              from payment_reminders r
             where r.entity_id = ${entityId}
               and r.reminded_on = ${homeToday(now).day}::date) r`)) as unknown as {
    count: number;
    total: string;
    sent: number;
    first_at: Date | string | null;
    last_at: Date | string | null;
  }[];
  const at = (value: Date | string | null | undefined) =>
    value === null || value === undefined ? null : isoOf(value);
  return HomeMoneyWorkDto.parse({
    entityId,
    claimsToCheck: { count: claims.waiting.claims, total: claims.waiting.total },
    claimsToPay: { count: claims.toPay.claims, total: claims.toPay.total },
    creditNotes: { count: notes.notes, total: notes.amount },
    toGiveBack: { count: back.orders, total: back.owed },
    receiptsUnmatched: { count: row?.count ?? 0, total: row?.total ?? '0.00' },
    reminders: { count: row?.sent ?? 0, from: at(row?.first_at), to: at(row?.last_at) },
  });
}

/**
 * Whether the company had stock to value by the end of last month in India (`finance.recon.write`):
 * a month-end value once recorded, goods moved or a record of Tally from before this month. On a
 * company's first days no month has ended for it, and nothing of one is asked for. Yes for a reader
 * who does not read the stock, since for them nothing found does not mean that nothing is there.
 */
export async function homeHadStock(ctx: HomeCtx, now: Date = new Date()): Promise<boolean> {
  const entityId = oneCompany(ctx);
  requireQueue(ctx, entityId);
  if (!hasGrant(ctx.principal.permissions, 'inventory.stock.read', 'entity')) return true;
  const thisMonth = `${homeToday(now).day.slice(0, 7)}-01`;
  const [row] = (await ctx.tx.execute(sql`
    select exists (select 1 from stock_valuation_checks k where k.entity_id = ${entityId})
        or exists (select 1 from tally_vouchers v
                    where v.entity_id = ${entityId} and v.voucher_date < ${thisMonth}::date)
        or exists (select 1 from stock_movements m
                    where m.entity_id = ${entityId}
                      and m.moved_at < ${istMidnight(thisMonth).toISOString()}::timestamptz)
           as had`)) as unknown as { had: boolean }[];
  return row?.had === true;
}

/** Where a page of the dealers ended: how far over the last was, in paise, and who it was. */
const DealerPlace = z.object({ over: z.string().regex(/^\d+$/), id: z.uuid() }).strict();

/**
 * The dealers over their credit limit, the furthest over first (`sales.credit.write`), each with the
 * limit, what counts against it and by how much it is passed: as Dealer credit judges every dealer
 * (`judgedDealers()`). `at` is the day the figure of what they owe stands at, or today when none was
 * ever entered.
 */
export async function homeDealersOverLimit(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const { limit, cursor } = areaPage(rawInput, 'home.dealers_over_limit');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'sales.credit.write', 'entity');
  const after = cursor === undefined ? undefined : decodeCursor(DealerPlace, cursor);
  const { day } = homeToday(now);
  const dealers = (await judgedDealers(ctx, { entityIds: [entityId] }, now))
    .filter((d) => d.standing.overLimit)
    .map((d) => ({ d, over: toPaise(d.standing.exposure) - toPaise(d.creditLimit ?? '0.00') }))
    .sort((a, b) =>
      a.over !== b.over ? (a.over > b.over ? -1 : 1) : a.d.accountId < b.d.accountId ? -1 : 1,
    );
  const from =
    after === undefined
      ? 0
      : dealers.findIndex(
          ({ d, over }) =>
            over < BigInt(after.over) || (over === BigInt(after.over) && d.accountId > after.id),
        );
  const rest = from === -1 ? [] : dealers.slice(from);
  const shown = rest.slice(0, limit);
  const last = shown.at(-1);
  const at = (asOf: string | null) => istMidnight(asOf ?? day).toISOString();
  return HomeWaitingDto.parse({
    kind: 'dealers_over_limit',
    entityId,
    count: dealers.length,
    at: dealers.map(({ d }) => at(d.asOf)).sort()[0] ?? null,
    time: 'since',
    rows: shown.map(({ d, over }) => ({
      id: d.accountId,
      at: at(d.asOf),
      name: d.name,
      accountId: d.accountId,
      creditLimit: d.creditLimit,
      amount: d.standing.exposure,
      overBy: moneyFromPaise(over),
    })),
    next:
      rest.length > limit && last !== undefined
        ? encodeCursor({ over: String(last.over), id: last.d.accountId })
        : null,
  });
}
