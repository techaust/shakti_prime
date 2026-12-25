import {
  ApprovePurchaseOrderInput,
  CancelPurchaseOrderInput,
  ClosePurchaseOrderInput,
  CreatePurchaseOrderInput,
  DomainError,
  newId,
  PO_PDF_AS_APPROVED,
  PO_PDF_CANCELLED,
  PurchaseOrderAsRead,
  PurchaseOrderPdfDto,
  PurchaseOrderRefDto,
  PurchaseOrderStateAsRead,
  PurchaseOrderWithRatesAsRead,
  RequestPurchaseOrderPdfInput,
  SendPurchaseOrderInput,
  UpdatePurchaseOrderInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { toPaise } from '../../money/paise';
import { nextDocumentNo } from '../../numbering/next-document-no';
import { requestPurchaseOrderPrint } from '../../procurement/po-pdf';
import { getPurchaseOrderPdf } from '../../queries/procurement/order-queries';
import { readsRates } from '../../queries/procurement/vendor-read';
import {
  activeVendor,
  assertRatesAllowed,
  deliveryHub,
  lockOrder,
  ORDER_CONSTRAINT_REASONS,
  orderLines,
  orderRates,
  orderRecord,
  orderRef,
  orderTransition,
  replaceLinesUnread,
  setOrderState,
  writeLines,
  type KeptRate,
  type LineRow,
} from './po-shared';

/**
 * Purchase orders (docs/03-roadmap-appendix/phase3.md §7.2): drafted and edited with
 * `procurement.po.write`, approved with `procurement.po.approve` (question 5 (a)), sent, cancelled
 * and short-closed with `procurement.po.write`. A rate is written only under the caller's own
 * `procurement.rate.read`; no audit value, event or answer carries a rate or an amount.
 */

const ORDER_AUDIT_FIELDS = [
  'poNo',
  'state',
  'lineCount',
  'expectedAt',
  'poNotes',
  'approvedAt',
  'sentVia',
  'cancelReason',
  'closeReason',
] as const;

/** A draft's lines as they stand, and their rates where the caller reads them. */
interface DraftLines {
  lines: LineRow[];
  rates: Awaited<ReturnType<typeof orderRates>>;
}

async function draftLines(ctx: CommandContext, purchaseOrderId: string): Promise<DraftLines> {
  const lines = await orderLines(ctx, purchaseOrderId);
  const ids = lines.map((l) => l.id);
  return { lines, rates: await orderRates(ctx, ids) };
}

/**
 * What the trail keeps of a draft whose lines were replaced: the items whose quantity is another
 * one, new or gone, each with its quantity before and after, and the items whose rate is another
 * one, by name alone. The rates themselves live only in `po_line_rates`. Of the change of a caller
 * who does not read rates it says that rates were kept (`poRatesKept`), and never of which items.
 */
async function auditedLines(
  ctx: CommandContext,
  was: DraftLines,
  now: DraftLines,
): Promise<{ before: Record<string, unknown>; after: Record<string, unknown> }> {
  const byItem = ({ lines, rates }: DraftLines) =>
    new Map(
      lines.map((l) => [
        l.itemId,
        { qty: Number(l.qty), rate: Number(rates.get(l.id)?.unitRate ?? NaN) },
      ]),
    );
  const [before, after] = [byItem(was), byItem(now)];
  const itemIds = [...new Set([...before.keys(), ...after.keys()])];
  const requantified = itemIds.filter((id) => before.get(id)?.qty !== after.get(id)?.qty);
  const rerated = itemIds.filter((id) => {
    const [old, next] = [before.get(id), after.get(id)];
    return old !== undefined && next !== undefined && !Object.is(old.rate, next.rate);
  });
  if (requantified.length + rerated.length === 0) return { before: {}, after: {} };
  const i = schema.items;
  const skus = new Map(
    (
      await ctx.tx
        .select({ id: i.id, sku: i.sku })
        .from(i)
        .where(inArray(i.id, [...requantified, ...rerated]))
    ).map((item) => [item.id, item.sku]),
  );
  const named = (itemId: string) => ({ itemId, sku: skus.get(itemId) ?? null });
  const quantities = (side: typeof before) =>
    requantified.flatMap((itemId) => {
      const line = side.get(itemId);
      return line === undefined ? [] : [{ ...named(itemId), qty: line.qty }];
    });
  return {
    before: requantified.length === 0 ? {} : { poQuantities: quantities(before) },
    after: {
      ...(requantified.length === 0 ? {} : { poQuantities: quantities(after) }),
      ...(rerated.length === 0 ? {} : { poRatesChanged: rerated.map(named) }),
    },
  };
}

/** The company's code, for the order's number. */
async function entityCode(ctx: CommandContext, entityId: number): Promise<string> {
  const [row] = await ctx.tx
    .select({ code: schema.entities.code })
    .from(schema.entities)
    .where(eq(schema.entities.id, entityId))
    .limit(1);
  if (!row) throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  return row.code;
}

/** `procurement.po.create`: a draft purchase order, numbered from the company's series. */
export const createPurchaseOrder = defineCommand({
  name: 'procurement.po.create',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CreatePurchaseOrderInput,
  output: PurchaseOrderRefDto,
  auditFields: ORDER_AUDIT_FIELDS,
  // The audit row keeps what was asked without any rate, which lives only in `po_line_rates`.
  auditInput: (input) => ({
    entityId: input.entityId,
    vendorId: input.vendorId,
    deliverToWarehouseId: input.deliverToWarehouseId,
    expectedAt: input.expectedAt ?? null,
    lines: input.lines.map((l) => ({ itemId: l.itemId, qty: l.qty })),
  }),
  constraintReasons: ORDER_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    if (!ctx.entityIds.includes(input.entityId)) {
      throw new DomainError('forbidden', 'entity outside the request scope', {
        entityId: input.entityId,
      });
    }
    assertRatesAllowed(ctx, input.lines);
    const vendor = await activeVendor(ctx, input.vendorId);
    const hub = await deliveryHub(ctx, input.deliverToWarehouseId);
    orderTransition(
      ctx,
      {
        state: null,
        lineCount: input.lines.length,
        linesComplete: false,
        grandTotalPaise: null,
        vendorActive: true,
        draftedBy: ctx.principal.id,
      },
      'create',
    );
    const code = await entityCode(ctx, input.entityId);
    const number = await nextDocumentNo(ctx, input.entityId, code, 'purchase_order');
    const id = newId();
    await ctx.tx.insert(schema.purchaseOrders).values({
      id,
      entityId: input.entityId,
      poNo: number.formatted,
      vendorId: vendor.id,
      deliverToWarehouseId: hub.id,
      state: 'draft',
      source: 'manual',
      expectedAt: input.expectedAt ?? null,
      draftedBy: ctx.principal.id,
      vendorStateCode: vendor.stateCode,
      placeOfSupplyStateCode: hub.stateCode,
      notes: input.notes ?? null,
      createdBy: ctx.principal.id,
    });
    const lineCount = await writeLines(
      ctx,
      { id, entityId: input.entityId, vendorId: vendor.id },
      input.lines,
    );
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: id,
      entityId: input.entityId,
      before: null,
      after: {
        poNo: number.formatted,
        state: 'draft',
        lineCount,
        expectedAt: input.expectedAt ?? null,
        vendorId: vendor.id,
        deliverToWarehouseId: hub.id,
      },
    });
    ctx.emit({
      type: 'procurement.po.drafted',
      entityId: input.entityId,
      aggregateType: 'purchase_order',
      aggregateId: id,
      payload: { source: 'manual', vendorId: vendor.id, lineCount },
    });
    return orderRef({ id, entityId: input.entityId, poNo: number.formatted }, 'draft');
  },
});

