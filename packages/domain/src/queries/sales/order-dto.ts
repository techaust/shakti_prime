import {
  AccountTypeSchema,
  DomainError,
  hasGrant,
  SalesOrderDto,
  SalesOrderRowDto,
  SalesOrderStateSchema,
  SupplyKindSchema,
  type AccountType,
  type CreditHoldDto,
  type Principal,
  type SalesOrderState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { alias } from 'drizzle-orm/pg-core';
import { and, asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { creditHoldLifted, mayConfirmOrder } from '../../sales/credit-facts';
import { transition } from '../../state-machines/define-machine';
import {
  salesOrderMachine,
  type SalesOrderEvent,
  type SalesOrderRecord,
} from '../../state-machines/machines/sales-order';
import { toLineDto } from './line-dto';
import { holdToday } from './order-credit';
import type { QuoteReadContext } from './quote-facts';

/** One order's row as the reads select it. */
export const SALES_ORDER_ROW_COLUMNS = {
  id: schema.salesOrders.id,
  entityId: schema.salesOrders.entityId,
  soNo: schema.salesOrders.soNo,
  opportunityId: schema.salesOrders.opportunityId,
  quoteId: schema.salesOrders.quoteId,
  accountId: schema.salesOrders.accountId,
  customerName: schema.accounts.name,
  state: schema.salesOrders.state,
  creditHeldAt: schema.salesOrders.creditHeldAt,
  grandTotal: schema.salesOrders.grandTotal,
  createdAt: schema.salesOrders.createdAt,
};

export function toSalesOrderRow(row: {
  id: string;
  entityId: number;
  soNo: string;
  opportunityId: string | null;
  quoteId: string | null;
  accountId: string;
  customerName: string;
  state: string;
  creditHeldAt: Date | null;
  grandTotal: string;
  createdAt: Date;
}): SalesOrderRowDto {
  return SalesOrderRowDto.parse({
    id: row.id,
    entityId: row.entityId,
    soNo: row.soNo,
    opportunityId: row.opportunityId,
    quoteId: row.quoteId,
    accountId: row.accountId,
    customerName: row.customerName,
    state: SalesOrderStateSchema.parse(row.state),
    // Only a draft is held: a cancelled order is not, whatever it was before (DOM-5).
    creditHeld: row.state === 'draft' && row.creditHeldAt !== null,
    grandTotal: row.grandTotal,
    createdAt: row.createdAt.toISOString(),
  });
}

/**
 * A hold as the order page shows it, or null when the order is not held: only a draft is (an order
 * cancelled before the cancel cleared its hold is not, DOM-5). It is told as it stands today and not
 * as on the day it was held, so that no page names a debt that is paid; what the check found that
 * day stays on the order (`credit_hold_json`). Why it is held, and at what figures, only for whoever
 * may read them (`holdToday()`); to everybody else the hold says that the order waits and since when.
 */
async function creditHoldOf(
  ctx: Parameters<typeof holdToday>[0],
  row: Parameters<typeof holdToday>[1] & { state: string; creditHeldAt: Date | null },
  accountType: AccountType,
): Promise<CreditHoldDto | null> {
  if (row.state !== 'draft' || row.creditHeldAt === null) return null;
  const hold: CreditHoldDto = {
    reason: null,
    heldAt: row.creditHeldAt.toISOString(),
    lifted: false,
    limit: null,
    exposure: null,
    invoiceNo: null,
    invoiceAgeDays: null,
    creditDays: null,
  };
  const today = await holdToday(ctx, row);
  if (today === null) {
    const told =
      hasGrant(ctx.principal.permissions, 'sales.credit.write', 'entity') ||
      (hasGrant(ctx.principal.permissions, 'sales.order.confirm', 'own') &&
        (await mayConfirmOrder(ctx.tx, row.id)));
    return { ...hold, lifted: told && (await creditHoldLifted(ctx.tx, row, accountType, ctx.now)) };
  }
  switch (today.hold) {
    case null:
      return { ...hold, lifted: true };
    case 'credit_limit_missing':
      return { ...hold, reason: today.hold };
    case 'credit_limit_exceeded':
      return {
        ...hold,
        reason: today.hold,
        limit: today.limit,
        exposure: today.owesWithOrder,
      };
    case 'credit_overdue':
      return {
        ...hold,
        reason: today.hold,
        invoiceNo: today.oldestInvoiceNo,
        invoiceAgeDays: today.oldestInvoiceAgeDays,
        creditDays: today.creditDays,
      };
  }
}

/**
 * A saved order as the sales order machine reads it for a move other than confirm, whose credit
 * facts the confirmation loads itself: these facts pass the check (no dealer is read).
 */
export function salesOrderRecordOf(
  row: Pick<
    typeof schema.salesOrders.$inferSelect,
    'state' | 'quoteId' | 'grandTotal' | 'creditHeldAt' | 'creditReleaseBy' | 'creditReleaseReason'
  >,
  accountType: AccountType,
): SalesOrderRecord {
  return {
    state: SalesOrderStateSchema.parse(row.state),
    accountType,
    fromAcceptedQuote: row.quoteId !== null,
    credit: {
      accountType: 'household',
      creditLimit: null,
      creditDays: null,
      outstanding: '0.00',
      confirmedUnpaid: '0.00',
      orderValue: row.grandTotal,
      oldestUnpaidInvoiceDate: null,
      oldestUnpaidInvoiceNo: null,
    },
    creditHeld: row.state === 'draft' && row.creditHeldAt !== null,
    creditRelease:
      row.creditReleaseBy === null || row.creditReleaseReason === null
        ? null
        : { by: row.creditReleaseBy, reason: row.creditReleaseReason },
    // A dispatch is read by the order page itself (readSalesOrder); the Tally link and payments
    // arrive in Phase 5.
    hasActiveDispatch: false,
    voucherLinked: false,
    balanceDue: row.grandTotal,
  };
}

/** A reason stands in, so the check asks only whether a person may make the move now. */
const GIVEN = 'given when asked';

/**
 * When a person last moved the order: its state, its hold or its release, each of which names its
 * person in `updated_by`. The row's own last write may be the plan of its payments.
 */
function lastMoveAt(row: {
  stateChangedAt: Date;
  creditHeldAt: Date | null;
  creditReleasedAt: Date | null;
}): Date {
  const moves = [row.stateChangedAt, row.creditHeldAt, row.creditReleasedAt];
  return new Date(Math.max(...moves.map((at) => at?.getTime() ?? 0)));
}

/** Whether the machine lets this principal fire `event` on the order now. */
function allows(principal: Principal, record: SalesOrderRecord, event: SalesOrderEvent, now: Date) {
  try {
    transition(salesOrderMachine, record, event, {
      actor: { kind: 'principal', principal },
      now,
      params: { reason: GIVEN },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * One order with its lines (the order page), as the caller reads it under RLS: `not_found` with
 * `order_missing` when the caller cannot read it or it is of another company. What the caller may
 * do with it is worked out by the sales order machine on the stored state; the commands check
 * again, and a confirmation runs the credit check then.
 */
export async function readSalesOrder(
  ctx: Pick<QuoteReadContext, 'tx' | 'principal' | 'entityIds' | 'now'>,
  entityId: number,
  orderId: string,
): Promise<SalesOrderDto> {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const so = schema.salesOrders;
  const a = schema.accounts;
  const t = schema.priceTiers;
  const q = schema.quotes;
  const maker = alias(schema.principals, 'maker');
  const confirmer = alias(schema.principals, 'confirmer');
  const releaser = alias(schema.principals, 'releaser');
  const changer = alias(schema.principals, 'changer');
  const [row] = await ctx.tx
    .select({
      ...getTableColumns(so),
      customerName: a.name,
      tierName: t.name,
      quoteNo: q.quoteNo,
      createdByName: maker.displayName,
      confirmedByName: confirmer.displayName,
      releasedByName: releaser.displayName,
      changedByName: changer.displayName,
    })
    .from(so)
    .innerJoin(a, eq(a.id, so.accountId))
    .leftJoin(t, eq(t.id, so.tierId))
    .leftJoin(q, eq(q.id, so.quoteId))
    .leftJoin(maker, eq(maker.id, so.createdBy))
    .leftJoin(confirmer, eq(confirmer.id, so.confirmedBy))
    .leftJoin(releaser, eq(releaser.id, so.creditReleaseBy))
    .leftJoin(changer, and(eq(changer.id, so.updatedBy), eq(changer.kind, 'user')))
    .where(and(eq(so.id, orderId), eq(so.entityId, entityId)))
    .limit(1);
  if (!row) {
    throw new DomainError('not_found', `order ${orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  const l = schema.salesOrderLines;
  const lines = await ctx.tx
    .select()
    .from(l)
    .where(eq(l.salesOrderId, orderId))
    .orderBy(asc(l.position));
  const accountType = AccountTypeSchema.parse(row.accountType);
  const state: SalesOrderState = SalesOrderStateSchema.parse(row.state);
  // R2: an order with a dispatch in draft, ready or in transit, or anything delivered still with
  // the customer, is not cancelled, as `sales.order.cancel` reads it; only an order past its
  // draft can have one.
  let hasActiveDispatch = false;
  if (state === 'confirmed' || state === 'partially_dispatched' || state === 'dispatched') {
    const [dispatched] = (await ctx.tx.execute(
      sql`select app.order_dispatch_active(${row.id}::uuid) as active`,
    )) as unknown as { active: boolean }[];
    hasActiveDispatch = dispatched?.active === true;
  }
  const record = { ...salesOrderRecordOf(row, accountType), hasActiveDispatch };
  const creditHold = await creditHoldOf(ctx, row, accountType);
  const mayConfirm =
    hasGrant(ctx.principal.permissions, 'sales.order.confirm', 'own') &&
    allows(ctx.principal, record, 'confirm', ctx.now);
  return SalesOrderDto.parse({
    id: row.id,
    entityId: row.entityId,
    soNo: row.soNo,
    quoteId: row.quoteId,
    quoteNo: row.quoteNo,
    opportunityId: row.opportunityId,
    accountId: row.accountId,
    customerName: row.customerName,
    accountType,
    siteId: row.siteId,
    tierId: row.tierId,
    // The tier's name only for a caller who reads the price tiers, as on the quote page.
    tierName: hasGrant(ctx.principal.permissions, 'pricing.read', 'own') ? row.tierName : null,
    priceListId: row.priceListId,
    placeOfSupplyState: row.placeOfSupplyState,
    supplyKind: SupplyKindSchema.parse(row.supplyKind),
    state,
    lines: lines.map(toLineDto),
    totals: {
      subtotal: row.subtotal,
      cgst: row.cgst,
      sgst: row.sgst,
      igst: row.igst,
      taxTotal: row.taxTotal,
      roundOff: row.roundOff,
      grandTotal: row.grandTotal,
    },
    createdAt: row.createdAt.toISOString(),
    createdByName: row.createdByName,
    stateChangedAt: row.stateChangedAt.toISOString(),
    lastChange: { at: lastMoveAt(row).toISOString(), byName: row.changedByName },
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    confirmedByName: row.confirmedByName,
    creditHold,
    creditRelease:
      row.creditReleasedAt === null || row.creditReleaseReason === null
        ? null
        : {
            byName: row.releasedByName,
            reason: row.creditReleaseReason,
            releasedAt: row.creditReleasedAt.toISOString(),
          },
    cancelReason: row.cancelReason,
    // Confirm runs the credit check itself; here the move and the permission are asked, and of a
    // held order also whether that check would pass now, so Confirm never only holds it again.
    canConfirm:
      mayConfirm &&
      (creditHold === null || (creditHold.lifted && (await mayConfirmOrder(ctx.tx, row.id)))),
    canRelease:
      hasGrant(ctx.principal.permissions, 'sales.credit.release', 'all') &&
      allows(ctx.principal, record, 'credit.release', ctx.now),
    canCancel:
      hasGrant(ctx.principal.permissions, 'sales.order.cancel', 'entity') &&
      allows(ctx.principal, record, 'cancel', ctx.now),
  });
}
