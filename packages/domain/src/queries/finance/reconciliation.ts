import {
  DomainError,
  SearchReconTargetsInput,
  LinkedVoucherDto,
  LinkedVoucherPageDto,
  ReconCandidateDto,
  ReconQueueInput,
  ReconQueueItemDto,
  ReconQueuePageDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

// TC3 the review queue (`/finance/reconciliation`, docs/03-roadmap-appendix/phase5.md §7.1):
// Accounts (`finance.recon.write`) see a company's Tally vouchers the platform could not match,
// with the orders each could belong to, and the vouchers linked, newest first, to undo a wrong
// link. The waiting ones come from `unlinked_vouchers`, under the caller's own rights on the Tally
// mirror (a purchase only with `procurement.rate.read`); the candidates from
// `app.recon_candidates()`, their customers' names as the caller reads customers.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireQueue(ctx: Ctx, entityId: number): void {
  checkPermission(ctx.principal, 'finance.recon.write', 'entity');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

const QueueCursor = z.object({ date: z.iso.date(), id: z.uuid() }).strict();
const LinkedCursor = z.object({ at: z.string().min(1).max(40), id: z.uuid() }).strict();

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
  state: 'unlinked' | 'tombstoned';
  restricted: boolean;
}

/**
 * The query `listReconQueue` runs, unexecuted, so the plan can be read: one company's waiting
 * vouchers, newest first, keyset by date and id.
 */
export function reconQueueQuery(
  ctx: Ctx,
  input: { entityId: number; cursor?: string | undefined; limit: number },
) {
  requireQueue(ctx, input.entityId);
  const after = input.cursor === undefined ? undefined : decodeCursor(QueueCursor, input.cursor);
  return sql`
    select id, entity_id, tally_company, type, voucher_no, voucher_date::text as voucher_date,
           party_name, party_gstin, buyer_order_no, amount::numeric(14, 2)::text as amount, state,
           restricted
      from unlinked_vouchers
     where entity_id = ${input.entityId}
       ${
         after === undefined
           ? sql``
           : sql`and (voucher_date, id) < (${after.date}::date, ${after.id}::uuid)`
       }
     order by voucher_date desc, id desc
     limit ${input.limit + 1}`;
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
  const found = new Map<string, CandidateRow[]>();
  for (const r of page) {
    if (r.restricted || r.state !== 'unlinked') continue;
    found.set(r.id, await candidatesOf(ctx, r.entity_id, r.buyer_order_no, r.party_gstin));
  }
  const names = await customerNames(
    ctx,
    [...found.values()].flat().map((c) => c.accountId),
  );
  const last = page.at(-1);
  return ReconQueuePageDto.parse({
    items: page.map((r) =>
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
        state: r.state,
        restricted: r.restricted,
        candidates: (found.get(r.id) ?? [])
          .slice(0, CANDIDATES_SHOWN)
          .map((c) => candidateDto(c, names)),
      }),
    ),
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
  linked_at: string;
}

/**
 * The query `listLinkedVouchers` runs, unexecuted: one company's linked vouchers, newest link
 * first, each with its live link and its order's number as the caller reads orders.
 */
export function linkedVouchersQuery(
  ctx: Ctx,
  input: { entityId: number; cursor?: string | undefined; limit: number },
) {
  requireQueue(ctx, input.entityId);
  const after = input.cursor === undefined ? undefined : decodeCursor(LinkedCursor, input.cursor);
  return sql`
    select v.id, v.entity_id, v.type, v.voucher_no, v.voucher_date::text as voucher_date,
           v.party_name, v.amount::numeric(14, 2)::text as amount, l.id as link_id,
           l.sales_order_id as order_id, so.so_no, l.ref_type, l.method,
           l.applied::numeric(14, 2)::text as applied,
           to_char(v.state_changed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
             as linked_at
      from tally_vouchers v
      join reconciliation_links l
        on l.tally_voucher_id = v.id and l.reverses_id is null
       and not exists (select 1 from reconciliation_links u where u.reverses_id = l.id)
      left join sales_orders so on so.id = l.sales_order_id
     where v.entity_id = ${input.entityId} and v.state = 'linked'
       ${
         after === undefined
           ? sql``
           : sql`and (v.state_changed_at, v.id) < (${after.at}::timestamptz, ${after.id}::uuid)`
       }
     order by v.state_changed_at desc, v.id desc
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
        linkedAt: r.linked_at,
      }),
    ),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.linked_at, id: last.id })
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
