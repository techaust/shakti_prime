import {
  DomainError,
  RETURN_REFUSALS,
  ReturnKindSchema,
  ReturnStateSchema,
  type ReturnKind,
  type ReturnRefusal,
  type ReturnState,
} from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import type { Requirement } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';
import { dispatchRefusal } from './dispatch-shared';

/**
 * What the return and leftover commands share (R2, docs/03-roadmap-appendix/phase3.md §9.1): the
 * grant of each kind of return, the return as the caller reads it, the definers' refusals as
 * domain errors, and the audit of the movements a definer posted (ids, reasons, quantities and
 * serial numbers, never a cost).
 */

/** A customer return is the Inventory Manager's stock work; a supplier return, a receipt's. */
export const RETURN_GRANT: Readonly<Record<ReturnKind, Requirement>> = {
  customer: { permission: 'inventory.stock.adjust', minScope: 'entity' },
  supplier: { permission: 'procurement.grn.write', minScope: 'entity' },
};

const REFUSALS: ReadonlySet<string> = new Set(RETURN_REFUSALS);

/** Refusals that mean the row is not there for the caller. */
const MISSING: ReadonlySet<ReturnRefusal> = new Set<ReturnRefusal>([
  'return_missing',
  'surplus_lot_missing',
]);

/** Refusals a person acts on as the state of the return, its order, its stock or its lots. */
const CONFLICTS: ReadonlySet<ReturnRefusal> = new Set<ReturnRefusal>([
  'stock_return_transition_not_allowed',
  'return_dispatch_invalid',
  'return_receipt_invalid',
  'return_order_state',
  'return_order_closed',
  'return_serial_invalid',
  'return_exceeds_delivered',
  'return_exceeds_received',
  'return_quarantine_bin_missing',
  'return_dispose_exceeds',
  'return_answer_dispatched',
  'return_answer_noted',
  'surplus_bin_missing',
  'surplus_source_invalid',
  'surplus_serial_invalid',
  'surplus_exceeds_delivered',
  'surplus_lot_not_available',
  'surplus_exceeds_lot',
  'surplus_reuse_exceeds',
  'surplus_dispatch_invalid',
  'surplus_serial_on_dispatch',
  'surplus_serial_on_return',
]);

/** The facts a refusal may carry to a screen: ids, codes and serial numbers, never a cost. */
const FACTS = ['itemId', 'sku', 'serialNo'] as const;

