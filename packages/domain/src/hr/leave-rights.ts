import { hasGrant, type Principal } from '@shakti/contracts';

// Who may act on a leave request beyond the machine's permissions (phase5.md §6.4), one place for
// the commands and for the reads that offer the same action on screen. The database holds each
// rule too (`app.leave_requests_guard()`).

/** The people a rule on a leave request compares the caller with. */
export interface LeavePeople {
  requestedBy: string;
  /** The sign-in of the person whose leave it is; null for staff with no sign-in. */
  employeeUserId: string | null;
}

type Caller = Pick<Principal, 'id' | 'permissions'>;

/**
 * A waiting request is taken back by whoever asked or the person whose leave it is, and by any
 * holder of `hr.employee.write` when somebody else asked for the person. One the person made
 * stays theirs.
 */
export function mayTakeBackLeave(caller: Caller, leave: LeavePeople): boolean {
  return (
    leave.requestedBy === caller.id ||
    leave.employeeUserId === caller.id ||
    (hasGrant(caller.permissions, 'hr.employee.write', 'all') &&
      leave.requestedBy !== leave.employeeUserId)
  );
}

/** Approved leave is cancelled by a holder of `hr.employee.write`, never their own. */
export function mayCancelApprovedLeave(caller: Caller, leave: LeavePeople): boolean {
  return (
    hasGrant(caller.permissions, 'hr.employee.write', 'all') && leave.employeeUserId !== caller.id
  );
}