/**
 * `procurement.po.update`: a draft's hub, expected date, notes and lines. Lines given replace the
 * draft's lines as a set; a line whose rate is left out keeps the rate its item had, read under
 * the caller's own `procurement.rate.read`. Without that grant nothing is read: the database keeps
 * the rate of a line whose item stays in the same purchase unit, the audit row says that rates were
 * kept, and the caller is not told. Whoever writes the draft becomes its drafter. The form sends the draft it opened with (`seen`),
 * since it saves the lines as a set: a draft a colleague changed meanwhile is told first.
 */
export const updatePurchaseOrder = defineCommand({
  name: 'procurement.po.update',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: UpdatePurchaseOrderInput,
  output: PurchaseOrderRefDto,
  auditFields: [...ORDER_AUDIT_FIELDS, 'poQuantities', 'poRatesChanged', 'poRatesKept'],
  // Without `seen`, which holds the rates and the notes the form opened with.
  auditInput: (input) => ({
    purchaseOrderId: input.purchaseOrderId,
    deliverToWarehouseId: input.deliverToWarehouseId,
    expectedAt: input.expectedAt,
    lines: input.lines?.map((l) => ({ itemId: l.itemId, qty: l.qty })),
  }),
  constraintReasons: ORDER_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    assertRatesAllowed(ctx, input.lines ?? []);
    const row = await lockOrder(ctx, input.purchaseOrderId);
    const was = await draftLines(ctx, row.id);
    const before = was.lines;
    const reads = readsRates(ctx.principal);
    await assertAsRead(ctx, {
      seen: input.seen,
      now: {
        ...row,
        lines: before.map((l) => ({ ...l, unitRate: was.rates.get(l.id)?.unitRate ?? null })),
      },
      dto: reads ? PurchaseOrderWithRatesAsRead : PurchaseOrderAsRead,
      // Every change of a draft's lines writes the order too.
      by: lastChangeOf([row]),
    });
    orderTransition(
      ctx,
      {
        state: row.state as 'draft',
        lineCount: input.lines?.length ?? before.length,
        linesComplete: false,
        grandTotalPaise: null,
        vendorActive: true,
        draftedBy: row.draftedBy,
      },
      'update',
    );
    const hub =
      input.deliverToWarehouseId === undefined
        ? { id: row.deliverToWarehouseId, stateCode: row.placeOfSupplyStateCode }
        : await deliveryHub(ctx, input.deliverToWarehouseId);
    const vendor = await activeVendor(ctx, row.vendorId);
    const expectedAt = input.expectedAt === undefined ? row.expectedAt : input.expectedAt;
    const notes = input.notes === undefined ? row.notes : input.notes;
    await ctx.tx
      .update(schema.purchaseOrders)
      .set({
        deliverToWarehouseId: hub.id,
        placeOfSupplyStateCode: hub.stateCode,
        vendorStateCode: vendor.stateCode,
        expectedAt,
        notes,
        draftedBy: ctx.principal.id,
        updatedBy: ctx.principal.id,
      })
      .where(eq(schema.purchaseOrders.id, row.id));

    let lineCount = before.length;
    let ratesKept = false;
    if (input.lines !== undefined && !reads) {
      ({ lineCount, ratesKept } = await replaceLinesUnread(ctx, row.id, input.lines));
    } else if (input.lines !== undefined) {
      // The rates the caller may keep: read under their own grant, by item.
      const kept = new Map<string, KeptRate>();
      for (const line of before) {
        const rate = was.rates.get(line.id);
        if (rate !== undefined) kept.set(line.itemId, rate);
      }
      await ctx.tx.delete(schema.poLines).where(eq(schema.poLines.poId, row.id));
      lineCount = await writeLines(
        ctx,
        { id: row.id, entityId: row.entityId, vendorId: row.vendorId },
        input.lines,
        kept,
      );
    }
    const changed =
      input.lines === undefined
        ? { before: {}, after: {} }
        : await auditedLines(ctx, was, await draftLines(ctx, row.id));
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: {
        lineCount: before.length,
        expectedAt: row.expectedAt,
        poNotes: row.notes,
        deliverToWarehouseId: row.deliverToWarehouseId,
        ...changed.before,
      },
      after: {
        lineCount,
        expectedAt,
        poNotes: notes,
        deliverToWarehouseId: hub.id,
        ...changed.after,
        ...(ratesKept ? { poRatesKept: true } : {}),
      },
    });
    return orderRef(row, 'draft');
  },
});

