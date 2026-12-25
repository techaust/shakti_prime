import {
  DomainError,
  OPEN_MILESTONE_STATES,
  ReadReconVoucherInput,
  RECON_NEAR_ORDERS_MAX,
  RECON_ORDERS_MAX,
  ReconOrderDto,
  ReconOrderSearchDto,
  ReconVoucherDto,
  SearchReconOrdersInput,
  SearchReconTargetsInput,
  LinkedVoucherDto,
  LinkedVoucherPageDto,
  ReconCandidateDto,
  ReconQueueInput,
  ReconQueueItemDto,
  ReconQueuePageDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { OPEN_ORDER_STATES } from '../../finance/reconcile';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { OPEN_PAYMENT } from './open-payments';

// TC3 the review queue (`/finance/reconciliation`, docs/03-roadmap-appendix/phase5.md §7.1):
// Accounts (`finance.recon.write`) see a company's Tally vouchers the platform could not match,
// with the orders each could belong to, and the vouchers linked, newest first, to undo a wrong
// link. The waiting ones come from `unlinked_vouchers`, under the caller's own rights on the Tally
// mirror (a purchase only with `procurement.rate.read`); the candidates from
// `app.recon_candidates()`, their customers' names as the caller reads customers.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

export function requireQueue(ctx: Ctx, entityId: number): void {
  checkPermission(ctx.principal, 'finance.recon.write', 'entity');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

const QueueCursor = z.object({ date: z.iso.date(), id: z.uuid() }).strict();
// A receipt stands twice where another order took what it left over, so its match is in the key.
const LinkedCursor = z
  .object({ at: z.string().min(1).max(40), id: z.uuid(), link: z.uuid() })
  .strict();

const CandidateRow = z.object({
  orderId: z.string(),
  refType: z.enum(['sales_order', 'proforma', 'project']),
  refId: z.string(),
  method: z.enum(['buyer_order_no', 'gstin', 'phone', 'manual']),
  number: z.string(),
  soNo: z.string(),
  state: z.string(),
  accountId: z.string(),
  owed: z.string(),
  noteRoom: z.string(),
});
type CandidateRow = z.infer<typeof CandidateRow>;

/** The customers' names the caller may read, by account. */
async function customerNames(
  ctx: Ctx,
  accountIds: readonly string[],
): Promise<Map<string, string>> {
  if (accountIds.length === 0) return new Map();
  const rows = (await ctx.tx.execute(sql`
    select id, name from accounts
     where id = any (${`{${[...new Set(accountIds)].join(',')}}`}::uuid[])`)) as unknown as {
    id: string;
    name: string;
  }[];
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function candidatesOf(
  ctx: Ctx,
  entityId: number,
  buyerOrderNo: string | null,
  gstin: string | null,
): Promise<CandidateRow[]> {
  const [row] = (await ctx.tx.execute(sql`
    select app.recon_candidates(${entityId}::smallint, ${buyerOrderNo}::text, ${gstin}::text) as v`)) as unknown as {
    v: unknown;
  }[];
  return z.array(CandidateRow).parse(row?.v ?? []);
}

function candidateDto(c: CandidateRow, names: Map<string, string>): ReconCandidateDto {
  return ReconCandidateDto.parse({
    orderId: c.orderId,
    soNo: c.soNo,
    refType: c.refType,
    refId: c.refId,
    number: c.number,
    method: c.method,
    orderState: c.state,
    owed: c.owed,
    noteRoom: c.noteRoom,
    customerName: names.get(c.accountId) ?? null,
  });
}

/** One distinct candidate per order and reference, at most five. */
const CANDIDATES_SHOWN = 5;

interface QueueRow {
  id: string;
  entity_id: number;
  tally_company: string;
  type: string;
  voucher_no: string;
  voucher_date: string;
  party_name: string | null;
  party_gstin: string | null;
  buyer_order_no: string | null;
  amount: string;
  version: string | null;
  state: 'unlinked' | 'tombstoned';
  restricted: boolean;
}

/** `version` is the voucher's own, looked up for the rows answered; a purchase has none here. */
const QUEUE_COLUMNS = sql`id, entity_id, tally_company, type, voucher_no,
           voucher_date::text as voucher_date, party_name, party_gstin, buyer_order_no,
           amount::numeric(14, 2)::text as amount, state, restricted,
           (select v.alter_id from tally_vouchers v where v.id = unlinked_vouchers.id)::text
             as version`;

/** What a page of either list asks for. */
interface RecordsAsked {
  entityId: number;
  q?: string | undefined;
  cursor?: string | undefined;
  limit: number;
}

/** The vouchers whose number in Tally, or whose party's name there, holds the text. */
export function namesRecord(voucher: SQL, q: string | undefined): SQL {
  if (q === undefined) return sql``;
  const pattern = containsPattern(q);
  return sql`and (${voucher}.voucher_no ilike ${pattern} or ${voucher}.party_name ilike ${pattern})`;
}

/**
 * The query `listReconQueue` runs, unexecuted, so the plan can be read: one company's waiting
 * vouchers, newest first, keyset by date and id.
 */
export function reconQueueQuery(ctx: Ctx, input: RecordsAsked) {
  requireQueue(ctx, input.entityId);
  const after = input.cursor === undefined ? undefined : decodeCursor(QueueCursor, input.cursor);
  return sql`
    select ${QUEUE_COLUMNS}
      from unlinked_vouchers
     where entity_id = ${input.entityId}
       ${namesRecord(sql`unlinked_vouchers`, input.q)}
       ${
         after === undefined
           ? sql``
           : sql`and (voucher_date, id) < (${after.date}::date, ${after.id}::uuid)`
       }
     order by voucher_date desc, id desc
     limit ${input.limit + 1}`;
}

/** Waiting vouchers with the orders each could belong to. */
async function queueItems(ctx: Ctx, rows: readonly QueueRow[]): Promise<ReconQueueItemDto[]> {
  const found = new Map<string, CandidateRow[]>();
  for (const r of rows) {
    if (r.restricted || r.state !== 'unlinked') continue;
    found.set(r.id, await candidatesOf(ctx, r.entity_id, r.buyer_order_no, r.party_gstin));
  }
  const names = await customerNames(
    ctx,
    [...found.values()].flat().map((c) => c.accountId),
  );
  return rows.map((r) =>
    ReconQueueItemDto.parse({
      voucherId: r.id,
      entityId: r.entity_id,
      tallyCompany: r.tally_company,
      type: r.type,
      voucherNo: r.voucher_no,
      voucherDate: r.voucher_date,
      partyName: r.party_name,
      partyGstin: r.party_gstin,
      buyerOrderNo: r.buyer_order_no,
      amount: r.amount,
      version: r.version === null ? null : Number(r.version),
      state: r.state,
      restricted: r.restricted,
      candidates: (found.get(r.id) ?? [])
        .slice(0, CANDIDATES_SHOWN)
        .map((c) => candidateDto(c, names)),
    }),
  );
}

/**
 * `/finance/reconciliation`, waiting: a company's vouchers the platform could not match, each with
 * the orders it could belong to (none for a purchase, which is never linked, or for one gone from
 * Tally, which the platform is undoing).
 */
export async function listReconQueue(ctx: Ctx, raw: unknown): Promise<ReconQueuePageDto> {
  const input = parseQueryInput(ReconQueueInput, raw, 'listReconQueue');
  const rows = (await ctx.tx.execute(reconQueueQuery(ctx, input))) as unknown as QueueRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return ReconQueuePageDto.parse({
    items: await queueItems(ctx, page),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ date: last.voucher_date, id: last.id })
        : null,
  });
}

interface LinkedRow {
  id: string;
  entity_id: number;
  type: 'sales' | 'receipt' | 'credit_note';
  voucher_no: string;
  voucher_date: string;
  party_name: string | null;
  amount: string;
  link_id: string;
  order_id: string;
  so_no: string | null;
  ref_type: string;
  method: string;
  applied: string;
  over: string;
  rest: boolean;
  /** When this match was made. */
  linked_at: string;
  /** What the list is ordered by: when the record last moved. */
  at: string;
}

/**
 * The query `listLinkedVouchers` runs, unexecuted: one company's linked vouchers, newest link
 * first, each with its live link and its order's number as the caller reads orders.
 */
export function linkedVouchersQuery(ctx: Ctx, input: RecordsAsked) {
  requireQueue(ctx, input.entityId);
  const after = input.cursor === undefined ? undefined : decodeCursor(LinkedCursor, input.cursor);
  return sql`
    select v.id, v.entity_id, v.type, v.voucher_no, v.voucher_date::text as voucher_date,
           v.party_name, v.amount::numeric(14, 2)::text as amount, l.id as link_id,
           l.sales_order_id as order_id, so.so_no, l.ref_type, l.method,
           l.applied::numeric(14, 2)::text as applied, l.over::numeric(14, 2)::text as over,
           l.part_of_id is not null as rest,
           to_char((case when l.part_of_id is null then v.state_changed_at else l.created_at end)
                     at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as linked_at,
           to_char(v.state_changed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
             as at
      from tally_vouchers v
      join reconciliation_links l
        on l.tally_voucher_id = v.id and l.reverses_id is null
       and not exists (select 1 from reconciliation_links u where u.reverses_id = l.id)
      left join sales_orders so on so.id = l.sales_order_id
     where v.entity_id = ${input.entityId} and v.state = 'linked'
       ${namesRecord(sql`v`, input.q)}
       ${
         after === undefined
           ? sql``
           : sql`and (v.state_changed_at, v.id, l.id)
                 < (${after.at}::timestamptz, ${after.id}::uuid, ${after.link}::uuid)`
       }
     order by v.state_changed_at desc, v.id desc, l.id desc
     limit ${input.limit + 1}`;
}

/** `/finance/reconciliation`, linked: a company's linked vouchers, to unlink one linked wrongly. */
export async function listLinkedVouchers(ctx: Ctx, raw: unknown): Promise<LinkedVoucherPageDto> {
  const input = parseQueryInput(ReconQueueInput, raw, 'listLinkedVouchers');
  const rows = (await ctx.tx.execute(linkedVouchersQuery(ctx, input))) as unknown as LinkedRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return LinkedVoucherPageDto.parse({
    items: page.map((r) =>
      LinkedVoucherDto.parse({
        voucherId: r.id,
        entityId: r.entity_id,
        type: r.type,
        voucherNo: r.voucher_no,
        voucherDate: r.voucher_date,
        partyName: r.party_name,
        amount: r.amount,
        linkId: r.link_id,
        orderId: r.order_id,
        soNo: r.so_no,
        refType: r.ref_type,
        method: r.method,
        applied: r.applied,
        over: r.over,
        rest: r.rest,
        linkedAt: r.linked_at,
      }),
    ),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.at, id: last.id, link: last.link_id })
        : null,
  });
}

