import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { ProjectStateSchema } from './enums';
import { SubsidyVisitStageSchema } from './subsidy';

/**
 * The field scheduling board (J5, docs/03-roadmap-appendix/phase4.md §7.2, PRD PRJ-04): crews,
 * visits to a project's step by an engineer or a crew, and the times a person is away. Each
 * list-valued check constraint of these tables is paired with one of these in `enum-sync.test.ts`.
 */

/** `schedule_slots.state`, as the `schedule_slot` machine moves it. */
export const ScheduleSlotStateSchema = z.enum(['proposed', 'confirmed', 'done', 'cancelled']);
export type ScheduleSlotState = z.infer<typeof ScheduleSlotStateSchema>;

/** `unavailability.kind`: leave (Phase 5's approved leave writes it too), training or other. */
export const UnavailabilityKindSchema = z.enum(['leave', 'training', 'other']);
export type UnavailabilityKind = z.infer<typeof UnavailabilityKindSchema>;

/**
 * What stands in a visit's way: a person on two visits at once, a person away, or too little time to
 * travel between two visits of one person (question 6 (a), `findScheduleConflicts()`); a person who
 * can go on no visit of the company at that hour, since they left, their last day is before it, or
 * they have no role there that opens a project (`cannot_go`), or on none yet, since they were invited
 * and have not signed in, or their sign-in is stopped for now (`no_sign_in`); or leave asked for and
 * not answered (`asked_away`), which is told and asks for no reason.
 */
export const ScheduleConflictKindSchema = z.enum([
  'double_booking',
  'unavailable',
  'travel_time',
  'cannot_go',
  'no_sign_in',
  'asked_away',
]);
export type ScheduleConflictKind = z.infer<typeof ScheduleConflictKindSchema>;

/**
 * Whether a person can be sent on a visit of the company: not yet (`no_sign_in`: invited, or their
 * sign-in is stopped for now), or no more (`left`: no role
 * there that opens a project, or they left). Never which.
 */
export const VisitStandingSchema = z.enum(['goes', 'no_sign_in', 'left']);
export type VisitStanding = z.infer<typeof VisitStandingSchema>;

/** The longest one visit lasts, in hours; a visit may cross midnight. */
export const SCHEDULE_SLOT_MAX_HOURS = 12;
/** The longest one stretch of unavailability, in days. */
export const UNAVAILABILITY_MAX_DAYS = 90;
/** The most people in one crew. */
export const CREW_MEMBERS_MAX = 20;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** A reason a person gives in their own words. */
const ReasonSchema = z.string().trim().min(1).max(300);

/** One conflict, named: whose, with which visit or time away, and by how many minutes. */
export const ScheduleConflictDto = z
  .object({
    kind: ScheduleConflictKindSchema,
    personId: IdSchema,
    /** The other visit (`double_booking`, `travel_time`); null for time away. */
    slotId: IdSchema.nullable(),
    /**
     * The other visit's project number, for a visit of the request's companies; null for time
     * away and for another company's visit, which shows by its time alone.
     */
    projectNo: z.string().nullable(),
    /** That visit's customer, for a reader who may see the name; never in the audit trail. */
    customerName: z.string().nullable().default(null),
    /** The time away (`unavailable`); null otherwise. */
    unavailabilityId: IdSchema.nullable(),
    unavailabilityKind: UnavailabilityKindSchema.nullable(),
    /** `travel_time`: the minutes the trip and the buffer need, and the minutes there are. */
    neededMin: z.number().int().min(0).nullable(),
    gapMin: z.number().int().min(0).nullable(),
  })
  .strict();
export type ScheduleConflictDto = z.infer<typeof ScheduleConflictDto>;

/** Who does a visit: one engineer or one crew, never both. */
const assignee = {
  engineerId: IdSchema.nullable().default(null),
  crewId: IdSchema.nullable().default(null),
};

/**
 * What a visit is for: a step of the project (`milestoneId`), or, for a PM Surya Ghar project,
 * which has stages in place of steps, a stage of its subsidy flow (`subsidyStage`). One of the two.
 */
const purpose = {
  milestoneId: IdSchema.nullable().default(null),
  subsidyStage: SubsidyVisitStageSchema.nullable().default(null),
};

/** When a visit is: a start before its end, at most `SCHEDULE_SLOT_MAX_HOURS` long. */
const when = { startsAt: z.iso.datetime(), endsAt: z.iso.datetime() };

/**
 * One clash as the form named it before the reason was given: whose, with which visit and by how
 * much, or the kind of the time away, null for another company's, whose kind is not shown.
 */
