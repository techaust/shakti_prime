import { z } from 'zod';
import { AttendanceEventTypeSchema } from '../api/attendance';
import { MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema } from '../tax/engine';
import {
  AttendanceDayMarkSchema,
  AttendanceDayStatusSchema,
  AttendanceMonthSchema,
  AttendancePresenceSchema,
  AttendanceTotalsDto,
} from './attendance-review';
import {
  INCENTIVE_MONTH_PAGE,
  IncentiveMonthSchema,
  IncentivePayeeKindSchema,
  IncentiveTotalsSchema,
} from './incentives';

// My work and people (docs/runs/phase7/vs-people.md, reads 11 to 16): what the new screens ask
// beside HR1 to HR4's reads. A field left out of an answer is one its reader may not have; a null
// or a nought is an answer.

// Leave ------------------------------------------------------------------------------------------

/**
 * `readLeavePreview`: leave as it is about to be asked for, by the person or by HR for them, with
 * the same rules as `hr.leave.request`.
 */
export const LeavePreviewInput = z
  .object({
    employeeId: IdSchema,
    leaveTypeId: IdSchema,
    fromDate: CalendarDateSchema,
    toDate: CalendarDateSchema,
  })
  .strict();
export type LeavePreviewInput = z.input<typeof LeavePreviewInput>;

