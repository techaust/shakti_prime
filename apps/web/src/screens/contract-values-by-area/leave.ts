import type { LeaveMovementKind, LeaveRequestState, UnavailabilityKind } from '@shakti/contracts';

// Leave and time away: the contract values browser code reads (see `contract-values.ts`).

// HR1 people and leave
/** The states of a leave request, in the order the machine moves through them. */
export const LEAVE_REQUEST_STATES = [
  'requested',
  'approved',
  'rejected',
  'cancelled',
] as const satisfies readonly LeaveRequestState[];

/** The movements of a leave balance. */
export const LEAVE_MOVEMENT_KINDS = [
  'grant',
  'use',
  'return',
  'adjust',
] as const satisfies readonly LeaveMovementKind[];

/** The ISO days of the week, Monday (1) to Sunday (7). */
export const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

// J5 scheduling board
/** The kinds of a person's time away. */
export const UNAVAILABILITY_KINDS = [
  'leave',
  'training',
  'other',
] as const satisfies readonly UnavailabilityKind[];

/** The longest reason for putting a person back on the staff list (`hr.employee.reinstate`). */
export const REINSTATE_REASON_MAX = 300;
