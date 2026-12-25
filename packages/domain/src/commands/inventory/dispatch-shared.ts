import {
  DISPATCH_GATE_REFUSALS,
  DISPATCH_REFUSALS,
  DispatchKindSchema,
  DispatchStateSchema,
  DomainError,
  type DispatchGateRefusal,
  type DispatchKind,
  type DispatchRefusal,
  type DispatchState,
  type Money,
} from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import {
  dispatchPaymentGate,
  type DispatchGateFacts,
} from '../../queries/inventory/dispatch-gates';
import type { DispatchRecord } from '../../state-machines/machines/dispatch';
import { stockRefusal } from '../../stock/move';
import { requireEntity } from '../crm/opportunity-shared';

/**
 * What the dispatch commands share (D2, docs/03-roadmap-appendix/phase3.md §8.1): the dispatch as
 * the caller reads it, the machine's record of it, and the definers' refusals as domain errors.
 */

// J8: the loan and DCR refusals of app.dispatch_gate() are the definers' too.
const REFUSALS: ReadonlySet<string> = new Set([...DISPATCH_REFUSALS, ...DISPATCH_GATE_REFUSALS]);

/** Refusals a person acts on as the state of the dispatch, its order or its stock. */
const CONFLICTS: ReadonlySet<string> = new Set<DispatchRefusal | DispatchGateRefusal>([
  'dispatch_order_not_open',
  'dispatch_already_open',
  'dispatch_nothing_reserved',
  'dispatch_pick_unreserved',
  'dispatch_serial_not_reserved',
  'dispatch_serial_not_in_hub',
  'dispatch_nothing_picked',
  'dispatch_transition_not_allowed',
  'eway_bill_required',
  'eway_bill_not_yet_valid',
  'eway_bill_expired',
  'eway_bill_taken',
  'dispatch_transfer_uncosted',
  'vehicle_required',
  'payment_milestone_open',
  'stock_dispatch_only',
  // J8: the order's loan and the DCR serials hold the dispatch.
  'loan_gate_pending',
  'loan_rejected',
  'dcr_serials_unvalidated',
]);

/** Refusals that mean the row is not there for the caller. */
const MISSING: ReadonlySet<DispatchRefusal> = new Set<DispatchRefusal>([
  'dispatch_missing',
  'dispatch_order_missing',
  'dispatch_line_missing',
]);

/** The facts a refusal may carry to a screen: ids, codes and serial numbers, never a cost. */
const FACTS = ['itemId', 'sku', 'serialNo'] as const;

/** J8: a DCR refusal's problems, each its reason, item and serial number only. */
function dcrProblemFacts(value: unknown): Record<string, string | null>[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map((problem: unknown) => {
    const p = (problem ?? {}) as Record<string, unknown>;
    const text = (key: string) => (typeof p[key] === 'string' ? p[key] : null);
    return { reason: text('reason'), itemId: text('itemId'), serialNo: text('serialNo') };
  });
}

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
    const problems = dcrProblemFacts((parsed as Record<string, unknown>).problems);
    if (problems !== undefined) out.problems = problems;
    return out;
  } catch {
    return {};
  }
}

/**
 * A dispatch definer's refusal as a domain error with its catalogue reason, or the ledger's (the
 * definers post through `app.stock_move()`), or undefined for any other failure.
 */
export function dispatchRefusal(e: unknown): DomainError | undefined {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  if (cause instanceof Error) {
    const failure = cause as { code?: unknown; constraint_name?: unknown; detail?: unknown };
    if (
      failure.code === '23514' &&
      typeof failure.constraint_name === 'string' &&
      REFUSALS.has(failure.constraint_name)
    ) {
      const reason = failure.constraint_name as DispatchRefusal | DispatchGateRefusal;
      const code = MISSING.has(reason as DispatchRefusal)
        ? 'not_found'
        : CONFLICTS.has(reason)
          ? 'conflict'
          : 'validation_failed';
      return new DomainError(
        code,
        `dispatch refused: ${reason}`,
        { ...facts(failure.detail), reason },
        { cause: e },
      );
    }
  }
  return stockRefusal(e);
}

/** Runs a dispatch definer in the caller's transaction, a refusal thrown with its reason. */
export async function dispatchCall<T>(tx: RequestTx, query: SQL): Promise<T[]> {
  try {
    return (await tx.execute(query)) as unknown as T[];
  } catch (e) {
    throw dispatchRefusal(e) ?? e;
  }
}

/** A dispatch as its commands read it: never a line's value or a cost. */
export interface DispatchFacts {
  id: string;
  entityId: number;
  dispatchNo: number;
  kind: DispatchKind;
  state: DispatchState;
  salesOrderId: string | null;
  fromHubId: string;
  toHubId: string | null;
  vehicleNo: string | null;
  /** A sale's value, null until `ready`; a transfer's is a cost and never read here. */
  consignmentValue: Money | null;
  /** Above the e-way bill threshold (`app.dispatch_needs_eway()`), null until `ready`. */
  ewayRequired: boolean | null;
  arrivalPhotoFileId: string | null;
  challanId: string | null;
  challanNo: string | null;
  /** The latest e-way bill. */
  ewayBillNo: string | null;
  ewayValidFrom: Date | null;
  ewayValidUntil: Date | null;
  ewayVehicleNo: string | null;
}

interface DispatchRow {
  id: string;
  entityId: number;
  dispatchNo: number;
  kind: string;
  state: string;
  salesOrderId: string | null;
  fromHubId: string;
  toHubId: string | null;
  vehicleNo: string | null;
  consignmentValue: string | null;
  ewayRequired: boolean | null;
  arrivalPhotoFileId: string | null;
  challanId: string | null;
  challanNo: string | null;
  ewayBillNo: string | null;
  ewayValidFrom: Date | string | null;
  ewayValidUntil: Date | string | null;
  ewayVehicleNo: string | null;
}