export const SeenClashSchema = ScheduleConflictDto.pick({
  kind: true,
  personId: true,
  slotId: true,
  unavailabilityKind: true,
  neededMin: true,
  gapMin: true,
}).strict();
export type SeenClash = z.infer<typeof SeenClashSchema>;

/** The most clashes one form shows: a crew's joining people against its visits to come. */
export const SEEN_CLASHES_MAX = 1000;

const override = {
  /** Why a visit is saved over its conflicts, in the person's words; null when there are none. */
  overrideReason: ReasonSchema.nullable().default(null),
  /**
   * The clashes the reason was given for, as the form showed them. A save that finds any other is
   * refused and names it, reason or not: nobody is booked over a visit or a leave the scheduler was
   * not told of.
   */
  seenClashes: z.array(SeenClashSchema).max(SEEN_CLASHES_MAX).default([]),
};

function checkVisit(
  v: { engineerId: string | null; crewId: string | null; startsAt: string; endsAt: string },
  ctx: z.RefinementCtx,
): void {
  if ((v.engineerId === null) === (v.crewId === null)) {
    ctx.addIssue({ code: 'custom', path: ['engineerId'], message: 'slot_assignee_required' });
  }
  const length = Date.parse(v.endsAt) - Date.parse(v.startsAt);
  if (!(length > 0) || length > SCHEDULE_SLOT_MAX_HOURS * HOUR_MS) {
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'slot_time_invalid' });
  }
}

/** The most visits of one step that its form shows. */
export const STEP_VISITS_MAX = 200;

/**
 * What the form that books a visit showed of its step or stage: the visits that stand there already,
 * whatever became of them but cancelled, by their start (`stepVisits()`).
 */
export const StepVisitsAsRead = z.object({
  visits: z
    .array(
      z.object({
        id: IdSchema,
        startsAt: z.iso.datetime(),
        engineerId: IdSchema.nullable(),
        crewId: IdSchema.nullable(),
      }),
    )
    .max(STEP_VISITS_MAX),
});
export type StepVisitsAsRead = z.infer<typeof StepVisitsAsRead>;

const proposedVisit = z.object({
  entityId: EntityIdSchema,
  projectId: IdSchema,
  ...purpose,
  ...assignee,
  ...when,
  ...override,
  agentActionId: IdSchema.nullable().default(null),
  /** The visits the form showed for the step: another one booked meanwhile is told, not doubled. */
  seen: StepVisitsAsRead.strict().optional(),
});

function checkProposedVisit(v: z.output<typeof proposedVisit>, ctx: z.RefinementCtx): void {
  if ((v.milestoneId === null) === (v.subsidyStage === null)) {
    ctx.addIssue({ code: 'custom', path: ['milestoneId'], message: 'slot_step_required' });
  }
  checkVisit(v, ctx);
}

/**
 * `projects.slot.propose`: a visit to a project's step or stage, by an engineer or a crew. A person
 * or the Orchestrator proposes; nothing is booked until a person confirms (PRJ-04).
 * `agentActionId` is the agent's suggestion a person approved, filled in by the approval itself; a
 * suggestion is refused for a step that has a visit, which a person may give a second one.
 */
export const ProposeSlotInput = proposedVisit.strict().superRefine(checkProposedVisit);
export type ProposeSlotInput = z.input<typeof ProposeSlotInput>;

/**
 * `projects.visit.book` (J9): a person books one of the slot finder's free times for a project's step
 * (or any time they choose) in one save: J5's `projects.slot.propose`, then `.confirm`, each with
 * its own conflict check; saving over a conflict takes the person's reason, as on the board. Only a
 * person's form books, so it always says which visits it showed.
 */
export const BookVisitInput = proposedVisit
  .extend({ seen: StepVisitsAsRead.strict() })
  .strict()
  .superRefine(checkProposedVisit);
export type BookVisitInput = z.input<typeof BookVisitInput>;

/** What the board showed of a visit whoever confirms it: when it is and who goes. */
export const SlotAsRead = z.object({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  engineerId: IdSchema.nullable(),
  crewId: IdSchema.nullable(),
});
export type SlotAsRead = z.infer<typeof SlotAsRead>;

/** `projects.slot.confirm`: a proposed visit, checked again for conflicts as it is confirmed. */
export const ConfirmSlotInput = z
  .object({
    entityId: EntityIdSchema,
    slotId: IdSchema,
    ...override,
    seen: SlotAsRead.strict().optional(),
  })
  .strict();
export type ConfirmSlotInput = z.input<typeof ConfirmSlotInput>;

/** What it showed whoever moves or cancels one: whether it was booked, and so told, as well. */
export const PlannedSlotAsRead = SlotAsRead.extend({ state: ScheduleSlotStateSchema });
export type PlannedSlotAsRead = z.infer<typeof PlannedSlotAsRead>;