/**
 * `procurement.po.approve` (question 5 (a)): every line has its rate and GST rate; the approver
 * did not draft the order unless they are an Executive; one who is not an Executive approves only
 * a grand total including GST below `WORKSHOP_DEFAULTS.procurement.poApprovalFromRupees`. The
 * approver reads the rates to weigh the total, so the command also needs `procurement.rate.read`.
 * What is approved is the order they were shown: one whose total or last change is another than
 * `seenTotal` and `seenUpdatedAt` say is refused (`concurrent_change`), whoever approves.
 */
export const approvePurchaseOrder = defineCommand({
  name: 'procurement.po.approve',
  permission: 'procurement.po.approve',
  minScope: 'entity',
  alsoRequires: [{ permission: 'procurement.rate.read', minScope: 'entity' }],
  peopleOnly: true,
  input: ApprovePurchaseOrderInput,
  output: PurchaseOrderRefDto,
  auditFields: ORDER_AUDIT_FIELDS,
  // The total seen stays out of the audit row, as every amount does.
  auditInput: ({ purchaseOrderId, seenUpdatedAt }) => ({ purchaseOrderId, seenUpdatedAt }),
  constraintReasons: ORDER_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const row = await lockOrder(ctx, input.purchaseOrderId);
    const record = await orderRecord(ctx, row);
    const seenPaise = input.seenTotal === null ? null : toPaise(input.seenTotal);
    if (
      record.grandTotalPaise !== seenPaise ||
      row.updatedAt.toISOString() !== new Date(input.seenUpdatedAt).toISOString()
    ) {
      throw new DomainError('conflict', `purchase order ${row.id} changed since it was read`, {
        reason: 'concurrent_change',
      });
    }
    const to = orderTransition(ctx, record, 'approve');
    await setOrderState(ctx, row, to, { approvedBy: ctx.principal.id, approvedAt: ctx.now });
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { state: row.state, approvedAt: null },
      after: { state: to, approvedAt: ctx.now.toISOString() },
    });
    ctx.emit({
      type: 'procurement.po.approved',
      entityId: row.entityId,
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      payload: { vendorId: row.vendorId },
    });
    // The PDF is printed as soon as the order is approved, ready to download or mail.
    requestPurchaseOrderPrint(ctx, row, PO_PDF_AS_APPROVED);
    return orderRef(row, to);
  },
});

