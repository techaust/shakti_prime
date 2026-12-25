import {
  CreditHoldReasonSchema,
  DEALER_ATTENTION_REASONS,
  DealerStandingDto,
  DealerStandingPageDto,
  DomainError,
  HELD_ORDERS_SHOWN,
  ListDealerStandingsInput,
  ReadDealerStandingInput,
  type CreditHoldReason,
  type DealerAttentionReason,
  type DealerStandingRowDto,
  type DealerStandingSort,
  type DealerStandingView,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission, checkPerson } from '../../command/run-command';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { creditCheck } from '../../sales/credit-check';
import { HELD_FOR_CREDIT } from '../home/home';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { uuidList } from './customer-matches';
import { judgedDealers, type DealerScope, type JudgedDealer } from './dealer-credit';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** A judged dealer with what the views, the order and the row add to its position. */
interface Dealer extends JudgedDealer {
  heldOrders: number;
  readyOrders: number;
  /** The exposure less the limit, in paise; null with no limit. */
  over: bigint | null;
  lateDays: number | null;
  reasons: DealerAttentionReason[];
}

const keyOf = (entityId: number, accountId: string) => `${String(entityId)} ${accountId}`;

/** Accounts and the Executive only, and never a person's agent or voice session. */
function checkCreditReader(ctx: Ctx, query: string, entityId: number | undefined): void {
  checkPerson(ctx.principal, query);
  checkPermission(ctx.principal, 'sales.credit.write', 'entity');
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** The orders held for credit of each dealer of the scope, by their totals, unexecuted for its plan. */
export const heldByDealerSql = ({ entityIds, accountId }: DealerScope): SQL => sql`
  select so.entity_id as "entityId", so.account_id as "accountId", array_agg(so.grand_total::text) as totals
    from sales_orders so
   where so.entity_id = any(${`{${entityIds.join(',')}}`}::int[]) and ${HELD_FOR_CREDIT}
     ${accountId === undefined ? sql`` : sql`and so.account_id = ${accountId}::uuid`}
   group by so.entity_id, so.account_id`;

/**
 * Why one of a dealer's held orders would be held today: the check its confirmation runs, over the
 * position the dealer is judged by. Null when it would pass.
 */
function holdOf(dealer: JudgedDealer, total: string, now: Date): CreditHoldReason | null {
  const { creditLimit, creditDays, confirmedUnpaid } = dealer;
  const checked = creditCheck(
    {
      accountType: 'dealer',
      creditLimit,
      creditDays,
      confirmedUnpaid,
      outstanding: dealer.outstanding ?? '0.00',
      oldestUnpaidInvoiceDate: dealer.oldestUnpaidInvoiceDate,
      oldestUnpaidInvoiceNo: dealer.oldestUnpaidInvoiceNo,
      orderValue: total,
    },
    null,
    now,
  );
  return checked.blocked ? CreditHoldReasonSchema.parse(checked.failure.reason) : null;
}

/**
 * Why a dealer needs a call. An order that can be confirmed by now needs none. Late is the oldest unpaid invoice's age beyond the credit days, both
 * as `creditStanding()` judged them.
 */
function reasonsOf(dealer: JudgedDealer, waiting: number): DealerAttentionReason[] {
  const holds: Record<DealerAttentionReason, boolean> = {
    over_limit: dealer.standing.overLimit,
    overdue: dealer.standing.overdue,
    order_held: waiting > 0,
    no_limit: dealer.creditLimit === null && toPaise(dealer.outstanding ?? '0.00') > 0n,
  };
  return DEALER_ATTENTION_REASONS.filter((reason) => holds[reason]);
}

/** Every dealer of the scope once, in one read of positions and one of held orders. */
async function dealersOf(ctx: Ctx, scope: DealerScope, now: Date): Promise<Dealer[]> {
  const judged = await judgedDealers(ctx, scope, now);
  if (judged.length === 0) return [];
  const held = (await ctx.tx.execute(heldByDealerSql(scope))) as unknown as {
    entityId: number;
    accountId: string;
    totals: string[];
  }[];
  const heldOf = new Map(held.map((h) => [keyOf(h.entityId, h.accountId), h.totals]));
  return judged.map((d) => {
    const totals = heldOf.get(keyOf(d.entityId, d.accountId)) ?? [];
    const readyOrders = totals.filter((total) => holdOf(d, total, now) === null).length;
    const { overdue, oldestUnpaidAgeDays, exposure } = d.standing;
    return {
      ...d,
      heldOrders: totals.length,
      readyOrders,
      over: d.creditLimit === null ? null : toPaise(exposure) - toPaise(d.creditLimit),
      lateDays:
        overdue && oldestUnpaidAgeDays !== null && d.creditDays !== null
          ? oldestUnpaidAgeDays - d.creditDays
          : null,
      reasons: reasonsOf(d, totals.length - readyOrders),
    };
  });
}

/** Each dealer's town: the village, else the district, of the first site that names one. */
async function townsOf(ctx: Ctx, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = (await ctx.tx.execute(sql`
    select distinct on (s.account_id) s.account_id as id,
           coalesce(nullif(btrim(s.village), ''), btrim(s.district)) as town
      from customer_sites s
     where s.account_id = any(${uuidList(ids)}) and s.archived_at is null
       and coalesce(nullif(btrim(s.village), ''), nullif(btrim(s.district), '')) is not null
     order by s.account_id, s.created_at, s.id`)) as unknown as { id: string; town: string }[];
  return new Map(rows.map((r) => [r.id, r.town]));
}

function rowOf(d: Dealer, towns: ReadonlyMap<string, string>): DealerStandingRowDto {
  return {
    entityId: d.entityId,
    accountId: d.accountId,
    name: d.name,
    town: towns.get(d.accountId) ?? null,
    reasons: d.reasons,
    creditLimit: d.creditLimit,
    creditDays: d.creditDays,
    outstanding: d.outstanding,
    asOf: d.asOf,
    confirmedUnpaid: d.confirmedUnpaid,
    exposure: d.standing.exposure,
    left: d.over === null || d.over > 0n ? null : moneyFromPaise(-d.over),
    overBy: d.over === null || d.over <= 0n ? null : moneyFromPaise(d.over),
    oldestUnpaidInvoiceNo: d.oldestUnpaidInvoiceNo,
    oldestUnpaidInvoiceDate: d.oldestUnpaidInvoiceDate,
    oldestUnpaidAgeDays: d.standing.oldestUnpaidAgeDays,
    lateDays: d.lateDays,
    heldOrders: d.heldOrders,
    readyOrders: d.readyOrders,
    fromTally: d.fromTally,
  };
}

const IN_VIEW: Record<DealerStandingView, (d: Dealer) => boolean> = {
  attention: (d) => d.reasons.length > 0,
  by_hand: (d) => !d.fromTally,
  all: () => true,
};

/** Where a dealer stands in the order: its figure, then its name, company and id. */
const PlaceSchema = z.object({
  sort: z.string(),
  figure: z
    .string()
    .regex(/^-?\d+$/)
    .nullable(),
  name: z.string(),
  entityId: z.number().int(),
  accountId: z.uuid(),
});
type Place = z.infer<typeof PlaceSchema>;

const names = new Intl.Collator('en-IN');
const order = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

function placeOf(d: Dealer, sort: DealerStandingSort): Place {
  const figure = { over: d.over, late: d.lateDays, name: null }[sort.column];
  return {
    sort: `${sort.column}:${sort.direction}`,
    figure: figure === null ? null : String(figure),
    name: d.name,
    entityId: d.entityId,
    accountId: d.accountId,
  };
}

/** Compares two places; a dealer with no figure for the order comes last, up or down. */
function comparePlaces(a: Place, b: Place, sort: DealerStandingSort): number {
  const sign = sort.direction === 'asc' ? 1 : -1;
  if (a.figure === null || b.figure === null) {
    if (a.figure !== b.figure) return a.figure === null ? 1 : -1;
  } else if (a.figure !== b.figure) {
    return BigInt(a.figure) < BigInt(b.figure) ? -sign : sign;
  }
  const byName = names.compare(a.name, b.name) || order(a.name, b.name);
  return (
    (sort.column === 'name' ? sign * byName : byName) ||
    order(a.entityId, b.entityId) ||
    order(a.accountId, b.accountId)
  );
}

/**
 * `/dealer-credit`: the dealers of one company, or of every company of the request (a dealer of two
 * is two rows), who need a call, whose figure is entered by hand, or all, with how many each view
 * holds. How a dealer stands is `creditStanding()`'s answer and is never written again in SQL, so
 * every dealer is judged once and the view, the order and the page are cut here.
 */
export async function listDealerStandings(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DealerStandingPageDto> {
  const query = 'sales.dealer_standings.list';
  const input = parseQueryInput(ListDealerStandingsInput, rawInput, query);
  checkCreditReader(ctx, query, input.entityId);
  const sort: DealerStandingSort = input.sort ?? { column: 'over', direction: 'desc' };
  const after = input.cursor === undefined ? undefined : decodeCursor(PlaceSchema, input.cursor);
  if (after !== undefined && after.sort !== `${sort.column}:${sort.direction}`) {
    throw new DomainError('validation_failed', 'the cursor belongs to another order');
  }
  const dealers = await dealersOf(
    ctx,
    {
      entityIds: input.entityId === undefined ? ctx.entityIds : [input.entityId],
      name: input.q === undefined ? undefined : containsPattern(input.q),
    },
    now,
  );
  const rows = dealers
    .filter(IN_VIEW[input.view])
    .map((dealer) => ({ dealer, place: placeOf(dealer, sort) }))
    .filter(({ place }) => after === undefined || comparePlaces(place, after, sort) > 0)
    .sort((a, b) => comparePlaces(a.place, b.place, sort));
  const page = rows.slice(0, input.limit);
  const towns = await townsOf(ctx, [...new Set(page.map((r) => r.dealer.accountId))]);
  const last = page.at(-1);
  return DealerStandingPageDto.parse({
    items: page.map((r) => rowOf(r.dealer, towns)),
    nextCursor: rows.length > input.limit && last !== undefined ? encodeCursor(last.place) : null,
    counts: {
      attention: dealers.filter(IN_VIEW.attention).length,
      by_hand: dealers.filter(IN_VIEW.by_hand).length,
      all: dealers.length,
    },
  });
}

/** One dealer's orders held for credit in one company, the longest held first. */
export const heldOrdersOfSql = (entityId: number, accountId: string): SQL => sql`
  select so.id as "orderId", so.so_no as "orderNo", so.grand_total::text as total,
         so.credit_held_at as "heldAt"
    from sales_orders so
   where so.account_id = ${accountId}::uuid and so.entity_id = ${entityId} and ${HELD_FOR_CREDIT}
   order by so.credit_held_at, so.id
   limit ${HELD_ORDERS_SHOWN}`;

/**
 * One dealer in one company: the list's row, who entered what they owe, and the orders held. What
 * was entered before is `dealerCreditHistory()`; Tally's earlier figures are not kept.
 */
export async function readDealerStanding(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DealerStandingDto> {
  const query = 'sales.dealer_standings.read';
  const { entityId, accountId } = parseQueryInput(ReadDealerStandingInput, rawInput, query);
  checkCreditReader(ctx, query, entityId);
  const [dealer] = await dealersOf(ctx, { entityIds: [entityId], accountId }, now);
  if (dealer === undefined) {
    throw new DomainError('not_found', `dealer ${accountId} is not visible in the company`, {
      reason: 'account_missing',
    });
  }
  const held =
    dealer.heldOrders === 0
      ? []
      : ((await ctx.tx.execute(heldOrdersOfSql(entityId, accountId))) as unknown as {
          total: string;
          heldAt: Date | string;
        }[]);
  // The entry the position reads: the newest day, then the newest entry of that day.
  const [entry] = dealer.fromTally
    ? []
    : ((await ctx.tx.execute(sql`
        select p.display_name as name
          from dealer_outstanding d left join principals p on p.id = d.entered_by
         where d.account_id = ${accountId}::uuid and d.entity_id = ${entityId}
         order by d.as_of desc, d.created_at desc limit 1`)) as unknown as {
        name: string | null;
      }[]);
  return DealerStandingDto.parse({
    ...rowOf(dealer, await townsOf(ctx, [accountId])),
    enteredByName: entry?.name ?? null,
    held: held.map((o) => ({
      ...o,
      heldAt: new Date(o.heldAt).toISOString(),
      reason: holdOf(dealer, o.total, now),
    })),
  });
}