/** `projects.slot.move`: a visit to another time, engineer or crew (drag and drop, or the keys). */
export const MoveSlotInput = z
  .object({
    entityId: EntityIdSchema,
    slotId: IdSchema,
    ...assignee,
    ...when,
    ...override,
    /** The visit as the board showed it before it was moved. */
    seen: PlannedSlotAsRead.strict(),
  })
  .strict()
  .superRefine(checkVisit);
export type MoveSlotInput = z.input<typeof MoveSlotInput>;

/** `projects.slot.cancel`: a visit not done, and why. */
export const CancelSlotInput = z
  .object({
    entityId: EntityIdSchema,
    slotId: IdSchema,
    reason: ReasonSchema,
    seen: PlannedSlotAsRead.strict(),
  })
  .strict();
export type CancelSlotInput = z.input<typeof CancelSlotInput>;

/**
 * `projects.slot.done`: the person's record that the visit took place, with a note. The step's own
 * completion stays `projects.milestone.complete`.
 */
export const DoneSlotInput = z
  .object({
    entityId: EntityIdSchema,
    slotId: IdSchema,
    note: z.string().trim().min(1).max(500).nullable().default(null),
  })
  .strict();
export type DoneSlotInput = z.input<typeof DoneSlotInput>;

export const ScheduleSlotDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    projectId: IdSchema,
    /** The step the visit is for; null when it is for a stage of the subsidy flow. */
    milestoneId: IdSchema.nullable(),
    subsidyStage: SubsidyVisitStageSchema.nullable(),
    engineerId: IdSchema.nullable(),
    crewId: IdSchema.nullable(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    /** Minutes of travel from the visit before, when both places are known. */
    travelMin: z.number().int().min(0).nullable(),
    state: ScheduleSlotStateSchema,
    proposedBy: IdSchema,
    confirmedAt: z.iso.datetime().nullable(),
    confirmedBy: IdSchema.nullable(),
    doneAt: z.iso.datetime().nullable(),
    doneBy: IdSchema.nullable(),
    doneNote: z.string().nullable(),
    cancelReason: z.string().nullable(),
    /** Why the visit was last saved over its conflicts, when it was. */
    overrideReason: z.string().nullable(),
    /** The conflicts the save went over (none unless `overrideReason` is set). */
    conflicts: z.array(ScheduleConflictDto),
  })
  .strict();
export type ScheduleSlotDto = z.infer<typeof ScheduleSlotDto>;

/** A crew as its form was opened on it. Its people have no order. */
export const CrewAsRead = z.object({
  name: z.string(),
  leadId: IdSchema,
  memberIds: z.array(IdSchema).transform((ids) => [...ids].sort()),
  archived: z.boolean(),
});
export type CrewAsRead = z.input<typeof CrewAsRead>;

/**
 * `projects.crew.save`: a new crew (`crewId` null) or a change to one: its name, its lead and its
 * members, each a person of the company, the lead among them; `archived` takes it off the board.
 */
export const SaveCrewInput = z
  .object({
    entityId: EntityIdSchema,
    crewId: IdSchema.nullable().default(null),
    name: z.string().trim().min(1).max(60),
    leadId: IdSchema,
    memberIds: z
      .array(IdSchema)
      .min(1)
      .max(CREW_MEMBERS_MAX)
      .refine((ids) => new Set(ids).size === ids.length, { error: 'each person once' }),
    archived: z.boolean().default(false),
    /** Why the people joining are added over a clash with the crew's visits to come. */
    ...override,
    /** Of a change: the crew as its form was opened on it. */
    seen: CrewAsRead.strict().optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if ((v.crewId === null) !== (v.seen === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['seen'],
        message: v.crewId === null ? 'a new crew was never read' : 'a change says what it read',
      });
    }
    if (!v.memberIds.includes(v.leadId)) {
      ctx.addIssue({ code: 'custom', path: ['leadId'], message: 'crew_lead_not_member' });
    }
  });
export type SaveCrewInput = z.input<typeof SaveCrewInput>;

export const CrewDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    name: z.string(),
    leadId: IdSchema,
    memberIds: z.array(IdSchema),
    archivedAt: z.iso.datetime().nullable(),
  })
  .strict();
export type CrewDto = z.infer<typeof CrewDto>;

/** `projects.unavailability.record`: a person away from a start to an end, and why. */
export const RecordUnavailabilityInput = z
  .object({
    entityId: EntityIdSchema,
    personId: IdSchema,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    kind: UnavailabilityKindSchema,
    note: z.string().trim().min(1).max(200).nullable().default(null),
  })
  .strict()
  .superRefine((v, ctx) => {
    const length = Date.parse(v.endsAt) - Date.parse(v.startsAt);
    if (!(length > 0) || length > UNAVAILABILITY_MAX_DAYS * DAY_MS) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'unavailability_time_invalid' });
    }
  });