/**
 * `procurement.po.send`: by email to one of the vendor's people with an email address, or marked
 * sent by hand. The order is sent at once; the render worker takes `procurement.po.sent`, prints the
 * PDF as approved (or finds it stored) and, by email, mails it to that person, the sender's address
 * to reply to; when it cannot, the order stays sent and the sender is told to send the PDF
 * themselves.
 */
export const sendPurchaseOrder = defineCommand({
  name: 'procurement.po.send',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SendPurchaseOrderInput,
  output: PurchaseOrderRefDto,
  auditFields: ORDER_AUDIT_FIELDS,
  constraintReasons: ORDER_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const row = await lockOrder(ctx, input.purchaseOrderId);
    const to = orderTransition(ctx, await orderRecord(ctx, row), 'send');
    if (input.vendorContactId !== undefined) {
      const c = schema.vendorContacts;
      const [contact] = await ctx.tx
        .select({ id: c.id, email: c.email })
        .from(c)
        .where(and(eq(c.id, input.vendorContactId), eq(c.vendorId, row.vendorId)))
        .limit(1);
      // Taken off the vendor's people since the page listed them, or given another address.
      if (!contact) {
        throw new DomainError('conflict', 'the vendor’s people were changed meanwhile', {
          reason: 'purchase_order_contact_gone',
        });
      }
      if (contact.email === null) {
        throw new DomainError('validation_failed', 'the vendor’s person has no email address', {
          reason: 'purchase_order_contact_email_missing',
        });
      }
    }
    await setOrderState(ctx, row, to, { sentAt: ctx.now, sentVia: input.via });
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { state: row.state, sentVia: null },
      after: { state: to, sentVia: input.via, vendorContactId: input.vendorContactId ?? null },
    });
    ctx.emit({
      type: 'procurement.po.sent',
      entityId: row.entityId,
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      payload: {
        vendorId: row.vendorId,
        via: input.via,
        vendorContactId: input.vendorContactId ?? null,
        sentBy: ctx.principal.id,
      },
    });
    return orderRef(row, to);
  },
});