function facts(detail: unknown): Record<string, unknown> {
  if (typeof detail !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(detail);
    if (parsed === null || typeof parsed !== 'object') return {};
    const out: Record<string, unknown> = {};
    for (const key of FACTS) {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value === 'string') out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * A return or leftover definer's refusal as a domain error with its catalogue reason, or the
 * dispatch definers' (the e-way bill gate, a dispatch's state) or the ledger's, or undefined.
 */
export function returnRefusal(e: unknown): DomainError | undefined {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  if (cause instanceof Error) {
    const failure = cause as { code?: unknown; constraint_name?: unknown; detail?: unknown };
    if (
      failure.code === '23514' &&
      typeof failure.constraint_name === 'string' &&
      REFUSALS.has(failure.constraint_name)
    ) {
      const reason = failure.constraint_name as ReturnRefusal;
      const code = MISSING.has(reason)
        ? 'not_found'
        : CONFLICTS.has(reason)
          ? 'conflict'
          : 'validation_failed';
      return new DomainError(
        code,
        `return refused: ${reason}`,
        { ...facts(failure.detail), reason },
        { cause: e },
      );
    }
  }
  return dispatchRefusal(e);
}

/** Runs a return or leftover definer in the caller's transaction, a refusal thrown with its reason. */
export async function returnCall<T>(tx: RequestTx, query: SQL): Promise<T[]> {
  try {
    return (await tx.execute(query)) as unknown as T[];
  } catch (e) {
    throw returnRefusal(e) ?? e;
  }
}

/** A return as its commands read it. */
export interface ReturnFacts {
  id: string;
  entityId: number;
  returnNo: number;
  kind: ReturnKind;
  state: ReturnState;
  dispatchId: string | null;
  goodsReceiptId: string | null;
  salesOrderId: string | null;
  purchaseOrderId: string | null;
}

interface ReturnRow {
  id: string;
  entityId: number;
  returnNo: number;
  kind: string;
  state: string;
  dispatchId: string | null;
  goodsReceiptId: string | null;
  salesOrderId: string | null;
  purchaseOrderId: string | null;
}

/**
 * The return as the caller reads it in the request's company (row security decides);
 * `return_missing` when it is not there for the caller.
 */
export async function readReturn(
  ctx: CommandContext,
  entityId: number,
  returnId: string,
): Promise<ReturnFacts> {
  requireEntity(ctx, entityId);
  const [row] = (await ctx.tx.execute(sql`
    select r.id, r.entity_id as "entityId", r.return_no as "returnNo", r.kind, r.state,
           r.dispatch_id as "dispatchId", r.goods_receipt_id as "goodsReceiptId",
           d.sales_order_id as "salesOrderId", g.po_id as "purchaseOrderId"
      from stock_returns r
      left join dispatches d on d.id = r.dispatch_id
      left join goods_receipts g on g.id = r.goods_receipt_id
     where r.id = ${returnId}`)) as unknown as ReturnRow[];
  if (row?.entityId !== entityId) {
    throw new DomainError('not_found', `return ${returnId} is not visible`, {
      reason: 'return_missing',
    });
  }
  return {
    id: row.id,
    entityId: row.entityId,
    returnNo: row.returnNo,
    kind: ReturnKindSchema.parse(row.kind),
    state: ReturnStateSchema.parse(row.state),
    dispatchId: row.dispatchId,
    goodsReceiptId: row.goodsReceiptId,
    salesOrderId: row.salesOrderId,
    purchaseOrderId: row.purchaseOrderId,
  };
}

/** A return's lines' total quantity, in the stock unit, three decimals. */
export async function returnQty(tx: RequestTx, returnId: string): Promise<string> {
  const [row] = (await tx.execute(
    sql`select coalesce(sum(qty), 0)::numeric(12, 3)::text as qty
          from stock_return_lines where return_id = ${returnId}`,
  )) as unknown as { qty: string }[];
  return row?.qty ?? '0.000';
}

/**
 * Audits each movement a definer posted, with its reason, quantity and serial number: never a
 * cost.
 */
export async function auditMoves(
  ctx: CommandContext,
  entityId: number,
  movementIds: readonly string[],
): Promise<void> {
  if (movementIds.length === 0) return;
  const moved = (await ctx.tx.execute(sql`
    select m.id, m.reason, m.qty::text as qty, s.serial_no as "serialNo"
      from stock_movements m
      left join serials s on s.id = m.serial_id
     where m.id = any (${`{${movementIds.join(',')}}`}::uuid[])
     order by m.id`)) as unknown as {
    id: string;
    reason: string;
    qty: string;
    serialNo: string | null;
  }[];
  for (const m of moved) {
    ctx.audit({
      aggregateType: 'stock_movement',
      aggregateId: m.id,
      entityId,
      before: null,
      after: { stockReason: m.reason, quantity: Number(m.qty), serialNo: m.serialNo },
    });
  }
}

/** A line of a return or a leftover log as its definer reads it (snake_case keys). */
export function linesJson(
  lines: readonly {
    sourceLineId?: string;
    itemId?: string;
    qty?: string | undefined;
    serialNos?: readonly string[] | undefined;
    binId?: string | undefined;
  }[],
): string {
  return JSON.stringify(
    lines.map((l) => ({
      ...(l.sourceLineId === undefined ? {} : { source_line_id: l.sourceLineId }),
      ...(l.itemId === undefined ? {} : { item_id: l.itemId }),
      qty: l.qty ?? null,
      serial_nos: l.serialNos ?? null,
      bin_id: l.binId ?? null,
    })),
  );
}

/** A serial number as one element of a Postgres text array literal. */
export function textArray(values: readonly string[]): string {
  return `{${values.map((v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')}}`;
}