export type RecordUnavailabilityInput = z.input<typeof RecordUnavailabilityInput>;

/** `projects.unavailability.remove`: a time away recorded in error, or cut short. */
export const RemoveUnavailabilityInput = z
  .object({ entityId: EntityIdSchema, unavailabilityId: IdSchema })
  .strict();
export type RemoveUnavailabilityInput = z.input<typeof RemoveUnavailabilityInput>;

/**
 * `projects.unavailability.record_leave` (the platform, on `hr.leave.approved` and
 * `hr.leave.changed`): the leave whose days are the person's time away while it is approved.
 */
export const RecordLeaveUnavailabilityInput = z
  .object({ entityId: EntityIdSchema, leaveRequestId: IdSchema })
  .strict();
export type RecordLeaveUnavailabilityInput = z.input<typeof RecordLeaveUnavailabilityInput>;

/**
 * `projects.unavailability.record_person_leave` (the platform): every leave of one person, named by
 * their staff record (`hr.employee.sign_in_changed`) or by their sign-in
 * (`projects.visit_people.changed`), never both.
 */
export const RecordPersonLeaveUnavailabilityInput = z.union([
  z.object({ entityId: EntityIdSchema, employeeId: IdSchema }).strict(),
  z.object({ entityId: EntityIdSchema, personId: IdSchema }).strict(),
]);
export type RecordPersonLeaveUnavailabilityInput = z.input<
  typeof RecordPersonLeaveUnavailabilityInput
>;

/**
 * `projects.unavailability.settle_leave` (the platform, once a day): the leave of everybody in the
 * company who goes on no visits any more, since a visit passes with no event to say so.
 */
export const SettleLeaveUnavailabilityInput = z.object({ entityId: EntityIdSchema }).strict();
export type SettleLeaveUnavailabilityInput = z.input<typeof SettleLeaveUnavailabilityInput>;

/**
 * How many stretches of time away the call wrote (one for each 90 days of a leave) and took off:
 * none when the schedule already held the leave as it stands, or the leave belongs on none.
 */
export const RecordLeaveUnavailabilityDto = z
  .object({ recorded: z.number().int().min(0), removed: z.number().int().min(0) })
  .strict();
export type RecordLeaveUnavailabilityDto = z.infer<typeof RecordLeaveUnavailabilityDto>;

export const UnavailabilityDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    personId: IdSchema,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    kind: UnavailabilityKindSchema,
    note: z.string().nullable(),
    /**
     * The platform wrote it for a leave HR shows as approved, so no person removes it. False for
     * what the people's commands answer: they only ever record and remove their own.
     */
    approvedLeave: z.boolean().default(false),
    createdBy: IdSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();
export type UnavailabilityDto = z.infer<typeof UnavailabilityDto>;

/*
 * The reads of `/projects/schedule` (J5): the board, the steps waiting for a visit, the crews, the
 * time away, a visit's conflicts before it is saved, and the slot finder's suggestions.
 */

/** A calendar day in IST, `YYYY-MM-DD`. */
export const ScheduleDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The board's rows: one per engineer, or one per crew. */
export const ScheduleViewSchema = z.enum(['engineer', 'crew']);
export type ScheduleView = z.infer<typeof ScheduleViewSchema>;

/** The board of one company: one day or a week from `firstDay`, by engineer or by crew. */
export const ScheduleBoardInput = z
  .object({
    entityId: EntityIdSchema,
    firstDay: ScheduleDaySchema,
    days: z.union([z.literal(1), z.literal(7)]),
    view: ScheduleViewSchema.default('engineer'),
  })
  .strict();
export type ScheduleBoardInput = z.input<typeof ScheduleBoardInput>;

/** A row of the board: an engineer, or a crew with its members. */
export const ScheduleRowDto = z
  .object({
    id: IdSchema,
    kind: ScheduleViewSchema,
    name: z.string(),
    memberIds: z.array(IdSchema),
  })
  .strict();
export type ScheduleRowDto = z.infer<typeof ScheduleRowDto>;