/**
 * `/finance/reconciliation`, link by hand: the orders and proformas of the company whose number
 * is the one typed (any case), to link a waiting voucher to one the platform did not suggest.
 */
export async function searchReconTargets(ctx: Ctx, raw: unknown): Promise<ReconCandidateDto[]> {
  const input = parseQueryInput(SearchReconTargetsInput, raw, 'searchReconTargets');
  requireQueue(ctx, input.entityId);
  const found = await candidatesOf(ctx, input.entityId, input.number, null);
  const names = await customerNames(
    ctx,
    found.map((c) => c.accountId),
  );
  return found.map((c) => candidateDto(c, names));
}

interface OrderRow {
  orderId: string;
  difference?: string;
}

const textArray = (values: readonly string[]) => sql`${`{${values.join(',')}}`}::text[]`;

/** An order a voucher may be linked in (`OPEN_ORDER_STATES`) of one company, over the alias `so`. */
export const linkableOrder = (entityId: number): SQL =>
  sql`so.entity_id = ${entityId} and so.state = any (${textArray(OPEN_ORDER_STATES)})`;

/**
 * The orders named, in that order, as a person choosing one sees them: the customer and the
 * village as they read customers, what the order still owes in all (as `app.recon_order_balance()`
 * works it out for the candidates: its open payments, or its whole total while none is planned),
 * the largest credit note it takes, what is due of it now and the payment a receipt pays first.
 */
