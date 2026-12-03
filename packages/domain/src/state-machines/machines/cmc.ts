import { addDays } from '../../projects/schedule';
import { defineMachine, type Guard } from '../define-machine';

export const CMC_MACHINE_STATES = ['active', 'due', 'expired', 'renewed'] as const;
export type CmcMachineState = (typeof CMC_MACHINE_STATES)[number];
export type CmcEvent = 'open' | 'fall_due' | 'expire' | 'renew';

export interface CmcRecord {
  state: CmcMachineState | null;
  /** The term's last day covered, `YYYY-MM-DD` (null before it opens). */
  endsOn: string | null;
  /** The day in India the event is fired on. */
  today: string;
  /** `WORKSHOP_DEFAULTS.projects.handover.cmc.reminderDaysBefore`. */
  reminderDaysBefore: number;
}

export interface CmcParams {
  /** The years a renewal runs, as a person gives them. */
  years?: number | null;
}

type G = Guard<CmcRecord, CmcParams>;

const withinNotice: G = {
  description: 'the term ends within the reminder days (30 by default)',
  check: (record) =>
    record.endsOn !== null && record.today >= addDays(record.endsOn, -record.reminderDaysBefore)
      ? undefined
      : { code: 'conflict', reason: 'cmc_not_due' },
};

const ended: G = {
  description: 'the day after the term ended',
  check: (record) =>
    record.endsOn !== null && record.today > record.endsOn
      ? undefined
      : { code: 'conflict', reason: 'cmc_not_ended' },
};

const yearsGiven: G = {
  description: 'the person gives the years the next term runs, 1 to 5',
  check: (_record, ctx) =>
    ctx.params.years !== undefined &&
    ctx.params.years !== null &&
    Number.isInteger(ctx.params.years) &&
    ctx.params.years >= 1 &&
    ctx.params.years <= 5
      ? undefined
      : { code: 'validation_failed', reason: 'cmc_years_invalid' },
};

/**
 * A PM Surya Ghar installation's maintenance contract term (J11, PRD PRJ-07, phase4 §9.1
 * question 11 (a)): opened at the handover, due within the reminder days of its end, expired the
 * day after it with no renewal, renewed by a person, which opens the next term. A renewal
 * records no price; a CMC's value is a sales matter.
 */
export const cmcMachine = defineMachine<CmcMachineState, CmcEvent, CmcRecord, CmcParams>({
  name: 'cmc',
  title: 'CMC term',
  summary:
    '`cmc_register.state`, one term of a PM Surya Ghar installation\'s comprehensive maintenance contract: from the handover day for five years by default, reminded to the General Manager before each anniversary.',
  sources: ['BLUEPRINT §8.5 (CMC register)', 'PRD PRJ-07', 'DATABASE §6.6 `cmc_register`'],
  states: CMC_MACHINE_STATES,
  initial: 'active',
  terminal: ['renewed'],
  proposedStates: ['due', 'expired', 'renewed'],
  stored: { table: 'cmc_register', stateColumn: 'state', changedAtColumn: 'state_changed_at' },
  stateNotes: {
    active: 'The term runs; the General Manager is reminded before each anniversary.',
    due: 'The term ends within the reminder days: renew it or let it end.',
    expired: 'The term ended with no renewal; it can still be renewed from the renewal day.',
    renewed: 'A later term follows (`renewed_from_id` on the next term).',
  },
  transitions: [
    {
      from: 'new',
      event: 'open',
      to: 'active',
      permission: null,
      system: true,
      note: "Opened by the handover of a PM Surya Ghar project (`app.record_project_handover()`), from the handover day for `WORKSHOP_DEFAULTS.projects.handover.cmc.termYears` years, to the day before the term's last anniversary.",
      proposed: true,
    },
    {
      from: ['active'],
      event: 'fall_due',
      to: 'due',
      permission: null,
      system: true,
      guard: withinNotice,
      note: "The platform's daily run (`projects.cmc.remind`, `projects.reminders.process`), catching up after a missed day.",
      proposed: true,
    },
    {
      from: ['active', 'due'],
      event: 'expire',
      to: 'expired',
      permission: null,
      system: true,
      guard: ended,
      note: "The platform's daily run, on the day after the term's end.",
      proposed: true,
    },
    {
      from: ['due', 'expired'],
      event: 'renew',
      to: 'renewed',
      permission: 'projects.write',
      scope: 'entity',
      guard: yearsGiven,
      effects: [
        {
          key: 'open_next_term',
          description:
            'open the next term: from the day after the old end when due, or from the renewal day when expired',
        },
      ],
      note: 'A person only; no agent renews a CMC.',
      proposed: true,
    },
  ],
});