/** A visit as the board shows it: its project and step, where, and its conflicts as they stand. */
export const BoardSlotDto = z
  .object({
    id: IdSchema,
    projectId: IdSchema,
    milestoneId: IdSchema.nullable(),
    /** The stage of the subsidy flow the visit is for; null for a step's visit. */
    subsidyStage: SubsidyVisitStageSchema.nullable(),
    projectNo: z.string(),
    /** The step's key, or the stage's (`subsidyStage`). */
    stepKey: z.string(),
    /** The Executive's words, or null for a default step (named from the catalogue). */
    stepTitle: z.string().nullable(),
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    engineerId: IdSchema.nullable(),
    crewId: IdSchema.nullable(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    state: ScheduleSlotStateSchema,
    travelMin: z.number().int().min(0).nullable(),
    overrideReason: z.string().nullable(),
    conflicts: z.array(ScheduleConflictDto),
    lat: z.number().nullable(),
    lng: z.number().nullable(),
    /**
     * J9: proposed by the WhatsApp assistant from the time its customer picked
     * (`projects.visit.propose`), for a person to confirm.
     */
    byAssistant: z.boolean(),
    /** AG2: proposed by the Project Orchestrator on its own (Automatic), for a person to confirm. */
    byOrchestrator: z.boolean(),
  })
  .strict();
export type BoardSlotDto = z.infer<typeof BoardSlotDto>;

/**
 * A person's time away within the board's days; `ownCompany` false for another company's, whose
 * kind is not shown (null). Leave asked for and not answered is `asked`, with no kind and no id.
 */
export const BoardAwayDto = z
  .object({
    id: IdSchema.nullable(),
    personId: IdSchema,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    kind: UnavailabilityKindSchema.nullable(),
    ownCompany: z.boolean(),
    asked: z.boolean().default(false),
  })
  .strict();
export type BoardAwayDto = z.infer<typeof BoardAwayDto>;

/** The hours a person is on a visit of another company, and nothing else of it. */
export const BusyElsewhereDto = z
  .object({ personId: IdSchema, startsAt: z.iso.datetime(), endsAt: z.iso.datetime() })
  .strict();
export type BusyElsewhereDto = z.infer<typeof BusyElsewhereDto>;

/** A public holiday of the company (or of every company): a visit may still be booked on it. */
export const ScheduleHolidayDto = z.object({ day: ScheduleDaySchema, name: z.string() }).strict();
export type ScheduleHolidayDto = z.infer<typeof ScheduleHolidayDto>;

export const ScheduleBoardDto = z
  .object({
    firstDay: ScheduleDaySchema,
    days: z.number().int().min(1).max(7),
    view: ScheduleViewSchema,
    rows: z.array(ScheduleRowDto),
    slots: z.array(BoardSlotDto),
    away: z.array(BoardAwayDto),
    /** When a person of the board is on a visit of another company: the hours alone. */
    busy: z.array(BusyElsewhereDto),
    /** The company's public holidays among the days. */
    holidays: z.array(ScheduleHolidayDto),
    /** Names of the people the board mentions (crew members, engineers of visits), by id. */
    people: z.array(z.object({ id: IdSchema, name: z.string() }).strict()),
    /**
     * The name and the members of each crew the board shows or that has a visit then, one archived
     * since among them, so a member's row shows its visits.
     */
    crewMembers: z.array(
      z.object({ crewId: IdSchema, name: z.string(), memberIds: z.array(IdSchema) }).strict(),
    ),
    /** The board reached its most visits or people, so some may be left out. */
    truncated: z.boolean(),
  })
  .strict();
export type ScheduleBoardDto = z.infer<typeof ScheduleBoardDto>;

/**
 * The steps waiting for a visit, by the one rule of what a project waits for
 * (`packages/domain/src/projects/waiting.ts`): each project in progress whose current step, other
 * than the dispatch, has no visit, and each PM Surya Ghar project at a stage with work at the site
 * that has none. A time that was kept, never confirmed and has gone by is no visit.
 */
export const ScheduleQueueInput = z.object({ entityId: EntityIdSchema }).strict();
export type ScheduleQueueInput = z.input<typeof ScheduleQueueInput>;

export const QueueItemDto = z
  .object({
    projectId: IdSchema,
    projectNo: z.string(),
    milestoneId: IdSchema.nullable(),
    /** The stage of the subsidy flow that waits; null when a step does. */
    subsidyStage: SubsidyVisitStageSchema.nullable(),
    /** The step's key, or the stage's (`subsidyStage`). */
    stepKey: z.string(),
    stepTitle: z.string().nullable(),
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    /**
     * Since when the step has been the project's current one, or the project has stood at its stage:
     * the queue's order, longest waiting first.
     */
    waitingSince: z.iso.datetime(),
    /** Calendar days in India since then. */
    daysWaited: z.number().int().min(0),
    /** Past the days a step may stay current; never said of a subsidy stage, which has no limit. */
    late: z.boolean(),
  })
  .strict();
export type QueueItemDto = z.infer<typeof QueueItemDto>;

export const ScheduleQueueDto = z.object({ items: z.array(QueueItemDto) }).strict();
export type ScheduleQueueDto = z.infer<typeof ScheduleQueueDto>;

/**
 * *Somebody else has to go* (docs/runs/phase7/fu-booked-and-away.md): the company's visits still to
 * come whose person cannot come at their hour. Never why, and never more than that they cannot.
 */
export const VisitsWithoutPersonInput = z.object({ entityId: EntityIdSchema }).strict();
export type VisitsWithoutPersonInput = z.input<typeof VisitsWithoutPersonInput>;

/** The most visits the list shows; the rest are counted. */
export const VISITS_WITHOUT_PERSON_MAX = 50;

export const VisitWithoutPersonDto = z
  .object({
    id: IdSchema,
    projectNo: z.string(),
    subsidyStage: SubsidyVisitStageSchema.nullable(),
    stepKey: z.string(),
    stepTitle: z.string().nullable(),
    customerName: z.string().nullable(),
    village: z.string().nullable(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    state: ScheduleSlotStateSchema,
    /** The engineer's or the crew's name. */
    who: z.string(),
    /** It is a crew's, of which somebody cannot come. */
    ofCrew: z.boolean(),
  })
  .strict();
export type VisitWithoutPersonDto = z.infer<typeof VisitWithoutPersonDto>;

export const VisitsWithoutPersonDto = z
  .object({ visits: z.array(VisitWithoutPersonDto), total: z.number().int().min(0) })
  .strict();
export type VisitsWithoutPersonDto = z.infer<typeof VisitsWithoutPersonDto>;

/** The most visits a question names; the rest are counted with those its reader may not read. */
export const VISITS_IN_THE_WAY_MAX = 50;

/**
 * The visits to come of a person that leave, a last day, another role or a project taken away would
 * leave without them, as the question before it says them (docs/runs/phase7/fu-booked-and-away.md):
 * each its reader may read by its customer, village and hour, the others counted alone.
 */
export const VisitInTheWayDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    state: ScheduleSlotStateSchema,
    customerName: z.string().nullable(),
    village: z.string().nullable(),
  })
  .strict();
