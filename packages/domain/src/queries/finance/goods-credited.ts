import {
  CreditNotesDueCountDto,
  CreditNotesDuePageDto,
  type CreditNoteDueRowDto,
  DomainError,
  hasGrant,
  ListCreditNotesDueInput,
  OrderGoodsCreditedDto,
  ReadOrderGoodsCreditedInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';

// Credit notes to write (docs/runs/phase7/fu-goods-and-money.md, point 3): what waits is worked out in
// one place, the view `order_credit_notes_due`, which reads as its caller does.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const Cursor = z.object({ at: CursorTimeSchema, id: z.uuid() }).strict();

function requireAccounts(ctx: Ctx, entityId: number): void {
  checkPermission(ctx.principal, 'finance.payment.write', 'entity');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** The credit notes of a company still to write that a search finds; the tab's count asks it too. */
export const creditNotesDue = (entityId: number, q: string | undefined): SQL => {
  const pattern = q === undefined ? undefined : containsPattern(q);
  return sql`from order_credit_notes_due d
      join sales_orders so on so.id = d.sales_order_id and so.entity_id = d.entity_id
      left join accounts a on a.id = so.account_id
     where d.entity_id = ${entityId}
       ${pattern === undefined ? sql`` : sql`and (so.so_no ilike ${pattern} or a.name ilike ${pattern})`}`;
};

/** A sale of Tally's stands on the order `so`, so its goods were invoiced, at least in part. */
const INVOICED = sql`exists (
             select 1 from reconciliation_links l
               join tally_vouchers v on v.id = l.tally_voucher_id and v.type = 'sales'
              where l.sales_order_id = so.id and l.reverses_id is null
                and not exists (select 1 from reconciliation_links u where u.reverses_id = l.id))`;

/** What a row is placed by: the credited goods, or for a cancelled order's sale the order. */
export const CREDIT_NOTE_ROW = sql`coalesce(d.credited_id, so.id)`;

/** The query of one page, unexecuted, so its plan can be read. */
export function creditNotesDueQuery(input: z.output<typeof ListCreditNotesDueInput>): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(Cursor, input.cursor);
  return sql`
    select so.id as "orderId", so.so_no as "soNo", so.state as "orderState",
           so.account_id as "accountId", a.name as "customerName", d.credited_id as "creditedId",
           d.amount::text as amount, to_json(d.since)#>>'{}' as since, ${INVOICED} as invoiced,
           ${microsecondText(sql`d.since`)} as at, ${CREDIT_NOTE_ROW} as "rowId"
      ${creditNotesDue(input.entityId, input.q)}
       ${after === undefined ? sql`` : sql`and (d.since, ${CREDIT_NOTE_ROW}) > (${cursorTime(after.at)}, ${after.id}::uuid)`}
     order by d.since, ${CREDIT_NOTE_ROW}
     limit ${input.limit + 1}`;
}

const iso = (at: string): string => new Date(at).toISOString();

/**
 * Tally work, Credit notes to write (`finance.payment.write` in the company): goods that came back and
 * were credited, and the sales of orders cancelled since, the longest waiting first.
 */
export async function listCreditNotesDue(ctx: Ctx, raw: unknown): Promise<CreditNotesDuePageDto> {
  const input = parseQueryInput(ListCreditNotesDueInput, raw, 'finance.credit_notes_due.list');
  requireAccounts(ctx, input.entityId);
  const rows = (await ctx.tx.execute(
    creditNotesDueQuery(input),
  )) as unknown as (CreditNoteDueRowDto & {
    at: string;
    rowId: string;
  })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return CreditNotesDuePageDto.parse({
    items: page.map((row) => ({
      orderId: row.orderId,
      soNo: row.soNo,
      orderState: row.orderState,
      accountId: row.accountId,
      customerName: row.customerName,
      creditedId: row.creditedId,
      amount: row.amount,
      since: iso(row.since),
      invoiced: row.invoiced,
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.at, id: last.rowId })
        : null,
  });
}

/** How many credit notes one company is still to write, and for how much, for Accounts' Home. */
export async function countCreditNotesDue(
  ctx: Ctx,
  entityId: number,
): Promise<CreditNotesDueCountDto> {
  requireAccounts(ctx, entityId);
  const [row] = (await ctx.tx.execute(sql`
    select count(*)::int as notes, coalesce(sum(d.amount), 0)::numeric(14, 2)::text as amount
      ${creditNotesDue(entityId, undefined)}`)) as unknown as { notes: number; amount: string }[];
  return CreditNotesDueCountDto.parse({ entityId, ...row });
}

/**
 * One order's goods that came back and were credited: the credit notes still to write, and what
 * Accounts said was never invoiced, for whoever reads the order's payments (`finance.read` over the
 * order, as its Payments tab).
 */
export async function readOrderGoodsCredited(
  ctx: Ctx,
  raw: unknown,
): Promise<OrderGoodsCreditedDto> {
  const input = parseQueryInput(ReadOrderGoodsCreditedInput, raw, 'finance.order.goods_credited');
  checkPermission(ctx.principal, 'finance.read', 'own');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const [row] = (await ctx.tx.execute(sql`
    select so.id as "orderId",
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'creditedId', d.credited_id, 'amount', d.amount::text,
                      'since', to_char(d.since at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                      'invoiced', ${INVOICED}) order by d.since, d.credited_id)
               from order_credit_notes_due d where d.sales_order_id = so.id), '[]'::jsonb) as due,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', c.id, 'amount', c.amount::text, 'note', c.note,
                      'at', to_char(c.never_invoiced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                      'byName', p.display_name) order by c.never_invoiced_at desc, c.id desc)
               from order_goods_credited c
               left join principals p on p.id = c.never_invoiced_by
              where c.sales_order_id = so.id and c.never_invoiced_at is not null), '[]'::jsonb)
             as "neverInvoiced"
      from sales_orders so
     where so.id = ${input.orderId} and so.entity_id = ${input.entityId}`)) as unknown as object[];
  if (row === undefined) {
    throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  return OrderGoodsCreditedDto.parse({
    ...row,
    canAnswer:
      hasGrant(ctx.principal.permissions, 'finance.payment.write', 'entity') &&
      hasGrant(ctx.principal.permissions, 'finance.recon.write', 'entity'),
  });
}