export const LeavePreviewDto = z
  .object({
    /** The working days the request takes, as the command counts them; it refuses 0. */
    days: z.number().min(0),
    /** The days of this type the person has now. */
    balance: z.number(),
    /** What is left once it is approved: below 0 is said, never refused. */
    leftAfter: z.number(),
    /** Days of this type already asked for and still waiting, which `leftAfter` leaves out. */
    waitingDays: z.number().min(0),
    /**
     * The first leave, approved or waiting, that has one of the days already: the command refuses
     * the request for it (`leave_overlaps`). Null when there is none.
     */
    overlaps: z
      .object({
        fromDate: CalendarDateSchema,
        toDate: CalendarDateSchema,
        state: z.enum(['requested', 'approved']),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type LeavePreviewDto = z.infer<typeof LeavePreviewDto>;

/** `readDaysOff`: the days that are no working day for one person, a year at most. */
export const ReadDaysOffInput = z
  .object({ employeeId: IdSchema, fromDate: CalendarDateSchema, toDate: CalendarDateSchema })
  .strict();
export type ReadDaysOffInput = z.input<typeof ReadDaysOffInput>;

export const DaysOffDto = z
  .object({
    days: z.array(
      z.object({ date: CalendarDateSchema, kind: z.enum(['holiday', 'weekly_off']) }).strict(),
    ),
  })
  .strict();
export type DaysOffDto = z.infer<typeof DaysOffDto>;

/** The most days one look at who is away covers. */
export const LEAVE_AWAY_DAYS_MAX = 62;
/** The most people it names; the counts always cover everyone. */
export const LEAVE_AWAY_PEOPLE_MAX = 50;

/** `readLeaveAway`: who is on approved leave between two days, for whoever decides leave. */
export const ReadLeaveAwayInput = z
  .object({
    entityId: EntityIdSchema,
    fromDate: CalendarDateSchema,
    toDate: CalendarDateSchema,
  })
  .strict();
export type ReadLeaveAwayInput = z.input<typeof ReadLeaveAwayInput>;

/** A person away, and from when to when inside the days asked for: never the kind or a note. */
export const LeaveAwayPersonDto = z
  .object({
    employeeId: IdSchema,
    name: z.string(),
    fromDate: CalendarDateSchema,
    toDate: CalendarDateSchema,
  })
  .strict();
export type LeaveAwayPersonDto = z.infer<typeof LeaveAwayPersonDto>;

export const LeaveAwayDto = z
  .object({
    /** False when the caller reads only the people they manage, so nothing is said of the rest. */
    wholeCompany: z.boolean(),
    /** Each day with how many of the people the caller reads are away on it. */
    days: z.array(z.object({ date: CalendarDateSchema, people: z.number().int().min(0) }).strict()),
    /** Everyone away on any of the days, once each. */
    peopleCount: z.number().int().min(0),
    /** The first to go first; someone away twice has two entries. */
    people: z.array(LeaveAwayPersonDto),
  })
  .strict();
export type LeaveAwayDto = z.infer<typeof LeaveAwayDto>;

// Attendance to decide ----------------------------------------------------------------------------

/** What waits in the one queue: a check-in under review, or a request to correct a day. */
export const ATTENDANCE_DECISION_KINDS = ['check_in', 'correction'] as const;
export const AttendanceDecisionKindSchema = z.enum(ATTENDANCE_DECISION_KINDS);
export type AttendanceDecisionKind = z.infer<typeof AttendanceDecisionKindSchema>;

/**
 * Why a check-in waits: the phone sent no place; the job has no site entered; there was no place to
 * measure from; it was farther than allowed; the phone was not sure enough of where it was; its
 * clock ran ahead; or, of a visit, its time does not fit the visit or the phone did not know the
 * job's site.
 */
export const CHECK_IN_REVIEW_CAUSES = [
  'no_place',
  'no_job_site',
  'nothing_to_measure',
  'outside',
  'imprecise',
  'clock_ahead',
  'time_or_site',
] as const;
export const CheckInReviewCauseSchema = z.enum(CHECK_IN_REVIEW_CAUSES);
export type CheckInReviewCause = z.infer<typeof CheckInReviewCauseSchema>;

const DecisionPersonShape = {
  id: IdSchema,
  employeeId: IdSchema,
  employeeName: z.string(),
  /** The calendar day in India it is about. */
  day: CalendarDateSchema,
};

const CheckInDecisionShape = {
  kind: z.literal('check_in'),
  ...DecisionPersonShape,
  type: AttendanceEventTypeSchema,
  occurredAt: z.iso.datetime(),
  cause: CheckInReviewCauseSchema,
  /** The office or hub measured from; null at a visit's site or with none. */
  placeName: z.string().nullable(),
  atSite: z.boolean(),
  distanceM: z.number().int().min(0).nullable(),
};

const CorrectionDecisionShape = {
  kind: z.literal('correction'),
  ...DecisionPersonShape,
  checkInAt: z.iso.datetime().nullable(),
  checkOutAt: z.iso.datetime().nullable(),
  reason: z.string(),
  requestedAt: z.iso.datetime(),
  /**
   * The times accepted for the day before, which stand until this one is; null when none was. A
   * time asked for now takes the place of its own; one left out stays.
   */
  accepted: z
    .object({ checkInAt: z.iso.datetime().nullable(), checkOutAt: z.iso.datetime().nullable() })
    .strict()
    .nullable(),
};

export const AttendanceToDecideDto = z.discriminatedUnion('kind', [
  z.object(CheckInDecisionShape).strict(),
  z.object(CorrectionDecisionShape).strict(),
]);
export type AttendanceToDecideDto = z.infer<typeof AttendanceToDecideDto>;

/** `listAttendanceToDecide`: one company's queue, the oldest day first, a page at a time. */
export const ListAttendanceToDecideInput = z
  .object({
    entityId: EntityIdSchema,
    cursor: z.string().min(1).max(400).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListAttendanceToDecideInput = z.input<typeof ListAttendanceToDecideInput>;

export const AttendanceToDecidePageDto = z
  .object({
    /** All of the queue the caller may decide, whatever the page. */
    counts: z
      .object({ checkIns: z.number().int().min(0), corrections: z.number().int().min(0) })
      .strict(),
    rows: z.array(AttendanceToDecideDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type AttendanceToDecidePageDto = z.infer<typeof AttendanceToDecidePageDto>;

/** `readAttendanceDecision`: one of the queue, alone on its page. */
export const ReadAttendanceDecisionInput = z
  .object({ entityId: EntityIdSchema, kind: AttendanceDecisionKindSchema, id: IdSchema })
  .strict();
export type ReadAttendanceDecisionInput = z.input<typeof ReadAttendanceDecisionInput>;

/** A day as it is, or as it would be. */
export const AttendanceDayFiguresDto = z
  .object({
    status: AttendanceDayStatusSchema,
    marks: z.array(AttendanceDayMarkSchema),
    firstInAt: z.iso.datetime().nullable(),
    lastOutAt: z.iso.datetime().nullable(),
    minutesWorked: z.number().int().min(0).nullable(),
  })
  .strict();
export type AttendanceDayFiguresDto = z.infer<typeof AttendanceDayFiguresDto>;

export const AttendanceDecisionDto = z.discriminatedUnion('kind', [
  z
    .object({
      ...CheckInDecisionShape,
      /** How far from the place is allowed; null when there was no place to measure from. */
      allowedM: z.number().int().min(0).nullable(),
      /** How sure the phone was, in metres; null when it sent no place. */
      accuracyM: z.number().int().min(0).nullable(),
      /** The photo, for HR and the Executive (`hr.attendance.manage`); left out for anyone else. */
      selfieFileId: IdSchema.optional(),
    })
    .strict(),
  z
    .object({
      ...CorrectionDecisionShape,
      /** The day as it stands, and as it would be with the times asked for. */
      before: AttendanceDayFiguresDto,
      after: AttendanceDayFiguresDto,
    })
    .strict(),
]);
export type AttendanceDecisionDto = z.infer<typeof AttendanceDecisionDto>;

/** `readAttendanceDayCounts`: a company's day, over everyone the caller reads. */
export const ReadAttendanceDayCountsInput = z
  .object({ entityId: EntityIdSchema, date: CalendarDateSchema })
  .strict();
export type ReadAttendanceDayCountsInput = z.input<typeof ReadAttendanceDayCountsInput>;

export const AttendanceDayCountsDto = z
  .object({
    date: CalendarDateSchema,
    /** Everyone on the staff that day; the counts below add up to it. */
    people: z.number().int().min(0),
    byPresence: z.record(AttendancePresenceSchema, z.number().int().min(0)),
  })
  .strict();
export type AttendanceDayCountsDto = z.infer<typeof AttendanceDayCountsDto>;

// Staff -------------------------------------------------------------------------------------------

/** What a person on the staff still lacks: a shift, a manager, any leave given to them. */
export const STAFF_MISSING = ['shift', 'manager', 'leave'] as const;
export const StaffMissingSchema = z.enum(STAFF_MISSING);
export type StaffMissing = z.infer<typeof StaffMissingSchema>;

export const STAFF_VIEWS = ['missing', 'here', 'left'] as const;
export const StaffViewSchema = z.enum(STAFF_VIEWS);
export type StaffView = z.infer<typeof StaffViewSchema>;

/** `listStaff`: the people the caller reads, by name; `missing` only for HR and the Executive. */
export const ListStaffInput = z
  .object({
    view: StaffViewSchema,
    /** In the missing view, only those who lack this. */
    lacks: StaffMissingSchema.optional(),
    /** One company of the request; the counts are then of its staff alone. */
    entityId: EntityIdSchema.optional(),
    /** Part of the name; the counts are of what it finds. */
    q: z.string().trim().min(1).max(80).optional(),
    cursor: z.string().min(1).max(1024).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine((i) => i.lacks === undefined || i.view === 'missing', {
    error: 'only the missing view is narrowed by what is missing',
    path: ['lacks'],
  });
export type ListStaffInput = z.input<typeof ListStaffInput>;

export const StaffRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    name: z.string(),
    office: z.string().nullable(),
    managerName: z.string().nullable(),
    shiftName: z.string().nullable(),
    joinedOn: CalendarDateSchema,
    leftOn: CalendarDateSchema.nullable(),
    signsIn: z.boolean(),
    /** For HR and the Executive; left out for anyone else, and for someone who left. */
    missing: z.array(StaffMissingSchema).optional(),
    /** For a reader of the person's attendance, of someone on the staff today. */
    today: AttendancePresenceSchema.optional(),
  })
  .strict();
export type StaffRowDto = z.infer<typeof StaffRowDto>;

export const StaffPageDto = z
  .object({
    counts: z
      .object({
        here: z.number().int().min(0),
        left: z.number().int().min(0),
        /** For HR and the Executive; left out for anyone else. */
        missing: z
          .object({
            any: z.number().int().min(0),
            shift: z.number().int().min(0),
            manager: z.number().int().min(0),
            leave: z.number().int().min(0),
          })
          .strict()
          .optional(),
      })
      .strict(),
    rows: z.array(StaffRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type StaffPageDto = z.infer<typeof StaffPageDto>;

/** `readPersonFigures`: what one person's page shows beside their record and leave. */
export const ReadPersonFiguresInput = z
  .object({ employeeId: IdSchema, month: AttendanceMonthSchema.optional() })
  .strict();
export type ReadPersonFiguresInput = z.input<typeof ReadPersonFiguresInput>;

export const PersonFiguresDto = z
  .object({
    /** What the record lacks, for HR and the Executive, of someone still on the staff. */
    missing: z.array(StaffMissingSchema).optional(),
    /**
     * The month at work, for a reader of the person's attendance and for the person: its totals,
     * and the working days so far with those of them on leave, as My attendance says them.
     */
    attendance: z
      .object({
        month: AttendanceMonthSchema,
        totals: AttendanceTotalsDto,
        workingDays: z.number().int().min(0),
        leaveDays: z.number().int().min(0),
      })
      .strict()
      .optional(),
    /**
     * The newest closed month they have a line in, for a reader of their statement; null when they
     * have none.
     */
    incentives: z
      .object({
        month: IncentiveMonthSchema,
        confirmed: z.boolean(),
        totals: IncentiveTotalsSchema,
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();
export type PersonFiguresDto = z.infer<typeof PersonFiguresDto>;

// Incentives --------------------------------------------------------------------------------------

/** `readIncentiveMonthSummary`: a closed month of a company, for HR and the Executive. */
export const ReadIncentiveMonthSummaryInput = z
  .object({ entityId: EntityIdSchema, month: IncentiveMonthSchema })
  .strict();
export type ReadIncentiveMonthSummaryInput = z.input<typeof ReadIncentiveMonthSummaryInput>;

export const IncentiveMonthSummaryDto = z
  .object({
    month: IncentiveMonthSchema,
    /** False while the month runs, when only partners' commissions are in it. */
    closed: z.boolean(),
    confirmed: z.boolean(),
    totals: IncentiveTotalsSchema,
    /** The month before; null when it was never closed. */
    before: z
      .object({ month: IncentiveMonthSchema, totals: IncentiveTotalsSchema })
      .strict()
      .nullable(),
    /** How many people and partners have a line in the month. */
    payees: z
      .object({ person: z.number().int().min(0), partner: z.number().int().min(0) })
      .strict(),
    /** What confirming the month releases: to how many people, and how much. */
    onConfirm: z.object({ people: z.number().int().min(0), amount: MoneySchema }).strict(),
  })
  .strict();
export type IncentiveMonthSummaryDto = z.infer<typeof IncentiveMonthSummaryDto>;

/** `listIncentivePayees`: the people or the partners of a closed month, by name. */
export const ListIncentivePayeesInput = z
  .object({
    entityId: EntityIdSchema,
    month: IncentiveMonthSchema,
    kind: IncentivePayeeKindSchema,
    /** Part of the name. */
    q: z.string().trim().min(1).max(80).optional(),
    cursor: z.string().min(1).max(1024).optional(),
    limit: z.number().int().min(1).max(INCENTIVE_MONTH_PAGE).default(INCENTIVE_MONTH_PAGE),
  })
  .strict();
export type ListIncentivePayeesInput = z.input<typeof ListIncentivePayeesInput>;

export const IncentivePayeeWaitDto = z
  .object({
    id: IdSchema,
    name: z.string(),
    leftOn: z.string().nullable(),
    totals: IncentiveTotalsSchema,
    waitsFor: z
      .object({
        /** Some of it is released when HR confirms the month. */
        month: z.boolean(),
        /** Orders the customer still has to pay. */
        orders: z.number().int().min(0),
        /** Orders a credit note settled, which no payment will release. */
        settled: z.number().int().min(0),
      })
      .strict(),
  })
  .strict();
export type IncentivePayeeWaitDto = z.infer<typeof IncentivePayeeWaitDto>;

export const IncentivePayeePageDto = z
  .object({
    /** How many the search finds. */
    count: z.number().int().min(0),
    rows: z.array(IncentivePayeeWaitDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type IncentivePayeePageDto = z.infer<typeof IncentivePayeePageDto>;

/** `readOwnIncentiveLines`: whether My work shows the caller Incentives. */
export const OwnIncentiveLinesDto = z.object({ any: z.boolean() }).strict();
export type OwnIncentiveLinesDto = z.infer<typeof OwnIncentiveLinesDto>;
