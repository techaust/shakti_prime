import type {
  AvailabilityStatus,
  DispatchKind,
  DispatchState,
  ReservationState,
  ReturnAnswer,
  ReturnDecision,
  ReturnKind,
  ReturnState,
  SurplusState,
} from '@shakti/contracts';

// Reservations, dispatches and returns: the contract values browser code reads (see `contract-values.ts`).

// H2 reservations and availability
/** The states of a reservation. */
export const RESERVATION_STATES = [
  'active',
  'picked',
  'released',
  'lapsed',
] as const satisfies readonly ReservationState[];

// D2 dispatch, challans and the e-way bill gate
/** A dispatch's kinds: a delivery, a collection at the hub, a transfer between hubs. */
export const DISPATCH_KINDS = [
  'delivery',
  'collect',
  'transfer',
] as const satisfies readonly DispatchKind[];

/** A dispatch's states, in the order it moves through them. */
export const DISPATCH_STATES = [
  'draft',
  'ready',
  'in_transit',
  'delivered',
  'cancelled',
] as const satisfies readonly DispatchState[];

// R2 returns and the surplus pool
/** A return's kinds: from a customer after a delivery, or to a supplier after a receipt. */
export const RETURN_KINDS = ['customer', 'supplier'] as const satisfies readonly ReturnKind[];

/** A return's states. */
export const RETURN_STATES = [
  'draft',
  'received',
  'closed',
  'sent',
  'cancelled',
] as const satisfies readonly ReturnState[];

/** What the customer gets for goods that came back. */
export const RETURN_ANSWERS = ['again', 'credited'] as const satisfies readonly ReturnAnswer[];

/** What is decided of a customer return's goods. */
export const RETURN_DECISIONS = [
  'storage',
  'surplus',
  'scrapped',
] as const satisfies readonly ReturnDecision[];

/** A lot of leftover stock's states. */
export const SURPLUS_STATES = [
  'available',
  'held',
  'reused',
  'scrapped',
] as const satisfies readonly SurplusState[];

/** A line's availability: in stock, partly in stock, or on order. */
export const AVAILABILITY_STATUSES = [
  'covered',
  'partly_covered',
  'short',
] as const satisfies readonly AvailabilityStatus[];
