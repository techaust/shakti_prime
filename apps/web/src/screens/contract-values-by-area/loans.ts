import type { CustomerLoanState, LoanDispatchGate } from '@shakti/contracts';

// Customer loans: the contract values browser code reads (see `contract-values.ts`).

// J2 customer loans
/** A customer loan's states (the `customer-loan` machine). */
export const CUSTOMER_LOAN_STATES = [
  'applied',
  'sanctioned',
  'disbursed',
  'rejected',
] as const satisfies readonly CustomerLoanState[];

/** The states in which a loan is its order's one active loan. */
export const ACTIVE_LOAN_STATE_VALUES = [
  'applied',
  'sanctioned',
  'disbursed',
] as const satisfies readonly CustomerLoanState[];

/** What an order's dispatch waits for on its loan. */
export const LOAN_DISPATCH_GATES = [
  'disbursed',
  'sanctioned',
  'none',
] as const satisfies readonly LoanDispatchGate[];
