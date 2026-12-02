import { REGULARISATION_STATES, type RegularisationState } from '@shakti/contracts';
import { defineMachine, type Guard } from '../define-machine';

export type RegularisationEvent = 'request' | 'approve' | 'reject' | 'cancel';

/** What the regularisation commands preload for the guards. */
export interface RegularisationRecord {
  state: RegularisationState | null;
  /** The sign-in of the person whose day it is; null for staff with no sign-in. */
  employeeUserId: string | null;
  /** Who asked for the correction: the person, or HR for them; null before it is asked. */
  requestedBy: string | null;
}

type G = Guard<RegularisationRecord, Record<string, never>>;

const notOwnDay: G = {
  description: 'the decider is neither the person whose day it is nor the one who asked',
  check: (record, { actor }) => {
    if (actor.kind !== 'principal') return undefined;
    if (record.employeeUserId !== null && record.employeeUserId === actor.principal.id) {
      return { code: 'forbidden', reason: 'regularisation_own_decision' };
    }
    return record.requestedBy === actor.principal.id
      ? { code: 'forbidden', reason: 'regularisation_own_request' }
      : undefined;
  },
};

const askedByCaller: G = {
  description: 'the caller asked for the correction',
  check: (record, { actor }) =>
    actor.kind === 'principal' && record.requestedBy === actor.principal.id
      ? undefined
      : { code: 'forbidden', reason: 'regularisation_cancel_not_yours' },
};

/** A request to correct a day of attendance (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01). */
export const regularisationMachine = defineMachine<
  RegularisationState,
  RegularisationEvent,
  RegularisationRecord,
  Record<string, never>
>({
  name: 'regularisation',
  title: 'Attendance correction',
  summary:
    '`regularisations.state`. The check-in or check-out time one day of a person’s attendance should have had, with a reason. A person asks for their own day; HR may ask for anyone on the staff. A decider approves or rejects it: HR and the Executive for anyone, anyone else with `hr.attendance.read` only for the people they manage; never on their own day or a request they asked for. The day changes only once it is approved; the check-ins themselves never change.',
  sources: [
    'docs/03-roadmap-appendix/phase5.md §7.4',
    'PRD HR-01',
    'DATABASE §6.8 `regularisations`',
  ],
  states: REGULARISATION_STATES,
  initial: 'requested',
  terminal: ['approved', 'rejected', 'cancelled'],
  stored: { table: 'regularisations', stateColumn: 'state', changedAtColumn: 'decided_at' },
  transitions: [
    {
      from: 'new',
      event: 'request',
      to: 'requested',
      permission: 'hr.attendance.record',
      note: 'For someone else’s day, `hr.attendance.manage` for every company. Refused for a day to come, a day outside the person’s days on the staff, a day of approved leave, a holiday or a weekly day off, and a day that would still have no check-in; each time is inside the day’s window. At most one waiting request per person and day.',
    },
    {
      from: ['requested'],
      event: 'approve',
      to: 'approved',
      permission: 'hr.attendance.read',
      scope: 'team',
      guard: notOwnDay,
      effects: [
        { key: 'replace_times', description: 'its times replace the day’s first check-in or last check-out' },
        { key: 'record_decision', description: 'record who approved it and when' },
      ],
      note: 'Without `hr.attendance.manage`, only for the people whose manager is the decider.',
    },
    {
      from: ['requested'],
      event: 'reject',
      to: 'rejected',
      permission: 'hr.attendance.read',
      scope: 'team',
      guard: notOwnDay,
      effects: [{ key: 'record_decision', description: 'record who rejected it, when, and the note' }],
      note: 'Always with a note. Without `hr.attendance.manage`, only for the people whose manager is the decider.',
    },
    {
      from: ['requested'],
      event: 'cancel',
      to: 'cancelled',
      permission: 'hr.attendance.record',
      guard: askedByCaller,
      effects: [{ key: 'record_decision', description: 'record when it was taken back' }],
    },
  ],
});
