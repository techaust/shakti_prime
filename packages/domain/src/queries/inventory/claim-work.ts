import {
  CLAIM_VIEW_STATES,
  ClaimLogDto,
  ClaimTabsDto,
  ClaimWorkPageDto,
  CUSTOMER_PRODUCT_LIMIT,
  CustomerProductsDto,
  DomainError,
  ListClaimWorkInput,
  ListCustomerProductsInput,
  ReadClaimLogInput,
  ReadClaimTabsInput,
  TAB_COUNT_LIMIT,
  type ClaimWait,
  type ClaimWorkRowDto,
  type CustomerProductDto,
  type WarrantyClaimState,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { istDaysBetween } from '../../projects/sla';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { askSentBefore, vendorWait } from './claim-wait';
import { assertStockReader, dispatchOrders } from './returns';
import { companiesOf, companyArray } from './work-scope';
import { holds, serialHolds, workSearch, type WorkSearch } from './work-search';

/**
 * The Warranty claims list and its tabs, the products a claim is started on, and what is recorded
 * of a claim (vs-returns), for a person who reads the company's stock. No read carries a cost:
 * `readWarrantyClaimCosts()` alone does, for `finance.cost.read`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const TimeCursor = z.tuple([CursorTimeSchema, z.uuid()]);

const WAITS: Readonly<Record<WarrantyClaimState, ClaimWait | null>> = {
  raised: 'product',
  serial_identified: 'replacement',
  replacement_issued: 'send_to_vendor',
  rma_raised: 'vendor_answer',
  closed: null,
  rejected: null,
};

const stateList = (list: readonly WarrantyClaimState[]): SQL =>
  sql.join(
    list.map((s) => sql`${s}`),
    sql`, `,
  );

type ClaimRow = Omit<ClaimWorkRowDto, 'waitsFor' | 'since' | 'days' | 'askVendor'> & {
  since: Date | string;
  sortKey: string;
};

/**
 * The claims, over the alias `c`, a search finds: by the customer, by the number of the product
 * that failed or of one given in its place, or by the claim's number, whole or its last part.
 */
const claimFound = (find: WorkSearch): SQL => sql`and (
           c.claim_no ilike ${find.serial ?? null}::text
           or c.claim_no ~ ${find.number === undefined ? null : `(^|\\D)0*${String(find.number)}$`}::text
           or ${find.name === '' ? sql`false` : sql`c.id in (select app.warranty_claims_of_customer(${find.name}))`}
           or ${serialHolds(sql`c.serial_id, c.replacement_serial_id, c.supplier_serial_id`, find)})`;

/**
 * A page of the claims with us, the one raised longest ago first, of those with the vendor, the one
 * sent longest ago first, or of the finished ones, the last ended first, over a company or every
 * company of the request; with a text, those it finds. The time a tab goes by does not change while
 * a claim is in it, so a step taken while someone pages moves no other row.
 */
export async function listClaimWork(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<ClaimWorkPageDto> {
  const input = parseQueryInput(ListClaimWorkInput, rawInput, 'inventory.warranty.work');
  const companies = companiesOf(ctx, input.entityId);
  assertStockReader(ctx, 'inventory.warranty.work');
  const finished = input.view === 'finished';
  const at = input.view === 'with_us' ? sql`c.created_at` : sql`c.state_changed_at`;
  const states: readonly WarrantyClaimState[] =
    input.state === undefined ? CLAIM_VIEW_STATES[input.view] : [input.state];
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const find = workSearch(input.q, 'claim');
  const rows = (await ctx.tx.execute(sql`
    with page as materialized (
      select c.*, ${at} as sort_at from warranty_claims c
       where c.entity_id = any(${companyArray(companies)}) and c.state in (${stateList(states)})
         ${find === undefined ? sql`` : claimFound(find)}
         ${
           after === undefined
             ? sql``
             : sql`and (${at}, c.id) ${finished ? sql`<` : sql`>`} (${cursorTime(after[0])}, ${after[1]}::uuid)`
         }
       order by ${finished ? sql`${at} desc, c.id desc` : sql`${at}, c.id`}
       limit ${input.limit + 1})
    select c.id, c.entity_id as "entityId", c.claim_no as "claimNo", c.state,
           w.customer_name as "customerName", w.village, i.name as "itemName", s.serial_no as "serialNo",
           c.reported_fault as "reportedFault", v.name as "vendorName",
           c.supplier_rma_ref as "supplierRmaRef", c.settlement,
           came.serial_no as "supplierSerialNo", c.rejected_reason as "rejectedReason", c.sort_at as since,
           ${microsecondText(sql`c.sort_at`)} as "sortKey"
      from page c
      left join app.warranty_claim_customers(array(select p.id from page p)) w on w.claim_id = c.id
      left join items i on i.id = c.item_id
      left join serials s on s.id = c.serial_id
      left join vendors v on v.id = c.vendor_id
      left join serials came on came.id = c.supplier_serial_id
     order by ${finished ? sql`c.sort_at desc, c.id desc` : sql`c.sort_at, c.id`}`)) as unknown as ClaimRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return ClaimWorkPageDto.parse({
    items: page.map((r): ClaimWorkRowDto => {
      const since = new Date(r.since);
      return {
        id: r.id,
        entityId: r.entityId,
        claimNo: r.claimNo,
        state: r.state,
        customerName: r.customerName,
        village: r.village,
        itemName: r.itemName,
        serialNo: r.serialNo,
        reportedFault: r.reportedFault,
        vendorName: r.vendorName,
        supplierRmaRef: r.supplierRmaRef,
        settlement: r.settlement,
        supplierSerialNo: r.supplierSerialNo,
        rejectedReason: r.rejectedReason,
        waitsFor: WAITS[r.state],
        since: since.toISOString(),
        days: finished ? null : Math.max(0, istDaysBetween(since, now)),
        askVendor: vendorWait(r.state, since, now)?.ask ?? false,
      };
    }),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.sortKey, last.id])
        : null,
  });
}