export async function reconOrders(
  ctx: Ctx,
  entityId: number,
  found: readonly OrderRow[],
): Promise<ReconOrderDto[]> {
  if (found.length === 0) return [];
  const ids = sql`${`{${found.map((f) => f.orderId).join(',')}}`}::uuid[]`;
  const rows = (await ctx.tx.execute(sql`
    select so.id as "orderId", so.so_no as "soNo", so.state as "orderState",
           a.name as "customerName", s.village,
           (case when p.planned > 0 then p.owed else so.grand_total end)::numeric(14, 2)::text as owed,
           coalesce(r.room, 0)::numeric(14, 2)::text as "noteRoom",
           p.due_now::numeric(14, 2)::text as "dueNow", p.payment
      from sales_orders so
      left join accounts a on a.id = so.account_id
      left join app.order_note_rooms(${entityId}::smallint, ${ids}) r on r.order_id = so.id
      left join lateral (
        select cs.village from customer_sites cs
         where cs.account_id = so.account_id and cs.archived_at is null
         order by cs.created_at, cs.id
         limit 1) s on true
      left join lateral (
        select count(*) as planned,
               coalesce(sum(m.amount - m.paid_amount) filter (where ${OWING}), 0) as owed,
               coalesce(sum(m.amount - m.paid_amount) filter (where ${OPEN_PAYMENT}), 0) as due_now,
               (array_agg(jsonb_build_object(
                  'label', m.label,
                  'owed', (m.amount - m.paid_amount)::numeric(14, 2)::text)
                  order by coalesce((select f.seq from payment_milestones f where f.id = m.split_from),
                                    m.seq), m.invoiced_on nulls last, m.seq)
                  filter (where ${OWING} and m.amount > m.paid_amount))[1] as payment
          from payment_milestones m
         where m.sales_order_id = so.id and m.entity_id = so.entity_id) p on true
     where so.id = any (${ids})`)) as unknown as ReconOrderDto[];
  const byId = new Map(rows.map((r) => [r.orderId, r]));
  return found.flatMap((f) => {
    const row = byId.get(f.orderId);
    return row === undefined ? [] : [ReconOrderDto.parse(row)];
  });
}

