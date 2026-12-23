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
import { checkPermission, checkPerson } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { dispatchOrders } from './returns';
import { companiesOf, companyArray } from './work-scope';

/**
 * The Warranty claims list and its tabs, the products a claim is started on, and what is recorded
 * of a claim (vs-returns), for a person who reads the company's stock. No read carries a cost:
 * `readWarrantyClaimCosts()` alone does, for `finance.cost.read`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 24 * 60 * 60 * 1000;
const TimeCursor = z.tuple([CursorTimeSchema, z.uuid()]);

function assertClaimReader(ctx: Pick<Ctx, 'principal'>, query: string): void {
  checkPerson(ctx.principal, query);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
}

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

type ClaimRow = Omit<ClaimWorkRowDto, 'waitsFor' | 'since' | 'days'> & {
  since: Date | string;
  sortKey: string;
};

/** The days in India between two instants, by their dates. */
const daysInIndia = (from: Date, to: Date): number =>
  Math.max(
    0,
    Math.round((Date.parse(istCalendarDate(to)) - Date.parse(istCalendarDate(from))) / DAY_MS),
  );

/**
 * A page of the claims with us, the one raised longest ago first, of those with the vendor, the one
 * sent longest ago first, or of the finished ones, the last ended first, over a company or every
 * company of the request. The time a tab goes by does not change while a claim is in it, so a step
 * taken while someone pages moves no other row.
 */
export async function listClaimWork(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<ClaimWorkPageDto> {
  const input = parseQueryInput(ListClaimWorkInput, rawInput, 'inventory.warranty.work');
  const companies = companiesOf(ctx, input.entityId);
  assertClaimReader(ctx, 'inventory.warranty.work');
  const finished = input.view === 'finished';
  const at = input.view === 'with_us' ? sql`c.created_at` : sql`c.state_changed_at`;
  const states: readonly WarrantyClaimState[] =
    input.state === undefined ? CLAIM_VIEW_STATES[input.view] : [input.state];
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const rows = (await ctx.tx.execute(sql`
    with page as materialized (
      select c.*, ${at} as sort_at from warranty_claims c
       where c.entity_id = any(${companyArray(companies)}) and c.state in (${stateList(states)})
         ${
           after === undefined
             ? sql``
             : sql`and (${at}, c.id) ${finished ? sql`<` : sql`>`} (${cursorTime(after[0])}, ${after[1]}::uuid)`
         }
       order by ${finished ? sql`${at} desc, c.id desc` : sql`${at}, c.id`}
       limit ${input.limit + 1})
    select c.id, c.entity_id as "entityId", c.claim_no as "claimNo", c.state,
           a.name as "customerName", cs.village, i.name as "itemName", s.serial_no as "serialNo",
           c.reported_fault as "reportedFault", v.name as "vendorName",
           c.supplier_rma_ref as "supplierRmaRef", c.settlement,
           c.rejected_reason as "rejectedReason", c.sort_at as since,
           ${microsecondText(sql`c.sort_at`)} as "sortKey"
      from page c
      left join accounts a on a.id = c.account_id
      left join customer_sites cs on cs.id = c.site_id
      left join items i on i.id = c.item_id
      left join serials s on s.id = c.serial_id
      left join vendors v on v.id = c.vendor_id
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
        rejectedReason: r.rejectedReason,
        waitsFor: WAITS[r.state],
        since: since.toISOString(),
        days: finished ? null : daysInIndia(since, now),
      };
    }),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.sortKey, last.id])
        : null,
  });
}

/** The numbers beside the tabs, each up to `TAB_COUNT_LIMIT`. */
export async function readClaimTabs(ctx: Ctx, rawInput: unknown): Promise<ClaimTabsDto> {
  const input = parseQueryInput(ReadClaimTabsInput, rawInput, 'inventory.warranty.tabs');
  const companies = companiesOf(ctx, input.entityId);
  assertClaimReader(ctx, 'inventory.warranty.tabs');
  const counted = (states: readonly WarrantyClaimState[]): SQL => sql`(
      select count(*)::int from (
        select 1 from warranty_claims c
         where c.entity_id = any(${companyArray(companies)}) and c.state in (${stateList(states)})
         limit ${TAB_COUNT_LIMIT}) x)`;
  const [row] = (await ctx.tx.execute(sql`
    select ${counted(CLAIM_VIEW_STATES.with_us)} as "withUs",
           ${counted(CLAIM_VIEW_STATES.with_vendor)} as "withVendor",
           ${counted(CLAIM_VIEW_STATES.finished)} as finished`)) as unknown as ClaimTabsDto[];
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
 * command that finds the failed product refuses the same ones.
 */
export async function listCustomerProducts(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<CustomerProductsDto> {
  const input = parseQueryInput(ListCustomerProductsInput, rawInput, 'inventory.warranty.products');
  const companies = companyArray(companiesOf(ctx, input.entityId));
  assertClaimReader(ctx, 'inventory.warranty.products');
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
  assertClaimReader(ctx, 'inventory.warranty.log');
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
            from dispatch_serials ds join dispatches d on d.id = ds.dispatch_id
           where ds.serial_id = ${claim.serialId} and d.entity_id = ${input.entityId}
             and d.state = 'delivered' and d.kind in ('delivery', 'collect')
             and d.delivered_at <= ${new Date(claim.createdAt).toISOString()}::timestamptz + interval '1 millisecond'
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