/** The numbers beside the tabs, each up to `TAB_COUNT_LIMIT`. */
export async function readClaimTabs(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<ClaimTabsDto> {
  const input = parseQueryInput(ReadClaimTabsInput, rawInput, 'inventory.warranty.tabs');
  const companies = companiesOf(ctx, input.entityId);
  assertStockReader(ctx, 'inventory.warranty.tabs');
  const counted = (states: readonly WarrantyClaimState[], also = sql``): SQL => sql`(
      select count(*)::int from (
        select 1 from warranty_claims c
         where c.entity_id = any(${companyArray(companies)}) and c.state in (${stateList(states)}) ${also}
         limit ${TAB_COUNT_LIMIT}) x)`;
  const [row] = (await ctx.tx.execute(sql`
    select ${counted(CLAIM_VIEW_STATES.with_us)} as "withUs",
           ${counted(CLAIM_VIEW_STATES.with_vendor)} as "withVendor",
           ${counted(CLAIM_VIEW_STATES.finished)} as finished,
           ${counted(
             CLAIM_VIEW_STATES.with_vendor,
             sql`and c.state_changed_at < ${askSentBefore(now).toISOString()}::timestamptz`,
           )} as "askVendor"`)) as unknown as ClaimTabsDto[];
  return ClaimTabsDto.parse(row);
}

type ProductRow = Omit<CustomerProductDto, 'refusal' | 'openClaim'> & {
  claimId: string | null;
  claimNo: string | null;
};

/**
 * What a customer has from the request's companies by serial number, with the last day of each
 * warranty, for who may start a claim: those a claim can be started on first, the last delivered
 * leading. One whose warranty has ended, that has none, or that has an open claim says so; the
 * command that finds the failed product refuses the same ones. With a text, those with it in their
 * serial number or their name.
 */
export async function listCustomerProducts(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<CustomerProductsDto> {
  const input = parseQueryInput(ListCustomerProductsInput, rawInput, 'inventory.warranty.products');
  const companies = companyArray(companiesOf(ctx, input.entityId));
  assertStockReader(ctx, 'inventory.warranty.products');
  checkPermission(ctx.principal, 'inventory.warranty.write', 'entity');
  const today = istCalendarDate(now);
  // The customer as the raise command reads them: with a company of the request.
  const links = (await ctx.tx.execute(sql`
    select ae.entity_id as "entityId" from account_entities ae
     where ae.account_id = ${input.accountId} and ae.entity_id = any(${companies})
     order by ae.entity_id`)) as unknown as { entityId: number }[];
  if (links.length === 0) {
    throw new DomainError('not_found', 'customer not found', { reason: 'account_missing' });
  }
  const rows = (await ctx.tx.execute(sql`
    select s.id as "serialId", s.entity_id as "entityId", s.serial_no as "serialNo",
           i.name as "itemName",
           (s.delivered_at at time zone 'Asia/Kolkata')::date::text as "deliveredOn",
           s.warranty_until::text as "warrantyUntil", c.id as "claimId", c.claim_no as "claimNo"
      from serials s
      join items i on i.id = s.item_id
      left join warranty_claims c on c.serial_id = s.id and c.state not in ('closed', 'rejected')
     where s.account_id = ${input.accountId} and s.entity_id = any(${companies})
       and s.state = 'with_customer'
       ${
         input.q === undefined
           ? sql``
           : sql`and (s.serial_no ilike ${containsPattern(input.q)} or i.name ilike ${containsPattern(input.q)})`
       }
     order by (coalesce(s.warranty_until >= ${today}::date, false) and c.id is null) desc,
              s.delivered_at desc nulls last, s.serial_no, s.id
     limit ${CUSTOMER_PRODUCT_LIMIT + 1}`)) as unknown as ProductRow[];
  return CustomerProductsDto.parse({
    accountId: input.accountId,
    entityIds: links.map((l) => l.entityId),
    products: rows
      .slice(0, CUSTOMER_PRODUCT_LIMIT)
      .map(({ claimId, claimNo, ...product }): CustomerProductDto => ({
        ...product,
        refusal:
          claimId !== null
            ? 'claim_open'
            : product.warrantyUntil === null
              ? 'no_warranty'
              : product.warrantyUntil < today
                ? 'warranty_ended'
                : null,
        openClaim: claimId === null || claimNo === null ? null : { id: claimId, claimNo },
      })),
    more: rows.length > CUSTOMER_PRODUCT_LIMIT,
  });
}

interface ClaimFacts {
  state: WarrantyClaimState;
  serialId: string | null;
  createdAt: Date | string;
  stateChangedAt: Date | string;
}

/** The movements of a claim, by what they did. */
const MOVED = {
  warranty_replacement: 'replacement_given',
  return_customer: 'faulty_back',
  return_supplier: 'sent_to_vendor',
} as const;

/**
 * What is recorded of a claim with its time, the first first: raised, its goods' movements, and
 * how it ended; and the delivery the failed product came with. When the product was found, and who
 * took a step, is on no record of the claim, so neither is told. A movement a live count hides
 * from a counter is left out for them.
 */
export async function readClaimLog(ctx: Ctx, rawInput: unknown): Promise<ClaimLogDto> {
  const input = parseQueryInput(ReadClaimLogInput, rawInput, 'inventory.warranty.log');
  companiesOf(ctx, input.entityId);
  assertStockReader(ctx, 'inventory.warranty.log');
  const [claim] = (await ctx.tx.execute(sql`
    select c.state, c.serial_id as "serialId", c.created_at as "createdAt",
           c.state_changed_at as "stateChangedAt"
      from warranty_claims c
     where c.id = ${input.claimId} and c.entity_id = ${input.entityId}`)) as unknown as ClaimFacts[];
  if (claim === undefined) {
    throw new DomainError('not_found', 'warranty claim not found', {
      reason: 'warranty_claim_missing',
    });
  }
  const moves = (await ctx.tx.execute(sql`
    select m.reason, m.moved_at as at from stock_movements m
     where m.ref_type = 'warranty_claim' and m.ref_id = ${input.claimId}
       and m.entity_id = ${input.entityId}
       and m.reason in ('warranty_replacement', 'return_customer', 'return_supplier')
     order by m.moved_at, array_position(
       array['warranty_replacement', 'return_customer', 'return_supplier'], m.reason::text), m.id`)) as unknown as {
    reason: keyof typeof MOVED;
    at: Date | string;
  }[];
  const [delivery] =
    claim.serialId === null
      ? []
      : ((await ctx.tx.execute(sql`
          select d.id as "dispatchId", d.dispatch_no as "dispatchNo",
                 d.sales_order_id as "salesOrderId", d.delivered_at as "deliveredAt"
            from warranty_claims c
            join dispatch_serials ds on ds.serial_id = c.serial_id
            join dispatches d on d.id = ds.dispatch_id and d.entity_id = c.entity_id
           where c.id = ${input.claimId} and d.state = 'delivered'
             and d.kind in ('delivery', 'collect') and d.delivered_at <= c.created_at
           order by d.delivered_at desc, d.id desc
           limit 1`)) as unknown as {
          dispatchId: string;
          dispatchNo: number;
          salesOrderId: string | null;
          deliveredAt: Date | string | null;
        }[]);
  const order =
    delivery === undefined
      ? undefined
      : (await dispatchOrders(ctx, [delivery.dispatchId])).get(delivery.dispatchId);
  const at = (value: Date | string) => new Date(value).toISOString();
  return ClaimLogDto.parse({
    claimId: input.claimId,
    steps: [
      { kind: 'raised', at: at(claim.createdAt) },
      ...moves.map((m) => ({ kind: MOVED[m.reason], at: at(m.at) })),
      ...(claim.state === 'closed' ? [{ kind: 'settled', at: at(claim.stateChangedAt) }] : []),
      ...(claim.state === 'rejected'
        ? [{ kind: 'turned_down', at: at(claim.stateChangedAt) }]
        : []),
    ],
    delivery:
      delivery === undefined
        ? null
        : {
            ...delivery,
            deliveredAt: delivery.deliveredAt === null ? null : at(delivery.deliveredAt),
            soNo: order?.soNo ?? null,
          },
  });
}