/** A payment not yet met in full, due or not (`OPEN_MILESTONE_STATES`), over the alias `m`. */
export const OWING: SQL = sql`m.state = any (${textArray(OPEN_MILESTONE_STATES)})`;

/**
 * Find the order: the company's orders a voucher may be linked to, of a customer whose name holds
 * the text or whose own number or proforma's holds it, the newest confirmed first. The candidates
 * the platform suggests need a whole number (`searchReconTargets`); this one finds part of it.
 */
export async function searchReconOrders(ctx: Ctx, raw: unknown): Promise<ReconOrderSearchDto> {
  const input = parseQueryInput(SearchReconOrdersInput, raw, 'searchReconOrders');
  requireQueue(ctx, input.entityId);
  const pattern = containsPattern(input.q);
  const found = (await ctx.tx.execute(sql`
    with orders as materialized (
      select so.id, so.so_no, so.account_id, so.confirmed_at
        from sales_orders so
       where ${linkableOrder(input.entityId)}
       ${
         input.creditNote
           ? sql`union
      select so.id, so.so_no, so.account_id, so.confirmed_at
        from order_credit_notes_due d join sales_orders so on so.id = d.sales_order_id
       where d.entity_id = ${input.entityId}`
           : sql``
       }),
    customers as (
      select a.id from accounts a
       where a.id in (select o.account_id from orders o) and a.name ilike ${pattern}),
    bills as (
      select pf.sales_order_id as id from proformas pf
       where pf.entity_id = ${input.entityId} and pf.proforma_no ilike ${pattern})
    select o.id as "orderId" from orders o
     where o.so_no ilike ${pattern}
        or o.account_id in (select c.id from customers c)
        or o.id in (select b.id from bills b)
     order by o.confirmed_at desc, o.id desc
     limit ${RECON_ORDERS_MAX + 1}`)) as unknown as OrderRow[];
  return ReconOrderSearchDto.parse({
    items: await reconOrders(ctx, input.entityId, found.slice(0, RECON_ORDERS_MAX)),
    more: found.length > RECON_ORDERS_MAX,
  });
}