export type VisitInTheWayDto = z.infer<typeof VisitInTheWayDto>;

export const VisitsInTheWayDto = z
  .object({
    visits: z.array(VisitInTheWayDto).max(VISITS_IN_THE_WAY_MAX),
    others: z.number().int().min(0),
  })
  .strict();
export type VisitsInTheWayDto = z.infer<typeof VisitsInTheWayDto>;

/** The people chosen to be taken off a project, before they are. */
export const ProjectLeaversVisitsInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    personIds: z.array(IdSchema).min(1).max(50),
  })
  .strict();
export type ProjectLeaversVisitsInput = z.input<typeof ProjectLeaversVisitsInput>;

/** What such a question showed, sent back with its answer; not sent, it showed no visit. */
export const VisitsAsRead = z.object({
  visits: z
    .array(z.object({ id: IdSchema, startsAt: z.iso.datetime() }))
    .max(VISITS_IN_THE_WAY_MAX),
  others: z.number().int().min(0),
});
export type VisitsAsRead = z.infer<typeof VisitsAsRead>;

/** Whom a visit is for: a project going on, looked for by its customer, village or number. */
export const FindVisitProjectsInput = z
  .object({ entityId: EntityIdSchema, q: z.string().trim().min(2).max(100) })
  .strict();
export type FindVisitProjectsInput = z.input<typeof FindVisitProjectsInput>;

