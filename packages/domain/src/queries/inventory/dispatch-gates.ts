import {
  DcrProblemsDto,
  DispatchGatesDto,
  DispatchPaymentGateSchema,
  DomainError,
  hasGrant,
  OrderLoanGateDto,
  ReadDispatchGatesInput,
  type DcrProblemDto,
  type DispatchPaymentGate,
  type PermissionGrant,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { parseQueryInput } from '../parse-input';

/**
 * J8's reads of the dispatch gates (docs/03-roadmap-appendix/phase4.md §8.1): the facts the
 * dispatch machine's `loanGate` and `dcrSerials` guards read, a project's DCR serial check for
 * `material.delivered`, and the dispatch sheet's Gates section. The loan's answer comes only from
 * `app.order_loan_gate()` and the panels' only from `app.dispatch_dcr_problems()` and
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
  const dcr = await dispatchDcrOf(ctx, dispatch.id);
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
 * The dispatch sheet's Gates section (`inventory.dispatch.read`): the order's loan gate answer and
 * the loan's state, for a reader the loan gate answers (null otherwise, and for a transfer); and
 * whether the panels are checked, with each problem, for a reader of the dispatch's stock or its
 * dispatcher (null otherwise). On both pools.
 */
export async function readDispatchGates(ctx: Ctx, rawInput: unknown): Promise<DispatchGatesDto> {
  const input = parseQueryInput(ReadDispatchGatesInput, rawInput, 'inventory.dispatch.read');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const [row] = (await ctx.tx.execute(sql`
    select d.id, d.kind, d.sales_order_id as "salesOrderId"
      from dispatches d
     where d.id = ${input.dispatchId} and d.entity_id = ${input.entityId}`)) as unknown as {
    id: string;
    kind: string;
    salesOrderId: string | null;
  }[];
  if (row === undefined) {
    throw new DomainError('not_found', `dispatch ${input.dispatchId} is not visible`, {
      reason: 'dispatch_missing',
    });
  }
  const loan =
    row.kind === 'transfer' ||
    row.salesOrderId === null ||
    !readsLoanGate(ctx.principal.permissions)
      ? null
      : await loanGateOf(ctx, row.salesOrderId);
  const grants = ctx.principal.permissions;
  const dcr =
    hasGrant(grants, 'inventory.stock.read', 'entity') ||
    hasGrant(grants, 'inventory.dispatch.write', 'entity')
      ? await dispatchDcrOf(ctx, row.id)
      : null;
  return DispatchGatesDto.parse({
    dispatchId: row.id,
    salesOrderId: row.salesOrderId,
    loan:
      loan === null
        ? null
        : { dispatch: loan.dispatch, loanState: loan.loanState, reason: loan.reason },
    dcr,
  });
}
