import {
  DcrProblemsDto,
  DispatchGatesDto,
  DispatchPaymentGateSchema,
  DomainError,
  hasGrant,
  OrderDispatchGatesDto,
  OrderLoanGateDto,
  ReadDispatchGatesInput,
  SalesOrderRefInput,
  type DcrProblemDto,
  type DispatchPaymentGate,
  type PermissionGrant,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { ewayBillHold } from '../../state-machines/machines/dispatch';
import { parseQueryInput } from '../parse-input';

/**
 * J8's reads of the dispatch gates (docs/03-roadmap-appendix/phase4.md §8.1): the facts the
 * dispatch machine's `loanGate` and `dcrSerials` guards read, a project's DCR serial check for
 * `material.delivered`, and what the dispatch sheet and the order page say a dispatch waits for.
 * The loan's answer comes only from `app.order_loan_gate()`, the payment's only from
 * `app.order_dispatch_payment_gate()` and the panels' only from `app.dispatch_dcr_problems()` and
 * `app.project_dcr_problems()`, the definers `app.dispatch_gate()` and the subsidy guard apply
 * again; nothing here carries an amount, a lender or a loan's reference.
 */

type TxContext = Pick<RequestContext, 'tx'>;
type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** What the dispatch machine's loan and DCR guards read for one dispatch. */
export interface DispatchGateFacts {
  loanGateRequired: boolean;
  loanGateMet: boolean;
  /** The order's newest loan was turned down and is neither replaced nor waived. */
  loanRejected: boolean;
  dcrSerialsRequired: boolean;
  dcrSerialsValidated: boolean;
  /** The problems' reasons, items and serial numbers, for the refusal's details. */
  dcrProblems: readonly DcrProblemDto[];
}

/** A transfer's gates: no order, so no loan and no panels to check. */
const NO_GATES: DispatchGateFacts = {
  loanGateRequired: false,
  loanGateMet: true,
  loanRejected: false,
  dcrSerialsRequired: false,
  dcrSerialsValidated: true,
  dcrProblems: [],
};

/** The order's loan gate, or null when `app.order_loan_gate()` gives no answer to the caller. */
export async function loanGateOf(
  ctx: TxContext,
  orderId: string,
): Promise<OrderLoanGateDto | null> {
  const [row] = (await ctx.tx.execute(
    sql`select app.order_loan_gate(${orderId}::uuid) as gate`,
  )) as unknown as { gate: unknown }[];
  return row?.gate === null || row?.gate === undefined ? null : OrderLoanGateDto.parse(row.gate);
}

/**
 * FN1's payment gate of an order (`app.order_dispatch_payment_gate()`): `open` while a payment due
 * before dispatch is not in; null for an order the caller may not have it for.
 */
export async function dispatchPaymentGate(
  tx: RequestContext['tx'],
  orderId: string,
): Promise<DispatchPaymentGate | null> {
  const [row] = (await tx.execute(
    sql`select app.order_dispatch_payment_gate(${orderId}::uuid) as gate`,
  )) as unknown as { gate: string | null }[];
  return DispatchPaymentGateSchema.nullable().parse(row?.gate ?? null);
}

/** The dispatch's DCR check, or null for a dispatch the caller does not see. */
async function dispatchDcrOf(ctx: TxContext, dispatchId: string): Promise<DcrProblemsDto | null> {
  const [row] = (await ctx.tx.execute(
    sql`select app.dispatch_dcr_problems(${dispatchId}::uuid) as check`,
  )) as unknown as { check: unknown }[];
  return row?.check === null || row?.check === undefined ? null : DcrProblemsDto.parse(row.check);
}

/**
 * The loan gate (CRM-08) and DCR serial check (PRJ-02) of a dispatch as the dispatch machine's
 * guards read them, for the caller dispatching it. A delivery or a collection waits while the
 * order's loan gate answers `pending`, and when it gives no answer, so the guard fails closed as
 * `app.dispatch_gate()` does; a transfer has neither gate.
 */
export async function dispatchGateFacts(
  ctx: TxContext,
  dispatch: { id: string; kind: string; salesOrderId: string | null },
): Promise<DispatchGateFacts> {
  if (dispatch.kind === 'transfer') return NO_GATES;
  const loan = dispatch.salesOrderId === null ? null : await loanGateOf(ctx, dispatch.salesOrderId);
  return gateFactsOf(dispatch.kind, loan, await dispatchDcrOf(ctx, dispatch.id));
}

/** The guards' facts from the two gates' answers; an answer that is missing holds the dispatch. */
function gateFactsOf(
  kind: string,
  loan: OrderLoanGateDto | null,
  dcr: DcrProblemsDto | null,
): DispatchGateFacts {
  if (kind === 'transfer') return NO_GATES;
  return {
    loanGateRequired: loan?.dispatch !== 'none',
    loanGateMet: loan?.dispatch === 'met',
    loanRejected: loan?.reason === 'loan_rejected',
    // A dispatch the caller does not see is refused before this; no answer counts as unchecked.
    dcrSerialsRequired: dcr === null || dcr.required,
    dcrSerialsValidated: dcr?.problems.length === 0,
    dcrProblems: dcr?.problems ?? [],
  };
}

/**
 * A project's DCR serial check for `material.delivered` (`app.project_dcr_problems()`): the solar
 * module serials of its order that went out on its departed and delivered dispatches, at least one,
 * each DCR-valid.
 */
export async function projectDcrProblems(
  ctx: TxContext,
  projectId: string,
): Promise<DcrProblemsDto> {
  const [row] = (await ctx.tx.execute(
    sql`select app.project_dcr_problems(${projectId}::uuid) as check`,
  )) as unknown as { check: unknown }[];
  return DcrProblemsDto.parse(row?.check);
}

/** Whether `app.order_loan_gate()` answers the caller, as its own check reads the grants. */
function readsLoanGate(grants: readonly PermissionGrant[]): boolean {
  return (
    hasGrant(grants, 'inventory.dispatch.write', 'entity') ||
    hasGrant(grants, 'finance.payment.write', 'entity') ||
    hasGrant(grants, 'crm.account.read', 'own') ||
    hasGrant(grants, 'crm.lead.read', 'own')
  );
}

/**
 * Whether `app.order_dispatch_payment_gate()` answers the caller, as its own check reads the
 * grants: the dispatcher, a reader of the order's payments, or a person who reads orders, each of
 * whom learns that a payment is due and never how much (the definer then checks the order).
 */
function readsPaymentGate({ kind, permissions }: Principal): boolean {
  return (
    hasGrant(permissions, 'inventory.dispatch.write', 'entity') ||
    hasGrant(permissions, 'finance.read', 'own') ||
    (kind === 'user' &&
      (hasGrant(permissions, 'crm.lead.read', 'own') ||
        hasGrant(permissions, 'crm.account.read', 'own')))
  );
}

/** Whether `app.dispatch_dcr_problems()` answers the caller, as its own check reads the grants. */
function readsDcr(grants: readonly PermissionGrant[]): boolean {
  return (
    hasGrant(grants, 'inventory.stock.read', 'entity') ||
    hasGrant(grants, 'inventory.dispatch.write', 'entity')
  );
}

/** Whether `app.dispatch_needs_eway()` answers the caller, as its own check reads the grants. */
function readsEway(grants: readonly PermissionGrant[]): boolean {
  return (
    hasGrant(grants, 'inventory.stock.read', 'entity') ||
    hasGrant(grants, 'inventory.dispatch.write', 'entity') ||
    hasGrant(grants, 'inventory.eway.write', 'entity')
  );
}

function requireCompany(ctx: Ctx, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** The loan gate of an order as the screens get it, or null for a caller it does not answer. */
async function loanAnswer(ctx: Ctx, orderId: string) {
  if (!readsLoanGate(ctx.principal.permissions)) return null;
  const loan = await loanGateOf(ctx, orderId);
  return loan === null
    ? null
    : { dispatch: loan.dispatch, loanState: loan.loanState, reason: loan.reason };
}

async function paymentAnswer(ctx: Ctx, orderId: string): Promise<DispatchPaymentGate | null> {
  return readsPaymentGate(ctx.principal) ? dispatchPaymentGate(ctx.tx, orderId) : null;
}

/**
 * The gates as a reader who sends nothing off may know them. What they may not read is left out,
 * and `accountsToClear` says whether it holds the dispatch.
 */
function knownFactsOf(
  loan: OrderLoanGateDto | null,
  dcr: DcrProblemsDto | null,
): DispatchGateFacts {
  return {
    loanGateRequired: loan?.dispatch === 'pending',
    loanGateMet: false,
    loanRejected: loan?.reason === 'loan_rejected',
    dcrSerialsRequired: dcr?.required ?? false,
    dcrSerialsValidated: dcr?.problems.length === 0,
    dcrProblems: [],
  };
}

/** What the gates hold for one dispatch, as far as the reader may know it. */
export interface KnownGates {
  paymentGateOpen: boolean;
  gates: DispatchGateFacts;
  /**
   * A payment or a loan holds it and the reader may be told of neither, only that Accounts sees to
   * it (`app.dispatch_waits_on_accounts()`).
   */
  accountsToClear: boolean;
}

/**
 * Whether a payment or a loan holds the dispatch `id`, asked for a reader of the company's stock
 * who does not send its dispatches: whoever sends them is told what it is.
 */
const accountsHold = (grants: readonly PermissionGrant[], id: SQL): SQL =>
  hasGrant(grants, 'inventory.stock.read', 'entity') &&
  !hasGrant(grants, 'inventory.dispatch.write', 'entity')
    ? sql`app.dispatch_waits_on_accounts(${id})`
    : sql`false`;

/**
 * The payment, loan and DCR gates of these dispatches in one statement, for what each waits for
 * (`dispatchHoldsOf()`). A holder of `inventory.dispatch.write` is answered with the facts the
 * departure's guards read (`dispatchGateFacts()`), any other reader with what they may read, as
 * `readDispatchGates()` answers them: the payment with `finance.read` or the order itself. A gate
 * the reader may not have is not asked; one that holds the dispatch all the same is told as what
 * Accounts sees to.
 */
export async function knownGatesOf(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  dispatches: readonly { id: string; kind: string }[],
): Promise<Map<string, KnownGates>> {
  if (dispatches.length === 0) return new Map();
  const grants = ctx.principal.permissions;
  const sends = hasGrant(grants, 'inventory.dispatch.write', 'entity');
  const asks = (allowed: boolean, gate: SQL) => (allowed ? gate : sql`null`);
  const rows = (await ctx.tx.execute(sql`
    select d.id, d.kind,
           ${asks(
             readsPaymentGate(ctx.principal),
             sql`case when d.sales_order_id is not null
                      then app.order_dispatch_payment_gate(d.sales_order_id) end`,
           )} as payment,
           ${asks(
             readsLoanGate(grants),
             sql`case when d.sales_order_id is not null and d.kind <> 'transfer'
                      then app.order_loan_gate(d.sales_order_id) end`,
           )} as loan,
           ${asks(readsDcr(grants), sql`app.dispatch_dcr_problems(d.id)`)} as dcr,
           ${accountsHold(grants, sql`d.id`)} as accounts
      from dispatches d
     where d.id = any(${`{${dispatches.map((d) => d.id).join(',')}}`}::uuid[])`)) as unknown as {
    id: string;
    kind: string;
    payment: string | null;
    loan: unknown;
    dcr: unknown;
    accounts: boolean;
  }[];
  return new Map(
    rows.map((r) => {
      const loan = OrderLoanGateDto.nullable().parse(r.loan);
      const dcr = DcrProblemsDto.nullable().parse(r.dcr);
      const paymentGateOpen = DispatchPaymentGateSchema.nullable().parse(r.payment) === 'open';
      return [
        r.id,
        {
          paymentGateOpen,
          gates: sends ? gateFactsOf(r.kind, loan, dcr) : knownFactsOf(loan, dcr),
          accountsToClear: r.accounts && !paymentGateOpen && loan?.dispatch !== 'pending',
        },
      ];
    }),
  );
}

interface GatedDispatch {
  id: string;
  kind: string;
  state: string;
  salesOrderId: string | null;
  orderReadable: boolean;
  vehicleNo: string | null;
  ewayRequired: boolean | null;
  ewayBillNo: string | null;
  ewayValidFrom: Date | string | null;
  ewayValidUntil: Date | string | null;
  ewayVehicleNo: string | null;
  accounts: boolean;
}

/**
 * The dispatch sheet's checks (`inventory.dispatch.read`): every reason `app.dispatch_gate()` would
 * refuse the dispatch at Send off, so nobody picks the goods to learn it then. The e-way bill once
 * the dispatch is ready (its value is known from then) and the payment due before dispatch, both
 * only until it leaves; the order's loan gate answer and the loan's state; and whether the panels
 * are checked, with each problem; and whether the caller may open the order, as row security
 * answers it. Each is null for a reader who may not have it, and the order's three for a transfer;
 * a payment or a loan that holds it is then told as what Accounts sees to. On both pools.
 */
export async function readDispatchGates(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DispatchGatesDto> {
  const input = parseQueryInput(ReadDispatchGatesInput, rawInput, 'inventory.dispatch.read');
  requireCompany(ctx, input.entityId);
  const grants = ctx.principal.permissions;
  const [row] = (await ctx.tx.execute(sql`
    select d.id, d.kind, d.state, ${accountsHold(grants, sql`d.id`)} as accounts, d.sales_order_id as "salesOrderId", d.vehicle_no as "vehicleNo",
           exists (select 1 from sales_orders so where so.id = d.sales_order_id) as "orderReadable",
           app.dispatch_needs_eway(d.id) as "ewayRequired",
           b.ewb_no as "ewayBillNo", b.valid_from as "ewayValidFrom",
           b.valid_until as "ewayValidUntil", b.vehicle_no as "ewayVehicleNo"
      from dispatches d
      left join lateral (
        select e.ewb_no, e.valid_from, e.valid_until, e.vehicle_no from eway_bills e
         where e.dispatch_id = d.id
         order by e.recorded_at desc, e.id desc
         limit 1) b on true
     where d.id = ${input.dispatchId} and d.entity_id = ${input.entityId}`)) as unknown as GatedDispatch[];
  if (row === undefined) {
    throw new DomainError('not_found', `dispatch ${input.dispatchId} is not visible`, {
      reason: 'dispatch_missing',
    });
  }
  const orderId = row.kind === 'transfer' ? null : row.salesOrderId;
  const waiting = row.state === 'draft' || row.state === 'ready';
  const dcr = readsDcr(grants) ? await dispatchDcrOf(ctx, row.id) : null;
  const payment = orderId === null || !waiting ? null : await paymentAnswer(ctx, orderId);
  const loan = orderId === null ? null : await loanAnswer(ctx, orderId);
  return DispatchGatesDto.parse({
    dispatchId: row.id,
    salesOrderId: row.salesOrderId,
    orderReadable: row.orderReadable,
    eway: row.state === 'ready' && readsEway(grants) ? { hold: ewayHoldOf(row, now) } : null,
    payment,
    loan,
    dcr,
    accounts: row.accounts && payment !== 'open' && loan?.dispatch !== 'pending',
  });
}

/** Why the latest e-way bill does not let a ready dispatch go, as the machine's guard says it. */
function ewayHoldOf(row: GatedDispatch, now: Date) {
  const { vehicleNo, ewayVehicleNo, ewayValidFrom, ewayValidUntil } = row;
  const hold = ewayBillHold(
    {
      consignmentValue: '0.00',
      // No answer counts as needed, as the definer's gate reads a value it does not have.
      ewayRequired: row.ewayRequired ?? true,
      ewayBillNo: row.ewayBillNo,
      ewayValidFrom: ewayValidFrom === null ? null : new Date(ewayValidFrom),
      ewayValidUntil: ewayValidUntil === null ? null : new Date(ewayValidUntil),
      // The vehicle counts only when the bill names the one the dispatch leaves in.
      vehicleNo: ewayVehicleNo !== null && ewayVehicleNo === vehicleNo ? vehicleNo : null,
    },
    now,
  );
  return hold ?? null;
}

/** The order states with stock still to send: those `app.dispatch_create()` takes a dispatch from. */
const SENDING_STATES = new Set(['confirmed', 'partially_dispatched']);

/**
 * What an order's next dispatch waits for, before anyone makes or picks one: the payment due before
 * dispatch and the customer's loan, for a reader of the order (row security decides), each null for
 * a reader who may not have it. An order with nothing to send yet, or nothing left, waits for
 * nothing. The e-way bill and the panels are each dispatch's own (`readDispatchGates()`). On both
 * pools.
 */
export async function readOrderDispatchGates(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderDispatchGatesDto> {
  const input = parseQueryInput(SalesOrderRefInput, rawInput, 'sales.order.dispatch_gates');
  requireCompany(ctx, input.entityId);
  const [order] = (await ctx.tx.execute(sql`
    select so.state from sales_orders so
     where so.id = ${input.orderId} and so.entity_id = ${input.entityId}`)) as unknown as {
    state: string;
  }[];
  if (order === undefined) {
    throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  const sending = SENDING_STATES.has(order.state);
  return OrderDispatchGatesDto.parse({
    entityId: input.entityId,
    orderId: input.orderId,
    payment: sending ? await paymentAnswer(ctx, input.orderId) : null,
    loan: sending ? await loanAnswer(ctx, input.orderId) : null,
  });
}