/**
 * These dispatches as the caller reads them (row security decides), each with its challan and
 * latest e-way bill.
 */
export async function dispatchFactsOf(
  ctx: Pick<CommandContext, 'tx'>,
  ids: readonly string[],
): Promise<DispatchFacts[]> {
  if (ids.length === 0) return [];
  const rows = (await ctx.tx.execute(sql`
    select d.id, d.entity_id as "entityId", d.dispatch_no as "dispatchNo", d.kind, d.state,
           d.sales_order_id as "salesOrderId", d.from_warehouse_id as "fromHubId",
           d.to_warehouse_id as "toHubId", d.vehicle_no as "vehicleNo",
           d.consignment_value::text as "consignmentValue",
           app.dispatch_needs_eway(d.id) as "ewayRequired",
           d.arrival_photo_file_id as "arrivalPhotoFileId",
           c.id as "challanId", c.challan_no as "challanNo",
           b.ewb_no as "ewayBillNo", b.valid_from as "ewayValidFrom",
           b.valid_until as "ewayValidUntil",
           b.vehicle_no as "ewayVehicleNo"
      from dispatches d
      left join delivery_challans c on c.dispatch_id = d.id
      left join lateral (
        select e.ewb_no, e.valid_from, e.valid_until, e.vehicle_no from eway_bills e
         where e.dispatch_id = d.id
         order by e.recorded_at desc, e.id desc
         limit 1) b on true
     where d.id = any(${`{${ids.join(',')}}`}::uuid[])`)) as unknown as DispatchRow[];
  return rows.map((row) => ({
    id: row.id,
    entityId: row.entityId,
    dispatchNo: row.dispatchNo,
    kind: DispatchKindSchema.parse(row.kind),
    state: DispatchStateSchema.parse(row.state),
    salesOrderId: row.salesOrderId,
    fromHubId: row.fromHubId,
    toHubId: row.toHubId,
    vehicleNo: row.vehicleNo,
    consignmentValue: row.consignmentValue,
    ewayRequired: row.ewayRequired,
    arrivalPhotoFileId: row.arrivalPhotoFileId,
    challanId: row.challanId,
    challanNo: row.challanNo,
    ewayBillNo: row.ewayBillNo,
    ewayValidFrom: row.ewayValidFrom === null ? null : new Date(row.ewayValidFrom),
    ewayValidUntil: row.ewayValidUntil === null ? null : new Date(row.ewayValidUntil),
    ewayVehicleNo: row.ewayVehicleNo,
  }));
}

/**
 * The dispatch as the caller reads it in the request's company (row security decides), with its
 * challan and latest e-way bill; `dispatch_missing` when it is not there for the caller.
 */
export async function readDispatch(
  ctx: Pick<CommandContext, 'tx' | 'entityIds'>,
  entityId: number,
  dispatchId: string,
): Promise<DispatchFacts> {
  requireEntity(ctx, entityId);
  const [dispatch] = await dispatchFactsOf(ctx, [dispatchId]);
  if (dispatch?.entityId !== entityId) {
    throw new DomainError('not_found', `dispatch ${dispatchId} is not visible`, {
      reason: 'dispatch_missing',
    });
  }
  return dispatch;
}

/**
 * Whether FN1's payment gate holds the order's dispatch (`app.order_dispatch_payment_gate()`):
 * a payment due before dispatch is not in. A transfer has no order and no gate.
 */
export async function paymentGateOpen(
  tx: RequestTx,
  salesOrderId: string | null,
): Promise<boolean> {
  if (salesOrderId === null) return false;
  return (await dispatchPaymentGate(tx, salesOrderId)) === 'open';
}

/**
 * The dispatch machine's record of a dispatch. The vehicle counts only when the latest e-way bill
 * names the vehicle it leaves in. The loan gate (CRM-08) and the DCR serial check (PRJ-02) come
 * from J8's `dispatchGateFacts()`; left out, both hold the dispatch, so a departure that forgot to
 * read them is refused.
 */
export function dispatchRecord(
  d: DispatchFacts,
  options: {
    vehicleNo?: string | null;
    paymentGateOpen?: boolean;
    arrivalPhotoFileId?: string;
    gates?: DispatchGateFacts;
  },
): DispatchRecord {
  const vehicle = options.vehicleNo ?? d.vehicleNo;
  return {
    state: d.state,
    consignmentValue: d.consignmentValue ?? '0.00',
    ewayRequired: d.ewayRequired,
    ewayBillNo: d.ewayBillNo,
    ewayValidFrom: d.ewayValidFrom,
    ewayValidUntil: d.ewayValidUntil,
    vehicleNo: d.ewayVehicleNo !== null && d.ewayVehicleNo === vehicle ? vehicle : null,
    paymentGateOpen: options.paymentGateOpen ?? false,
    // J8: the loan gate and the DCR serial check, as dispatchGateFacts() read them; held when
    // they were not read.
    loanGateRequired: options.gates?.loanGateRequired ?? true,
    loanGateMet: options.gates?.loanGateMet ?? false,
    loanRejected: options.gates?.loanRejected ?? false,
    dcrSerialsRequired: options.gates?.dcrSerialsRequired ?? true,
    dcrSerialsValidated: options.gates?.dcrSerialsValidated ?? false,
    dcrProblems: options.gates?.dcrProblems ?? [],
    arrivalPhotoFileId: options.arrivalPhotoFileId ?? d.arrivalPhotoFileId,
  };
}