/**
 * `procurement.po.cancel`: a draft, approved or sent order, with a reason. The page sends the state
 * it showed (`seen`): a draft that went to the vendor meanwhile is not cancelled as one.
 */
export const cancelPurchaseOrder = defineCommand({
  name: 'procurement.po.cancel',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: CancelPurchaseOrderInput,
  output: PurchaseOrderRefDto,
  auditFields: ORDER_AUDIT_FIELDS,
  constraintReasons: ORDER_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const row = await lockOrder(ctx, input.purchaseOrderId);
    await assertAsRead(ctx, {
      seen: input.seen,
      now: { state: row.state },
      dto: PurchaseOrderStateAsRead,
      by: lastChangeOf([row]),
    });
    const to = orderTransition(ctx, await orderRecord(ctx, row), 'cancel', {
      reason: input.reason,
    });
    await setOrderState(ctx, row, to, { cancelReason: input.reason });
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { state: row.state, cancelReason: null },
      after: { state: to, cancelReason: input.reason },
    });
    ctx.emit({
      type: 'procurement.po.cancelled',
      entityId: row.entityId,
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      payload: { vendorId: row.vendorId },
    });
    // An order cancelled after its approval prints again, marked cancelled; a draft never printed.
    if (row.approvedAt !== null) requestPurchaseOrderPrint(ctx, row, PO_PDF_CANCELLED);
    return orderRef(row, to);
  },
});

/** `procurement.po.close`: a partly or fully received order, closed with a reason. */
export const closePurchaseOrder = defineCommand({
  name: 'procurement.po.close',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: ClosePurchaseOrderInput,
  output: PurchaseOrderRefDto,
  auditFields: ORDER_AUDIT_FIELDS,
  constraintReasons: ORDER_CONSTRAINT_REASONS,
  async handler(ctx, input) {
    const row = await lockOrder(ctx, input.purchaseOrderId);
    const to = orderTransition(ctx, await orderRecord(ctx, row), 'close', {
      reason: input.reason,
    });
    await setOrderState(ctx, row, to, { closeReason: input.reason });
    ctx.audit({
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { state: row.state, closeReason: null },
      after: { state: to, closeReason: input.reason },
    });
    ctx.emit({
      type: 'procurement.po.closed',
      entityId: row.entityId,
      aggregateType: 'purchase_order',
      aggregateId: row.id,
      payload: { vendorId: row.vendorId, shortClosed: row.state === 'partially_received' },
    });
    return orderRef(row, to);
  },
});

/**
 * `procurement.po.pdf.request`: a person who reads supplier rates asks for an order's PDF (review
 * R2). It answers the file of the version the order prints now, `ready` once the render worker
 * stored it; otherwise it asks the worker to print it, and the screen waits for that file. A
 * draft, an order never approved, or one the person may not read is `not_found`. Nothing changes,
 * so nothing is audited.
 */
export const requestPurchaseOrderPdf = defineCommand({
  name: 'procurement.po.pdf.request',
  permission: 'procurement.rate.read',
  minScope: 'entity',
  peopleOnly: true,
  input: RequestPurchaseOrderPdfInput,
  output: PurchaseOrderPdfDto,
  auditFields: [],
  auditWhen: 'changed',
  async handler(ctx, input) {
    const pdf = await getPurchaseOrderPdf(ctx, input);
    const ready = pdf.file?.status === 'ready' && pdf.file.deletedAt === null;
    if (!ready) {
      requestPurchaseOrderPrint(
        ctx,
        { id: pdf.purchaseOrderId, entityId: pdf.entityId },
        pdf.version,
      );
    }
    return {
      purchaseOrderId: pdf.purchaseOrderId,
      entityId: pdf.entityId,
      fileId: pdf.fileId,
      ready,
    };
  },
});