/**
 * The orders of a company whose sum due now, or one payment due on them, is nearest to a sum, the
 * nearest first and then the longest due. No nearness is too far: the difference says how far it
 * is, and a person judges it. Only payments due now are compared, which is what a customer pays.
 */
async function ordersNear(ctx: Ctx, entityId: number, amount: string) {
  const found = (await ctx.tx.execute(sql`
    select so.id as "orderId",
           least(abs(p.due_now - ${amount}::numeric), p.nearest)::numeric(14, 2)::text as difference
      from (select m.sales_order_id, sum(m.amount - m.paid_amount) as due_now,
                   min(abs(m.amount - m.paid_amount - ${amount}::numeric)) as nearest,
                   min(m.due_on) as due_on
              from payment_milestones m
             where m.entity_id = ${entityId} and ${OPEN_PAYMENT}
             group by m.sales_order_id) p
      join sales_orders so on so.id = p.sales_order_id
     where ${linkableOrder(entityId)}
     order by least(abs(p.due_now - ${amount}::numeric), p.nearest), p.due_on, so.id
     limit ${RECON_NEAR_ORDERS_MAX}`)) as unknown as Required<OrderRow>[];
  const differences = new Map(found.map((f) => [f.orderId, f.difference]));
  const orders = await reconOrders(ctx, entityId, found);
  return orders.map((o) => ({ ...o, difference: differences.get(o.orderId) }));
}

/** The orders a credit note is still to be written for, whose sum is nearest to it first. */
async function notesNear(ctx: Ctx, entityId: number, amount: string): Promise<ReconOrderDto[]> {
  const found = (await ctx.tx.execute(sql`
    select d.sales_order_id as "orderId",
           min(abs(d.amount - ${amount}::numeric))::numeric(14, 2)::text as difference
      from order_credit_notes_due d
     where d.entity_id = ${entityId}
     group by d.sales_order_id
     order by min(abs(d.amount - ${amount}::numeric)), min(d.since), d.sales_order_id
     limit ${RECON_NEAR_ORDERS_MAX}`)) as unknown as Required<OrderRow>[];
  const differences = new Map(found.map((f) => [f.orderId, f.difference]));
  const orders = await reconOrders(ctx, entityId, found);
  return orders.map((o) => ({ ...o, difference: differences.get(o.orderId) }));
}

/**
 * Find the order: one waiting voucher of a company as the queue shows it, with the orders that owe
 * nearest to its sum (none for a purchase, which is never linked, or for one gone from Tally). A
 * voucher no longer waiting, or another company's, answers `reconciliation_voucher_missing`.
 */
export async function readReconVoucher(ctx: Ctx, raw: unknown): Promise<ReconVoucherDto> {
  const input = parseQueryInput(ReadReconVoucherInput, raw, 'readReconVoucher');
  requireQueue(ctx, input.entityId);
  const rows = (await ctx.tx.execute(sql`
    select ${QUEUE_COLUMNS}
      from unlinked_vouchers
     where entity_id = ${input.entityId} and id = ${input.voucherId}::uuid`)) as unknown as QueueRow[];
  const [voucher] = await queueItems(ctx, rows);
  if (voucher === undefined) {
    throw new DomainError('not_found', `voucher ${input.voucherId} is not waiting`, {
      reason: 'reconciliation_voucher_missing',
    });
  }
  return ReconVoucherDto.parse({
    voucher,
    near:
      voucher.restricted || voucher.state !== 'unlinked'
        ? []
        : [
            ...(voucher.type === 'credit_note'
              ? await notesNear(ctx, input.entityId, voucher.amount)
              : []),
            ...(await ordersNear(ctx, input.entityId, voucher.amount)),
          ]
            .filter((o, i, all) => all.findIndex((x) => x.orderId === o.orderId) === i)
            .slice(0, RECON_NEAR_ORDERS_MAX),
  });
}