export const VisitProjectsDto = z
  .object({
    /** The best match first, as the search over all records has it. */
    projects: z.array(
      z
        .object({
          id: IdSchema,
          projectNo: z.string(),
          customerName: z.string().nullable(),
          village: z.string().nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type VisitProjectsDto = z.infer<typeof VisitProjectsDto>;

/** A company's crews still on the board, and its people's time away from now on. */
export const ScheduleCompanyInput = z.object({ entityId: EntityIdSchema }).strict();
export type ScheduleCompanyInput = z.input<typeof ScheduleCompanyInput>;

/** A crew of the list, with its people by name and its next visit kept or confirmed. */
export const CrewListItemDto = CrewDto.extend({
  members: z.array(
    z
      .object({
        id: IdSchema,
        name: z.string(),
        /** A save takes off whoever left; one who cannot sign in yet stays until taken off. */
        standing: VisitStandingSchema,
      })
      .strict(),
  ),
  /** Its visits kept or confirmed and not over yet: while there are any, it is not archived. */
  visitsToCome: z.number().int().min(0),
  nextVisit: z
    .object({
      id: IdSchema,
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
      state: z.enum(['proposed', 'confirmed']),
      projectNo: z.string(),
      customerName: z.string().nullable(),
      village: z.string().nullable(),
    })
    .strict()
    .nullable(),
}).strict();
export type CrewListItemDto = z.infer<typeof CrewListItemDto>;

export const CrewsDto = z.object({ crews: z.array(CrewListItemDto) }).strict();
export type CrewsDto = z.infer<typeof CrewsDto>;

/**
 * A line of Time away. `leaveRequestId` is the approved leave it came from, for whoever may read that
 * leave; `approvedLeave` says that it came from one, and so that nobody removes it here.
 */
export const UnavailabilityListItemDto = UnavailabilityDto.extend({
  leaveRequestId: IdSchema.nullable(),
}).strict();
export type UnavailabilityListItemDto = z.infer<typeof UnavailabilityListItemDto>;

export const UnavailabilityListDto = z
  .object({ items: z.array(UnavailabilityListItemDto) })
  .strict();
export type UnavailabilityListDto = z.infer<typeof UnavailabilityListDto>;

/**
 * A visit's conflicts before it is saved, named by the same function the commands call; `slotId`
 * is the visit being moved or confirmed, null for a new one.
 */
export const CheckVisitInput = z
  .object({
    entityId: EntityIdSchema,
    slotId: IdSchema.nullable().default(null),
    projectId: IdSchema,
    ...assignee,
    ...when,
  })
  .strict()
  .superRefine(checkVisit);
export type CheckVisitInput = z.input<typeof CheckVisitInput>;

export const VisitCheckDto = z
  .object({
    conflicts: z.array(ScheduleConflictDto),
    travelMin: z.number().int().min(0).nullable(),
  })
  .strict();
export type VisitCheckDto = z.infer<typeof VisitCheckDto>;

/** The step or the stage a visit is booked for, whose visits the form shows. */
export const StepVisitsInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema, ...purpose })
  .strict()
  .refine((v) => (v.milestoneId === null) !== (v.subsidyStage === null), {
    error: 'a step or a stage',
    path: ['milestoneId'],
  });
export type StepVisitsInput = z.input<typeof StepVisitsInput>;

/** The visits that stand for a step or a stage, by their start: what `StepVisitsAsRead` holds. */
export const StepVisitsDto = z
  .object({
    visits: z.array(
      z
        .object({
          id: IdSchema,
          startsAt: z.iso.datetime(),
          engineerId: IdSchema.nullable(),
          crewId: IdSchema.nullable(),
          state: ScheduleSlotStateSchema,
        })
        .strict(),
    ),
  })
  .strict();
export type StepVisitsDto = z.infer<typeof StepVisitsDto>;

/** Free times for a project's visit, from the slot finder, over up to a week. */
export const SuggestSlotsInput = z
  .object({
    entityId: EntityIdSchema,
    projectId: IdSchema,
    firstDay: ScheduleDaySchema,
    days: z.number().int().min(1).max(7).default(7),
    durationMin: z
      .number()
      .int()
      .min(15)
      .max(SCHEDULE_SLOT_MAX_HOURS * 60),
    /** The visit being moved, whose own time then counts as free; null for a new one. */
    slotId: IdSchema.nullable().default(null),
  })
  .strict();
export type SuggestSlotsInput = z.input<typeof SuggestSlotsInput>;

export const SlotSuggestionsDto = z
  .object({
    suggestions: z.array(
      z
        .object({
          engineerId: IdSchema,
          startsAt: z.iso.datetime(),
          endsAt: z.iso.datetime(),
          travelMin: z.number().int().min(0).nullable(),
        })
        .strict(),
    ),
    /** The company's public holidays among the days looked in. */
    holidays: z.array(ScheduleHolidayDto),
  })
  .strict();
export type SlotSuggestionsDto = z.infer<typeof SlotSuggestionsDto>;

/**
 * How much waits in each company of the request, for the row that picks one and the tabs' counts:
 * the steps waiting for a visit, the times away not over yet, and the crews on the board.
 */
export const ScheduleCountsDto = z
  .object({
    companies: z.array(
      z
        .object({
          entityId: EntityIdSchema,
          waiting: z.number().int().min(0),
          away: z.number().int().min(0),
          crews: z.number().int().min(0),
        })
        .strict(),
    ),
  })
  .strict();
export type ScheduleCountsDto = z.infer<typeof ScheduleCountsDto>;

/** One visit, for its own page. */
export const ScheduleVisitInput = z.object({ entityId: EntityIdSchema, slotId: IdSchema }).strict();
export type ScheduleVisitInput = z.input<typeof ScheduleVisitInput>;

/** How far ahead a clashing visit is offered another time: that day, then the days after it. */
export const VISIT_MOVE_DAYS = 7;

/**
 * One visit with its project and its people's day around it. A visit of a company outside the
 * request holds its people at that hour and says no more: every name of it is null.
 */
export const ScheduleVisitDto = z
  .object({
    visit: BoardSlotDto,
    /** The engineer's or the crew's name. */
    who: z.string(),
    /** The people it holds: the engineer, or the crew's members. */
    people: z.array(z.object({ id: IdSchema, name: z.string() }).strict()),
    projectState: ProjectStateSchema,
    /** Its time has gone by and nobody recorded it as done. */
    passed: z.boolean(),
    confirmedAt: z.iso.datetime().nullable(),
    doneAt: z.iso.datetime().nullable(),
    doneNote: z.string().nullable(),
    cancelReason: z.string().nullable(),
    /** The same people's other visits on the same day in India, in order. */
    day: z.array(
      z
        .object({
          startsAt: z.iso.datetime(),
          endsAt: z.iso.datetime(),
          personIds: z.array(IdSchema),
          visit: z
            .object({
              id: IdSchema,
              projectId: IdSchema,
              projectNo: z.string(),
              stepKey: z.string(),
              stepTitle: z.string().nullable(),
              customerName: z.string().nullable(),
              village: z.string().nullable(),
              state: ScheduleSlotStateSchema,
            })
            .strict()
            .nullable(),
        })
        .strict(),
    ),
    away: z.array(BoardAwayDto),
    /**
     * For a clash: the first time that day at which everybody on the visit is free for as long as it
     * takes, else the first of the days after it (`VISIT_MOVE_DAYS`). Null when there is none, and
     * for a visit that does not clash or can no longer be moved.
     */
    moveTo: z
      .object({
        startsAt: z.iso.datetime(),
        endsAt: z.iso.datetime(),
        travelMin: z.number().int().min(0).nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type ScheduleVisitDto = z.infer<typeof ScheduleVisitDto>;

/**
 * A project's visits, for its page: what Book a visit is for next, and the visits not cancelled.
 * Read by whoever reads the project; a person on it alone reads the visits row security lets them.
 */
export const ProjectVisitsInput = z
  .object({ entityId: EntityIdSchema, projectId: IdSchema })
  .strict();
export type ProjectVisitsInput = z.input<typeof ProjectVisitsInput>;

export const ProjectVisitDto = z
  .object({
    id: IdSchema,
    subsidyStage: SubsidyVisitStageSchema.nullable(),
    /** The step's key, or the stage's (`subsidyStage`). */
    stepKey: z.string(),
    stepTitle: z.string().nullable(),
    /** The engineer's or the crew's name; null when the caller does not read it. */
    who: z.string().nullable(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    state: z.enum(['proposed', 'confirmed', 'done']),
    /** Whoever is on it cannot come, for a reader of the company's projects; never why. */
    needsSomebody: z.boolean().default(false),
  })
  .strict();
export type ProjectVisitDto = z.infer<typeof ProjectVisitDto>;

export const ProjectVisitsDto = z
  .object({
    projectId: IdSchema,
    projectNo: z.string(),
    /**
     * What a visit booked now is for: the first open step, or, for a PM Surya Ghar project, its
     * stage or the next one with work at the site. Null when the project is not in progress or
     * nothing is left to visit it for. A step already visited is still named: it can be visited again.
     */
    next: z
      .object({
        milestoneId: IdSchema.nullable(),
        subsidyStage: SubsidyVisitStageSchema.nullable(),
        stepKey: z.string(),
        stepTitle: z.string().nullable(),
      })
      .strict()
      .nullable(),
    /** The visits proposed or booked whose time has not ended, soonest first. */
    open: z.array(ProjectVisitDto),
    /** The visits proposed or booked whose time ended with nothing recorded, oldest first. */
    passed: z.array(ProjectVisitDto),
    /** The newest visit recorded as done. */
    lastDone: ProjectVisitDto.nullable(),
  })
  .strict();
export type ProjectVisitsDto = z.infer<typeof ProjectVisitsDto>;

/**
 * The customer's main number, for a visit's details: null for a caller who does not read the
 * project's customer (`crm.account.read`), and `phone` null when no number is saved.
 */
export const VisitContactDto = z
  .object({
    phone: z
      .object({
        e164: z.string(),
        /** False for a number on the do-not-disturb list, or a customer who asked for no calls. */
        mayCall: z.boolean(),
      })
      .strict()
      .nullable(),
  })
  .strict()
  .nullable();
export type VisitContactDto = z.infer<typeof VisitContactDto>;
