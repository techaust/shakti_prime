import { LEAVE_REQUEST_STATES, type LeaveRequestState } from '@shakti/contracts';
import { allOf, defineMachine, type Guard } from '../define-machine';

export type LeaveRequestEvent =
  'request' | 'approve' | 'reject' | 'cancel' | 'withdraw' | 'shorten';

/** What the leave commands preload for the guards. */
export interface LeaveRequestRecord {
  state: LeaveRequestState | null;
  /** The sign-in of the person whose leave it is; null for staff with no sign-in. */
  employeeUserId: string | null;
  /** The caller typed the request, for themselves or for someone else. */
  askedByCaller: boolean;
  /** The caller is an Executive and the only person in the company who may approve this leave. */
  soleApprover: boolean;
  /** The caller may take it back while it waits (`mayTakeBackLeave()`). */
  mayTakeBack: boolean;
}

type G = Guard<LeaveRequestRecord, Record<string, never>>;

const notOwnLeave: G = {
  description: 'the approver is not the person whose leave it is',
  check: (record, { actor }) =>
    actor.kind === 'principal' &&
    record.employeeUserId !== null &&
    record.employeeUserId === actor.principal.id
      ? { code: 'forbidden', reason: 'leave_own_decision' }
      : undefined,
};

/** Leave HR asks for on behalf of someone is approved by a second person. */
const secondPerson: G = {
  description:
    'the approver did not type the request, but for an Executive who is the only person in the company who may approve it',
  check: (record) =>
    record.askedByCaller && !record.soleApprover
      ? { code: 'forbidden', reason: 'leave_second_approver' }
      : undefined,
};

const mayTakeBack: G = {
  description:
    'the caller asked for the leave or it is their own, or the caller is HR and somebody else asked for the person',
  check: (record) =>
    record.mayTakeBack ? undefined : { code: 'forbidden', reason: 'leave_cancel_not_yours' },
};

const notCancellingOwn: G = {
  description: 'the leave is not the caller’s own',
  check: (record, { actor }) =>
    actor.kind === 'principal' &&
    record.employeeUserId !== null &&
    record.employeeUserId === actor.principal.id
      ? { code: 'forbidden', reason: 'leave_own_cancel' }
      : undefined,
};

/** A request for leave (docs/03-roadmap-appendix/phase5.md §5, PRD HR-02). */
export const leaveRequestMachine = defineMachine<
  LeaveRequestState,
  LeaveRequestEvent,
  LeaveRequestRecord,
  Record<string, never>
>({
  name: 'leave_request',
  title: 'Leave request',
  summary:
    '`leave_requests.state`. Leave of one type over a span of days for one person on the staff. A person asks for their own; HR may ask for anyone. An approver decides it in their scope (the people they manage at team scope, the company, or every company), never their own, nor a request they typed for someone else; it is taken back while it waits. HR cancels approved leave whole, or its days after a last day kept.',
  sources: [
    'docs/03-roadmap-appendix/phase5.md §5 and §6.4',
    'PRD HR-02',
    'DATABASE §6.8 `leave_requests`',
  ],
  states: LEAVE_REQUEST_STATES,
  initial: 'requested',
  terminal: ['rejected', 'cancelled'],
  stateNotes: {
    cancelled:
      'taken back while it waited, or approved leave HR cancelled (`withdrawn_at` tells the two apart)',
  },
  stored: { table: 'leave_requests', stateColumn: 'state', changedAtColumn: 'decided_at' },
  transitions: [
    {
      from: 'new',
      event: 'request',
      to: 'requested',
      permission: 'hr.leave.request',
      note: 'For someone else’s leave, `hr.employee.write` for every company. The days are the working days of the span by the person’s shift and the holidays; a span with none, or one overlapping a waiting or approved request, is refused.',
    },
    {
      from: ['requested'],
      event: 'approve',
      to: 'approved',
      permission: 'hr.leave.approve',
      scope: 'team',
      guard: allOf(notOwnLeave, secondPerson),
      effects: [
        { key: 'use_balance', description: 'take the days off the balance, once' },
        { key: 'record_decision', description: 'record who approved it and when' },
      ],
      emits: 'hr.leave.approved',
      note: 'At team scope, only for the people whose manager is the approver.',
    },
    {
      from: ['requested'],
      event: 'reject',
      to: 'rejected',
      permission: 'hr.leave.approve',
      scope: 'team',
      guard: notOwnLeave,
      effects: [{ key: 'record_decision', description: 'record who rejected it and when' }],
      note: 'At team scope, only for the people whose manager is the approver.',
    },
    {
      from: ['requested'],
      event: 'cancel',
      to: 'cancelled',
      permission: 'hr.leave.request',
      guard: mayTakeBack,
      effects: [{ key: 'record_decision', description: 'record when it was taken back' }],
    },
    {
      from: ['approved'],
      event: 'withdraw',
      to: 'cancelled',
      permission: 'hr.employee.write',
      scope: 'all',
      guard: notCancellingOwn,
      effects: [
        { key: 'return_balance', description: 'give back every day still taken' },
        {
          key: 'record_withdrawal',
          description: 'record who cancelled it, when and why, beside the approval',
        },
      ],
      emits: 'hr.leave.changed',
      note: 'The approval stays as it was made: the time is written to `withdrawn_at`, not `decided_at`. Any day may be cancelled, one gone by too.',
    },
    {
      from: ['approved'],
      event: 'shorten',
      to: 'approved',
      permission: 'hr.employee.write',
      scope: 'all',
      guard: notCancellingOwn,
      effects: [
        {
          key: 'return_balance',
          description:
            'keep the working days up to the last day kept, by today’s calendar and shift, and give back the rest',
        },
        {
          key: 'record_withdrawal',
          description:
            'move the last day and the days, and record who, when, why and the last day as approved',
        },
      ],
      emits: 'hr.leave.changed',
      note: 'Only from the end, and only while a working day stays leave; else it is cancelled whole.',
    },
  ],
});
