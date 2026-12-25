import type {
  AgeingKind,
  MilestoneDueRule,
  MilestoneLoanGate,
  PaymentMilestoneState,
  PaymentsDueSort,
  PaymentsDueView,
} from '@shakti/contracts';

// Payment terms and outstanding: the contract values browser code reads (see `contract-values.ts`).

/** FN3: whose outstanding the ageing view shows (`AGEING_KINDS`). */
export const AGEING_KINDS = ['all', 'customer', 'dealer'] as const satisfies readonly AgeingKind[];

/** The tabs and the orders of Payments due (`PAYMENTS_DUE_VIEWS`, `PAYMENTS_DUE_SORTS`). */
export const PAYMENTS_DUE_VIEWS = [
  'long_late',
  'newly_late',
  'all',
] as const satisfies readonly PaymentsDueView[];
export const PAYMENTS_DUE_SORTS = [
  'oldest',
  'largest',
] as const satisfies readonly PaymentsDueSort[];

// FN1 proformas and payment milestones (docs/03-roadmap-appendix/phase5.md §6.1).
/** When a payment falls due, in the order Settings › Payment terms offers them. */
export const MILESTONE_DUE_RULES = [
  'on_confirmation',
  'before_dispatch',
  'on_installation',
  'days_after_invoice',
] as const satisfies readonly MilestoneDueRule[];

/** What a customer loan must reach before a payment falls due. */
export const MILESTONE_LOAN_GATES = [
  'none',
  'sanctioned',
  'disbursed',
] as const satisfies readonly MilestoneLoanGate[];

/** Where a payment stands. */
export const PAYMENT_MILESTONE_STATES = [
  'pending',
  'due',
  'part_paid',
  'paid',
  'waived',
  'cancelled',
] as const satisfies readonly PaymentMilestoneState[];

/** The states of a payment still waiting for money, which the Executive may waive. */
export const OPEN_MILESTONE_STATES = [
  'pending',
  'due',
  'part_paid',
] as const satisfies readonly PaymentMilestoneState[];

/** The most payments one version of the terms holds, and the longest wait after the invoice. */
export const MILESTONE_STEPS_MAX = 10;

export const MILESTONE_DUE_DAYS_MAX = 365;

export const MILESTONE_LABEL_MIN = 2;
export const MILESTONE_LABEL_MAX = 60;

export const MILESTONE_REASON_MAX = 300;

/** The fewest and most letters that say how money to give back was settled. */
export const MONEY_NOTE_MIN = 3;
export const MONEY_NOTE_MAX = 300;
